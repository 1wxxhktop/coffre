/**
 * Instantané de diagnostic local (O03) : builder pur à allowlist stricte.
 *
 * L’objet produit est construit champ par champ à partir des seules entrées
 * autorisées (version, plateforme, version de format, compteurs bornés,
 * présence de fonctionnalités, codes d’erreur stables horodatés). Tout champ
 * supplémentaire présent dans les entrées — titre, secret, URL, nom de
 * fichier, chemin, message d’erreur — est structurellement impossible à
 * retrouver dans la sortie. Aucun réseau, aucun stockage : la collecte et
 * le téléchargement restent aux points d’appel (Réglages).
 */

export type DiagnosticsPlatform = 'web' | 'desktop' | 'android' | 'ios' | 'unknown'

export interface DiagnosticsInput {
  appVersion: string
  platform: DiagnosticsPlatform
  /** Date ISO de génération (horodatage, jamais un contenu). */
  generatedAt: string
  /** Version du format du fichier ouvert, ou `null` si aucun. */
  formatVersion: number | null
  counts: {
    vaults: number
    items: number
    trashedItems: number
    attachments: number
    attachmentTotalBytes: number
  }
  features: {
    /** Enveloppe de récupération présente dans le fichier ouvert. */
    recoveryEnvelope: boolean
    /** Enrôlement PRF (clé de sécurité) présent dans le fichier ouvert. */
    prfEnrolled: boolean
    /** MAC d’intégrité présent dans le fichier ouvert. */
    integrityPresent: boolean
  }
  /**
   * Erreurs récentes d’une source bornée existante, si elle existe : seuls
   * le type/code et l’horodatage sont repris, jamais le message ni le
   * contexte. Aucune source de ce type n’existe aujourd’hui (O03) : la
   * collecte passe une liste vide.
   */
  /** Diagnostics activés dans les réglages au moment de la génération. */
  diagnosticsEnabled?: boolean
  recentErrors?: Array<{ code: string; at: string }>
}

export interface DiagnosticsSnapshot {
  appVersion: string
  /** Recopie la bascule des réglages au moment de la génération. */
  diagnosticsEnabled: boolean
  platform: DiagnosticsPlatform
  generatedAt: string | null
  formatVersion: number | null
  counts: DiagnosticsInput['counts']
  features: DiagnosticsInput['features']
  recentErrors: Array<{ code: string; at: string }>
}

const MAX_COUNT = 10_000_000
const MAX_ATTACHMENT_BYTES = 1_000_000_000_000
const MAX_RECENT_ERRORS = 20
const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,40})?$/
const ERROR_CODE_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const PLATFORMS: ReadonlySet<string> = new Set(['web', 'desktop', 'android', 'ios'])

function boundedCount(value: unknown, max: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? Math.min(value, max)
    : 0
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? new Date(time).toISOString() : null
}

function sanitizeRecentErrors(
  input: DiagnosticsInput['recentErrors'],
): DiagnosticsSnapshot['recentErrors'] {
  if (!Array.isArray(input)) return []
  const sanitized: DiagnosticsSnapshot['recentErrors'] = []
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue
    const code = typeof entry.code === 'string' ? entry.code.toLowerCase() : ''
    const at = isoOrNull(entry.at)
    if (!ERROR_CODE_PATTERN.test(code) || !at) continue
    const safeCode = /(secret|password|passwd|motdepasse|token|api[-_]?key|access[-_]?key|private|credential)/.test(
      code,
    )
      ? 'error'
      : code
    sanitized.push({ code: safeCode, at })
    if (sanitized.length >= MAX_RECENT_ERRORS) break
  }
  return sanitized
}

/** Construit l’instantané exporté depuis les seules entrées allowlistées. */
export function buildDiagnosticsSnapshot(input: DiagnosticsInput): DiagnosticsSnapshot {
  const source = input ?? ({} as DiagnosticsInput)
  const formatVersion =
    typeof source.formatVersion === 'number' &&
    Number.isInteger(source.formatVersion) &&
    source.formatVersion >= 1 &&
    source.formatVersion <= 4
      ? source.formatVersion
      : null
  return {
    appVersion:
      typeof source.appVersion === 'string' && VERSION_PATTERN.test(source.appVersion)
        ? source.appVersion
        : 'unknown',
    diagnosticsEnabled: source.diagnosticsEnabled === true,
    platform: PLATFORMS.has(source.platform) ? source.platform : 'unknown',
    generatedAt: isoOrNull(source.generatedAt),
    formatVersion,
    counts: {
      vaults: boundedCount(source.counts?.vaults, MAX_COUNT),
      items: boundedCount(source.counts?.items, MAX_COUNT),
      trashedItems: boundedCount(source.counts?.trashedItems, MAX_COUNT),
      attachments: boundedCount(source.counts?.attachments, MAX_COUNT),
      attachmentTotalBytes: boundedCount(
        source.counts?.attachmentTotalBytes,
        MAX_ATTACHMENT_BYTES,
      ),
    },
    features: {
      recoveryEnvelope: source.features?.recoveryEnvelope === true,
      prfEnrolled: source.features?.prfEnrolled === true,
      integrityPresent: source.features?.integrityPresent === true,
    },
    recentErrors: sanitizeRecentErrors(source.recentErrors),
  }
}

/**
 * Classe la plateforme depuis l’agent utilisateur (texte jamais conservé).
 * Hors Tauri, une page web reste « web » même sur un système bureau.
 */
export function diagnosticsPlatformFromUserAgent(
  userAgent: string,
  isTauri: boolean,
): DiagnosticsPlatform {
  if (!userAgent) return 'unknown'
  if (/Android/i.test(userAgent)) return 'android'
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios'
  return isTauri ? 'desktop' : 'web'
}
