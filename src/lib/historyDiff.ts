/**
 * Diff visuel d’historique (C10) : logique pure, sans interface.
 *
 * Compare un instantané de version (`previous`, `ItemContent` sérialisé
 * dans l’historique) à l’élément actuel (`current`).
 *
 * Garantie prouvée par les tests : aucune valeur classée secrète n’est
 * sérialisée dans le diff. La classification suit le type (champs de type
 * secret, IBAN) ou le nom (libellé de champ personnalisé, nom de champ
 * inconnu — même motif que le dialogue de conflit) ; la valeur d’un champ
 * inconnu non scalaire (objet ou tableau) n’est jamais sérialisée, quel
 * que soit son nom. Un champ inconnu scalaire au nom non sensible reste
 * affiché : limite assumée de la convention par nom. Les identifiants
 * d’URL (userinfo et paramètres de query sensibles) sont masqués dans
 * les valeurs affichées et dans les libellés sérialisés. Les métadonnées
 * techniques (`syncConflict`, `pinnedAt`, `deletedAt`, dates de
 * stockage) sont exclues du diff. Les libellés sont les chaînes source
 * françaises habituelles, traduites par l’interface via `tt` quand
 * elles sont au catalogue ; les libellés de champs personnalisés
 * viennent de l’élément.
 */
import { CUSTOM_FIELD_TYPE_LABELS, isSecretFieldType } from './customFields'
import { formatBytes } from './formatBytes'
import { itemTypeLabel, type CustomField, type ItemContent, type ItemType } from './types'

export type HistoryDiffKind = 'added' | 'removed' | 'modified'

export interface HistoryDiffEntry {
  /** Clé stable d’affichage (jamais une valeur secrète). */
  key: string
  /** Libellé source du champ, déjà utilisé dans la fiche / les détails. */
  label: string
  kind: HistoryDiffKind
  /** Vrai si la valeur ne doit jamais s’afficher : before/after absents. */
  secret: boolean
  /** Valeur dans la version précédente ; absente si ajoutée ou secrète. */
  before?: string
  /** Valeur dans l’élément actuel ; absente si retirée ou secrète. */
  after?: string
  /** Vrai quand before/after sont « Oui » / « Non » (à traduire). */
  boolean?: boolean
}

interface FieldSpec {
  key: string
  label: string
  secret?: boolean
}

