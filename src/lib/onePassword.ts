/**
 * Import 1Password `.1pux`.
 *
 * Le fichier est une archive ZIP non chiffrée contenant `export.attributes`,
 * `export.data` et, le cas échéant, un dossier `files/` de pièces jointes
 * (`<documentId>__<nom>`). Tout est lu en mémoire, avec des bornes par
 * entrée et au total ; aucun fichier n’est conservé après l’import. Les
 * pièces jointes acceptées sont rendues chiffrées par le coffre sur
 * l’élément correspondant, dans les limites du modèle de pièces jointes.
 */

import { attachmentMime } from './attachments'
import { randomId } from './crypto'
import { Unzip, UnzipInflate } from 'fflate'
import {
  ImportError,
  MAX_IMPORT_ITEMS,
  type ImportedAttachment,
  type ParsedImport,
} from './import'
import { normalizeTotpUri } from './totp'
import {
  attachmentLimitLabel,
  emptyDraft,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_ATTACHMENTS_TOTAL_BYTES,
  MAX_CUSTOM_FIELDS,
  MAX_VAULT_ATTACHMENT_BYTES,
  type CustomField,
  type CustomFieldType,
  type ItemDraft,
  type ItemType,
} from './types'

const MAX_1PUX_ENTRY_BYTES = 100 * 1024 * 1024
const MAX_1PUX_TOTAL_BYTES = 128 * 1024 * 1024
/** Total des pièces jointes importées : même plafond que le coffre. */
const MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES = MAX_VAULT_ATTACHMENT_BYTES

type JsonObject = Record<string, unknown>

interface P1uxField {
  title?: unknown
  value?: unknown
  multiline?: unknown
  inputTraits?: unknown
}

interface P1uxItem {
  categoryUuid?: unknown
  favIndex?: unknown
  state?: unknown
  overview?: unknown
  details?: unknown
}

interface P1uxVault {
  attrs?: unknown
  items?: unknown
}

interface P1uxAccount {
  vaults?: unknown
}

const LOGIN = '001'
const CARD = '002'
const NOTE = '003'
const IDENTITY = '004'

function record(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' ? (value as JsonObject) : {}
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  return ''
}

