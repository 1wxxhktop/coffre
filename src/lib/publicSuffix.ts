/**
 * Règles de domaine partagées par les passkeys, le remplissage et les
 * extensions natives : implémentation de la Public Suffix List (PSL)
 * officielle, algorithme complet (règles normales, jokers *.sch.uk,
 * exceptions !www.ck, règle par défaut * pour les TLD inconnus).
 *
 * Jeu de données : src/lib/public-suffix-list.json, généré par
 * scripts/update-public-suffix-list.mjs depuis la liste officielle
 * (MPL-2.0, voir NOTICE), sections ICANN et PRIVATE comprises. Il est
 * chargé paresseusement dans un chunk séparé par le module chargeur
 * publicSuffixList.ts (appelé par l'application, le service worker de
 * l'extension, le popup et la page d'options — contextes où un chunk
 * dynamique est permis — pas par le content script IIFE de Manifest V3
 * qui reste en permanence sur le repli) pour ne pas peser sur le premier
 * écran : tant qu'il n'est pas chargé — ou si son chargement échoue — les
 * fonctions synchrones (correspondances d'affichage) utilisent le repli
 * réduit de public-suffixes.json (57 suffixes normaux, union des listes
 * réduites historiques). Les décisions de sécurité — validation RP-ID des
 * passkeys et normalisation d'une clé d'exclusion persistée — ne passent
 * jamais par ce repli : elles attendent la liste complète via
 * publicSuffixList.ts et échouent fermées si son chargement échoue.
 * coffre-core (Rust) lit le même
 * fichier généré et applique le même algorithme ; les vecteurs communs vivent dans
 * test-vectors/public-suffix.json.
 */

import fallbackSuffixes from './public-suffixes.json'

/** Ensembles de règles de la liste active (repli, puis jeu complet). */
interface RuleSets {
  normal: ReadonlySet<string>
  /** Corps des jokers sans le préfixe « *. » (par ex. « sch.uk »). */
  wildcard: ReadonlySet<string>
  /** Exceptions sans le préfixe « ! » (par ex. « www.ck »). */
  exception: ReadonlySet<string>
}

/**
 * Forme punycode d'un corps de règle Unicode, lue via la règle d'URL du
 * navigateur (aucun réseau). La liste officielle est en Unicode alors que
 * les hôtes arrivent souvent en punycode : construire les deux formes
 * rend la correspondance insensible à celle des deux écritures.
 */
function punycodeForm(body: string): string | null {
  if (/^[\x00-\x7f]*$/.test(body)) return null
  try {
    const hostname = new URL(`https://${body}`).hostname.replace(/\.$/, '')
    return hostname && hostname !== body ? hostname : null
  } catch {
    return null
  }
}

function buildRuleSets(rules: Iterable<string>): RuleSets {
  const normal = new Set<string>()
  const wildcard = new Set<string>()
  const exception = new Set<string>()
  for (const rule of rules) {
    let target = normal
    let body = rule.toLowerCase()
    if (body.startsWith('!')) {
      target = exception
      body = body.slice(1)
    } else if (body.startsWith('*.')) {
      target = wildcard
      body = body.slice(2)
    }
    target.add(body)
    const punycode = punycodeForm(body)
    if (punycode) target.add(punycode)
  }
  return { normal, wildcard, exception }
}

/**
 * Suffixes du repli synchrone initial. Exporté pour compatibilité des
 * appelants historiques ; ce n'est ni la liste complète ni la liste
 * active une fois le jeu complet chargé — préférer isPublicSuffix et
 * registrableDomain, qui suivent toujours la liste active.
 */
export const PUBLIC_SUFFIXES: ReadonlySet<string> = new Set(fallbackSuffixes)

/**
 * Refus nommé quand la liste complète n'a pas pu être chargée : les
 * décisions de sécurité qui exigent la liste complète (RP-ID, clés
 * d'exclusion persistées) échouent avec cette erreur, jamais sur le repli.
 */
export class PublicSuffixListUnavailableError extends Error {
  constructor(
    message = 'Liste complète des suffixes publics indisponible',
  ) {
    super(message)
    this.name = 'PublicSuffixListUnavailableError'
  }
}

let activeRules: RuleSets = buildRuleSets(fallbackSuffixes)
let listLoaded = false

