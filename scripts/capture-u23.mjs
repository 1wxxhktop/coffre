import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U23, phase conception uniquement (aucune implementation).
// Avant : comportement actuel reel dans le harnais web headless. Le
// raccourci global Tauri ne peut pas etre declenche ici : son effet cote
// interface, lu dans le code, est l'avancee au premier plan de la fenetre
// principale puis la focalisation avec selection de la recherche en barre
// haute (src-tauri/src/lib.rs:959-966, src/components/VaultApp.tsx:591-594).
// La capture avant reproduit cet effet interface par un clic reel dans la
// recherche puis la frappe reelle de « git ».
// Apres : maquettes par DOM TEMPORAIRE DIVULGUE. Le script injecte dans
// la page des elements utilisant uniquement les classes existantes du
// depot (palette, palette__search, palette__option, field, input,
// checkbox, button, toast, modal) ; aucun code applicatif n'est modifie
// et aucun fichier de styles n'est ajoute. Chaque maquette porte la
// mention « Maquette U23 » dans l'ecran. La frappe, les fleches et
// Entree sont de vrais evenements clavier Playwright sur ce DOM
// temporaire ; l'interaction simulee mesure le parcours clavier cible
// (objectif fiche : copier en moins de 3 s), sans prouver le comportement
// d'une vraie fenetre Tauri (a valider en PR d'implementation).
// Chromium headless uniquement : jamais de lancement headed, jamais de
// scripts/smoke-extension.mjs. Formats 1366x860 et 390x844, clair/sombre.
// Usage : node scripts/capture-u23.mjs

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4323
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u23')
const PASSWORD = 'phrase de passe de test solide'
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
    throw new Error(contexte + ' : attendu ' + JSON.stringify(attendu) + ', recu ' + JSON.stringify(reel))
  }
}

async function assertDimensionsFichier(file, width, height) {
  const buf = await readFile(file)
  assertEgal({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }, { w: width, h: height }, 'dimensions PNG ' + path.basename(file))
}

async function shot(page, name, format) {
  // Attend la fin des vraies notifications (hors maquette injectée).
  await page.waitForFunction(
    () => ![...document.querySelectorAll('.toast')].some((t) => !t.closest('[data-u23-maquette]')),
    null,
    { timeout: 12_000 },
  ).catch(() => {})
  await page.waitForTimeout(350)
  const file = path.join(OUT, name)
  await page.screenshot({ path: file, animations: 'disabled', caret: 'hide' })
  await assertDimensionsFichier(file, format.width, format.height)
  console.log('capture', name, format.width + 'x' + format.height)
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

async function closePanel(page) {
  await page.keyboard.press('Escape')
  await page.locator('.item-panel').waitFor({ state: 'detached', timeout: 15_000 }).catch(() => {})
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

async function releve(page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-u23-maquette]')
    const palette = root?.querySelector('.palette, .modal')
    const r = palette?.getBoundingClientRect()
    const selected = root?.querySelector(".palette__option[aria-selected='true'] .palette__title")
    const input = root?.querySelector('input')
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordementHorizontal: document.documentElement.scrollWidth > innerWidth + 1,
      maquettePresente: Boolean(root),
      paletteRect: r ? { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) } : null,
      selection: selected ? selected.textContent.trim() : null,
      valeurSaisie: input ? input.value : null,
      retourCopie: window.__u23CopieMs ?? null,
      titreCopie: window.__u23CopieTitre ?? null,
      authentificationVisible: Boolean(document.querySelector('.auth')),
      recherchePrincipale: document.querySelector('.topbar .search input')?.value ?? null,
    }
  })
}

