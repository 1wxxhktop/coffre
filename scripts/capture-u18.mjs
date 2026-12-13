import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U18 (phase maquettes uniquement, gate UI de docs/TACHES.md §3) :
// tableau de bord d'un coffre VIDE, bureau 1366x860 et mobile 390x844,
// thèmes clair et sombre.
//
// Avant : harnais Playwright réel du dépôt, aucun DOM modifié —
//   coffre créé dans l'UI, relevés prouvant les zéros, l'anneau sans
//   valeur et l'absence de proposition d'import.
//
// Après : MAQUETTES par manipulation DOM temporaire (page.evaluate),
//   aucun fichier src/ modifié. Le script réutilise les classes et
//   cartes existantes (.dashboard-card, .dashboard-watch__row,
//   .dashboard-watch__icon/body/count, .button) et n'ajoute qu'un
//   <style> temporaire scopé .u18-steps, retiré entre les variantes.
//   Les états cochés sont dérivés d'un état « réel simulé » passé au
//   script (voir les appels injectMock), jamais d'un clic sur l'étape :
//   - apres-*.png : coffre réellement vide, aucun état coché ;
//   - apres-coches-*.png : mêmes étapes, états simulés à vrai pour
//     montrer le rendu coché (extension associée + sauvegarde faites,
//     simulées — le harnais web ne peut pas les produire) ;
//   - apres-premier-element-*.png : premier élément créé pour de vrai
//     dans l'UI, étape 1 cochée d'après le compteur réel lu dans le
//     DOM, étapes 2-3 « à faire » (état simulé faux), format réduit.
//
// Usage : node scripts/capture-u18.mjs avant|apres|tout
// Aucune capture headed : Chromium headless uniquement.

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4318
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u18')
const PASSWORD = 'phrase de passe de test solide'
const MODE = process.argv[2] ?? 'tout'
if (!['avant', 'apres', 'tout'].includes(MODE)) {
  throw new Error('mode attendu : avant, apres ou tout (recu : ' + MODE + ')')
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

async function proofAvant(page, tag, format) {
  const info = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
    }
    const anneau = document.querySelector('.dashboard__ring-value')
    return {
      viewport: { width: innerWidth, height: innerHeight },
      titreHero: document.querySelector('.dashboard__hero h2')?.textContent.trim(),
      statistiques: [...document.querySelectorAll('.dashboard-stat')].map((b) => ({
        valeur: b.querySelector('strong')?.textContent.trim(),
        libelle: b.textContent.trim().replace(/\s+/g, ' '),
      })),
      anneauLabel: document.querySelector('.dashboard__ring-label')?.textContent.trim().replace(/\s+/g, ' '),
      santeTexte: document.querySelector('.dashboard__health-copy')?.textContent.trim().replace(/\s+/g, ' '),
      anneauOffset: anneau?.getAttribute('stroke-dashoffset'),
      anneauVisible: visible(document.querySelector('.dashboard__health')),
      statsVisible: visible(document.querySelector('.dashboard__stats')),
      boutons: [...document.querySelectorAll('.dashboard button')].map((b) =>
        b.textContent.trim().replace(/\s+/g, ' ').slice(0, 60),
      ),
      propositionImport: [...document.querySelectorAll('.dashboard button, .dashboard a')].some((b) =>
        /importer/i.test(b.textContent),
      ),
      etapesPresentes: Boolean(document.querySelector('[data-u18]')),
    }
  })
  console.log('PREUVE avant', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport avant ' + tag)
  assertEgal(info.propositionImport, false, 'absence import avant ' + tag)
  assertEgal(info.etapesPresentes, false, 'absence étapes avant ' + tag)
  assertEgal(info.statsVisible, true, 'stats visibles avant ' + tag)
  assertEgal(info.anneauVisible, true, 'anneau visible avant ' + tag)
  assertEgal(info.statistiques.map((s) => s.valeur), ['0', '0', '0', '0', '0', '0'], 'zéros avant ' + tag)
  return info
}