/**
 * Installe le jeu de règles complet (appelé par le chargeur paresseux
 * publicSuffixList.ts). Les appelants synchrones d'affichage basculent
 * sur le jeu complet dès qu'il est installé ; les décisions de sécurité
 * (passkeys, exclusions persistées) attendent explicitement son
 * installation via ensurePublicSuffixListLoaded().
 */
export function setPublicSuffixRules(rules: Iterable<string>): void {
  activeRules = buildRuleSets(rules)
  listLoaded = true
}

/** Vrai une fois le jeu complet installé (utile aux tests). */
export function isPublicSuffixListLoaded(): boolean {
  return listLoaded
}

/** Vrai pour une adresse IPv4 ou IPv6 (forme normalisée par URL). */
export function isIpAddress(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, '')
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(value) || value.includes(':')
}

function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
}

/**
 * Étiquettes utilisées pour la correspondance : forme canonique punycode
 * quand l'hôte contient des caractères non ASCII (la règle d'URL fait la
 * conversion localement), forme brute sinon. Le nombre d'étiquettes est
 * invariant par cette conversion, le résultat est découpé dans les
 * étiquettes d'origine pour conserver la forme saisie.
 */
function matchLabels(host: string): string[] {
  const value = normalizeHost(host)
  if (!value) return []
  let candidate = value
  if (/[^\x00-\x7f]/.test(value)) {
    try {
      candidate = new URL(`https://${value}`).hostname.replace(/\.$/, '')
    } catch {
      // Hôte illisible par URL : correspondance sur la forme brute.
    }
  }
  return candidate.split('.').filter(Boolean)
}

function sourceLabels(host: string): string[] {
  return normalizeHost(host).split('.').filter(Boolean)
}

/**
 * Nombre d'étiquettes du suffixe public de matchLabels, selon la
 * spécification PSL : règle la plus longue qui correspond, l'exception
 * l'emportant à égalité (elle retire son étiquette de gauche), sinon
 * l'étiquette la plus à droite (règle par défaut « * »).
 */
function publicSuffixLabelCount(labels: string[]): number {
  for (let index = 0; index < labels.length; index += 1) {
    const suffix = labels.slice(index).join('.')
    if (activeRules.exception.has(suffix)) {
      return labels.length - index - 1
    }
    if (activeRules.normal.has(suffix)) {
      return labels.length - index
    }
    if (
      index + 1 < labels.length &&
      activeRules.wildcard.has(labels.slice(index + 1).join('.'))
    ) {
      return labels.length - index
    }
  }
  return 1
}

/**
 * Suffixe public d'un hôte selon la PSL (règle par défaut comprise), ou
 * null pour une entrée vide, une IP ou localhost. La forme renvoyée est
 * celle de l'hôte d'origine (Unicode conservé).
 */
export function publicSuffixOf(host: string): string | null {
  const value = normalizeHost(host)
  if (!value || isIpAddress(value) || value === 'localhost') return null
  const labels = matchLabels(host)
  if (labels.length === 0) return null
  const count = publicSuffixLabelCount(labels)
  if (count <= 0) return null
  return sourceLabels(host).slice(-count).join('.')
}

/**
 * Vrai si l'hôte lui-même est un suffixe public produit par une règle :
 * règle normale exacte, ou une seule étiquette devant un corps de joker.
 * Une exception n'est pas un suffixe public, et la règle par défaut ne
 * suffit pas (un TLD inconnu d'une étiquette n'est pas « connu »).
 */
export function isPublicSuffix(host: string): boolean {
  const value = normalizeHost(host)
  if (!value || isIpAddress(value) || value === 'localhost') return false
  const labels = matchLabels(host)
  const joined = labels.join('.')
  if (activeRules.exception.has(joined)) return false
  if (activeRules.normal.has(joined)) return true
  return labels.length >= 2 && activeRules.wildcard.has(labels.slice(1).join('.'))
}

/**
 * Domaine enregistrable (eTLD+1) d'un hôte déjà normalisé, ou null pour
 * une IP, localhost, un hôte d'une seule étiquette ou un suffixe public.
 */
export function registrableDomain(host: string): string | null {
  const value = normalizeHost(host)
  if (!value || isIpAddress(value) || value === 'localhost' || !value.includes('.')) {
    return null
  }
  const labels = matchLabels(host)
  if (labels.length <= 1) return null
  const count = publicSuffixLabelCount(labels)
  if (count >= labels.length) return null
  return sourceLabels(host).slice(-(count + 1)).join('.')
}