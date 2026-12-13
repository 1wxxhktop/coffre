import { expect, test, chromium, type Frame, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * A17 — corpus de détection rejoué dans Chromium avec l'extension chargée.
 *
 * Échantillon documenté (16 cas) :
 * - 12 pages `login` du corpus JSDOM (e2e/corpus/pages), choisies pour
 *   couvrir autocomplete, libellés FR/EN, aria-label, placeholders, CSRF
 *   caché, leurre de recherche, shadow DOM ouvert, téléphone, mot de passe
 *   seul et première étape sans mot de passe ;
 * - 4 pages structurelles (e2e/corpus/browser-pages) : iframe de même
 *   origine, iframe d'une autre origine, formulaire injecté tardivement,
 *   formulaire masqué puis affiché.
 *
 * Pour chaque cas, le rejeu vérifie dans un vrai Chromium headless
 * (mise en page réelle) la valeur réellement reçue par la page après
 * remplissage depuis le menu contextuel de l'extension
 * (`RUN_CONTEXT_MENU`, même canal que le menu natif dans les tests
 * existants). La détection est en outre prouvée par le badge Coffre
 * dans le cadre concerné, sauf pour l'iframe d'une autre origine
 * (badge non exigible : le menu inline y est coupé pendant le cas),
 * où seule la valeur remplie — le content script du cadre redétecte
 * et remplit ses champs — fait foi. Pour le formulaire masqué puis
 * affiché, la détection est réarmée par le focus du champ après
 * affichage (l'observateur du produit suit les insertions de nœuds,
 * pas les attributs). Le taux obtenu est comparé au seuil de
 * e2e/corpus/baseline-browser.json, publié séparément du taux JSDOM dans
 * docs/QA-FINAL.md §7.
 *
 * Exclusions explicites de l'échantillon : les catégories signup/change
 * (générateur de mot de passe, pas un élément du coffre à remplir),
 * card/identity (éléments dédiés et confirmation explicite dans la surface
 * du menu, déjà couverts par le smoke de l'extension), les cas négatifs
 * (aucun remplissage à vérifier ; détection négative mesurée en JSDOM) et
 * les autres pages login non retenues. Le rejeu est headless partout,
 * CI comprise ; xvfb ne concerne que le job smoke séparé.
 */

const USERNAME = 'ada'
const PASSWORD = 's3cret!'
const MASTER_PASSWORD = 'phrase de passe de test solide'

interface BrowserCase {
  name: string
  url: string
  frame: 'top' | 'inner'
  item: 'A'
  expected: Record<string, string>
  hiddenThenShown?: boolean
  /** Badge exigé dans le cadre (non exigé pour l'iframe autre origine, voir le rejeu). */
  badge?: boolean
}

interface BaselineBrowser {
  schema: number
  cases: number
  overall: number
  threshold: number
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        throw new Error('Serveur de rejeu indisponible')
      }
      resolve(address.port)
    })
  })
}

async function readValues(frame: Frame | Page): Promise<Record<string, string>> {
  return frame.evaluate(() => {
    const values: Record<string, string> = {}
    const visit = (root: Document | ShadowRoot): void => {
      root
        .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-corpus-ref]')
        .forEach((element) => {
          const ref = element.getAttribute('data-corpus-ref')
          if (ref) values[ref] = element.value ?? ''
        })
      root.querySelectorAll('*').forEach((element) => {
        if (element.shadowRoot) visit(element.shadowRoot)
      })
    }
    visit(document)
    return values
  })
}

async function badgePresent(frame: Frame | Page): Promise<boolean> {
  return frame.evaluate(() =>
    Boolean(document.querySelector('[data-coffre-menu]')),
  )
}

