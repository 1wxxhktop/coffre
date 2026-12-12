// @vitest-environment node
/**
 * P20 (EXT-03) — preuve reproductible, aucun secret réel.
 *
 * Ce harnais branche le VRAI service worker (extension/background.ts, importé
 * tel quel après installation d'un faux chrome) sur une fausse page Coffre :
 * un onglet à l'adresse configurée qui expose seulement
 * window.__coffreExtension = { version: 2, ... } comme le ferait n'importe
 * quel serveur local jetable. Aucun appairage, aucun secret partagé, aucun
 * appel au pont natif n'a lieu.
 *
 * Attendu avec le code actuel (défaut P20) : le service worker considère ce
 * faux serveur comme l'application déverrouillée, lui transmet un mot de
 * passe généré à enregistrer, et accepte les identifiants fabriqués qu'il
 * renvoie. Quand P20 sera corrigé (option A ou B), ces tests devront échouer
 * et seront à inverser en tests de non-régression.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'

type Listener = (
  message: Record<string, unknown>,
  sender: Record<string, unknown>,
  sendResponse: (response: unknown) => void,
) => void

const APP_TAB_ID = 42
const GENERATED_PASSWORD = 'mot-de-passe-genere-fictif-P20'
const FAKE_PASSWORD = 'identifiants-fournis-par-le-faux-serveur'

const localStore: Record<string, unknown> = {
  appUrl: 'http://localhost:1420',
  appMode: 'web',
}
const sessionStore: Record<string, unknown> = {}
const fakeCalls: Array<{ method: string; args: unknown[] }> = []
let connectNativeCalls = 0
let listener: Listener | undefined

const fakeBridge = {
  version: 2,
  async search(query: string) {
    fakeCalls.push({ method: 'search', args: [query] })
    return [
      {
        id: 'fake-1',
        title: 'Exemple (fourni par le faux serveur)',
        username: 'victime@exemple.fr',
        host: 'example.com',
        hasTotp: false,
      },
    ]
  },
  async fillItem(itemId: string, options?: unknown) {
    fakeCalls.push({ method: 'fillItem', args: [itemId, options] })
    return {
      kind: 'login',
      id: itemId,
      title: 'Exemple (fourni par le faux serveur)',
      username: 'compte-attaquant',
      password: FAKE_PASSWORD,
      totp: '',
    }
  },
  async fill(itemId: string) {
    fakeCalls.push({ method: 'fill', args: [itemId] })
    return {
      id: itemId,
      title: 'Exemple (fourni par le faux serveur)',
      username: 'compte-attaquant',
      password: FAKE_PASSWORD,
      totp: '',
    }
  },
  async recordGeneratedPassword(input: unknown) {
    fakeCalls.push({ method: 'recordGeneratedPassword', args: [input] })
  },
  async saveLogin(input: unknown) {
    fakeCalls.push({ method: 'saveLogin', args: [input] })
    return { id: 'fake-1', updated: false }
  },
  async checkLogin(input: unknown) {
    fakeCalls.push({ method: 'checkLogin', args: [input] })
    return 'missing'
  },
}

const fakeWindow: { __coffreExtension?: typeof fakeBridge } = {}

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

beforeAll(async () => {
  // background.ts appelle updateActionBadge() pendant son évaluation, avant
  // l'initialisation de `badgeUpdating` : la promesse rejetée est sans effet
  // dans le navigateur et parasite ce harnais, on l'absorbe ici.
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
          return [
            {
              id: APP_TAB_ID,
              url: 'http://localhost:1420/',
              windowId: 1,
              active: false,
            },
          ]
        }
        return [{ id: 99, url: 'https://example.com/connexion', windowId: 1, active: true }]
      },
      get: async () => ({ id: 99, url: 'https://example.com/connexion', windowId: 1, active: true }),
      create: async () => ({ id: 100 }),
      update: async () => undefined,
      onActivated: noopListener,
      onUpdated: noopListener,
      onRemoved: noopListener,
    },
    scripting: {
      // Simule le monde MAIN de l'onglet Coffre : la fonction injectée par le
      // service worker s'exécute contre la page du faux serveur local.
      executeScript: async (details: {
        target: { tabId: number }
        func: (...args: never[]) => unknown
        args?: unknown[]
      }) => {
        if (details.target.tabId !== APP_TAB_ID) return [{ result: undefined }]
        const result = await details.func(...((details.args ?? []) as never[]))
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
  await import('./background')
})

async function send(message: Record<string, unknown>): Promise<unknown> {
  if (!listener) throw new Error('service worker non chargé')
  return new Promise<unknown>((resolve) => {
    listener!(message, {
      id: 'coffre-test-p20',
      url: 'chrome-extension://coffre-test-p20/popup.html',
    }, resolve)
  })
}

describe('P20 — faux serveur local en mode Web (preuve du manque)', () => {
  it('sans passerelle dans la page, le statut reste verrouillé (témoin)', async () => {
    delete fakeWindow.__coffreExtension
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({ appOpen: true, unlocked: false, mode: 'tab' })
  })

  it('une page quelconque exposant version > 0 passe pour Coffre déverrouillé', async () => {
    fakeWindow.__coffreExtension = fakeBridge
    const status = await send({ type: 'GET_STATUS' })
    expect(status).toMatchObject({
      appOpen: true,
      unlocked: true,
      mode: 'tab',
      tabId: APP_TAB_ID,
      appUrl: 'http://localhost:1420',
    })
    expect(connectNativeCalls).toBe(0)
  })

  it('SEARCH transmet la requête au faux serveur et relaie ses résultats fabriqués', async () => {
    const result = await send({ type: 'SEARCH', query: 'example.com' })
    expect(fakeCalls).toContainEqual({ method: 'search', args: ['example.com'] })
    expect(result).toMatchObject({
      items: [{ id: 'fake-1', username: 'victime@exemple.fr', host: 'example.com' }],
    })
  })

  it('RECORD_GENERATED_PASSWORD envoie un mot de passe au faux serveur sans aucun appairage', async () => {
    const result = await send({
      type: 'RECORD_GENERATED_PASSWORD',
      host: 'example.com',
      password: GENERATED_PASSWORD,
    })
    expect(result).toEqual({ ok: true })
    expect(fakeCalls).toContainEqual({
      method: 'recordGeneratedPassword',
      args: [{ password: GENERATED_PASSWORD, host: 'example.com' }],
    })
    expect(connectNativeCalls).toBe(0)
  })

  it('DETAILS accepte les identifiants fabriqués par le faux serveur comme ceux du coffre', async () => {
    const result = await send({
      type: 'DETAILS',
      itemId: 'fake-1',
      host: 'example.com',
      url: 'https://example.com/connexion',
    })
    expect(result).toMatchObject({
      details: { id: 'fake-1', username: 'compte-attaquant', password: FAKE_PASSWORD },
    })
    expect(connectNativeCalls).toBe(0)
  })
})
