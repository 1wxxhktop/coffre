/**
 * Assistant de migration (U01) : logique pure d'aperçu, de doublons par
 * élément et de rapport, construite sur les brouillons déjà parsés en
 * mémoire (ParsedImport). Aucun de ces utilitaires n'écrit dans le
 * coffre : l'écriture reste l'appel importItems du flux, déclenché
 * uniquement après la confirmation explicite de l'étape 5.
 *
 * L'aperçu n'expose que titres, identifiants par type et noms/tailles des
 * pièces jointes : aucun mot de passe, secret ou numéro complet n'est
 * lu ici.
 */

import {
  dedupeImport,
  type ImportedAttachment,
  type ParsedImport,
} from './import'
import type { ItemDraft, ItemType, VaultItem } from './types'

export type MigrationDuplicateChoice = 'skip' | 'copy'

export interface MigrationPreviewAttachment {
  name: string
  size: number
}

export interface MigrationPreviewEntry {
  index: number
  title: string
  identifier: string
  type: ItemType
  attachments: MigrationPreviewAttachment[]
}

export interface MigrationPreview {
  total: number
  format: ParsedImport['format']
  source: ParsedImport['source']
  entries: MigrationPreviewEntry[]
  byType: Array<{ type: ItemType; count: number }>
  attachmentCount: number
  warnings: string[]
}

/**
 * Identifiant affichable dans l'aperçu, par type. Volontairement réduit
 * aux champs non secrets : jamais le mot de passe, le secret, la clé
 * privée ni le numéro complet d'une carte ou d'un document.
 */
export function migrationPreviewIdentifier(draft: ItemDraft): string {
  switch (draft.type) {
    case 'login':
      return draft.username
    case 'card':
      return draft.cardholder
    case 'identity':
      return draft.email
    case 'bank-account':
      return draft.username || draft.accountHolder
    case 'passkey':
      return draft.userName || draft.rpId
    case 'ssh-key':
      return draft.comment
    case 'wifi':
      return draft.ssid
    case 'api-credential':
      return draft.keyId
    case 'software-license':
      return draft.licensedTo
    case 'document':
      return draft.issuer
    case 'note':
    case 'recovery-codes':
      return ''
  }
}

/** Aperçu détaillé d'un import parsé, sans aucun secret. */
export function buildMigrationPreview(parsed: ParsedImport): MigrationPreview {
  const attachmentsByIndex = new Map<number, MigrationPreviewAttachment[]>()
  for (const attachment of parsed.attachments ?? []) {
    const entry = {
      name: attachment.name,
      size: attachment.bytes.byteLength,
    }
    const list = attachmentsByIndex.get(attachment.itemIndex)
    if (list) list.push(entry)
    else attachmentsByIndex.set(attachment.itemIndex, [entry])
  }

  const entries: MigrationPreviewEntry[] = parsed.items.map((draft, index) => ({
    index,
    title: draft.title,
    identifier: migrationPreviewIdentifier(draft),
    type: draft.type,
    attachments: attachmentsByIndex.get(index) ?? [],
  }))

  const counts = new Map<ItemType, number>()
  for (const draft of parsed.items) {
    counts.set(draft.type, (counts.get(draft.type) ?? 0) + 1)
  }

  return {
    total: parsed.items.length,
    format: parsed.format,
    source: parsed.source,
    entries,
    byType: [...counts.entries()].map(([type, count]) => ({ type, count })),
    attachmentCount: parsed.attachments?.length ?? 0,
    warnings: [...parsed.warnings],
  }
}

/**
 * Indexes des brouillons qui doublonnent un élément existant (ou un
 * élément précédent du même fichier), via le rapprochement existant
 * dedupeImport — aucune logique de comparaison dupliquée ici.
 */
