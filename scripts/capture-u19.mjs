import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U19 (phase maquettes uniquement, avant toute implementation) :
// - avant-* : harnais Playwright reel, coffre rempli cree via l'UI
//   (2 connexions + 1 compte et carte). Accueil : compteurs par type et
//   double bouton « Nouvel élément ». Barre laterale : tous les types
//   listes, meme vides.
// - apres-* : MAQUETTES par manipulation DOM temporaire via evaluate,
//   reutilisant les classes existantes (.search, .dashboard-card,
//   .dashboard-watch__row, .sidebar__item...). Aucun fichier src/ ou
//   extension/ n'est modifie ; la manipulation disparait au rechargement
//   et ne prejuge pas de l'implementation retenue (validation mainteneur).
//   Accueil, dans l'ordre de la fiche : recherche, comptes recents,
//   trois actions de securite au plus, puis l'etat des sauvegardes et de
//   la synchronisation seulement s'il demande une action (ici aucun bloc
//   de ce type n'a d'action a demander : il est masque). Un seul bouton
//   « Nouvel élément » visible par ecran, compteurs a zero masques.
//   Barre laterale : les types sans element (sauf le type affiche) sont
//   regroupes sous « Autres types », replie par defaut ; le type affiche
//   (Wi-Fi, vide) reste visible et actif. La capture apres-accueil finale
//   applique les deux maquettes ensemble, comme dans le design vise.
// Formats 1366x860 et 390x844, themes clair et sombre. Les dimensions
// PNG sont verifiees dans ce script. Chromium headless uniquement :
// aucun lancement headed, aucun scripts/smoke-extension.mjs.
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
// Types de la barre laterale sans aucun element dans le coffre de demo.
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
// Types vides regroupes dans la maquette apres : tous sauf Wi-Fi (affiche).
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
    page.locator('.dashboard__quick-actions').getByRole('button', { name: 'Nouvel élément' }),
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

async function closeSidebarMobile(page) {
  await page.keyboard.press('Escape')
  await page.locator('.sidebar.is-open').waitFor({ state: 'detached', timeout: 5_000 }).catch(async () => {
    await page.locator('.sidebar-backdrop.is-open').click().catch(() => {})
  })
  await page.waitForTimeout(300)
}

async function openWifiFilter(page, mobile) {
  if (mobile) await openSidebarMobile(page)
  await page.locator('.sidebar__nav').getByRole('button', { name: 'Wi-Fi' }).click()
  await page.locator('.list-pane').waitFor({ timeout: 15_000 }).catch(() => {})
  await page.waitForTimeout(500)
}

// ---------------------------------------------------------------------
// Relevés DOM (avant réel, puis après maquette)
// ---------------------------------------------------------------------

async function releveAvant(page) {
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
    const zone = (b) =>
      b.closest('.topbar')
        ? 'barre supérieure'
        : b.closest('.dashboard__quick-actions')
          ? 'actions rapides de l’accueil'
          : b.closest('.mobile-tabs')
            ? 'onglets mobiles'
            : 'autre'
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordementHorizontal: document.documentElement.scrollWidth > innerWidth + 1,
      nouvelElementVisibles: [...document.querySelectorAll('button')]
        .filter((b) => visible(b) && nomBouton(b).includes('Nouvel élément'))
        .map((b) => ({ nom: nomBouton(b), zone: zone(b) })),
      stats: [...document.querySelectorAll('.dashboard-stat')].map((el) => ({
        libelle: el.querySelector('.dashboard-stat__body span')?.textContent.trim(),
        valeur: Number(el.querySelector('.dashboard-stat__body strong')?.textContent.trim()),
      })),
      pointsAttention: [...document.querySelectorAll('.dashboard-watch__row')].map((el) => ({
        libelle: el.querySelector('.dashboard-watch__body strong')?.textContent.trim(),
        compteur: Number(el.querySelector('.dashboard-watch__count')?.textContent.trim()),
        vide: el.classList.contains('is-empty'),
        visible: visible(el),
      })),
      sidebar: [...document.querySelectorAll('.sidebar__nav .sidebar__item')].map((el) => ({
        libelle: el.getAttribute('aria-label') || el.textContent.trim(),
        compteur: el.querySelector('.sidebar__count')?.textContent.trim() ?? null,
        actif: el.classList.contains('is-active'),
        visible: visible(el),
      })),
      heroVisible: visible(document.querySelector('.dashboard__hero')),
      stockageVisible: visible(
        [...document.querySelectorAll('.dashboard-card h3')].find((h) => h.textContent.trim() === 'Stockage')?.closest('.dashboard-card'),
      ),
    }
  })
}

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
    const recherche = document.querySelector('[data-u19-recherche]')
    const recents = carteAvecTitre('Récents')
    const securite = document.querySelector('[data-u19-securite]')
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
    const toggle = document.querySelector('[data-u19-autres-types]')
    const conteneur = document.querySelector('[data-u19-autres-types-conteneur]')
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

