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
 * Éléments en corbeille, éventuellement bornés à un coffre.
 * `'all'` garde toute la corbeille ; tout autre identifiant ne garde
 * que les éléments de ce coffre (C09). Les éléments actifs
 * (`deletedAt === null`) ne sont jamais retenus.
 */
export function trashedInVault(
  items: readonly VaultItem[],
  vaultId: 'all' | string,
): VaultItem[] {
  return items.filter(
    (item) =>
      Boolean(item.deletedAt) &&
      (vaultId === 'all' || item.vaultId === vaultId),
  )
}

/**
 * Compteurs de corbeille par coffre pour le sélecteur de la vue
 * Corbeille (C09) : total tous coffres confondus, et un compteur par
 * coffre donné, initialisé à zéro même sans élément en corbeille.
 */
export function countTrashedByVault(
  items: readonly VaultItem[],
  vaultIds: readonly string[],
): { total: number; byVault: Record<string, number> } {
  const byVault: Record<string, number> = {}
  for (const vaultId of vaultIds) byVault[vaultId] = 0
  let total = 0
  for (const item of items) {
    if (!item.deletedAt) continue
    total += 1
    if (Object.hasOwn(byVault, item.vaultId)) byVault[item.vaultId] += 1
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
