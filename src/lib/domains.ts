/**
 * Utilitaires de domaines partagés par les passkeys et la protection
 * anti-hameçonnage.
 *
 * La correspondance des suffixes publics vit dans publicSuffix.ts : liste
 * officielle complète embarquée et datée (Public Suffix List), avec repli
 * synchrone réduit tant que son chunk paresseux n'est pas chargé
 * (correspondances synchrones d'affichage uniquement ; les décisions RP-ID
 * attendent la liste complète, voir passkeys.ts). Ce module
 * conserve sa sémantique historique par-dessus cet algorithme :
 * normalizeHostname retire www. et registrableDomain renvoie toujours une
 * chaîne (l'hôte normalisé quand il n'existe pas de domaine enregistrable,
 * par exemple pour un suffixe public seul ou une IP).
 */
import {
  isPublicSuffix as isListedPublicSuffix,
  registrableDomain as pslRegistrableDomain,
} from './publicSuffix'

/** Repli synchrone initial de publicSuffix.ts, ré-exporté pour compatibilité. */
export { PUBLIC_SUFFIXES } from './publicSuffix'

/** Normalise un nom d’hôte : minuscules, sans point final ni `www.`. */
export function normalizeHostname(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .replace(/^www\./, '')
}

/** Vrai pour une adresse IPv4 ou IPv6 (sans crochets). */
export function isIpAddress(host: string): boolean {
  const value = host.replace(/^\[|\]$/g, '')
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) {
    return value.split('.').every((part) => Number(part) <= 255)
  }
  return value.includes(':') && /^[0-9a-f:.]+$/i.test(value)
}

/** Vrai pour une adresse de bouclage ou un nom local. */
export function isLoopbackHost(host: string): boolean {
  const value = normalizeHostname(host)
  return (
    value === 'localhost' ||
    value.endsWith('.localhost') ||
    value === '::1' ||
    value === '0.0.0.0' ||
    /^127(?:\.\d{1,3}){3}$/.test(value)
  )
}

/** Vrai si la valeur est un suffixe public connu. */
export function isPublicSuffix(value: string): boolean {
  return isListedPublicSuffix(normalizeHostname(value))
}

/**
 * Renvoie le domaine enregistrable (eTLD+1) approximatif d’un hôte.
 * `foo.bar.co.uk` → `bar.co.uk`, `foo.github.io` → `foo.github.io`.
 */
export function registrableDomain(host: string): string {
  const value = normalizeHostname(host)
  if (!value || isIpAddress(value)) return value
  const labels = value.split('.').filter(Boolean)
  if (labels.length <= 1) return value
  // Algorithme PSL de publicSuffix.ts ; null (suffixe public seul) rend
  // l'hôte normalisé, comme cette API l'a toujours fait.
  return pslRegistrableDomain(value) ?? value
}

/** Titres usuels dont la casse ne se déduit pas d'une simple capitale. */
const TITLE_LABEL_OVERRIDES: Record<string, string> = {
  bbc: 'BBC',
  github: 'GitHub',
  gitlab: 'GitLab',
  linkedin: 'LinkedIn',
  openai: 'OpenAI',
  youtube: 'YouTube',
}

/**
 * Extrait l'hôte d'une adresse saisie librement (github.com/login,
 * https://www.github.com:443/x…). Aucun réseau : seule la règle de
 * lecture d'URL du navigateur est utilisée.
 */
function looseHost(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : 'https://' + trimmed
  try {
    return new URL(candidate).hostname || null
  } catch {
    return null
  }
}

/**
 * Déduit un titre lisible depuis l'adresse d'un site : github.com donne
 * « GitHub », app.my-site.co.uk donne « My Site ». Le calcul est local et
 * pur. Renvoie null quand aucun titre raisonnable ne s'en déduit :
 * saisie invalide, adresse IP, bouclage, nom en une seule étiquette,
 * suffixe public seul ou étiquette punycode (xn--…).
 */
export function titleFromSiteUrl(value: string): string | null {
  const rawHost = looseHost(value)
  if (!rawHost) return null
  const host = normalizeHostname(rawHost)
  if (!host || isIpAddress(host) || isLoopbackHost(host)) return null
  const labels = host.split('.').filter(Boolean)
  if (labels.length < 2) return null
  if (
    labels.some(
      (label) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
    )
  ) {
    return null
  }
  const registrable = registrableDomain(host)
  if (!registrable || isPublicSuffix(registrable)) return null
  const label = registrable.split('.')[0]
  if (!label || label.startsWith('xn--')) return null
  const override = TITLE_LABEL_OVERRIDES[label]
  if (override) return override
  return label
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