// ---------------------------------------------------------------------
// Maquettes APRÈS : manipulation DOM temporaire et divulguee.
// Réutilise les classes existantes ; aucun fichier source n'est touché.
// ---------------------------------------------------------------------

async function maquetteAccueil(page) {
  await page.evaluate(() => {
    const dashboard = document.querySelector('.dashboard')
    const topbarActions = document.querySelector('.topbar__actions')
    if (!dashboard || !topbarActions) throw new Error('accueil ou barre supérieure introuvable')

    // 1. Recherche : même composant .search que la barre supérieure des
    // vues de liste, désormais aussi présent sur l'accueil.
    if (!topbarActions.querySelector('[data-u19-recherche]')) {
      const label = document.createElement('label')
      label.className = 'search'
      label.setAttribute('data-u19-recherche', '')
      const input = document.createElement('input')
      input.type = 'search'
      input.setAttribute('aria-label', 'Rechercher un élément')
      input.placeholder = 'Rechercher un élément…'
      const hint = document.createElement('span')
      hint.className = 'search__hint'
      hint.setAttribute('aria-hidden', 'true')
      hint.textContent = '⌘K'
      label.append(input, hint)
      const boutonNouvel = topbarActions.querySelector('.button--primary')
      topbarActions.insertBefore(label, boutonNouvel)
    }

    // Alertes qui demandent une action : déplacées en dernier bloc (n°4).
    const alertes = [...dashboard.querySelectorAll(':scope > .dashboard-backup-alert, :scope > .dashboard-recovery-alert')]

    // Le héros (double « Nouvel élément », anneau) disparaît : le seul
    // bouton restant est celui de la barre supérieure (mobile : l'onglet
    // central « + », le bouton de barre supérieure y étant déjà masqué).
    const hero = dashboard.querySelector('.dashboard__hero')
    if (hero) hero.style.display = 'none'
    const premiersPas = dashboard.querySelector('[data-first-steps]')
    if (premiersPas) premiersPas.style.display = 'none'
    const stats = dashboard.querySelector('.dashboard__stats')
    if (stats) stats.style.display = 'none'

    // 2. Comptes récents : la carte existante, remontée en deuxième bloc.
    const carteRecents = [...dashboard.querySelectorAll('.dashboard-card h3')]
      .find((h) => h.textContent.trim() === 'Récents')
      ?.closest('.dashboard-card')
    if (!carteRecents) throw new Error('carte Récents introuvable')
    const grille = dashboard.querySelector('.dashboard__grid')
    dashboard.insertBefore(carteRecents, grille)

    // 3. Trois actions de sécurité au plus : les trois premières lignes
    // non vides des « Points d'attention » existantes, dans leur ordre.
    const securite = document.createElement('section')
    securite.className = 'dashboard-card'
    securite.setAttribute('data-u19-securite', '')
    const head = document.createElement('header')
    head.className = 'dashboard-card__head'
    const headText = document.createElement('div')
    const h3 = document.createElement('h3')
    h3.textContent = 'Actions de sécurité'
    const headP = document.createElement('p')
    headP.textContent = 'Les signaux qui demandent votre attention, par priorité.'
    headText.append(h3, headP)
    head.append(headText)
    const lienBilan = [...dashboard.querySelectorAll('.dashboard-watch__row')]
      .find(() => true)
      ?.closest('.dashboard-card')
      ?.querySelector('.dashboard-card__head .link-button')
    if (lienBilan) head.append(lienBilan)
    const liste = document.createElement('div')
    liste.className = 'dashboard-watch'
    const lignes = [...dashboard.querySelectorAll('.dashboard-watch__row')]
      .filter((el) => Number(el.querySelector('.dashboard-watch__count')?.textContent.trim()) > 0)
      .slice(0, 3)
    for (const ligne of lignes) liste.append(ligne)
    securite.append(head, liste)
    dashboard.insertBefore(securite, grille)

    // 4. État des sauvegardes / synchronisation : la carte Stockage de
    // démonstration ne demande aucune action (« à jour ») et disparait
    // avec le reste de la grille ; seules les alertes réelles (déplacées
    // ci-dessus) resteraient, en dernier.
    if (grille) grille.style.display = 'none'
    for (const alerte of alertes) dashboard.append(alerte)
  })
}

