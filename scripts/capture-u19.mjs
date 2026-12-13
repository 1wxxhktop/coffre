import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U19 après implémentation : harnais Playwright réel, Chromium
// headless uniquement (aucun lancement headed, aucun
// scripts/smoke-extension.mjs). Coffre de démonstration créé par l'UI
// réelle : 2 connexions (GitHub, mot de passe fort, avec URL ; Ancien
// forum, mot de passe faible, sans URL) et 1 compte et carte.
// Les captures apres-* viennent de l'UI réelle, sans aucune manipulation
// DOM : les seuls evaluate() sont des relevés en lecture seule.
// Les captures avant-* commises en phase maquettes (PR #217) sont la
// preuve historique de l'état d'avant U19 ; ce script ne les régénère
// plus (elles ne refléteraient plus l'ancien comportement).
// Formats 1366x860 et 390x844, thèmes clair et sombre. Les dimensions
// PNG sont vérifiées dans ce script.
// Usage : node scripts/capture-u19.mjs

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4319
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u19')
const PASSWORD = 'phrase de passe de test solide'
const FORMATS = [
  { label: '1366x860', width: 1366, height: 860 },
  { label: '390x844', width: 390, height: 844 },
]
const THEMES = [
  { label: 'clair', value: 'light' },
  { label: 'sombre', value: 'dark' },
]
// Types de la barre latérale sans aucun élément dans le coffre de demo.
const TYPES_VIDES = [
  'Notes',
  'Identités',
  'Passkeys',
  'Clés SSH',
  'Wi-Fi',
  'Identifiants d’API',
  'Licences logicielles',
  'Documents',
  'Codes de secours',
]
// Types vides regroupés quand Wi-Fi est le type affiché : tous sauf Wi-Fi.
const TYPES_VIDES_REGROUPES = TYPES_VIDES.filter((label) => label !== 'Wi-Fi')
const TYPES_ALL_LABELS = [
  'Connexions',
  'Notes',
  'Identités',
  'Comptes et cartes',
  'Passkeys',
  'Clés SSH',
  'Wi-Fi',
  'Identifiants d’API',
  'Licences logicielles',
  'Documents',
  'Codes de secours',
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
    page.locator('.empty__actions').getByRole('button', { name: 'Ajouter un élément' }),
    page.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }),
  ]
  for (const c of candidates) {
    if (await c.isVisible().catch(() => false)) return c
  }
  return candidates[candidates.length - 1]
}

async function selectItemType(page, label) {
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('radiogroup', { name: 'Type d’élément' }).waitFor({ state: 'visible' })
  await page.waitForTimeout(250)
  const radio = dialog.getByRole('radio', { name: label })
  if ((await radio.count()) > 0) {
    await radio.click()
    return
  }
  await dialog.getByRole('button', { name: 'Plus de types d’éléments' }).click()
  await page.getByRole('menuitemradio', { name: label }).click()
}

async function closePanel(page) {
  await page.keyboard.press('Escape')
  await page.locator('.item-panel').waitFor({ state: 'detached', timeout: 15_000 })
  await page.waitForTimeout(300)
}

async function addLogin(page, title, username, password, url = '') {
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
  await page.locator('.item-panel').getByRole('heading', { name: title }).waitFor()
  await closePanel(page)
}

async function addBankAccount(page) {
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Nouvel élément' }).waitFor()
  await selectItemType(page, 'Compte et carte')
  await dialog.getByLabel('Titre', { exact: true }).fill('Compte courant')
  await dialog.getByLabel('Titulaire du compte').fill('Ada Lovelace')
  await dialog.getByLabel('IBAN', { exact: true }).fill('FR76 3000 6000 0112 3456 7890 189')
  await dialog.getByLabel('Titulaire de la carte').fill('Ada Lovelace')
  await dialog.getByLabel('Numéro de carte').fill('4242 4242 4242 4242')
  await dialog.getByLabel('Expiration').fill('1229')
  await dialog.getByLabel('CVC').fill('123')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  await page.locator('.item-panel').getByRole('heading', { name: 'Compte courant' }).waitFor()
  await closePanel(page)
}

// Coffre rempli de demonstration : 2 connexions (une faible, sans 2FA)
// et 1 compte et carte. Tous les autres types restent vides.
async function seedVault(page) {
  await addLogin(page, 'GitHub', 'studio26', 'TresLongMotDePasseUnique!42xyz-2026', 'https://github.com/login')
  await addLogin(page, 'Ancien forum', 'ada', 'abc123')
  await addBankAccount(page)
}

async function openDashboard(page) {
  const sidebarButton = page.locator('.sidebar').getByRole('button', { name: 'Tableau de bord' }).first()
  if (await sidebarButton.isVisible().catch(() => false)) {
    await sidebarButton.click()
  } else {
    await page.getByRole('button', { name: 'Accueil' }).first().click()
  }
  await page.locator('.dashboard').waitFor()
  await page.waitForTimeout(300)
}

