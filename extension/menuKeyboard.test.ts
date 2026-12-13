// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { fillDetectedLogin, type DetectedLoginFields } from './detect'

/**
 * A16 — menu de champ utilisable au clavier.
 *
 * Le menu réel (extension/menu.ts) est chargé dans jsdom avec le DOM de
 * extension/menu.html et un chrome.runtime simulé : MENU_SEARCH renvoie deux
 * connexions, MENU_FILL est enregistré. Le remplissage « reçu par la page »
 * applique ensuite la vraie fonction utilisée par le content script
 * (fillDetectedLogin, extension/detect.ts) aux champs de la page simulée.
 */

const sent: Array<Record<string, unknown>> = []
const credentials: Record<string, { username: string; password: string }> = {
  'item-1': { username: 'alice@exemple.fr', password: 'mot-de-passe-a' },
  'item-2': { username: 'bob@exemple.fr', password: 'mot-de-passe-b' },
}

function keydown(target: Element, key: string): boolean {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

function resultsList(): Element {
  const list = document.getElementById('results')
  if (!list) throw new Error('liste de résultats absente')
  return list
}

function options(): HTMLElement[] {
  return Array.from(
    resultsList().querySelectorAll<HTMLElement>('[role="option"]'),
  )
}

beforeAll(async () => {
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: (path: string) => 'chrome-extension://coffre/' + path,
      sendMessage: async (payload: Record<string, unknown>) => {
        sent.push(payload)
        if (payload.type === 'MENU_SEARCH') {
          return {
            items: [
              { id: 'item-1', title: 'Compte A', username: 'alice@exemple.fr', host: 'exemple.fr' },
              { id: 'item-2', title: 'Compte B', username: 'bob@exemple.fr', host: 'exemple.fr' },
            ],
          }
        }
        if (payload.type === 'MENU_FILL') return { ok: true }
        return {}
      },
    },
    i18n: {
      getMessage: (key: string) => key,
      getUILanguage: () => 'fr',
    },
    storage: {
      local: {
        get: async () => ({}),
        set: async () => undefined,
      },
    },
  })
  const html = readFileSync(join(process.cwd(), 'extension/menu.html'), 'utf8')
  const menuBody = html.split('<body>')[1]?.split('<script')[0] ?? ''
  document.body.innerHTML =
    '<form id="page-form">' +
    '<input id="page-username" type="email" autocomplete="username" />' +
    '<input id="page-password" type="password" autocomplete="current-password" />' +
    '<button type="submit">Se connecter</button>' +
    '</form>' +
    menuBody
  window.history.pushState(
    {},
    '',
    '/?tab=7&frame=0&host=exemple.fr&top=exemple.fr' +
      '&url=https%3A%2F%2Fexemple.fr%2Fconnexion&kind=login&mode=open&token=jeton-de-test',
  )
  await import('./menu')
})

describe('A16 — navigation au clavier dans le menu de champ', () => {
  it('flèche bas depuis la recherche sélectionne la première connexion', async () => {
    await vi.waitFor(() => expect(options()).toHaveLength(2))
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'ArrowDown')).toBe(true)
    const [first, second] = options()
    expect(first.getAttribute('aria-selected')).toBe('true')
    expect(second.getAttribute('aria-selected')).toBe('false')
    expect(document.activeElement).toBe(first)
  })

  it('flèche bas puis flèche haut déplacent la sélection (aria-selected)', async () => {
    const [first, second] = options()
    expect(keydown(first, 'ArrowDown')).toBe(true)
    expect(second.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(second)
    expect(keydown(second, 'ArrowUp')).toBe(true)
    expect(first.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(first)
    expect(keydown(first, 'ArrowDown')).toBe(true)
  })

  it('Entrée remplit la page par le même chemin que le clic', async () => {
    const active = document.activeElement as HTMLElement
    expect(active.getAttribute('aria-selected')).toBe('true')
    expect(keydown(active, 'Enter')).toBe(true)
    await vi.waitFor(() => {
      expect(sent.some((payload) => payload.type === 'MENU_FILL')).toBe(true)
    })
    const fill = sent.find((payload) => payload.type === 'MENU_FILL')
    expect(fill?.itemId).toBe('item-2')
    const values = credentials[String(fill?.itemId)]
    const fields: DetectedLoginFields = {
      form: document.getElementById('page-form') as HTMLFormElement,
      username: document.getElementById('page-username') as HTMLInputElement,
      password: document.getElementById('page-password') as HTMLInputElement,
      otp: null,
    }
    expect(fillDetectedLogin(fields, values, false)).toBe(2)
    expect(fields.username?.value).toBe('bob@exemple.fr')
    expect(fields.password?.value).toBe('mot-de-passe-b')
  })

  it('Échap referme le menu (message coffre-menu-close au parent)', async () => {
    const closed = new Promise<unknown>((resolve) => {
      const listener = (event: MessageEvent) => {
        const data = event.data as { type?: string }
        if (data?.type === 'coffre-menu-close') {
          window.removeEventListener('message', listener)
          resolve(data)
        }
      }
      window.addEventListener('message', listener)
    })
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'Escape')).toBe(true)
    await expect(closed).resolves.toMatchObject({ type: 'coffre-menu-close' })
  })

  it('une touche ordinaire dans la recherche n’est pas interceptée', () => {
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'a')).toBe(false)
  })
})