// Defait la maquette de barre (restaure les boutons dans la nav) pour
// pouvoir renaviguer reellement avant la capture d'accueil finale.
async function demaquetteBarre(page) {
  await page.evaluate(() => {
    const nav = document.querySelector('.sidebar__nav')
    const conteneur = document.querySelector('[data-u19-autres-types-conteneur]')
    const toggle = document.querySelector('[data-u19-autres-types]')
    if (!nav || !conteneur) return
    const corbeille = [...nav.querySelectorAll(':scope > .sidebar__item')].find(
      (el) => (el.getAttribute('aria-label') || el.textContent.trim()) === 'Corbeille',
    )
    for (const btn of [...conteneur.querySelectorAll('.sidebar__item')]) {
      nav.insertBefore(btn, corbeille)
    }
    toggle?.remove()
    conteneur.remove()
  })
}

async function maquetteBarre(page) {
  await page.evaluate(() => {
    const nav = document.querySelector('.sidebar__nav')
    if (!nav) throw new Error('barre latérale introuvable')
    if (nav.querySelector('[data-u19-autres-types]')) return
    const libelle = (el) => el.getAttribute('aria-label') || el.textContent.trim()
    const items = [...nav.querySelectorAll(':scope > .sidebar__item')]
    const courant = items.find((el) => el.classList.contains('is-active'))
    const corbeille = items.find((el) => libelle(el) === 'Corbeille')
    const sansElement = items.filter(
      (el) =>
        el !== courant &&
        el !== corbeille &&
        !el.querySelector('.sidebar__count') &&
        ['Tous les éléments', 'Récents', 'Bientôt expirés', 'Favoris'].indexOf(libelle(el)) === -1,
    )
    const conteneur = document.createElement('div')
    conteneur.setAttribute('data-u19-autres-types-conteneur', '')
    conteneur.style.display = 'none'
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'sidebar__item'
    toggle.setAttribute('data-u19-autres-types', '')
    toggle.setAttribute('aria-expanded', 'false')
    const span = document.createElement('span')
    span.textContent = 'Autres types'
    toggle.append(span)
    nav.insertBefore(toggle, corbeille)
    nav.insertBefore(conteneur, corbeille)
    for (const el of sansElement) conteneur.append(el)
  })
}

// ---------------------------------------------------------------------

