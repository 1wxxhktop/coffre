import type { VaultItem } from './types'

/**
 * Éléments épinglés (C11) : l’épinglage est porté par le champ optionnel
 * `pinnedAt` du contenu chiffré de l’élément, comme le favori. L’ordre de
 * la liste est l’ordre croissant des horodatages ; réordonner échange les
 * valeurs adjacentes. Logique pure : aucune écriture, aucune lecture de
 * stockage — l’appelant persiste via l’action `updateItem` existante.
 */
export interface PinAssignment {
  id: string
  pinnedAt: string
}

/** Vrai quand l’élément porte un horodatage d’épinglage exploitable. */
export function isPinned(item: Pick<VaultItem, 'pinnedAt'>): boolean {
  return typeof item.pinnedAt === 'string' && item.pinnedAt.length > 0
}

/** Ordre des unités de code : déterministe, indépendant de la locale. */
function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * Éléments épinglés et actifs, dans l’ordre d’épinglage. À horodatage égal,
 * le titre puis l’identifiant départagent par ordre des unités de code
 * (jamais selon la locale de l’appareil) : deux appareils ordonnent pareil.
 * Les éléments en corbeille sont exclus (leur épingle reparaît à la restauration).
 */
export function pinnedItems(items: readonly VaultItem[]): VaultItem[] {
  return items
    .filter((item) => !item.deletedAt && isPinned(item))
    .sort((a, b) => {
      const pinnedA = a.pinnedAt ?? ''
      const pinnedB = b.pinnedAt ?? ''
      if (pinnedA !== pinnedB) return pinnedA < pinnedB ? -1 : 1
      const byTitle = compareCodeUnits(a.title, b.title)
      if (byTitle !== 0) return byTitle
      return compareCodeUnits(a.id, b.id)
    })
}

/**
 * Horodatage à poser pour un nouvel épinglage : maintenant, mais
 * strictement après toutes les épingles existantes (deux épinglages dans
 * la même milliseconde gardent l’ordre de pose).
 */
export function nextPinAt(
  items: readonly VaultItem[],
  now: Date = new Date(),
): string {
  let candidate = now.getTime()
  for (const item of items) {
    if (!isPinned(item)) continue
    const existing = Date.parse(item.pinnedAt ?? '')
    if (Number.isFinite(existing) && existing >= candidate) {
      candidate = existing + 1
    }
  }
  return new Date(candidate).toISOString()
}

/**
 * Échange des `pinnedAt` entre l’élément à `index` et sa voisine dans le
 * sens `direction`. Hors bornes ou élément non épinglé : aucune écriture.
 */
export function pinSwapAssignments(
  ordered: readonly VaultItem[],
  index: number,
  direction: -1 | 1,
): PinAssignment[] {
  const otherIndex = index + direction
  if (
    index < 0 ||
    otherIndex < 0 ||
    index >= ordered.length ||
    otherIndex >= ordered.length
  ) {
    return []
  }
  const current = ordered[index]
  const other = ordered[otherIndex]
  if (!current || !other || !isPinned(current) || !isPinned(other)) return []
  return [
    { id: current.id, pinnedAt: other.pinnedAt ?? '' },
    { id: other.id, pinnedAt: current.pinnedAt ?? '' },
  ]
}

/**
 * Prévalidation d’un réordonnancement (correctif d’audit C11) : chaque
 * élément touché par l’échange doit exister et appartenir à un coffre en
 * écriture. L’appelant ne persiste l’échange que si c’est vrai pour
 * l’ensemble — sinon il refuse sans aucune écriture, plutôt que de
 * risquer un demi-échange (la seconde écriture heurtant le refus en
 * lecture seule au niveau du coffre, dernière garde conservée).
 * Vrai à vide : sans affectation, il n’y a de toute façon rien à écrire.
 */
export function canApplyPinSwap(
  assignments: readonly PinAssignment[],
  items: readonly Pick<VaultItem, 'id' | 'vaultId'>[],
  isVaultWritable: (vaultId: string) => boolean,
): boolean {
  const vaultById = new Map(items.map((item) => [item.id, item.vaultId]))
  return assignments.every((assignment) => {
    const vaultId = vaultById.get(assignment.id)
    return vaultId !== undefined && isVaultWritable(vaultId)
  })
}
