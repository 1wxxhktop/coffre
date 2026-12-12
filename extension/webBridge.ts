/**
 * Stockage de la clé d’appairage du mode Web côté extension (P20).
 *
 * La clé de session dérivée lors de l’appairage avec l’onglet Coffre est
 * conservée dans une entrée **liée à l’origine `appUrl` configurée** :
 * changer d’adresse rend l’entrée muette (ré-appairage exigé, jamais de
 * réutilisation pour une autre origine). Les zones reprennent celles du pont
 * natif (`extension/nativeBridge.ts`) : `storage.local` en source durable,
 * `storage.session` et IndexedDB en secours (Orion), valeur JSON relue des
 * deux formes possibles. Aucun secret du coffre n’est stocké ici : seulement
 * la clé de session de l’appairage Web, comme pour le pont natif.
 */

import { decodeBase64 } from '../src/lib/bridgeProtocol'

const api = (globalThis as unknown as { browser?: typeof chrome }).browser ?? chrome

export const WEB_BRIDGE_STORAGE_KEY = 'webBridgeSession'

export interface WebBridgeEntry {
  key: string
  appPublicKey: string
}

interface StoredWebEntry {
  version: 1
  origin: string
  key: string
  appPublicKey: string
  pairedAt: string
}

let cached: (WebBridgeEntry & { origin: string }) | null = null

function storageAreas(): chrome.storage.StorageArea[] {
  const storage = api.storage as typeof chrome.storage & {
    session?: chrome.storage.StorageArea
  }
  const areas = [storage.local as chrome.storage.StorageArea]
  if (storage.session) areas.push(storage.session)
  return areas
}

const KEY_DB_STORE = 'keys'
let keyDatabase: Promise<IDBDatabase | null> | null = null

