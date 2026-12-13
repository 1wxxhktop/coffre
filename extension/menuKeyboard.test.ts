// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import menuHtml from './menu.html?raw'
import { fillDetectedLogin, type DetectedLoginFields } from './detect'
import { fieldMenuEntry, nextMenuIndex } from './menuKeyboard'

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

function keydown(
  target: Element,
  key: string,
  init: { repeat?: boolean; isComposing?: boolean } = {},
): boolean {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    repeat: init.repeat ?? false,
  })
  // jsdom n'expose pas isComposing dans l'init KeyboardEvent : on le pose
  // sur l'instance, comme repeat si le constructeur l'ignorait.
  if (init.isComposing) {
    Object.defineProperty(event, 'isComposing', { value: true })
  }
  if (init.repeat) {
    Object.defineProperty(event, 'repeat', { value: true })
  }
  target.dispatchEvent(event)
  return event.defaultPrevented
}

/** Messages de type MENU_FILL déjà émis (preuve qu'aucun secret n'est encore chargé). */
function fillCount(): number {
  return sent.filter((payload) => payload.type === 'MENU_FILL').length
}

/**
 * Message entrant forgé comme le ferait le parent (source = parent) : le
 * menu doit en outre exiger le jeton de sa surface.
 */
function postKeyboardEnter(data: Record<string, unknown>): void {
  const event = new MessageEvent('message', { data })
  Object.defineProperty(event, 'source', { value: window.parent })
  window.dispatchEvent(event)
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
  const menuBody = menuHtml.split('<body>')[1]?.split('<script')[0] ?? ''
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

  it('Home et End vont à la première et à la dernière option', () => {
    const [first, second] = options()
    expect(keydown(second, 'Home')).toBe(true)
    expect(first.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(first)
    expect(keydown(first, 'End')).toBe(true)
    expect(second.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(second)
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

  it('Échap referme le menu et demande le retour de focus au champ', async () => {
    // Seul le message portant returnFocus prouve Échap : les fermetures
    // programmées après un remplissage (délai de 600 ms) postent le même
    // type de message sans returnFocus et ne doivent pas satisfaire le test.
    const closed = new Promise<unknown>((resolve) => {
      const listener = (event: MessageEvent) => {
        const data = event.data as { type?: string; returnFocus?: boolean }
        if (data?.type === 'coffre-menu-close' && data.returnFocus === true) {
          window.removeEventListener('message', listener)
          resolve(data)
        }
      }
      window.addEventListener('message', listener)
    })
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'Escape')).toBe(true)
    await expect(closed).resolves.toMatchObject({
      type: 'coffre-menu-close',
      returnFocus: true,
    })
  })

  it('une touche ordinaire dans la recherche n’est pas interceptée', () => {
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'a')).toBe(false)
  })

  it('Entrée sur le bouton d’expansion d’une option déploie les détails sans remplir', async () => {
    const fillsBefore = fillCount()
    const first = options()[0]
    const toggle = first.querySelector('.result__toggle') as HTMLElement
    expect(toggle).not.toBeNull()
    toggle.focus()
    // Le gestionnaire clavier rend la main au comportement natif du bouton :
    // pas de preventDefault, pas de remplissage.
    expect(keydown(toggle, 'Enter')).toBe(false)
    expect(fillCount()).toBe(fillsBefore)
    // jsdom ne synthétise pas le clic natif qu’Entrée produit sur un bouton
    // dans un navigateur réel ; on le rejoue explicitement pour prouver que
    // ce clic déploie les détails (et non un remplissage).
    toggle.click()
    const details = first.querySelector('.result__details') as HTMLElement
    await vi.waitFor(() => {
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(details.hidden).toBe(false)
    })
    expect(fillCount()).toBe(fillsBefore)
  })

  it('Entrée sur une carte demande confirmation avant tout remplissage', async () => {
    ;(document.getElementById('tab-card') as HTMLButtonElement).click()
    await vi.waitFor(() => {
      expect(options()).toHaveLength(2)
      expect(document.querySelector('.result__toggle')).toBeNull()
    })
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'ArrowDown')).toBe(true)
    const fillsBefore = fillCount()
    expect(keydown(options()[0], 'Enter')).toBe(true)
    const confirm = document.getElementById('confirm-fill') as HTMLButtonElement
    expect(confirm).not.toBeNull()
    // Aucune valeur n'a encore été demandée à la page : MENU_FILL n'est
    // émis qu'après la confirmation explicite.
    expect(fillCount()).toBe(fillsBefore)
    confirm.click()
    await vi.waitFor(() => expect(fillCount()).toBe(fillsBefore + 1))
    const fill = sent.filter((payload) => payload.type === 'MENU_FILL').at(-1)
    expect(fill?.itemId).toBe('item-1')
    expect(fill?.kind).toBe('card')
    expect(fill?.confirmed).toBe(true)
  })

  it('le message d’entrée clavier exige le jeton de la surface', async () => {
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    // Sans jeton, puis avec un mauvais jeton : le focus ne bouge pas, même
    // si la source affichée est bien le parent.
    postKeyboardEnter({ type: 'coffre-menu-keyboard-enter' })
    expect(document.activeElement).toBe(search)
    postKeyboardEnter({
      type: 'coffre-menu-keyboard-enter',
      token: 'jeton-forge',
    })
    expect(document.activeElement).toBe(search)
    // Avec le jeton de la surface (celui de l'URL du menu) : l'entrée est
    // acceptée et la sélection active reçoit le focus.
    postKeyboardEnter({
      type: 'coffre-menu-keyboard-enter',
      token: 'jeton-de-test',
    })
    await vi.waitFor(() => expect(document.activeElement).toBe(options()[0]))
  })

  it('Entrée maintenue sur une carte : la répétition n’active pas la confirmation', async () => {
    ;(document.getElementById('tab-login') as HTMLButtonElement).click()
    await vi.waitFor(() => {
      expect(options()).toHaveLength(2)
      expect(document.querySelector('.result__toggle')).not.toBeNull()
    })
    ;(document.getElementById('tab-card') as HTMLButtonElement).click()
    await vi.waitFor(() => {
      expect(options()).toHaveLength(2)
      expect(document.querySelector('.result__toggle')).toBeNull()
    })
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'ArrowDown')).toBe(true)
    const fillsBefore = fillCount()
    // Premier appui Entrée (distinct) : la confirmation s'ouvre, focus sur
    // son bouton, aucun remplissage encore.
    expect(keydown(options()[0], 'Enter')).toBe(true)
    const confirm = document.getElementById(
      'confirm-fill',
    ) as HTMLButtonElement
    expect(confirm).not.toBeNull()
    expect(document.activeElement).toBe(confirm)
    expect(fillCount()).toBe(fillsBefore)
    // Pression maintenue : les répétitions arrivent sur le bouton de
    // confirmation focalisé. Elles doivent être empêchées et ne rien
    // remplir — jamais franchir la confirmation par répétition.
    expect(keydown(confirm, 'Enter', { repeat: true })).toBe(true)
    expect(keydown(confirm, 'Enter', { repeat: true })).toBe(true)
    expect(fillCount()).toBe(fillsBefore)
    expect(document.getElementById('confirm-fill')).toBe(confirm)
    // Appui distinct, non répété : le gestionnaire ne l'empêche pas (dans un
    // navigateur réel, le comportement natif du bouton le confirme) ; jsdom
    // ne synthétise pas ce clic natif, on le rejoue explicitement.
    expect(keydown(confirm, 'Enter')).toBe(false)
    expect(fillCount()).toBe(fillsBefore)
    confirm.click()
    await vi.waitFor(() => expect(fillCount()).toBe(fillsBefore + 1))
    const fill = sent.filter((payload) => payload.type === 'MENU_FILL').at(-1)
    expect(fill?.itemId).toBe('item-1')
    expect(fill?.kind).toBe('card')
    expect(fill?.confirmed).toBe(true)
  })

  it('Entrée et Échap en composition IME dans la recherche ne sont pas interceptés', async () => {
    ;(document.getElementById('tab-login') as HTMLButtonElement).click()
    await vi.waitFor(() => {
      expect(options()).toHaveLength(2)
      expect(document.querySelector('.result__toggle')).not.toBeNull()
    })
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    expect(keydown(search, 'ArrowDown')).toBe(true)
    search.focus()
    const fillsBefore = fillCount()
    // Composition IME en cours dans la recherche : ni Entrée (remplissage)
    // ni Échap (fermeture) ne sont interceptés — la composition appartient
    // au champ.
    expect(keydown(search, 'Enter', { isComposing: true })).toBe(false)
    expect(fillCount()).toBe(fillsBefore)
    expect(document.getElementById('confirm-fill')).toBeNull()
    expect(keydown(search, 'Escape', { isComposing: true })).toBe(false)
    expect(document.activeElement).toBe(search)
  })

  it('flèche bas en composition IME dans la recherche n’est pas interceptée, répétition autorisée hors composition', () => {
    const search = document.getElementById('search') as HTMLInputElement
    search.focus()
    const selectedBefore = options().find(
      (option) => option.getAttribute('aria-selected') === 'true',
    )
    expect(
      keydown(search, 'ArrowDown', { isComposing: true }),
    ).toBe(false)
    expect(document.activeElement).toBe(search)
    expect(
      options().find(
        (option) => option.getAttribute('aria-selected') === 'true',
      ),
    ).toBe(selectedBefore)
    // Hors composition, une flèche répétée (touche maintenue) reste une
    // navigation normale.
    expect(keydown(search, 'ArrowDown', { repeat: true })).toBe(true)
    expect(document.activeElement).toBe(options()[1])
    // Restaure la première option active.
    expect(keydown(options()[1], 'ArrowUp')).toBe(true)
    expect(document.activeElement).toBe(options()[0])
  })
})

