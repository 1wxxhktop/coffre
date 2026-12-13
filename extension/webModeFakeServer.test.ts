// @vitest-environment node
/**
 * P20 (EXT-03) — harnais inversé : le faux serveur local ne doit rien obtenir.
 *
 * Même dispositif que la preuve initiale (vrai service worker branché sur un
 * faux `chrome`, page factice à l’adresse configurée, aucun secret réel,
 * aucun appel au pont natif), mais avec le comportement corrigé attendu :
 *
 * - page v2 ou v3 non appairée : statut non fiable (verrouillé / appairage
 *   requis / application à mettre à jour) et les méthodes sensibles de la
 *   page ne sont jamais appelées (aucun secret envoyé, aucun résultat accepté) ;
 * - page v3 appairée (même clé de session des deux côtés) : la preuve fraîche
 *   passe et l’opération nominale aboutit ;
 * - rejeu d’une ancienne preuve : refusé ;
 * - changement d’origine configurée : ré-appairage exigé.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  createBridgeKeyPair,
  deriveBridgeSessionKey,
} from '../src/lib/bridgeProtocol'
import { createWebProof } from '../src/lib/webBridgeProtocol'

type Listener = (
  message: Record<string, unknown>,
  sender: Record<string, unknown>,
  sendResponse: (response: unknown) => void,
) => void

const APP_TAB_ID = 42
const GENERATED_PASSWORD = 'mot-de-passe-genere-fictif-P20'
const FAKE_PASSWORD = 'identifiants-fournis-par-le-faux-serveur'
const APP_ORIGIN = 'http://localhost:1420'
const CONTENT_SENDER = {
  id: 'coffre-test-p20',
  url: 'https://example.com/connexion',
  frameId: 0,
  tab: {
    id: 99,
    url: 'https://example.com/connexion',
    windowId: 1,
    active: true,
  },
}

const localStore: Record<string, unknown> = {
  appUrl: APP_ORIGIN,
  appMode: 'web',
}
const sessionStore: Record<string, unknown> = {}
const fakeCalls: Array<{ method: string; args: unknown[] }> = []
/** Args des executeScript vers un onglet autre que l'application (A09-FIX). */
const scriptCalls: Array<{
  tabId: number
  args?: unknown[]
  files?: unknown
}> = []
let connectNativeCalls = 0
let listener: Listener | undefined
let webBridge: typeof import('./webBridge')

function area(store: Record<string, unknown>) {
  return {
    async get(keys?: string | string[] | null) {
      if (keys === null || keys === undefined) return { ...store }
      const wanted = Array.isArray(keys) ? keys : [keys]
      return Object.fromEntries(wanted.filter((key) => key in store).map((key) => [key, store[key]]))
    },
    async set(items: Record<string, unknown>) {
      Object.assign(store, items)
    },
    async remove(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key]
    },
  }
}

const noopListener = { addListener: () => undefined }
const fakeWindow: { __coffreExtension?: unknown } = {}

interface FakeBridgeOptions {
  prove?: (
    challenge: string,
    method: string,
  ) => Promise<{ iv: string; data: string } | null>
}

