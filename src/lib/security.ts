/**
 * Analyse de santé du coffre.
 *
 * Tout est calculé localement à partir des éléments déjà déchiffrés. Aucun
 * mot de passe, aucune URL et aucun identifiant ne quitte l’appareil. Les
 * résultats ne contiennent que des références d’éléments et des compteurs.
 */

import { estimateEntropy } from './strength'
import { isLoopbackHost, normalizeHostname, registrableDomain } from './domains'
import { hostFromUrl } from './extensionProtocol'
import { assessPhishing, popularPhishingIndex, type PhishingSignalCode } from './phishing'
import { siteSecurityForHost, type SiteSecurityInfo } from './siteSecurity'
import type { LoginItem, PasskeyItem, VaultItem } from './types'

/** Recherche des disponibilités 2FA/passkeys pour un hôte. */
export type SiteSecurityLookup = (host: string) => SiteSecurityInfo | null

/**
 * Cache d’entropie par élément. Les éléments du coffre sont immuables : une
 * modification crée un nouvel objet, qui sera réévalué. Les objets non touchés
 * gardent leur résultat d’une analyse à l’autre, et le cache disparaît avec
 * eux au verrouillage (WeakMap, sans retenir les mots de passe).
 */
const entropyByItem = new WeakMap<LoginItem, number>()

const WEAK_ENTROPY = 50
const STRONG_ENTROPY = 70
const STRONG_LENGTH = 16
const OLD_DAYS = 365

/** Signaux d’imitation retenus dans l’analyse (P10) : danger seulement, contre l’index populaire. */
const PHISHING_SECURITY_CODES: ReadonlySet<PhishingSignalCode> = new Set([
  'confusable',
  'typo',
  'brand-subdomain',
  'brand-embedded',
  'userinfo',
])

/** Budget cible d’une tranche synchrone de l’analyse asynchrone, en ms. */
const ANALYSIS_SLICE_MS = 8
/** Nombre d’éléments examinés entre deux contrôles de budget dans une tranche. */
const ANALYSIS_CHECK_EVERY = 64

export interface ReusedPasswordGroup {
  items: VaultItem[]
}

export interface SimilarPasswordGroup {
  items: VaultItem[]
}

export interface DuplicateUrlGroup {
  url: string
  items: VaultItem[]
}

export interface SecurityReport {
  /** Nombre de connexions actives analysées. */
  total: number
  score: number
  scoreLabel: string
  /** Explication courte et honnête du score. */
  scoreReason: string
  weak: VaultItem[]
  reused: ReusedPasswordGroup[]
  similar: SimilarPasswordGroup[]
  old: VaultItem[]
  /** Connexions sur un site dont une 2FA est connue mais non configurée. */
  no2fa: VaultItem[]
  /** Connexions sans passkey sur un site qui accepte les passkeys. */
  passkeyAvailable: VaultItem[]
  /** Connexions dont une URL utilise HTTP hors bouclage. */
  noHttps: VaultItem[]
  duplicates: DuplicateUrlGroup[]
  incomplete: VaultItem[]
  /** Connexions dont le mot de passe apparaît dans une fuite connue. */
  breached: VaultItem[]
  /** Connexions dont une URL imite un site connu (P10, signaux danger). */
  phishing: VaultItem[]
  strongCount: number
  mediumCount: number
  /** Nombre d’éléments concernés par au moins un problème. */
  affected: number
  /** Connexions faibles ou réutilisées (union, sans doublon). */
  weakOrReusedCount: number
  /** Identifiants des éléments concernés, pour les badges de liste. */
  issueIds: string[]
}

/** Catégories ouvrant une liste filtrée dans la vue principale. */
export type SecurityCategory =
  | 'breached'
  | 'weak'
  | 'reused'
  | 'similar'
  | 'no2fa'
  | 'passkey'
  | 'noHttps'
  | 'old'
  | 'incomplete'
  | 'duplicates'
  | 'phishing'

export interface ItemSecurityIssue {
  category: SecurityCategory
  /** Libellé court, affichable dans la liste. */
  label: string
  /** Variante très courte pour les pastilles compactes. */
  shortLabel: string
  /** Explication d’une phrase, pour le détail. */
  description: string
}

function activeLogins(items: VaultItem[]): LoginItem[] {
  return items.filter(
    (item): item is LoginItem => item.type === 'login' && !item.deletedAt,
  )
}

