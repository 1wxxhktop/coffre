/**
 * Fusion pure de deux éléments doublons (C08).
 *
 * Aucun secret n’est journalisé ni exposé par le résumé : il ne contient que
 * des noms de champs et des compteurs, jamais de valeurs. La fonction ne
 * ne mute ni le survivant ni le doublon, et ne touche pas au coffre chiffré :
 * la réécriture des versions et des pièces jointes vit dans `vault.ts`.
 */

import {
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_CUSTOM_FIELDS,
  type AttachmentMeta,
  type VaultItem,
} from './types'

export type MergeRefusalCode =
  | 'passkey'
  | 'same-item'
  | 'type-mismatch'
  | 'deleted'

export class MergeRefusedError extends Error {
  readonly code: MergeRefusalCode

  constructor(code: MergeRefusalCode, message: string) {
    super(message)
    this.name = 'MergeRefusedError'
    this.code = code
  }
}

export interface MergeSummary {
  /** Noms des champs simples remplis depuis le doublon (jamais leurs valeurs). */
  filledFields: string[]
  favoriteAdded: boolean
  tagsAdded: number
  urlsAdded: number
  customFieldsAdded: number
  customFieldsFilled: number
  attachmentsAdded: number
  relatedAdded: number
  recoveryCodesAdded: number
}

const MAX_URLS = 30
const MAX_RELATED = 50
const MAX_RECOVERY_CODES = 100

/** Clés de déduplication d’une pièce jointe : empreinte, blob et identifiant sont croisés. */
function attachmentDedupKeys(attachment: AttachmentMeta): string[] {
  const keys: string[] = []
  const sha256 = attachment.sha256?.trim().toLowerCase()
  if (sha256) keys.push('sha256:' + sha256)
  if (attachment.blobId) keys.push('blob:' + attachment.blobId)
  keys.push('id:' + attachment.id)
  return keys
}

/** Clé principale de déduplication : SHA-256 si présent, sinon blob, sinon identifiant. */
export function attachmentDedupKey(attachment: AttachmentMeta): string {
  const sha256 = attachment.sha256?.trim().toLowerCase()
  if (sha256) return 'sha256:' + sha256
  if (attachment.blobId) return 'blob:' + attachment.blobId
  return 'id:' + attachment.id
}

function customFieldKey(field: { id: string; label: string }): string {
  const label = field.label.trim().toLowerCase().replace(/\s+/g, ' ')
  return label || 'id:' + field.id
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  return false
}

function isNonEmptyValue(value: unknown): boolean {
  if (typeof value === 'string') return value.trim() !== ''
  if (Array.isArray(value)) return value.length > 0
  return value !== undefined && value !== null
}

/**
 * Refuse toute fusion dangereuse ou ambiguë. Les passkeys sont refusées des
 * deux côtés : leur clé privée ne doit jamais être recopiée d’un élément à
 * l’autre, même par simple remplissage de champ vide.
 */
export function assertMergeableItems(survivor: VaultItem, duplicate: VaultItem): void {
  if (survivor.type === 'passkey' || duplicate.type === 'passkey') {
    throw new MergeRefusedError(
      'passkey',
      'Les passkeys ne peuvent pas être fusionnées.',
    )
  }
  if (survivor.id === duplicate.id) {
    throw new MergeRefusedError(
      'same-item',
      'Un élément ne peut pas être fusionné avec lui-même.',
    )
  }
  if (survivor.type !== duplicate.type) {
    throw new MergeRefusedError(
      'type-mismatch',
      'Seuls des éléments du même type peuvent être fusionnés.',
    )
  }
  if (survivor.deletedAt || duplicate.deletedAt) {
    throw new MergeRefusedError(
      'deleted',
      'Un élément en corbeille ne peut pas participer à une fusion.',
    )
  }
}

const SPECIAL_KEYS = new Set([
  'id',
  'vaultId',
  // Marqueur de conflit de synchronisation (Q9) : il appartient au seul
  // élément qui le porte et ne doit jamais être recopié sur le survivant.
  'syncConflict',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'favorite',
  'tags',
  'customFields',
  'attachments',
  'relatedIds',
  'urls',
  'codes',
])