/** Champs scalaires connus, dans l’ordre d’affichage de la fiche. */
const FIELD_SPECS: FieldSpec[] = [
  { key: 'title', label: 'Titre' },
  { key: 'type', label: 'Type' },
  { key: 'favorite', label: 'Favori' },
  { key: 'notes', label: 'Notes' },
  { key: 'expiresAt', label: 'Échéance' },
  { key: 'username', label: 'Identifiant' },
  { key: 'password', label: 'Mot de passe', secret: true },
  { key: 'totp', label: 'Code TOTP', secret: true },
  { key: 'autotypeSequence', label: 'Séquence de saisie automatique', secret: true },
  { key: 'emailAlias', label: 'Alias e-mail' },
  { key: 'cardholder', label: 'Titulaire de la carte' },
  { key: 'number', label: 'Numéro de carte', secret: true },
  { key: 'expiry', label: 'Expiration' },
  { key: 'cvc', label: 'CVC', secret: true },
  { key: 'pin', label: 'Code PIN', secret: true },
  { key: 'brand', label: 'Marque' },
  { key: 'firstName', label: 'Prénom' },
  { key: 'lastName', label: 'Nom' },
  { key: 'email', label: 'E-mail' },
  { key: 'phone', label: 'Téléphone' },
  { key: 'address', label: 'Adresse' },
  { key: 'city', label: 'Ville' },
  { key: 'postalCode', label: 'Code postal' },
  { key: 'country', label: 'Pays' },
  { key: 'birthDate', label: 'Date de naissance' },
  { key: 'passportExpiry', label: 'Expiration du passeport' },
  { key: 'idCardExpiry', label: "Expiration de la carte d'identité" },
  { key: 'licenseExpiry', label: 'Expiration du permis' },
  { key: 'accountHolder', label: 'Titulaire du compte' },
  { key: 'bankName', label: 'Banque' },
  { key: 'iban', label: 'IBAN', secret: true },
  { key: 'swift', label: 'SWIFT/BIC' },
  { key: 'accountNumber', label: 'Numéro de compte', secret: true },
  { key: 'routingNumber', label: "Numéro d'acheminement" },
  { key: 'branch', label: 'Agence' },
  { key: 'currency', label: 'Devise' },
  { key: 'cardNumber', label: 'Numéro de carte', secret: true },
  { key: 'cardExpiry', label: 'Expiration de la carte' },
  { key: 'cardCvc', label: 'CVC de la carte', secret: true },
  { key: 'cardPin', label: 'PIN de la carte', secret: true },
  { key: 'cardBrand', label: 'Marque de la carte' },
  { key: 'rpId', label: 'Domaine (RP)' },
  { key: 'userName', label: "Nom d'utilisateur" },
  { key: 'userHandle', label: 'Identifiant utilisateur', secret: true },
  { key: 'credentialId', label: 'Identifiant de credential', secret: true },
  { key: 'privateKey', label: 'Clé privée', secret: true },
  { key: 'publicKeyCose', label: 'Clé publique', secret: true },
  { key: 'publicKey', label: 'Clé publique' },
  { key: 'signCount', label: 'Compteur de signature' },
  { key: 'fingerprint', label: 'Empreinte' },
  { key: 'comment', label: 'Commentaire' },
  { key: 'ssid', label: 'SSID' },
  { key: 'security', label: 'Sécurité' },
  { key: 'hidden', label: 'Réseau masqué' },
  { key: 'keyId', label: 'Identifiant de clé' },
  { key: 'secret', label: 'Secret', secret: true },
  { key: 'environment', label: 'Environnement' },
  { key: 'endpoint', label: 'Point de terminaison' },
  { key: 'licenseKey', label: 'Clé de licence', secret: true },
  { key: 'licensedTo', label: 'Licencié à' },
  { key: 'version', label: 'Version' },
  { key: 'website', label: 'Site web' },
  { key: 'purchaseDate', label: "Date d'achat" },
  { key: 'documentKind', label: 'Type de document' },
  { key: 'issuer', label: 'Émetteur' },
  { key: 'documentNumber', label: 'Numéro du document', secret: true },
  { key: 'issuedAt', label: "Date d'émission" },
]

/** Clés gérées à part (listes) ou métadonnées sans diff utile. */
const HANDLED_KEYS = new Set([
  'tags',
  'urls',
  'customFields',
  'attachments',
  'codes',
  'id',
  'vaultId',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'syncConflict',
  'pinnedAt',
  'templateId',
  'relatedIds',
])

const DOCUMENT_KIND_LABELS: Record<string, string> = {
  identity: 'Identité',
  contract: 'Contrat',
  invoice: 'Facture',
  certificate: 'Certificat',
  other: 'Autre',
}

/**
 * Nom sensible : même motif que le dialogue de résolution de conflit
 * (mots nus `key` et `code` inclus), appliqué aux libellés de champs
 * personnalisés, aux noms de champs inconnus et aux paramètres de query.
 */
const SENSITIVE_KEY =
  /password|passwd|secret|pin|cvc|cvv|private[_-]?key|credential|totp|iban|number|code|licen[cs]e|api[_-]?key|key|token|urls?/i

