/**
 * Protocole du pont natif entre l’extension navigateur et l’application
 * desktop.
 *
 * Le relais (mode « hôte de messagerie native » du binaire Coffre) ne voit que
 * des trames JSON. Après appairage, chaque requête et chaque réponse est
 * chiffrée en AES-256-GCM avec une clé de session dérivée par ECDH P-256 puis
 * HKDF-SHA-256. Un identifiant de session et un compteur par direction
 * empêchent le rejeu après redémarrage.
 *
 * L’extension ne stocke que la clé de session (dans `chrome.storage.local`) ;
 * l’application la conserve dans le trousseau du système.
 */

export const BRIDGE_PROTOCOL_VERSION = 3

/** Type de client demandeur d’un appairage natif (extension navigateur ou CLI). */
export type BridgeClientKind = 'extension' | 'cli'

/** Tentatives d’appairage bien formées comptées par fenêtre et par kind (P19, D5). */
export const BRIDGE_PAIRING_MAX_ATTEMPTS = 5
export const BRIDGE_PAIRING_ATTEMPT_WINDOW_MS = 5 * 60_000
/** Durée de vie d’une demande d’appairage en attente (inchangée). */
export const BRIDGE_PAIRING_TTL_MS = 120_000
export const BRIDGE_HOST_NAME = 'app.coffre.bridge'
export const BRIDGE_SESSION_STORAGE_KEY = 'bridgeSession'
/** Compte du trousseau pour la clé d’appairage (Windows et Linux). */
export const BRIDGE_KEYCHAIN_ACCOUNT = 'bridge:session'

export type BridgeDirection = 'extension-to-app' | 'app-to-extension'

export interface BridgeKeyPair {
  privateKey: CryptoKey
  /** Clé publique brute P-256, encodée en base64. */
  publicKey: string
}

export interface BridgePairBegin {
  id: string
  type: 'pair-begin'
  /** Version du protocole exigée sur tout nouvel appairage (P19 : 3). */
  protocolVersion?: number
  publicKey: string
  /**
   * Type de client demandeur. Absent = extension navigateur historique.
   * 'cli' = coffre-cli sur Unix : l'appairage utilise alors un emplacement
   * de clé distinct, pour ne jamais écraser la clé de l'extension.
   */
  client?: 'extension' | 'cli'
  /**
   * Demande de récupération de la clé existante. Liée au transcript SAS et
   * à la dérivation v3, et affichée comme restauration des deux côtés
   * (jamais silencieuse). Sans clé existante côté application, refus
   * explicite `pairing-recover-unavailable`.
   */
  recover?: boolean
  /**
   * Identité déclarative de l’extension (EXT-08) : `runtime.id` et nom du
   * manifeste, affichés à titre indicatif seulement — aucune valeur
   * d’authentification, jamais liées au transcript.
   */
  extensionId?: string
  extensionName?: string
}

export interface BridgePairPending {
  id: string
  type: 'pair-pending'
  protocolVersion?: number
  code: string
  publicKey: string
}

export interface BridgeEncryptedEnvelope {
  id: string
  type: 'enc'
  session: string
  counter: number
  iv: string
  data: string
}

export interface BridgeHello {
  id: string
  type: 'hello'
  protocolVersion?: number
  session: string
  paired: boolean
  unlocked: boolean
  /** Écho du type de client de la connexion (additif). */
  client?: 'extension' | 'cli'
}

export interface BridgePlainMessage {
  id: string
  type: string
  [key: string]: unknown
}

export class BridgeCryptoError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'BridgeCryptoError'
  }
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export function decodeBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

/** Identifiant aléatoire d’une requête ou d’une session. */
export function bridgeRandomId(): string {
  return encodeBase64(randomBytes(16)).replace(/[+/=]/g, '').slice(0, 22)
}

