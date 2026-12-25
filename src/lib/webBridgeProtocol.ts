/**
 * Appairage et preuve du mode Web de l’extension (P20, EXT-03).
 *
 * Le mode onglet (`window.__coffreExtension`) ne faisait confiance qu’à
 * l’adresse configurée : n’importe quel serveur local pouvait se faire passer
 * pour l’application déverrouillée. Désormais, l’application Web et
 * l’extension dérivent une clé de session par ECDH P-256 / HKDF-SHA-256
 * (mêmes primitives que le pont natif, `bridgeProtocol.ts`, aucune nouvelle
 * dépendance) après une autorisation explicite dans l’application, avec un
 * code lié aux deux clés publiques (transcript : SHA-256 des deux clés
 * publiques triées). Avant chaque opération sensible, l’extension exige une
 * preuve fraîche : un défi à usage unique chiffré sous la clé de session.
 * Sans appairage valide, l’extension refuse et n’envoie ni ne reçoit aucun
 * secret ; une application Web v2 est refusée explicitement.
 *
 * Limite assumée (voir docs/SECURITY.md § 2.10) : tout script de la même
 * origine que l’application est au niveau de privilège de la passerelle
 * elle-même ; l’appairage authentifie l’application auprès de l’extension,
 * pas l’appelant auprès de l’application.
 */

import {
  computeBridgePairingCode,
  decryptBridgePayload,
  encryptBridgePayload,
  isP256PublicKey as isBridgeP256PublicKey,
} from './bridgeProtocol'

export { isBridgeP256PublicKey as isP256PublicKey }

export const WEB_BRIDGE_VERSION = 3
/** Contexte AAD de la preuve fraîche (session fixe, compteur 1 : la fraîcheur
 * vient du défi aléatoire à usage unique, pas du compteur). */
export const WEB_PROOF_SESSION = 'coffre-web-proof-v3'
export const WEB_PROOF_COUNTER = 1
/** Fenêtre de validité d’une preuve enregistrée côté application. */
export const WEB_PROOF_TTL_MS = 30_000
export const WEB_PAIRING_TTL_MS = 120_000
export const WEB_PAIRING_MAX_ATTEMPTS = 5
export const WEB_PAIRING_ATTEMPT_WINDOW_MS = 5 * 60_000

/** Opérations sensibles du mode onglet exigeant une preuve fraîche. */
export const WEB_PROOF_METHODS = [
  'search',
  'fill',
  'assessHost',
  'recordPhishingChoice',
  'checkLogin',
  'saveLogin',
  'saveCard',
  'saveIdentity',
  'passkeyCreate',
  'passkeyGet',
  'generateAlias',
  'recordGeneratedPassword',
  'status',
] as const

export type WebProofMethod = (typeof WEB_PROOF_METHODS)[number]

export interface WebPairBeginInput {
  publicKey: string
}

export interface WebPairBeginResult {
  pairId: string
  publicKey: string
  code: string
}

export type WebPairStatus = 'pending' | 'accepted' | 'rejected' | 'expired'

export interface WebProofEnvelope {
  iv: string
  data: string
}

export interface WebProofPayload {
  type: 'web-proof'
  challenge: string
  method: string
}

export type WebProofVerdict = 'ok' | 'invalid' | 'undecryptable'

/**
 * Code d’appairage à six chiffres calculé depuis les deux clés publiques
 * (transcript) : une clé publique substituée donne un code différent des
 * deux côtés. Délègue la réduction partagée à `computeBridgePairingCode`
 * (P19) : transcript et vecteurs P20 inchangés.
 */
export async function computeWebPairingCode(
  appPublicKey: string,
  extensionPublicKey: string,
): Promise<string> {
  const pair = [appPublicKey, extensionPublicKey].sort().join(':')
  return computeBridgePairingCode(pair)
}

/** Chiffre un défi sous la clé de session (côté application). */
export async function createWebProof(
  sessionKey: string,
  challenge: string,
  method: string,
): Promise<WebProofEnvelope> {
  const payload: WebProofPayload = { type: 'web-proof', challenge, method }
  return encryptBridgePayload(
    sessionKey,
    WEB_PROOF_SESSION,
    WEB_PROOF_COUNTER,
    'app-to-extension',
    payload,
  )
}

/**
 * Vérifie la preuve d’un défi précis émis pour une méthode précise (côté
 * extension). Un rejeu d’une ancienne enveloppe échoue sur le défi ; une clé
 * qui ne déchiffre plus rien signale un appairage remplacé ou révoqué.
 */
export async function verifyWebProof(
  sessionKey: string,
  envelope: WebProofEnvelope,
  challenge: string,
  method: string,
): Promise<WebProofVerdict> {
  let decoded: unknown
  try {
    decoded = await decryptBridgePayload(
      sessionKey,
      WEB_PROOF_SESSION,
      WEB_PROOF_COUNTER,
      'app-to-extension',
      envelope,
    )
  } catch {
    return 'undecryptable'
  }
  const payload = decoded as Partial<WebProofPayload> | null
  if (
    !payload ||
    payload.type !== 'web-proof' ||
    payload.challenge !== challenge ||
    payload.method !== method
  ) {
    return 'invalid'
  }
  return 'ok'
}
/** Preuves en attente au plus, par méthode (défense contre l’accumulation). */
export const WEB_PROOF_MAX_PENDING = 16

/**
 * Registre côté application des preuves fraîches émises pour l’extension.
 * Chaque preuve autorise **un seul** appel de sa méthode, dans la fenêtre
 * `WEB_PROOF_TTL_MS`. Plusieurs preuves d’une même méthode peuvent coexister :
 * deux recherches concurrentes de l’extension (badge du nombre de connexions
 * et menu, par exemple) obtiennent chacune la leur, au lieu que la seconde
 * écrase la première et que l’un des appels reçoive une liste vide.
 */
export interface WebProofLedger {
  grant(method: string, now?: number): void
  consume(method: string, now?: number): boolean
  clear(): void
}

export function createWebProofLedger(
  ttlMs = WEB_PROOF_TTL_MS,
  maxPending = WEB_PROOF_MAX_PENDING,
): WebProofLedger {
  const pending = new Map<string, number[]>()
  const fresh = (method: string, now: number): number[] => {
    const list = (pending.get(method) ?? []).filter((expiresAt) => expiresAt >= now)
    if (list.length) pending.set(method, list)
    else pending.delete(method)
    return list
  }
  return {
    grant(method, now = Date.now()) {
      const list = fresh(method, now)
      list.push(now + ttlMs)
      // Les plus anciennes tombent d’abord : jamais plus de `maxPending`.
      while (list.length > maxPending) list.shift()
      pending.set(method, list)
    },
    consume(method, now = Date.now()) {
      const list = fresh(method, now)
      if (!list.length) return false
      list.shift()
      if (!list.length) pending.delete(method)
      return true
    },
    clear() {
      pending.clear()
    },
  }
}
