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

/**
 * Touche de copie avec Alt enfoncé, identifiée par event.code
 * (KeyI/KeyP/KeyT) plutôt que event.key : sur macOS, Alt+i/p/t compose
 * d'autres caractères, donc key ne contient pas la lettre. Le code
 * physique reste stable. Pendant une composition IME, aucun raccourci.
 */
export function quickCopyFieldForAltCode(
  code: string,
  composing = false,
): QuickCopyField | null {
  if (composing) return null
  switch (code) {
    case 'KeyI':
      return 'username'
    case 'KeyP':
      return 'password'
    case 'KeyT':
      return 'totp'
    default:
      return null
  }
}

/** Décide si une réponse du pont est périmée pour la mini-fenêtre. */
export function isStaleQuickResponse(
  response: { epoch: number; requestId?: number },
  currentEpoch: number,
  currentRequestId: number,
): boolean {
  if (response.epoch < currentEpoch) return true
  if (response.epoch > currentEpoch) return false
  return (
    typeof response.requestId === 'number' &&
    response.requestId < currentRequestId
  )
}

/**
 * État partagé minimal (fenêtre principale) : la mini-fenêtre est-elle
 * visible ? Le pont le marque à l'ouverture ; useAutoLock l'exempte du
 * verrouillage au blur quand il est vrai, sans quoi ouvrir la mini depuis
 * la fenêtre principale focalisée verrouillerait immédiatement le coffre.
 */
let quickWindowVisible = false

export function setQuickWindowVisibleForBlurLock(visible: boolean): void {
  quickWindowVisible = visible
}

export function isQuickWindowVisibleForBlurLock(): boolean {
  return quickWindowVisible
}

/** Le blur de la fenêtre principale doit-il verrouiller maintenant ? */
export function shouldLockOnMainBlur(
  lockOnFocusLoss: boolean,
  quickVisible: boolean,
): boolean {
  return lockOnFocusLoss && !quickVisible
}
