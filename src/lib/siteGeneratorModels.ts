/**
 * Modèles de générateur par site (C12).
 *
 * Un modèle associe un domaine enregistré (par exemple `exemple.com` pour
 * `app.exemple.com`) aux options du générateur choisies pour ce site. Les
 * modèles vivent dans les réglages applicatifs locaux (`settings.ts`),
 * jamais dans le format `.coffre` : ils ne contiennent aucun secret,
 * seulement des options déjà sanitisées par `generatorOptions.ts`.
 *
 * Ce module est pur : il ne lit ni n’écrit aucun stockage. La résolution
 * domaine → modèle suit la même normalisation que le reste de l’application
 * (`domains.ts`, suffixes publics PSL).
 */

import {
  isIpAddress,
  isLoopbackHost,
  isPublicSuffix,
  normalizeHostname,
  registrableDomain,
} from './domains'
import { isPublicSuffixListLoaded } from './publicSuffix'
import {
  sanitizePassphraseOptions,
  sanitizePasswordOptions,
  type GeneratorPreferences,
} from './generatorOptions'

/** Nombre maximal de modèles conservés localement. */
export const MAX_GENERATOR_SITE_MODELS = 100

/** Options du générateur enregistrées pour un domaine. */
export interface GeneratorSiteModel {
  /** Domaine enregistré normalisé (minuscules, sans `www.`). */
  domain: string
  preferences: GeneratorPreferences
}

export type UpsertGeneratorSiteModelResult =
  | { ok: true; models: GeneratorSiteModel[]; model: GeneratorSiteModel }
  | { ok: false; reason: 'invalid-domain' | 'limit' }

const LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/

/**
 * Hôte syntaxiquement valide d’une URL ou d’un hôte saisi (sans la
 * résolution PSL) : vide, espaces, IP, bouclage, nom en une seule
 * étiquette et étiquettes invalides sont écartés ici, indépendamment de
 * la liste active. `null` si l’entrée est invalide. Aucun réseau.
 */
function syntacticSiteHost(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return null
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  let host: string
  try {
    host = new URL(candidate).hostname
  } catch {
    return null
  }
  const normalized = normalizeHostname(host)
  if (!normalized || isIpAddress(normalized) || isLoopbackHost(normalized)) return null
  const labels = normalized.split('.')
  if (labels.length < 2 || normalized.length > 253) return null
  if (labels.some((label) => label.length === 0 || label.length > 63 || !LABEL.test(label))) {
    return null
  }
  return normalized
}

/**
 * Réduit une URL ou un hôte saisi au domaine enregistré validé selon la
 * liste active, ou `null` si l’entrée est invalide (syntaxe, suffixe
 * public seul). Aucun réseau.
 */
export function normalizedSiteDomain(value: string): string | null {
  const normalized = syntacticSiteHost(value)
  if (!normalized) return null
  if (isPublicSuffix(normalized)) return null
  const registrable = registrableDomain(normalized)
  if (!registrable || isPublicSuffix(registrable)) return null
  return registrable
}

/**
 * Fenêtre de repli PSL : tant que la liste complète n’est pas chargée,
 * la liste active est le repli réduit, qui ne résout pas certains
 * domaines pourtant légitimes (par ex. `sch.uk`, suffixe public normal
 * du repli alors que la liste complète n’a que le joker `*.sch.uk`). Un
 * domaine syntaxiquement valide mais non résolvable sous ce repli est
 * conservé tel quel à la sanitisation — inerte tant que la liste
 * complète ne le résout pas, résolu normalement après chargement —
 * plutôt que jeté au chargement des réglages. Les domaines
 * syntaxiquement invalides restent écartés, et une fois la liste
 * complète chargée, un domaine non résolvable est écarté comme avant.
 */
function fallbackKeptDomain(value: string): string | null {
  if (isPublicSuffixListLoaded()) return null
  return syntacticSiteHost(value)
}

