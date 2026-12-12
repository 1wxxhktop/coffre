import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U16 : formulaire de création d’une connexion, avant/après.
// Avant : état réel actuel, via le harnais Playwright du dépôt (aucune
// manipulation du DOM, hors remise du défilement de la modale à zéro pour
// mesurer la position du mot de passe depuis le haut du formulaire).
// Après : maquettes par réordonnancement temporaire du DOM (evaluate),
// en réutilisant les nœuds et les classes existants du formulaire réel ;
// aucun fichier src/ n’est modifié et rien n’est enregistré depuis les
// maquettes. Le titre « GitHub » de la maquette de création simule la
// déduction depuis le site (github.com → GitHub) prévue par la fiche U16.
// Usage : node scripts/capture-u16.mjs avant|apres|tout

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4316
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u16')
const PASSWORD = 'phrase de passe de test solide'
const MODE = process.argv[2] ?? 'tout'
const FORMATS = [
  { label: '1366x860', width: 1366, height: 860 },
  { label: '390x844', width: 390, height: 844 },
]
const THEMES = [
  { label: 'clair', value: 'light' },
  { label: 'sombre', value: 'dark' },
]
const SUGGESTION = 'vR8!kQ2#mZ9pL4xT'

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

async function openCreateDialog(page) {
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: 'Nouvel élément' }).waitFor()
  await dialog.getByLabel('Titre', { exact: true }).waitFor()
  return dialog
}

async function closeDialog(page) {
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 }).catch(async () => {
    await page.locator('.modal__header').getByRole('button', { name: /^(Fermer|Close)$/ }).click().catch(() => {})
    await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15_000 }).catch(() => {})
  })
}

async function shot(page, name) {
  await page.locator('.toast').waitFor({ state: 'detached', timeout: 12_000 }).catch(() => {})
  await page.waitForTimeout(350)
  await page.screenshot({ path: path.join(OUT, name), animations: 'disabled', caret: 'hide' })
  console.log('capture', name)
}

// Relevés DOM du formulaire ouvert : ordre des champs, position du mot de
// passe et défilement nécessaire dans la modale.
async function proof(page, tag) {
  const info = await page.evaluate(() => {
    const root = document.querySelector('.item-dialog')
    if (!root) return { erreur: 'formulaire introuvable' }
    const scroller =
      root.closest('.modal__body') || document.querySelector('.item-panel__body')
    const labelText = (field) =>
      field.querySelector(':scope > .field__label')?.textContent.trim() ??
      (field.querySelector('.expiry-reminder') ? 'Rappel d\u2019échéance' : null)
    const fields = [...root.querySelectorAll('.field')]
      .map((field) => ({ libelle: labelText(field), el: field, rect: field.getBoundingClientRect() }))
      .filter((entry) => entry.libelle)
    const bodyRect = scroller?.getBoundingClientRect()
    const mdp = fields.find((entry) => entry.libelle === 'Mot de passe')
    const mdpInput = mdp?.el.querySelector('input') ?? null
    const siteField = fields.find((entry) => entry.libelle === 'Adresses du site')
    const aLecran = bodyRect
      ? fields
          .filter((entry) => entry.rect.bottom > bodyRect.top && entry.rect.top < bodyRect.bottom)
          .map((entry) => entry.libelle)
      : []
    const visible = [...root.querySelectorAll('.field__label')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => el.textContent.trim())
    return {
      champsALecran: aLecran,
      ordreEtChampsVisibles: visible,
      ordreComplet: fields.map((entry) => entry.libelle),
      site: siteField && bodyRect
        ? {
            hautDepuisHautCorps: Math.round(siteField.rect.top - bodyRect.top + (scroller.scrollTop || 0)),
            basDepuisHautCorps: Math.round(siteField.rect.bottom - bodyRect.top + (scroller.scrollTop || 0)),
            entierementVisibleSansDefiler:
              siteField.rect.top >= bodyRect.top && siteField.rect.bottom <= bodyRect.bottom,
          }
        : null,
      modaleDefile: scroller
        ? {
            scrollHeight: scroller.scrollHeight,
            clientHeight: scroller.clientHeight,
            defilementNecessaire: scroller.scrollHeight > scroller.clientHeight + 1,
          }
        : null,
      motDePasse: mdp && bodyRect
        ? {
            hautDepuisHautCorps: Math.round(mdp.rect.top - bodyRect.top + (scroller.scrollTop || 0)),
            basDepuisHautCorps: Math.round(mdp.rect.bottom - bodyRect.top + (scroller.scrollTop || 0)),
            entierementVisibleSansDefiler:
              mdp.rect.top >= bodyRect.top && mdp.rect.bottom <= bodyRect.bottom,
            valeur: mdpInput ? mdpInput.value : null,
          }
        : null,
      suggestionPresente: Boolean(root.querySelector('[data-u16-suggestion]')),
      plusOptions: (() => {
        const toggle = root.querySelector('[data-u16-toggle]')
        if (!toggle) return null
        return {
          libelle: toggle.textContent.trim().replace(/\s+/g, ' '),
          ouvert: toggle.getAttribute('aria-expanded'),
          entierementVisibleSansDefiler: bodyRect
            ? toggle.getBoundingClientRect().bottom <= bodyRect.bottom
            : null,
        }
      })(),
      suggestionVisibleSansDefiler: (() => {
        const block = root.querySelector('[data-u16-suggestion]')
        if (!block || !bodyRect) return null
        const r = block.getBoundingClientRect()
        return r.top >= bodyRect.top && r.bottom <= bodyRect.bottom
      })(),
    }
  })
  console.log('PREUVE', tag, JSON.stringify(info))
  return info
}