function normalize(value: unknown): string {
  return text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function scalar(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (!value || typeof value !== 'object') return ''

  const object = value as JsonObject
  for (const key of [
    'concealed',
    'string',
    'url',
    'email',
    'phone',
    'creditCardNumber',
    'date',
    'monthYear',
    'menu',
    'reference',
    'number',
    'value',
  ]) {
    const entry = object[key]
    if (typeof entry === 'string' || typeof entry === 'number') return String(entry)
  }
  return ''
}

function fieldType(field: P1uxField): CustomFieldType {
  const title = normalize(field.title)
  const value = record(field.value)
  if (field.multiline === true) return 'multiline'
  if ('concealed' in value || /password|secret|token|pin|cle|key/.test(title)) {
    return 'hidden'
  }
  if ('url' in value || /url|website|site/.test(title)) return 'url'
  return 'text'
}

function allFields(details: JsonObject): P1uxField[] {
  const fields: P1uxField[] = []
  for (const section of array(details.sections)) {
    for (const entry of array(record(section).fields)) {
      fields.push(record(entry) as P1uxField)
    }
  }
  return fields
}

function findField(
  fields: P1uxField[],
  pattern: RegExp,
  used: Set<number>,
): { index: number; value: string } | null {
  for (let index = 0; index < fields.length; index += 1) {
    if (used.has(index)) continue
    const title = normalize(fields[index].title)
    if (pattern.test(title)) {
      const value = scalar(fields[index].value).trim()
      if (value) return { index, value }
    }
  }
  return null
}

function urlsFromOverview(overview: JsonObject): string[] {
  const values = [text(overview.url), ...array(overview.urls).map((entry) => text(record(entry).url))]
  return Array.from(
    new Set(
      values
        .map((value) => value.trim().slice(0, 2_000))
        .filter(Boolean),
    ),
  ).slice(0, 10)
}

function tagsFromOverview(overview: JsonObject, vaultName: string, archived: boolean): string[] {
  const tags = array(overview.tags)
    .map((tag) => text(tag).trim().slice(0, 40))
    .filter(Boolean)
  if (vaultName) tags.push(vaultName.slice(0, 40))
  if (archived) tags.push('Archivé')
  return Array.from(new Set(tags)).slice(0, 30)
}

function customFields(
  fields: P1uxField[],
  used: Set<number>,
): CustomField[] {
  const result: CustomField[] = []
  for (let index = 0; index < fields.length; index += 1) {
    if (used.has(index)) continue
    const field = fields[index]
    const value = scalar(field.value).trim()
    if (!value) continue
    const label = text(field.title).trim() || 'Champ'
    result.push({
      id: randomId('f'),
      label: label.slice(0, 80),
      value: value.slice(0, 10_000),
      type: fieldType(field),
    })
    if (result.length >= MAX_CUSTOM_FIELDS) break
  }
  return result
}

interface AttachmentRef {
  documentId: string
  fileName: string
  decryptedSize: number | null
}

function attachmentRefFrom(value: unknown): AttachmentRef | null {
  const ref = record(value)
  const documentId = text(ref.documentId ?? ref.documentID).trim()
  const fileName = text(ref.fileName ?? ref.filename ?? ref.name).trim()
  if (!documentId && !fileName) return null
  const declared = Number(ref.decryptedSize)
  return {
    documentId,
    fileName,
    decryptedSize:
      Number.isFinite(declared) && declared >= 0 ? Math.floor(declared) : null,
  }
}

/**
 * Références de pièces jointes d’un élément 1Password : le document de
 * l’élément (`documentAttributes`), les champs fichier de section
 * (`value.file`) et l’ancien tableau `details.files`. Dédupliquées par
 * `documentId` (le premier rencontré est conservé).
 */
function attachmentRefs(details: JsonObject): AttachmentRef[] {
  const refs: AttachmentRef[] = []
  const seen = new Set<string>()
  const push = (ref: AttachmentRef | null) => {
    if (!ref) return
    const key = ref.documentId || ref.fileName
    if (!key || seen.has(key)) return
    seen.add(key)
    refs.push(ref)
  }
  if (details.documentAttributes) {
    push(attachmentRefFrom(details.documentAttributes))
  }
  for (const section of array(details.sections)) {
    for (const entry of array(record(section).fields)) {
      const value = record(record(entry).value)
      if ('file' in value) push(attachmentRefFrom(value.file))
    }
  }
  for (const entry of array(details.files)) {
    const raw = record(entry)
    push(attachmentRefFrom('file' in raw ? raw.file : entry))
  }
  return refs
}

/** Un `documentId` sûr est un segment de chemin simple, jamais une traversée. */
function isSafeDocumentId(value: string): boolean {
  return (
    value.length >= 1 &&
    value.length <= 200 &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) &&
    !value.includes('..')
  )
}

/** Rangé avec le documentId non sûr : séparateur ou segment point dans le nom déclaré. */
function hasUnsafeFileName(value: string): boolean {
  if (/[\\/]/.test(value)) return true
  return value === '.' || value === '..'
}

/** Nom affichable dans les avertissements : sans caractères de contrôle, jamais le brut. */
function displayFileName(value: string): string {
  return Array.from(value)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
    .trim()
    .slice(0, 200)
}

/** Le nom stocké est le dernier segment du nom déclaré, sans caractères de contrôle. */
function cleanImportedFileName(value: string): string | null {
  const base = value.split(/[\\/]/).pop() ?? ''
  const cleaned = Array.from(base)
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0
      return code >= 0x20 && code !== 0x7f
    })
    .join('')
    .trim()
    .slice(0, 200)
  if (!cleaned || cleaned === '.' || cleaned === '..') return null
  return cleaned
}