/**
 * Empreinte courte d’une clé publique, affichée des deux côtés : les 16
 * premiers caractères hexadécimaux en majuscules du SHA-256 de la clé brute
 * (8 premiers octets), regroupés par 4. Rendu d’affichage seulement — aucune
 * valeur stockée ni comparée par le code n’en dépend. Même définition en
 * Rust côté CLI (P19, D1) : la comparaison visuelle des empreintes croisées
 * (sa clé et celle du pair, libellées par partie) est la barrière réelle
 * contre un substitut ; le code court seul peut être meulé (~1000 clés par
 * jambe pour une collision à 6 chiffres).
 */
export async function bridgePublicKeyFingerprint(
  publicKey: string,
): Promise<string> {
  const bytes = decodeBase64(publicKey)
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)),
  )
  try {
    let hex = ''
    for (let index = 0; index < 8; index++) {
      hex += digest[index].toString(16).padStart(2, '0')
    }
    return hex.toUpperCase().replace(/(.{4})(?=.)/g, '$1-')
  } finally {
    digest.fill(0)
  }
}

/**
 * Réduction partagée vers le code à six chiffres : premiers 4 octets du
 * SHA-256 du transcript, entier 32 bits modulo 1 000 000. Extraite du mode
 * Web P20 (comportement inchangé : mêmes vecteurs) ; le transcript natif v3
 * ci-dessous est un domaine distinct.
 */
export async function computeBridgePairingCode(
  transcript: string,
): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', encoder.encode(transcript)),
  )
  try {
    const value =
      (digest[0] * 0x1000000 +
        ((digest[1] << 16) | (digest[2] << 8) | digest[3])) >>>
      0
    return String(value % 1_000_000).padStart(6, '0')
  } finally {
    digest.fill(0)
  }
}

/**
 * Code d’appairage natif v3 (SAS) : SHA-256 réduit du transcript ordonné
 * liant version, rôles, kind et recover aux deux clés publiques. Contrôle
 * de cohérence seulement (un substitut actif recalcule le SAS de chacune de
 * ses jambes) ; la barrière est la comparaison visuelle du code et des
 * empreintes croisées (docs/SECURITY.md § 2.11).
 */
export async function computeNativeBridgePairingCode(
  appPublicKey: string,
  clientPublicKey: string,
  kind: BridgeClientKind,
  recover: boolean,
): Promise<string> {
  const transcript = [
    'coffre-bridge-pairing-v3',
    `version=${BRIDGE_PROTOCOL_VERSION}`,
    `app=${appPublicKey}`,
    `client=${clientPublicKey}`,
    `kind=${kind}`,
    `recover=${recover ? 1 : 0}`,
  ].join('\n')
  return computeBridgePairingCode(transcript)
}

/** Vrai si la clé publique ressemble à une clé P-256 brute (65 octets, 0x04). */
export function isP256PublicKey(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false
  try {
    const bytes = decodeBase64(value)
    const valid = bytes.length === 65 && bytes[0] === 0x04
    bytes.fill(0)
    return valid
  } catch {
    return false
  }
}

export type BridgePairBeginFormError =
  | 'pairing-version'
  | 'pairing-key'

export interface BridgePairBeginForm {
  kind: BridgeClientKind
  recover: boolean
  clientPublicKey: string
  /** Identité déclarative sanitisée (affichage seulement, jamais liée). */
  extensionId?: string
  extensionName?: string
}

function declarativeIdentity(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined
  let cleaned = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    cleaned += code <= 0x1f || code === 0x7f ? ' ' : char
  }
  cleaned = cleaned.trim().slice(0, maxLength)
  return cleaned || undefined
}

/**
 * Validation de forme d’un `pair-begin` (P19, D3/D5) : seuls les messages
 * bien formés sont comptés par la limite de tentatives. Version absente,
 * < 3 ou > 3 sur un nouvel appairage = `pairing-version` explicite ;
 * clé invalide, kind invalide ou `recover` interdit pour le CLI =
 * `pairing-key`. L’identité d’extension déclarative (EXT-08) est seulement
 * sanitisée pour l’affichage : une forme invalide l’ignore, sans refuser
 * l’appairage (builds de développement à autre identifiant).
 */
