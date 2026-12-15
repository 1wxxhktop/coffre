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

/**
 * Éléments épinglés et actifs, dans l’ordre d’épinglage. À horodatage égal,
 * le titre puis l’identifiant départagent de façon stable. Les éléments en
 * corbeille sont exclus (leur épingle reparaît à la restauration).
 */
export function pinnedItems(items: readonly VaultItem[]): VaultItem[] {
  return items
    .filter((item) => !item.deletedAt && isPinned(item))
    .sort((a, b) => {
      const pinnedA = a.pinnedAt ?? ''
      const pinnedB = b.pinnedAt ?? ''
      if (pinnedA !== pinnedB) return pinnedA < pinnedB ? -1 : 1
      const byTitle = a.title.localeCompare(b.title)
      if (byTitle !== 0) return byTitle
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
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