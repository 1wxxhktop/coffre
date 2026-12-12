// @vitest-environment node
/**
 * P19 — harnais MITM INVERSÉ (implémentation, remplace la preuve de conception).
 *
 * Le faux pair ci-dessous rejoue les attaques de la phase conception contre
 * le vrai extension/nativeBridge.ts (chrome stub + port natif factice, comme
 * extension/nativeBridge.test.ts) : substitution avec code relayé, version
 * injectée/rétrogradée, flag recover modifié. Assertions attendues : refus
 * avant tout stockage de clé. Le cas « SAS de jambe correct » documente la
 * limite exacte (D1) : le recalcul automatique accepte la cohérence de la
 * jambe, seule la comparaison visuelle des empreintes croisées détecte le
 * substitut — l’extension affiche désormais l’empreinte du PAIR (application
 * reçue), pas la sienne. Aucun secret réel : clés jetables du harnais.
 */
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_SESSION_STORAGE_KEY,
  bridgePublicKeyFingerprint,
  computeNativeBridgePairingCode,
  createBridgeKeyPair,
  decryptBridgePayload,
  deriveBridgeSessionKeyV3,
  encryptBridgePayload,
} from '../src/lib/bridgeProtocol'

let harnessCounter = 0

function randomKeyBase64(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

type PendingMode = 'relay' | 'leg-sas' | 'downgrade' | 'tamper-recover-sas'

async function createHarness(
  options: {
    helloProtocolVersion?: number | null
    paired?: boolean
    seedKey?: string
    pendingMode?: PendingMode
    existingKey?: string
    tamperRecoverWrap?: boolean
    encEcho?: boolean
  } = {},
) {
  const sent: Array<Record<string, unknown>> = []
  const pairingCodeMessages: Array<Record<string, unknown>> = []
  const state = {
    attackerPublicKey: '',
    extensionPublicKey: '',
    derivedKey: '',
  }
  const session = 'session-p19'
  let paired = options.paired ?? false
  let portListeners: Array<(message: unknown) => void> = []
  const localStore: Record<string, unknown> = {}
  if (options.seedKey) {
    localStore[BRIDGE_SESSION_STORAGE_KEY] = JSON.stringify({
      version: 1,
      key: options.seedKey,
      pairedAt: new Date().toISOString(),
    })
  }
  const existingKey = options.existingKey ?? randomKeyBase64()

  const reply = (message: Record<string, unknown>) => {
    for (const listener of portListeners) listener(message)
  }

  const handle = async (
    message: Record<string, unknown>,
    sendReply: (response: Record<string, unknown>) => void,
  ) => {
    sent.push(message)
    const id = String(message.id ?? '')
    if (message.type === 'hello') {
      const helloProtocolVersion =
        options.helloProtocolVersion === null
          ? undefined
          : (options.helloProtocolVersion ?? BRIDGE_PROTOCOL_VERSION)
      sendReply({
        id,
        type: 'hello',
        ...(helloProtocolVersion !== undefined
          ? { protocolVersion: helloProtocolVersion }
          : {}),
        session,
        paired,
        unlocked: true,
      })
      return
    }
    if (message.type === 'status') {
      sendReply({ id, type: 'status', unlocked: true, paired })
      return
    }
    if (message.type === 'pair-begin') {
      const attacker = await createBridgeKeyPair()
      state.attackerPublicKey = attacker.publicKey
      const peerPublicKey =
        typeof message.publicKey === 'string' ? message.publicKey : ''
      state.extensionPublicKey = peerPublicKey
      const recoverRequested = message.recover === true
      const sasRecover =
        options.pendingMode === 'tamper-recover-sas'
          ? false
          : recoverRequested
      const mode = options.pendingMode ?? 'leg-sas'
      setTimeout(() => {
        void (async () => {
          const sas = peerPublicKey
            ? await computeNativeBridgePairingCode(
                attacker.publicKey,
                peerPublicKey,
                'extension',
                sasRecover,
              )
            : '000000'
          if (mode === 'relay') {
            sendReply({
              id,
              type: 'pair-pending',
              code: '654321',
              publicKey: attacker.publicKey,
            })
          } else if (mode === 'downgrade') {
            sendReply({
              id,
              type: 'pair-pending',
              protocolVersion: 2,
              code: sas,
              publicKey: attacker.publicKey,
            })
          } else {
            sendReply({
              id,
              type: 'pair-pending',
              protocolVersion: BRIDGE_PROTOCOL_VERSION,
              code: sas,
              publicKey: attacker.publicKey,
            })
          }
          setTimeout(async () => {
            paired = true
            if (recoverRequested && peerPublicKey) {
              const wrapKey = await deriveBridgeSessionKeyV3(
                attacker.privateKey,
                peerPublicKey,
                attacker.publicKey,
                peerPublicKey,
                'extension',
                options.tamperRecoverWrap ? false : true,
              )
              const recovered = await encryptBridgePayload(
                wrapKey,
                session,
                1,
                'app-to-extension',
                { type: 'bridge-key', key: existingKey },
              )
              state.derivedKey = existingKey
              sendReply({ id, type: 'pair-accepted', session, recovered })
              return
            }
            const derived = peerPublicKey
              ? await deriveBridgeSessionKeyV3(
                  attacker.privateKey,
                  peerPublicKey,
                  attacker.publicKey,
                  peerPublicKey,
                  'extension',
                  false,
                )
              : ''
            state.derivedKey = derived
            sendReply({ id, type: 'pair-accepted', session })
          }, 20)
        })()
      }, 0)
      return
    }
    if (message.type === 'enc' && !options.encEcho) {
      // Vérification post-appairage transitoire : ne doit pas invalider une
      // clé déjà enregistrée des deux côtés (comportement existant).
      sendReply({ id, type: 'protocol-error', error: 'locked' })
      return
    }
    if (message.type === 'enc' && options.encEcho && options.seedKey) {
      const envelope = message as {
        counter: number
        iv: string
        data: string
      }
      await decryptBridgePayload(
        options.seedKey,
        session,
        envelope.counter,
        'extension-to-app',
        envelope,
      )
      const encrypted = await encryptBridgePayload(
        options.seedKey,
        session,
        envelope.counter,
        'app-to-extension',
        { items: [] },
      )
      sendReply({
        id,
        type: 'enc',
        session,
        counter: envelope.counter,
        ...encrypted,
      })
    }
  }

  const chrome = {
    runtime: {
      id: `p19-proof-${++harnessCounter}-${Date.now()}`,
      connectNative: () => {
        portListeners = []
        return {
          onMessage: {
            addListener: (listener: (message: unknown) => void) =>
              portListeners.push(listener),
          },
          onDisconnect: { addListener: () => undefined },
          postMessage: (message: Record<string, unknown>) => {
            void handle(message, reply)
          },
          disconnect: () => undefined,
        }
      },
      getPlatformInfo: async () => ({}),
      getManifest: () => ({ version: '0.0.0', name: 'Coffre (test)' }),
      sendMessage: async (message: Record<string, unknown>) => {
        if (message?.type === 'PAIRING_CODE')
          pairingCodeMessages.push(message)
      },
    },
    storage: {
      local: {
        get: async (key: string) =>
          key in localStore ? { [key]: localStore[key] } : {},
        set: async (values: Record<string, unknown>) => {
          Object.assign(localStore, values)
        },
        remove: async (key: string) => {
          delete localStore[key]
        },
      },
      session: {
        get: async () => ({}),
        set: async () => undefined,
        remove: async () => undefined,
      },
    },
  }

  vi.stubGlobal('chrome', chrome)
  vi.resetModules()
  const module = await import('./nativeBridge')
  return {
    sent,
    pairingCodeMessages,
    state,
    localStore,
    existingKey,
    nativePair: module.nativePair,
    nativeStatus: module.nativeStatus,
    nativeSearch: module.nativeSearch,
  }
}

function storedKey(localStore: Record<string, unknown>): string | null {
  const raw = localStore[BRIDGE_SESSION_STORAGE_KEY]
  if (typeof raw !== 'string') return null
  return (JSON.parse(raw) as { key: string }).key
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('P19 — substitution MITM rejetée avant stockage (extension réelle)', () => {
  it('code relayé sans SAS ni version : abandon pair-protocol, rien affiché ni stocké ; hello/pair-begin portent v3', async () => {
    const harness = await createHarness({ pendingMode: 'relay' })
    await expect(harness.nativePair()).resolves.toEqual({
      error: 'pair-protocol',
    })
    expect(harness.pairingCodeMessages).toHaveLength(0)
    expect(storedKey(harness.localStore)).toBeNull()
    const hello = harness.sent.find((m) => m.type === 'hello')
    const pairBegin = harness.sent.find((m) => m.type === 'pair-begin')
    expect(hello?.protocolVersion).toBe(BRIDGE_PROTOCOL_VERSION)
    expect(pairBegin?.protocolVersion).toBe(BRIDGE_PROTOCOL_VERSION)
    expect(String(pairBegin?.extensionId)).toMatch(/^p19-proof-/)
  })

  it('version rétrogradée injectée sur pair-pending (SAS pourtant correct) : refus, rien stocké', async () => {
    const harness = await createHarness({ pendingMode: 'downgrade' })
    await expect(harness.nativePair()).resolves.toEqual({
      error: 'pair-protocol',
    })
    expect(harness.pairingCodeMessages).toHaveLength(0)
    expect(storedKey(harness.localStore)).toBeNull()
  })

  it('SAS de jambe correct : cohérence acceptée, mais l’empreinte affichée est celle du PAIR (barrière visuelle D1)', async () => {
    const harness = await createHarness({ pendingMode: 'leg-sas' })
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })
    expect(harness.pairingCodeMessages).toHaveLength(1)
    const shown = harness.pairingCodeMessages[0]
    expect(shown.fingerprint).toBe(
      await bridgePublicKeyFingerprint(harness.state.attackerPublicKey),
    )
    expect(shown.appFingerprint).toBe(shown.fingerprint)
    expect(shown.clientFingerprint).toBe(
      await bridgePublicKeyFingerprint(harness.state.extensionPublicKey),
    )
    expect(shown.recover).toBe(false)
    expect(storedKey(harness.localStore)).toBe(harness.state.derivedKey)
  })
})