describe('A16 — entrée depuis le champ (content script, décision pure)', () => {
  const plain = {
    key: 'ArrowDown',
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isComposing: false,
    repeat: false,
  }

  it('flèche bas seule, depuis le champ d’ancrage, ouvre le menu', () => {
    expect(fieldMenuEntry(plain, true, true, false)).toBe(true)
  })

  it('aucune autre touche ni aucun contexte fermé n’est intercepté', () => {
    expect(fieldMenuEntry({ ...plain, key: 'a' }, true, true, false)).toBe(false)
    expect(fieldMenuEntry({ ...plain, key: 'Enter' }, true, true, false)).toBe(false)
    expect(fieldMenuEntry({ ...plain, key: 'Escape' }, true, true, false)).toBe(false)
    expect(fieldMenuEntry({ ...plain, ctrlKey: true }, true, true, false)).toBe(false)
    expect(fieldMenuEntry({ ...plain, metaKey: true }, true, true, false)).toBe(false)
    expect(fieldMenuEntry({ ...plain, altKey: true }, true, true, false)).toBe(false)
    expect(fieldMenuEntry({ ...plain, shiftKey: true }, true, true, false)).toBe(false)
    // Composition IME (saisie en japonais/chinois) et répétition automatique
    // de touche : la page garde la main, le menu ne s'ouvre pas.
    expect(
      fieldMenuEntry({ ...plain, isComposing: true }, true, true, false),
    ).toBe(false)
    expect(fieldMenuEntry({ ...plain, repeat: true }, true, true, false)).toBe(false)
    expect(fieldMenuEntry(plain, false, true, false)).toBe(false)
    expect(fieldMenuEntry(plain, true, false, false)).toBe(false)
    expect(fieldMenuEntry(plain, true, true, true)).toBe(false)
  })

  it('l’index actif est borné, comme dans le popup', () => {
    expect(nextMenuIndex('ArrowDown', -1, 3)).toBe(0)
    expect(nextMenuIndex('ArrowUp', -1, 3)).toBe(2)
    expect(nextMenuIndex('ArrowDown', 2, 3)).toBe(2)
    expect(nextMenuIndex('ArrowUp', 0, 3)).toBe(0)
    expect(nextMenuIndex('Home', 2, 3)).toBe(0)
    expect(nextMenuIndex('End', 0, 3)).toBe(2)
    expect(nextMenuIndex('Enter', 0, 3)).toBeNull()
    expect(nextMenuIndex('ArrowDown', 0, 0)).toBeNull()
  })
})
