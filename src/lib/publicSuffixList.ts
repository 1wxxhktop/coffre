/**
 * Chargeur paresseux du jeu Public Suffix List complet.
 *
 * Module volontairement séparé de publicSuffix.ts : seuls l'application
 * (src/main.tsx) et le service worker de l'extension (background.ts,
 * contexte ESM) l'importent, pour que le jeu complet (environ 220 Ko)
 * parte dans un chunk séparé chargé à la demande (précédent siteSecurity).
 * Le content script, compilé en fichier IIFE unique imposé par Manifest V3,
 * n'importe pas ce module : il reste sur le repli réduit élargi de
 * publicSuffix.ts, et le service worker revérifie chaque demande.
 * Aucun réseau : le chunk est un asset local du build, précaché hors ligne
 * par le service worker de l'application.
 */
import { setPublicSuffixRules, isPublicSuffixListLoaded } from './publicSuffix'

let listLoading: Promise<void> | null = null

/**
 * Charge le jeu complet dans un chunk séparé et l'installe dans
 * publicSuffix.ts. Idempotent ; un échec conserve le repli réduit et
 * laisse le prochain appel réessayer.
 */
export function loadPublicSuffixList(): Promise<void> {
  if (isPublicSuffixListLoaded()) return Promise.resolve()
  listLoading ??= import('./public-suffix-list.json?raw')
    .then((module) => {
      const parsed = JSON.parse(module.default) as { rules: string[] }
      setPublicSuffixRules(parsed.rules)
    })
    .catch(() => {
      // Repli réduit conservé : ne jamais casser un parcours pour un chunk.
    })
    .finally(() => {
      listLoading = null
    })
  return listLoading
}