import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U16 apres implementation : formulaire reel de creation et de
// modification d'une connexion, via le harnais Playwright du depot.
// Aucune manipulation du DOM dans le chemin apres : les champs sont
// remplis comme un utilisateur (site d'abord, titre deduit, suggestion
// affichee sans etre utilisee, reste replie sous Plus d'options).
// Les captures avant historiques restent dans le depot (code d'avant U16).
// Usage : node scripts/capture-u16.mjs

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4316
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u16')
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
      suggestionPresente: Boolean(root.querySelector('.password-suggestion')),
      plusOptions: (() => {
        const toggle = [...root.querySelectorAll('button')].find((b) => b.textContent.includes('Plus d\u2019options'))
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
        const block = root.querySelector('.password-suggestion')
        if (!block || !bodyRect) return null
        const r = block.getBoundingClientRect()
        return r.top >= bodyRect.top && r.bottom <= bodyRect.bottom
      })(),
    }
  })
  console.log('PREUVE', tag, JSON.stringify(info))
  return info
}

async function waitTitle(dialog, expected, page) {
  for (let i = 0; i < 50; i++) {
    const value = await dialog
      .getByLabel('Titre', { exact: true })
      .inputValue()
      .catch(() => '')
    if (value === expected) return
    await page.waitForTimeout(100)
  }
  throw new Error('Titre déduit introuvable : ' + expected)
}

// Crée une connexion complète dans l'UI réelle (options dépliées à la
// main), puis l'ouvre en modification — « Plus d'options » doit alors
// être ouvert d'office puisque des champs secondaires sont remplis.
async function createCompleteLogin(page) {
  const dialog = await openCreateDialog(page)
  await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
  await waitTitle(dialog, 'GitHub', page)
  await dialog.getByLabel('Identifiant', { exact: true }).fill('studio26')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('TresLongMotDePasseUnique!42xyz-2026')
  await dialog.getByRole('button', { name: 'Plus d’options' }).click()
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
      const context = await browser.newContext({ viewport: { width: format.width, height: format.height } })
      await context.addInitScript((value) => {
        localStorage.setItem('coffre:settings:v1', JSON.stringify({ theme: value }))
      }, theme.value)
      const page = await context.newPage()
      try {
        await createVault(page)

        // Creation minimale : site, titre deduit, identifiant, mot de
        // passe vide avec suggestion reelle affichee dessous.
        const dialog = await openCreateDialog(page)
        await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
        await waitTitle(dialog, 'GitHub', page)
        await dialog.getByLabel('Identifiant', { exact: true }).fill('studio26')
        await page.waitForTimeout(300)
        await proof(page, 'après création ' + tag)
        await shot(page, 'apres-' + format.label + '-' + theme.label + '.png')
        await closeDialog(page)

        // Sans adresse : aucun titre deduit, suggestion toujours là.
        const dialog2 = await openCreateDialog(page)
        await dialog2.getByLabel('Identifiant', { exact: true }).fill('studio26')
        await page.waitForTimeout(300)
        await proof(page, 'après sans adresse ' + tag)
        await shot(page, 'apres-sans-adresse-' + format.label + '-' + theme.label + '.png')
        await closeDialog(page)

        await createCompleteLogin(page)
        await page.waitForTimeout(300)
        await proof(page, 'après modification ' + tag)
        await shot(page, 'apres-modification-' + format.label + '-' + theme.label + '.png')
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
console.log('termine apres')