// Maquette « après » : réordonne les nœuds réels du formulaire.
// Essentiel : Adresses du site, Titre, Identifiant, Mot de passe (+ suggestion
// en création). Le reste passe dans « Plus d’options » (replié en création,
// déplié en modification). Aucun enregistrement n’est fait depuis la maquette.
async function transformApres(page, { suggestion, ouvert, titreRempli }) {
  const info = await page.evaluate(
    ({ suggestionValue, ouvert, titreRempli }) => {
      const dialog = document.querySelector('.item-dialog')
      if (!dialog) return { erreur: 'formulaire introuvable' }
      const findField = (text) =>
        [...dialog.querySelectorAll('.field')].find(
          (f) => f.querySelector(':scope > .field__label')?.textContent.trim() === text,
        )
      const setValue = (input, value) => {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value',
        )?.set
        if (setter) setter.call(input, value)
        else input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const site = findField('Adresses du site')
      const titre = findField('Titre')
      const identifiant = findField('Identifiant')
      const motDePasse = findField('Mot de passe')
      const coffre = findField('Coffre')
      const etiquettes = findField('Étiquettes')
      const rappel = [...dialog.querySelectorAll('.field')].find((f) =>
        f.querySelector('.expiry-reminder'),
      )
      const totp = findField('Clé TOTP (2FA)')
      const saisie = findField('Séquence de saisie automatique')
      const notes = findField('Notes')
      const personnalises = dialog.querySelector('.custom-fields')
      const associes = dialog.querySelector('.related-items')
      const piecesJointes = dialog.querySelector('.attachments')
      const favoriSpan = [...dialog.querySelectorAll('span')].find(
        (el) => el.textContent.trim() === 'Marquer comme favori',
      )
      const favori = favoriSpan?.closest('label') ?? null
      const manquants = [
        ['site', site], ['titre', titre], ['identifiant', identifiant],
        ['motDePasse', motDePasse], ['coffre', coffre], ['etiquettes', etiquettes],
        ['rappel', rappel], ['totp', totp], ['notes', notes],
        ['personnalises', personnalises], ['piecesJointes', piecesJointes],
      ].filter(([, el]) => !el).map(([name]) => name)
      if (manquants.length > 0) return { erreur: 'champs introuvables: ' + manquants.join(',') }
      if (titreRempli) {
        const input = titre.querySelector('input')
        if (input && !input.value) setValue(input, titreRempli)
      }
      const essentiel = document.createElement('div')
      essentiel.className = 'form-grid'
      essentiel.setAttribute('data-u16-essentiel', '')
      for (const el of [site, titre, identifiant, motDePasse]) essentiel.append(el)
      if (suggestionValue) {
        const block = document.createElement('div')
        block.className = 'field field--full'
        block.setAttribute('data-u16-suggestion', '')
        block.innerHTML =
          '<span class="field__hint">Suggestion \u2014 mot de passe fort'+
          ' \u00e0 utiliser seulement si le site vous en demande un nouveau'+
          ' (le champ ci-dessus reste vide) :</span>'+
          '<span class="input-group">'+
          '<input class="input input--mono" readonly value="' + suggestionValue + '"'+
          ' aria-label="Mot de passe propos\u00e9">'+
          '<button type="button" class="button button--secondary button--sm">Utiliser</button>'+
          '</span>'
        essentiel.append(block)
      }
      const plus = document.createElement('div')
      plus.className = 'item-dialog'
      plus.setAttribute('data-u16-plus', '')
      for (const el of [coffre, etiquettes, rappel, totp, saisie, notes, personnalises, associes, piecesJointes, favori]) {
        if (el) plus.append(el)
      }
      if (!ouvert) plus.style.display = 'none'
      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.className = 'link-button'
      toggle.setAttribute('data-u16-toggle', '')
      toggle.setAttribute('aria-expanded', ouvert ? 'true' : 'false')
      toggle.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"'+
        ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'+
        (ouvert ? ' style="transform: rotate(180deg)"' : '') +
        '><path d="m6 9 6 6 6-6"/></svg><span>Plus d\u2019options</span>'
      const picker = dialog.querySelector('.type-picker')
      if (picker) picker.after(essentiel)
      else dialog.prepend(essentiel)
      essentiel.after(toggle, plus)
      for (const grid of [...dialog.querySelectorAll('.form-grid')]) {
        if (grid !== essentiel && grid.children.length === 0) grid.remove()
      }
      const scroller =
        dialog.closest('.modal__body') || document.querySelector('.item-panel__body')
      if (scroller) scroller.scrollTop = 0
      return {
        essentiel: [...essentiel.children].map(
          (el) => el.querySelector(':scope > .field__label')?.textContent.trim() ?? el.getAttribute('data-u16-suggestion') ?? '?',
        ),
        plusAffiche: getComputedStyle(plus).display,
      }
    },
    { suggestionValue: suggestion ? SUGGESTION : null, ouvert, titreRempli },
  )
  console.log('MAQUETTE apres', JSON.stringify(info))
  return info
}