/**
 * Fusionne `duplicate` dans `survivor` et retourne le nouvel élément ainsi
 * que le résumé des apports. Le survivant garde son identifiant, son coffre,
 * son type et ses dates ; ses valeurs non vides ne sont jamais écrasées.
 */
export function mergeDuplicateItems(
  survivor: VaultItem,
  duplicate: VaultItem,
): { item: VaultItem; summary: MergeSummary } {
  assertMergeableItems(survivor, duplicate)

  const summary: MergeSummary = {
    filledFields: [],
    favoriteAdded: false,
    tagsAdded: 0,
    urlsAdded: 0,
    customFieldsAdded: 0,
    customFieldsFilled: 0,
    attachmentsAdded: 0,
    relatedAdded: 0,
    recoveryCodesAdded: 0,
  }

  const merged = {
    ...(survivor as unknown as Record<string, unknown>),
  } as Record<string, unknown>
  const duplicateRecord = duplicate as unknown as Record<string, unknown>

  // Champs simples manquants : remplis depuis le doublon. Les booléens ne
  // sont pas remplis (un `false` est une valeur délibérée) et le favori
  // est traité en union ci-dessous.
  for (const key of Object.keys(duplicateRecord)) {
    if (SPECIAL_KEYS.has(key)) continue
    const duplicateValue = duplicateRecord[key]
    if (typeof duplicateValue === 'boolean') continue
    if (isEmptyValue(merged[key]) && isNonEmptyValue(duplicateValue)) {
      merged[key] = Array.isArray(duplicateValue) ? [...duplicateValue] : duplicateValue
      summary.filledFields.push(key)
    }
  }

  // Étiquettes et favori : union.
  const tags = [...new Set([...(survivor.tags ?? []), ...(duplicate.tags ?? [])])]
  summary.tagsAdded = tags.filter((tag) => !survivor.tags.includes(tag)).length
  merged.tags = tags
  merged.favorite = Boolean(survivor.favorite || duplicate.favorite)
  summary.favoriteAdded = Boolean(!survivor.favorite && duplicate.favorite)

  // Adresses : union des chaînes non vides, dédupliquées sans tenir compte de la casse.
  const survivorUrls = (survivor as { urls?: string[] }).urls
  const duplicateUrls = (duplicate as { urls?: string[] }).urls
  if (survivorUrls !== undefined || duplicateUrls !== undefined) {
    const seen = new Set<string>()
    const urls: string[] = []
    for (const url of [...(survivorUrls ?? []), ...(duplicateUrls ?? [])]) {
      const trimmed = url.trim()
      const key = trimmed.toLowerCase()
      if (!trimmed || seen.has(key)) continue
      seen.add(key)
      urls.push(url)
      if (urls.length >= MAX_URLS) break
    }
    summary.urlsAdded = Math.max(
      0,
      urls.length - (survivorUrls ?? []).filter((url) => url.trim()).length,
    )
    merged.urls = urls
  }

  // Champs personnalisés : rapprochés par libellé normalisé. Un champ du
  // survivant vide est rempli ; un libellé absent est ajouté ; une valeur
  // existante n’est jamais remplacée.
  const customFields = survivor.customFields.map((field) => ({ ...field }))
  const customIndex = new Map<string, number>()
  customFields.forEach((field, index) => {
    const key = customFieldKey(field)
    if (!customIndex.has(key)) customIndex.set(key, index)
  })
  for (const field of duplicate.customFields) {
    const key = customFieldKey(field)
    const index = customIndex.get(key)
    if (index === undefined) {
      if (customFields.length >= MAX_CUSTOM_FIELDS) continue
      customIndex.set(key, customFields.length)
      customFields.push({ ...field })
      summary.customFieldsAdded += 1
      continue
    }
    const target = customFields[index]
    if (!target.value.trim() && field.value.trim()) {
      target.value = field.value
      target.type = field.type
      if (!target.expiresAt && field.expiresAt) target.expiresAt = field.expiresAt
      summary.customFieldsFilled += 1
    }
  }
  merged.customFields = customFields

  // Pièces jointes : union dédupliquée par empreinte (voir `attachmentDedupKey`).
  const attachments = survivor.attachments.map((attachment) => ({ ...attachment }))
  const seenAttachments = new Set(
    attachments.flatMap((attachment) => attachmentDedupKeys(attachment)),
  )
  for (const attachment of duplicate.attachments) {
    const keys = attachmentDedupKeys(attachment)
    if (keys.some((key) => seenAttachments.has(key))) continue
    if (attachments.length >= MAX_ATTACHMENTS_PER_ITEM) continue
    for (const key of keys) seenAttachments.add(key)
    attachments.push({ ...attachment })
    summary.attachmentsAdded += 1
  }
  merged.attachments = attachments

  // Éléments liés : union, sans le doublon lui-même (il part en corbeille)
  // ni le survivant.
  const related = new Set<string>()
  for (const id of [...(survivor.relatedIds ?? []), ...(duplicate.relatedIds ?? [])]) {
    if (id && id !== survivor.id && id !== duplicate.id) related.add(id)
  }
  const relatedIds = [...related].slice(0, MAX_RELATED)
  summary.relatedAdded = relatedIds.filter(
    (id) => !(survivor.relatedIds ?? []).includes(id),
  ).length
  merged.relatedIds = relatedIds

  // Codes de secours : union par valeur, pour ne pas perdre de code utilisable.
  type CodeEntry = { id: string; code: string; usedAt: string | null }
  const survivorCodes = (survivor as { codes?: CodeEntry[] }).codes
  const duplicateCodes = (duplicate as { codes?: CodeEntry[] }).codes
  if (Array.isArray(survivorCodes) || Array.isArray(duplicateCodes)) {
    const codes: CodeEntry[] = (Array.isArray(survivorCodes) ? survivorCodes : []).map(
      (entry) => ({ ...entry }),
    )
    const seenCodes = new Set(codes.map((entry) => entry.code))
    for (const entry of Array.isArray(duplicateCodes) ? duplicateCodes : []) {
      if (!entry.code || seenCodes.has(entry.code)) continue
      if (codes.length >= MAX_RECOVERY_CODES) continue
      seenCodes.add(entry.code)
      codes.push({ ...entry })
      summary.recoveryCodesAdded += 1
    }
    merged.codes = codes
  }

  merged.id = survivor.id
  merged.vaultId = survivor.vaultId
  merged.type = survivor.type
  merged.createdAt = survivor.createdAt
  merged.updatedAt = survivor.updatedAt
  merged.deletedAt = null

  return { item: merged as unknown as VaultItem, summary }
}