function verifieAvant(info, format, tag) {
  console.log('PREUVE avant', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport ' + tag)
  assertEgal(info.debordementHorizontal, false, 'débordement horizontal ' + tag)
  assertEgal(info.nouvelElementVisibles.length, 2, 'double Nouvel élément visible ' + tag)
  assertEgal(
    info.stats.filter((s) => s.valeur === 0).map((s) => s.libelle),
    ['Passkeys', 'Favoris', 'Corbeille'],
    'compteurs à zéro affichés ' + tag,
  )
  assertEgal(
    info.sidebar
      .filter((s) => TYPES_VIDES.indexOf(s.libelle) !== -1)
      .map((s) => s.libelle),
    TYPES_VIDES,
    'types vides listés dans la barre ' + tag,
  )
  assertEgal(
    info.sidebar.filter((s) => s.compteur !== null).map((s) => [s.libelle, s.compteur]),
    [
      ['Tous les éléments', '3'],
      ['Récents', '3'],
      ['Connexions', '2'],
      ['Comptes et cartes', '1'],
    ],
    'compteurs de barre latérale ' + tag,
  )
}

function verifieApresAccueil(info, format, tag) {
  console.log('PREUVE après accueil (maquette)', tag, JSON.stringify(info))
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
  assertEgal(info.premiersPasVisible, false, 'premiers pas masqués dans la maquette ' + tag)
  if (format.width >= 768 && !(info.securiteBas <= format.height)) {
    throw new Error('accueil défilant en bureau ' + tag + ' : sécurité bas=' + info.securiteBas)
  }
}

function verifieApresBarre(info, format, tag) {
  console.log('PREUVE après barre (maquette)', tag, JSON.stringify(info))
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

        // Avant réel : accueil rempli tel quel.
        verifieAvant(await releveAvant(page), format, tag)
        await shot(page, 'avant-accueil-' + format.label + '-' + theme.label + '.png', format)

        // Avant réel : barre latérale ( bureau : vue du type vide Wi-Fi ;
        // mobile : tiroir ouvert par le bouton de menu).
        if (mobile) {
          await openSidebarMobile(page)
        } else {
          await openWifiFilter(page, false)
        }
        await shot(page, 'avant-barre-' + format.label + '-' + theme.label + '.png', format)
        if (mobile) await closeSidebarMobile(page)
        await openDashboard(page)
        await page.waitForTimeout(400)

        // Maquette après : accueil allégé (DOM temporaire, voir en-tête).
        await maquetteAccueil(page)
        await page.waitForTimeout(350)
        verifieApresAccueil(await releveApresAccueil(page), format, tag)
        await shot(page, 'apres-accueil-' + format.label + '-' + theme.label + '.png', format)

        // Retrait de la fausse recherche injectée dans la barre
        // supérieure : la vue de liste rend la vraie, ne pas les doubler
        // dans la capture de la barre latérale.
        await page.evaluate(() => {
          document.querySelectorAll('[data-u19-recherche]').forEach((el) => el.remove())
        })

        // Maquette après : barre latérale, type affiché Wi-Fi (vide).
        await openWifiFilter(page, mobile)
        if (mobile) await openSidebarMobile(page)
        await maquetteBarre(page)
        await page.waitForTimeout(350)
        verifieApresBarre(await releveApresBarre(page), format, tag)
        await shot(page, 'apres-barre-' + format.label + '-' + theme.label + '.png', format)

        // Capture d'accueil finale cohérente : retour réel au tableau de
        // bord, puis maquette accueil + barre appliquées ensemble (sur
        // l'accueil aucun type n'est affiché : tous les types vides sont
        // dans le groupe replié). Écrase apres-accueil-* ci-dessus.
        await demaquetteBarre(page)
        if (mobile) await openSidebarMobile(page)
        await page.locator('.sidebar').getByRole('button', { name: 'Tableau de bord' }).first().click()
        await page.locator('.dashboard').waitFor()
        await page.waitForTimeout(400)
        if (mobile && (await page.locator('.sidebar.is-open').count()) > 0) {
          await closeSidebarMobile(page)
        }
        await maquetteAccueil(page)
        await maquetteBarre(page)
        await page.waitForTimeout(350)
        verifieApresAccueil(await releveApresAccueil(page), format, tag)
        const barreFinale = await releveApresBarre(page)
        console.log('PREUVE après barre sur accueil (maquette)', tag, JSON.stringify(barreFinale))
        assertEgal(barreFinale.autresTypes?.ariaExpanded, 'false', 'groupe replié sur accueil ' + tag)
        assertEgal(
          [...barreFinale.typesDansGroupe].sort(
            (a, b) => TYPES_VIDES.indexOf(a) - TYPES_VIDES.indexOf(b),
          ),
          TYPES_VIDES,
          'tous les types vides regroupés sur accueil ' + tag,
        )
        assertEgal(barreFinale.typeCourant, null, 'aucun type affiché sur accueil ' + tag)
        await shot(page, 'apres-accueil-' + format.label + '-' + theme.label + '.png', format)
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
console.log('termine : avant reels et maquettes apres (DOM temporaire)')
