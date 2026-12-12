// @vitest-environment node
/**
 * P19 — PREUVE reproductible du manque actuel (phase conception, EXT-02/07/08).
 *
 * Aucun code de production n'est modifié par ce fichier. Les assertions
 * ci-dessous décrivent le comportement ACTUEL et vulnérable : elles passent
 * aujourd'hui et devront être inversées (refus attendu) quand l'implémentation
 * P19 sera autorisée. Aucun secret réel : paires de clés jetables du harnais.
 *
 * Traces du code réel (base 1e137e3) :
 * - EXT-02 : le desktop génère un code aléatoire indépendant des clés
 *   (src/components/NativeBridge.tsx:444, bridgePairingCode() dans
 *   src/lib/bridgeProtocol.ts:136-139) et l'envoie tel quel en
 *   pair-pending (NativeBridge.tsx:456-462) ; l'extension affiche ce code
 *   reçu sans le recalculer (extension/nativeBridge.ts:146-159) et affiche
 *   l'empreinte de SA propre clé publique, pas celle de l'application.
 * - EXT-07 : BRIDGE_PROTOCOL_VERSION = 2 (bridgeProtocol.ts:15) n'est
 *   jamais envoyé ni vérifié : les hello/pair-begin réels n'ont aucun
 *   champ de version (extension nativeBridge.ts:204-205,1126-1130,
 *   desktop NativeBridge.tsx:1227-1248, CLI
 *   src-tauri/crates/coffre-cli/src/bridge.rs:399,433-438).
 * - EXT-08 : aucun compteur/fenêtre de tentatives côté desktop natif
 *   (NativeBridge.tsx:399-472 : seule la demande en attente unique et
 *   l'expiration de 120 s existent), contrairement au mode Web P20
 *   (WEB_PAIRING_MAX_ATTEMPTS dans src/lib/webBridgeProtocol.ts:36-37).
 */
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_SESSION_STORAGE_KEY,
  bridgePairingCode,
  bridgePublicKeyFingerprint,
  createBridgeKeyPair,
  decryptBridgePayload,
  deriveBridgeSessionKey,
  encryptBridgePayload,
} from '../src/lib/bridgeProtocol'
import { computeWebPairingCode } from '../src/lib/webBridgeProtocol'

const RELAYED_CODE = '654321'

async function createMitmHarness() {
  const sent: Array<Record<string, unknown>> = []
  const pairingCodeMessages: Array<Record<string, unknown>> = []
  const state = {
    attackerPublicKey: '',
    attackerKey: '',
    extensionPublicKey: '',
  }
  const session = 'session-mitm'
  let paired = false
  let portListeners: Array<(message: unknown) => void> = []
  const localStore: Record<string, unknown> = {}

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
      sendReply({ id, type: 'hello', session, paired: false, unlocked: true })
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
      state.attackerKey = peerPublicKey
        ? await deriveBridgeSessionKey(
            attacker.privateKey,
            attacker.publicKey,
            peerPublicKey,
          )
        : ''
      setTimeout(() => {
        sendReply({
          id,
          type: 'pair-pending',
          code: RELAYED_CODE,
          publicKey: attacker.publicKey,
        })
        setTimeout(() => {
          paired = true
          sendReply({ id, type: 'pair-accepted', session })
        }, 20)
      }, 0)
      return
    }
    if (message.type === 'enc') {
      sendReply({ id, type: 'protocol-error', error: 'locked' })
    }
  }

  const chrome = {
    runtime: {
      id: 'p19-proof-extension',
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
      getManifest: () => ({ version: '0.0.0' }),
      sendMessage: async (message: Record<string, unknown>) => {
        if (message?.type === 'PAIRING_CODE') pairingCodeMessages.push(message)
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
  return { sent, pairingCodeMessages, state, localStore, nativePair: module.nativePair }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('P19 preuve EXT-02 — le code relayé n authentifie pas les clés (extension réelle)', () => {
  it('un substitut affiche le même code des deux côtés et obtient la clé de session de l extension', async () => {
    const harness = await createMitmHarness()
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })
    expect(harness.pairingCodeMessages).toHaveLength(1)
    expect(harness.pairingCodeMessages[0].code).toBe(RELAYED_CODE)
    expect(harness.pairingCodeMessages[0].fingerprint).toBe(
      await bridgePublicKeyFingerprint(harness.state.extensionPublicKey),
    )
    expect(harness.pairingCodeMessages[0].fingerprint).not.toBe(
      await bridgePublicKeyFingerprint(harness.state.attackerPublicKey),
    )
    const stored = JSON.parse(
      String(harness.localStore[BRIDGE_SESSION_STORAGE_KEY]),
    ) as { key: string }
    expect(stored.key).toBe(harness.state.attackerKey)
  })

  it('avec les primitives réelles, le relais du code crée deux sessions distinctes connues de l attaquant', async () => {
    const ext = await createBridgeKeyPair()
    const app = await createBridgeKeyPair()
    const mitmVersExt = await createBridgeKeyPair()
    const mitmVersApp = await createBridgeKeyPair()
    const code = bridgePairingCode()
    expect(code).toMatch(/^\d{6}$/)
    const keyExt = await deriveBridgeSessionKey(ext.privateKey, ext.publicKey, mitmVersExt.publicKey)
    const keyMitmExt = await deriveBridgeSessionKey(mitmVersExt.privateKey, mitmVersExt.publicKey, ext.publicKey)
    const keyApp = await deriveBridgeSessionKey(app.privateKey, app.publicKey, mitmVersApp.publicKey)
    const keyMitmApp = await deriveBridgeSessionKey(mitmVersApp.privateKey, mitmVersApp.publicKey, app.publicKey)
    expect(keyExt).toBe(keyMitmExt)
    expect(keyApp).toBe(keyMitmApp)
    expect(keyExt).not.toBe(keyApp)
    const envelope = await encryptBridgePayload(keyExt, 's', 1, 'extension-to-app', { type: 'status' })
    await expect(
      decryptBridgePayload(keyMitmExt, 's', 1, 'extension-to-app', envelope),
    ).resolves.toEqual({ type: 'status' })
    const nominal = await computeWebPairingCode(app.publicKey, ext.publicKey)
    const substituted = await computeWebPairingCode(app.publicKey, mitmVersApp.publicKey)
    expect(substituted).not.toBe(nominal)
  })
})

describe('P19 preuve EXT-07 — aucune version de protocole négociée', () => {
  it('hello et pair-begin réels de l extension ne portent pas BRIDGE_PROTOCOL_VERSION, et un hello sans version est accepté', async () => {
    expect(BRIDGE_PROTOCOL_VERSION).toBe(2)
    const harness = await createMitmHarness()
    await expect(harness.nativePair()).resolves.toEqual({ ok: true })
    const hello = harness.sent.find((message) => message.type === 'hello')
    const pairBegin = harness.sent.find((message) => message.type === 'pair-begin')
    expect(hello).toBeTruthy()
    expect(pairBegin).toBeTruthy()
    expect(hello).not.toHaveProperty('protocolVersion')
    expect(pairBegin).not.toHaveProperty('protocolVersion')
  })
})