/** Fusionne successivement plusieurs doublons dans le survivant (aperçu et groupes). */
export function mergeDuplicateGroup(
  survivor: VaultItem,
  duplicates: VaultItem[],
): { item: VaultItem; summary: MergeSummary } {
  let item = survivor
  const summary: MergeSummary = {
    filledFields: [],
    favoriteAdded: false,
    tagsAdded: 0,
    urlsAdded: 0,
    customFieldsAdded: 0,
    customFieldsFilled: 0,
    attachmentsAdded: 0,
    relatedAdded: 0,
    recoveryCodesAdded: 0,
  }
  for (const duplicate of duplicates) {
    const result = mergeDuplicateItems(item, duplicate)
    item = result.item
    for (const field of result.summary.filledFields) {
      if (!summary.filledFields.includes(field)) summary.filledFields.push(field)
    }
    summary.favoriteAdded ||= result.summary.favoriteAdded
    summary.tagsAdded += result.summary.tagsAdded
    summary.urlsAdded += result.summary.urlsAdded
    summary.customFieldsAdded += result.summary.customFieldsAdded
    summary.customFieldsFilled += result.summary.customFieldsFilled
    summary.attachmentsAdded += result.summary.attachmentsAdded
    summary.relatedAdded += result.summary.relatedAdded
    summary.recoveryCodesAdded += result.summary.recoveryCodesAdded
  }
  return { item, summary }
}

/**
 * Survivant proposé par défaut : favori d’abord, puis le plus récemment
 * modifié. Déterministe, sans valeur de secret dans le choix.
 */
export function defaultMergeSurvivorId(items: VaultItem[]): string {
  const sorted = [...items].sort((a, b) => {
    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
    return b.updatedAt.localeCompare(a.updatedAt)
  })
  return sorted[0]?.id ?? ''
}