async function proofApres(page, tag, format, attendu) {
  const info = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
    }
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }
    }
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordement: document.documentElement.scrollWidth > innerWidth + 1,
      etapesSection: rect(document.querySelector('[data-u18="steps"]')),
      etapesVisible: visible(document.querySelector('[data-u18="steps"]')),
      hautStatsAvantInjection: window.__u18StatsTop ?? null,
      etapesAvantStats: (() => { const s = document.querySelector('[data-u18="steps"]'); const st = document.querySelector('.dashboard__stats'); return Boolean(s && st && (s.compareDocumentPosition(st) & Node.DOCUMENT_POSITION_FOLLOWING)) })(),
      statsSection: rect(document.querySelector('.dashboard__stats')),
      statsVisible: visible(document.querySelector('.dashboard__stats')),
      santeVisible: visible(document.querySelector('.dashboard__health')),
      grilleVisible: visible(document.querySelector('.dashboard__grid')),
      etapes: [...document.querySelectorAll('[data-u18-step]')].map((el) => ({
        id: el.getAttribute('data-u18-step'),
        etat: el.getAttribute('data-state'),
        titre: el.querySelector('strong')?.textContent.trim(),
        visible: visible(el),
        bas: Math.round(el.getBoundingClientRect().bottom),
        actions: [...el.querySelectorAll('button')].map((b) => b.textContent.trim()),
      })),
      masquerVisible: visible(document.querySelector('[data-u18-action="masquer"]')),
      statistiquesReelles: [...document.querySelectorAll('.dashboard-stat strong')].map((el) => el.textContent.trim()),
    }
  })
  console.log('PREUVE après', tag, JSON.stringify(info))
  assertEgal(info.viewport, { width: format.width, height: format.height }, 'viewport après ' + tag)
  assertEgal(info.debordement, false, 'débordement horizontal après ' + tag)
  assertEgal(info.etapesVisible, true, 'étapes visibles après ' + tag)
  assertEgal(info.etapes.map((e) => e.id), ['importer', 'extension', 'recuperation'], 'ordre étapes ' + tag)
  assertEgal(info.etapes.map((e) => e.etat), attendu.etats, 'états étapes ' + tag)
  assertEgal(info.etapes.map((e) => e.visible), [true, true, true], 'visibilité étapes ' + tag)
  assertEgal(info.masquerVisible, true, 'bouton Masquer ' + tag)
  const limiteBas = format.width < 768 ? format.height - 76 : format.height
  for (const e of info.etapes) {
    if (!(e.bas <= limiteBas)) throw new Error('étape hors viewport utile ' + tag + ' : ' + e.id + ' bas=' + e.bas + ' limite=' + limiteBas)
  }
  assertEgal(info.statsVisible, attendu.statsVisible, 'stats visibles ' + tag)
  assertEgal(info.santeVisible, attendu.santeVisible, 'santé visible ' + tag)
  assertEgal(info.grilleVisible, attendu.grilleVisible, 'grille visible ' + tag)
  if (attendu.placeStats) {
    // Même emplacement DOM que les statistiques (section insérée juste
    // avant elle) ; en mobile, masquer l'anneau remonte l'ensemble.
    assertEgal(info.etapesAvantStats, true, 'étapes à la place des stats (ordre DOM) ' + tag)
  }
  if (attendu.statsAuDessusDesStats) {
    if (!(info.etapesSection.bottom <= info.statsSection.top + 4)) {
      throw new Error('format réduit pas au-dessus des stats ' + tag)
    }
  }
  return info
}

const CSS_MOCK = [
  '.u18-steps .dashboard-watch__row{cursor:default;flex-wrap:wrap;row-gap:var(--space-2)}',
  '.u18-steps .dashboard-watch__body strong,.u18-steps .dashboard-watch__body small{white-space:normal;overflow:visible;text-overflow:clip}',
  '.u18-step__icon{font-weight:700}',
  '.u18-step.is-done .u18-step__icon{background:var(--state-ok-soft);color:var(--state-ok-text,var(--success));border:1px solid var(--state-ok-line)}',
  '.u18-step.is-done .u18-step__state{background:var(--state-ok-soft);color:var(--state-ok-text,var(--success))}',
  '.u18-step__state{min-width:64px}',
  '.u18-step__actions{display:flex;gap:var(--space-2);flex-wrap:wrap;align-items:center}',
  '.u18-steps--reduced .u18-step__hint{display:none}',
  '.u18-steps--reduced .dashboard-watch__row{padding-top:var(--space-1);padding-bottom:var(--space-1)}',
  '.dashboard__hero.u18-hero-single{grid-template-columns:1fr}',
  '@media (max-width:639px){.u18-steps .dashboard-card__head{flex-direction:row;align-items:flex-start}.u18-step__actions{width:100%}.u18-step__actions .button{flex:1 1 auto}.u18-steps--reduced .u18-step__actions{width:100%;justify-content:flex-end}.u18-steps--reduced .u18-step__actions .button{flex:none;background:transparent;border-color:transparent;padding:2px 6px}}',
].join('\n')