const URL_CREDENTIALS = /:\/\/([^/\s:@]+):[^/\s@]*@/g
const QUERY_PARAMS = /([?&#]([^=&\s]*)=)([^&\s]+)/g

/**
 * Mot de passe d’une URL masqué, hôte conservé ; paramètre de query au
 * nom sensible masqué aussi (nom conservé, valeur remplacée).
 */
function maskUrlCredentials(value: string): string {
  return value
    .replace(URL_CREDENTIALS, '://$1:••••@')
    .replace(QUERY_PARAMS, (match, prefix: string, name: string) =>
      SENSITIVE_KEY.test(name) ? `${prefix}••••` : match,
    )
}

function isPresent(value: unknown): boolean {
  return value !== undefined && value !== null && value !== ''
}

/** Valeur affichable d’un scalaire non secret ; les booléens deviennent Oui/Non. */
function scalarDisplay(key: string, value: unknown): { text: string; boolean?: boolean } {
  if (typeof value === 'boolean') return { text: value ? 'Oui' : 'Non', boolean: true }
  if (key === 'type' && typeof value === 'string') {
    return { text: itemTypeLabel(value as ItemType) }
  }
  if (key === 'documentKind' && typeof value === 'string') {
    return { text: DOCUMENT_KIND_LABELS[value] ?? value }
  }
  if (typeof value === 'string') return { text: maskUrlCredentials(value) }
  if (typeof value === 'number') return { text: String(value) }
  return { text: maskUrlCredentials(JSON.stringify(value) ?? '') }
}

function pushScalar(
  out: HistoryDiffEntry[],
  spec: FieldSpec,
  previousValue: unknown,
  currentValue: unknown,
): void {
  const hadPrevious = isPresent(previousValue)
  const hasCurrent = isPresent(currentValue)
  if (!hadPrevious && !hasCurrent) return
  const kind: HistoryDiffKind = !hadPrevious
    ? 'added'
    : !hasCurrent
      ? 'removed'
      : 'modified'
  if (spec.secret) {
    if (kind === 'modified' && previousValue === currentValue) return
    out.push({ key: spec.key, label: spec.label, kind, secret: true })
    return
  }
  const nonScalar =
    (previousValue !== null && typeof previousValue === 'object') ||
    (currentValue !== null && typeof currentValue === 'object')
  if (nonScalar) {
    // Valeur non scalaire : comparaison interne seule, jamais sérialisée.
    if (
      kind === 'modified' &&
      JSON.stringify(previousValue) === JSON.stringify(currentValue)
    )
      return
    out.push({ key: spec.key, label: spec.label, kind, secret: true })
    return
  }
  const before = hadPrevious ? scalarDisplay(spec.key, previousValue) : undefined
  const after = hasCurrent ? scalarDisplay(spec.key, currentValue) : undefined
  if (kind === 'modified' && before?.text === after?.text) return
  out.push({
    key: spec.key,
    label: spec.label,
    kind,
    secret: false,
    ...(before ? { before: before.text } : {}),
    ...(after ? { after: after.text } : {}),
    ...(before?.boolean || after?.boolean ? { boolean: true } : {}),
  })
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === 'string' && entry !== '')
}

/** Occurrences excédentaires en multiensemble (le réordonnancement seul est sans effet). */
function multisetExcess(
  before: string[],
  after: string[],
): { removed: Array<{ value: string; index: number }>; added: Array<{ value: string; index: number }> } {
  const countOf = (list: string[]) => {
    const counts = new Map<string, number>()
    for (const value of list) counts.set(value, (counts.get(value) ?? 0) + 1)
    return counts
  }
  const removed: Array<{ value: string; index: number }> = []
  const available = countOf(after)
  before.forEach((value, index) => {
    const rest = available.get(value) ?? 0
    if (rest > 0) available.set(value, rest - 1)
    else removed.push({ value, index })
  })
  const added: Array<{ value: string; index: number }> = []
  const availableBefore = countOf(before)
  after.forEach((value, index) => {
    const rest = availableBefore.get(value) ?? 0
    if (rest > 0) availableBefore.set(value, rest - 1)
    else added.push({ value, index })
  })
  return { removed, added }
}

function diffTags(out: HistoryDiffEntry[], previous: unknown, current: unknown): void {
  const { removed, added } = multisetExcess(stringList(previous), stringList(current))
  // Clé par index stable uniquement : jamais la valeur d’étiquette.
  for (const { value, index } of removed) {
    out.push({
      key: `tag-remove-${index}`,
      label: 'Étiquettes',
      kind: 'removed',
      secret: false,
      before: maskUrlCredentials(value),
    })
  }
  for (const { value, index } of added) {
    out.push({
      key: `tag-add-${index}`,
      label: 'Étiquettes',
      kind: 'added',
      secret: false,
      after: maskUrlCredentials(value),
    })
  }
}

function diffUrls(out: HistoryDiffEntry[], previous: unknown, current: unknown): void {
  const { removed, added } = multisetExcess(stringList(previous), stringList(current))
  for (const { value, index } of removed) {
    out.push({
      key: `url-removed-${index}`,
      label: 'Adresses (sites)',
      kind: 'removed',
      secret: false,
      before: maskUrlCredentials(value),
    })
  }
  for (const { value, index } of added) {
    out.push({
      key: `url-added-${index}`,
      label: 'Adresses (sites)',
      kind: 'added',
      secret: false,
      after: maskUrlCredentials(value),
    })
  }
}

function isSecretCustomField(field: CustomField): boolean {
  // Convention existante : type secret ou IBAN, et libellé sensible selon
  // le même motif que le dialogue de conflit (token, API key, accessKey,
  // recoveryCode… restent masqués même en type texte).
  return (
    isSecretFieldType(field.type) ||
    field.type === 'reference' ||
    field.type === 'file' ||
    field.type === 'iban' ||
    (typeof field.label === 'string' && SENSITIVE_KEY.test(field.label))
  )
}

interface AttachmentSnapshot {
  id: string
  name: string
  size: number
}

function attachmentSnapshots(value: unknown): AttachmentSnapshot[] {
  if (!Array.isArray(value)) return []
  const snapshots: AttachmentSnapshot[] = []
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    if (typeof record.id !== 'string') continue
    snapshots.push({
      id: record.id,
      name: typeof record.name === 'string' ? record.name : '',
      size: typeof record.size === 'number' ? record.size : 0,
    })
  }
  return snapshots
}