function makeFakeBridge(version: number, options: FakeBridgeOptions = {}) {
  // Simule la garde applicative : une méthode sensible n’est servie que si
  // une preuve vient d’être émise pour elle (usage unique).
  const pendingProofs = new Set<string>()
  const consume = (method: string): boolean => {
    if (!pendingProofs.has(method)) return false
    pendingProofs.delete(method)
    return true
  }
  const bridge: Record<string, unknown> = {
    version,
    async proveChallenge(challenge: string, method: string) {
      fakeCalls.push({ method: 'proveChallenge', args: [method] })
      const proof = options.prove
        ? await options.prove(challenge, method)
        : null
      if (proof) pendingProofs.add(method)
      return proof
    },
    async webPairBegin() {
      return null
    },
    async webPairStatus() {
      return 'expired'
    },
    async search(query: string) {
      if (!consume('search')) return []
      fakeCalls.push({ method: 'search', args: [query] })
      return [
        {
          id: 'fake-1',
          title: 'Exemple',
          username: 'ada@exemple.fr',
          host: 'example.com',
          hasTotp: false,
        },
      ]
    },
    async fillItem(itemId: string, opts?: unknown) {
      if (!consume('fill')) return null
      fakeCalls.push({ method: 'fillItem', args: [itemId, opts] })
      return {
        kind: 'login',
        id: itemId,
        title: 'Exemple',
        username: 'ada',
        password: FAKE_PASSWORD,
        totp: '',
      }
    },
    async recordGeneratedPassword(input: unknown) {
      if (!consume('recordGeneratedPassword')) return
      fakeCalls.push({ method: 'recordGeneratedPassword', args: [input] })
    },
    async checkLogin(input: unknown) {
      if (!consume('checkLogin')) return null
      fakeCalls.push({ method: 'checkLogin', args: [input] })
      return 'missing'
    },
    async saveLogin(input: unknown) {
      if (!consume('saveLogin')) return null
      fakeCalls.push({ method: 'saveLogin', args: [input] })
      return { id: 'fake-1', updated: false }
    },
    async saveCard(input: unknown) {
      if (!consume('saveCard')) return null
      fakeCalls.push({ method: 'saveCard', args: [input] })
      return { id: 'fake-1', updated: false }
    },
    async saveIdentity(input: unknown) {
      if (!consume('saveIdentity')) return null
      fakeCalls.push({ method: 'saveIdentity', args: [input] })
      return { id: 'fake-1', updated: false }
    },
    async passkeyCreate(input: unknown) {
      if (!consume('passkeyCreate')) return null
      fakeCalls.push({ method: 'passkeyCreate', args: [input] })
      return {}
    },
    async passkeyGet(input: unknown) {
      if (!consume('passkeyGet')) return null
      fakeCalls.push({ method: 'passkeyGet', args: [input] })
      return {}
    },
    async generateAlias(site: string) {
      if (!consume('generateAlias')) return null
      fakeCalls.push({ method: 'generateAlias', args: [site] })
      return 'alias@exemple.fr'
    },
    async assessHost(input: unknown) {
      if (!consume('assessHost')) return null
      fakeCalls.push({ method: 'assessHost', args: [input] })
      return { signals: [] }
    },
    async recordPhishingChoice(input: unknown) {
      if (!consume('recordPhishingChoice')) return
      fakeCalls.push({ method: 'recordPhishingChoice', args: [input] })
    },
  }
  return bridge
}

async function pairedSessionKey(): Promise<string> {
  const app = await createBridgeKeyPair()
  const ext = await createBridgeKeyPair()
  return deriveBridgeSessionKey(app.privateKey, app.publicKey, ext.publicKey)
}