function keyDatabaseName(): string {
  const id = typeof api.runtime?.id === 'string' ? api.runtime.id : 'default'
  return `coffre-web-bridge-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (value: T | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), milliseconds)
    promise.then(
      (value) => finish(value),
      () => finish(null),
    )
  })
}

function openKeyDatabase(): Promise<IDBDatabase | null> {
  if (keyDatabase) return keyDatabase
  keyDatabase = withTimeout(
    new Promise<IDBDatabase | null>((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null)
        return
      }
      try {
        const request = indexedDB.open(keyDatabaseName(), 1)
        request.onupgradeneeded = () => {
          const database = request.result
          if (!database.objectStoreNames.contains(KEY_DB_STORE)) {
            database.createObjectStore(KEY_DB_STORE)
          }
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => resolve(null)
        request.onblocked = () => resolve(null)
      } catch {
        resolve(null)
      }
    }),
    1_500,
  )
  return keyDatabase
}

async function readIndexedEntry(): Promise<unknown> {
  const database = await openKeyDatabase()
  if (!database) return null
  return withTimeout(
    new Promise<unknown>((resolve) => {
      try {
        const transaction = database.transaction(KEY_DB_STORE, 'readonly')
        const request = transaction.objectStore(KEY_DB_STORE).get(WEB_BRIDGE_STORAGE_KEY)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => resolve(null)
        transaction.onerror = () => resolve(null)
        transaction.onabort = () => resolve(null)
      } catch {
        resolve(null)
      }
    }),
    1_500,
  )
}

async function writeIndexedEntry(value: string): Promise<boolean> {
  const database = await openKeyDatabase()
  if (!database) return false
  return (
    (await withTimeout(
      new Promise<boolean>((resolve) => {
        try {
          const transaction = database.transaction(KEY_DB_STORE, 'readwrite')
          transaction.objectStore(KEY_DB_STORE).put(value, WEB_BRIDGE_STORAGE_KEY)
          transaction.oncomplete = () => resolve(true)
          transaction.onerror = () => resolve(false)
          transaction.onabort = () => resolve(false)
        } catch {
          resolve(false)
        }
      }),
      1_500,
    )) === true
  )
}

async function deleteIndexedEntry(): Promise<void> {
  const database = await openKeyDatabase()
  if (!database) return
  await withTimeout(
    new Promise<boolean>((resolve) => {
      try {
        const transaction = database.transaction(KEY_DB_STORE, 'readwrite')
        transaction.objectStore(KEY_DB_STORE).delete(WEB_BRIDGE_STORAGE_KEY)
        transaction.oncomplete = () => resolve(true)
        transaction.onerror = () => resolve(false)
        transaction.onabort = () => resolve(false)
      } catch {
        resolve(false)
      }
    }),
    1_500,
  )
}

function validSessionKey(value: string): string | null {
  try {
    const bytes = decodeBase64(value)
    const valid = bytes.length === 32
    bytes.fill(0)
    return valid ? value : null
  } catch {
    return null
  }
}

function parseStoredEntry(value: unknown): StoredWebEntry | null {
  // Orion peut renvoyer la valeur sous forme de chaîne JSON au lieu de
  // l’objet écrit. Accepter les deux formes évite de croire la clé perdue.
  let record: unknown = value
  for (let depth = 0; depth < 3 && typeof record === 'string'; depth += 1) {
    try {
      record = JSON.parse(record)
    } catch {
      return null
    }
  }
  const object = record as Partial<StoredWebEntry> | undefined
  if (
    !object ||
    object.version !== 1 ||
    typeof object.origin !== 'string' ||
    !object.origin ||
    typeof object.key !== 'string' ||
    !object.key ||
    typeof object.appPublicKey !== 'string' ||
    !object.appPublicKey
  ) {
    return null
  }
  const key = validSessionKey(object.key)
  if (!key) return null
  return {
    version: 1,
    origin: object.origin,
    key,
    appPublicKey: object.appPublicKey,
    pairedAt: typeof object.pairedAt === 'string' ? object.pairedAt : '',
  }
}

/**
 * Entrée d’appairage valide **pour cette origine**. Une entrée liée à une
 * autre adresse configurée est traitée comme absente : changer d’`appUrl`
 * exige un ré-appairage.
 */
export async function loadWebBridgeEntry(origin: string): Promise<WebBridgeEntry | null> {
  const expected = origin.replace(/\/+$/, '')
  if (cached && cached.origin === expected) {
    return { key: cached.key, appPublicKey: cached.appPublicKey }
  }
  let best: StoredWebEntry | null = null
  for (const area of storageAreas()) {
    try {
      const stored = await area.get(WEB_BRIDGE_STORAGE_KEY)
      const entry = parseStoredEntry(stored[WEB_BRIDGE_STORAGE_KEY])
      if (entry && (!best || entry.pairedAt > best.pairedAt)) best = entry
    } catch {
      // Une zone peut être indisponible ; essayer la suivante.
    }
  }
  const indexed = parseStoredEntry(await readIndexedEntry())
  if (indexed && (!best || indexed.pairedAt > best.pairedAt)) best = indexed
  if (!best || best.origin !== expected) return null
  cached = { origin: best.origin, key: best.key, appPublicKey: best.appPublicKey }
  return { key: best.key, appPublicKey: best.appPublicKey }
}

/**
 * Enregistre la clé de session pour une origine. Renvoie `false` si aucune
 * zone n’a pu écrire : la clé reste alors en mémoire pour cette session
 * (volatile), comme pour le pont natif sur Orion.
 */
export async function storeWebBridgeEntry(
  origin: string,
  key: string,
  appPublicKey: string,
): Promise<boolean> {
  const expected = origin.replace(/\/+$/, '')
  const value = JSON.stringify({
    version: 1,
    origin: expected,
    key,
    appPublicKey,
    pairedAt: new Date().toISOString(),
  } satisfies StoredWebEntry)
  cached = { origin: expected, key, appPublicKey }
  const writes: Array<Promise<boolean>> = storageAreas().map(async (area) => {
    await area.set({ [WEB_BRIDGE_STORAGE_KEY]: value })
    return true
  })
  writes.push(writeIndexedEntry(value))
  const results = await Promise.allSettled(writes)
  return results.some(
    (result) => result.status === 'fulfilled' && result.value === true,
  )
}

/** Efface l’appairage Web de toutes les zones (révocation / changement d’adresse). */
export async function forgetWebBridge(): Promise<void> {
  cached = null
  for (const area of storageAreas()) {
    try {
      await area.remove(WEB_BRIDGE_STORAGE_KEY)
    } catch {
      // Le stockage peut être indisponible ; l’appairage sera redemandé.
    }
  }
  await deleteIndexedEntry()
}