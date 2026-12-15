import type { MessageKey } from './i18n'
import type { ItemType, VaultItem } from './types'

export type ItemFilter =
  | 'all'
  | 'favorites'
  | 'recent'
  | 'expiring'
  | 'trash'
  | ItemType

/** Libellés partagés par la navigation et l’en-tête de la bibliothèque. */
export const FILTER_LABELS: Record<ItemFilter, string> = {
  all: 'Tous les éléments',
  favorites: 'Favoris',
  recent: 'Récents',
  expiring: 'Bientôt expirés',
  trash: 'Corbeille',
  login: 'Connexions',
  card: 'Cartes',
  note: 'Notes',
  identity: 'Identités',
  'bank-account': 'Comptes et cartes',
  passkey: 'Passkeys',
  'ssh-key': 'Clés SSH',
  wifi: 'Wi-Fi',
  'api-credential': 'Identifiants d’API',
  'software-license': 'Licences logicielles',
  document: 'Documents',
  'recovery-codes': 'Codes de secours',
}

export const FILTER_MESSAGE_KEYS: Record<ItemFilter, MessageKey> = {
  all: 'filter.all',
  favorites: 'filter.favorites',
  recent: 'filter.recent',
  expiring: 'filter.expiring',
  trash: 'filter.trash',
  login: 'filter.login',
  card: 'filter.card',
  note: 'filter.note',
  identity: 'filter.identity',
  'bank-account': 'filter.bankAccount',
  passkey: 'filter.passkey',
  'ssh-key': 'filter.sshKey',
  wifi: 'filter.wifi',
  'api-credential': 'filter.apiCredential',
  'software-license': 'filter.softwareLicense',
  document: 'filter.document',
  'recovery-codes': 'filter.recoveryCodes',
}

export function isItemFilter(value: string): value is ItemFilter {
  return Object.hasOwn(FILTER_LABELS, value)
}

/**
 * Le filtre « Comptes et cartes » regroupe le type fusionné et les anciennes
 * cartes créées avant la fusion. Les autres filtres restent stricts.
 */
export function itemTypeMatchesFilter(
  type: ItemType,
  filter: ItemFilter,
): boolean {
  if (filter === 'bank-account') {
    return type === 'bank-account' || type === 'card'
  }
  return type === filter
}

export type ItemSort =
  | 'last-used'
  | 'name-asc'
  | 'name-desc'
  | 'updated'
  | 'created'
  | 'type'

/**
 * Compteurs de corbeille par coffre pour le sélecteur de la vue
 * Corbeille (C09) : total tous coffres confondus, et un compteur par
 * coffre donné, initialisé à zéro même sans élément en corbeille.
 * Un élément dont le coffre n’est pas dans `vaultIds` est quand même
 * compté, sous son propre identifiant : `total` vaut toujours la
 * somme des compteurs de `byVault`.
 *
 * `excludedVaultIds` retire des coffres du compte (total et compteurs
 * par coffre, initialisés à zéro) : le vidage de corbeille exclut les
 * coffres partagés en lecture seule (`VaultProvider`), et le compteur
 * de sa confirmation suit le même périmètre. Le sélecteur de la vue,
 * lui, compte tout et n’utilise pas cette option.
 */
export function countTrashedByVault(
  items: readonly VaultItem[],
  vaultIds: readonly string[],
  options?: { excludedVaultIds?: readonly string[] },
): { total: number; byVault: Record<string, number> } {
  const excluded = new Set(options?.excludedVaultIds ?? [])
  const byVault: Record<string, number> = {}
  for (const vaultId of vaultIds) byVault[vaultId] = 0
  let total = 0
  for (const item of items) {
    if (!item.deletedAt) continue
    if (excluded.has(item.vaultId)) continue
    total += 1
    if (!Object.hasOwn(byVault, item.vaultId)) byVault[item.vaultId] = 0
    byVault[item.vaultId] += 1
  }
  return { total, byVault }
}

/** Options de tri proposées au-dessus de la liste. */
export const SORT_LABELS: Record<ItemSort, string> = {
  'last-used': 'Dernière utilisation',
  'name-asc': 'Nom A–Z',
  'name-desc': 'Nom Z–A',
  updated: 'Modifiés',
  created: 'Créés',
  type: 'Par type',
}

export const SORT_MESSAGE_KEYS: Record<ItemSort, MessageKey> = {
  'last-used': 'vault.sort.lastUsed',
  'name-asc': 'vault.sort.nameAsc',
  'name-desc': 'vault.sort.nameDesc',
  updated: 'vault.sort.updated',
  created: 'vault.sort.created',
  type: 'vault.sort.type',
}
