/**
 * Logique pure de la mini-fenêtre d’accès rapide (U23).
 *
 * La mini-fenêtre est une surface non digne de confiance : elle ne reçoit
 * que des métadonnées (titre, type, identifiant et adresse affichés, comme
 * la palette), jamais un mot de passe, un code TOTP, des notes ou des
 * champs. La copie et le déverrouillage sont exécutés par la fenêtre
 * principale, qui seule détient la session.
 */

import { searchPalette } from './palette'
import type { UsageMap } from './usage'
import type { VaultItem } from './types'

/** Nature du champ copié depuis la mini-fenêtre. */
export type QuickCopyField = 'password' | 'username' | 'totp'

/** Métadonnées d’un résultat, sans aucun secret. */
export interface QuickItemMeta {
  id: string
  title: string
  type: VaultItem['type']
  /** Identifiant affiché, comme dans la palette ; vide hors connexion. */
  username: string
  /** Première adresse affichée ; vide si l’élément n’en a pas. */
  url: string
  /** Vrai si un code 2FA peut être copié pour cet élément. */
  hasTotp: boolean
}

/** Projette un élément déverrouillé vers ses seules métadonnées affichables. */
export function quickItemMeta(item: VaultItem): QuickItemMeta {
  return {
    id: item.id,
    title: item.title,
    type: item.type,
    username: item.type === 'login' ? item.username : '',
    url: item.type === 'login' && item.urls.length > 0 ? item.urls[0] : '',
    hasTotp: item.type === 'login' && item.totp.trim().length > 0,
  }
}

/**
 * Résultats de la mini-fenêtre : même recherche que la palette (récents à
 * vide, exacts puis proches ensuite), sans les actions de la palette.
 */
export function searchQuickItems(
  query: string,
  items: VaultItem[],
  usage: UsageMap,
): QuickItemMeta[] {
  return searchPalette(query, [], items, usage).items.map(quickItemMeta)
}

/**
 * Touche de copie (U21) vers le champ à copier : i identifiant,
 * p mot de passe, t code TOTP. Toute autre touche rend null.
 * Entrée copie le mot de passe et n’est pas une touche i/p/t.
 */
export function quickCopyFieldForKey(key: string): QuickCopyField | null {
  switch (key.toLowerCase()) {
    case 'i':
      return 'username'
    case 'p':
      return 'password'
    case 't':
      return 'totp'
    default:
      return null
  }
}