function oldEnough(item: VaultItem, now: number): boolean {
  const timestamp = Date.parse(item.updatedAt)
  if (!Number.isFinite(timestamp)) return false
  return now - timestamp > OLD_DAYS * 24 * 60 * 60 * 1000
}

function normalizeUrl(value: string): string {
  const raw = value.trim()
  if (!raw) return ''
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    return `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}`.toLowerCase()
  } catch {
    return ''
  }
}

function loginHosts(item: LoginItem): string[] {
  return item.urls.map(hostFromUrl).filter(Boolean)
}

function siteInfoForLogin(
  item: LoginItem,
  lookup: SiteSecurityLookup,
): SiteSecurityInfo | null {
  for (const host of loginHosts(item)) {
    const info = lookup(host)
    if (info) return info
  }
  return null
}

function insecureHttpUrl(value: string): boolean {
  const raw = value.trim()
  if (!raw) return false
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
    return url.protocol === 'http:' && !isLoopbackHost(url.hostname)
  } catch {
    return false
  }
}

function activePasskeyDomains(items: VaultItem[]): Set<string> {
  const domains = new Set<string>()
  for (const item of items) {
    if (item.deletedAt || item.type !== 'passkey') continue
    const passkey = item as PasskeyItem
    const domain = registrableDomain(normalizeHostname(passkey.rpId))
    if (domain) domains.add(domain)
  }
  return domains
}

function passwordWords(item: LoginItem): string[] {
  return [item.title, item.username]
    .join(' ')
    .split(/[^a-zA-Z0-9]+/)
    .map((word) => word.trim().toLowerCase())
    .filter((word) => word.length >= 4)
}

function weakPasswordReasonWithEntropy(
  item: LoginItem,
  entropy: number,
): string | null {
  if (!item.password) return null
  const reasons: string[] = []
  if (item.password.length < 12) reasons.push('moins de 12 caractères')
  if (entropy < WEAK_ENTROPY) reasons.push('facile à deviner')
  const lower = item.password.toLowerCase()
  if (passwordWords(item).some((word) => lower.includes(word))) {
    reasons.push('contient le titre ou l’identifiant')
  }
  return reasons.length > 0 ? reasons.join(' · ') : null
}

/**
 * Explique pourquoi un mot de passe est faible. `null` pour un mot de passe
 * absent : le problème est alors classé dans « connexion incomplète ».
 */
export function weakPasswordReason(item: LoginItem): string | null {
  if (!item.password) return null
  return weakPasswordReasonWithEntropy(item, estimateEntropy(item.password))
}

/** Explique les champs manquants d’une connexion. */
export function incompleteReason(item: LoginItem): string {
  const reasons: string[] = []
  if (!item.password.trim()) reasons.push('mot de passe absent')
  if (!item.username.trim()) reasons.push('identifiant absent')
  if (!item.urls.some((url) => url.trim())) reasons.push('URL absente')
  return reasons.join(' · ')
}

export function securityLabel(score: number): string {
  if (score >= 90) return 'Excellent'
  if (score >= 75) return 'Bon'
  if (score >= 50) return 'À améliorer'
  return 'Critique'
}

function passwordBase(value: string): string {
  return value.toLowerCase().replace(/[^a-z]/g, '')
}

/**
 * Cœur de l’analyse des connexions actives (les notes, cartes, identités et
 * éléments en corbeille n’ont pas de mot de passe à évaluer). Partagé par les
 * deux pilotes ci-dessous : il cède la main quand une tranche dépasse son
 * budget. Le pilote synchrone ignore ces pauses, le pilote asynchrone attend
 * entre les tranches — même code, résultats identiques.
 */