describe('P19 — version et tolérance hello bornée', () => {
  it('nouvel appairage face à un hello sans version : refus pairing-version explicite, aucun pair-begin', async () => {
    const harness = await createHarness({ helloProtocolVersion: null })
    await expect(harness.nativePair()).resolves.toEqual({
      error: 'pairing-version',
    })
    expect(harness.sent.some((m) => m.type === 'pair-begin')).toBe(false)
    expect(storedKey(harness.localStore)).toBeNull()
  })

  it('session déjà appairée : hello en version 2.5 refusé (tolérance entière < 3 seulement)', async () => {
    const harness = await createHarness({
      paired: true,
      seedKey: randomKeyBase64(),
      helloProtocolVersion: 2.5,
      encEcho: true,
    })
    await expect(harness.nativePair()).resolves.toEqual({
      error: 'pairing-version',
    })
    expect(harness.sent.some((m) => m.type === 'pair-begin')).toBe(false)
    expect(await harness.nativeStatus()).toBeNull()
  })

  it('session déjà appairée (clé v1 stockée) : hello sans version toléré et canal chiffré toujours fonctionnel', async () => {
    const seedKey = randomKeyBase64()
    const harness = await createHarness({
      paired: true,
      seedKey,
      helloProtocolVersion: null,
      encEcho: true,
    })
    const status = await harness.nativeStatus()
    expect(status?.paired).toBe(true)
    await expect(harness.nativeSearch('exemple')).resolves.toEqual({
      items: [],
    })
  })
})