/** Nom et taille seulement : aucun contenu ni métadonnée de stockage ne sort. */
function attachmentDisplay(snapshot: AttachmentSnapshot): string {
  return `${maskUrlCredentials(snapshot.name)} (${formatBytes(snapshot.size)})`
}

function diffAttachments(
  out: HistoryDiffEntry[],
  previous: unknown,
  current: unknown,
): void {
  const before = attachmentSnapshots(previous)
  const after = attachmentSnapshots(current)
  const afterById = new Map(after.map((entry) => [entry.id, entry]))
  const beforeIds = new Set(before.map((entry) => entry.id))
  // Clés par index stable uniquement (même convention que les étiquettes) :
  // jamais l’id de pièce jointe, sérialisé tel quel dans le diff sinon.
  before.forEach((entry, index) => {
    const currentEntry = afterById.get(entry.id)
    if (!currentEntry) {
      out.push({
        key: `attachment-remove-${index}`,
        label: 'Pièces jointes',
        kind: 'removed',
        secret: false,
        before: attachmentDisplay(entry),
      })
    } else if (currentEntry.name !== entry.name || currentEntry.size !== entry.size) {
      out.push({
        key: `attachment-modify-${index}`,
        label: 'Pièces jointes',
        kind: 'modified',
        secret: false,
        before: attachmentDisplay(entry),
        after: attachmentDisplay(currentEntry),
      })
    }
  })
  after.forEach((entry, index) => {
    if (!beforeIds.has(entry.id)) {
      out.push({
        key: `attachment-add-${index}`,
        label: 'Pièces jointes',
        kind: 'added',
        secret: false,
        after: attachmentDisplay(entry),
      })
    }
  })
}