// Crée une connexion complète (étiquettes, rappel, 2FA, notes, champ
// personnalisé) puis l’ouvre en modification dans le panneau de détail.
async function createCompleteLogin(page) {
  const dialog = await openCreateDialog(page)
  await dialog.getByLabel('Titre', { exact: true }).fill('GitHub')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('studio26')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('TresLongMotDePasseUnique!42xyz-2026')
  await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
  await dialog.getByPlaceholder('travail, perso').fill('travail, perso')
  const rappel = dialog.locator('.expiry-reminder .checkbox input')
  await rappel.check()
  await dialog.locator('.expiry-reminder__date').fill('2027-01-15')
  await dialog.getByPlaceholder('JBSW Y3DP EHPK 3PXP').fill('JBSW Y3DP EHPK 3PXP')
  await dialog.getByPlaceholder('Informations complémentaires…').fill('Compte principal, créé en 2024.')
  await dialog.getByRole('button', { name: 'Ajouter un champ' }).click()
  await dialog.getByLabel('Nom du champ personnalisé').fill('Code de secours')
  await dialog.getByLabel('Valeur de Code de secours').fill('alpha bravo delta')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
  const panel = page.locator('.item-panel')
  await panel.getByRole('heading', { name: 'GitHub' }).waitFor()
  await panel.getByRole('button', { name: 'Modifier' }).click()
  await page.waitForTimeout(400)
  return panel
}

const browser = await chromium.launch()
try {
  await waitServer()
  for (const format of FORMATS) {
    for (const theme of THEMES) {
      const tag = format.label + ' ' + theme.label
      if (MODE === 'avant' || MODE === 'tout') {
        const context = await browser.newContext({ viewport: { width: format.width, height: format.height } })
        await context.addInitScript((value) => {
          localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
        }, theme.value)
        const page = await context.newPage()
        try {
          await createVault(page)
          const dialog = await openCreateDialog(page)
          await dialog.getByLabel('Titre', { exact: true }).fill('GitHub')
          await dialog.getByLabel('Identifiant', { exact: true }).fill('studio26')
          await page.evaluate(() => {
            const body = document.querySelector('.modal__body')
            if (body) body.scrollTop = 0
          })
          await page.waitForTimeout(250)
          await proof(page, 'avant création ' + tag)
          await shot(page, 'avant-' + format.label + '-' + theme.label + '.png')
          await closeDialog(page)
        } finally {
          await context.close()
        }
      }
      if (MODE === 'apres' || MODE === 'tout') {
        const context = await browser.newContext({ viewport: { width: format.width, height: format.height } })
        await context.addInitScript((value) => {
          localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
        }, theme.value)
        const page = await context.newPage()
        try {
          await createVault(page)
          const dialog = await openCreateDialog(page)
          await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
          await dialog.getByLabel('Identifiant', { exact: true }).fill('studio26')
          await transformApres(page, { suggestion: true, ouvert: false, titreRempli: 'GitHub' })
          await page.waitForTimeout(250)
          await proof(page, 'après création ' + tag)
          await shot(page, 'apres-' + format.label + '-' + theme.label + '.png')
          await closeDialog(page)

          await createCompleteLogin(page)
          await transformApres(page, { suggestion: false, ouvert: true, titreRempli: null })
          await page.waitForTimeout(250)
          await proof(page, 'après modification ' + tag)
          await shot(page, 'apres-modification-' + format.label + '-' + theme.label + '.png')
        } finally {
          await context.close()
        }
      }
    }
  }
} finally {
  await browser.close().catch(() => {})
  server.kill('SIGTERM')
  setTimeout(() => { try { server.kill('SIGKILL') } catch {} }, 1500)
}
console.log('termine', MODE)