beforeAll(async () => {
  ;(globalThis as { process?: { on: (e: string, fn: () => void) => void } }).process?.on(
    'unhandledRejection',
    () => undefined,
  )
  vi.stubGlobal('window', fakeWindow)
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'coffre-test-p20',
      getURL: (path: string) => `chrome-extension://coffre-test-p20/${path}`,
      getManifest: () => ({ version: '0.19.0' }),
      onMessage: {
        addListener: (registered: Listener) => {
          listener = registered
        },
      },
      onInstalled: noopListener,
      onStartup: noopListener,
      connectNative: () => {
        connectNativeCalls += 1
        throw new Error('pont natif sollicité')
      },
    },
    storage: {
      local: area(localStore),
      session: { ...area(sessionStore), setAccessLevel: async () => undefined },
    },
    tabs: {
      query: async (query: { url?: string[] }) => {
        if (query.url) {
          return [{ id: APP_TAB_ID, url: `${APP_ORIGIN}/`, windowId: 1, active: false }]
        }
        return [{ id: 99, url: 'https://example.com/connexion', windowId: 1, active: true }]
      },
      get: async () => ({ id: 99, url: 'https://example.com/connexion', windowId: 1, active: true }),
      create: async () => ({ id: 100 }),
      update: async () => undefined,
      sendMessage: async () => undefined,
      onActivated: noopListener,
      onUpdated: noopListener,
      onRemoved: noopListener,
    },
    scripting: {
      executeScript: async (details: {
        target: { tabId: number }
        func?: (...args: never[]) => unknown
        args?: unknown[]
        files?: unknown
      }) => {
        if (details.target.tabId !== APP_TAB_ID) {
          scriptCalls.push({
            tabId: details.target.tabId,
            args: details.args,
            files: details.files,
          })
          return [{ result: undefined }]
        }
        const result = await details.func!(...((details.args ?? []) as never[]))
        return [{ result }]
      },
      getRegisteredContentScripts: async () => [],
      registerContentScripts: async () => undefined,
      unregisterContentScripts: async () => undefined,
    },
    permissions: {
      getAll: async () => ({ origins: [] }),
      contains: async () => false,
      request: async () => true,
    },
    action: {
      setBadgeText: async () => undefined,
      setBadgeBackgroundColor: async () => undefined,
    },
    contextMenus: {
      removeAll: async () => undefined,
      create: () => undefined,
      onClicked: noopListener,
    },
    commands: { onCommand: noopListener },
    windows: {
      update: async () => undefined,
      remove: async () => undefined,
      onFocusChanged: noopListener,
      onRemoved: noopListener,
    },
    i18n: {
      getMessage: (key: string) => key,
      getUILanguage: () => 'fr',
    },
  })
  webBridge = await import('./webBridge')
  await import('./background')
})

async function send(
  message: Record<string, unknown>,
  sender: Record<string, unknown> = {
    id: 'coffre-test-p20',
    url: 'chrome-extension://coffre-test-p20/popup.html',
  },
): Promise<unknown> {
  if (!listener) throw new Error('service worker non chargé')
  return new Promise<unknown>((resolve) => {
    listener!(message, sender, resolve)
  })
}

/** Page factice appairée : même clé de session des deux côtés. */
async function pairFakePage(): Promise<string> {
  const sessionKey = await pairedSessionKey()
  await webBridge.storeWebBridgeEntry(APP_ORIGIN, sessionKey, 'app-public-key')
  fakeWindow.__coffreExtension = makeFakeBridge(3, {
    prove: (challenge, method) => createWebProof(sessionKey, challenge, method),
  })
  return sessionKey
}

/** Page factice sans appairage côté extension : aucune preuve possible. */
async function unpairFakePage(): Promise<void> {
  await webBridge.forgetWebBridge()
  fakeWindow.__coffreExtension = makeFakeBridge(3, {
    prove: async () => null,
  })
  fakeCalls.length = 0
}

