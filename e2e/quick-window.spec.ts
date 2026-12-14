import { expect, test, type Page } from '@playwright/test'

/**
 * U23 (tranche 2) : la mini-fenêtre web (`?window=quick`) pilotée par un
 * faux `__TAURI_INTERNALS__` — l’IPC des événements Tauri est simulé
 * (les écouteurs s’enregistrent, les émissions sont journalisées) et les
 * événements Rust sont injectés comme le ferait le vrai pont. Chromium
 * headless uniquement : aucune fenêtre Tauri réelle n’est ouverte ici.
 * Les réponses injectées portent une époque élevée et un requestId
 * cohérent avec le protocole daté de la tranche 1 (§9.4 de la note).
 */
async function installTauriStub(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const target = window as unknown as Record<string, unknown>
    const listeners: Array<{ event: string; handler: number }> = []
    const emitted: Array<{ event: string; payload: unknown }> = []
    let nextCallback = 1
    let nextEvent = 1
    target.__quickTest = { listeners, emitted }
    target.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
      unregisterListener: () => undefined,
    }
    target.__TAURI_INTERNALS__ = {
      transformCallback: (callback: (event: unknown) => void) => {
        const id = nextCallback++
        target[`_${id}`] = callback
        return id
      },
      invoke: async (cmd: string, args: Record<string, unknown>) => {
        if (cmd === 'plugin:event|listen') {
          listeners.push({
            event: String(args.event),
            handler: Number(args.handler),
          })
          return nextEvent++
        }
        if (cmd === 'plugin:event|emit_to' || cmd === 'plugin:event|emit') {
          emitted.push({ event: String(args.event), payload: args.payload })
          return null
        }
        return null
      },
    }
  })
}

async function dispatch(page: Page, event: string, payload: unknown): Promise<void> {
  await page.evaluate(
    ({ event: name, payload: body }) => {
      const scope = window as unknown as Record<string, unknown>
      const registry = scope.__quickTest as {
        listeners: Array<{ event: string; handler: number }>
      }
      const matches = registry.listeners.filter((entry) => entry.event === name)
      const listener = matches[matches.length - 1]
      if (!listener) throw new Error(`aucun écouteur pour ${name}`)
      const callback = scope[`_${listener.handler}`] as (event: unknown) => void
      callback({ event: name, id: 0, payload: body })
    },
    { event, payload },
  )
}

async function waitListener(page: Page, event: string): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate((name) => {
        const scope = window as unknown as Record<string, unknown>
        const registry = scope.__quickTest as {
          listeners: Array<{ event: string }>
        }
        return registry.listeners.some((entry) => entry.event === name)
      }, event),
    )
    .toBe(true)
}

async function emitted(page: Page): Promise<Array<{ event: string; payload: never }>> {
  return page.evaluate(() => {
    const scope = window as unknown as Record<string, unknown>
    return (scope.__quickTest as { emitted: unknown }).emitted as Array<{
      event: string
      payload: never
    }>
  })
}

const GITHUB = {
  id: 'item-1',
  title: 'GitHub',
  type: 'login',
  username: 'marie@example.fr',
  url: 'https://github.com',
  hasTotp: true,
}
const PROTON = {
  id: 'item-2',
  title: 'Proton',
  type: 'login',
  username: 'marie@proton.me',
  url: 'https://account.proton.me',
  hasTotp: true,
}

test.describe('mini-fenêtre d’accès rapide (IPC simulé, headless)', () => {
  test('cherche, copie au clavier et reste ouverte après copie', async ({ page }) => {
    await installTauriStub(page)
    await page.setViewportSize({ width: 680, height: 440 })
    await page.goto('/?window=quick')

    const search = page.getByPlaceholder('Rechercher un élément…')
    await expect(search).toBeVisible()

    await dispatch(page, 'coffre:quick-opened', {})
    await expect
      .poll(async () =>
        (await emitted(page)).some((entry) => entry.event === 'coffre:quick-ready'),
      )
      .toBe(true)

    await dispatch(page, 'coffre:quick-results', {
      epoch: 99,
      requestId: 0,
      locked: false,
      items: [GITHUB, PROTON],
    })
    await expect(search).toBeEnabled()
    await search.click()
    await page.keyboard.type('git')

    await expect
      .poll(async () =>
        (await emitted(page)).some(
          (entry) =>
            entry.event === 'coffre:quick-query' &&
            (entry.payload as { query?: string }).query === 'git',
        ),
      )
      .toBe(true)

    await page.keyboard.press('Enter')
    await expect
      .poll(async () =>
        (await emitted(page)).some(
          (entry) =>
            entry.event === 'coffre:quick-copy' &&
            (entry.payload as { id?: string; field?: string }).id === 'item-1' &&
            (entry.payload as { id?: string; field?: string }).field === 'password',
        ),
      )
      .toBe(true)

    await dispatch(page, 'coffre:quick-copied', {
      label: 'Mot de passe · GitHub · copié',
    })
    await expect(page.getByText('Mot de passe · GitHub · copié')).toBeVisible()
    // Arbitrage mainteneur : la fenêtre reste ouverte pour une seconde copie.
    await expect(search).toBeVisible()

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Alt+t')
    await expect
      .poll(async () =>
        (await emitted(page)).some(
          (entry) =>
            entry.event === 'coffre:quick-copy' &&
            (entry.payload as { id?: string; field?: string }).id === 'item-2' &&
            (entry.payload as { id?: string; field?: string }).field === 'totp',
        ),
      )
      .toBe(true)

    await dispatch(page, 'coffre:quick-blurred', {})
    await expect(search).toHaveValue('')
  })

  test('déverrouillage sur place : le mot de passe part une fois et le champ s’efface', async ({
    page,
  }) => {
    await installTauriStub(page)
    await page.setViewportSize({ width: 680, height: 440 })
    await page.goto('/?window=quick')
    await waitListener(page, 'coffre:quick-opened')

    await dispatch(page, 'coffre:quick-opened', {})
    await waitListener(page, 'coffre:quick-results')
    await dispatch(page, 'coffre:quick-results', {
      epoch: 99,
      requestId: 0,
      locked: true,
      items: [],
    })

    await expect(page.getByText('Coffre verrouillé')).toBeVisible()
    const password = page.getByLabel('Mot de passe maître')
    await password.fill('maitre-secret')
    await password.press('Enter')

    await expect
      .poll(async () =>
        (await emitted(page)).some(
          (entry) =>
            entry.event === 'coffre:quick-unlock' &&
            (entry.payload as { password?: string }).password === 'maitre-secret',
        ),
      )
      .toBe(true)
    await expect(password).toHaveValue('')

    await waitListener(page, 'coffre:quick-unlock-error')
    await dispatch(page, 'coffre:quick-unlock-error', {})
    await expect(page.getByText('Mot de passe incorrect')).toBeVisible()
  })

  test('aucun débordement horizontal aux formats de la maquette', async ({ page }) => {
    await installTauriStub(page)
    for (const width of [680, 390]) {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/?window=quick')
      await expect(page.getByPlaceholder('Rechercher un élément…')).toBeVisible()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow, `largeur ${width}`).toBeLessThanOrEqual(0)
    }
  })
})