test.describe('A17 — corpus rejoué dans Chromium avec l’extension', () => {
  test.skip(({ browserName }) => browserName !== 'chromium')

  test('échantillon navigateur : détection réelle et valeur reçue par la page', async () => {
    test.setTimeout(240_000)
    const APP_URL = `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT ?? 4173}`
    const corpusDir = join(process.cwd(), 'e2e', 'corpus')
    const baseline = JSON.parse(
      readFileSync(join(corpusDir, 'baseline-browser.json'), 'utf8'),
    ) as BaselineBrowser

    // Deux serveurs locaux : deux ports, donc deux origines distinctes pour
    // le cas iframe autre origine. Le second sert la même page intérieure.
    let originB = ''
    const serve = (request: IncomingMessage, response: ServerResponse): void => {
      const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
      let file: string | null = null
      if (path.startsWith('/corpus/')) {
        file = join(corpusDir, 'pages', basename(path))
      } else if (path.startsWith('/browser/')) {
        file = join(corpusDir, 'browser-pages', basename(path))
      }
      if (!file || !existsSync(file)) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        response.end('page de rejeu introuvable')
        return
      }
      let html = readFileSync(file, 'utf8')
      if (path.endsWith('iframe-cross-origin.html')) {
        html = html.replaceAll('__ORIGIN_B__', originB)
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      response.end(html)
    }
    const serverB = createServer(serve)
    const portB = await listen(serverB)
    originB = `http://127.0.0.1:${portB}`
    const serverA = createServer(serve)
    const portA = await listen(serverA)
    const originA = `http://127.0.0.1:${portA}`

    const workDir = mkdtempSync(join(tmpdir(), 'coffre-e2e-corpus-browser-'))
    const extensionPath = join(workDir, 'extension')
    let context!: Awaited<ReturnType<typeof chromium.launchPersistentContext>>

    try {
      execFileSync('bun', ['run', 'extension:build'], {
        cwd: process.cwd(),
        stdio: 'pipe',
      })
      cpSync(join(process.cwd(), 'dist-extension'), extensionPath, {
        recursive: true,
      })
      const manifestPath = join(extensionPath, 'manifest.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        host_permissions?: string[]
        permissions?: string[]
      }
      manifest.host_permissions = [
        ...new Set([
          ...(manifest.host_permissions ?? []),
          `${originA}/*`,
          `${originB}/*`,
          `${new URL(APP_URL).origin}/*`,
        ]),
      ]
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

      let extensionPage!: Page
      let itemIds!: Record<'A', string>
      const openSession = async (firstSetup: boolean): Promise<void> => {
      context = await chromium.launchPersistentContext(join(workDir, 'profile'), {
        channel: 'chromium',
        headless: true,
        locale: 'fr-FR',
        baseURL: APP_URL,
        args: [
          '--lang=fr-FR',
          `--disable-extensions-except=${extensionPath}`,
          `--load-extension=${extensionPath}`,
        ],
      })

      let [worker] = context.serviceWorkers()
      if (!worker) {
        worker = await context.waitForEvent('serviceworker', {
          timeout: 30_000,
        })
      }
      const extensionId = worker.url().split('/')[2]

      const app = await context.newPage()
      await app.goto(APP_URL)
      if (firstSetup) {
        await expect(
          app.getByRole('heading', { name: 'Créer votre coffre' }),
        ).toBeVisible()
        await app.getByLabel('Nom du coffre').fill('Personnel')
        await app.getByLabel('Mot de passe maître').fill(MASTER_PASSWORD)
        await app.getByLabel('Confirmer le mot de passe').fill(MASTER_PASSWORD)
        await app.getByRole('checkbox').check()
        await app.getByRole('button', { name: 'Créer mon coffre' }).click()
      } else {
        await expect(
          app.getByRole('heading', { name: 'Déverrouiller' }),
        ).toBeVisible()
        await app.getByLabel('Mot de passe', { exact: true }).fill(MASTER_PASSWORD)
        await app.getByRole('button', { name: 'Déverrouiller' }).click()
      }
      await expect(
        app.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }),
      ).toBeVisible({ timeout: 180_000 })

      // L'onglet Coffre passe en arrière-plan pendant le rejeu : on désactive
      // le verrouillage à la perte de visibilité pour garder le pont ouvert.
      await app.getByRole('button', { name: 'Réglages' }).first().click()
      const settings = app.getByRole('dialog')
      await settings
        .getByRole('checkbox', {
          name: /Verrouiller lorsque l’onglet passe en arrière-plan/,
        })
        .uncheck()
      await app.keyboard.press('Escape')

      const createLogin = async (title: string, site: string): Promise<void> => {
        await app.getByRole('button', { name: 'Nouvel élément' }).first().click()
        const dialog = app.getByRole('dialog')
        await dialog.getByLabel('Titre', { exact: true }).fill(title)
        await dialog.getByLabel('Identifiant', { exact: true }).fill(USERNAME)
        await dialog.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
        await dialog.getByPlaceholder('https://exemple.com').fill(site)
        await dialog.getByRole('button', { name: 'Enregistrer' }).click()
        await expect(app.getByRole('dialog')).toHaveCount(0)
        await app.keyboard.press('Escape')
      }
      // Un seul élément, sur l'origine parente de rejeu (voir le cas
      // iframe autre origine dans l'échantillon ci-dessous).
      if (firstSetup) {
        await createLogin('Corpus A17 Alpha', originA)
      }

      extensionPage = await context.newPage()
      await extensionPage.goto(`chrome-extension://${extensionId}/options.html`)
      await extensionPage.evaluate(
        (url) => chrome.storage.local.set({ appUrl: url }),
        APP_URL,
      )
      const status = (await extensionPage.evaluate(() =>
        chrome.runtime.sendMessage({ type: 'GET_STATUS' }),
      )) as { paired?: boolean; unlocked?: boolean }
      if (!(status.paired && status.unlocked)) {
        const webPairPromise = extensionPage.evaluate(() =>
          chrome.runtime.sendMessage({ type: 'WEB_PAIR' }),
        )
        await app
          .getByRole('button', { name: 'Autoriser l’extension' })
          .click({ timeout: 30_000 })
        expect(await webPairPromise).toMatchObject({ ok: true })
      }

      const findItemId = async (
        title: string,
        site: string,
        exclude: ReadonlySet<string>,
      ): Promise<string> => {
        const searchItems = async (query: string) =>
          ((await extensionPage.evaluate(
            (value) => chrome.runtime.sendMessage({ type: 'SEARCH', query: value }),
            query,
          )) as {
            items?: Array<{
              id: string
              title?: string
              host?: string
              urls?: string[]
            }>
          }).items ?? []
        // Le pont Web peut encore être en train d'être recréé après
        // l'appairage ou le déverrouillage : la recherche est répétée.
        let candidates: Awaited<ReturnType<typeof searchItems>> = []
        for (let attempt = 0; attempt < 20 && candidates.length === 0; attempt += 1) {
          candidates = [
            ...(await searchItems(site)),
            ...(await searchItems(title)),
          ].filter(
            (item, index, all) =>
              !exclude.has(item.id) &&
              all.findIndex((other) => other.id === item.id) === index,
          )
          if (candidates.length === 0) {
            await new Promise((resolve) => setTimeout(resolve, 1_000))
          }
        }
        const match =
          candidates.find(
            (item) =>
              (item.host ?? '').includes(site) ||
              (item.urls ?? []).some((url) => url.startsWith(site)),
          ) ??
          candidates.find((item) => item.title === title) ??
          candidates[0]
        if (!match) {
          console.log(
            `[A17] recherche ${title} (${site}) : ${JSON.stringify(candidates)}`,
          )
          throw new Error(`élément de rejeu introuvable : ${title}`)
        }
        return match.id
      }
      itemIds = { A: await findItemId('Corpus A17 Alpha', originA, new Set()) }
      }
      // Le contexte est relancé entre les cas corpus et les cas structurels :
      // après une douzaine de pages avec content script injecté, le Chromium
      // headless fermait le contexte en plein rejeu (constaté en A17 sur la
      // machine de développement ; la CI xvfb reste l'autorité).
      await openSession(true)

      const corpusCase = (
        name: string,
        expected: Record<string, string>,
      ): BrowserCase => ({
        name,
        url: `${originA}/corpus/${name}.html`,
        frame: 'top',
        item: 'A',
        expected,
      })
      const cases: BrowserCase[] = [
        corpusCase('login-autocomplete-basic', {
          email: USERNAME,
          password: PASSWORD,
        }),
        corpusCase('login-labels-fr', {
          identifiant: USERNAME,
          mdp: PASSWORD,
        }),
        corpusCase('login-generic-inputs', { a: USERNAME, b: PASSWORD }),
        corpusCase('login-aria-label', { u: USERNAME, p: PASSWORD }),
        corpusCase('login-hidden-csrf', {
          account: USERNAME,
          secret: PASSWORD,
        }),
        corpusCase('login-search-decoy', {
          login: USERNAME,
          password: PASSWORD,
          search: '',
        }),
        corpusCase('login-open-shadow', {
          email: USERNAME,
          password: PASSWORD,
          trap: '',
        }),
        corpusCase('login-remember-me', { user: USERNAME, pass: PASSWORD }),
        corpusCase('login-phone', {
          telephone: USERNAME,
          secret: PASSWORD,
        }),
        corpusCase('login-password-only', { pass: PASSWORD }),
        corpusCase('login-first-step', { email: USERNAME }),
        corpusCase('login-placeholders-en', {
          'field-1': USERNAME,
          'field-2': PASSWORD,
        }),
        {
          name: 'browser/iframe-same-origin',
          url: `${originA}/browser/iframe-same-origin.html`,
          frame: 'inner',
          item: 'A',
          expected: { 'inner-user': USERNAME, 'inner-pass': PASSWORD },
        },
        {
          name: 'browser/iframe-cross-origin',
          url: `${originA}/browser/iframe-cross-origin.html`,
          frame: 'inner',
          // Le canal de test RUN_CONTEXT_MENU ne transmet pas frameUrl :
          // la vérification de service se fait sur l'origine parente. Le
          // remplissage part donc avec l'élément du site parent ; c'est le
          // content script du cadre autre origine qui reçoit les valeurs
          // et remplit ses champs (vérifié par la valeur reçue).
          item: 'A',
          expected: { 'inner-user': USERNAME, 'inner-pass': PASSWORD },
          badge: false,
        },
        {
          name: 'browser/late-form',
          url: `${originA}/browser/late-form.html`,
          frame: 'top',
          item: 'A',
          expected: { 'late-user': USERNAME, 'late-pass': PASSWORD },
        },
        {
          name: 'browser/hidden-then-shown',
          url: `${originA}/browser/hidden-then-shown.html`,
          frame: 'top',
          item: 'A',
          expected: { 'shown-user': USERNAME, 'shown-pass': PASSWORD },
          hiddenThenShown: true,
        },
      ]
      expect(baseline.cases).toBe(cases.length)

      const findTabId = async (topUrl: string): Promise<number> => {
        const tabId = (await extensionPage.evaluate(async (prefix) => {
          const tabs = await chrome.tabs.query({})
          return tabs.find((tab) => tab.url?.startsWith(prefix))?.id ?? null
        }, topUrl)) as number | null
        if (!tabId) throw new Error(`onglet de rejeu introuvable : ${topUrl}`)
        return tabId
      }

      const outcomes: Array<{ name: string; problems: string[] }> = []
      console.log('[A17] setup prêt, début des cas')
      for (const [caseIndex, browserCase] of cases.entries()) {
        if (caseIndex === 12) {
          await context?.close()
          await openSession(false)
        }
        console.log(`[A17] cas ${browserCase.name}`)
        const problems: string[] = []
        const page = await context.newPage()
        try {
          if (browserCase.badge === false) {
            // L'iframe d'extension du badge, créée dans une iframe d'autre
            // origine, fait fermer le contexte Chromium headless local
            // pendant le rejeu (constaté en A17 ; la CI xvfb reste
            // l'autorité). Le menu inline est coupé le temps de ce cas :
            // détection et valeur reçue restent prouvées par le
            // remplissage du content script, relu par scripting.
            await extensionPage.evaluate(() =>
              chrome.storage.local.set({ inlineMenu: false }),
            )
          }
          await page.goto(browserCase.url, {
            waitUntil: 'domcontentloaded',
            timeout: 60_000,
          })
          const tabId = await findTabId(browserCase.url)
          await extensionPage.evaluate(
            async (id) => {
              await chrome.scripting.executeScript({
                target: { tabId: id, allFrames: true },
                files: ['content.js'],
              })
            },
            tabId,
          )

          if (browserCase.hiddenThenShown) {
            await page.waitForTimeout(600)
            if (await badgePresent(page.mainFrame())) {
              problems.push('badge présent alors que le formulaire est masqué')
            }
            await expect(
              page.locator('[data-corpus-ref="shown-user"]'),
            ).toBeVisible({ timeout: 15_000 })
            await page.locator('[data-corpus-ref="shown-user"]').focus()
          }

          let frameId = 0
          if (browserCase.frame === 'inner') {
            await expect
              .poll(
                () =>
                  page
                    .frames()
                    .find((candidate) =>
                      candidate.url().endsWith('/browser/iframe-inner.html'),
                    )?.url() ?? null,
                { timeout: 15_000 },
              )
              .toContain('/browser/iframe-inner.html')
            const frameUrls = (await extensionPage.evaluate(async (id) => {
              const results = await chrome.scripting.executeScript({
                target: { tabId: id, allFrames: true },
                func: () => location.href,
              })
              return results.map((result) => ({
                frameId: result.frameId,
                url: result.result as string,
              }))
            }, tabId)) as Array<{ frameId: number; url: string }>
            const found = frameUrls.find((entry) =>
              entry.url.endsWith('/browser/iframe-inner.html'),
            )
            if (!found) throw new Error('frameId de l’iframe introuvable')
            frameId = found.frameId
          }

          // Détection réelle dans Chromium : le content script pose son
          // badge dans le document du cadre concerné (mise en page réelle,
          // contrairement à JSDOM). Pour une iframe, la lecture passe par
          // scripting.executeScript de l'extension plutôt que par
          // l'évaluation Playwright du cadre (autre origine incluse),
          // même canal que le remplissage lui-même.
          const badgeInFrame = async (): Promise<boolean> => {
            if (browserCase.frame === 'top') {
              return badgePresent(page.mainFrame())
            }
            const results = (await extensionPage.evaluate(
              async ({ targetTabId, targetFrameId }) =>
                chrome.scripting.executeScript({
                  target: { tabId: targetTabId, frameIds: [targetFrameId] },
                  func: () =>
                    Boolean(document.querySelector('[data-coffre-menu]')),
                }),
              { targetTabId: tabId, targetFrameId: frameId },
            )) as Array<{ result?: unknown }>
            return results[0]?.result === true
          }
          if (browserCase.badge === false) {
            console.log(
              `[A17] badge non exigé pour ${browserCase.name} (constat après remplissage ci-dessous)`,
            )
          } else {
            try {
              await expect
                .poll(badgeInFrame, { timeout: 30_000, intervals: [500] })
                .toBe(true)
            } catch {
              problems.push('badge absent dans le cadre concerné')
            }
          }

          await extensionPage.evaluate(
            ({ menuItemId, targetTabId, targetFrameId }) =>
              chrome.runtime.sendMessage({
                type: 'RUN_CONTEXT_MENU',
                menuItemId,
                tabId: targetTabId,
                frameId: targetFrameId,
              }),
            {
              menuItemId: `fill-login:${itemIds[browserCase.item]}`,
              targetTabId: tabId,
              targetFrameId: frameId,
            },
          )

          // Valeur réellement reçue par la page, pas seulement la détection.
          const expected = browserCase.expected
          const valuesInFrame = async (): Promise<Record<string, string>> => {
            if (browserCase.frame === 'top') return readValues(page)
            const results = (await extensionPage.evaluate(
              async ({ targetTabId, targetFrameId }) =>
                chrome.scripting.executeScript({
                  target: { tabId: targetTabId, frameIds: [targetFrameId] },
                  func: () => {
                    const values: Record<string, string> = {}
                    const visit = (root: Document | ShadowRoot): void => {
                      root
                        .querySelectorAll<HTMLInputElement>(
                          '[data-corpus-ref]',
                        )
                        .forEach((element) => {
                          const ref = element.getAttribute('data-corpus-ref')
                          if (ref) values[ref] = element.value ?? ''
                        })
                      root.querySelectorAll('*').forEach((element) => {
                        if (element.shadowRoot) visit(element.shadowRoot)
                      })
                    }
                    visit(document)
                    return values
                  },
                }),
              { targetTabId: tabId, targetFrameId: frameId },
            )) as Array<{ result?: unknown }>
            return (results[0]?.result as Record<string, string>) ?? {}
          }
          await expect
            .poll(
              async () => {
                const values = await valuesInFrame()
                return Object.entries(expected).every(
                  ([ref, value]) => values[ref] === value,
                )
              },
              { timeout: 30_000, intervals: [500] },
            )
            .toBe(true)
          const loggedValues = await valuesInFrame()
          console.log(
            `[A17] constat ${browserCase.name} badge=${browserCase.badge === false ? 'non exigé' : await badgeInFrame()} valeurs=${JSON.stringify(
              Object.fromEntries(
                Object.entries(loggedValues).map(([ref, value]) => [
                  ref,
                  value === PASSWORD ? '[masqué]' : value,
                ]),
              ),
            )}`,
          )
        } catch (error) {
          problems.push(
            error instanceof Error ? error.message : 'échec de rejeu',
          )
        } finally {
          if (browserCase.badge === false) {
            await extensionPage
              .evaluate(() => chrome.storage.local.set({ inlineMenu: true }))
              .catch(() => undefined)
          }
          await page.close().catch(() => undefined)
          console.log(
            `[A17] fin ${browserCase.name} : ${problems.length === 0 ? 'ok' : problems.join(' ; ')}`,
          )
          outcomes.push({ name: browserCase.name, problems })
        }
      }

      const failed = outcomes.filter((outcome) => outcome.problems.length > 0)
      const passed = outcomes.length - failed.length
      const rate = passed / outcomes.length
      console.log(
        `[A17] rejeu navigateur Chromium : ${passed}/${outcomes.length} (${(rate * 100).toFixed(1)} %) — seuil baseline-browser ${baseline.threshold * 100} %`,
      )
      for (const outcome of failed) {
        console.log(
          `[A17] échec ${outcome.name} : ${outcome.problems.join(' ; ')}`,
        )
      }
      expect(
        rate,
        `${failed.length} cas navigateur en échec :\n${failed
          .map((outcome) => `- ${outcome.name} : ${outcome.problems.join(' ; ')}`)
          .join('\n')}`,
      ).toBeGreaterThanOrEqual(baseline.threshold - 1e-9)
    } finally {
      await context?.close()
      await new Promise<void>((resolve) => serverA.close(() => resolve()))
      await new Promise<void>((resolve) => serverB.close(() => resolve()))
      rmSync(workDir, { recursive: true, force: true })
    }
  })
})