export function validateBridgePairBeginForm(
  message: Record<string, unknown>,
): BridgePairBeginForm | { error: BridgePairBeginFormError } {
  if (message.protocolVersion !== BRIDGE_PROTOCOL_VERSION) {
    return { error: 'pairing-version' }
  }
  if (!isP256PublicKey(message.publicKey)) {
    return { error: 'pairing-key' }
  }
  const client = message.client
  if (client !== undefined && client !== 'extension' && client !== 'cli') {
    return { error: 'pairing-key' }
  }
  const kind: BridgeClientKind = client === 'cli' ? 'cli' : 'extension'
  if (
    message.recover !== undefined &&
    typeof message.recover !== 'boolean'
  ) {
    return { error: 'pairing-key' }
  }
  const recover = message.recover === true
  if (kind === 'cli' && recover) {
    return { error: 'pairing-key' }
  }
  const extensionId = declarativeIdentity(message.extensionId, 128)
  const extensionName = declarativeIdentity(message.extensionName, 80)
  return {
    kind,
    recover,
    clientPublicKey: message.publicKey,
    ...(extensionId ? { extensionId } : {}),
    ...(extensionName ? { extensionName } : {}),
  }
}

/**
 * Limite des tentatives d’appairage natif côté application (P19, D5) :
 * 5 `pair-begin` bien formés par fenêtre fixe de 5 minutes ancrée au
 * premier essai compté, compteurs séparés par kind. `tryAcquire` compte à
 * l’acceptation (demande en attente créée) ; un refus de quota ne compte
 * pas et ne prolonge pas la fenêtre. Aucune remise à zéro au verrouillage
 * ni au succès (l’instance vit avec le composant) ; un redémarrage de
 * l’application réinitialise le quota — limite assumée et documentée.
 */
export class BridgePairingAttemptLimiter {
  readonly #windows = new Map<
    BridgeClientKind,
    { anchor: number; count: number }
  >()

  tryAcquire(kind: BridgeClientKind, now: number = Date.now()): boolean {
    const current = this.#windows.get(kind)
    if (!current || now >= current.anchor + BRIDGE_PAIRING_ATTEMPT_WINDOW_MS) {
      this.#windows.set(kind, { anchor: now, count: 1 })
      return true
    }
    if (current.count >= BRIDGE_PAIRING_MAX_ATTEMPTS) return false
    current.count += 1
    return true
  }
}

export async function createBridgeKeyPair(): Promise<BridgeKeyPair> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey)
  return {
    privateKey: pair.privateKey,
    publicKey: encodeBase64(new Uint8Array(raw)),
  }
}

async function deriveSessionKeyHkdf(
  privateKey: CryptoKey,
  peerPublicKey: string,
  salt: string,
  infoText: string,
): Promise<string> {
  let peerKey: CryptoKey
  try {
    peerKey = await crypto.subtle.importKey(
      'raw',
      decodeBase64(peerPublicKey) as BufferSource,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    )
  } catch (error) {
    throw new BridgeCryptoError('Clé publique de pair invalide', { cause: error })
  }

  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerKey },
    privateKey,
    256,
  )
  const info = encoder.encode(infoText)
  const sharedBytes = new Uint8Array(shared)
  try {
    // HKDF-SHA-256 (extract puis expand) implémenté avec HMAC WebCrypto :
    // évite de dépendre de l’algorithme HKDF des anciennes WebViews.
    const prk = await hmacSha256(encoder.encode(salt), sharedBytes)
    const blockInput = new Uint8Array(info.length + 1)
    blockInput.set(info)
    blockInput[info.length] = 1
    try {
      const okm = await hmacSha256(prk, blockInput)
      try {
        return encodeBase64(okm)
      } finally {
        okm.fill(0)
      }
    } finally {
      prk.fill(0)
      blockInput.fill(0)
    }
  } finally {
    sharedBytes.fill(0)
    info.fill(0)
  }
}

/**
 * Dérive la clé de session historique (v1). La clé publique locale et celle
 * du pair sont triées et incluses dans l’information HKDF : les deux côtés
 * obtiennent la même clé, et une substitution de clé publique change la
 * dérivation. Conservée telle quelle pour le mode Web P20 et pour les
 * sessions déjà appairées pendant la fenêtre de transition v3 (P19, D6) —
 * la clé stockée porte déjà son domaine, aucun marqueur n’est requis.
 */
