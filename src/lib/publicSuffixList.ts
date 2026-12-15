/**
 * Chargeur paresseux du jeu Public Suffix List complet.
 *
 * Module volontairement séparé de publicSuffix.ts : seuls les contextes
 * où un import dynamique est permis l'importent — l'application
 * (src/main.tsx, puis passkeys.ts via ensurePublicSuffixListLoaded), le
 * service worker de l'extension (background.ts, ESM), le popup et la page
 * d'options — pour que le jeu complet (environ 220 Ko) parte dans un
 * chunk séparé chargé à la demande (précédent siteSecurity). Le content
 * script, compilé en fichier IIFE unique imposé par Manifest V3,
 * n'importe pas ce module : il reste sur le repli réduit élargi de
 * publicSuffix.ts pour ses décisions locales, et le service worker
 * revérifie chaque demande avec la liste complète avant de libérer un
 * secret. Aucun réseau : le chunk est un asset local du build, précaché
 * hors ligne par le service worker de l'application.
 */
import {
  PublicSuffixListUnavailableError,
  isPublicSuffixListLoaded,
  setPublicSuffixRules,
} from './publicSuffix'

export { PublicSuffixListUnavailableError }

let listLoading: Promise<void> | null = null

/**
 * Charge le jeu complet dans un chunk séparé et l'installe dans
 * publicSuffix.ts. Idempotent ; un échec conserve le repli réduit pour
 * les correspondances synchrones d'affichage et laisse le prochain appel
 * réessayer. Ne rejette jamais : les démarrages « fire-and-forget »
 * (main, service worker, popup, options) l'utilisent tel quel. Les
 * décisions de sécurité passent par ensurePublicSuffixListLoaded().
 */
export function loadPublicSuffixList(): Promise<void> {
  if (isPublicSuffixListLoaded()) return Promise.resolve()
  listLoading ??= import('./public-suffix-list.json')
    .then((module) => {
      const raw: unknown = module.default
      const data = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
        rules: string[]
      }
      setPublicSuffixRules(data.rules)
    })
    .catch(() => {
      // Repli réduit conservé pour l'affichage : ne jamais casser un
      // parcours d'affichage pour un chunk. Les décisions de sécurité
      // échouent fermées via ensurePublicSuffixListLoaded().
    })
    .finally(() => {
      listLoading = null
    })
  return listLoading
}

/**
 * Garde d'achèvement pour les décisions de sécurité (validation RP-ID,
 * normalisation d'une clé d'exclusion persistée) : attend le chargement
 * du chunk complet et ne se résout que si la liste complète est
 * installée. En cas d'échec de chargement, rejette avec
 * PublicSuffixListUnavailableError — refus nommé, jamais de repli sur le
 * jeu réduit (fail-closed).
 */
export async function ensurePublicSuffixListLoaded(): Promise<void> {
  if (isPublicSuffixListLoaded()) return
  await loadPublicSuffixList()
  if (!isPublicSuffixListLoaded()) {
    throw new PublicSuffixListUnavailableError()
  }
}