/**
 * `documentId` d’une entrée `files/<documentId>__<nom>`, ou `null` si
 * l’entrée n’est pas un fichier plat de `files/` directement rattachable
 * (sous-dossier, traversée `../`, séparateur `__` absent). Le nom
 * d’entrée n’est jamais utilisé comme chemin de sortie : seul le préfixe
 * rapproche l’entrée de la référence déclarée dans `export.data`, et le
 * nom de la pièce jointe vient de cette référence.
 */
function filesEntryDocumentId(name: string): string | null {
  if (!name.startsWith('files/')) return null
  const rest = name.slice('files/'.length)
  if (!rest || rest.includes('/') || rest.includes('\\')) return null
  const separator = rest.indexOf('__')
  if (separator <= 0) return null
  const documentId = rest.slice(0, separator)
  const suffix = rest.slice(separator + 2)
  if (!suffix || suffix === '.' || suffix === '..') return null
  return documentId
}

/**
 * Extrait en streaming les seules entrées `files/` référencées, bornées
 * par pièce jointe (MAX_ATTACHMENT_BYTES, limite du coffre) et au total
 * (MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES). Une entrée
 * corrompue, trop volumineuse ou hors bornes est refusée et nommée, sans
 * empêcher l’extraction des autres ni l’import des éléments.
 */
