/**
 * Test manuel de l’extension navigateur.
 *
 * Prérequis :
 *   bun run extension:build
 *   bunx vite --host 127.0.0.1 --port 1420 --strictPort
 *   un formulaire de connexion sur http://127.0.0.1:8099/
 *
 * Lance un Chromium visible avec l’extension, crée un coffre, puis vérifie la
 * recherche, la récupération, le remplissage et le cycle passkey complet
 * (attestation et signature vérifiées avec les primitives Node).
 */
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import {
  createHash,
  createPublicKey,
  verify as verifySignature,
} from 'node:crypto'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { decodeCbor } from '../src/lib/cbor.ts'

const APP_URL = process.env.COFFRE_APP_URL ?? 'http://127.0.0.1:1420'
const TARGET_URL = process.env.COFFRE_TARGET_URL ?? 'http://127.0.0.1:8099'
const PASSWORD = 'phrase de passe de test solide'

function publicKeyFromCose(value) {
  const cose = decodeCbor(Buffer.from(value, 'base64url'))
  assert.ok(cose instanceof Map, 'COSE ES256 attendu')
  const x = Buffer.from(cose.get(-2)).toString('base64url')
  const y = Buffer.from(cose.get(-3)).toString('base64url')
  return createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x, y },
    format: 'jwk',
  })
}

function authenticatorData(value, host) {
  const data = Buffer.from(value, 'base64url')
  const expected = createHash('sha256').update(host).digest()
  assert.deepEqual(data.subarray(0, 32), expected, 'hash du RP ID')
  return data
}

function verifyRegistration(created, host) {
  const attestation = decodeCbor(
    Buffer.from(created.attestationObject, 'base64url'),
  )
  assert.equal(attestation.get('fmt'), 'none')
  const data = Buffer.from(attestation.get('authData'))
  assert.deepEqual(
    data.subarray(0, 32),
    createHash('sha256').update(host).digest(),
    'hash du RP ID dans l’attestation',
  )
  assert.equal(data[32] & 0x41, 0x41, 'drapeaux UP et AT')
  let offset = 37 + 16
  const length = data.readUInt16BE(offset)
  const credentialId = data
    .subarray(offset + 2, offset + 2 + length)
    .toString('base64url')
  assert.equal(credentialId, created.id)
  assert.deepEqual(
    data.subarray(offset + 2 + length),
    Buffer.from(created.publicKeyCose, 'base64url'),
    'clé publique COSE intégrée',
  )
}

function verifyAssertion(created, assertion, host) {
  const data = authenticatorData(assertion.authData, host)
  const clientHash = createHash('sha256')
    .update(Buffer.from(assertion.clientDataJSON, 'base64url'))
    .digest()
  assert.equal(
    verifySignature(
      'sha256',
      Buffer.concat([data, clientHash]),
      publicKeyFromCose(created.publicKeyCose),
      Buffer.from(assertion.signatureData, 'base64url'),
    ),
    true,
    'signature ECDSA vérifiée par un vérificateur serveur',
  )
}

const extensionSource = join(process.cwd(), 'dist-extension')
const workDir = mkdtempSync(join(tmpdir(), 'coffre-ext-'))
const extensionPath = join(workDir, 'extension')
cpSync(extensionSource, extensionPath, { recursive: true })

