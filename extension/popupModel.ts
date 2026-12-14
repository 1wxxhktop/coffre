/**
 * Classement de la vue d’accueil de la popup.
 *
 * « Pour ce site » garde l’ordre du pont ; les favoris viennent ensuite, puis
 * les cinq connexions les plus récemment modifiées. Aucun identifiant d’élément
 * n’est conservé : la fonction ne fait que réordonner les résumés reçus.
 *
 * A18 : dans le groupe du site, une passkey prioritaire (R1/R2) passe après
 * les favoris mais devant la récence/l’ordre du pont (préséance douce,
 * stable). Sans effet sur les résultats d’une recherche texte, qui gardent
 * l’ordre du pont tel quel. Le badge R3 (domaine seul) reste neutre et ne
 * réordonne rien.
 */

import type { ExtensionLoginSummary } from '../src/lib/extensionProtocol'

export interface PopupGroup {
  title: string
  entries: ExtensionLoginSummary[]
}

export interface LoginSummaryLabels {
  /** Repli quand ni identifiant ni site ne sont connus (« Sans identifiant »). */
  noUsername: string
  /** Mention jointe à l’hôte quand l’identifiant est absent (« sans identifiant »). */
  withoutUsername: string
  /** Badge prioritaire (« Passkey d’abord »). */
  passkeyFirst: string
  /** Badge neutre R3, domaine commun seul (« Passkey sur ce site »). */
  passkeyOnSite: string
}

/** Badge passkey d’une entrée, ou null. Texte toujours, jamais la couleur seule. */
export function passkeyBadge(
  entry: Pick<ExtensionLoginSummary, 'hasPasskey' | 'passkeyPriority'>,
  labels: Pick<LoginSummaryLabels, 'passkeyFirst' | 'passkeyOnSite'>,
): string | null {
  if (entry.passkeyPriority) return labels.passkeyFirst
  if (entry.hasPasskey) return labels.passkeyOnSite
  return null
}

/**
 * Sous-titre d’une connexion dans le menu et la popup : identifiant (sinon
 * hôte explicite « sans identifiant », sinon repli générique), puis méthode
 * habituelle, puis badge passkey. Signalement sans blocage : l’entrée reste
 * listée et remplissable ; seul le texte dit le manque.
 */
export function loginSubtitle(
  entry: Pick<
    ExtensionLoginSummary,
    'username' | 'host' | 'hasPasskey' | 'passkeyPriority' | 'signInMethod'
  >,
  labels: LoginSummaryLabels,
): string {
  const identity = entry.username.trim()
    ? entry.username
    : entry.host.trim()
      ? `${entry.host} · ${labels.withoutUsername}`
      : labels.noUsername
  const parts = [identity]
  const method = entry.signInMethod?.trim()
  if (method) parts.push(method)
  const badge = passkeyBadge(entry, labels)
  if (badge) parts.push(badge)
  return parts.join(' · ')
}

/**
 * Ordre du menu de champ (A18). Hors recherche saisie par l’utilisateur :
 * sélection récente du menu d’abord (comportement existant), puis favoris,
 * puis passkey prioritaire, puis titre. En recherche : sélection récente
 * puis titre, comme avant — la passkey n’y change rien.
 */
export function orderMenuEntries<
  T extends {
    id: string
    title: string
    favorite?: boolean
    passkeyPriority?: boolean
  },
>(
  entries: readonly T[],
  recentId: string | undefined,
  hasSearchText: boolean,
): T[] {
  const byRecentThenTitle = (a: T, b: T): number => {
    if (a.id === recentId) return -1
    if (b.id === recentId) return 1
    return a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
  }
  if (hasSearchText) return [...entries].sort(byRecentThenTitle)
  return [...entries].sort((a, b) => {
    if (a.id === recentId) return -1
    if (b.id === recentId) return 1
    return (
      Number(b.favorite ?? false) - Number(a.favorite ?? false) ||
      Number(b.passkeyPriority ?? false) - Number(a.passkeyPriority ?? false) ||
      a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
    )
  })
}

export function groupLogins(
  site: ExtensionLoginSummary[],
  all: ExtensionLoginSummary[],
  titles: { site: string; favorites: string; recents: string },
): PopupGroup[] {
  const siteIds = new Set(site.map((entry) => entry.id))
  const favorites = all.filter(
    (entry) => entry.favorite === true && !siteIds.has(entry.id),
  )
  const favoriteIds = new Set(favorites.map((entry) => entry.id))
  const recents = all
    .filter(
      (entry) => !siteIds.has(entry.id) && !favoriteIds.has(entry.id),
    )
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .slice(0, 5)
  // Préséance douce, stable : favoris du groupe d’abord, puis passkey
  // prioritaire ; le reste conserve l’ordre du pont (récence puis titre).
  const orderedSite = site
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        Number(b.entry.favorite ?? false) - Number(a.entry.favorite ?? false) ||
        Number(b.entry.passkeyPriority ?? false) -
          Number(a.entry.passkeyPriority ?? false) ||
        a.index - b.index,
    )
    .map(({ entry }) => entry)
  return [
    { title: titles.site, entries: orderedSite },
    { title: titles.favorites, entries: favorites },
    { title: titles.recents, entries: recents },
  ]
}