async function removeMock(page) {
  await page.evaluate(() => {
    document.querySelectorAll('[data-u18]').forEach((el) => el.remove())
    document.getElementById('u18-mock-style')?.remove()
    const stats = document.querySelector('.dashboard__stats')
    const sante = document.querySelector('.dashboard__health')
    const grille = document.querySelector('.dashboard__grid')
    const hero = document.querySelector('.dashboard__hero')
    if (stats) stats.style.display = ''
    if (sante) sante.style.display = ''
    if (grille) grille.style.display = ''
    hero?.classList.remove('u18-hero-single')
    delete window.__u18StatsTop
  })
}

// etats : tableau [importer, extension, recuperation] de booléens issus
// de l'état réel (ou simulé, voir l'en-tête) — jamais d'un clic.
async function injectMock(page, { reduit, etats, sousTitre }) {
  await page.evaluate(
    (payload) => {
      const { reduit, etats, sousTitre, css } = payload
      document.querySelectorAll('[data-u18]').forEach((el) => el.remove())
      document.getElementById('u18-mock-style')?.remove()
      const style = document.createElement('style')
      style.id = 'u18-mock-style'
      style.textContent = css
      document.head.appendChild(style)

      const stats = document.querySelector('.dashboard__stats')
      const sante = document.querySelector('.dashboard__health')
      const grille = document.querySelector('.dashboard__grid')
      const hero = document.querySelector('.dashboard__hero')
      if (!stats) throw new Error('section statistiques introuvable')
      window.__u18StatsTop = Math.round(stats.getBoundingClientRect().top)

      const defs = [
        {
          id: 'importer',
          numero: '1',
          titre: 'Importer vos mots de passe',
          hint: 'ou ajoutez le premier à la main',
          actions: [
            ['Importer', 'button--primary'],
            ['Ajouter à la main', 'button--secondary'],
          ],
        },
        {
          id: 'extension',
          numero: '2',
          titre: 'Installer l’extension',
          hint: 'pour remplir vos connexions dans le navigateur',
          actions: [['Installer l’extension', 'button--secondary']],
        },
        {
          id: 'recuperation',
          numero: '3',
          titre: 'Prévoir la récupération',
          hint: 'sauvegarde .coffre ou phrase de récupération',
          actions: [['Prévoir la récupération', 'button--secondary']],
        },
      ]

      const section = document.createElement('section')
      section.className = 'dashboard-card u18-steps' + (reduit ? ' u18-steps--reduced' : '')
      section.setAttribute('data-u18', 'steps')
      section.setAttribute('aria-label', 'Premiers pas')

      const head = document.createElement('header')
      head.className = 'dashboard-card__head'
      const headText = document.createElement('div')
      const h3 = document.createElement('h3')
      h3.textContent = 'Premiers pas'
      const p = document.createElement('p')
      p.textContent = sousTitre
      headText.append(h3, p)
      const masquer = document.createElement('button')
      masquer.type = 'button'
      masquer.className = 'link-button'
      masquer.setAttribute('data-u18-action', 'masquer')
      masquer.textContent = 'Masquer'
      head.append(headText, masquer)
      section.appendChild(head)

      const list = document.createElement('div')
      list.className = 'dashboard-watch'
      defs.forEach((def, i) => {
        const fait = etats[i]
        const row = document.createElement('div')
        row.className = 'dashboard-watch__row u18-step' + (fait ? ' is-done' : '')
        row.setAttribute('data-u18-step', def.id)
        row.setAttribute('data-state', fait ? 'fait' : 'a-faire')

        const icon = document.createElement('span')
        icon.className = 'dashboard-watch__icon u18-step__icon'
        icon.textContent = fait ? '✓' : def.numero

        const body = document.createElement('span')
        body.className = 'dashboard-watch__body'
        const strong = document.createElement('strong')
        strong.textContent = def.titre
        const small = document.createElement('small')
        small.className = 'u18-step__hint'
        small.textContent = def.hint
        body.append(strong, small)

        const state = document.createElement('span')
        state.className = 'dashboard-watch__count u18-step__state'
        state.textContent = fait ? 'Fait' : 'À faire'

        const actions = document.createElement('span')
        actions.className = 'u18-step__actions'
        for (const [label, cls] of fait ? [] : def.actions) {
          const b = document.createElement('button')
          b.type = 'button'
          b.className = 'button button--sm ' + cls
          b.setAttribute('data-u18-action', def.id)
          b.textContent = label
          actions.appendChild(b)
        }
        row.append(icon, body, state, actions)
        list.appendChild(row)
      })
      section.appendChild(list)

      const note = document.createElement('p')
      note.className = 'dashboard-storage-note'
      note.textContent = reduit
        ? 'Ces étapes se cochent toutes seules dès qu’elles sont faites. Vous pourrez les retrouver dans les réglages.'
        : 'Chaque étape se coche dès qu’elle est vraiment faite. Vous pourrez masquer ces étapes et les retrouver dans les réglages.'
      section.appendChild(note)

      if (!reduit) {
        // Proposition à valider : coffre vide = aucun zéro ni score vide.
        stats.style.display = 'none'
        if (sante) sante.style.display = 'none'
        if (grille) grille.style.display = 'none'
        hero?.classList.add('u18-hero-single')
      } else {
        stats.style.display = ''
        if (sante) sante.style.display = ''
        if (grille) grille.style.display = ''
        hero?.classList.remove('u18-hero-single')
      }
      stats.before(section)
    },
    { reduit, etats, sousTitre, css: CSS_MOCK },
  )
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

        if (MODE === 'avant' || MODE === 'tout') {
          await proofAvant(page, tag, format)
          await shot(page, 'avant-' + format.label + '-' + theme.label + '.png', format)
        }

        if (MODE === 'apres' || MODE === 'tout') {
          await injectMock(page, {
            reduit: false,
            etats: [false, false, false],
            sousTitre: 'Trois étapes pour bien démarrer. 0 faite sur 3.',
          })
          await proofApres(page, 'après vide ' + tag, format, {
            etats: ['a-faire', 'a-faire', 'a-faire'],
            statsVisible: false,
            santeVisible: false,
            grilleVisible: false,
            placeStats: true,
          })
          await shot(page, 'apres-' + format.label + '-' + theme.label + '.png', format)
          await removeMock(page)

          console.log('PREUVE états simulés (cochés)', tag, JSON.stringify({ elements: true, extensionAssociee: true, sauvegardeOuPhrase: true }))
          await injectMock(page, {
            reduit: false,
            etats: [true, true, true],
            sousTitre: 'Trois étapes pour bien démarrer. 3 faite sur 3.',
          })
          await proofApres(page, 'après cochés simulés ' + tag, format, {
            etats: ['fait', 'fait', 'fait'],
            statsVisible: false,
            santeVisible: false,
            grilleVisible: false,
            placeStats: true,
          })
          await shot(page, 'apres-coches-' + format.label + '-' + theme.label + '.png', format)
          await removeMock(page)

          await addLogin(page, 'GitHub', 'studio26', 'TresLongMotDePasseUnique!42xyz-2026')
          await page.keyboard.press('Escape')
          await page.waitForTimeout(300)
          await openDashboard(page)
          await page.waitForTimeout(400)
          const nbElementsReel = await page.evaluate(() => {
            const stats = [...document.querySelectorAll('.dashboard-stat')]
            const el = stats.find((b) => b.textContent.includes('Éléments'))
            return Number(el?.querySelector('strong')?.textContent.trim() ?? 'NaN')
          })
          console.log('PREUVE premier élément réel', tag, JSON.stringify({ elements: nbElementsReel }))
          assertEgal(nbElementsReel, 1, 'élément réel créé ' + tag)
          await injectMock(page, {
            reduit: true,
            etats: [nbElementsReel > 0, false, false],
            sousTitre: 'Plus que 2 étapes pour être prêt.',
          })
          await proofApres(page, 'après premier élément ' + tag, format, {
            etats: ['fait', 'a-faire', 'a-faire'],
            statsVisible: true,
            santeVisible: true,
            grilleVisible: true,
            statsAuDessusDesStats: true,
          })
          await shot(page, 'apres-premier-element-' + format.label + '-' + theme.label + '.png', format)
          await removeMock(page)
        }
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
console.log('termine', MODE)