function verifieCadre(info, format, tag, paletteAttendue) {
  console.log('PREUVE', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport ' + tag)
  assertEgal(info.debordementHorizontal, false, 'debordement horizontal ' + tag)
  if (paletteAttendue) {
    assertEgal(info.maquettePresente, true, 'maquette presente ' + tag)
    if (!info.paletteRect) throw new Error('palette absente ' + tag)
    const rect = info.paletteRect
    if (!(rect.left >= 0 && rect.top >= 0 && rect.right <= format.width + 1 && rect.bottom <= format.height + 1)) {
      throw new Error('palette hors viewport ' + tag + ' : ' + JSON.stringify(rect))
    }
  }
}

// DOM temporaire divulgue : classes existantes uniquement, mention
// « Maquette U23 » visible dans chaque etat. Aucun code applicatif.
async function injectMaquette(page, etat) {
  await page.evaluate((etat) => {
    document.querySelectorAll('[data-u23-maquette]').forEach((el) => el.remove())
    window.__u23CopieMs = null
    window.__u23CopieTitre = null
    const root = document.createElement('div')
    root.setAttribute('data-u23-maquette', '')
    const option = (initiale, titre, detail, selected, kbd) =>
      '<div class="palette__option" role="option" aria-selected="' + selected + '">' +
      '<span class="palette__icon" aria-hidden="true">' + initiale + '</span>' +
      '<span class="palette__title">' + titre + '</span>' +
      (detail ? '<span class="palette__detail">' + detail + '</span>' : '') +
      (kbd ? '<kbd class="palette__kbd">' + kbd + '</kbd>' : '') +
      '</div>'
    const listeRecente =
      '<div class="palette__section">Utilisés récemment</div>' +
      option('G', 'GitHub', 'studio26 · github.com', 'true', '↵ Copier') +
      option('G', 'GitLab', 'ada.dev · gitlab.com', 'false', '') +
      option('A', 'Ancien forum', 'ada', 'false', '')
    const listeResultats =
      '<div class="palette__section">Éléments</div>' +
      option('G', 'GitHub', 'studio26 · github.com', 'true', '↵ Copier') +
      option('G', 'GitLab', 'ada.dev · gitlab.com', 'false', '') +
      option('A', 'Ancien forum', 'ada', 'false', '')
    const pied =
      '<div class="palette__section">Maquette U23 — ↑↓ naviguer · ↵ copier le mot de passe · Échap fermer · perte de focus ferme</div>'
    if (etat === 'recherche' || etat === 'resultats') {
      const valeur = etat === 'resultats' ? 'git' : ''
      root.innerHTML =
        '<div class="modal-overlay palette-overlay"><div class="palette" role="dialog" aria-label="Maquette mini-fenêtre U23">' +
        '<label class="palette__search"><span aria-hidden="true">Rechercher</span>' +
        '<input type="text" placeholder="Rechercher un élément à copier…" value="' + valeur + '" autocomplete="off" aria-label="Rechercher un élément à copier">' +
        '<kbd class="palette__kbd">Échap</kbd></label>' +
        '<div class="palette__list">' + (etat === 'resultats' ? listeResultats : listeRecente) + '</div>' + pied +
        '</div></div>'
    } else if (etat === 'deverrouillage') {
      root.innerHTML =
        '<div class="modal-overlay palette-overlay"><div class="palette" role="dialog" aria-label="Maquette déverrouillage U23">' +
        '<div class="palette__section">Maquette U23 · Coffre verrouillé — déverrouillage sur place</div>' +
        '<div class="palette__list">' +
        '<label class="field"><span class="field__label">Mot de passe maître</span>' +
        '<input class="input" type="password" placeholder="Saisir le mot de passe maître" autocomplete="off" aria-label="Mot de passe maître"></label>' +
        '<button type="button" class="button button--primary button--full">Déverrouiller et copier</button>' +
        '<p class="palette__empty">Sur place, sans ouvrir la fenêtre principale. Échap ferme la mini-fenêtre sans déverrouiller ; le mot de passe n’est jamais conservé par la mini-fenêtre.</p>' +
        '</div></div></div>'
    } else if (etat === 'option') {
      root.innerHTML =
        '<div class="modal-overlay palette-overlay"><div class="modal" role="dialog" aria-label="Maquette réglage raccourci U23">' +
        '<div class="modal__body">' +
        '<div class="palette__section">Maquette U23 · Raccourci global ⌘⇧Espace / Ctrl+Shift+Espace</div>' +
        '<label class="checkbox"><input type="radio" name="u23-mode" checked><span><strong>Mini-fenêtre d’accès rapide</strong> — chercher et copier sans quitter l’application précédente</span></label>' +
        '<label class="checkbox"><input type="radio" name="u23-mode"><span><strong>Ancien comportement</strong> — ouvrir la fenêtre principale et placer le curseur dans la recherche</span></label>' +
        '<p class="palette__empty">La perte de focus et le verrouillage ferment la mini-fenêtre dans les deux modes.</p>' +
        '</div>' +
        '<div class="modal__footer"><div class="modal__footer-actions">' +
        '<button type="button" class="button">Annuler</button>' +
        '<button type="button" class="button button--primary">Enregistrer</button>' +
        '</div></div></div></div>'
    } else if (etat === 'disparition-focus' || etat === 'verrouillage') {
      const texte = etat === 'disparition-focus'
        ? 'Maquette U23 : perte de focus → mini-fenêtre fermée, requête et sélection effacées, aucune copie conservée.'
        : 'Maquette U23 : verrouillage → les deux fenêtres se verrouillent ensemble, mini-fenêtre fermée et effacée.'
      root.innerHTML = '<div class="toast-stack"><div class="toast toast--info" role="status">' + texte + '</div></div>'
    } else {
      throw new Error('etat maquette inconnu : ' + etat)
    }
    document.body.appendChild(root)
    window.__u23Depart = performance.now()
    const liste = root.querySelector('.palette__list')
    const saisie = root.querySelector('.palette__search input')
    const poseSelection = (delta) => {
      const options = [...root.querySelectorAll('.palette__option')]
      if (!options.length) return
      const courant = options.findIndex((o) => o.getAttribute('aria-selected') === 'true')
      const suivant = (courant + delta + options.length) % options.length
      options.forEach((o, i) => o.setAttribute('aria-selected', String(i === suivant)))
    }
    saisie?.addEventListener('input', () => {
      if (etat === 'recherche' && liste && saisie.value.trim()) liste.innerHTML = listeResultats
    })
    root.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') { event.preventDefault(); poseSelection(1) }
      else if (event.key === 'ArrowUp') { event.preventDefault(); poseSelection(-1) }
      else if (event.key === 'Enter') {
        const titre = root.querySelector(".palette__option[aria-selected='true'] .palette__title")?.textContent.trim()
        if (!titre) return
        window.__u23CopieMs = Math.round(performance.now() - window.__u23Depart)
        window.__u23CopieTitre = titre
        const palette = root.querySelector('.palette')
        palette?.querySelectorAll('[data-u23-feedback]').forEach((el) => el.remove())
        const retour = document.createElement('div')
        retour.setAttribute('data-u23-feedback', '')
        retour.className = 'toast toast--success'
        retour.setAttribute('role', 'status')
        retour.textContent = 'Mot de passe de ' + titre + ' copié — effacement automatique selon le réglage du presse-papiers'
        palette?.appendChild(retour)
      }
    })
    saisie?.focus()
    root.querySelector('.palette__search input, .palette .input')?.focus()
  }, etat)
}

