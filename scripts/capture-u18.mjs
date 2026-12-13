import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U18 apres implementation : tableau de bord reel d'un coffre
// vide puis apres le premier element, bureau 1366x860 et mobile 390x844,
// themes clair et sombre, via le harnais Playwright du depot.
// Aucune manipulation du DOM dans le chemin apres : les etapes lues sont
// celles rendues par l'UI implementee, et leurs etats viennent des etats
// reels du harnais (elements presents ou non). Sur le harnais web,
// l'extension est indisponible : l'etape correspondante est masquee et
// les captures montrent donc deux etapes.
// Les captures avant-* (code d'avant U18) et apres-coches-* (maquettes
// simulees de la PR #213, que le harnais web ne peut pas produire
// reellement) sont conservees telles quelles dans le depot.
// Usage : node scripts/capture-u18.mjs [apres|tout]
// Aucune capture headed : Chromium headless uniquement.

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4318
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u18')
const PASSWORD = 'phrase de passe de test solide'
const MODE = process.argv[2] ?? 'apres'
if (!['apres', 'tout'].includes(MODE)) {
  throw new Error('mode attendu : apres ou tout (les captures avant sont historiques)')
}
const FORMATS = [
  { label: '1366x860', width: 1366, height: 860 },
  { label: '390x844', width: 390, height: 844 },
]
const THEMES = [
  { label: 'clair', value: 'light' },
  { label: 'sombre', value: 'dark' },
]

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
    if (server.exitCode !== null) throw new Error('Vite arrete tot : ' + serverLog.slice(-2000))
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
      contexte + ' : attendu ' + JSON.stringify(attendu) + ', recu ' + JSON.stringify(reel),
    )
  }
}

async function assertDimensionsFichier(file, width, height) {
  const buf = await readFile(file)
  const w = buf.readUInt32BE(16)
  const h = buf.readUInt32BE(20)
  assertEgal({ w, h }, { w: width, h: height }, 'dimensions PNG ' + path.basename(file))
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
}

async function openDashboard(page) {
  const sidebarButton = page.getByRole('button', { name: 'Tableau de bord' }).first()
  if (await sidebarButton.isVisible().catch(() => false)) {
    await sidebarButton.click()
  } else {
    await page.getByRole('button', { name: 'Accueil' }).first().click()
  }
  await page.locator('.dashboard').waitFor()
}

async function releveEtapes(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
    }
    const section = document.querySelector('[data-first-steps]')
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordement: document.documentElement.scrollWidth > innerWidth + 1,
      sectionPresente: Boolean(section),
      sectionVisible: visible(section),
      reduit: Boolean(section?.classList.contains('dashboard-steps--reduced')),
      heroUneColonne: Boolean(
        document.querySelector('.dashboard__hero')?.classList.contains('dashboard__hero--single'),
      ),
      statsPresentes: document.querySelectorAll('.dashboard__stats').length,
      santePresente: document.querySelectorAll('.dashboard__health').length,
      grillePresente: document.querySelectorAll('.dashboard__grid').length,
      etapes: [...document.querySelectorAll('[data-first-step]')].map((el) => ({
        id: el.getAttribute('data-first-step'),
        etat: el.getAttribute('data-state'),
        titre: el.querySelector('strong')?.textContent.trim(),
        visible: visible(el),
        bas: Math.round(el.getBoundingClientRect().bottom),
        actions: [...el.querySelectorAll('button')].map((b) => b.textContent.trim()),
        aideVisible: visible(el.querySelector('.dashboard-steps__hint')),
      })),
      masquerVisible: visible(
        [...document.querySelectorAll('[data-first-steps] button')].find(
          (b) => b.textContent.trim() === 'Masquer',
        ),
      ),
    }
  })
}

function verifieEtapes(info, tag, format, attendu) {
  console.log('PREUVE après réel', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport ' + tag)
  assertEgal(info.debordement, false, 'débordement horizontal ' + tag)
  assertEgal(info.sectionVisible, true, 'carte premiers pas visible ' + tag)
  assertEgal(info.reduit, attendu.reduit, 'format réduit ' + tag)
  assertEgal(info.etapes.map((e) => e.id), attendu.ids, 'étapes ' + tag)
  assertEgal(info.etapes.map((e) => e.etat), attendu.etats, 'états ' + tag)
  assertEgal(info.etapes.map((e) => e.visible), attendu.ids.map(() => true), 'visibilité ' + tag)
  assertEgal(info.masquerVisible, true, 'bouton Masquer ' + tag)
  assertEgal(info.statsPresentes, attendu.stats, 'stats présentes ' + tag)
  assertEgal(info.santePresente, attendu.stats, 'anneau présent ' + tag)
  assertEgal(info.grillePresente, attendu.stats, 'grille présente ' + tag)
  assertEgal(info.heroUneColonne, attendu.heroUneColonne, 'hero une colonne ' + tag)
  assertEgal(
    info.etapes.map((e) => e.aideVisible),
    attendu.ids.map(() => !attendu.reduit),
    'aides visibles seulement en format complet ' + tag,
  )
  const limiteBas = format.width < 768 ? format.height - 76 : format.height
  for (const e of info.etapes) {
    if (!(e.bas <= limiteBas)) {
      throw new Error('étape hors viewport utile ' + tag + ' : ' + e.id + ' bas=' + e.bas + ' limite=' + limiteBas)
    }
  }
}

const browser = await chromium.launch()
try {
  await waitServer()
  for (const format of FORMATS) {
    for (const theme of THEMES) {
      const tag = format.label + ' ' + theme.label
      console.log('—', tag)
      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
      })
      await context.addInitScript((value) => {
        localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
      }, theme.value)
      const page = await context.newPage()
      try {
        await createVault(page)
        await page.waitForTimeout(400)
        await page.locator('[data-first-steps]').waitFor()

        // Coffre reellement vide : harnais web = etape extension masquee.
        verifieEtapes(await releveEtapes(page), 'vide ' + tag, format, {
          reduit: false,
          ids: ['importer', 'recuperation'],
          etats: ['a-faire', 'a-faire'],
          stats: 0,
          heroUneColonne: true,
        })
        await shot(page, 'apres-' + format.label + '-' + theme.label + '.png', format)

        await addLogin(page, 'GitHub', 'studio26', 'TresLongMotDePasseUnique!42xyz-2026')
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
        await openDashboard(page)
        await page.waitForTimeout(400)
        await page.locator('[data-first-steps]').waitFor()

        // Premier element cree pour de vrai : etape 1 cochee d'apres
        // l'etat reel, statistiques restaurees, format reduit.
        verifieEtapes(await releveEtapes(page), 'premier élément ' + tag, format, {
          reduit: true,
          ids: ['importer', 'recuperation'],
          etats: ['fait', 'a-faire'],
          stats: 1,
          heroUneColonne: false,
        })
        await shot(
          page,
          'apres-premier-element-' + format.label + '-' + theme.label + '.png',
          format,
        )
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
console.log('termine apres reel')