function diffCustomFields(
  out: HistoryDiffEntry[],
  previous: unknown,
  current: unknown,
): void {
  const before = (Array.isArray(previous) ? previous : []) as CustomField[]
  const after = (Array.isArray(current) ? current : []) as CustomField[]
  const afterById = new Map(after.map((field) => [field.id, field]))
  const beforeIds = new Set(before.map((field) => field.id))

  const pushField = (
    field: CustomField,
    kind: HistoryDiffKind,
    secret: boolean,
    beforeValue?: string,
    afterValue?: string,
  ) => {
    const checkbox = field.type === 'checkbox'
    const display = (value: string | undefined) =>
      checkbox && value !== undefined ? (value === 'true' ? 'Oui' : 'Non') : value
    out.push({
      key: `custom:${field.id}`,
      label: maskUrlCredentials(field.label || 'Champ personnalisé'),
      kind,
      secret,
      ...(secret ? {} : beforeValue !== undefined ? { before: display(maskUrlCredentials(beforeValue)) } : {}),
      ...(secret ? {} : afterValue !== undefined ? { after: display(maskUrlCredentials(afterValue)) } : {}),
      ...(checkbox && !secret ? { boolean: true } : {}),
    })
  }

  for (const field of before) {
    const currentField = afterById.get(field.id)
    const secret =
      isSecretCustomField(field) ||
      (currentField !== undefined && isSecretCustomField(currentField))
    if (!currentField) {
      if (isPresent(field.value)) pushField(field, 'removed', secret, field.value)
      continue
    }
    const currentLabel = currentField.label || field.label || 'Champ personnalisé'
    if ((field.label ?? '') !== (currentField.label ?? '')) {
      out.push({
        key: `custom:${field.id}:label`,
        label: `${maskUrlCredentials(currentLabel)} — libellé du champ`,
        kind: 'modified',
        secret: false,
        ...(field.label ? { before: maskUrlCredentials(field.label) } : {}),
        ...(currentField.label ? { after: maskUrlCredentials(currentField.label) } : {}),
      })
    }
    if (field.type !== currentField.type) {
      out.push({
        key: `custom:${field.id}:type`,
        label: `${maskUrlCredentials(currentLabel)} — type du champ`,
        kind: 'modified',
        secret: false,
        before: CUSTOM_FIELD_TYPE_LABELS[field.type] ?? field.type,
        after: CUSTOM_FIELD_TYPE_LABELS[currentField.type] ?? currentField.type,
      })
    }
    const hadPrevious = isPresent(field.value)
    const hasCurrent = isPresent(currentField.value)
    if (hadPrevious && hasCurrent && field.value !== currentField.value) {
      pushField(currentField, 'modified', secret, field.value, currentField.value)
    } else if (!hadPrevious && hasCurrent) {
      pushField(currentField, 'added', secret, undefined, currentField.value)
    } else if (hadPrevious && !hasCurrent) {
      pushField(currentField, 'removed', secret, field.value)
    }
    if ((field.expiresAt ?? '') !== (currentField.expiresAt ?? '')) {
      const label = maskUrlCredentials(
        currentField.label || field.label || 'Champ personnalisé',
      )
      const hadDate = isPresent(field.expiresAt)
      const hasDate = isPresent(currentField.expiresAt)
      out.push({
        key: `custom:${field.id}:expiresAt`,
        label: `${label} — échéance`,
        kind: !hadDate ? 'added' : !hasDate ? 'removed' : 'modified',
        // Même classification que la valeur : les dates d’un champ secret
        // sont masquées comme sa valeur.
        secret,
        ...(secret ? {} : hadDate ? { before: field.expiresAt } : {}),
        ...(secret ? {} : hasDate ? { after: currentField.expiresAt } : {}),
      })
    }
  }
  for (const field of after) {
    if (!beforeIds.has(field.id) && isPresent(field.value)) {
      pushField(field, 'added', isSecretCustomField(field), undefined, field.value)
    }
  }
}