function extract1puxAttachments(
  bytes: Uint8Array,
  wantedIds: Set<string>,
): { files: Map<string, Uint8Array>; refused: Map<string, string> } {
  const files = new Map<string, Uint8Array>()
  const refused = new Map<string, string>()
  let acceptedTotal = 0
  // Arrêt de l'alimentation dès qu'une entrée franchit un plafond en
  // décompression : la borne transitoire est la granularité du segment.
  let stopFeeding = false
  const unzip = new Unzip((file) => {
    const documentId = filesEntryDocumentId(file.name)
    if (!documentId || !wantedIds.has(documentId)) return
    if (
      file.originalSize !== undefined &&
      file.originalSize > MAX_ATTACHMENT_BYTES
    ) {
      refused.set(
        documentId,
        `pièce jointe trop volumineuse (${attachmentLimitLabel(MAX_ATTACHMENT_BYTES)} maximum)`,
      )
      return
    }
    const chunks: Uint8Array[] = []
    let size = 0
    let failed = false
    file.ondata = (error, chunk, final) => {
      if (failed) return
      if (error) {
        failed = true
        refused.set(documentId, 'pièce jointe illisible dans l’archive')
        return
      }
      size += chunk.length
      if (size > MAX_ATTACHMENT_BYTES) {
        failed = true
        stopFeeding = true
        refused.set(
          documentId,
          `pièce jointe trop volumineuse (${attachmentLimitLabel(MAX_ATTACHMENT_BYTES)} maximum)`,
        )
        chunks.length = 0
        return
      }
      if (acceptedTotal + size > MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES) {
        failed = true
        stopFeeding = true
        refused.set(
          documentId,
          `total des pièces jointes importées trop volumineux (${attachmentLimitLabel(MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES)} maximum)`,
        )
        chunks.length = 0
        return
      }
      chunks.push(chunk)
      if (final) {
        acceptedTotal += size
        const data = new Uint8Array(size)
        let offset = 0
        for (const part of chunks) {
          data.set(part, offset)
          offset += part.length
        }
        files.set(documentId, data)
      }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  try {
    // Alimentation par petits segments : un en-tête peut mentir sur la
    // taille décompressée, le refus ne doit pas attendre la fin de l'entrée.
    const SEGMENT_BYTES = 8 * 1024
    if (bytes.length === 0) {
      unzip.push(bytes, true)
    }
    for (
      let offset = 0;
      offset < bytes.length && !stopFeeding;
      offset += SEGMENT_BYTES
    ) {
      const end = Math.min(bytes.length, offset + SEGMENT_BYTES)
      unzip.push(bytes.subarray(offset, end), end === bytes.length)
    }
  } catch {
    for (const documentId of wantedIds) {
      if (!files.has(documentId) && !refused.has(documentId)) {
        refused.set(
          documentId,
          'pièce jointe illisible dans l’archive',
        )
      }
    }
  }
  return { files, refused }
}

function convertItem(
  raw: unknown,
  vaultId: string,
  vaultName: string,
): { draft: ItemDraft | null; refs: AttachmentRef[]; passwordHistory: number } {
  const item = record(raw) as P1uxItem
  const category = text(item.categoryUuid)
  const type: ItemType =
    category === LOGIN
      ? 'login'
      : category === CARD
        ? 'card'
        : category === IDENTITY
          ? 'identity'
          : 'note'
  const overview = record(item.overview)
  const details = record(item.details)
  const state = normalize(item.state)
  if (state === 'deleted' || state === 'trashed') {
    return { draft: null, refs: [], passwordHistory: 0 }
  }

  const draft = emptyDraft(type, vaultId)
  draft.title = (text(overview.title).trim() || 'Sans titre').slice(0, 200)
  draft.notes = text(details.notesPlain).slice(0, 100_000)
  draft.favorite = Number(item.favIndex) > 0
  draft.tags = tagsFromOverview(overview, vaultName, state === 'archived')

  const fields = allFields(details)
  const used = new Set<number>()

  const refs = attachmentRefs(details)
  const passwordHistory = array(details.passwordHistory).length

  if (draft.type === 'login') {
    draft.urls = urlsFromOverview(overview)
    for (const entry of array(details.loginFields)) {
      const field = record(entry)
      const value = scalar(field.value)
      const designation = normalize(field.designation)
      const name = normalize(field.name)
      if (
        designation === 'username' ||
        (!draft.username && /username|email|login|user/.test(name))
      ) {
        draft.username = value.slice(0, 500)
      } else if (
        designation === 'password' ||
        (!draft.password && /password|pass/.test(name))
      ) {
        draft.password = value.slice(0, 2_000)
      }
    }
    const otp = findField(fields, /\b(one time password|otp|totp|2fa)\b/, used)
    if (otp) {
      draft.totp = normalizeTotpUri(otp.value, draft.title).slice(0, 4_096)
      used.add(otp.index)
    }
    if (draft.urls.length === 0) draft.urls = ['']
  }

  if (draft.type === 'card') {
    const mappings: Array<[keyof typeof draft, RegExp]> = [
      ['cvc', /\b(verification number|cvv|cvc|security code)\b/],
      ['number', /\b(card number|number|credit card number)\b/],
      ['expiry', /\b(expiry|expiration|expires|exp date)\b/],
      ['cardholder', /\b(cardholder|card holder|name on card|titulaire)\b/],
      ['pin', /^pin$/],
      ['brand', /\b(type|brand|card type|card network)\b/],
    ]
    for (const [key, pattern] of mappings) {
      const found = findField(fields, pattern, used)
      if (!found) continue
      draft[key] = found.value.slice(0, key === 'number' ? 40 : 200) as never
      used.add(found.index)
    }
  }

  if (draft.type === 'identity') {
    const mappings: Array<[keyof typeof draft, RegExp]> = [
      ['firstName', /\b(first name|given name|prenom)\b/],
      ['lastName', /\b(last name|surname|family name|nom de famille)\b/],
      ['email', /\b(email|e mail|courriel)\b/],
      ['phone', /\b(phone|telephone|tel|mobile)\b/],
      ['address', /\b(address|street|adresse)\b/],
      ['city', /\b(city|ville)\b/],
      ['postalCode', /\b(postal code|zip|postcode|code postal)\b/],
      ['country', /\b(country|pays)\b/],
      ['birthDate', /\b(birth date|birthday|date of birth|date de naissance)\b/],
    ]
    for (const [key, pattern] of mappings) {
      const found = findField(fields, pattern, used)
      if (!found) continue
      draft[key] = found.value.slice(0, 500) as never
      used.add(found.index)
    }
  }

  if (type === 'note' && category !== NOTE) {
    draft.notes = [draft.notes, ...fields.filter((field) => !('file' in record(field.value))).map((field) => `${text(field.title) || 'Champ'} : ${scalar(field.value)}`)]
      .filter(Boolean)
      .join('\n')
      .slice(0, 100_000)
  } else {
    draft.customFields = customFields(fields, used)
  }

  return { draft, refs, passwordHistory }
}

/**
 * Extrait en streaming `export.attributes` et `export.data`, bornés
 * par entrée (100 Mio) et au total (128 Mio) sur les octets RÉELLEMENT
 * produits (P14, audit) : la taille déclarée dans les en-têtes local et
 * central ne sert qu'à un refus anticipé, jamais de borne — un en-tête
 * mensonger est arrêté dès que le plafond réel est franchi, sans
 * attendre la fin de l'entrée. Même patron que
 * `extract1puxAttachments` : alimentation par petits segments,
 * arrêt dès le plafond franchi, refus nommé.
 */
function extract1puxEntries(bytes: Uint8Array): Record<string, Uint8Array> {
  const entries: Record<string, Uint8Array> = {}
  let totalRealBytes = 0
  let declaredTotalBytes = 0
  let stopFeeding = false
  let sawFileHeader = false
  let failure: ImportError | null = null
  const pending = new Set<string>()
  const unzip = new Unzip((file) => {
    sawFileHeader = true
    if (file.name !== 'export.attributes' && file.name !== 'export.data') {
      return
    }
    if (
      file.originalSize !== undefined &&
      file.originalSize > MAX_1PUX_ENTRY_BYTES
    ) {
      failure ??= new ImportError('Entrée .1pux trop volumineuse')
      stopFeeding = true
      return
    }
    if (file.originalSize !== undefined) {
      declaredTotalBytes += file.originalSize
      if (declaredTotalBytes > MAX_1PUX_TOTAL_BYTES) {
        failure ??= new ImportError('Archive .1pux décompressée trop volumineuse')
        stopFeeding = true
        return
      }
    }
    const chunks: Uint8Array[] = []
    let size = 0
    let failed = false
    pending.add(file.name)
    file.ondata = (error, chunk, final) => {
      if (failed) return
      if (error) {
        failed = true
        return
      }
      size += chunk.length
      if (size > MAX_1PUX_ENTRY_BYTES) {
        failed = true
        stopFeeding = true
        failure ??= new ImportError('Entrée .1pux trop volumineuse')
        chunks.length = 0
        return
      }
      if (totalRealBytes + size > MAX_1PUX_TOTAL_BYTES) {
        failed = true
        stopFeeding = true
        failure ??= new ImportError('Archive .1pux décompressée trop volumineuse')
        chunks.length = 0
        return
      }
      chunks.push(chunk)
      if (final) {
        pending.delete(file.name)
        totalRealBytes += size
        const data = new Uint8Array(size)
        let offset = 0
        for (const part of chunks) {
          data.set(part, offset)
          offset += part.length
        }
        entries[file.name] = data
      }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  try {
    const SEGMENT_BYTES = 8 * 1024
    if (bytes.length === 0) {
      unzip.push(bytes, true)
    }
    for (
      let offset = 0;
      offset < bytes.length && !stopFeeding;
      offset += SEGMENT_BYTES
    ) {
      const end = Math.min(bytes.length, offset + SEGMENT_BYTES)
      unzip.push(bytes.subarray(offset, end), end === bytes.length)
    }
  } catch {
    failure ??= new ImportError('Ce fichier .1pux n’est pas une archive ZIP valide')
  }
  if (failure) throw failure
  if (!sawFileHeader || pending.size > 0) {
    throw new ImportError('Ce fichier .1pux n’est pas une archive ZIP valide')
  }
  return entries
}

/**
 * Décode une archive 1PUX et convertit ses éléments en brouillons Coffre.
 * L’import est plafonné à `MAX_IMPORT_ITEMS` éléments. Les pièces jointes
 * `files/` référencées sont jointes aux brouillons correspondants dans les
 * limites du modèle Coffre (MAX_ATTACHMENT_BYTES par pièce,
 * MAX_ATTACHMENTS_PER_ITEM par élément, MAX_ATTACHMENTS_TOTAL_BYTES par
 * élément, MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES au total importé) ;
 * chaque pièce refusée ou absente est
 * signalée par un avertissement nommé, sans bloquer le reste de l’import.
 */
export async function parse1pux(
  bytes: Uint8Array,
  vaultId: string,
): Promise<ParsedImport> {
  const entries = extract1puxEntries(bytes)

  const decoder = new TextDecoder()
  let attributes: JsonObject = {}
  if (entries['export.attributes']) {
    try {
      attributes = record(JSON.parse(decoder.decode(entries['export.attributes'])))
    } catch {
      throw new ImportError('Les métadonnées .1pux sont illisibles')
    }
    const version = Number(attributes.version)
    if (Number.isFinite(version) && version > 3) {
      throw new ImportError(
        `Version 1PUX ${version} non prise en charge (version 3 maximum)`,
      )
    }
  }

  if (!entries['export.data']) {
    throw new ImportError('Archive .1pux incomplète : export.data est absent')
  }

  let data: JsonObject
  try {
    data = record(JSON.parse(decoder.decode(entries['export.data'])))
  } catch {
    throw new ImportError('Le fichier export.data est illisible')
  }

  const items: ItemDraft[] = []
  const warnings: string[] = []
  let skipped = 0
  let passwordHistory = 0
  let truncated = false
  const pendingAttachments: Array<{
    itemIndex: number
    title: string
    refs: AttachmentRef[]
  }> = []

  for (const accountEntry of array(data.accounts)) {
    const account = record(accountEntry) as P1uxAccount
    for (const vaultEntry of array(account.vaults)) {
      const vault = record(vaultEntry) as P1uxVault
      const vaultAttrs = record(vault.attrs)
      const vaultName = text(vaultAttrs.name).trim()
      for (const itemEntry of array(vault.items)) {
        if (items.length >= MAX_IMPORT_ITEMS) {
          truncated = true
          break
        }
        const converted = convertItem(itemEntry, vaultId, vaultName)
        passwordHistory += converted.passwordHistory
        if (!converted.draft) {
          skipped += 1
          continue
        }
        items.push(converted.draft)
        if (converted.refs.length > 0) {
          pendingAttachments.push({
            itemIndex: items.length - 1,
            title: converted.draft.title,
            refs: converted.refs,
          })
        }
      }
      if (truncated) break
    }
    if (truncated) break
  }

  if (truncated) {
    warnings.push(
      `Seuls les ${MAX_IMPORT_ITEMS} premiers éléments ont été importés.`,
    )
  }
  if (skipped > 0) {
    warnings.push(`${skipped} élément${skipped > 1 ? 's' : ''} supprimé${skipped > 1 ? 's' : ''} dans 1Password ignoré${skipped > 1 ? 's' : ''}.`)
  }
  const importedAttachments: ImportedAttachment[] = []
  if (pendingAttachments.length > 0) {
    const wantedIds = new Set<string>()
    for (const pending of pendingAttachments) {
      for (const ref of pending.refs) {
        if (isSafeDocumentId(ref.documentId)) wantedIds.add(ref.documentId)
      }
    }
    const extracted =
      wantedIds.size > 0
        ? extract1puxAttachments(bytes, wantedIds)
        : { files: new Map<string, Uint8Array>(), refused: new Map<string, string>() }
    const refusals: string[] = []
    // Total logique du parseur : compté par pièce poussée, même quand
    // plusieurs éléments partagent le même document (même Uint8Array).
    let logicalTotalBytes = 0
    for (const pending of pendingAttachments) {
      let perItemCount = 0
      let perItemBytes = 0
      for (const ref of pending.refs) {
        const displayName =
          displayFileName(ref.fileName) ||
          displayFileName(ref.documentId) ||
          'sans nom'
        const refuse = (reason: string) => {
          refusals.push(
            `« ${pending.title} » : pièce jointe « ${displayName} » refusée : ${reason}.`,
          )
        }
        if (!isSafeDocumentId(ref.documentId)) {
          refuse('référence illisible dans l’export')
          continue
        }
        if (hasUnsafeFileName(ref.fileName)) {
          refuse('nom de fichier non sûr dans l’export')
          continue
        }
        const name = cleanImportedFileName(ref.fileName)
        if (!name) {
          refuse('nom de fichier illisible')
          continue
        }
        if (perItemCount >= MAX_ATTACHMENTS_PER_ITEM) {
          refuse(`plus de ${MAX_ATTACHMENTS_PER_ITEM} pièces jointes par élément`)
          continue
        }
        const refusedReason = extracted.refused.get(ref.documentId)
        if (refusedReason) {
          refuse(refusedReason)
          continue
        }
        const data = extracted.files.get(ref.documentId)
        if (!data) {
          refuse('absente de l’archive')
          continue
        }
        if (data.length === 0) {
          refuse('pièce jointe vide')
          continue
        }
        if (ref.decryptedSize !== null && ref.decryptedSize !== data.length) {
          refuse(
            `contenu corrompu (taille annoncée ${ref.decryptedSize} o, taille lue ${data.length} o)`,
          )
          continue
        }
        if (perItemBytes + data.length > MAX_ATTACHMENTS_TOTAL_BYTES) {
          refuse(
            `total des pièces jointes de l’élément trop volumineux (${attachmentLimitLabel(MAX_ATTACHMENTS_TOTAL_BYTES)} maximum)`,
          )
          continue
        }
        if (
          logicalTotalBytes + data.length >
          MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES
        ) {
          refuse(
            `total des pièces jointes importées trop volumineux (${attachmentLimitLabel(MAX_IMPORT_ATTACHMENTS_TOTAL_BYTES)} maximum)`,
          )
          continue
        }
        logicalTotalBytes += data.length
        perItemBytes += data.length
        perItemCount += 1
        importedAttachments.push({
          itemIndex: pending.itemIndex,
          name,
          mime: attachmentMime({ name, mime: '' }),
          bytes: data,
        })
      }
    }
    warnings.push(...refusals.slice(0, 20))
    if (refusals.length > 20) {
      const extra = refusals.length - 20
      warnings.push(
        `Et ${extra} pièce${extra > 1 ? 's' : ''} jointe${extra > 1 ? 's' : ''} refusée${extra > 1 ? 's' : ''} supplémentaire${extra > 1 ? 's' : ''} non détaillée${extra > 1 ? 's' : ''} dans ce rapport.`,
      )
    }
  }
  if (passwordHistory > 0) {
    warnings.push(
      `${passwordHistory} ancien${passwordHistory > 1 ? 's' : ''} mot${
        passwordHistory > 1 ? 's' : ''
      } de passe (historique 1Password) non importé${passwordHistory > 1 ? 's' : ''}.`,
    )
  }
  if (items.length === 0) warnings.push('Aucun élément importable trouvé.')

  return { format: '1pux', source: '1password', items, warnings, attachments: importedAttachments }
}
