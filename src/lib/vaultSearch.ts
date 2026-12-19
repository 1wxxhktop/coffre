/**
 * Index de recherche des éléments du coffre.
 *
 * Le texte est normalisé une seule fois par élément (casse, accents), puis
 * réutilisé à chaque frappe. Les valeurs secrètes ne sont jamais indexées :
 * seuls leurs libellés restent cherchables.
 */

import { isSecretFieldType } from './customFields'
import { itemSubtitle, type VaultItem } from './types'

/** Normalise une chaîne pour une recherche insensible à la casse et aux accents. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/** Texte cherchable d’un élément, sans aucun secret. */
export function searchableText(item: VaultItem): string {
  const common = [
    item.title,
    itemSubtitle(item),
    item.tags.join(' '),
    item.notes,
    // Les valeurs secrètes (masqué, mot de passe, PIN, TOTP) ne sont pas
    // indexées : seul leur nom est cherchable.
    item.customFields
      .map((field) =>
        isSecretFieldType(field.type) || field.type === 'reference' || field.type === 'file'
          ? field.label
          : `${field.label} ${field.value}`,
      )
      .join(' '),
    item.attachments.map((attachment) => attachment.name).join(' '),
  ]

  switch (item.type) {
    case 'login':
      common.push(item.username, item.urls.join(' '))
      break
    case 'card':
      common.push(item.cardholder, item.number.slice(-4), item.brand)
      break
    case 'identity':
      common.push(
        item.firstName,
        item.lastName,
        item.email,
        item.phone,
        item.city,
        item.country,
      )
      break
    case 'bank-account':
      common.push(
        item.username ?? '',
        (item.urls ?? []).join(' '),
        item.accountHolder,
        item.bankName,
        item.iban.replace(/\s+/g, '').slice(-4),
        item.swift,
        item.currency,
        item.cardholder,
        item.cardBrand,
        item.cardNumber.replace(/\s+/g, '').slice(-4),
      )
      break
    case 'note':
      break
    case 'passkey':
      common.push(item.rpId, item.userName)
      break
    case 'ssh-key':
      common.push(item.comment, item.fingerprint, item.publicKey)
      break
    case 'wifi':
      common.push(item.ssid, item.security)
      break
    case 'api-credential':
      common.push(item.keyId, item.environment, item.endpoint)
      break
    case 'software-license':
      common.push(item.licensedTo, item.version, item.website)
      break
    case 'document':
      common.push(item.issuer, item.documentNumber, item.documentKind)
      break
    case 'recovery-codes':
      common.push('codes de secours', 'recovery codes')
      break
  }

  return normalizeSearchText(common.join(' '))
}

/** Construit l’index id → texte normalisé en une seule passe. */
export function buildSearchIndex(
  items: readonly VaultItem[],
): Map<string, string> {
  return new Map(items.map((item) => [item.id, searchableText(item)]))
}

/**
 * Recherche tolérante aux fautes (U22).
 *
 * Les résultats exacts gardent toujours la tête et leur ordre historique.
 * Les « proches » ne sont cherchés que s'il y a peu de résultats exacts
 * (voir FUZZY_FALLBACK_MAX_EXACT_RESULTS) : ils sont alors ajoutés après
 * les exacts. La proximité se mesure sur les mots du texte déjà indexé
 * (aucun secret n'y entre : on ne lit que les chaînes produites par
 * searchableText ou, pour la palette, son propre texte sans secrets),
 * avec une distance d'édition bornée qui compte une transposition de
 * lettres adjacentes pour une seule faute.
 */

/** Nombre de résultats exacts en dessous duquel on cherche aussi les proches. */
export const FUZZY_FALLBACK_MAX_EXACT_RESULTS = 5

/** En dessous de cette longueur, une « faute » deviendrait trop ambiguë. */
const FUZZY_MIN_WORD_LENGTH = 4

/** Mots d'une requête déjà normalisée (normalizeSearchText). */
export function searchQueryWords(normalizedQuery: string): string[] {
  return normalizedQuery.split(/\s+/).filter(Boolean)
}

/** Vrai si les proches doivent être cherchés pour ce nombre de résultats exacts. */
export function shouldSearchCloseMatches(exactCount: number): boolean {
  return exactCount < FUZZY_FALLBACK_MAX_EXACT_RESULTS
}

/** Distance d’édition d’Optimal String Alignment (transposition adjacente = 1). */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1
  const cols = b.length + 1
  const dist: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  )
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(dist[i - 1][j] + 1, dist[i][j - 1] + 1, dist[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dist[i - 2][j - 2] + 1)
      }
      dist[i][j] = best
    }
  }
  return dist[a.length][b.length]
}

/** Erreurs tolérées pour un mot fautif : 1 jusqu’à 6 lettres, 2 au-delà. */
function allowedEditErrors(wordLength: number): number {
  return wordLength <= 6 ? 1 : 2
}

function searchTokens(haystack: string): string[] {
  return haystack.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

/**
 * Score de proximité d’un texte indexé pour une requête en mots déjà
 * normalisée : somme des distances minimales des mots fautifs (0 si tous
 * les mots sont présents tels quels), ou null si un mot ne correspond ni
 * tel quel ni à un mot proche. Chaque mot de la requête doit donc
 * correspondre, comme pour la recherche exacte par mots de la palette.
 */
export function closeSearchScore(
  haystack: string,
  queryWords: readonly string[],
): number | null {
  if (queryWords.length === 0) return null
  // Jetons calculés seulement si un mot n’est pas présent tel quel.
  let tokens: string[] | null = null
  let score = 0
  for (const word of queryWords) {
    if (haystack.includes(word)) continue
    if (word.length < FUZZY_MIN_WORD_LENGTH) return null
    const allowed = allowedEditErrors(word.length)
    tokens ??= searchTokens(haystack)
    let best: number | null = null
    for (const token of tokens) {
      if (Math.abs(token.length - word.length) > allowed) continue
      const distance = editDistance(word, token)
      if (best === null || distance < best) best = distance
      if (best === 1) break
    }
    if (best === null || best > allowed) return null
    score += best
  }
  return score
}
