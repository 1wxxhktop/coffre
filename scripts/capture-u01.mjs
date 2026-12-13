import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U01 — l'assistant de migration est implémenté : les captures
// « après » sont régénérées depuis l'UI réelle, parcours complet headless
// (choix du gestionnaire, export guidé, fichier CSV de test, aperçu,
// doublon copié, confirmation par case, rapport, rappel de suppression).
// Aucun contenu d'assistant fabriqué : tout le contenu visible vient de
// l'UI réelle, pilotée par les rôles et libellés visibles. Deux gestes
// touchent le DOM sans fabriquer de contenu : scrollIntoView (cadrage de
// l'assistant avant capture) et un script d'initialisation du thème
// (addInitScript) posé avant la navigation.
// Les captures « avant » (12, phase maquettes, contre l'ancien parcours à
// résumé unique) sont conservées telles quelles dans docs/screenshots/u01/ ;
// elles ne sont plus régénérables depuis l'UI actuelle.
// Usage : node scripts/capture-u01.mjs [apres|tout]
// Chromium headless uniquement ; jamais de smoke headed local.

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4329
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u01')
const PASSWORD = 'phrase de passe de test solide'
const MODE = process.argv[2] ?? 'apres'
if (!['apres', 'tout'].includes(MODE)) {
  throw new Error("mode attendu : 'apres' (ou 'tout')")
}
const FORMATS = [
  { label: '1366x860', width: 1366, height: 860 },
  { label: '390x844', width: 390, height: 844 },
]
const THEMES = [
  { label: 'clair', value: 'light' },
  { label: 'sombre', value: 'dark' },
]
const NOMS = ['choisir', 'exporter', 'apercu', 'doublons', 'confirmation', 'rapport-non-repris', 'supprimer-fichier']

await mkdir(OUT, { recursive: true })

const server = spawn(
  'bun',
  ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
)
let serverLog = ''
server.stdout.on('data', (d) => { serverLog += d })
server.stderr.on('data', (d) => { serverLog += d })
async function waitServer() {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error('Vite arrêté tôt : ' + serverLog.slice(-2000))
    try {
      const res = await fetch(BASE + '/')
      if (res.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('Vite injoignable : ' + serverLog.slice(-2000))
}

function assertEgal(reel, attendu, contexte) {
  if (JSON.stringify(reel) !== JSON.stringify(attendu)) {
    throw new Error(
      contexte + ' : attendu ' + JSON.stringify(attendu) + ', reçu ' + JSON.stringify(reel),
    )
  }
}
function assertVrai(cond, contexte) {
  if (!cond) throw new Error('assertion fausse : ' + contexte)
}

async function assertDimensionsFichier(file, width, height) {
  const buf = await readFile(file)
  const w = buf.readUInt32BE(16)
  const h = buf.readUInt32BE(20)
  assertEgal({ w, h }, { w: width, h: height }, 'dimensions PNG ' + path.basename(file))
}

async function assertSansDebordement(page, tag) {
  const info = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  assertVrai(info.scrollWidth <= info.innerWidth + 1, 'débordement horizontal ' + tag)
}

async function shot(page, name, format) {
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 12_000 }).catch(() => {})
  await page.waitForTimeout(350)
  const file = path.join(OUT, name)
  await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' })
  await assertDimensionsFichier(file, format.width, format.height)
  console.log('capture', name, format.width + 'x' + format.height)
}

async function createVault(page) {
  await page.goto(BASE + '/')
  await page.getByRole('heading', { name: 'Créer votre coffre' }).waitFor()
  await page.getByLabel('Nom du coffre').fill('Personnel')
  await page.getByLabel('Mot de passe maître').fill(PASSWORD)
  await page.getByLabel('Confirmer le mot de passe').fill(PASSWORD)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Créer mon coffre' }).click()
  await page.locator('.dashboard').waitFor({ timeout: 45_000 })
}

async function newItemButton(page) {
  const candidates = [
    page.locator('.mobile-tab-create'),
    page.locator('.dashboard__quick-actions').getByRole('button', { name: 'Nouvel élément' }),
    page.locator('.empty__actions').getByRole('button', { name: 'Ajouter un élément' }),
    page.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }),
  ]
  for (const c of candidates) {
    if (await c.isVisible().catch(() => false)) return c
  }
  return candidates[candidates.length - 1]
}

async function addLogin(page, title, username, password) {
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Nouvel élément' }).waitFor()
  await dialog.getByLabel('Titre', { exact: true }).fill(title)
  await dialog.getByLabel('Identifiant', { exact: true }).fill(username)
  await dialog.getByLabel('Mot de passe', { exact: true }).fill(password)
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.locator('.item-panel').getByRole('heading', { name: title }).waitFor()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}