describe('P19 — recover lié et visible, jamais silencieux', () => {
  it('flag recover modifié sur le fil : SAS incohérent, abandon sans stockage', async () => {
    const harness = await createHarness({
      paired: true,
      pendingMode: 'tamper-recover-sas',
    })
    await expect(harness.nativePair()).resolves.toEqual({
      error: 'pair-protocol',
    })
    expect(harness.pairingCodeMessages).toHaveLength(0)
    expect(storedKey(harness.localStore)).toBeNull()
  })

  it('restauration nominale : enveloppe v3 recover=1, clé existante seule stockée, recover affiché', async () => {
    const harness = await createHarness({ paired: true })
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })
    expect(storedKey(harness.localStore)).toBe(harness.existingKey)
    expect(harness.pairingCodeMessages).toHaveLength(1)
    expect(harness.pairingCodeMessages[0].recover).toBe(true)
  })

  it('enveloppe de restauration dérivée recover=0 (altérée) : déchiffrement refusé, aucun repli sur nouvelle clé', async () => {
    const harness = await createHarness({
      paired: true,
      tamperRecoverWrap: true,
    })
    await expect(harness.nativePair()).resolves.toEqual({
      error: 'pair-protocol',
    })
    expect(storedKey(harness.localStore)).toBeNull()
  })
})