export async function deriveBridgeSessionKey(
  privateKey: CryptoKey,
  ownPublicKey: string,
  peerPublicKey: string,
): Promise<string> {
  const pair = [ownPublicKey, peerPublicKey].sort().join(':')
  return deriveSessionKeyHkdf(
    privateKey,
    peerPublicKey,
    'coffre-bridge-v1',
    `aes-256-gcm:${pair}`,
  )
}

/**
 * Dérive la clé d’un NOUVEL appairage v3 (P19, D3/D4) : domaine HKDF distinct
 * liant version (via le domaine), rôles ordonnés, kind et recover aux deux
 * clés. `peerPublicKey` est la clé ECDH du pair ; les rôles restent ordonnés
 * (`app` = application, `client` = extension ou CLI) sur les deux côtés.
 * Pour `recover`, cette dérivation protège l’enveloppe de la clé existante
 * (la clé transportée reste celle déjà stockée).
 */
export async function deriveBridgeSessionKeyV3(
  privateKey: CryptoKey,
  peerPublicKey: string,
  appPublicKey: string,
  clientPublicKey: string,
  kind: BridgeClientKind,
  recover: boolean,
): Promise<string> {
  return deriveSessionKeyHkdf(
    privateKey,
    peerPublicKey,
    'coffre-bridge-v3',
    `aes-256-gcm-v3:app=${appPublicKey}:client=${clientPublicKey}:kind=${kind}:recover=${recover ? 1 : 0}`,
  )
}

async function hmacSha256(
  key: Uint8Array,
  message: Uint8Array,
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', cryptoKey, message as BufferSource),
  )
}

function bridgeAad(
  session: string,
  direction: BridgeDirection,
  counter: number,
): Uint8Array {
  return encoder.encode(`coffre-bridge:v1:${session}:${direction}:${counter}`)
}

async function importSessionKey(key: string): Promise<CryptoKey> {
  const bytes = decodeBase64(key)
  if (bytes.length !== 32) {
    throw new BridgeCryptoError('Clé de session invalide')
  }
  try {
    return await crypto.subtle.importKey(
      'raw',
      bytes as BufferSource,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt'],
    )
  } finally {
    bytes.fill(0)
  }
}

export async function encryptBridgePayload(
  key: string,
  session: string,
  counter: number,
  direction: BridgeDirection,
  payload: unknown,
): Promise<{ iv: string; data: string }> {
  const cryptoKey = await importSessionKey(key)
  const nonce = randomBytes(12)
  const plaintext = encoder.encode(JSON.stringify(payload))
  try {
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: nonce as BufferSource,
        additionalData: bridgeAad(session, direction, counter) as BufferSource,
        tagLength: 128,
      },
      cryptoKey,
      plaintext as BufferSource,
    )
    return {
      iv: encodeBase64(nonce),
      data: encodeBase64(new Uint8Array(ciphertext)),
    }
  } finally {
    nonce.fill(0)
    plaintext.fill(0)
  }
}

export async function decryptBridgePayload(
  key: string,
  session: string,
  counter: number,
  direction: BridgeDirection,
  envelope: { iv: string; data: string },
): Promise<unknown> {
  const cryptoKey = await importSessionKey(key)
  const nonce = decodeBase64(envelope.iv)
  if (nonce.length !== 12) {
    nonce.fill(0)
    throw new BridgeCryptoError('Nonce invalide')
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce as BufferSource,
        additionalData: bridgeAad(session, direction, counter) as BufferSource,
        tagLength: 128,
      },
      cryptoKey,
      decodeBase64(envelope.data) as BufferSource,
    )
    return JSON.parse(decoder.decode(plaintext)) as unknown
  } catch (error) {
    throw new BridgeCryptoError('Message du pont illisible ou altéré', {
      cause: error,
    })
  } finally {
    nonce.fill(0)
  }
}