function* analyzeSecurityCore(
  items: VaultItem[],
  now: number,
  breachedIds: ReadonlySet<string>,
  lookup: SiteSecurityLookup,
): Generator<void, SecurityReport> {
  const logins = activeLogins(items)
  let examined = 0
  let sliceStartedAt = performance.now()
  const total = logins.length

  const breached = logins.filter((item) => breachedIds.has(item.id))

  // L’estimation d’entropie est coûteuse et ne dépend que du mot de passe :
  // on la calcule une fois par valeur unique, puis on réutilise le verdict de
  // faiblesse pour les compteurs « forts » et « moyens ».
  const entropyByPassword = new Map<string, number>()
  const entropyOf = (item: LoginItem): number => {
    const cached = entropyByItem.get(item)
    if (cached !== undefined) return cached
    let entropy = entropyByPassword.get(item.password)
    if (entropy === undefined) {
      entropy = estimateEntropy(item.password)
      entropyByPassword.set(item.password, entropy)
    }
    entropyByItem.set(item, entropy)
    return entropy
  }
  const weakReasonById = new Map<string, string | null>()
  for (const item of logins) {
    if (
      (examined += 1) % ANALYSIS_CHECK_EVERY === 0 &&
      performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS
    ) {
      sliceStartedAt = performance.now()
      yield
    }
    weakReasonById.set(
      item.id,
      weakPasswordReasonWithEntropy(item, entropyOf(item)),
    )
  }
  const weak = logins.filter((item) => weakReasonById.get(item.id) !== null)

  const byPassword = new Map<string, VaultItem[]>()
  for (const item of logins) {
    if (
      (examined += 1) % ANALYSIS_CHECK_EVERY === 0 &&
      performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS
    ) {
      sliceStartedAt = performance.now()
      yield
    }
    if (!item.password) continue
    const group = byPassword.get(item.password)
    if (group) group.push(item)
    else byPassword.set(item.password, [item])
  }
  const reused = Array.from(byPassword.values())
    .filter((group) => group.length > 1)
    .map((group) => ({ items: group }))
    .sort((a, b) => b.items.length - a.items.length)

  const byBase = new Map<string, VaultItem[]>()
  for (const item of logins) {
    if (
      (examined += 1) % ANALYSIS_CHECK_EVERY === 0 &&
      performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS
    ) {
      sliceStartedAt = performance.now()
      yield
    }
    if (!item.password) continue
    const base = passwordBase(item.password)
    if (base.length < 6) continue
    const group = byBase.get(base)
    if (group) group.push(item)
    else byBase.set(base, [item])
  }
  const similar = Array.from(byBase.values())
    .filter((group) => {
      if (group.length < 2) return false
      return new Set(group.map((item) => (item as LoginItem).password)).size > 1
    })
    .map((group) => ({ items: group }))
    .sort((a, b) => b.items.length - a.items.length)

  if (performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS) {
    sliceStartedAt = performance.now()
    yield
  }

  const old = logins.filter((item) => oldEnough(item, now))
  const no2fa = logins.filter((item) => {
    if (!item.password || item.totp.trim()) return false
    const info = siteInfoForLogin(item, lookup)
    return Boolean(info && info.twoFactor.length > 0)
  })
  const knownPasskeys = activePasskeyDomains(items)
  const passkeyAvailable = logins.filter((item) => {
    if (!item.password) return false
    const host = loginHosts(item).find((candidate) => lookup(candidate)?.passkeys)
    if (!host) return false
    return !knownPasskeys.has(registrableDomain(host))
  })
  if (performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS) {
    sliceStartedAt = performance.now()
    yield
  }

  const noHttps = logins.filter((item) => item.urls.some(insecureHttpUrl))
  const incomplete = logins.filter((item) => incompleteReason(item) !== '')

  // P10 : adresse qui imite un site connu, jugée contre l'index populaire
  // seul (l'index du coffre masquerait l'adresse de l'élément lui-même).
  // Seuls les signaux danger d'imitation comptent ; http reste noHttps.
  const phishingIndex = popularPhishingIndex()
  const phishingByUrl = new Map<string, boolean>()
  const phishing: LoginItem[] = []
  for (const item of logins) {
    if (
      (examined += 1) % ANALYSIS_CHECK_EVERY === 0 &&
      performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS
    ) {
      sliceStartedAt = performance.now()
      yield
    }
    const flagged = item.urls.some((raw) => {
      const key = raw.trim()
      if (!key) return false
      const cached = phishingByUrl.get(key)
      if (cached !== undefined) return cached
      const assessment = assessPhishing(phishingIndex, { url: key, mode: 'fill' })
      const hit =
        !isLoopbackHost(assessment.host) &&
        assessment.signals.some(
          (signal) =>
            signal.level === 'danger' && PHISHING_SECURITY_CODES.has(signal.code),
        )
      phishingByUrl.set(key, hit)
      return hit
    })
    if (flagged) phishing.push(item)
  }

  const byUrl = new Map<string, VaultItem[]>()
  for (const item of logins) {
    if (
      (examined += 1) % ANALYSIS_CHECK_EVERY === 0 &&
      performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS
    ) {
      sliceStartedAt = performance.now()
      yield
    }
    for (const raw of item.urls) {
      const url = normalizeUrl(raw)
      if (!url) continue
      const group = byUrl.get(url)
      if (group) group.push(item)
      else byUrl.set(url, [item])
    }
  }
  const duplicates = Array.from(byUrl.entries())
    .filter(([, group]) => new Set(group.map((item) => item.id)).size > 1)
    .map(([url, group]) => ({
      url,
      items: Array.from(new Map(group.map((item) => [item.id, item])).values()),
    }))
    .sort((a, b) => b.items.length - a.items.length)

  const affectedIds = new Set<string>()
  for (const item of [
    ...breached,
    ...weak,
    ...old,
    ...no2fa,
    ...noHttps,
    ...incomplete,
    ...phishing,
  ]) {
    affectedIds.add(item.id)
  }
  for (const group of reused) for (const item of group.items) affectedIds.add(item.id)
  for (const group of similar) for (const item of group.items) affectedIds.add(item.id)
  for (const group of duplicates) for (const item of group.items) affectedIds.add(item.id)

  const reusedIds = new Set(reused.flatMap((group) => group.items.map((item) => item.id)))
  const weakOrReusedIds = new Set([
    ...weak.map((item) => item.id),
    ...reusedIds,
  ])
  const similarIds = new Set(similar.flatMap((group) => group.items.map((item) => item.id)))
  const duplicateIds = new Set(
    duplicates.flatMap((group) => group.items.map((item) => item.id)),
  )

  if (performance.now() - sliceStartedAt >= ANALYSIS_SLICE_MS) {
    sliceStartedAt = performance.now()
    yield
  }

  const strong = logins.filter(
    (item) =>
      item.password.length >= STRONG_LENGTH &&
      entropyOf(item) >= STRONG_ENTROPY &&
      weakReasonById.get(item.id) === null,
  )
  const strongIds = new Set(strong.map((item) => item.id))
  const medium = logins.filter(
    (item) =>
      item.password.length > 0 &&
      weakReasonById.get(item.id) === null &&
      !strongIds.has(item.id),
  )

  let score = 100
  if (total > 0) {
    score -= (breached.length / total) * 30
    score -= (weak.length / total) * 35
    score -= (reusedIds.size / total) * 25
    score -= (no2fa.length / total) * 15
    score -= (noHttps.length / total) * 10
    score -= (phishing.length / total) * 20
    score -= (old.length / total) * 10
    score -= (duplicateIds.size / total) * 10
    score -= (incomplete.length / total) * 5
    score -= (similarIds.size / total) * 5

    // Un coffre dont la majorité des connexions sont faibles ou réutilisées ne
    // peut pas afficher un score rassurant : le plafond rend le verdict honnête.
    if (weakOrReusedIds.size > total / 2) {
      score = Math.min(score, 40)
    }
    // Un mot de passe retrouvé dans une fuite ne doit jamais produire un score
    // rassurant, même s’il est long et unique.
    if (breached.length > 0) {
      score = Math.min(score, 60)
    }
    // Une connexion enregistrée pour un site qui imite un service connu ne
    // doit pas produire un score rassurant non plus (P10, −20 ci-dessus).
    if (phishing.length > 0) {
      score = Math.min(score, 60)
    }
  }
  const rounded = Math.max(0, Math.min(100, Math.round(score)))

  const scoreReason =
    total === 0
      ? 'Ajoutez une connexion pour commencer l’analyse.'
      : affectedIds.size === 0
        ? 'Aucun problème détecté sur les connexions actives.'
        : weakOrReusedIds.size > 0
          ? `${weakOrReusedIds.size} connexion${
              weakOrReusedIds.size > 1 ? 's' : ''
            } sur ${total} ${weakOrReusedIds.size > 1 ? 'sont' : 'est'} faible${
              weakOrReusedIds.size > 1 ? 's' : ''
            } ou réutilisée${weakOrReusedIds.size > 1 ? 's' : ''}.`
          : `${affectedIds.size} connexion${affectedIds.size > 1 ? 's' : ''} sur ${total} à vérifier.`

  return {
    total,
    score: rounded,
    scoreLabel: securityLabel(rounded),
    scoreReason,
    weak,
    reused,
    similar,
    old,
    no2fa,
    passkeyAvailable,
    noHttps,
    duplicates,
    incomplete,
    breached,
    phishing,
    strongCount: strong.length,
    mediumCount: medium.length,
    affected: affectedIds.size,
    weakOrReusedCount: weakOrReusedIds.size,
    issueIds: [...affectedIds],
  }
}