interface RecoveryCodeSnapshot {
  id: string
  code: string
  usedAt: string | null
}

function diffRecoveryCodes(
  out: HistoryDiffEntry[],
  previous: unknown,
  current: unknown,
): void {
  if (!Array.isArray(previous) && !Array.isArray(current)) return
  const before = (Array.isArray(previous) ? previous : []) as RecoveryCodeSnapshot[]
  const after = (Array.isArray(current) ? current : []) as RecoveryCodeSnapshot[]
  const afterById = new Map(after.map((entry) => [entry.id, entry]))
  const beforeIds = new Set(before.map((entry) => entry.id))
  for (const entry of before) {
    const currentEntry = afterById.get(entry.id)
    if (!currentEntry) {
      out.push({ key: `code:${entry.id}`, label: 'Codes de secours', kind: 'removed', secret: true })
    } else if (currentEntry.code !== entry.code || currentEntry.usedAt !== entry.usedAt) {
      out.push({ key: `code:${entry.id}`, label: 'Codes de secours', kind: 'modified', secret: true })
    }
  }
  for (const entry of after) {
    if (!beforeIds.has(entry.id)) {
      out.push({ key: `code:${entry.id}`, label: 'Codes de secours', kind: 'added', secret: true })
    }
  }
}

/**
 * Diff entre une version précédente (`previous`) et l’élément actuel
 * (`current`). « Ajouté » = présent dans `current` seulement ; une
 * chaîne vide vaut absence. Voir l’en-tête du module pour la garantie
 * exacte de masquage (classification par type ou par nom, champs
 * inconnus non scalaires jamais sérialisés).
 */
export function diffItemVersions(
  previous: ItemContent,
  current: ItemContent,
): HistoryDiffEntry[] {
  const prev = previous as Record<string, unknown>
  const curr = current as Record<string, unknown>
  const out: HistoryDiffEntry[] = []

  for (const spec of FIELD_SPECS) {
    if (spec.key in prev || spec.key in curr) {
      pushScalar(out, spec, prev[spec.key], curr[spec.key])
    }
  }
  diffTags(out, prev.tags, curr.tags)
  diffUrls(out, prev.urls, curr.urls)
  diffCustomFields(out, prev.customFields, curr.customFields)
  diffAttachments(out, prev.attachments, curr.attachments)
  diffRecoveryCodes(out, prev.codes, curr.codes)

  // Champs futurs ou inconnus : le nom sensible suit la convention du
  // dialogue de conflit ; une valeur non scalaire n’est jamais
  // sérialisée, quel que soit le nom. Le nom sérialisé (clé et libellé)
  // passe par le masquage d’identifiants d’URL.
  const known = new Set([...FIELD_SPECS.map((spec) => spec.key), ...HANDLED_KEYS])
  const extraKeys = [...Object.keys(prev), ...Object.keys(curr).filter((key) => !(key in prev))]
    .filter((key) => !known.has(key))
    .sort()
  for (const key of extraKeys) {
    const maskedKey = maskUrlCredentials(key)
    const previousValue = prev[key]
    const currentValue = curr[key]
    const nonScalar =
      (previousValue !== null && typeof previousValue === 'object') ||
      (currentValue !== null && typeof currentValue === 'object')
    if (nonScalar) {
      const hadPrevious = isPresent(previousValue)
      const hasCurrent = isPresent(currentValue)
      if (!hadPrevious && !hasCurrent) continue
      if (
        hadPrevious &&
        hasCurrent &&
        JSON.stringify(previousValue) === JSON.stringify(currentValue)
      )
        continue
      out.push({
        key: maskedKey,
        label: maskedKey,
        kind: !hadPrevious ? 'added' : !hasCurrent ? 'removed' : 'modified',
        secret: true,
      })
      continue
    }
    pushScalar(
      out,
      { key: maskedKey, label: maskedKey, secret: SENSITIVE_KEY.test(key) },
      previousValue,
      currentValue,
    )
  }
  return out
}
