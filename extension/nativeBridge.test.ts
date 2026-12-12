// @vitest-environment node
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_SESSION_STORAGE_KEY,
  computeNativeBridgePairingCode,
  createBridgeKeyPair,
  deriveBridgeSessionKeyV3,
  encryptBridgePayload,
} from '../src/lib/bridgeProtocol'

interface FakePort {
  onMessage: { addListener: (listener: (message: unknown) => void) => void }
  onDisconnect: { addListener: (listener: () => void) => void }
  postMessage: (message: Record<string, unknown>) => void
  disconnect: () => void
}

interface Harness {
  chrome: Record<string, unknown>
  nativePair: () => Promise<{ ok?: true; error?: string }>
  nativeStatus: () => Promise<{ paired: boolean; extensionKey: boolean }>
  reload: () => Promise<{
    nativePair: () => Promise<{ ok?: true; error?: string; volatile?: boolean }>
    nativeStatus: () => Promise<{ paired: boolean; extensionKey: boolean }>
  }>
  clearExtensionKey: () => void
  state: {
    pairBegins: number
    unlockRequests: number
    helloLaunches: boolean[]
    paired: boolean
    sessionKey: string | null
  }
}

let harnessCounter = 0

async function createHarness(
  options: {
    failLocal?: boolean
    failSession?: boolean
    failIndexedDb?: boolean
  } = {},
): Promise<Harness> {
  const state = {
    pairBegins: 0,
    unlockRequests: 0,
    helloLaunches: [] as boolean[],
    paired: false,
    sessionKey: null as string | null,
  }
  let unlocked = false
  let session = 'session-test'
  let portListeners: Array<(message: unknown) => void> = []
  const localStore: Record<string, unknown> = {}
  const sessionStore: Record<string, unknown> = {}

  const reply = (message: Record<string, unknown>) => {
    for (const listener of portListeners) listener(message)
  }

  const handle = async (
    message: Record<string, unknown>,
    send: (response: Record<string, unknown>) => void,
  ) => {
    const id = String(message.id ?? '')
    if (message.type === 'hello') {
      state.helloLaunches.push(message.launch === true)
      send({
        id,
        type: 'hello',
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        session,
        paired: state.paired,
        unlocked,
      })
      return
    }
    if (message.type === 'status') {
      send({
        id,
        type: 'status',
        unlocked,
        paired: state.paired,
        extensionVersion: '0.16.0',
      })
      return
    }
    if (message.type === 'unlock-request') {
      state.unlockRequests += 1
      unlocked = true
      send({ id, type: 'focused' })
      return
    }
    if (message.type === 'pair-begin') {
      state.pairBegins += 1
      const app = await createBridgeKeyPair()
      const peerPublicKey =
        typeof message.publicKey === 'string' ? message.publicKey : ''
      const recover = message.recover === true && Boolean(state.sessionKey)
      const derived = peerPublicKey
        ? await deriveBridgeSessionKeyV3(
            app.privateKey,
            peerPublicKey,
            app.publicKey,
            peerPublicKey,
            'extension',
            recover,
          )
        : null
      setTimeout(() => {
        void (async () => {
          const code = peerPublicKey
            ? await computeNativeBridgePairingCode(
                app.publicKey,
                peerPublicKey,
                'extension',
                recover,
              )
            : '000000'
          send({
            id,
            type: 'pair-pending',
            protocolVersion: BRIDGE_PROTOCOL_VERSION,
            code,
            publicKey: app.publicKey,
          })
        // Laisser le temps à l’extension de traiter la clé publique avant
        // l’acceptation.
        setTimeout(async () => {
          state.paired = true
          if (recover && state.sessionKey && derived) {
            const recovered = await encryptBridgePayload(
              derived,
              session,
              1,
              'app-to-extension',
              { type: 'bridge-key', key: state.sessionKey },
            )
            send({ id, type: 'pair-accepted', session, recovered })
            return
          }
          if (derived) state.sessionKey = derived
            send({ id, type: 'pair-accepted', session })
          }, 20)
        })()
      }, 0)
      return
    }
    if (message.type === 'enc') {
      // La vérification post-appairage peut échouer transitoirement : elle ne
      // doit pas invalider une clé déjà enregistrée des deux côtés.
      send({ id, type: 'protocol-error', error: 'locked' })
    }
  }

  const chrome = {
    runtime: {
      id: `test-${++harnessCounter}-${Date.now()}`,
      connectNative: () => {
        portListeners = []
        const port: FakePort = {
          onMessage: {
            addListener: (listener) => portListeners.push(listener),
          },
          onDisconnect: { addListener: () => undefined },
          postMessage: (message) => {
            void handle(message, reply)
          },
          disconnect: () => undefined,
        }
        return port
      },
      getPlatformInfo: async () => ({}),
      getManifest: () => ({ version: '0.16.0' }),
      sendMessage: async () => undefined,
    },
    storage: {
      local: {
        get: async (key: string) =>
          key in localStore ? { [key]: localStore[key] } : {},
        set: async (values: Record<string, unknown>) => {
          if (options.failLocal) throw new Error('quota')
          Object.assign(localStore, values)
        },
        remove: async (key: string) => {
          delete localStore[key]
        },
      },
      session: {
        get: async (key: string) =>
          key in sessionStore ? { [key]: sessionStore[key] } : {},
        set: async (values: Record<string, unknown>) => {
          if (options.failSession) throw new Error('quota')
          Object.assign(sessionStore, values)
        },
        remove: async (key: string) => {
          delete sessionStore[key]
        },
      },
    },
  }

  vi.stubGlobal('chrome', chrome)
  if (options.failIndexedDb) vi.stubGlobal('indexedDB', undefined)
  vi.resetModules()
  const module = await import('./nativeBridge')
  const statusOf = (loaded: typeof module) => async () => {
    const current = await loaded.nativeStatus()
    return {
      paired: Boolean(current?.paired),
      extensionKey: Boolean(current?.extensionKey),
    }
  }
  return {
    chrome,
    nativePair: module.nativePair,
    nativeStatus: statusOf(module),
    reload: async () => {
      vi.resetModules()
      const loaded = await import('./nativeBridge')
      return {
        nativePair: loaded.nativePair,
        nativeStatus: statusOf(loaded),
      }
    },
    clearExtensionKey: () => {
      delete localStore[BRIDGE_SESSION_STORAGE_KEY]
      delete sessionStore[BRIDGE_SESSION_STORAGE_KEY]
    },
    state,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('appairage du pont natif', () => {
  it('lance Coffre, attend le déverrouillage et ne crée qu’une tentative', async () => {
    const harness = await createHarness()
    const first = harness.nativePair()
    const second = harness.nativePair()
    expect(second).toBe(first)

    await expect(first).resolves.toEqual({ ok: true })
    await expect(second).resolves.toEqual({ ok: true })

    expect(harness.state.helloLaunches).toEqual([true])
    expect(harness.state.unlockRequests).toBe(1)
    expect(harness.state.pairBegins).toBe(1)
    expect(harness.state.paired).toBe(true)
  })

  it('ne remplace pas une association existante', async () => {
    const harness = await createHarness()
    await harness.nativePair()
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })
    // Un nouveau clic sur « Associer » ne doit pas générer une nouvelle clé.
    expect(harness.state.pairBegins).toBe(1)
  })

  it('conserve la clé via storage.session si storage.local échoue', async () => {
    const harness = await createHarness({ failLocal: true })
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })
    await expect(harness.nativeStatus()).resolves.toEqual({
      paired: true,
      extensionKey: true,
    })
  })

  it('retrouve la clé depuis IndexedDB après redémarrage du worker', async () => {
    const harness = await createHarness({ failLocal: true, failSession: true })
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })

    // Un nouveau contexte/service worker ne partage pas la mémoire du premier.
    const reloaded = await harness.reload()
    await expect(reloaded.nativeStatus()).resolves.toEqual({
      paired: true,
      extensionKey: true,
    })
  })

  it('bascule en session volatile si aucun stockage ne fonctionne', async () => {
    const harness = await createHarness({
      failLocal: true,
      failSession: true,
      failIndexedDb: true,
    })
    await expect(harness.nativePair()).resolves.toEqual({
      ok: true,
      volatile: true,
    })
    await expect(harness.nativeStatus()).resolves.toEqual({
      paired: true,
      extensionKey: true,
    })
  })

  it('récupère la clé existante après effacement du stockage de l’extension', async () => {
    const harness = await createHarness({ failIndexedDb: true })
    await harness.nativePair()
    const existing = harness.state.sessionKey
    expect(existing).toBeTruthy()

    harness.clearExtensionKey()
    const reloaded = await harness.reload()
    await expect(reloaded.nativePair()).resolves.toEqual({ ok: true })
    await expect(reloaded.nativeStatus()).resolves.toEqual({
      paired: true,
      extensionKey: true,
    })
    // La récupération ne doit pas créer une nouvelle clé.
    expect(harness.state.sessionKey).toBe(existing)
    expect(harness.state.pairBegins).toBe(2)
  })
})
