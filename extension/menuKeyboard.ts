/**
 * Décisions clavier du menu de champ (A16), partagées entre le content
 * script (extension/content.ts) et la surface du menu (extension/menu.ts).
 *
 * Ce module ne manipule pas le DOM : il décide si une touche ouvre le menu
 * depuis le champ, et quel index devient actif dans la liste. Le motif de
 * liste (role="option", aria-selected, focus déplacé) suit celui du popup
 * (extension/popup.ts) ; Entrée passe ensuite par le même chemin que le
 * clic, preuve de visibilité P16 comprise.
 */

export interface MenuKeyLike {
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  /** Composition IME en cours (saisie en japonais, chinois, coréen…). */
  isComposing: boolean
  /** Répétition automatique d'une touche maintenue. */
  repeat: boolean
}

/**
 * Seule touche interceptée depuis le champ quand le menu est fermé (badge) :
 * flèche bas sans modification, depuis le champ d’ancrage du menu, menu
 * intégré activé et remplissage autorisé sur ce site.
 */
export function fieldMenuEntry(
  event: MenuKeyLike,
  isAnchor: boolean,
  inlineMenuEnabled: boolean,
  fillBlocked: boolean,
): boolean {
  return (
    isAnchor &&
    inlineMenuEnabled &&
    !fillBlocked &&
    event.key === 'ArrowDown' &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !event.repeat
  )
}

/** Index suivant dans la liste : borné aux extrémités, comme le popup. */
export function nextMenuIndex(
  key: string,
  currentIndex: number,
  count: number,
): number | null {
  if (count <= 0) return null
  switch (key) {
    case 'ArrowDown':
      return currentIndex < 0 ? 0 : Math.min(count - 1, currentIndex + 1)
    case 'ArrowUp':
      return currentIndex < 0 ? count - 1 : Math.max(0, currentIndex - 1)
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return null
  }
}
