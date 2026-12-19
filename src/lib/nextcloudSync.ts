/**
 * Configuration Nextcloud pour la synchronisation, sur le moteur WebDAV S01.
 *
 * Nextcloud n'a pas de protocole de synchronisation propre ici : son serveur
 * expose le WebDAV standard sous /remote.php/dav/files/<identifiant>/.
 * Ce module se limite donc à valider la configuration saisie (URL du
 * serveur, identifiant, mot de passe d'application) et à dériver l'URL
 * WebDAV de base correspondante. Les identifiants résultants sont exactement
 * ceux des autres transports WebDAV : ils sont scellés dans le sidecar
 * webdavCredentials du coffre (voir vault.ts), jamais stockés en clair
 * dans un nouveau format, et aucun appel réseau n'a lieu tant que
 * l'utilisateur ne lance pas un test ou n'active pas la synchronisation.
 */

import type { WebDavCredentials } from './types'

export interface NextcloudConfigInput {
  serverUrl: string
  username: string
  appPassword: string
}

const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '::1']

/**
 * Valide la configuration Nextcloud saisie. Renvoie un message d'erreur en
 * français (sans jamais reprendre de valeur saisie, donc sans secret), ou
 * null si la configuration est acceptable. Le serveur Rust revérifie
 * l'URL dérivée avant chaque requête.
 */
export function validateNextcloudConfig(input: NextcloudConfigInput): string | null {
  const serverUrl = input.serverUrl.trim()
  const username = input.username.trim()
  if (!serverUrl) return 'Saisissez l’URL du serveur Nextcloud.'
  if (!username) return 'Saisissez l’identifiant Nextcloud.'
  const hasForbiddenChar = [...username].some((ch) => {
    const code = ch.codePointAt(0) ?? 0
    return code <= 0x1f || code === 0x7f
  })
  if (username.length > 256 || hasForbiddenChar || /[\s/?#\\]/.test(username)) {
    return 'L’identifiant Nextcloud ne doit pas contenir d’espace, de slash ni de caractère de contrôle.'
  }
  if (!input.appPassword.trim()) {
    return 'Saisissez le mot de passe d’application Nextcloud.'
  }
  if (input.appPassword.length > 1024) {
    return 'Le mot de passe d’application Nextcloud est invalide.'
  }
  let url: URL
  try {
    url = new URL(serverUrl)
  } catch {
    return 'URL Nextcloud invalide'
  }
  if (url.username || url.password) {
    return 'L’URL Nextcloud ne doit pas contenir d’identifiant'
  }
  if (url.search || url.hash) {
    return 'L’URL Nextcloud ne doit pas contenir de recherche ni de fragment'
  }
  if (url.protocol === 'https:') return null
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.includes(url.hostname)) return null
  return 'HTTPS requis (HTTP réservé à 127.0.0.1/localhost pour les tests)'
}

/**
 * URL WebDAV de base Nextcloud pour un identifiant donné.
 *
 * - racine du serveur (ou sous-dossier d'installation) :
 *   ajoute /remote.php/dav/files/<identifiant> ;
 * - /remote.php/dav : ajoute /files/<identifiant> ;
 * - URL /remote.php/dav/files/... ou ancien point de terminaison
 *   /remote.php/webdav : conservée telle quelle (sans slash final).
 */
export function normalizeNextcloudServerUrl(serverUrl: string, username: string): string {
  const base = serverUrl.trim().replace(/\/+$/, '')
  const segment = encodeURIComponent(username.trim())
  if (/\/remote\.php\/dav\/files\/[^/]+$/i.test(base)) return base
  if (/\/remote\.php\/webdav$/i.test(base)) return base
  if (/\/remote\.php\/dav$/i.test(base)) return base + '/files/' + segment
  return base + '/remote.php/dav/files/' + segment
}

/** Vrai si l'URL ressemble au point de terminaison WebDAV d'un Nextcloud. */
export function isNextcloudDavUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim())
    return /\/remote\.php\/(dav\/files\/[^/]+|webdav)\/?$/i.test(url.pathname)
  } catch {
    return false
  }
}

/**
 * Identifiants WebDAV à stocker dans le sidecar existant du coffre.
 * Lève l'erreur de validation (validateNextcloudConfig) si la
 * configuration est refusée.
 */
export function nextcloudDavCredentials(input: NextcloudConfigInput): WebDavCredentials {
  const invalid = validateNextcloudConfig(input)
  if (invalid) throw new Error(invalid)
  return {
    url: normalizeNextcloudServerUrl(input.serverUrl, input.username),
    username: input.username.trim(),
    password: input.appPassword,
  }
}

const VALIDATION_PREFIXES = [
  'URL Nextcloud',
  'L’URL Nextcloud',
  'Saisissez',
  'L’identifiant Nextcloud',
  'Le mot de passe d’application Nextcloud',
  'HTTPS requis',
]

/**
 * Traduit une erreur du transport WebDAV existant en message nommé pour
 * l'interface Nextcloud, sans jamais laisser passer un message inconnu
 * (qui pourrait contenir une valeur saisie). Les erreurs du moteur Rust
 * sont des chaînes fixes sans secret ; seuls les messages de validation
 * ci-dessus — construits sans valeur saisie — sont repris tels quels.
 */
export function describeNextcloudError(error: unknown): string {
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? error.message
        : ''
  if (message.includes('WEBDAV_CONFLICT') || message.includes('412')) {
    return 'Conflit de synchronisation : un autre appareil a modifié le fichier distant entre-temps. La synchronisation a été annulée sans écrasement ; réessayez.'
  }
  if (message.includes('injoignable')) {
    return 'Serveur Nextcloud injoignable : vérifiez l’URL du serveur puis réessayez.'
  }
  if (message.includes('401') || message.includes('403')) {
    return 'Authentification Nextcloud refusée : vérifiez l’identifiant et le mot de passe d’application.'
  }
  if (message.includes('409') || message.includes('507')) {
    return 'Le dossier distant n’a pas pu être créé sur le serveur Nextcloud (conflit ou quota) : vérifiez l’URL, les droits du compte et l’espace disponible.'
  }
  if (VALIDATION_PREFIXES.some((prefix) => message.startsWith(prefix))) {
    return message
  }
  return 'Connexion au serveur Nextcloud impossible.'
}