export function findMigrationDuplicateIndexes(
  drafts: readonly ItemDraft[],
  existing: readonly VaultItem[],
): Set<number> {
  const { duplicates } = dedupeImport([...drafts], [...existing])
  const duplicateSet = new Set<ItemDraft>(duplicates)
  const indexes = new Set<number>()
  drafts.forEach((draft, index) => {
    if (duplicateSet.has(draft)) indexes.add(index)
  })
  return indexes
}

export interface MigrationFinalDrafts {
  drafts: ItemDraft[]
  sourceIndexes: number[]
  skippedDuplicateIndexes: number[]
  copiedDuplicateIndexes: number[]
}

/**
 * Brouillons à importer après les choix de l'étape « Doublons » : défaut
 * skip, copie suffixée (suffixe localisé fourni par l'appelant) quand
 * l'utilisateur choisit « Importer une copie ». Les brouillons d'origine
 * ne sont jamais mutés : une copie est un nouvel objet.
 */
export function buildMigrationFinalDrafts(
  drafts: readonly ItemDraft[],
  duplicateIndexes: ReadonlySet<number>,
  choices: Readonly<Record<number, MigrationDuplicateChoice>>,
  copySuffix: string,
): MigrationFinalDrafts {
  const finalDrafts: ItemDraft[] = []
  const sourceIndexes: number[] = []
  const skippedDuplicateIndexes: number[] = []
  const copiedDuplicateIndexes: number[] = []

  drafts.forEach((draft, index) => {
    if (!duplicateIndexes.has(index)) {
      finalDrafts.push(draft)
      sourceIndexes.push(index)
      return
    }
    if (choices[index] === 'copy') {
      copiedDuplicateIndexes.push(index)
      finalDrafts.push({
        ...draft,
        title: draft.title ? draft.title + copySuffix : draft.title,
      })
      sourceIndexes.push(index)
      return
    }
    skippedDuplicateIndexes.push(index)
  })

  return {
    drafts: finalDrafts,
    sourceIndexes,
    skippedDuplicateIndexes,
    copiedDuplicateIndexes,
  }
}

/**
 * Signature de l'ensemble final confirmé : coffre de destination et
 * brouillons après choix de doublons (titres — la copie suffixée change
 * le titre —, types et index d'origine). Aucun champ secret n'entre dans
 * la signature. Tout changement de choix ou de destination produit une
 * autre signature et invalide la confirmation cochée pour l'ancienne.
 */
export function migrationConfirmationSignature(
  vaultId: string,
  final: Pick<MigrationFinalDrafts, 'drafts' | 'sourceIndexes'>,
): string {
  return JSON.stringify({
    vaultId,
    entries: final.drafts.map((draft, index) => [
      final.sourceIndexes[index] ?? -1,
      draft.type,
      draft.title,
    ]),
  })
}

export interface MigrationDroppedAttachment {
  itemIndex: number
  title: string
  name: string
  size: number
}

/**
 * Rattache les pièces jointes aux brouillons finals (les copies suffixées
 * sont de nouveaux objets : le rattachement se fait par index d'origine,
 * pas par identité). Toute pièce jointe dont l'élément n'est pas importé
 * est rapportée nommément, jamais perdue en silence.
 */
export function remapMigrationAttachments(
  attachments: readonly ImportedAttachment[] | undefined,
  sourceIndexes: readonly number[],
  sourceTitles: readonly string[],
): { attachments: ImportedAttachment[]; dropped: MigrationDroppedAttachment[] } {
  const finalIndexBySource = new Map<number, number>()
  sourceIndexes.forEach((sourceIndex, finalIndex) => {
    finalIndexBySource.set(sourceIndex, finalIndex)
  })

  const remapped: ImportedAttachment[] = []
  const dropped: MigrationDroppedAttachment[] = []
  for (const attachment of attachments ?? []) {
    const finalIndex = finalIndexBySource.get(attachment.itemIndex)
    if (finalIndex === undefined) {
      dropped.push({
        itemIndex: attachment.itemIndex,
        title: sourceTitles[attachment.itemIndex] ?? '',
        name: attachment.name,
        size: attachment.bytes.byteLength,
      })
      continue
    }
    remapped.push({ ...attachment, itemIndex: finalIndex })
  }
  return { attachments: remapped, dropped }
}