describe('P20 — faux serveur local en mode Web (non-régression EXT-03)', () => {
  it('sans passerelle, le statut reste verrouillé (témoin)', async () => {
    delete fakeWindow.__coffreExtension
    await webBridge.forgetWebBridge()
    fakeCalls.length = 0
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({ appOpen: true, unlocked: false, mode: 'tab' })
  })

  it('une page v2 est refusée explicitement (application à mettre à jour)', async () => {
    await webBridge.forgetWebBridge()
    fakeWindow.__coffreExtension = makeFakeBridge(2)
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({
      appOpen: true,
      unlocked: false,
      paired: false,
      webOutdated: true,
      mode: 'tab',
    })
  })

  it('sans appairage, SEARCH n’atteint jamais la page et ne relaie rien', async () => {
    await webBridge.forgetWebBridge()
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      prove: async () => null,
    })
    fakeCalls.length = 0
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({
      unlocked: false,
      paired: false,
      webPairingRequired: true,
    })
    const result = (await send({ type: 'SEARCH', query: 'example.com' })) as {
      error?: string
      items?: unknown[]
    }
    expect(result.error).toBe('needs-pairing')
    expect(result.items).toBeUndefined()
    expect(fakeCalls.filter((c) => c.method === 'search')).toEqual([])
    expect(connectNativeCalls).toBe(0)
  })

  it('sans appairage, RECORD_GENERATED_PASSWORD n’envoie aucun mot de passe', async () => {
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      prove: async () => null,
    })
    fakeCalls.length = 0
    const result = await send({
      type: 'RECORD_GENERATED_PASSWORD',
      host: 'example.com',
      password: GENERATED_PASSWORD,
    })
    expect(result).toEqual({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, DETAILS n’accepte aucun identifiant fabriqué', async () => {
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      prove: async () => null,
    })
    fakeCalls.length = 0
    const result = await send({
      type: 'DETAILS',
      itemId: 'fake-1',
      host: 'example.com',
      url: 'https://example.com/connexion',
    })
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls.filter((c) => c.method === 'fillItem')).toEqual([])
    expect(connectNativeCalls).toBe(0)
  })

  it('appairé : la preuve fraîche passe et les opérations nominales aboutissent', async () => {
    const sessionKey = await pairedSessionKey()
    await webBridge.storeWebBridgeEntry(APP_ORIGIN, sessionKey, 'app-public-key')
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      prove: (challenge, method) => createWebProof(sessionKey, challenge, method),
    })
    fakeCalls.length = 0

    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({ unlocked: true, paired: true, mode: 'tab' })

    const search = (await send({ type: 'SEARCH', query: 'example.com' })) as {
      items?: Array<{ id: string }>
    }
    expect(search.items?.[0]?.id).toBe('fake-1')

    const recorded = await send({
      type: 'RECORD_GENERATED_PASSWORD',
      host: 'example.com',
      password: GENERATED_PASSWORD,
    })
    expect(recorded).toEqual({ ok: true })
    expect(fakeCalls).toContainEqual({
      method: 'recordGeneratedPassword',
      args: [{ password: GENERATED_PASSWORD, host: 'example.com' }],
    })

    const details = (await send({
      type: 'DETAILS',
      itemId: 'fake-1',
      host: 'example.com',
      url: 'https://example.com/connexion',
    })) as { details?: { password?: string } }
    expect(details.details?.password).toBe(FAKE_PASSWORD)
    expect(connectNativeCalls).toBe(0)
  })

  it('A09-FIX : sonde inconclusive, le repli injecté du popup ne reçoit aucun secret', async () => {
    await pairFakePage()
    scriptCalls.length = 0
    fakeCalls.length = 0
    const result = (await send({
      type: 'FILL',
      itemId: 'fake-1',
      tabId: 99,
    })) as { error?: string }
    // Le harnais ne branche aucun content script : ensureContentScript
    // échoue et la sonde ne peut pas répondre « full ». L'étape de la page
    // n'est donc pas prouvée complète : le script injecté du repli ne doit
    // recevoir que l'identifiant, jamais le mot de passe ni le TOTP.
    const injected = scriptCalls.filter(
      (call) =>
        Array.isArray(call.args) &&
        typeof call.args[0] === 'object' &&
        call.args[0] !== null &&
        'password' in (call.args[0] as Record<string, unknown>),
    )
    expect(injected).toHaveLength(1)
    const values = injected[0].args![0] as {
      username?: string
      password?: string
      totp?: string
    }
    expect(values.username).toBe('ada')
    expect(values.password).toBeFalsy()
    expect(values.totp).toBeFalsy()
    expect(JSON.stringify(scriptCalls)).not.toContain(FAKE_PASSWORD)
    // Le faux executeScript ne remplit rien : seul l'argument compte ici.
    expect(result.error).toBe('no-fields')
  })

  it('rejeu d’une ancienne preuve : refusé, l’opération n’est pas rejouée', async () => {
    const sessionKey = await pairedSessionKey()
    await webBridge.storeWebBridgeEntry(APP_ORIGIN, sessionKey, 'app-public-key')
    let captured: { iv: string; data: string } | null = null
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      // Rejeu simulé sur la méthode sensible seulement : la preuve de statut
      // (méthode `status`, émise à chaque lecture) reste fraîche, sinon le
      // statut serait verrouillé avant même la preuve de `search`.
      prove: async (challenge, method) => {
        if (method !== 'search') {
          return createWebProof(sessionKey, challenge, method)
        }
        if (captured) return captured
        captured = await createWebProof(sessionKey, challenge, method)
        return captured
      },
    })
    fakeCalls.length = 0
    const first = (await send({ type: 'SEARCH', query: 'example.com' })) as {
      items?: unknown[]
    }
    expect(first.items).toHaveLength(1)
    const second = (await send({ type: 'SEARCH', query: 'example.com' })) as {
      error?: string
    }
    expect(second.error).toBe('needs-pairing')
    expect(fakeCalls.filter((c) => c.method === 'search')).toHaveLength(1)
  })

  it('changement d’origine configurée : l’ancien appairage ne sert plus', async () => {
    const sessionKey = await pairedSessionKey()
    await webBridge.storeWebBridgeEntry(APP_ORIGIN, sessionKey, 'app-public-key')
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      prove: (challenge, method) => createWebProof(sessionKey, challenge, method),
    })
    localStore.appUrl = 'http://localhost:1429'
    try {
      fakeCalls.length = 0
      const status = await send({ type: 'GET_STATUS' })
      expect(status).toMatchObject({ unlocked: false, webPairingRequired: true })
      const result = (await send({ type: 'SEARCH', query: 'example.com' })) as {
        error?: string
      }
      expect(result.error).toBe('needs-pairing')
      expect(fakeCalls.filter((c) => c.method === 'search')).toEqual([])
    } finally {
      localStore.appUrl = APP_ORIGIN
    }
  })

  it('statut : entrée présente mais page sans la clé → verrouillé, toujours appairé', async () => {
    const sessionKey = await pairedSessionKey()
    // Appairage antérieur simulé côté extension uniquement.
    await webBridge.storeWebBridgeEntry(APP_ORIGIN, sessionKey, 'app-public-key')
    fakeWindow.__coffreExtension = makeFakeBridge(3, {
      prove: async () => null,
    })
    fakeCalls.length = 0
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({
      appOpen: true,
      unlocked: false,
      paired: true,
      mode: 'tab',
    })
    // La preuve de statut a bien été exigée, une seule fois, méthode status.
    expect(fakeCalls).toEqual([
      { method: 'proveChallenge', args: ['status'] },
    ])
  })

  it('sans appairage, saveLogin : l’enregistrement en attente est refusé sans atteindre la page', async () => {
    await pairFakePage()
    const prompt = await send(
      {
        type: 'FORM_SUBMITTED',
        host: 'example.com',
        url: 'https://example.com/connexion',
        formKind: 'login',
        username: 'ada@exemple.fr',
        password: GENERATED_PASSWORD,
      },
      CONTENT_SENDER,
    )
    expect(prompt).toMatchObject({ prompt: true })
    await unpairFakePage()
    const result = await send({ type: 'SAVE_PENDING_NOW', tabId: 99 })
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
    expect(connectNativeCalls).toBe(0)
  })

  it('sans appairage, saveCard : l’enregistrement en attente est refusé sans atteindre la page', async () => {
    await pairFakePage()
    const prompt = await send(
      {
        type: 'FORM_SUBMITTED',
        host: 'example.com',
        url: 'https://example.com/connexion',
        formKind: 'card',
        card: {
          number: '4111 1111 1111 1111',
          cardholder: 'Ada Exemple',
          expiry: '12/30',
          cvc: '123',
        },
      },
      CONTENT_SENDER,
    )
    expect(prompt).toMatchObject({ prompt: true })
    await unpairFakePage()
    const result = await send({ type: 'SAVE_PENDING_NOW', tabId: 99 })
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, saveIdentity : l’enregistrement en attente est refusé sans atteindre la page', async () => {
    await pairFakePage()
    const prompt = await send(
      {
        type: 'FORM_SUBMITTED',
        host: 'example.com',
        url: 'https://example.com/connexion',
        formKind: 'identity',
        identity: {
          firstName: 'Ada',
          lastName: 'Exemple',
          email: 'ada@exemple.fr',
        },
      },
      CONTENT_SENDER,
    )
    expect(prompt).toMatchObject({ prompt: true })
    await unpairFakePage()
    const result = await send({ type: 'SAVE_PENDING_NOW', tabId: 99 })
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, checkLogin : aucune proposition, la passerelle n’est pas appelée', async () => {
    await unpairFakePage()
    // La porte « coffre déverrouillé » du formulaire précède loginSaveState :
    // checkLogin ne doit être atteint ni directement ni via la passerelle.
    const result = await send(
      {
        type: 'FORM_SUBMITTED',
        host: 'example.com',
        url: 'https://example.com/connexion',
        formKind: 'login',
        username: 'ada@exemple.fr',
        password: GENERATED_PASSWORD,
      },
      CONTENT_SENDER,
    )
    expect(result).toMatchObject({ prompt: false })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, assessHost : aucune évaluation, la passerelle n’est pas appelée', async () => {
    await unpairFakePage()
    const result = await send(
      {
        type: 'FORM_SUBMITTED',
        host: 'example.com',
        url: 'https://example.com/connexion',
        formKind: 'login',
        username: 'ada@exemple.fr',
        password: GENERATED_PASSWORD,
      },
      CONTENT_SENDER,
    )
    expect(result).toMatchObject({ prompt: false })
    expect(fakeCalls.filter((c) => c.method === 'assessHost')).toEqual([])
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, passkeyCreate : refus explicite sans atteindre la page', async () => {
    await unpairFakePage()
    const result = await send(
      {
        type: 'PASSKEY_REQUEST',
        kind: 'create',
        requestId: 'requete-p20-create',
        payload: {
          rpId: 'example.com',
          challenge: 'YWJjZA',
          userName: 'ada@exemple.fr',
        },
      },
      CONTENT_SENDER,
    )
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, passkeyGet : refus explicite sans atteindre la page', async () => {
    await unpairFakePage()
    const result = await send(
      {
        type: 'PASSKEY_REQUEST',
        kind: 'get',
        requestId: 'requete-p20-get',
        payload: {
          rpId: 'example.com',
          challenge: 'YWJjZA',
          allowCredentials: [],
        },
      },
      CONTENT_SENDER,
    )
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, generateAlias : refus explicite sans atteindre la page', async () => {
    await unpairFakePage()
    const result = await send({ type: 'ALIAS_GENERATE', host: 'example.com' })
    expect(result).toMatchObject({ error: 'needs-pairing' })
    expect(fakeCalls).toEqual([])
  })

  it('sans appairage, recordPhishingChoice : aucun appel à la passerelle', async () => {
    await unpairFakePage()
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({
      unlocked: false,
      paired: false,
      webPairingRequired: true,
    })
    fakeCalls.length = 0
    // Journal accessoire : la réponse reste « ok » par conception (elle
    // n’échoue jamais l’action en cours), mais rien n’atteint la page.
    const result = await send({
      type: 'PHISHING_CHOICE',
      host: 'example.com',
      signals: ['lookalike-domain'],
      choice: 'cancel',
    })
    expect(result).toMatchObject({ ok: true })
    expect(fakeCalls).toEqual([])
  })
})