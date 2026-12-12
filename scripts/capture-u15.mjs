import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U15 : fiche connexion avant/après, bureau et mobile.
// Avant : état réel d’avant U15, via le harnais Playwright du dépôt.
// Après : UI réelle implémentée (aucune manipulation du DOM) — les captures
// « apres » ne se régénèrent qu’avec le code U15 en place. Aucune requête ajoutée.
// Usage : node scripts/capture-u15.mjs avant|apres|tout

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4315
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u15')
const PASSWORD = 'phrase de passe de test solide'
const LOGIN_PASSWORD = 'TresLongMotDePasseUnique!42xyz-2026'
const MODE = process.argv[2] ?? 'tout'
const FORMATS = [
  { label: '1366x860', width: 1366, height: 860 },
  { label: '390x844', width: 390, height: 844 },
]
const THEMES = [
  { label: 'clair', value: 'light' },
  { label: 'sombre', value: 'dark' },
]

await mkdir(OUT, { recursive: true })

const server = spawn('bun', ['run', 'dev', '--', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
})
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

async function addLogin(page, title, username, url, password = LOGIN_PASSWORD) {
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Nouvel élément' }).waitFor()
  await dialog.getByLabel('Titre', { exact: true }).fill(title)
  await dialog.getByLabel('Identifiant', { exact: true }).fill(username)
  await dialog.getByLabel('Mot de passe', { exact: true }).fill(password)
  if (url) await dialog.getByPlaceholder('https://exemple.com').fill(url)
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  const panel = page.locator('.item-panel')
  await panel.getByRole('heading', { name: title }).waitFor()
  await panel.getByRole('button', { name: 'Copier le mot de passe' }).waitFor()
  return panel
}

async function shot(page, name) {
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 12_000 }).catch(() => {})
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(OUT, name), animations: 'disabled', caret: 'hide' })
  console.log('capture', name)
}

async function proof(page, tag) {
  const info = await page.evaluate(() => {
    const describe = (root) => [...root.querySelectorAll('button')].map((b) => ({
      label: b.getAttribute('aria-label') || b.textContent.trim(),
      classes: b.className,
    }))
    const primary = document.querySelector('.item-panel__primary')
    const actions = document.querySelector('.item-panel__actions')
    const menu = document.querySelector('.menu__panel')
    return {
      primary: primary ? describe(primary) : [],
      actions: actions ? describe(actions) : [],
      ouvrirLeSite: document.querySelectorAll('.item-panel button[aria-label="Ouvrir le site"]').length,
      aliasDansLesActions: actions ? actions.querySelectorAll('button[aria-label="Alias e-mail"]').length : 0,
      aliasDansLeMenu: menu ? [...menu.querySelectorAll('button')].filter((b) => b.textContent.includes('Alias e-mail')).length : 0,
    }
  })
  console.log('PREUVE', tag, JSON.stringify(info))
  return info
}

// Après U15 implémenté : Modifier en secondaire sur la ligne du titre,
// « Copier le mot de passe » en primaire dans les actions, « Ouvrir le site »
// seulement si une adresse sûre existe, « Alias e-mail » dans le menu « … ».
const browser = await chromium.launch()
try {
  await waitServer()
  for (const format of FORMATS) {
    for (const theme of THEMES) {
      const context = await browser.newContext({ viewport: { width: format.width, height: format.height } })
      await context.addInitScript((value) => {
        localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
      }, theme.value)
      const page = await context.newPage()
      await createVault(page)
      const panel = await addLogin(page, 'GitHub', 'studio26', 'https://github.com/login')
      const tag = format.label + ' ' + theme.label
      if (MODE === 'avant' || MODE === 'tout') {
        await proof(page, 'avant ' + tag)
        await shot(page, 'avant-' + format.label + '-' + theme.label + '.png')
      }
      if (MODE === 'apres' || MODE === 'tout') {
        await proof(page, 'après avec adresse ' + tag)
        await shot(page, 'apres-' + format.label + '-' + theme.label + '.png')
        if (format.label === '1366x860' && theme.label === 'clair') {
          await panel.getByRole('button', { name: 'Plus d’actions' }).click()
          await page.locator('.menu__panel').waitFor()
          await page.waitForTimeout(300)
          await proof(page, 'après menu ' + tag)
          await shot(page, 'apres-menu-1366x860-clair.png')
          await page.keyboard.press('Escape')
          await page.locator('.menu__panel').waitFor({ state: 'detached' }).catch(() => {})
        }
        const panel2 = await addLogin(page, 'Compte local', 'marie', '', 'AutreTresLongMotDePasseUnique!42xyz-2027')
        await proof(page, 'après sans adresse ' + tag)
        await shot(page, 'apres-sans-adresse-' + format.label + '-' + theme.label + '.png')
        void panel2
      }
      await context.close()
    }
  }
} finally {
  await browser.close().catch(() => {})
  server.kill('SIGTERM')
  setTimeout(() => { try { server.kill('SIGKILL') } catch {} }, 1500)
}
console.log('termine', MODE)