async function openSidebarMobile(page) {
  if ((await page.locator('.sidebar.is-open').count()) > 0) return
  const menu = page.locator('.topbar__menu')
  await menu.click()
  await page.locator('.sidebar.is-open').waitFor({ timeout: 10_000 })
  await page.waitForTimeout(350)
}

// Navigation réelle vers le type vide Wi-Fi : déplier « Autres types »,
// cliquer Wi-Fi, puis replier le groupe (préférence réelle, par clics).
async function openWifiFilter(page, mobile) {
  if (mobile) await openSidebarMobile(page)
  const toggle = page.locator('[data-other-types-toggle]')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await page.locator('.sidebar__nav').getByRole('button', { name: 'Wi-Fi' }).click()
  await page.waitForTimeout(500)
  if (mobile) await openSidebarMobile(page)
  const toggle2 = page.locator('[data-other-types-toggle]')
  if ((await toggle2.getAttribute('aria-expanded')) === 'true') await toggle2.click()
  await page.waitForTimeout(350)
}

// ---------------------------------------------------------------------
// Relevés DOM en lecture seule (aucune manipulation)
// ---------------------------------------------------------------------

async function releveApresAccueil(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return (
        s.display !== 'none' &&
        s.visibility !== 'hidden' &&
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.left < innerWidth
      )
    }
    const nomBouton = (b) =>
      (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ')
    const carteAvecTitre = (titre) =>
      [...document.querySelectorAll('.dashboard-card h3')]
        .find((h) => h.textContent.trim() === titre)
        ?.closest('.dashboard-card')
    const recherche = document.querySelector('.topbar .search')
    const recents = document.querySelector('[data-dashboard-recents]')
    const securite = document.querySelector('[data-security-actions]')
    const stockage = carteAvecTitre('Stockage')
    const haut = (el) => (el ? Math.round(el.getBoundingClientRect().top) : null)
    const bas = (el) => (el ? Math.round(el.getBoundingClientRect().bottom) : null)
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordementHorizontal: document.documentElement.scrollWidth > innerWidth + 1,
      nouvelElementVisibles: [...document.querySelectorAll('button')]
        .filter((b) => visible(b) && nomBouton(b).includes('Nouvel élément'))
        .map((b) => nomBouton(b)),
      ordreTops: {
        recherche: haut(recherche),
        recents: haut(recents),
        securite: haut(securite),
      },
      rechercheVisible: visible(recherche),
      recentsVisible: visible(recents),
      recentsElements: recents
        ? [...recents.querySelectorAll('.dashboard-item strong')].map((s) => s.textContent.trim())
        : [],
      securiteVisible: visible(securite),
      securiteBas: bas(securite),
      actionsSecurite: securite
        ? [...securite.querySelectorAll('.dashboard-watch__row')]
            .filter(visible)
            .map((el) => ({
              libelle: el.querySelector('.dashboard-watch__body strong')?.textContent.trim(),
              compteur: Number(el.querySelector('.dashboard-watch__count')?.textContent.trim()),
            }))
        : [],
      statsVisibles: [...document.querySelectorAll('.dashboard-stat')].filter(visible).length,
      compteursZeroVisibles: [...document.querySelectorAll('.dashboard-watch__count')]
        .filter((el) => visible(el) && el.textContent.trim() === '0').length,
      heroVisible: visible(document.querySelector('.dashboard__hero')),
      stockageVisible: visible(stockage),
      premiersPasVisible: visible(document.querySelector('[data-first-steps]')),
    }
  })
}

async function releveApresBarre(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return (
        s.display !== 'none' &&
        s.visibility !== 'hidden' &&
        r.width > 0 &&
        r.height > 0 &&
        r.right > 0 &&
        r.left < innerWidth
      )
    }
    const libelle = (el) => el.getAttribute('aria-label') || el.textContent.trim()
    const nav = document.querySelector('.sidebar__nav')
    const toggle = document.querySelector('[data-other-types-toggle]')
    const conteneur = document.querySelector('[data-other-types-group]')
    const boutons = nav ? [...nav.querySelectorAll('.sidebar__item')] : []
    const directs = nav
      ? [...nav.children].filter((el) => el.classList.contains('sidebar__item'))
      : []
    const courant = directs.find((el) => el.classList.contains('is-active'))
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordementHorizontal: document.documentElement.scrollWidth > innerWidth + 1,
      autresTypes: toggle
        ? {
            libelle: toggle.textContent.trim().replace(/\s+/g, ' '),
            ariaExpanded: toggle.getAttribute('aria-expanded'),
            visible: visible(toggle),
          }
        : null,
      groupeVisible: visible(conteneur),
      typesDansGroupe: conteneur
        ? [...conteneur.querySelectorAll('.sidebar__item')].map(libelle)
        : [],
      typesDirectsVisibles: directs.filter(visible).map(libelle),
      typeCourant: courant
        ? { libelle: libelle(courant), actif: courant.classList.contains('is-active'), visible: visible(courant) }
        : null,
      tousTypesDansDom: boutons.map(libelle),
    }
  })
}