function sanitizePreferences(value: unknown): GeneratorPreferences {
  const source =
    value && typeof value === 'object' ? (value as Partial<GeneratorPreferences>) : {}
  return {
    mode: source.mode === 'passphrase' ? 'passphrase' : 'password',
    password: sanitizePasswordOptions(source.password),
    passphrase: sanitizePassphraseOptions(source.passphrase),
  }
}

/**
 * Valide un modèle lu en stockage ; `null` si le domaine est invalide.
 * Sous le repli PSL (liste complète pas encore chargée), un domaine
 * syntaxiquement valide mais momentanément non résolvable est conservé
 * tel quel plutôt que jeté (voir `fallbackKeptDomain`).
 */
export function sanitizeGeneratorSiteModel(value: unknown): GeneratorSiteModel | null {
  if (!value || typeof value !== 'object') return null
  const source = value as { domain?: unknown; preferences?: unknown }
  const domainText = typeof source.domain === 'string' ? source.domain : null
  const domain = domainText
    ? (normalizedSiteDomain(domainText) ?? fallbackKeptDomain(domainText))
    : null
  if (!domain) return null
  return { domain, preferences: sanitizePreferences(source.preferences) }
}

/**
 * Relit la liste des modèles : absent ou illisible = aucun modèle
 * (migration), entrées invalides écartées, déduplication par domaine
 * normalisé (la dernière entrée gagne), bornée au maximum conservé.
 */
export function sanitizeGeneratorSiteModels(value: unknown): GeneratorSiteModel[] {
  if (!Array.isArray(value)) return []
  const byDomain = new Map<string, GeneratorSiteModel>()
  for (const entry of value) {
    const model = sanitizeGeneratorSiteModel(entry)
    if (model) byDomain.set(model.domain, model)
  }
  return [...byDomain.values()].slice(0, MAX_GENERATOR_SITE_MODELS)
}

/** Modèle applicable à une URL ou un hôte donné, s’il existe. */
export function resolveGeneratorSiteModel(
  models: readonly GeneratorSiteModel[],
  urlOrHost: string,
): GeneratorSiteModel | null {
  const domain = normalizedSiteDomain(urlOrHost)
  if (!domain) return null
  const found = models.find((model) => normalizedSiteDomain(model.domain) === domain)
  if (!found) return null
  return { domain, preferences: sanitizePreferences(found.preferences) }
}

/**
 * Ajoute ou remplace le modèle d’un domaine. Refus nommé si le domaine est
 * invalide ou si la limite est atteinte pour un nouveau domaine ; le
 * remplacement d’un modèle existant reste possible à la limite.
 */
export function upsertGeneratorSiteModel(
  models: readonly GeneratorSiteModel[],
  domainInput: string,
  preferences: GeneratorPreferences,
): UpsertGeneratorSiteModelResult {
  const domain = normalizedSiteDomain(domainInput)
  if (!domain) return { ok: false, reason: 'invalid-domain' }
  const sanitized = sanitizeGeneratorSiteModels(models)
  const model: GeneratorSiteModel = { domain, preferences: sanitizePreferences(preferences) }
  const exists = sanitized.some((entry) => entry.domain === domain)
  if (!exists && sanitized.length >= MAX_GENERATOR_SITE_MODELS) {
    return { ok: false, reason: 'limit' }
  }
  return {
    ok: true,
    model,
    models: exists
      ? sanitized.map((entry) => (entry.domain === domain ? model : entry))
      : [...sanitized, model],
  }
}

/** Retire le modèle d’un domaine normalisé ; inconnu ou invalide = inchangé. */
export function removeGeneratorSiteModel(
  models: readonly GeneratorSiteModel[],
  domainInput: string,
): GeneratorSiteModel[] {
  const domain = normalizedSiteDomain(domainInput)
  if (!domain) return [...models]
  return models.filter((model) => normalizedSiteDomain(model.domain) !== domain)
}