const targetOrigin = new URL(TARGET_URL).origin
const manifestPath = join(extensionPath, 'manifest.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
for (const origin of [targetOrigin, 'http://localhost:8099', 'http://127.0.0.1:8099']) {
  const pattern = `${origin}/*`
  if (!manifest.host_permissions.includes(pattern)) {
    manifest.host_permissions.push(pattern)
  }
}
// Le smoke vérifie les scripts dynamiques de bout en bout : on accorde les
// hôtes comme le ferait le bouton d’activation du popup.
for (const pattern of ['http://*/*', 'https://*/*']) {
  if (!manifest.host_permissions.includes(pattern)) {
    manifest.host_permissions.push(pattern)
  }
}
// Le smoke tourne sur le profil du développeur : retirer `nativeMessaging`
// évite de démarrer une vraie application desktop installée. Le relais natif a
// son propre smoke (`bridge:smoke`).
manifest.permissions = manifest.permissions.filter(
  (permission) => permission !== 'nativeMessaging',
)
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

const context = await chromium.launchPersistentContext(join(workDir, 'profile'), {
  headless: false,
  args: [
    `--disable-extensions-except=${extensionPath}`,
    `--load-extension=${extensionPath}`,
  ],
  viewport: { width: 1280, height: 900 },
})

try {
  let [worker] = context.serviceWorkers()
  if (!worker) worker = await context.waitForEvent('serviceworker')
  const extensionId = worker.url().split('/')[2]
  // Q13 : attendre un état observable plutôt qu’une pause fixe. La lecture
  // est répétée jusqu’au délai ; l’échec cite la dernière valeur vue.
  const until = async (read, ok, label, timeout = 10_000) => {
    const deadline = Date.now() + timeout
    for (;;) {
      const value = await read()
      if (ok(value)) return value
      if (Date.now() > deadline) {
        assert.fail(
          `${label} : délai de ${timeout} ms dépassé (dernière valeur : ${String(
            JSON.stringify(value),
          ).slice(0, 300)})`,
        )
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
  // Attente dans une page d’extension (popup, menu) : en cas d’échec, le
  // message ou l’état affiché dit si la liste est vide ou si une erreur est
  // survenue, au lieu d’un simple dépassement de délai.
  const surfaceWait = async (page, waiting, label) => {
    try {
      await waiting()
    } catch (error) {
      const shown = await page
        .evaluate(() =>
          ['#message', '#state-title', '#state-text', '#status-text']
            .map((sel) => document.querySelector(sel))
            .filter((el) => el && !el.hidden && el.textContent?.trim())
            .map((el) => el.textContent.trim())
            .join(' | '),
        )
        .catch(() => '')
      assert.fail(
        `${label} : ${String(error?.message ?? error).split('\n')[0]} (affiché : « ${shown} »)`,
      )
    }
  }

  const app = await context.newPage()
  await app.goto(APP_URL)
  await app.getByLabel('Nom du coffre').fill('Personnel')
  await app.getByLabel('Mot de passe maître').fill(PASSWORD)
  await app.getByLabel('Confirmer le mot de passe').fill(PASSWORD)
  await app.getByRole('checkbox').check()
  await app.getByRole('button', { name: 'Créer mon coffre' }).click()
  await app
    .getByRole('button', { name: 'Nouvel élément' })
    .first()
    .waitFor({ timeout: 45_000 })
  await app.getByRole('button', { name: 'Tous les éléments' }).first().click()

  await app.getByRole('button', { name: 'Nouvel élément' }).first().click()
  const form = app.getByRole('dialog')
  await form.getByLabel('Titre', { exact: true }).fill('Example')
  await form.getByLabel('Identifiant', { exact: true }).fill('ada')
  await form.getByLabel('Mot de passe', { exact: true }).fill('s3cret!')
  // U16 : la 2FA vit sous « Plus d'options » dans le formulaire.
  await form.getByRole('button', { name: 'Plus d\u2019options' }).click()
  await form
    .getByLabel(/Clé TOTP/)
    .fill('otpauth://totp/Coffre:ada?secret=JBSWY3DPEHPK3PXP&issuer=Coffre')
  await form.getByPlaceholder('https://exemple.com').fill(TARGET_URL)
  await form.getByRole('button', { name: 'Enregistrer' }).click()
  await app
    .locator('.item-panel')
    .getByRole('heading', { name: 'Example' })
    .waitFor()
  await app.keyboard.press('Escape')

  const target = await context.newPage()
  await target.goto(TARGET_URL)
  await target.evaluate(() => {
    window.__coffreSubmitCount = 0
    document.querySelector('form')?.addEventListener(
      'submit',
      (event) => {
        window.__coffreSubmitCount += 1
        event.preventDefault()
      },
      { once: true },
    )
  })

  const extensionPage = await context.newPage()
  await extensionPage.goto(`chrome-extension://${extensionId}/popup.html`)
  await extensionPage.evaluate(
    (appUrl) => chrome.storage.local.set({ appUrl }),
    APP_URL,
  )
  await target.bringToFront()

  // P20 : le mode Web appairé exige une autorisation explicite dans l’onglet
  // Coffre. La demande part, le code s’affiche des deux côtés, l’application
  // autorise ; le service worker ne sert alors que des opérations prouvées.
  const webPairPromise = extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'WEB_PAIR' }),
  )
  await app.getByRole('button', { name: 'Autoriser l’extension' }).click()
  assert.equal((await webPairPromise).ok, true)

  const status = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'GET_STATUS' }),
  )
  assert.equal(status.appOpen, true)
  assert.equal(status.unlocked, true)
  assert.equal(status.siteAccess, true)

  const panelApi = await extensionPage.evaluate(() =>
    Boolean(chrome.sidePanel?.open),
  )
  if (panelApi) {
    assert.equal(await extensionPage.locator('#panel').isVisible(), true)
  }
  const panelPage = await context.newPage()
  await panelPage.goto(`chrome-extension://${extensionId}/popup.html?panel=1`)
  assert.equal(
    await panelPage.evaluate(() =>
      document.body.classList.contains('side-panel'),
    ),
    true,
  )
  assert.equal(await panelPage.locator('#panel').isVisible(), false)
  await panelPage.close()
  await extensionPage.bringToFront()

  const unlockRequest = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'UNLOCK_REQUEST' }),
  )
  assert.equal(unlockRequest.ok, true)
  assert.equal(unlockRequest.mode, 'tab')

  const host = new URL(TARGET_URL).hostname

  assert.ok(Number.isInteger(status.tabId))
  const loginState = async (username, password) =>
    extensionPage.evaluate(
      async ({ tabId, host, username, password }) => {
        const [result] = await chrome.scripting.executeScript({
          target: { tabId },
          world: 'MAIN',
          func: async (values) => {
            const bridge = window.__coffreExtension
            if (!bridge?.checkLogin) return null
            // P20 : même en appel direct, la passerelle appairée exige la
            // preuve fraîche que le service worker obtiendrait pour l’opération.
            await bridge.proveChallenge?.('defi-frais-smoke-p20-0123456789ab', 'checkLogin')
            return bridge.checkLogin(values)
          },
          args: [{ host, username, password }],
        })
        return result?.result
      },
      // Comme l’extension, la vérification transmet l’origine de la page
      // (schéma et port compris) : l’élément de test est enregistré avec son port.
      { tabId: status.tabId, host: new URL(TARGET_URL).origin, username, password },
    )

  assert.equal(await loginState('ada', 's3cret!'), 'same')
  assert.equal(await loginState('ada', 'autre-mot-de-passe'), 'different')
  assert.equal(await loginState('inconnu', 's3cret!'), 'missing')

  const search = await extensionPage.evaluate(
    (query) => chrome.runtime.sendMessage({ type: 'SEARCH', query }),
    host,
  )
  assert.equal(search.items?.length, 1)
  const itemId = search.items[0].id

  const tabs = await extensionPage.evaluate(() => chrome.tabs.query({}))
  const targetTab = tabs.find((tab) => tab.url?.startsWith(TARGET_URL))
  assert.ok(targetTab?.id)

  const fill = await extensionPage.evaluate(
    ({ id, tabId }) => chrome.runtime.sendMessage({ type: 'FILL', itemId: id, tabId }),
    { id: itemId, tabId: targetTab.id },
  )
  assert.equal(fill.ok, true)
  await new Promise((resolve) => setTimeout(resolve, 600))
  // Par défaut, le formulaire n’est pas soumis : l’utilisateur vérifie le compte.
  assert.equal(await target.evaluate(() => window.__coffreSubmitCount), 0)

  await extensionPage.evaluate(() =>
    chrome.storage.local.set({ autoSubmitLogin: true }),
  )
  const fillAndSubmit = await extensionPage.evaluate(
    ({ id, tabId }) => chrome.runtime.sendMessage({ type: 'FILL', itemId: id, tabId }),
    { id: itemId, tabId: targetTab.id },
  )
  assert.equal(fillAndSubmit.ok, true)
  await until(
    () => target.evaluate(() => window.__coffreSubmitCount),
    (count) => count === 1,
    'E4 : soumission après remplissage',
  )
  // Aucune seconde soumission ne doit suivre.
  await new Promise((resolve) => setTimeout(resolve, 300))
  assert.equal(await target.evaluate(() => window.__coffreSubmitCount), 1)
  await extensionPage.evaluate(() =>
    chrome.storage.local.set({ autoSubmitLogin: false }),
  )

  const values = await target.evaluate(() => ({
    username: document.querySelector('#username').value,
    password: document.querySelector('#password').value,
  }))
  assert.equal(values.username, 'ada')
  assert.equal(values.password, 's3cret!')

  // A08 : remplissage réel, en navigateur réel, sur une page dont le
  // formulaire vit dans un shadow root ouvert. Deux chemins sont exercés
  // sur la même page : d'abord le remplissage depuis le popup (message
  // FILL, le même canal runtime que le bouton de la popup, voir
  // extension/popup.ts fillEntry ; il passe par injectCredentials dans
  // extension/background.ts), puis le menu contextuel (segment E4), qui
  // passe par la détection du content script (extension/detect.ts).
  // Le document léger ne contient aucun champ : seules les valeurs dans
  // le shadow root prouvent que chaque chemin le traverse. Les shadow
  // roots fermés restent exclus des deux côtés.
  const shadowPage = await context.newPage()
  await shadowPage.goto(new URL('/shadow-login', TARGET_URL).toString())
  await shadowPage.waitForFunction(() =>
    Boolean(
      document
        .querySelector('#shadow-login-host')
        ?.shadowRoot?.querySelector('#password'),
    ),
  )
  assert.equal(
    await shadowPage.evaluate(() => document.querySelector('#password')),
    null,
  )
  const shadowTabs = await extensionPage.evaluate(() => chrome.tabs.query({}))
  const shadowTab = shadowTabs.find((tab) =>
    tab.url?.includes('/shadow-login'),
  )
  assert.ok(shadowTab?.id)
  // A08-FIX : chemin popup (FILL -> fill() -> injectCredentials). Avant le
  // correctif, la fonction injectée ne lisait que le DOM léger et rendait
  // filled=0 (no-fields) sur cette page malgré la détection profonde.
  const shadowPopupFill = await extensionPage.evaluate(
    ({ tabId, itemId }) =>
      chrome.runtime.sendMessage({ type: 'FILL', itemId, tabId }),
    { tabId: shadowTab.id, itemId },
  )
  assert.equal(
    shadowPopupFill.ok,
    true,
    `remplissage shadow popup A08 refusé : ${JSON.stringify(shadowPopupFill)}`,
  )
  await shadowPage.waitForFunction(
    () => {
      const root = document.querySelector('#shadow-login-host')?.shadowRoot
      return (
        root?.querySelector('#username')?.value === 'ada' &&
        root?.querySelector('#password')?.value === 's3cret!'
      )
    },
    null,
    { timeout: 10_000 },
  )
  const shadowPopupValues = await shadowPage.evaluate(() => {
    const root = document.querySelector('#shadow-login-host')?.shadowRoot
    return {
      username: root?.querySelector('#username')?.value ?? null,
      password: root?.querySelector('#password')?.value ?? null,
    }
  })
  assert.deepEqual(shadowPopupValues, { username: 'ada', password: 's3cret!' })
  // On vide les champs pour que le segment menu contextuel ci-dessous
  // prouve à son tour un remplissage complet depuis l'état vide.
  await shadowPage.evaluate(() => {
    const root = document.querySelector('#shadow-login-host')?.shadowRoot
    const username = root?.querySelector('#username')
    const password = root?.querySelector('#password')
    if (username) username.value = ''
    if (password) password.value = ''
  })
  const shadowFill = await extensionPage.evaluate(
    ({ tabId, itemId }) =>
      chrome.runtime.sendMessage({
        type: 'RUN_CONTEXT_MENU',
        menuItemId: `fill-login:${itemId}`,
        tabId,
        frameId: 0,
      }),
    { tabId: shadowTab.id, itemId },
  )
  assert.equal(
    shadowFill.ok,
    true,
    `remplissage shadow A08 refusé : ${JSON.stringify(shadowFill)}`,
  )
  await shadowPage.waitForFunction(
    () => {
      const root = document.querySelector('#shadow-login-host')?.shadowRoot
      return (
        root?.querySelector('#username')?.value === 'ada' &&
        root?.querySelector('#password')?.value === 's3cret!'
      )
    },
    null,
    { timeout: 10_000 },
  )
  const shadowValues = await shadowPage.evaluate(() => {
    const root = document.querySelector('#shadow-login-host')?.shadowRoot
    return {
      username: root?.querySelector('#username')?.value ?? null,
      password: root?.querySelector('#password')?.value ?? null,
    }
  })
  assert.deepEqual(shadowValues, { username: 'ada', password: 's3cret!' })
  await shadowPage.close()
  await target.bringToFront()

  // A08NAV2 : shadow root ouvert imbriqué dans un shadow root ouvert
  // (page /shadow-login-nested, servie directement par la cible de
  // smoke). Le remplissage au chargement exige HTTPS, donc ce segment
  // emprunte le chemin le plus simple ici : le menu contextuel, comme
  // le segment shadow ci-dessus (détection extension/detect.ts puis
  // remplissage du content script). Ni le document léger ni la racine
  // externe ne contiennent les champs : seules les valeurs dans la
  // racine interne prouvent que la traversée descend au deuxième niveau.
  const shadowNestedPage = await context.newPage()
  await shadowNestedPage.goto(
    new URL('/shadow-login-nested', TARGET_URL).toString(),
  )
  await shadowNestedPage.waitForFunction(() => {
    const outerRoot = document.querySelector(
      '#shadow-login-nested-host',
    )?.shadowRoot
    const innerRoot = outerRoot?.querySelector(
      '#shadow-login-inner-host',
    )?.shadowRoot
    return Boolean(innerRoot?.querySelector('#password'))
  })
  assert.equal(
    await shadowNestedPage.evaluate(() => document.querySelector('#password')),
    null,
  )
  assert.equal(
    await shadowNestedPage.evaluate(() => {
      const outerRoot = document.querySelector(
        '#shadow-login-nested-host',
      )?.shadowRoot
      return outerRoot?.querySelector('#password') ?? null
    }),
    null,
  )
  const shadowNestedTabs = await extensionPage.evaluate(() =>
    chrome.tabs.query({}),
  )
  const shadowNestedTab = shadowNestedTabs.find((tab) =>
    tab.url?.includes('/shadow-login-nested'),
  )
  assert.ok(shadowNestedTab?.id)
  const shadowNestedFill = await extensionPage.evaluate(
    ({ tabId, itemId }) =>
      chrome.runtime.sendMessage({
        type: 'RUN_CONTEXT_MENU',
        menuItemId: `fill-login:${itemId}`,
        tabId,
        frameId: 0,
      }),
    { tabId: shadowNestedTab.id, itemId },
  )
  assert.equal(
    shadowNestedFill.ok,
    true,
    `remplissage shadow imbriqué A08NAV2 refusé : ${JSON.stringify(shadowNestedFill)}`,
  )
  await shadowNestedPage.waitForFunction(
    () => {
      const outerRoot = document.querySelector(
        '#shadow-login-nested-host',
      )?.shadowRoot
      const innerRoot = outerRoot?.querySelector(
        '#shadow-login-inner-host',
      )?.shadowRoot
      return (
        innerRoot?.querySelector('#username')?.value === 'ada' &&
        innerRoot?.querySelector('#password')?.value === 's3cret!'
      )
    },
    null,
    { timeout: 10_000 },
  )
  const shadowNestedValues = await shadowNestedPage.evaluate(() => {
    const outerRoot = document.querySelector(
      '#shadow-login-nested-host',
    )?.shadowRoot
    const innerRoot = outerRoot?.querySelector(
      '#shadow-login-inner-host',
    )?.shadowRoot
    return {
      username: innerRoot?.querySelector('#username')?.value ?? null,
      password: innerRoot?.querySelector('#password')?.value ?? null,
    }
  })
  assert.deepEqual(shadowNestedValues, { username: 'ada', password: 's3cret!' })
  await shadowNestedPage.close()
  await target.bringToFront()

  // Comme la popup et le menu, la demande de détails transmet l’URL de la page.
  const details = await extensionPage.evaluate(
    ({ id, host, url }) =>
      chrome.runtime.sendMessage({ type: 'DETAILS', itemId: id, host, url }),
    { id: itemId, host, url: TARGET_URL },
  )
  assert.equal(details.details?.username, 'ada')
  assert.equal(details.details?.password, 's3cret!')

  const deniedDetails = await extensionPage.evaluate(
    ({ id }) =>
      chrome.runtime.sendMessage({
        type: 'DETAILS',
        itemId: id,
        host: 'evil.example',
      }),
    { id: itemId },
  )
  assert.equal(deniedDetails.details, undefined)
  assert.ok(deniedDetails.error)

  // Une soumission avec les mêmes identifiants ne doit pas demander de les
  // enregistrer à nouveau ; un mot de passe différent doit proposer une mise à jour.
  await extensionPage.evaluate(async (tabId) => {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['content.js'],
    })
  }, targetTab.id)
  await target.evaluate(() => {
    document
      .querySelector('form')
      ?.addEventListener('submit', (event) => event.preventDefault(), {
        once: true,
      })
  })
  await target.getByRole('button', { name: 'Connexion' }).click()
  await new Promise((resolve) => setTimeout(resolve, 1000))
  const samePending = await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    targetTab.id,
  )
  assert.equal(samePending.pending, null)

  await target.locator('#password').fill('nouveau-secret!')
  await target.evaluate(() => {
    document
      .querySelector('form')
      ?.addEventListener('submit', (event) => event.preventDefault(), {
        once: true,
      })
  })
  await target.getByRole('button', { name: 'Connexion' }).click()
  const updatePending = await until(
    () =>
      extensionPage.evaluate(
        (tabId) =>
          chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
        targetTab.id,
      ),
    (value) => value?.pending?.update === true,
    'E1 : proposition de mise à jour',
  )
  assert.equal(updatePending.pending?.update, true)
  assert.equal(updatePending.pending?.username, 'ada')

  // E0 : la proposition vit dans storage.session, pas dans storage.local.
  const storedPending = await extensionPage.evaluate(async () => {
    const key = 'coffre.pendingSaves.v1'
    const values = await chrome.storage.session.get(key)
    return values[key]
  })
  assert.equal(storedPending?.[0]?.password, 'nouveau-secret!')
  const localStorageDump = await extensionPage.evaluate(() =>
    chrome.storage.local.get(null),
  )
  assert.equal(JSON.stringify(localStorageDump).includes('nouveau-secret!'), false)
  assert.equal(
    Object.keys(localStorageDump).some((key) => key.includes('pending')),
    false,
  )

  const contentSessionAccess = await extensionPage.evaluate(async (tabId) => {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      func: async () => {
        try {
          await chrome.storage.session.get(null)
          return 'readable'
        } catch {
          return 'blocked'
        }
      },
    })
    return result?.result
  }, targetTab.id)
  assert.equal(contentSessionAccess, 'blocked')

  // Simule l’arrêt du service worker par le navigateur, puis vérifie que la
  // proposition est toujours disponible au réveil.
  const cdp = await context.newCDPSession(extensionPage)
  const versions = new Map()
  cdp.on('ServiceWorker.workerVersionUpdated', ({ versions: entries }) => {
    for (const entry of entries) versions.set(entry.versionId, entry)
  })
  await cdp.send('ServiceWorker.enable')
  await new Promise((resolve) => setTimeout(resolve, 500))
  const running = [...versions.values()].find(
    (entry) => entry.runningStatus === 'running',
  )
  assert.ok(running, 'service worker de l’extension introuvable')
  await cdp.send('ServiceWorker.stopWorker', { versionId: running.versionId })
  await cdp.detach()

  // Le message réveille le service worker ; on relit jusqu’à sa réponse.
  const afterRestart = await until(
    () =>
      extensionPage
        .evaluate(
          (tabId) =>
            chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
          targetTab.id,
        )
        .catch(() => null),
    (value) => Boolean(value?.pending),
    'E0 : proposition après redémarrage du service worker',
  )
  assert.equal(afterRestart.pending?.username, 'ada')
  assert.equal(afterRestart.pending?.update, true)

  // Simulation de l’expiration à dix minutes : la lecture purge la proposition.
  const expiredPending = await extensionPage.evaluate(async (tabId) => {
    const key = 'coffre.pendingSaves.v1'
    const values = await chrome.storage.session.get(key)
    const entries = Array.isArray(values[key]) ? values[key] : []
    for (const entry of entries) entry.expiresAt = Date.now() - 1
    await chrome.storage.session.set({ [key]: entries })
    return chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId })
  }, targetTab.id)
  assert.equal(expiredPending.pending, null)

  // E3 : le gestionnaire de commande remplit sans ouvrir la popup. Playwright
  // ne peut pas déclencher un raccourci de navigateur ; le canal RUN_COMMAND
  // appelle exactement le même gestionnaire que `commands.onCommand`.
  const commands = await extensionPage.evaluate(() => chrome.commands.getAll())
  assert.ok(
    commands.find((command) => command.name === '_execute_action')?.shortcut,
    'raccourci popup non enregistré',
  )
  assert.ok(
    commands.find((command) => command.name === 'fill-login')?.shortcut,
    'raccourci fill-login non enregistré',
  )
  const shortcutPage = await context.newPage()
  await shortcutPage.goto(new URL('/shortcut', TARGET_URL).toString())
  await shortcutPage.bringToFront()
  const commandResult = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'RUN_COMMAND', command: 'fill-login' }),
  )
  assert.equal(commandResult.ok, true)
  await shortcutPage.waitForFunction(
    () =>
      document.querySelector('#username')?.value === 'ada' &&
      document.querySelector('#password')?.value === 's3cret!',
    null,
    { timeout: 10_000 },
  )

  await shortcutPage.locator('#password').fill('')
  const generated = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({
      type: 'RUN_COMMAND',
      command: 'generate-password',
    }),
  )
  assert.equal(generated.ok, true)
  await shortcutPage.waitForFunction(
    () => (document.querySelector('#password')?.value.length ?? 0) >= 8,
    null,
    { timeout: 10_000 },
  )
  assert.notEqual(
    await shortcutPage.locator('#password').inputValue(),
    's3cret!',
  )

  const totp = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'RUN_COMMAND', command: 'fill-totp' }),
  )
  assert.equal(totp.ok, true)
  await shortcutPage.waitForFunction(
    () => /^\d{6}$/.test(document.querySelector('#otp')?.value ?? ''),
    null,
    { timeout: 10_000 },
  )

  // E4 : le menu contextuel ne contient que les connexions de ce domaine, et
  // son gestionnaire de remplissage utilise bien l’onglet actif.
  const menuSnapshot = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'CONTEXT_MENU_SNAPSHOT' }),
  )
  assert.ok(menuSnapshot.model.some((entry) => entry.id === `fill-login:${itemId}`))
  assert.ok(menuSnapshot.model.some((entry) => entry.id === 'fill-card'))
  assert.ok(menuSnapshot.model.some((entry) => entry.id === 'fill-identity'))
  await shortcutPage.evaluate(() => {
    const username = document.querySelector('#username')
    const password = document.querySelector('#password')
    if (username) username.value = ''
    if (password) password.value = ''
  })
  const shortcutTab = await extensionPage.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    return tab
  })
  const menuFill = await extensionPage.evaluate(
    ({ tabId, itemId }) =>
      chrome.runtime.sendMessage({
        type: 'RUN_CONTEXT_MENU',
        menuItemId: `fill-login:${itemId}`,
        tabId,
        frameId: 0,
      }),
    { tabId: shortcutTab.id, itemId },
  )
  assert.equal(menuFill.ok, true)
  await shortcutPage.waitForFunction(
    () =>
      document.querySelector('#username')?.value === 'ada' &&
      document.querySelector('#password')?.value === 's3cret!',
    null,
    { timeout: 10_000 },
  )
  await shortcutPage.close()
  await extensionPage.bringToFront()
  // P16 : le menu intégré à une page hostile ne doit pas déclencher de
  // remplissage quand il est transparent, recouvert, déplacé, réduit ou
  // cliqué aussitôt après son affichage. Les clics sont de vrais clics souris
  // aux coordonnées du bouton, mesurées via CDP (le shadow root est fermé) :
  // ils traversent les leurres en pointer-events:none comme un clic piégé.
  console.log('P16 : protection du menu contre le détournement de clic…')
  // Coordonnées du bouton dans la page : Playwright expose la frame de la
  // surface d’extension ; le centre du bouton y est rapporté à la taille de
  // l’hôte dans la page (proportions, donc valables même réduit/déplacé).
  const p16Point = async (page, hostAttribute, framePart, selector) => {
    const frame = page.frames().find((candidate) => candidate.url().includes(framePart))
    assert.ok(frame, `frame ${framePart} introuvable`)
    const inside = await frame.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const rect = el.getBoundingClientRect()
      return {
        x: rect.x + rect.width / 2,
        y: rect.y + rect.height / 2,
        width: document.documentElement.clientWidth,
        height: document.documentElement.clientHeight,
      }
    }, selector)
    assert.ok(inside, `bouton ${selector} introuvable`)
    const hostRect = await page.evaluate((attr) => {
      const host = document.querySelector(`[${attr}]`)
      if (!host) return null
      const rect = host.getBoundingClientRect()
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    }, hostAttribute)
    assert.ok(hostRect, `hôte ${hostAttribute} introuvable`)
    return {
      x: hostRect.x + (inside.x / inside.width) * hostRect.width,
      y: hostRect.y + (inside.y / inside.height) * hostRect.height,
    }
  }
  const p16WaitPoint = async (page, hostAttribute, framePart, selector) => {
    let lastError
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try {
        return await p16Point(page, hostAttribute, framePart, selector)
      } catch (error) {
        lastError = error
      }
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    throw lastError
  }
  // Q13 : la page suit elle-même le rectangle de la surface (menu ou bandeau).
  // `__p16ExpandedAt` : premier affichage déployé (début du délai minimal) ;
  // `__p16RectChangedAt` : dernier changement de taille ou de position (début
  // de la stabilité exigée par le content script).
  const p16Track = (page) =>
    page.evaluate(() => {
      window.__p16ExpandedAt = null
      window.__p16RectChangedAt = performance.now()
      let lastKey = ''
      clearInterval(window.__p16Timer)
      window.__p16Timer = setInterval(() => {
        const host = document.querySelector('[data-coffre-menu],[data-coffre-save-banner]')
        const rect = host?.getBoundingClientRect()
        const key = rect
          ? [rect.left, rect.top, rect.width, rect.height].map(Math.round).join(',')
          : ''
        if (key !== lastKey) {
          lastKey = key
          window.__p16RectChangedAt = performance.now()
        }
        const threshold = host?.hasAttribute('data-coffre-save-banner') ? 39 : 100
        if (!window.__p16ExpandedAt && rect && rect.height > threshold) {
          window.__p16ExpandedAt = performance.now()
        }
      }, 16)
    })
  // Attendre que le délai minimal d’affichage (700 ms) soit dépassé et que la
  // surface n’ait pas bougé depuis 500 ms (le content script en exige 250 et
  // n’échantillonne que toutes les 150 ms). Remplace les pauses fixes.
  // Attention : le content script ne compte la stabilité qu’une fois la
  // surface de nouveau vérifiable. Retirer un camouflage (opacité, leurre)
  // ne change pas le rectangle mais relance ce compte : le test marque donc
  // ce retrait comme un changement (`__p16RectChangedAt`).
  const p16Settled = (page) =>
    page.waitForFunction(
      () => {
        const now = performance.now()
        return (
          window.__p16ExpandedAt !== null &&
          now - window.__p16ExpandedAt >= 850 &&
          now - window.__p16RectChangedAt >= 500
        )
      },
      null,
      { timeout: 10_000, polling: 50 },
    )
  const p16Frame = (page, framePart) =>
    page.frames().find((candidate) => candidate.url().includes(framePart))
  const P16_MESSAGE = { 'menu.html': '#message', 'save-banner.html': '#banner-message' }
  const p16MessageText = async (page, framePart) =>
    (await p16Frame(page, framePart)
      ?.evaluate((sel) => {
        const el = document.querySelector(sel)
        return el && !el.hidden ? el.textContent ?? '' : ''
      }, P16_MESSAGE[framePart])
      .catch(() => '')) ?? ''
  // Efface le message de la surface : le refus suivant sera le seul affiché.
  const p16ClearMessage = (page, framePart) =>
    p16Frame(page, framePart)?.evaluate((sel) => {
      const el = document.querySelector(sel)
      if (el) {
        el.hidden = true
        el.textContent = ''
      }
    }, P16_MESSAGE[framePart])
  // Un refus est observable : la surface affiche son message d’erreur. Le
  // motif dit pourquoi : un camouflage doit être refusé comme « pas visible »,
  // pas seulement parce que le clic serait arrivé trop tôt.
  const P16_NOT_VISIBLE = /pas visible|not visible/
  const P16_REFUSED = /pas visible|not visible|pas encore stable|not stable yet/
  const p16Refusal = async (page, framePart, pattern, label) => {
    const frame = p16Frame(page, framePart)
    assert.ok(frame, `${label} : frame ${framePart} introuvable`)
    const text = await frame
      .waitForFunction(
        (sel) => {
          const el = document.querySelector(sel)
          return el && !el.hidden && el.textContent ? el.textContent : false
        },
        P16_MESSAGE[framePart],
        { timeout: 10_000 },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => '')
    assert.match(text, pattern, `${label} : refus attendu (message : « ${text} »)`)
  }
  // Attente positive avec diagnostic : en cas d’échec, le message affiché par
  // la surface (refus, erreur de recherche…) dit ce qui s’est passé.
  const p16Expect = async (page, framePart, waiting, label) => {
    try {
      await waiting()
    } catch (error) {
      const text = await p16MessageText(page, framePart)
      assert.fail(
        `${label} : ${String(error?.message ?? error).split('\n')[0]} (message de la surface : « ${text} »)`,
      )
    }
  }
  const p16OpenPanel = async (page, path, { waitResults = true } = {}) => {
    await page.goto(new URL(path, TARGET_URL).toString())
    await page.bringToFront()
    await p16Track(page)
    await page.locator('#password, #new-password, #given-name').first().click()
    await page.waitForFunction(
      () => {
        const host = document.querySelector('[data-coffre-menu]')
        if (!host) return false
        const rect = host.getBoundingClientRect()
        return rect.width >= 40 && rect.height >= 40
      },
      null,
      { timeout: 10_000 },
    )
    const badgeFrame = p16Frame(page, 'menu.html')
    await badgeFrame?.waitForLoadState('load').catch(() => undefined)
    const expanded = (timeout) =>
      page.waitForFunction(() => window.__p16ExpandedAt !== null, null, { timeout })
    const badge = await p16WaitPoint(page, 'data-coffre-menu', 'menu.html', '#badge-button')
    await page.mouse.click(badge.x, badge.y)
    try {
      await expanded(4_000)
    } catch {
      const retry = await p16WaitPoint(page, 'data-coffre-menu', 'menu.html', '#badge-button')
      await page.mouse.click(retry.x, retry.y)
      await expanded(10_000)
    }
    // Les résultats sont chargés : un menu vide est un défaut, pas un délai.
    if (!waitResults) return
    await p16Expect(
      page,
      'menu.html',
      () =>
        p16Frame(page, 'menu.html')
          .locator('.result__fill:visible, #signup-use:visible')
          .first()
          .waitFor({ timeout: 10_000 }),
      `P16 ${path} : résultats du menu`,
    )
  }
  const p16FillPoint = (page) =>
    p16WaitPoint(page, 'data-coffre-menu', 'menu.html', '.result__fill')
  const p16LoginValues = (page) =>
    page.evaluate(() => ({
      username: document.querySelector('#username')?.value ?? '',
      password: document.querySelector('#password')?.value ?? '',
    }))
  // Clic légitime : si la surface répond « pas encore stable, cliquez à
  // nouveau » (machine chargée, échantillonnage en retard), on fait ce que
  // le message demande, deux fois au plus. Tout autre refus fait échouer.
  const P16_NOT_STABLE = /pas encore stable|not stable yet/
  const p16LegitClick = async (page, framePart, pointFor, done, label) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await p16ClearMessage(page, framePart)
      await p16Settled(page)
      const point = await pointFor()
      await page.mouse.click(point.x, point.y)
      const deadline = Date.now() + 10_000
      let text = ''
      while (Date.now() < deadline) {
        if (await page.evaluate(done).catch(() => false)) return
        text = await p16MessageText(page, framePart)
        if (P16_NOT_STABLE.test(text)) break
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      if (!P16_NOT_STABLE.test(text)) {
        assert.fail(`${label} : rien n’a été rempli (message de la surface : « ${text} »)`)
      }
      console.log(`${label} : « pas encore stable », nouveau clic (${attempt + 1})`)
      await page.evaluate(() => {
        window.__p16RectChangedAt = performance.now()
      })
    }
    assert.fail(`${label} : surface toujours « pas encore stable » après trois clics`)
  }
  const p16RestoreAndFill = (page, label) =>
    p16LegitClick(
      page,
      'menu.html',
      () => p16FillPoint(page),
      () => document.querySelector('#password')?.value === 's3cret!',
      label,
    )
  const p16Page = await context.newPage()

  // Sanité : sur une page normale, le clic souris dans le menu remplit.
  await p16OpenPanel(p16Page, '/')
  await p16RestoreAndFill(p16Page, 'P16/normal')

  // Camouflages : le délai est dépassé, seul le camouflage doit empêcher.
  for (const variant of [
    'transparent',
    'parent',
    'covered',
    'moved',
    'reduced',
    'relative',
    'static-child',
    'backdrop',
    'shadow',
  ]) {
    console.log('P16:', variant)
    await p16OpenPanel(p16Page, `/clickjack-${variant}`)
    await p16Settled(p16Page)
    const point = await p16FillPoint(p16Page)
    await p16Page.mouse.click(point.x, point.y)
    await p16Refusal(p16Page, 'menu.html', P16_NOT_VISIBLE, `P16/${variant}`)
    assert.deepEqual(
      await p16LoginValues(p16Page),
      { username: '', password: '' },
      `P16/${variant} : un secret a quitté le service worker`,
    )
    await p16Page.evaluate(() => {
      window.__p16Clean?.()
      window.dispatchEvent(new Event('resize'))
      window.__p16RectChangedAt = performance.now()
    })
    await p16RestoreAndFill(p16Page, `P16/${variant} rétabli`)
  }

  // Leurre limité au seul bouton de remplissage, entre les anciens points
  // d’échantillonnage (centre et coins) : ni la grille ancienne ni un balayage
  // par points ne l’atteignaient. Injecté aux coordonnées réelles du bouton.
  await p16OpenPanel(p16Page, '/')
  await p16Settled(p16Page)
  const p16ButtonPoint = await p16FillPoint(p16Page)
  await p16Page.evaluate(({ x, y }) => {
    const el = document.createElement('div')
    el.textContent = 'Continuer'
    el.setAttribute('data-p16-decoy', '')
    el.style.cssText =
      'position:fixed;z-index:2147483647;background:#fff;color:#000;' +
      'font-size:16px;display:flex;align-items:center;justify-content:center;pointer-events:none'
    el.style.left = x - 60 + 'px'
    el.style.top = y - 18 + 'px'
    el.style.width = '120px'
    el.style.height = '36px'
    document.body.append(el)
  }, p16ButtonPoint)
  await p16Page.mouse.click(p16ButtonPoint.x, p16ButtonPoint.y)
  await p16Refusal(p16Page, 'menu.html', P16_NOT_VISIBLE, 'P16/button-decoy')
  assert.deepEqual(
    await p16LoginValues(p16Page),
    { username: '', password: '' },
    'P16/button-decoy : un secret a quitté le service worker',
  )
  await p16Page.evaluate(() => {
    document.querySelectorAll('[data-p16-decoy]').forEach((el) => el.remove())
    window.__p16RectChangedAt = performance.now()
  })
  await p16RestoreAndFill(p16Page, 'P16/button-decoy rétabli')

  // Clic trop rapide après l’ouverture du panneau (dwell minimal).
  let p16FastDone = false
  for (let attempt = 0; attempt < 3 && !p16FastDone; attempt += 1) {
    await p16OpenPanel(p16Page, '/', { waitResults: false })
    const point = await p16FillPoint(p16Page)
    await p16Page.mouse.click(point.x, point.y)
    const elapsed = await p16Page.evaluate(() =>
      window.__p16ExpandedAt ? performance.now() - window.__p16ExpandedAt : 99999,
    )
    // Trop lent pour prouver le délai minimal (machine chargée) : on rouvre.
    if (elapsed >= 650) continue
    await p16Refusal(p16Page, 'menu.html', P16_REFUSED, 'P16/fast')
    assert.deepEqual(
      await p16LoginValues(p16Page),
      { username: '', password: '' },
      'P16/fast : remplissage accepté aussitôt après l’affichage',
    )
    p16FastDone = true
    await p16RestoreAndFill(p16Page, 'P16/fast après le délai')
  }
  assert.ok(p16FastDone, 'P16/fast : aucun essai sous le délai minimal')

  // Mot de passe proposé à l’inscription, derrière un menu transparent.
  await p16OpenPanel(p16Page, '/register-clickjack')
  await p16Settled(p16Page)
  const p16SignupPoint = await p16WaitPoint(p16Page, 'data-coffre-menu', 'menu.html', '#signup-use')
  await p16Page.mouse.click(p16SignupPoint.x, p16SignupPoint.y)
  await p16Refusal(p16Page, 'menu.html', P16_NOT_VISIBLE, 'P16/signup')
  assert.equal(
    await p16Page.locator('#new-password').inputValue(),
    '',
    'P16/signup : le mot de passe proposé a fuité',
  )
  assert.equal(await p16Page.locator('#confirm-password').inputValue(), '')
  await p16Page.evaluate(() => {
    window.__p16Clean?.()
    window.dispatchEvent(new Event('resize'))
    window.__p16RectChangedAt = performance.now()
  })
  await p16LegitClick(
    p16Page,
    'menu.html',
    () => p16WaitPoint(p16Page, 'data-coffre-menu', 'menu.html', '#signup-use'),
    () => (document.querySelector('#new-password')?.value.length ?? 0) >= 8,
    'P16/signup rétabli',
  )

  // Bandeau d’enregistrement transparent sur la page d’arrivée. Le segment
  // passe par localhost pour ne pas polluer les comptes de l’hôte du smoke.
  await p16Page.goto('http://localhost:8099/register-banner-attack')
  await p16Page.bringToFront()
  await p16Page.locator('#email').fill('p16-banner@example.com')
  await p16Page.locator('#new-password').fill('mot-de-passe-p16!')
  await p16Page.locator('#confirm-password').fill('mot-de-passe-p16!')
  await p16Page.waitForTimeout(300)
  await p16Page.getByRole('button', { name: 'Créer mon compte' }).click()
  await p16Page.waitForURL('**/welcome-attack*')
  await p16Track(p16Page)
  await p16Page.locator('[data-coffre-save-banner]').waitFor({ timeout: 10_000 })
  await p16Settled(p16Page)
  const p16BannerTab = await extensionPage.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    return tabs.find((tab) => tab.url?.includes('/welcome-attack'))
  })
  assert.ok(p16BannerTab?.id)
  const p16BannerPoint = await p16WaitPoint(p16Page, 'data-coffre-save-banner', 'save-banner.html', '#banner-save')
  await p16Page.mouse.click(p16BannerPoint.x, p16BannerPoint.y)
  await p16Refusal(p16Page, 'save-banner.html', P16_NOT_VISIBLE, 'P16/banner')
  assert.ok(
    await p16Page.locator('[data-coffre-save-banner]').count(),
    'P16/banner : enregistrement déclenché derrière un bandeau transparent',
  )
  const p16BannerPending = await extensionPage.evaluate(
    (tabId) => chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    p16BannerTab.id,
  )
  assert.ok(p16BannerPending.pending?.id, 'P16/banner : proposition envolée')
  await p16Page.evaluate(() => {
    window.__p16Clean?.()
    window.dispatchEvent(new Event('resize'))
    window.__p16RectChangedAt = performance.now()
  })
  await p16LegitClick(
    p16Page,
    'save-banner.html',
    () =>
      p16WaitPoint(p16Page, 'data-coffre-save-banner', 'save-banner.html', '#banner-save'),
    () => !document.querySelector('[data-coffre-save-banner]'),
    'P16/banner rétabli',
  )
  await p16Page.close()
  await extensionPage.bringToFront()
  // Confirmation en deux temps pour une identité (même chemin qu’une carte) :
  // le premier clic affiche la confirmation dans le menu, sans rien remplir ;
  // le second, avec preuve de visibilité, remplit.
  await app.bringToFront()
  await app.getByRole('button', { name: 'Nouvel élément' }).first().click()
  const identityForm = app.getByRole('dialog')
  const identityRadio = identityForm.getByRole('radio', { name: 'Identité' })
  if (await identityRadio.count()) {
    await identityRadio.click()
  } else {
    await identityForm.getByRole('button', { name: 'Plus de types d’éléments' }).click()
    await identityForm.getByRole('menuitemradio', { name: 'Identité' }).click()
  }
  await identityForm.getByLabel('Titre', { exact: true }).fill('Identité P16')
  await identityForm.getByLabel('Prénom').fill('Ada')
  await identityForm.getByLabel('Nom', { exact: true }).fill('P16')
  await identityForm.getByLabel('E-mail').fill('ada.p16@example.com')
  await identityForm.getByLabel('Ville').fill('Paris')
  await identityForm.getByRole('button', { name: 'Enregistrer' }).click()
  await app
    .locator('.item-panel')
    .getByRole('heading', { name: 'Identité P16' })
    .waitFor()
  await app.keyboard.press('Escape')

  const identityPage = await context.newPage()
  await p16OpenPanel(identityPage, '/identity', { waitResults: false })
  // Une identité n’a pas d’hôte : la recherche du menu retombe sur l’hôte,
  // il faut saisir un nom pour la retrouver.
  const identityMenuFrame = p16Frame(identityPage, 'menu.html')
  assert.ok(identityMenuFrame, 'frame du menu introuvable')
  await identityMenuFrame.locator('#search').fill('Ada')
  await p16Expect(
    identityPage,
    'menu.html',
    () =>
      identityMenuFrame
        .locator('.result__title', { hasText: 'Identité P16' })
        .first()
        .waitFor({ timeout: 10_000 }),
    'P16/identity : identité trouvée par la recherche',
  )
  await p16Settled(identityPage)
  const identityFillPoint = await p16WaitPoint(
    identityPage,
    'data-coffre-menu',
    'menu.html',
    '.result__fill',
  )
  await identityPage.mouse.click(identityFillPoint.x, identityFillPoint.y)
  // Premier clic : la confirmation s’affiche dans le menu, rien n’est rempli.
  await identityMenuFrame.locator('#confirm-fill').waitFor({ timeout: 10_000 })
  assert.equal(
    await identityPage.locator('#given-name').inputValue(),
    '',
    'P16/identity : remplissage sans confirmation explicite',
  )
  // Camouflage après le premier clic, confirmation affichée : le second
  // clic, derrière une surface transparente et recouverte, ne doit rien
  // remplir — la preuve est re-vérifiée au clic de confirmation lui-même.
  // (Le contenu de la surface reste hors de portée de la page ; seul le
  // placement de l’hôte, contrôlé par la page, est touché — limite assumée.)
  await p16Settled(identityPage)
  await identityPage.evaluate(() => {
    const host = document.querySelector('[data-coffre-menu]')
    if (!host) return
    host.style.setProperty('opacity', '0', 'important')
    const rect = host.getBoundingClientRect()
    const el = document.createElement('div')
    el.textContent = 'Continuer'
    el.setAttribute('data-p16-decoy', '')
    el.style.cssText =
      'position:fixed;z-index:2147483647;background:#fff;color:#000;' +
      'font-size:20px;display:flex;align-items:center;justify-content:center;pointer-events:none'
    el.style.left = rect.left + 'px'
    el.style.top = rect.top + 'px'
    el.style.width = rect.width + 'px'
    el.style.height = rect.height + 'px'
    document.body.append(el)
  })
  const camouflagedConfirmPoint = await p16WaitPoint(
    identityPage,
    'data-coffre-menu',
    'menu.html',
    '#confirm-fill',
  )
  await identityPage.mouse.click(camouflagedConfirmPoint.x, camouflagedConfirmPoint.y)
  await p16Refusal(identityPage, 'menu.html', P16_NOT_VISIBLE, 'P16/identity-confirm')
  assert.equal(
    await identityPage.locator('#given-name').inputValue(),
    '',
    'P16/identity-confirm : remplissage derrière une confirmation camouflée',
  )
  assert.equal(await identityPage.locator('#email').inputValue(), '')
  await identityPage.evaluate(() => {
    window.__p16Clean?.()
    document.querySelectorAll('[data-p16-decoy]').forEach((el) => el.remove())
    document
      .querySelector('[data-coffre-menu]')
      ?.style.removeProperty('opacity')
    window.dispatchEvent(new Event('resize'))
    window.__p16RectChangedAt = performance.now()
  })
  await p16ClearMessage(identityPage, 'menu.html')
  await p16Settled(identityPage)
  // Le clic refusé a masqué la confirmation : un nouveau clic sur
  // « Remplir » l’affiche de nouveau, sans rien remplir.
  const refillPoint = await p16FillPoint(identityPage)
  await identityPage.mouse.click(refillPoint.x, refillPoint.y)
  await identityMenuFrame.locator('#confirm-fill').waitFor({ timeout: 10_000 })
  assert.equal(
    await identityPage.locator('#given-name').inputValue(),
    '',
    'P16/identity-confirm : remplissage au second affichage de confirmation',
  )
  // La confirmation a changé la taille du menu : le clic attend que le menu
  // soit stable (c’était la pause fixe de 700 ms qui échouait sous charge).
  // Un refus « pas encore stable » masque la confirmation : on la rouvre.
  await p16LegitClick(
    identityPage,
    'menu.html',
    async () => {
      if (!(await identityMenuFrame.locator('#confirm-fill').isVisible())) {
        const again = await p16FillPoint(identityPage)
        await identityPage.mouse.click(again.x, again.y)
        await identityMenuFrame.locator('#confirm-fill').waitFor({ timeout: 10_000 })
        await p16Settled(identityPage)
      }
      return p16WaitPoint(identityPage, 'data-coffre-menu', 'menu.html', '#confirm-fill')
    },
    () =>
      document.querySelector('#given-name')?.value === 'Ada' &&
      document.querySelector('#email')?.value === 'ada.p16@example.com',
    'P16/identity-confirm : remplissage confirmé',
  )
  await identityPage.close()
  await extensionPage.bringToFront()

  // E6 : mot de passe fort sur un formulaire d’inscription à deux champs.
  await target.goto(new URL('/register', TARGET_URL).toString())
  await target.locator('#new-password').waitFor()
  const registerTab = await extensionPage.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    return tabs.find((tab) => tab.url?.includes('/register'))
  })
  assert.ok(registerTab?.id)
  const signupToken = 'a'.repeat(32)
  await extensionPage.evaluate(
    async ({ token, tabId, host }) => {
      await chrome.runtime.sendMessage({
        type: 'MENU_REGISTER',
        token,
        tabId,
        frameId: 0,
        host,
        topHost: host,
        url: `http://${host}/register`,
        kind: 'login',
        mode: 'open',
      })
    },
    { token: signupToken, tabId: registerTab.id, host },
  )
  const signupMenu = await context.newPage()
  await signupMenu.goto(
    `chrome-extension://${extensionId}/menu.html?tab=${registerTab.id}&frame=0&host=${host}&top=${host}&kind=login&mode=open&signup=1&token=${signupToken}`,
  )
  await surfaceWait(
    signupMenu,
    async () => {
      await signupMenu.locator('#signup').waitFor({ timeout: 10_000 })
      await signupMenu
        .locator('#signup-preview')
        .filter({ hasText: '…' })
        .waitFor({ timeout: 10_000 })
    },
    'E6 : proposition de mot de passe',
  )
  const preview = await signupMenu.locator('#signup-preview').innerText()
  await signupMenu.locator('#signup-use').click()
  await target.waitForFunction(
    () => {
      const password = document.querySelector('#new-password')
      const confirm = document.querySelector('#confirm-password')
      return (
        password instanceof HTMLInputElement &&
        confirm instanceof HTMLInputElement &&
        password.value.length >= 8 &&
        password.value === confirm.value
      )
    },
    null,
    { timeout: 10_000 },
  )
  const signupPassword = await target.locator('#new-password').inputValue()
  assert.notEqual(preview, signupPassword)
  assert.equal(preview.includes(signupPassword), false)
  await signupMenu.close().catch(() => undefined)

  await target.bringToFront()
  await target.locator('#email').fill('signup@example.com')
  await target.getByRole('button', { name: 'Créer mon compte' }).click()
  await target.waitForURL('**/welcome*')
  // La proposition est créée après la vérification dans l’application et
  // l’évaluation anti-hameçonnage : elle peut arriver après la redirection.
  let signupPending = { pending: null }
  for (let attempt = 0; attempt < 25; attempt += 1) {
    signupPending = await extensionPage.evaluate(
      (tabId) =>
        chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
      registerTab.id,
    )
    if (signupPending.pending) break
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  assert.equal(signupPending.pending?.username, 'signup@example.com')
  await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'SAVE_DISMISS_PENDING', tabId }),
    registerTab.id,
  )

  // E7 : exclusions par site, retirées à chaud.
  const excludedPage = await context.newPage()
  await excludedPage.goto(new URL('/shortcut', TARGET_URL).toString())
  await excludedPage.bringToFront()
  const setExclusion = (kind, excluded) =>
    extensionPage.evaluate(
      ({ host, kind, excluded }) =>
        chrome.runtime.sendMessage({
          type: 'SET_SITE_EXCLUSION',
          host,
          kind,
          excluded,
        }),
      { host, kind, excluded },
    )
  assert.equal((await setExclusion('fill', true)).ok, true)
  const excludedMenu = await until(
    () =>
      extensionPage.evaluate(() =>
        chrome.runtime.sendMessage({ type: 'CONTEXT_MENU_SNAPSHOT' }),
      ),
    (value) => !value?.model?.some((entry) => entry.id === 'fill-login'),
    'E7 : menu contextuel après exclusion',
  )
  assert.deepEqual(
    excludedMenu.model.map((entry) => entry.id),
    ['open-app', 'add-site'],
  )
  const blockedFill = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'RUN_COMMAND', command: 'fill-login' }),
  )
  assert.equal(blockedFill.ok, false)

  assert.equal((await setExclusion('save', true)).ok, true)
  await new Promise((resolve) => setTimeout(resolve, 250))
  await excludedPage.locator('#username').fill('excluded@example.com')
  await excludedPage.locator('#password').fill('mot-de-passe-exclu!')
  await excludedPage.getByRole('button', { name: 'Connexion' }).click()
  await new Promise((resolve) => setTimeout(resolve, 500))
  const excludedTab = await extensionPage.evaluate(async () => {
    const tabs = await chrome.tabs.query({})
    return tabs.find((tab) => tab.url?.includes('/shortcut'))
  })
  assert.ok(excludedTab?.id)
  const excludedPending = await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    excludedTab.id,
  )
  assert.equal(excludedPending.pending, null)

  assert.equal((await setExclusion('fill', false)).ok, true)
  assert.equal((await setExclusion('save', false)).ok, true)
  const restoredMenu = await until(
    () =>
      extensionPage.evaluate(() =>
        chrome.runtime.sendMessage({ type: 'CONTEXT_MENU_SNAPSHOT' }),
      ),
    (value) => Boolean(value?.model?.some((entry) => entry.id === 'fill-login')),
    'E7 : menu contextuel rétabli',
  )
  assert.ok(restoredMenu.model.some((entry) => entry.id === 'fill-login'))
  await excludedPage.locator('#username').fill('restored@example.com')
  await excludedPage.locator('#password').fill('mot-de-passe-retabli!')
  await excludedPage.getByRole('button', { name: 'Connexion' }).click()
  const restoredPending = await until(
    () =>
      extensionPage.evaluate(
        (tabId) =>
          chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
        excludedTab.id,
      ),
    (value) => Boolean(value?.pending),
    'E7 : proposition après retrait de l’exclusion',
  )
  assert.equal(restoredPending.pending?.username, 'restored@example.com')
  await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'SAVE_DISMISS_PENDING', tabId }),
    excludedTab.id,
  )
  await excludedPage.close()
  await extensionPage.bringToFront()

  // E8 : sections de la popup et remplissage au clavier, sans souris.
  const keyboardPage = await context.newPage()
  await keyboardPage.goto(new URL('/shortcut', TARGET_URL).toString())
  await keyboardPage.locator('#username').fill('')
  await keyboardPage.locator('#password').fill('')
  await keyboardPage.bringToFront()
  const keyboardTab = await extensionPage.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    return tab
  })
  const popupPage = await context.newPage()
  await popupPage.addInitScript((tab) => {
    const original = chrome.tabs.query.bind(chrome.tabs)
    chrome.tabs.query = (queryInfo, callback) => {
      if (queryInfo?.active && queryInfo?.currentWindow) {
        if (typeof callback === 'function') {
          callback([tab])
          return undefined
        }
        return Promise.resolve([tab])
      }
      return original(queryInfo, callback)
    }
  }, keyboardTab)
  await popupPage.goto(`chrome-extension://${extensionId}/popup.html`)
  await popupPage.locator('#extension-version').waitFor()
  assert.equal(
    (await popupPage.locator('#extension-version').textContent())?.trim(),
    `v${manifest.version}`,
    'version de l’extension absente du pied de la popup',
  )
  // La popup d’action Chrome dimensionne la fenêtre d’après le contenu. Une
  // hauteur en 100vh peut se résoudre à zéro et laisser une fenêtre vide : on
  // garde une hauteur fixe, vérifiée ici dans une fenêtre plus haute.
  const popupBox = await popupPage.locator('.popup').boundingBox()
  assert.ok(popupBox, 'popup introuvable')
  assert.ok(
    popupBox.height >= 500 && popupBox.height <= 620,
    `hauteur de popup inattendue : ${popupBox.height}px`,
  )

  // La largeur de la popup d’action est elle aussi calculée d’après son
  // contenu : un max-width en 100vw peut la réduire à quelques pixels. On
  // simule une fenêtre étroite et on vérifie que le contenu garde sa largeur.
  const popupCdp = await context.newCDPSession(popupPage)
  await popupCdp.send('Emulation.setDeviceMetricsOverride', {
    width: 300,
    height: 580,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await popupPage.waitForTimeout(100)
  const narrowPopup = await popupPage.locator('.popup').boundingBox()
  assert.ok(narrowPopup, 'popup introuvable en fenêtre étroite')
  assert.ok(
    narrowPopup.width >= 340,
    `largeur de popup inattendue : ${narrowPopup.width}px`,
  )
  await popupCdp.send('Emulation.clearDeviceMetricsOverride')
  await popupCdp.detach()
  await popupPage.reload()

  await surfaceWait(
    popupPage,
    () => popupPage.locator('.result-group__title').first().waitFor({ timeout: 10_000 }),
    'Popup : groupes de résultats',
  )
  const popupHeadings = await popupPage
    .locator('.result-group__title')
    .allTextContents()
  assert.ok(
    popupHeadings.some((title) => /Pour ce site|For this site/.test(title)),
  )

  await popupPage.locator('#search').fill('introuvable-xyz')
  await popupPage
    .locator('#state-title')
    .filter({ hasText: /Aucun résultat|No results/ })
    .waitFor({ timeout: 10_000 })
  await popupPage.locator('#search').fill(host)
  await popupPage
    .locator('[role="option"]')
    .first()
    .waitFor({ timeout: 10_000 })

  await popupPage.locator('body').click({ position: { x: 4, y: 4 } })
  await popupPage.keyboard.press('/')
  assert.equal(
    await popupPage.evaluate(() => document.activeElement?.id),
    'search',
  )
  await popupPage.keyboard.press('ArrowDown')
  const selectedOption = popupPage.locator(
    '[role="option"][aria-selected="true"]',
  )
  assert.equal(await selectedOption.count(), 1)
  assert.match(
    (await selectedOption.getAttribute('aria-label')) ?? '',
    /Example/,
  )
  await popupPage.keyboard.press('Enter')
  await keyboardPage.waitForFunction(
    () =>
      document.querySelector('#username')?.value === 'ada' &&
      document.querySelector('#password')?.value === 's3cret!',
    null,
    { timeout: 10_000 },
  )
  await popupPage.close().catch(() => undefined)
  await keyboardPage.close()
  await extensionPage.bringToFront()

  // E10 : badge du nombre de connexions, priorité au point d’enregistrement,
  // puis copie TOTP et effacement conditionnel.
  const badgePage = await context.newPage()
  await badgePage.goto(new URL('/shortcut', TARGET_URL).toString())
  await badgePage.bringToFront()
  const readBadge = () =>
    extensionPage.evaluate(() => chrome.action.getBadgeText({}))
  const waitBadge = async (expected) => {
    const deadline = Date.now() + 8_000
    while (Date.now() < deadline) {
      if ((await readBadge()) === expected) return
      await new Promise((resolve) => setTimeout(resolve, 150))
    }
    assert.equal(await readBadge(), expected)
  }
  await waitBadge('1')

  await badgePage.locator('#password').fill('mot-de-passe-badge!')
  await badgePage.getByRole('button', { name: 'Connexion' }).click()
  await new Promise((resolve) => setTimeout(resolve, 600))
  await waitBadge('●')
  await extensionPage.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    return chrome.runtime.sendMessage({
      type: 'SAVE_DISMISS_PENDING',
      tabId: tab.id,
    })
  })
  await waitBadge('1')

  await extensionPage.evaluate(() =>
    chrome.storage.local.set({ copyTotpAfterFill: true }),
  )
  await badgePage.bringToFront()
  await badgePage.locator('#username').fill('')
  await badgePage.locator('#password').fill('')
  await badgePage.locator('#otp').fill('')
  const clipFill = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'RUN_COMMAND', command: 'fill-login' }),
  )
  assert.equal(clipFill.ok, true)
  await badgePage.waitForFunction(
    () => /^\d{6}$/.test(document.querySelector('#otp')?.value ?? ''),
    null,
    { timeout: 10_000 },
  )
  const otp = await badgePage.locator('#otp').inputValue()
  await extensionPage.bringToFront()
  const clipboard = await extensionPage.evaluate(async () => {
    try {
      return await navigator.clipboard.readText()
    } catch (error) {
      return `error:${error.name}`
    }
  })
  if (clipboard.startsWith('error:')) {
    // Xvfb et certains profils Linux refusent la lecture du presse-papiers.
    console.log(`E10 : presse-papiers indisponible (${clipboard}), effacement non vérifié.`)
  } else {
    assert.equal(clipboard, otp)
    await badgePage.bringToFront()
    await new Promise((resolve) => setTimeout(resolve, 31_000))
    await extensionPage.bringToFront()
    const cleared = await extensionPage.evaluate(async () => {
      try {
        return await navigator.clipboard.readText()
      } catch (error) {
        return `error:${error.name}`
      }
    })
    assert.equal(cleared, '')
  }
  await extensionPage.evaluate(() =>
    chrome.storage.local.set({ copyTotpAfterFill: false }),
  )
  await badgePage.close()
  await extensionPage.bringToFront()

  // E2 : bandeau après une inscription avec redirection.
  await target.goto(new URL('/register', TARGET_URL).toString())
  await target.locator('#email').fill('banner@example.com')
  await target.locator('#new-password').fill('mot-de-passe-bandeau!')
  await target.locator('#confirm-password').fill('mot-de-passe-bandeau!')
  await new Promise((resolve) => setTimeout(resolve, 300))
  await target.getByRole('button', { name: 'Créer mon compte' }).click()
  await target.waitForURL('**/welcome*')
  await target
    .locator('[data-coffre-save-banner]')
    .waitFor({ timeout: 10_000 })

  const bannerSecurity = await target.evaluate(() => {
    const host = document.querySelector('[data-coffre-save-banner]')
    host?.click()
    return {
      exists: Boolean(document.querySelector('[data-coffre-save-banner]')),
      shadow: host?.shadowRoot ?? null,
      text: host?.textContent ?? '',
      visibleIframes: document.querySelectorAll('iframe[src*="save-banner"]').length,
    }
  })
  assert.equal(bannerSecurity.exists, true)
  assert.equal(bannerSecurity.shadow, null)
  assert.equal(bannerSecurity.text, '')
  assert.equal(bannerSecurity.visibleIframes, 0)

  const bannerPending = await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    targetTab.id,
  )
  assert.ok(bannerPending.pending?.id)
  const laterBanner = await context.newPage()
  await laterBanner.goto(
    `chrome-extension://${extensionId}/save-banner.html?offer=${encodeURIComponent(
      bannerPending.pending.id,
    )}`,
  )
  await laterBanner.locator('#banner-later').click()
  await laterBanner.close()
  const afterLater = await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    targetTab.id,
  )
  assert.equal(afterLater.pending?.id, bannerPending.pending.id)

  const bannerPage = await context.newPage()
  await bannerPage.goto(
    `chrome-extension://${extensionId}/save-banner.html?offer=${encodeURIComponent(
      bannerPending.pending.id,
    )}`,
  )
  await bannerPage.locator('#banner-username').fill('banner+modifie@example.com')
  await bannerPage.locator('#banner-save').click()
  await bannerPage
    .locator('#banner-message')
    .filter({ hasText: /Enregistré|Saved/ })
    .waitFor({ timeout: 10_000 })
  await bannerPage.close()

  const bannerSearch = await extensionPage.evaluate(
    ({ query }) => chrome.runtime.sendMessage({ type: 'SEARCH', query }),
    { query: 'banner+modifie@example.com' },
  )
  const savedBannerItem = bannerSearch.items?.find(
    (entry) => entry.username === 'banner+modifie@example.com',
  )
  assert.ok(savedBannerItem, 'la connexion enregistrée par le bandeau est absente')
  const savedBannerDetails = await extensionPage.evaluate(
    ({ id, host, url }) =>
      chrome.runtime.sendMessage({ type: 'DETAILS', itemId: id, host, url }),
    { id: savedBannerItem.id, host: new URL(TARGET_URL).hostname, url: TARGET_URL },
  )
  assert.equal(savedBannerDetails.details?.password, 'mot-de-passe-bandeau!')
  const bannerCleared = await extensionPage.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    targetTab.id,
  )
  assert.equal(bannerCleared.pending, null)

  // A09 : connexion en deux étapes, en navigateur réel. À la première
  // étape, seul l'identifiant est rempli et le mot de passe ne doit pas se
  // trouver dans la page ; à la seconde, le compte choisi est présenté en
  // premier (même onglet, même site). Le parcours est exercé sans
  // rechargement (SPA) puis avec rechargement (POST), et l'enregistrement
  // réunit l'identifiant de la première étape et le mot de passe de la
  // seconde en un seul compte.
  console.log('A09 : connexion en deux étapes…')
  const a09TabForMarker = async (marker) => {
    const tabsNow = await extensionPage.evaluate(() => chrome.tabs.query({}))
    const tab = tabsNow.find((candidate) => candidate.url?.includes(marker))
    assert.ok(tab?.id, 'onglet A09 introuvable pour ' + marker)
    return tab
  }
  const a09ContextFill = async (marker) => {
    const tab = await a09TabForMarker(marker)
    return extensionPage.evaluate(
      ({ tabId, fillItemId }) =>
        chrome.runtime.sendMessage({
          type: 'RUN_CONTEXT_MENU',
          menuItemId: 'fill-login:' + fillItemId,
          tabId,
          frameId: 0,
        }),
      { tabId: tab.id, fillItemId: itemId },
    )
  }
  const a09AssertPasswordAbsent = async (a09Page, label) => {
    const leak = await a09Page.evaluate(() => ({
      passwordInputs: document.querySelectorAll('input[type="password"]').length,
      values: Array.from(document.querySelectorAll('input')).map(
        (entry) => entry.value,
      ),
      html: document.documentElement.innerHTML,
    }))
    assert.equal(
      leak.passwordInputs,
      0,
      label + ' : un champ mot de passe existe à la première étape',
    )
    assert.equal(
      leak.values.includes('s3cret!'),
      false,
      label + ' : le mot de passe du coffre est présent dans la première page',
    )
    assert.equal(
      leak.html.includes('s3cret!'),
      false,
      label + ' : le mot de passe du coffre est présent dans la première page',
    )
  }
  const a09AssertRecentFirst = async (label, marker) => {
    const a09Tab = await a09TabForMarker(marker)
    const a09Token = 'b'.repeat(32)
    await extensionPage.evaluate(
      async ({ token, tabId, menuHost, pageUrl }) => {
        await chrome.runtime.sendMessage({
          type: 'MENU_REGISTER',
          token,
          tabId,
          frameId: 0,
          host: menuHost,
          topHost: menuHost,
          url: pageUrl,
          kind: 'login',
          mode: 'open',
        })
      },
      {
        token: a09Token,
        tabId: a09Tab.id,
        menuHost: host,
        pageUrl: a09Tab.url ?? '',
      },
    )
    const a09Menu = await context.newPage()
    await a09Menu.goto(
      'chrome-extension://' +
        extensionId +
        '/menu.html?tab=' +
        a09Tab.id +
        '&frame=0&host=' +
        host +
        '&top=' +
        host +
        '&kind=login&mode=open&token=' +
        a09Token,
    )
    await surfaceWait(
      a09Menu,
      () => a09Menu.locator('.result__title').first().waitFor({ timeout: 10_000 }),
      label + ' : résultats du menu',
    )
    const a09Search = await a09Menu.evaluate(
      async ({ token, tabId, menuHost }) =>
        chrome.runtime.sendMessage({
          type: 'MENU_SEARCH',
          token,
          tabId,
          frameId: 0,
          host: menuHost,
          query: '',
          kind: 'login',
        }),
      { token: a09Token, tabId: a09Tab.id, menuHost: host },
    )
    assert.equal(
      a09Search.recentId,
      itemId,
      label + ' : le compte choisi à la première étape n’est pas présenté en premier',
    )
    assert.equal(
      await a09Menu.locator('.result__title').first().innerText(),
      'Example',
      label + ' : le premier résultat n’est pas le compte choisi',
    )
    await a09Menu.close()
  }

  // A09 sans rechargement (SPA) : première étape, puis seconde étape dans
  // le même document.
  const a09Spa = await context.newPage()
  await a09Spa.goto(new URL('/login-step1-spa', TARGET_URL).toString())
  await a09Spa.locator('#step-username').waitFor()
  const a09SpaFill1 = await a09ContextFill('/login-step1-spa')
  assert.equal(
    a09SpaFill1.ok,
    true,
    'A09 SPA : remplissage de première étape refusé',
  )
  await a09Spa.waitForFunction(
    () => document.querySelector('#step-username')?.value === 'ada',
    null,
    { timeout: 10_000 },
  )
  await a09AssertPasswordAbsent(a09Spa, 'A09 SPA première étape')
  await a09Spa.getByRole('button', { name: 'Suivant' }).click()
  await a09Spa.locator('#step-password').waitFor({ timeout: 10_000 })
  assert.equal(await a09Spa.locator('#step-shown-user').innerText(), 'ada')
  assert.equal(await a09Spa.locator('#step-password').inputValue(), '')
  assert.equal(await a09Spa.evaluate(() => window.__coffreReceivedStep1), 'ada')
  await a09AssertRecentFirst('A09 SPA seconde étape', '/login-step1-spa')
  const a09SpaFill2 = await a09ContextFill('/login-step1-spa')
  assert.equal(a09SpaFill2.ok, true, 'A09 SPA : remplissage de seconde étape refusé')
  await a09Spa.waitForFunction(
    () => document.querySelector('#step-password')?.value === 's3cret!',
    null,
    { timeout: 10_000 },
  )
  await a09Spa.getByRole('button', { name: 'Se connecter' }).click()
  await a09Spa.waitForFunction(
    () => window.__coffreReceivedStep2 === 's3cret!',
    null,
    { timeout: 10_000 },
  )
  await new Promise((resolve) => setTimeout(resolve, 1000))
  const a09SpaTab = await a09TabForMarker('/login-step1-spa')
  const a09SamePending = await extensionPage.evaluate(
    (tabId) => chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
    a09SpaTab.id,
  )
  assert.equal(
    a09SamePending.pending,
    null,
    'A09 SPA : proposition en double pour des identifiants déjà enregistrés',
  )
  await a09Spa.close()

  // A09 avec rechargement : la première étape poste l'identifiant, la
  // seconde étape est une page neuve dans le même onglet.
  const a09Reload = await context.newPage()
  await a09Reload.goto(new URL('/login-step1-reload', TARGET_URL).toString())
  await a09Reload.locator('#reload-username').waitFor()
  const a09ReloadFill1 = await a09ContextFill('/login-step1-reload')
  assert.equal(
    a09ReloadFill1.ok,
    true,
    'A09 rechargement : remplissage de première étape refusé',
  )
  await a09Reload.waitForFunction(
    () => document.querySelector('#reload-username')?.value === 'ada',
    null,
    { timeout: 10_000 },
  )
  await a09AssertPasswordAbsent(a09Reload, 'A09 rechargement première étape')
  await a09Reload.getByRole('button', { name: 'Suivant' }).click()
  await a09Reload.locator('#step-password').waitFor({ timeout: 10_000 })
  assert.equal(await a09Reload.locator('#step-shown-user').innerText(), 'ada')
  assert.equal(await a09Reload.locator('#step-password').inputValue(), '')
  await a09AssertRecentFirst(
    'A09 rechargement seconde étape',
    '/login-step2-reload',
  )
  const a09ReloadFill2 = await a09ContextFill('/login-step2-reload')
  assert.equal(
    a09ReloadFill2.ok,
    true,
    'A09 rechargement : remplissage de seconde étape refusé',
  )
  await a09Reload.waitForFunction(
    () => document.querySelector('#step-password')?.value === 's3cret!',
    null,
    { timeout: 10_000 },
  )
  await a09Reload.close()

  // A09 enregistrement avec rechargement : même enchaînement que le segment
  // SPA d'enregistrement ci-dessous, mais la première étape est postée (vrai
  // rechargement, nouveau document, même onglet). L'identifiant saisi par
  // l'utilisateur doit survivre au rechargement et être réuni au mot de
  // passe de la seconde étape dans un seul compte du coffre.
  const a09ReloadSave = await context.newPage()
  await a09ReloadSave.goto(new URL('/login-step1-reload', TARGET_URL).toString())
  await a09ReloadSave.locator('#reload-username').waitFor()
  await a09ReloadSave.locator('#reload-username').fill('sophie@example.com')
  await a09ReloadSave.getByRole('button', { name: 'Suivant' }).click()
  await a09ReloadSave.locator('#step-password').waitFor({ timeout: 10_000 })
  assert.equal(
    await a09ReloadSave.locator('#step-shown-user').innerText(),
    'sophie@example.com',
  )
  await a09ReloadSave.locator('#step-password').fill('mot-de-passe-sophie!')
  await a09ReloadSave.getByRole('button', { name: 'Se connecter' }).click()
  await a09ReloadSave.waitForFunction(
    () => window.__coffreReceivedStep2 === 'mot-de-passe-sophie!',
    null,
    { timeout: 10_000 },
  )
  const a09ReloadSaveTab = await a09TabForMarker('/login-step2-reload')
  const a09ReloadPending = await until(
    () =>
      extensionPage.evaluate(
        (tabId) => chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
        a09ReloadSaveTab.id,
      ),
    (value) => Boolean(value?.pending?.id),
    'A09 rechargement enregistrement : proposition',
  )
  assert.equal(
    a09ReloadPending.pending?.username,
    'sophie@example.com',
    'A09 rechargement enregistrement : l’identifiant de première étape n’est pas réuni au mot de passe',
  )
  assert.ok(a09ReloadPending.pending?.id, 'A09 rechargement enregistrement : proposition absente')
  const a09ReloadStored = await extensionPage.evaluate(async () => {
    const key = 'coffre.pendingSaves.v1'
    const values = await chrome.storage.session.get(key)
    return values[key]
  })
  const a09ReloadEntry = (Array.isArray(a09ReloadStored) ? a09ReloadStored : []).find(
    (entry) => entry.username === 'sophie@example.com',
  )
  assert.ok(
    a09ReloadEntry,
    'A09 rechargement enregistrement : aucun compte réuni dans la session',
  )
  assert.equal(a09ReloadEntry.password, 'mot-de-passe-sophie!')
  const a09ReloadBanner = await context.newPage()
  await a09ReloadBanner.goto(
    'chrome-extension://' +
      extensionId +
      '/save-banner.html?offer=' +
      encodeURIComponent(a09ReloadPending.pending.id),
  )
  await a09ReloadBanner.waitForFunction(
    () => document.querySelector('#banner-username')?.value === 'sophie@example.com',
    null,
    { timeout: 10_000 },
  )
  await a09ReloadBanner.locator('#banner-save').click()
  await a09ReloadBanner
    .locator('#banner-message')
    .filter({ hasText: /Enregistré|Saved/ })
    .waitFor({ timeout: 10_000 })
  await a09ReloadBanner.close()
  const a09ReloadSearch = await extensionPage.evaluate(
    ({ query }) => chrome.runtime.sendMessage({ type: 'SEARCH', query }),
    { query: 'sophie@example.com' },
  )
  const a09ReloadSaved = a09ReloadSearch.items?.find(
    (entry) => entry.username === 'sophie@example.com',
  )
  assert.ok(a09ReloadSaved, 'A09 rechargement enregistrement : le compte réuni est absent du coffre')
  const a09ReloadDetails = await extensionPage.evaluate(
    ({ id, detailsHost, url }) =>
      chrome.runtime.sendMessage({
        type: 'DETAILS',
        itemId: id,
        host: detailsHost,
        url,
      }),
    {
      id: a09ReloadSaved.id,
      detailsHost: new URL(TARGET_URL).hostname,
      url: TARGET_URL,
    },
  )
  assert.equal(a09ReloadDetails.details?.password, 'mot-de-passe-sophie!')
  await a09ReloadSave.close()

  // A09 enregistrement : l'utilisateur saisit lui-même un nouvel
  // identifiant à la première étape, puis un mot de passe à la seconde.
  // La proposition doit réunir les deux en un seul compte.
  const a09Save = await context.newPage()
  await a09Save.goto(new URL('/login-step1-spa', TARGET_URL).toString())
  await a09Save.locator('#step-username').fill('marc@example.com')
  await a09Save.getByRole('button', { name: 'Suivant' }).click()
  await a09Save.locator('#step-password').waitFor({ timeout: 10_000 })
  assert.equal(
    await a09Save.locator('#step-shown-user').innerText(),
    'marc@example.com',
  )
  await a09Save.locator('#step-password').fill('mot-de-passe-marc!')
  await a09Save.getByRole('button', { name: 'Se connecter' }).click()
  await a09Save.waitForFunction(
    () => window.__coffreReceivedStep2 === 'mot-de-passe-marc!',
    null,
    { timeout: 10_000 },
  )
  const a09SaveTab = await a09TabForMarker('/login-step1-spa')
  const a09Pending = await until(
    () =>
      extensionPage.evaluate(
        (tabId) => chrome.runtime.sendMessage({ type: 'GET_PENDING_SAVE', tabId }),
        a09SaveTab.id,
      ),
    (value) => Boolean(value?.pending?.id),
    'A09 enregistrement : proposition',
  )
  assert.equal(
    a09Pending.pending?.username,
    'marc@example.com',
    'A09 enregistrement : l’identifiant de première étape n’est pas réuni au mot de passe',
  )
  assert.ok(a09Pending.pending?.id, 'A09 enregistrement : proposition absente')
  const a09Stored = await extensionPage.evaluate(async () => {
    const key = 'coffre.pendingSaves.v1'
    const values = await chrome.storage.session.get(key)
    return values[key]
  })
  const a09Entry = (Array.isArray(a09Stored) ? a09Stored : []).find(
    (entry) => entry.username === 'marc@example.com',
  )
  assert.ok(
    a09Entry,
    'A09 enregistrement : aucun compte réuni dans la session',
  )
  assert.equal(a09Entry.password, 'mot-de-passe-marc!')
  const a09Banner = await context.newPage()
  await a09Banner.goto(
    'chrome-extension://' +
      extensionId +
      '/save-banner.html?offer=' +
      encodeURIComponent(a09Pending.pending.id),
  )
  await a09Banner.waitForFunction(
    () => document.querySelector('#banner-username')?.value === 'marc@example.com',
    null,
    { timeout: 10_000 },
  )
  await a09Banner.locator('#banner-save').click()
  await a09Banner
    .locator('#banner-message')
    .filter({ hasText: /Enregistré|Saved/ })
    .waitFor({ timeout: 10_000 })
  await a09Banner.close()
  const a09Search = await extensionPage.evaluate(
    ({ query }) => chrome.runtime.sendMessage({ type: 'SEARCH', query }),
    { query: 'marc@example.com' },
  )
  const a09Saved = a09Search.items?.find(
    (entry) => entry.username === 'marc@example.com',
  )
  assert.ok(a09Saved, 'A09 enregistrement : le compte réuni est absent du coffre')
  const a09Details = await extensionPage.evaluate(
    ({ id, detailsHost, url }) =>
      chrome.runtime.sendMessage({
        type: 'DETAILS',
        itemId: id,
        host: detailsHost,
        url,
      }),
    {
      id: a09Saved.id,
      detailsHost: new URL(TARGET_URL).hostname,
      url: TARGET_URL,
    },
  )
  assert.equal(a09Details.details?.password, 'mot-de-passe-marc!')
  await a09Save.close()
  await extensionPage.bringToFront()

  const passkeyURL = new URL('/passkey', TARGET_URL)
  if (passkeyURL.hostname === '127.0.0.1') passkeyURL.hostname = 'localhost'
  if (passkeyURL.protocol === 'https:' || passkeyURL.hostname === 'localhost') {
    const passkeyPage = await context.newPage()
    await passkeyPage.goto(passkeyURL.toString())

    const runPasskey = async (action, button, kind) => {
      await passkeyPage.evaluate(() => {
        const element = document.querySelector('#passkey-result')
        if (element) {
          delete element.dataset.kind
          element.textContent = ''
        }
      })
      const windowPromise = context.waitForEvent('page', { timeout: 30_000 })
      await passkeyPage.getByRole('button', { name: action }).click()
      const prompt = await windowPromise
      // La fenêtre de confirmation se ferme dès que la décision est envoyée :
      // déclencher le clic sans attendre la fermeture évite une course Playwright.
      await prompt
        .getByRole('button', { name: button })
        .evaluate((element) => element.click())
      await passkeyPage.waitForFunction(
        () => Boolean(document.querySelector('#passkey-result')?.dataset.kind),
        null,
        { timeout: 30_000 },
      )
      const text = await passkeyPage.locator('#passkey-result').textContent()
      if (!text || !text.trim().startsWith('{')) {
        throw new Error(`Passkey ${kind} : ${text}`)
      }
      const result = JSON.parse(text)
      assert.equal(result.kind, kind, text)
      return result
    }

    const createdPasskey = await runPasskey(
      'Créer une passkey',
      'Créer avec Coffre',
      'create',
    )
    assert.equal(createdPasskey.attachment, 'platform')
    assert.equal(createdPasskey.attestation, true)
    assert.equal(createdPasskey.publicKey, true)
    assert.deepEqual(createdPasskey.client, {
      typeOk: true,
      challengeOk: true,
      originOk: true,
      rpOk: true,
    })
    verifyRegistration(createdPasskey, passkeyURL.hostname)

    const usedPasskey = await runPasskey(
      'Se connecter',
      'Se connecter avec Coffre',
      'get',
    )
    assert.equal(usedPasskey.id, createdPasskey.id)
    assert.equal(usedPasskey.signature, true)
    assert.deepEqual(usedPasskey.client, {
      typeOk: true,
      challengeOk: true,
      originOk: true,
      rpOk: true,
    })
    verifyAssertion(createdPasskey, usedPasskey, passkeyURL.hostname)
    await app.getByRole('button', { name: /Passkeys/ }).click()
    await app
      .getByText(`Passkey · ${passkeyURL.hostname}`)
      .first()
      .waitFor({ timeout: 10_000 })

    console.log(
      'Extension : passkey créée, attestation vérifiée et assertion signée validée.',
    )
  }

  // E11a : remplissage au chargement, réservé à HTTPS et à une seule connexion.
  await app.getByRole('button', { name: 'Tous les éléments' }).first().click()
  await app.getByRole('button', { name: 'Nouvel élément' }).first().click()
  const autofillForm = app.getByRole('dialog')
  await autofillForm.getByLabel('Titre', { exact: true }).fill('Autofill')
  await autofillForm
    .getByLabel('Identifiant', { exact: true })
    .fill('autofill-user')
  await autofillForm
    .getByLabel('Mot de passe', { exact: true })
    .fill('autofill-secret!')
  await autofillForm
    .getByPlaceholder('https://exemple.com')
    .fill('https://autofill.test')
  await autofillForm.getByRole('button', { name: 'Enregistrer' }).click()
  await app
    .locator('.item-panel')
    .getByRole('heading', { name: 'Autofill' })
    .waitFor()
  await app.keyboard.press('Escape')

  const autofillHtml = `<!doctype html><html lang="fr"><body>
<form onsubmit="window.__submitted = true; event.preventDefault()">
  <input id="username" name="username" autocomplete="username" />
  <input id="password" name="password" type="password" autocomplete="current-password" />
  <input id="otp" name="otp" autocomplete="one-time-code" inputmode="numeric" />
  <button type="submit">Connexion</button>
</form>
</body></html>`
  await context.route('https://autofill.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    // A08NAV2 : le remplissage au chargement exige HTTPS (voir
    // autofillOnLoadBlocked), alors que la cible de smoke sert les pages
    // shadow en HTTP. Pour ces deux chemins, le corps servi ici est relu
    // chez la cible : un seul corps de page, celui de
    // scripts/smoke-target.mjs, pour le HTTP direct et pour le HTTPS.
    if (path === '/shadow-login' || path === '/shadow-login-nested') {
      const upstream = await fetch(new URL(path, TARGET_URL))
      assert.equal(
        upstream.ok,
        true,
        `cible de smoke injoignable pour ${path}`,
      )
      const body = await upstream.text()
      await route.fulfill({ status: 200, contentType: 'text/html', body })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: autofillHtml,
    })
  })
  await extensionPage.evaluate(() =>
    chrome.storage.local.set({ autofillOnLoad: true }),
  )
  const autofillPage = await context.newPage()
  await autofillPage.goto('https://autofill.test/')
  await autofillPage.waitForFunction(
    () =>
      document.querySelector('#username')?.value === 'autofill-user' &&
      document.querySelector('#password')?.value === 'autofill-secret!',
    null,
    { timeout: 15_000 },
  )
  const autofillState = await autofillPage.evaluate(() => ({
    otp: document.querySelector('#otp')?.value,
    submitted: window.__submitted === true,
  }))
  assert.equal(autofillState.otp, '')
  assert.equal(autofillState.submitted, false)
  // Navigation SPA : pushState vers une nouvelle URL sans rechargement,
  // puis rendu de la vue (mutation du DOM). Le remplissage au chargement
  // doit être réarmé une fois pour la nouvelle URL.
  await autofillPage.evaluate(() => {
    const username = document.querySelector('#username')
    const password = document.querySelector('#password')
    if (username) username.value = ''
    if (password) password.value = ''
    history.pushState({}, '', '/connexion')
    document.body.appendChild(document.createElement('span'))
  })
  await autofillPage.waitForFunction(
    () =>
      document.querySelector('#username')?.value === 'autofill-user' &&
      document.querySelector('#password')?.value === 'autofill-secret!',
    null,
    { timeout: 15_000 },
  )
  const spaAutofillState = await autofillPage.evaluate(() => ({
    otp: document.querySelector('#otp')?.value,
    submitted: window.__submitted === true,
  }))
  assert.equal(spaAutofillState.otp, '')
  assert.equal(spaAutofillState.submitted, false)
  // Une mutation du DOM sans changement d’URL ne réarme pas le remplissage :
  // les champs vidés doivent le rester (pas de reboucle d’auto-remplissage).
  await autofillPage.evaluate(() => {
    const username = document.querySelector('#username')
    const password = document.querySelector('#password')
    if (username) username.value = ''
    if (password) password.value = ''
    document.body.appendChild(document.createElement('span'))
  })
  await new Promise((resolve) => setTimeout(resolve, 2_000))
  const domLoopState = await autofillPage.evaluate(() => ({
    username: document.querySelector('#username')?.value,
    password: document.querySelector('#password')?.value,
  }))
  assert.equal(domLoopState.username, '')
  assert.equal(domLoopState.password, '')
  // A08NAV2 : même opt-in, toujours actif, mais navigation vers la page
  // shadow (/shadow-login servie en HTTPS sur ce domaine, corps relu
  // depuis la cible de smoke par la route ci-dessus) et aucune
  // interaction menu/popup dans ce segment : ni FILL, ni
  // RUN_CONTEXT_MENU. Seul le remplissage au chargement
  // (extension/content.ts maybeAutofillOnLoad, puis le service worker)
  // peut remplir les champs du shadow root.
  const autofillShadowPage = await context.newPage()
  await autofillShadowPage.goto('https://autofill.test/shadow-login')
  await autofillShadowPage.bringToFront()
  await autofillShadowPage.waitForFunction(
    () => {
      const root = document.querySelector('#shadow-login-host')?.shadowRoot
      return (
        root?.querySelector('#username')?.value === 'autofill-user' &&
        root?.querySelector('#password')?.value === 'autofill-secret!'
      )
    },
    null,
    { timeout: 15_000 },
  )
  const autofillShadowState = await autofillShadowPage.evaluate(() => ({
    hasLightUsername: document.querySelector('#username') !== null,
    submitted: window.__coffreShadowSubmitted === true,
  }))
  assert.equal(autofillShadowState.hasLightUsername, false)
  assert.equal(autofillShadowState.submitted, false)
  await autofillShadowPage.close()
  console.log(
    'Extension : remplissage au chargement dans un shadow root ouvert validé.',
  )
  await extensionPage.evaluate(() =>
    chrome.storage.local.set({ autofillOnLoad: false }),
  )
  await context.unroute('https://autofill.test/**')
  await autofillPage.close()
  console.log('Extension : remplissage au chargement validé.')

  await app.getByRole('button', { name: 'Verrouiller' }).first().click()
  const locked = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'GET_STATUS' }),
  )
  assert.equal(locked.unlocked, false)
  await extensionPage.bringToFront()
  const lockedMenu = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'CONTEXT_MENU_SNAPSHOT' }),
  )
  assert.deepEqual(
    lockedMenu.model.map((entry) => entry.id),
    ['unlock'],
  )

  // Sans application desktop, le déverrouillage ouvre/active l’onglet Coffre.
  const tabUnlock = await extensionPage.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'UNLOCK_REQUEST' }),
  )
  assert.equal(tabUnlock.ok, true)
  assert.equal(tabUnlock.pending, true)
  assert.equal(tabUnlock.mode, 'tab')

  // E5 : l’accueil s’ouvre à l’installation et les réglages complets
  // persistent bien les choix.
  const installedTabs = await extensionPage.evaluate(() => chrome.tabs.query({}))
  assert.ok(
    installedTabs.some((tab) => tab.url?.includes('/welcome.html')),
    'welcome.html n’a pas été ouvert à l’installation',
  )
  const welcome = await context.newPage()
  await welcome.goto(
    `chrome-extension://${extensionId}/welcome.html?mode=install`,
  )
  await welcome
    .locator('h1')
    .filter({ hasText: /Bienvenue|Welcome/ })
    .waitFor()
  assert.ok((await welcome.locator('#welcome-shortcuts li').count()) >= 4)
  await welcome.locator('input[name="app-mode"][value="web"]').check()
  await welcome.locator('input[name="activation"][value="all"]').check()
  const welcomeClosed = welcome.waitForEvent('close', { timeout: 5000 }).catch(
    () => null,
  )
  await welcome.locator('#finish').click()
  await welcomeClosed
  const welcomeSettings = await extensionPage.evaluate(() =>
    chrome.storage.local.get(['appMode', 'activationMode']),
  )
  assert.equal(welcomeSettings.appMode, 'web')
  assert.equal(welcomeSettings.activationMode, 'all')

  const updatePage = await context.newPage()
  await updatePage.goto(
    `chrome-extension://${extensionId}/welcome.html?mode=update`,
  )
  await updatePage.locator('#update-note').waitFor()
  assert.equal(await updatePage.locator('#install-flow').isVisible(), false)
  await updatePage.close()

  const options = await context.newPage()
  await options.goto(`chrome-extension://${extensionId}/options.html`)
  await options.locator('h1').waitFor()
  await options.locator('#inline-menu').uncheck()
  await options.locator('#save-banner').uncheck()
  const optionSettings = await until(
    () =>
      extensionPage.evaluate(() =>
        chrome.storage.local.get(['inlineMenu', 'saveBanner']),
      ),
    (value) => value.inlineMenu === false && value.saveBanner === false,
    'Options : réglages enregistrés',
  )
  assert.equal(optionSettings.inlineMenu, false)
  assert.equal(optionSettings.saveBanner, false)
  await options.close()

  console.log('Extension : recherche, remplissage et verrouillage validés.')
} catch (error) {
  // Afficher l’erreur explicitement : sous xvfb-run, un échec pouvait
  // terminer le job sans aucun message.
  console.error('Extension : échec du parcours.', error)
  process.exitCode = 1
} finally {
  // Le nettoyage ne doit jamais faire échouer un parcours réussi : Chrome
  // peut encore écrire dans le profil (crashpad, cache) juste après close().
  await context.close().catch((error) => {
    console.warn('Extension : fermeture du navigateur incomplète.', error)
  })
  try {
    rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  } catch (error) {
    console.warn('Extension : profil temporaire non supprimé.', error)
  }
}