function verifieApresAccueil(info, format, tag) {
  console.log('PREUVE après accueil (UI réelle)', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport ' + tag)
  assertEgal(info.debordementHorizontal, false, 'débordement horizontal ' + tag)
  assertEgal(info.nouvelElementVisibles.length, 1, 'un seul Nouvel élément visible ' + tag)
  assertEgal(info.rechercheVisible, true, 'recherche visible ' + tag)
  assertEgal(info.recentsVisible, true, 'comptes récents visibles ' + tag)
  assertEgal(info.securiteVisible, true, 'actions de sécurité visibles ' + tag)
  if (!(info.ordreTops.recherche < info.ordreTops.recents && info.ordreTops.recents < info.ordreTops.securite)) {
    throw new Error('ordre des blocs recherche < récents < sécurité non respecté ' + tag + ' : ' + JSON.stringify(info.ordreTops))
  }
  assertEgal(info.actionsSecurite.length, 3, 'trois actions de sécurité ' + tag)
  assertEgal(info.actionsSecurite.map((a) => a.compteur > 0), [true, true, true], 'compteurs des actions non nuls ' + tag)
  assertEgal(info.compteursZeroVisibles, 0, 'aucun compteur à zéro visible ' + tag)
  assertEgal(info.statsVisibles, 0, 'statistiques par type masquées ' + tag)
  assertEgal(info.heroVisible, false, 'héros masqué ' + tag)
  assertEgal(info.stockageVisible, false, 'stockage sans action masqué ' + tag)
  assertEgal(info.premiersPasVisible, false, 'premiers pas réduits masqués ' + tag)
  if (format.width >= 768 && !(info.securiteBas <= format.height)) {
    throw new Error('accueil défilant en bureau ' + tag + ' : sécurité bas=' + info.securiteBas)
  }
}

function verifieApresBarre(info, format, tag) {
  console.log('PREUVE après barre (UI réelle)', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport ' + tag)
  assertEgal(info.debordementHorizontal, false, 'débordement horizontal ' + tag)
  if (!info.autresTypes || info.autresTypes.libelle !== 'Autres types') {
    throw new Error('groupe « Autres types » absent ' + tag)
  }
  assertEgal(info.autresTypes.ariaExpanded, 'false', 'groupe replié ' + tag)
  assertEgal(info.autresTypes.visible, true, 'bascule Autres types visible ' + tag)
  assertEgal(info.groupeVisible, false, 'contenu du groupe replié ' + tag)
  assertEgal(info.typesDansGroupe, TYPES_VIDES_REGROUPES, 'types vides regroupés ' + tag)
  assertEgal(
    [...info.typesDirectsVisibles].filter((l) => TYPES_ALL_LABELS.indexOf(l) !== -1),
    ['Connexions', 'Comptes et cartes', 'Wi-Fi'],
    'types visibles hors groupe ' + tag,
  )
  assertEgal(info.typeCourant, { libelle: 'Wi-Fi', actif: true, visible: true }, 'type affiché visible ' + tag)
  assertEgal(
    info.tousTypesDansDom
      .filter((l) => TYPES_ALL_LABELS.indexOf(l) !== -1)
      .sort((a, b) => TYPES_ALL_LABELS.indexOf(a) - TYPES_ALL_LABELS.indexOf(b)),
    TYPES_ALL_LABELS,
    'tous les types restent dans le DOM ' + tag,
  )
}

const browser = await chromium.launch()
try {
  await waitServer()
  for (const format of FORMATS) {
    for (const theme of THEMES) {
      const tag = format.label + ' ' + theme.label
      console.log('—', tag)
      const mobile = format.width < 768
      const context = await browser.newContext({
        viewport: { width: format.width, height: format.height },
      })
      await context.addInitScript((value) => {
        localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
      }, theme.value)
      const page = await context.newPage()
      try {
        await createVault(page)
        await seedVault(page)
        await openDashboard(page)

        // Après réel : accueil allégé de l'UI réelle, sans manipulation.
        verifieApresAccueil(await releveApresAccueil(page), format, tag)
        await shot(page, 'apres-accueil-' + format.label + '-' + theme.label + '.png', format)

        // Après réel : barre latérale, type affiché Wi-Fi (vide), atteint
        // par les vrais clics (dépliage, navigation, repliage).
        await openWifiFilter(page, mobile)
        verifieApresBarre(await releveApresBarre(page), format, tag)
        await shot(page, 'apres-barre-' + format.label + '-' + theme.label + '.png', format)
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
console.log('termine : captures après réelles depuis l’UI (aucune manipulation DOM)')