export type MigrationReportReason = 'duplicate' | 'attachment' | 'warning'

export interface MigrationReportEntry {
  title: string
  identifier: string
  detail: string
  size?: number
}

export interface MigrationReportGroup {
  reason: MigrationReportReason
  entries: MigrationReportEntry[]
}

/**
 * Rapport de l'étape 6, regroupé par raison : doublons ignorés (choix de
 * l'étape 4) et pièces jointes non reprises, nommés élément par élément,
 * puis les avertissements généraux des parseurs et du coffre, listés tels
 * quels avec leur raison : ce sont des messages agrégés (ex. passkeys
 * Proton, pièces Enpass, corbeilles) que le parseur ne rattache pas à un
 * élément précis ; ils sont donc présentés comme des avertissements du
 * fichier, sans titre inventé. Les groupes vides sont omis.
 */
export function buildMigrationReport(input: {
  skippedDuplicates: readonly MigrationPreviewEntry[]
  droppedAttachments: readonly MigrationDroppedAttachment[]
  warnings: readonly string[]
}): MigrationReportGroup[] {
  const groups: MigrationReportGroup[] = []
  if (input.skippedDuplicates.length > 0) {
    groups.push({
      reason: 'duplicate',
      entries: input.skippedDuplicates.map((entry) => ({
        title: entry.title,
        identifier: entry.identifier,
        detail: '',
      })),
    })
  }
  if (input.droppedAttachments.length > 0) {
    groups.push({
      reason: 'attachment',
      entries: input.droppedAttachments.map((dropped) => ({
        title: dropped.title,
        identifier: '',
        detail: dropped.name,
        size: dropped.size,
      })),
    })
  }
  if (input.warnings.length > 0) {
    groups.push({
      reason: 'warning',
      entries: input.warnings.map((warning) => ({
        title: '',
        identifier: '',
        detail: warning,
      })),
    })
  }
  return groups
}

/* ------------------------------------------------------------------ */
/* Rappel « supprimer le fichier exporté » (état local)                */
/* ------------------------------------------------------------------ */

/**
 * Le rappel de suppression de l'étape 7 survit à la fermeture de
 * l'assistant tant qu'il n'est pas acquitté : seule sa présence (un
 * booléen, aucun nom de fichier ni titre) vit dans le stockage local,
 * jusqu'à l'acquittement. L'étape en cours de l'assistant, elle, n'est
 * jamais mémorisée.
 */
export const MIGRATION_DELETE_REMINDER_KEY =
  'coffre:migration:delete-file-reminder:v1'

export const MIGRATION_REMINDER_EVENT = 'coffre:migration-reminder'

function notifyMigrationReminder(): void {
  try {
    window.dispatchEvent(new Event(MIGRATION_REMINDER_EVENT))
  } catch {
    // Hors navigateur (tests de la logique pure) : rien à prévenir.
  }
}

export function hasPendingMigrationDeleteReminder(): boolean {
  try {
    return localStorage.getItem(MIGRATION_DELETE_REMINDER_KEY) === '1'
  } catch {
    return false
  }
}

export function setPendingMigrationDeleteReminder(): void {
  try {
    localStorage.setItem(MIGRATION_DELETE_REMINDER_KEY, '1')
  } catch {
    // Le stockage local peut être indisponible (mode privé).
  }
  notifyMigrationReminder()
}

export function clearPendingMigrationDeleteReminder(): void {
  try {
    localStorage.removeItem(MIGRATION_DELETE_REMINDER_KEY)
  } catch {
    // Voir ci-dessus.
  }
  notifyMigrationReminder()
}