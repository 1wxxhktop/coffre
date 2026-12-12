/**
 * Stockage de l’appairage du mode Web côté application (P20, option B-a).
 *
 * La clé privée de l’application est persistée dans IndexedDB de l’origine
 * Coffre Web : jamais `localStorage`, jamais dans le contenu chiffré du
 * coffre (aucun changement de format). Un faux serveur sur une autre origine
 * ne peut ni la lire ni prouver ; tout script de la même origine partage son
 * niveau de privilège (limite assumée, docs/SECURITY.md § 2.10).
 *
 * La clé publique de l’extension appairée vit dans la même base : la
 * passerelle n’émet de preuve que pour cette clé, et un ré-appairage la
 * remplace (l’ancienne clé de session devient inutilisable).
 */

import {
  createBridgeKeyPair,
  decodeBase64,
  type BridgeKeyPair,
} from './bridgeProtocol'

const DB_NAME = 'coffre-web-bridge'
const DB_VERSION = 1
const KEY_STORE = 'keys'
const PAIRING_STORE = 'pairings'
const APP_KEY_ID = 'app'
const EXTENSION_KEY_ID = 'extension'

interface StoredAppKey {
  publicKey: string
  /** Clé privée PKCS8 encodée en base64. */
  privateKey: string
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const database = request.result
        if (!database.objectStoreNames.contains(KEY_STORE)) {
          database.createObjectStore(KEY_STORE)
        }
        if (!database.objectStoreNames.contains(PAIRING_STORE)) {
          database.createObjectStore(PAIRING_STORE)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbGet<T>(store: string, key: string): Promise<T | null> {
  const database = await openDatabase()
  if (!database) return null
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(store, 'readonly')
      const request = transaction.objectStore(store).get(key)
      request.onsuccess = () => resolve((request.result as T) ?? null)
      request.onerror = () => resolve(null)
      transaction.onerror = () => resolve(null)
      transaction.onabort = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function idbPut(store: string, key: string, value: unknown): Promise<boolean> {
  const database = await openDatabase()
  if (!database) return false
  return new Promise((resolve) => {
    try {
      const transaction = database.transaction(store, 'readwrite')
      transaction.objectStore(store).put(value, key)
      transaction.oncomplete = () => resolve(true)
      transaction.onerror = () => resolve(false)
      transaction.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

async function idbDelete(store: string, key: string): Promise<void> {
  const database = await openDatabase()
  if (!database) return
  await new Promise<void>((resolve) => {
    try {
      const transaction = database.transaction(store, 'readwrite')
      transaction.objectStore(store).delete(key)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => resolve()
      transaction.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

/**
 * Paire de clés applicative persistante de l’origine (créée au premier
 * appairage). La clé privée est réimportée en non extractable pour l’usage ;
 * seul le PKCS8 stocké permet de la retrouver entre deux chargements.
 */
export async function loadOrCreateWebBridgeKeyPair(): Promise<BridgeKeyPair | null> {
  const stored = await idbGet<StoredAppKey>(KEY_STORE, APP_KEY_ID)
  if (stored && typeof stored.publicKey === 'string' && typeof stored.privateKey === 'string') {
    try {
      const privateKey = await crypto.subtle.importKey(
        'pkcs8',
        decodeBase64(stored.privateKey) as BufferSource,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits'],
      )
      return { privateKey, publicKey: stored.publicKey }
    } catch {
      // Entrée illisible : on repart d’une paire neuve ci-dessous. L’ancien
      // appairage devient alors invalide (ré-appairage requis, jamais de
      // preuve silencieuse avec une clé différente).
    }
  }
  try {
    const pair = await createBridgeKeyPair()
    const pkcs8 = new Uint8Array(
      await crypto.subtle.exportKey('pkcs8', pair.privateKey),
    )
    try {
      const saved = await idbPut(KEY_STORE, APP_KEY_ID, {
        publicKey: pair.publicKey,
        privateKey: encodeBase64(pkcs8),
      } satisfies StoredAppKey)
      // Sans persistance fiable, la paire ne peut pas servir durablement :
      // mieux vaut refuser l’appairage que promettre une preuve impossible
      // au chargement suivant.
      if (!saved) return null
      return pair
    } finally {
      pkcs8.fill(0)
    }
  } catch {
    return null
  }
}

/** Clé publique de l’extension appairée, ou `null` sans appairage. */
export async function loadWebPairedExtensionPublicKey(): Promise<string | null> {
  const stored = await idbGet<{ publicKey?: unknown }>(PAIRING_STORE, EXTENSION_KEY_ID)
  return typeof stored?.publicKey === 'string' && stored.publicKey
    ? stored.publicKey
    : null
}

/** Enregistre (ou remplace) la clé publique de l’extension appairée. */
export async function storeWebPairedExtensionPublicKey(
  publicKey: string,
): Promise<boolean> {
  return idbPut(PAIRING_STORE, EXTENSION_KEY_ID, { publicKey })
}

/** Révoque l’appairage Web côté application (la clé applicative survit). */
export async function clearWebPairing(): Promise<void> {
  await idbDelete(PAIRING_STORE, EXTENSION_KEY_ID)
}