async function openSettingsBackup(page) {
  await page.getByRole('button', { name: 'Réglages' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Réglages' }).waitFor()
  await dialog.getByRole('button', { name: 'Sauvegarde et import', exact: true }).click()
  await dialog.getByRole('heading', { name: 'Sauvegarde et import' }).waitFor()
  await dialog.getByRole('heading', { name: 'Assistant de migration' }).waitFor()
  return dialog
}

async function capturesApres(page, format, theme) {
  const tag = format.label + ' ' + theme.label
  const wizard = page.locator('[data-migration-wizard]')
  const captureEtape = async (index) => {
    await wizard.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.waitForTimeout(300)
    assertEgal(await wizard.getAttribute('data-migration-step'), String(index + 1), 'étape ' + tag)
    await assertSansDebordement(page, 'étape ' + (index + 1) + ' ' + tag)
    await shot(
      page,
      'apres-etape' + (index + 1) + '-' + NOMS[index] + '-' + format.label + '-' + theme.label + '.png',
      format,
    )
  }

  // Étape 1 : les 16 gestionnaires et l'entrée « Je ne sais pas / autre CSV ».
  assertEgal(await wizard.locator('input[name="migration-manager"]').count(), 17, 'gestionnaires + inconnu ' + tag)
  await captureEtape(0)

  // Étape 2 : instructions courtes puis choix du fichier en fin d'étape.
  await wizard.getByRole('radio', { name: /CSV générique/ }).check()
  await wizard.getByRole('button', { name: 'Continuer' }).click()
  await captureEtape(1)

  const csv = [
    'name,url,username,password,notes',
    'GitHub,https://github.com,studio26,ancien-mot-de-passe,Compte existant',
    'Banque,https://banque.fr,client,secret-banque-1,Compte bancaire',
    'Ancien forum,https://forum.example,ada,secret-forum-1,',
  ].join('\n')
  await wizard.locator('input[type="file"][accept*=".csv"]').setInputFiles({
    name: 'export.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await wizard.getByRole('button', { name: 'Voir l’aperçu' }).waitFor({ state: 'visible' })

  // Étape 3 : aperçu détaillé, jamais de mot de passe.
  await wizard.getByRole('button', { name: 'Voir l’aperçu' }).click()
  assertEgal(await wizard.locator('[data-import-preview-item]').count(), 3, 'aperçu par élément ' + tag)
  const apercu = await wizard.innerText()
  assertVrai(!apercu.includes('ancien-mot-de-passe'), 'mot de passe absent de l’aperçu ' + tag)
  assertVrai(!apercu.includes('secret-banque-1'), 'mot de passe absent de l’aperçu ' + tag)
  await captureEtape(2)

  // Étape 4 : doublons par élément — GitHub en copie, Banque ignoré (défaut).
  await wizard.getByRole('button', { name: 'Voir les doublons' }).click()
  assertEgal(await wizard.locator('[data-migration-duplicate]').count(), 2, 'doublons ' + tag)
  await wizard
    .locator('[data-migration-duplicate="0"]')
    .getByRole('radio', { name: /Importer une copie/ })
    .check()
  await captureEtape(3)

  // Étape 5 : confirmation explicite avant toute écriture.
  await wizard.getByRole('button', { name: 'Continuer' }).click()
  await wizard
    .locator('.checkbox')
    .filter({ hasText: 'Je confirme' })
    .locator('input[type="checkbox"]')
    .check()
  await captureEtape(4)

  await wizard.getByRole('button', { name: 'Importer définitivement' }).click()
  await wizard.getByText(/éléments ajoutés au coffre/).waitFor({ timeout: 45_000 })

  // Étape 6 : rapport regroupé par raison.
  assertVrai((await wizard.locator('[data-non-repris]').count()) >= 1, 'non-repris motivés ' + tag)
  await captureEtape(5)

  // Étape 7 : rappel de suppression du fichier exporté.
  await wizard.getByRole('button', { name: 'Continuer' }).click()
  await captureEtape(6)
  await wizard.getByRole('button', { name: 'J’ai supprimé le fichier exporté' }).click()
}

const browser = await chromium.launch()
try {
  await waitServer()
  for (const format of FORMATS) {
    for (const theme of THEMES) {
      const tag = format.label + ' ' + theme.label
      console.log('—', tag, '(mode ' + MODE + ')')
      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
      })
      await context.addInitScript((value) => {
        localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
      }, theme.value)
      const page = await context.newPage()
      try {
        await createVault(page)
        await addLogin(page, 'GitHub', 'studio26', 'TresLongMotDePasseUnique!42xyz-2026')
        await page.getByRole('button', { name: 'Tableau de bord' }).click().catch(() => {})
        await addLogin(page, 'Banque', 'client', 'TresLongMotDePasseUnique!43xyz-2026')
        const settings = await openSettingsBackup(page)
        assertVrai(await settings.locator('[data-migration-wizard]').isVisible(), 'assistant visible ' + tag)
        await capturesApres(page, format, theme)
      } finally {
        await context.close()
      }
    }
  }
} finally {
  await browser.close().catch(() => {})
  server.kill('SIGTERM')
  setTimeout(() => { try { server.kill('SIGKILL') } catch {} }, 1500)
}