/**
 * Analyse synchrone : les pauses du cœur sont ignorées, l’appelant est bloqué
 * pendant tout le calcul (petits coffres, appels ponctuels).
 */
export function analyzeSecurity(
  items: VaultItem[],
  now = Date.now(),
  breachedIds: ReadonlySet<string> = new Set(),
  lookup: SiteSecurityLookup = siteSecurityForHost,
): SecurityReport {
  const core = analyzeSecurityCore(items, now, breachedIds, lookup)
  let step = core.next()
  while (!step.done) step = core.next()
  return step.value
}

/** Erreur d’annulation d’une analyse asynchrone (verrouillage ou nouvel état). */
function analysisAborted(signal: AbortSignal): unknown {
  const reason: unknown = signal.reason
  if (
    reason &&
    typeof reason === 'object' &&
    (reason as { name?: unknown }).name === 'AbortError'
  ) {
    return reason
  }
  const error = new Error('Analyse de sécurité annulée')
  error.name = 'AbortError'
  return error
}

/**
 * Même analyse que `analyzeSecurity`, découpée en tranches qui cèdent la
 * main à l’interface (budget cible de 8 ms par tranche). La promesse ne se
 * résout qu’avec le rapport complet — aucun résultat intermédiaire n’est
 * livré — et se rejette avec une `AbortError` si `signal` est annulé :
 * l’appelant annule alors et abandonne toute référence au résultat. Seul le
 * cache d’entropie préexistant survit à une annulation, adossé aux objets du
 * coffre (WeakMap) et sans aucun mot de passe : il disparaît avec eux.
 */