const browser = await chromium.launch({ headless: true })
try {
  await waitServer()
  for (const format of FORMATS) {
    for (const theme of THEMES) {
      const tag = format.label + ' ' + theme.label
      console.log('—', tag)
      const context = await browser.newContext({ viewport: { width: format.width, height: format.height } })
      await context.addInitScript((value) => {
        localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
      }, theme.value)
      const page = await context.newPage()
      try {
        await createVault(page)
        await addLogin(page, 'GitHub', 'studio26', 'TresLongMotDePasseUnique!42xyz-2026', 'https://github.com/login')
        await addLogin(page, 'GitLab', 'ada.dev', 'AutreMotDePasseUnique!42xyz-2026', 'https://gitlab.com/login')
        await addLogin(page, 'Ancien forum', 'ada', 'abc123')

        // Avant réel : effet interface du raccourci actuel — fenêtre
        // principale au premier plan, curseur dans la recherche de la
        // barre haute, frappe réelle « git ».
        const recherche = page.locator('.topbar .search input')
        await recherche.click()
        await page.keyboard.type('git')
        await page.waitForTimeout(400)
        const avant = await releve(page)
        console.log('PREUVE avant ' + tag, JSON.stringify(avant))
        assertEgal(avant.viewport, { width: format.width, height: format.height }, 'viewport avant ' + tag)
        assertEgal(avant.debordementHorizontal, false, 'debordement avant ' + tag)
        assertEgal(avant.recherchePrincipale, 'git', 'recherche principale avant ' + tag)
        assertEgal(avant.maquettePresente, false, 'aucune maquette avant ' + tag)
        await shot(page, 'avant-raccourci-' + format.label + '-' + theme.label + '.png', format)
        await recherche.click()
        await page.keyboard.press('Control+A')
        await page.keyboard.press('Backspace')
        await page.waitForTimeout(300)

        // Après (maquette) : recherche à vide, choix récents.
        await injectMaquette(page, 'recherche')
        let info = await releve(page)
        verifieCadre(info, format, 'apres recherche ' + tag, true)
        assertEgal(info.selection, 'GitHub', 'selection initiale recherche ' + tag)
        await shot(page, 'apres-recherche-' + format.label + '-' + theme.label + '.png', format)

        // Parcours clavier mesuré sur la maquette : départ horodaté,
        // frappe « git », navigation ↓↑, Entrée = copier.
        await page.evaluate(() => { window.__u23Depart = performance.now() })
        await page.keyboard.type('git')
        await page.locator('[data-u23-maquette] .palette__option').first().waitFor()
        info = await releve(page)
        verifieCadre(info, format, 'apres resultats ' + tag, true)
        assertEgal(info.valeurSaisie, 'git', 'requete resultats ' + tag)
        assertEgal(info.selection, 'GitHub', 'premier resultat selectionne ' + tag)
        await shot(page, 'apres-resultats-' + format.label + '-' + theme.label + '.png', format)
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('ArrowUp')
        await page.keyboard.press('Enter')
        await page.locator('[data-u23-feedback]').waitFor()
        info = await releve(page)
        verifieCadre(info, format, 'apres copie ' + tag, true)
        assertEgal(info.titreCopie, 'GitHub', 'titre copie ' + tag)
        if (!(typeof info.retourCopie === 'number' && info.retourCopie < 3000)) {
          throw new Error('copie maquette hors objectif 3 s ' + tag + ' : ' + info.retourCopie + ' ms')
        }
        console.log('PREUVE copie clavier (maquette, ms depuis la frappe) ' + tag + ' : ' + info.retourCopie)
        await shot(page, 'apres-copie-' + format.label + '-' + theme.label + '.png', format)

        // Après (maquette) : déverrouillage sur place.
        await injectMaquette(page, 'deverrouillage')
        info = await releve(page)
        verifieCadre(info, format, 'apres deverrouillage ' + tag, true)
        await shot(page, 'apres-deverrouillage-' + format.label + '-' + theme.label + '.png', format)

        // Perte de focus : la maquette est retirée du DOM (preuve par
        // relevé), puis seule la légende de maquette est affichée.
        await injectMaquette(page, 'recherche')
        assertEgal((await releve(page)).maquettePresente, true, 'maquette visible avant perte de focus ' + tag)
        await page.evaluate(() => document.querySelectorAll('[data-u23-maquette]').forEach((el) => el.remove()))
        assertEgal((await releve(page)).maquettePresente, false, 'maquette fermee apres perte de focus ' + tag)
        await injectMaquette(page, 'disparition-focus')
        info = await releve(page)
        verifieCadre(info, format, 'apres disparition focus ' + tag, false)
        assertEgal(info.paletteRect, null, 'aucune palette apres perte de focus ' + tag)
        await shot(page, 'apres-disparition-focus-' + format.label + '-' + theme.label + '.png', format)

        // Après (maquette) : option ancien comportement.
        await injectMaquette(page, 'option')
        info = await releve(page)
        verifieCadre(info, format, 'apres option ancien ' + tag, true)
        await shot(page, 'apres-option-ancien-' + format.label + '-' + theme.label + '.png', format)

        // Verrouillage réel par la palette ⌘K/Ctrl+K (UI réelle), puis
        // légende de maquette : les deux fenêtres se verrouillent
        // ensemble. Aucune palette de maquette ne survit au verrouillage.
        await page.evaluate(() => document.querySelectorAll('[data-u23-maquette]').forEach((el) => el.remove()))
        await page.keyboard.press('Control+K')
        await page.locator('.palette').waitFor({ timeout: 10_000 })
        await page.keyboard.type('Verrouiller')
        await page.waitForTimeout(300)
        await page.keyboard.press('Enter')
        await page.locator('.auth').waitFor({ timeout: 15_000 })
        info = await releve(page)
        verifieCadre(info, format, 'apres verrouillage reel ' + tag, false)
        assertEgal(info.authentificationVisible, true, 'ecran de verrouillage reel ' + tag)
        assertEgal(info.paletteRect, null, 'aucune palette apres verrouillage ' + tag)
        await injectMaquette(page, 'verrouillage')
        await shot(page, 'apres-verrouillage-' + format.label + '-' + theme.label + '.png', format)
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
console.log('termine : avant reels + apres maquettes DOM temporaire divulgué, headless uniquement')