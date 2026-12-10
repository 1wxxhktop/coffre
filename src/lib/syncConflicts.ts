import type { VaultItem } from './types'

/**
 * Éléments porteurs d’un conflit de synchronisation en attente d’examen :
 * le marqueur `syncConflict` posé lors d’une fusion est la source fiable
 * (contrairement au seul compteur local des conflits archivés lors de la
 * dernière synchronisation). Les éléments en corbeille sont exclus : ils ne
 * sont pas proposés à l’examen tant qu’ils restent supprimés.
 *
 * Fonction pure : elle ne modifie pas la liste reçue.
 */
export function pendingConflictItems(items: VaultItem[]): VaultItem[] {
  return items.filter((item) => item.syncConflict && !item.deletedAt)
}