export async function analyzeSecurityAsync(
  items: VaultItem[],
  now = Date.now(),
  breachedIds: ReadonlySet<string> = new Set(),
  lookup: SiteSecurityLookup = siteSecurityForHost,
  signal?: AbortSignal,
): Promise<SecurityReport> {
  const core = analyzeSecurityCore(items, now, breachedIds, lookup)
  for (;;) {
    if (signal?.aborted) {
      core.return(undefined as unknown as SecurityReport)
      throw analysisAborted(signal)
    }
    const step = core.next()
    if (step.done) return step.value
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
}

export function securityTone(score: number): 'good' | 'warning' | 'danger' {
  if (score >= 75) return 'good'
  if (score >= 50) return 'warning'
  return 'danger'
}

/** Déduplique des éléments par identifiant, en conservant l’ordre. */
function uniqueItems(items: VaultItem[]): VaultItem[] {
  return [...new Map(items.map((item) => [item.id, item])).values()]
}

/** Définition partagée des catégories du tableau de bord. */
export function securityCategoryItems(
  report: SecurityReport,
  category: SecurityCategory,
): VaultItem[] {
  switch (category) {
    case 'breached':
      return report.breached
    case 'weak':
      return report.weak
    case 'reused':
      return uniqueItems(report.reused.flatMap((group) => group.items))
    case 'similar':
      return uniqueItems(report.similar.flatMap((group) => group.items))
    case 'no2fa':
      return report.no2fa
    case 'passkey':
      return report.passkeyAvailable
    case 'noHttps':
      return report.noHttps
    case 'old':
      return report.old
    case 'incomplete':
      return report.incomplete
    case 'duplicates':
      return uniqueItems(report.duplicates.flatMap((group) => group.items))
    case 'phishing':
      return report.phishing
  }
}

export const SECURITY_CATEGORY_LABELS: Record<SecurityCategory, string> = {
  breached: 'Mots de passe compromis',
  weak: 'Mots de passe faibles',
  reused: 'Mots de passe réutilisés',
  similar: 'Variantes proches',
  no2fa: 'Sans double authentification',
  passkey: 'Passkey disponible',
  noHttps: 'Sites sans HTTPS',
  old: 'Non modifiés depuis un an',
  incomplete: 'Connexions incomplètes',
  duplicates: 'Sites en doublon',
  phishing: 'Sites trompeurs',
}

const ISSUE_DESCRIPTIONS: Record<SecurityCategory, string> = {
  breached:
    'Ce mot de passe apparaît dans une fuite connue. Changez-le immédiatement, surtout s’il est réutilisé ailleurs.',
  weak: 'Ce mot de passe est court ou facile à deviner. Générez-en un nouveau, long et unique.',
  reused: 'Le même mot de passe protège plusieurs comptes. Une fuite sur l’un ouvrirait les autres.',
  similar: 'Ce mot de passe ne diffère que légèrement d’un autre. Les variantes se devinent ensemble.',
  no2fa: 'Aucun code TOTP n’est configuré : le compte dépend uniquement du mot de passe.',
  passkey:
    'Ce site accepte les passkeys. Une passkey peut remplacer le mot de passe à la connexion.',
  noHttps:
    'Cette adresse utilise HTTP : le mot de passe peut être lu sur le réseau. Préférez HTTPS.',
  old: 'Ce mot de passe n’a pas été modifié depuis plus d’un an. Vérifiez s’il a été exposé.',
  incomplete: 'Il manque un identifiant, un mot de passe ou une adresse pour analyser ce compte.',
  duplicates: 'Plusieurs éléments pointent vers le même site. Vérifiez s’il s’agit de comptes distincts.',
  phishing:
    'Cette adresse ressemble à un site connu (domaine trompeur, marque dans l’adresse ou identifiant piégeux dans l’URL). Vérifiez-la avant de vous connecter.',
}

const ISSUE_LABELS: Record<SecurityCategory, string> = {
  breached: 'Mot de passe compromis',
  weak: 'Mot de passe faible',
  reused: 'Mot de passe réutilisé',
  similar: 'Variante proche',
  no2fa: 'Sans 2FA',
  passkey: 'Passkey disponible',
  noHttps: 'Site sans HTTPS',
  old: 'Mot de passe ancien',
  incomplete: 'Connexion incomplète',
  duplicates: 'Site en doublon',
  phishing: 'Site trompeur',
}

const ISSUE_SHORT_LABELS: Record<SecurityCategory, string> = {
  breached: 'Compromis',
  weak: 'Faible',
  reused: 'Réutilisé',
  similar: 'Variante',
  no2fa: 'Sans 2FA',
  passkey: 'Passkey',
  noHttps: 'HTTP',
  old: 'Ancien',
  incomplete: 'Incomplet',
  duplicates: 'Doublon',
  phishing: 'Trompeur',
}

/**
 * Problème le plus important d’un élément, pour la pastille de liste et le
 * bandeau du détail. Les cartes, notes et identités n’ont pas de mot de passe.
 */
/** Résumé de sécurité d’une connexion, affiché en bas de sa fiche. */
export interface ItemSecurityFacts {
  weak: boolean
  /** Nombre d’autres connexions qui partagent ce mot de passe. */
  reusedWith: number
  /** Connexions actives qui partagent exactement ce mot de passe. */
  reusedWithItems: LoginItem[]
  similar: boolean
  breached: boolean
  /** Mot de passe inchangé depuis plus d’un an. */
  old: boolean
  /** Jours écoulés depuis la dernière modification ; `null` si inconnue. */
  ageDays: number | null
}

export function itemSecurityFacts(
  item: VaultItem,
  report: SecurityReport,
  now: number = Date.now(),
): ItemSecurityFacts | null {
  if (item.type !== 'login' || item.deletedAt) return null
  const has = (items: VaultItem[]) => items.some((candidate) => candidate.id === item.id)
  const group = report.reused.find((candidate) => has(candidate.items))
  const reusedWithItems = group
    ? group.items.filter(
        (candidate): candidate is LoginItem =>
          candidate.type === 'login' && candidate.id !== item.id,
      )
    : []
  const updated = Date.parse(item.updatedAt)
  return {
    weak: has(report.weak),
    reusedWith: reusedWithItems.length,
    reusedWithItems,
    similar: report.similar.some((candidate) => has(candidate.items)),
    breached: has(report.breached),
    old: has(report.old),
    ageDays: Number.isFinite(updated)
      ? Math.max(0, Math.floor((now - updated) / 86_400_000))
      : null,
  }
}

/** Catégories qui concernent le mot de passe lui-même. */
export const PASSWORD_ISSUE_CATEGORIES: readonly SecurityCategory[] = [
  'breached',
  'weak',
  'reused',
  'similar',
  'old',
]

export function itemSecurityIssue(
  item: VaultItem,
  report: SecurityReport,
): ItemSecurityIssue | null {
  if (item.type !== 'login' || item.deletedAt) return null
  const order: SecurityCategory[] = [
    'breached',
    'phishing',
    'weak',
    'reused',
    'similar',
    'no2fa',
    'noHttps',
    'old',
    'incomplete',
    'duplicates',
  ]
  for (const category of order) {
    if (securityCategoryItems(report, category).some((candidate) => candidate.id === item.id)) {
      return {
        category,
        label: ISSUE_LABELS[category],
        shortLabel: ISSUE_SHORT_LABELS[category],
        description: ISSUE_DESCRIPTIONS[category],
      }
    }
  }
  return null
}
