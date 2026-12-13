import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Captures U01 — phase maquettes uniquement (aucun code src/ modifie).
// AVANT : harnais Playwright reel, coffre reel cree par l'UI, parcours
//   Réglages > Sauvegarde et import > « Importer depuis un autre
//   gestionnaire » tel qu'il existe : choix du fichier, resume de format
//   detecte apres lecture, rapport apres le bouton Importer.
// APRES : DIVULGUE — manipulation DOM temporaire via evaluate(), dans la
//   page Réglages ouverte, en reutilisant les classes existantes
//   (settings-section, onboarding-steps, import-summary, import-report,
//   import-warnings, button, checkbox, field, file-drop). Les donnees des
//   etapes 3 a 7 sont des exemples de maquette ; aucun import reel n'est
//   declenche par les captures « apres ». Aucun fichier src/ n'est modifie.
// La liste des gestionnaires (etape 1) reprend SOURCE_LABELS de
//   src/lib/import.ts a ce jour (ImportSource), formats reels a l'appui.
// Usage : node scripts/capture-u01.mjs [avant|apres|tout]
// Chromium headless uniquement ; jamais de smoke headed local.

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const PORT = 4329
const BASE = 'http://127.0.0.1:' + PORT
const OUT = path.join(ROOT, 'docs/screenshots/u01')
const PASSWORD = 'phrase de passe de test solide'
const MODE = process.argv[2] ?? 'tout'
if (!['avant', 'apres', 'tout'].includes(MODE)) {
  throw new Error('mode attendu : avant, apres ou tout')
}
const FORMATS = [
  { label: '1366x860', width: 1366, height: 860 },
  { label: '390x844', width: 390, height: 844 },
]
const THEMES = [
  { label: 'clair', value: 'light' },
  { label: 'sombre', value: 'dark' },
]

// Source labels is a jour dans src/lib/import.ts (16 ImportSource).
const GESTIONNAIRES = [
  ['Bitwarden', 'JSON — export protégé par mot de passe dédié recommandé'],
  ['Proton Pass', 'JSON'],
  ['Enpass', 'JSON / CSV'],
  ['1Password', '.1pux (pièces jointes) / CSV'],
  ['LastPass', 'CSV'],
  ['Chrome / Edge / Brave', 'CSV'],
  ['Firefox', 'CSV'],
  ['Safari', 'CSV'],
  ['Dashlane', 'JSON / CSV'],
  ['KeePass / KeePassXC', 'XML / base KDBX (flux séparé)'],
  ['NordPass', 'CSV'],
  ['Keeper', 'CSV'],
  ['RoboForm', 'CSV'],
  ['SafeInCloud', 'CSV'],
  ['CXF (FIDO)', 'JSON CXF — passkeys, flux dédié'],
  ['CSV générique', 'CSV — colonnes détectées'],
]

const ETAPES = [
  { id: 'choisir', titre: 'Choisir votre ancien gestionnaire', suivant: 'Continuer' },
  { id: 'exporter', titre: 'Voir comment exporter', suivant: 'J’ai exporté mon fichier' },
  { id: 'apercu', titre: 'Aperçu avant écriture', suivant: 'Voir les doublons' },
  { id: 'doublons', titre: 'Doublons', suivant: 'Continuer' },
  { id: 'confirmation', titre: 'Import après confirmation', suivant: 'Importer définitivement' },
  { id: 'rapport', titre: 'Ce qui n’a pas été repris', suivant: 'Continuer' },
  { id: 'supprimer', titre: 'Supprimer le fichier exporté', suivant: 'Terminer' },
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
  await dialog.getByRole('heading', { name: 'Importer depuis un autre gestionnaire' }).waitFor()
  return dialog
}

async function scrollImportSectionIntoView(page) {
  await page.evaluate(() => {
    const heads = [...document.querySelectorAll('h3')]
    const h = heads.find((el) => el.textContent.trim() === 'Importer depuis un autre gestionnaire')
    h?.closest('section')?.scrollIntoView({ block: 'start' })
  })
  await page.waitForTimeout(400)
}

// Relevé DOM du parcours actuel (lecture seule).
async function releveAvant(page, phase) {
  return page.evaluate((phaseName) => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
    }
    const heads = [...document.querySelectorAll('h3')]
    const h = heads.find((el) => el.textContent.trim() === 'Importer depuis un autre gestionnaire')
    const section = h?.closest('section') ?? null
    const texte = section?.textContent ?? ''
    const summary = section?.querySelector('.import-summary')
    const report = section?.querySelector('.import-report')
    const boutonImporter = [...(section?.querySelectorAll('button') ?? [])].find((b) =>
      /Importer \d+ élément/.test(b.textContent),
    )
    return {
      phase: phaseName,
      viewport: { width: innerWidth, height: innerHeight },
      debordement: document.documentElement.scrollWidth > innerWidth + 1,
      sectionImportPresente: Boolean(section),
      assistantPresent: Boolean(document.querySelector('[data-u01-wizard], [data-migration-wizard], [data-migration-step]')),
      mentionAssistant: /Assistant de migration/.test(texte),
      mentionEtapes: /Étape \d+ sur|voir comment exporter|comment exporter/i.test(texte),
      mentionApercuAvant: /aperçu avant écriture/i.test(texte),
      mentionSupprimerExport: /supprim\w* (le|ce|votre) fichier exporté/i.test(texte),
      apercuParElement: section?.querySelectorAll('[data-import-preview-item]').length ?? 0,
      lignesNonRepris: section?.querySelectorAll('[data-non-repris]').length ?? 0,
      resumeTexte: summary ? summary.textContent.trim().replace(/\s+/g, ' ') : null,
      resumeVisible: visible(summary),
      boutonImporterTexte: boutonImporter ? boutonImporter.textContent.trim() : null,
      rapportTexte: report ? report.textContent.trim().replace(/\s+/g, ' ') : null,
      avertissements: [...(section?.querySelectorAll('.import-warnings li') ?? [])].map((li) =>
        li.textContent.trim(),
      ),
      caseDoublons: [...(section?.querySelectorAll('.checkbox') ?? [])].map((el) =>
        el.textContent.trim().replace(/\s+/g, ' '),
      ),
    }
  }, phase)
}

function verifieAvant(info, tag, phase) {
  console.log('PREUVE AVANT ' + phase + ' ' + tag, JSON.stringify(info))
  assertEgal(info.debordement, false, 'débordement horizontal avant ' + phase + ' ' + tag)
  assertEgal(info.sectionImportPresente, true, 'section import présente ' + tag)
  // État actuel prouvé : ni description guidée, ni modèle d'étapes.
  assertEgal(info.assistantPresent, false, 'aucun assistant guidé avant ' + tag)
  assertEgal(info.mentionAssistant, false, 'aucune mention d’assistant avant ' + tag)
  assertEgal(info.mentionEtapes, false, 'aucun parcours en étapes avant ' + tag)
  assertEgal(info.mentionApercuAvant, false, 'aucun aperçu avant écriture annoncé avant ' + tag)
  assertEgal(info.mentionSupprimerExport, false, 'aucun rappel de suppression avant ' + tag)
  assertEgal(info.apercuParElement, 0, 'aucun aperçu par élément avant ' + tag)
  assertEgal(info.lignesNonRepris, 0, 'aucun rapport de non-repris par élément avant ' + tag)
  if (phase === 'format') {
    assertVrai(info.resumeTexte && /détecté/.test(info.resumeTexte), 'résumé de détection ' + tag + ' : ' + info.resumeTexte)
    assertVrai(info.boutonImporterTexte && /Importer \d+ élément/.test(info.boutonImporterTexte), 'bouton Importer N ' + tag)
  }
  if (phase === 'rapport') {
    assertVrai(info.rapportTexte && /ajouté/.test(info.rapportTexte), 'rapport actuel compteur ' + tag + ' : ' + info.rapportTexte)
  }
}

// Corps HTML de chaque étape « après » (maquette, données d'exemple).
function corpsEtape(index) {
  if (index === 0) {
    const lignes = GESTIONNAIRES.map(
      (g, i) =>
        '<label class="checkbox"><input type="radio" name="u01-gestionnaire"' +
        (i === 0 ? ' checked' : '') +
        '><span><strong>' + g[0] + '</strong> — <span>' + g[1] + '</span></span></label>',
    ).join('')
    return (
      '<p>Choisissez d’où vient votre fichier. La détection reste possible si vous ne savez pas : l’aperçu (étape 3) confirmera le format lu.</p>' +
      '<div style="display:flex;flex-direction:column;gap:var(--space-2);max-height:46vh;overflow-y:auto;padding-right:var(--space-1)">' +
      lignes +
      '</div>'
    )
  }
  if (index === 1) {
    return (
      '<p>Pour <strong>Bitwarden</strong> : ouvrez les réglages du coffre, puis « Exporter ». Dans Coffre, le fichier sera relu à l’étape suivante — rien n’est encore importé.</p>' +
      '<ol class="import-warnings" style="padding-left:var(--space-5)">' +
      '<li><strong>Préférez l’export JSON protégé par un mot de passe dédié</strong> à l’export : Coffre le déchiffre en mémoire, avec ce mot de passe seul.</li>' +
      '<li>Évitez l’export lié au compte Bitwarden : Coffre ne peut pas le lire.</li>' +
      '<li>Si vous choisissez un CSV, il sera <strong>en clair</strong> : gardez-le dans vos Téléchargements le moins longtemps possible (étape 7).</li>' +
      '</ol>' +
      '<div class="import-report"><p>Autres gestionnaires : 1Password → export .1pux · Proton Pass → export JSON · KeePass / KeePassXC → XML (ou base KDBX, flux séparé dans les réglages).</p></div>'
    )
  }
  if (index === 2) {
    return (
      '<div class="import-summary"><strong>12</strong><span>éléments détectés · JSON Bitwarden (export protégé lu)</span></div>' +
      '<div class="import-summary"><strong>8</strong><span>Connexions</span></div>' +
      '<div class="import-summary"><strong>2</strong><span>Comptes et cartes</span></div>' +
      '<div class="import-summary"><strong>2</strong><span>Notes</span></div>' +
      '<ul class="import-warnings">' +
      '<li>Pièces jointes détectées dans ce fichier : <strong>aucune</strong> (les .1pux 1Password en portent — l’aperçu les listera ici).</li>' +
      '<li>GitHub — studio26 · Banque — client · Ancien forum — ada (aperçu : titres et identifiants seulement, jamais les mots de passe).</li>' +
      '<li>1 avertissement sera rapporté à l’étape « Ce qui n’a pas été repris », avec sa raison.</li>' +
      '</ul>' +
      '<p><strong>Rien n’est écrit dans le coffre à ce stade.</strong> Vous pourrez abandonner à chaque étape.</p>'
    )
  }
  if (index === 3) {
    return (
      '<p>2 éléments de ce fichier existent déjà dans « Personnel ». Choix par élément, <strong>ignorer est la valeur par défaut</strong> :</p>' +
      '<div class="import-summary"><strong>GitHub</strong><span>studio26 — déjà présent dans le coffre</span></div>' +
      '<div class="settings-actions" style="justify-content:flex-start">' +
      '<button type="button" class="button button--secondary">Ignorer (défaut)</button>' +
      '<button type="button" class="button button--ghost">Importer une copie</button></div>' +
      '<div class="import-summary"><strong>Banque</strong><span>client — déjà présent dans le coffre</span></div>' +
      '<div class="settings-actions" style="justify-content:flex-start">' +
      '<button type="button" class="button button--secondary">Ignorer (défaut)</button>' +
      '<button type="button" class="button button--ghost">Importer une copie</button></div>' +
      '<p class="field__hint">Aucun élément n’est remplacé silencieusement : « importer une copie » crée un élément distinct.</p>'
    )
  }
  if (index === 4) {
    return (
      '<div class="import-summary"><strong>10</strong><span>éléments seront ajoutés à « Personnel » · 2 doublons ignorés · rien n’est encore écrit</span></div>' +
      '<label class="field"><span class="field__label">Coffre de destination</span>' +
      '<select class="input" disabled><option>Personnel</option></select></label>' +
      '<label class="checkbox"><input type="checkbox" checked><span><strong>Je confirme</strong> importer ces 10 éléments dans « Personnel ». Cette confirmation explicite est l’étape d’écriture : avant elle, tout abandon ne change rien.</span></label>'
    )
  }
  if (index === 5) {
    return (
      '<div class="import-report"><p>10 éléments ajoutés au coffre (maquette — import simulé, aucune écriture réelle).</p></div>' +
      '<p><strong>Ce qui n’a pas été repris, avec la raison :</strong></p>' +
      '<ul class="import-warnings">' +
      '<li data-non-repris><strong>Doublon ignoré</strong> — GitHub (studio26) : déjà présent, « Ignorer » choisi à l’étape 4.</li>' +
      '<li data-non-repris><strong>Doublon ignoré</strong> — Banque (client) : déjà présent, « Ignorer » choisi à l’étape 4.</li>' +
      '<li data-non-repris><strong>Champ non repris</strong> — Ancien forum : un champ inconnu de l’export n’a pas d’équivalent dans Coffre ; l’élément, lui, est importé.</li>' +
      '<li data-non-repris><strong>Pièce jointe non reprise</strong> — pièce jointe d’un doublon ignoré : elle ne suit que si l’élément est importé.</li>' +
      '</ul>'
    )
  }
  return (
    '<div class="onboarding-success"><p><strong>Supprimez le fichier exporté.</strong> C’est un fichier en clair (ou protégé par un mot de passe dédié) qui contient vos secrets : videz-le de vos Téléchargements et de la Corbeille, ou supprimez-le dès la fin de l’import.</p></div>' +
    '<ul class="import-warnings">' +
    '<li>Ne le laissez pas dans Téléchargements, sur le Bureau ou dans un dossier synchronisé.</li>' +
    '<li>Si l’assistant est fermé avant cette étape, ce rappel reste à afficher au prochain passage.</li>' +
    '</ul>'
  )
}

// APRÈS : injection DOM temporaire divulguée (voir l'en-tête).
async function injecteEtape(page, index) {
  const etape = ETAPES[index]
  const progression = ETAPES.map(
    (e, i) =>
      '<li class="onboarding-step ' + (i < index ? 'is-done' : i === index ? 'is-active' : '') + '">' +
      '<span class="onboarding-step__number">' + (i + 1) + '</span><h3>' + e.titre + '</h3></li>',
  ).join('')
  await page.evaluate(
    ({ idx, titre, suivant, progressionHtml, corpsHtml, total }) => {
      const content = document.querySelector('.settings__content')
      if (!content) throw new Error('settings__content introuvable')
      content.querySelectorAll('[data-u01-wizard]').forEach((el) => el.remove())
      const pageEl = content.querySelector('.settings__page')
      if (pageEl) pageEl.style.display = 'none'
      const wizard = document.createElement('section')
      wizard.className = 'settings__page'
      wizard.setAttribute('data-u01-wizard', '')
      wizard.setAttribute('data-u01-step', String(idx + 1))
      wizard.setAttribute('data-u01-maquette', 'dom-temporaire')
      wizard.innerHTML =
        '<div class="settings-section" data-u01-carte>' +
        '<div class="settings-section__head"><div>' +
        '<h3>Assistant de migration</h3>' +
        '<p>Étape ' + (idx + 1) + ' sur ' + total + ' — ' + titre +
        ' · Maquette (DOM temporaire du script de capture, aucun fichier src modifié, aucune écriture).</p>' +
        '</div></div>' +
        '<ol class="onboarding-steps" style="flex-direction:row;flex-wrap:wrap;gap:var(--space-3);margin:0">' +
        progressionHtml + '</ol>' +
        '<div data-u01-corps>' + corpsHtml + '</div>' +
        '<div class="settings-actions">' +
        '<button type="button" class="button button--ghost">Abandonner — rien n’est écrit</button>' +
        (idx > 0 ? '<button type="button" class="button button--secondary">Retour</button>' : '') +
        '<button type="button" class="button button--primary">' + suivant + '</button>' +
        '</div></div>'
      content.prepend(wizard)
      // Maquette mobile : progression en colonne (la ligne horizontale
      // se chevauche en 390 px) ; le contenu reste défilable.
      if (innerWidth < 768) {
        const ol = wizard.querySelector('.onboarding-steps')
        if (ol) ol.style.flexDirection = 'column'
      }
      wizard.scrollIntoView({ block: 'start' })
    },
    {
      idx: index,
      titre: etape.titre,
      suivant: etape.suivant,
      progressionHtml: progression,
      corpsHtml: corpsEtape(index),
      total: ETAPES.length,
    },
  )
  await page.waitForTimeout(300)
}

async function releveApres(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
    }
    const wizard = document.querySelector('[data-u01-wizard]')
    const carte = wizard?.querySelector('[data-u01-carte]')
    return {
      viewport: { width: innerWidth, height: innerHeight },
      debordement: document.documentElement.scrollWidth > innerWidth + 1,
      wizardPresent: Boolean(wizard),
      wizardVisible: visible(carte),
      etape: wizard?.getAttribute('data-u01-step') ?? null,
      maquette: wizard?.getAttribute('data-u01-maquette') ?? null,
      entete: wizard?.querySelector('h3')?.textContent.trim() ?? null,
      titreEtape: wizard?.querySelector('[data-u01-corps]')?.textContent.trim().slice(0, 60) ?? null,
      ordreEtapes: [...(wizard?.querySelectorAll('.onboarding-step h3') ?? [])].map((el) =>
        el.textContent.trim(),
      ),
      abandonVisible: visible(
        [...(wizard?.querySelectorAll('button') ?? [])].find((b) =>
          /Abandonner/.test(b.textContent),
        ),
      ),
      boutons: [...(wizard?.querySelectorAll('button') ?? [])].map((b) => b.textContent.trim()),
      gestionnaires: [...(wizard?.querySelectorAll('input[name="u01-gestionnaire"]') ?? [])].length,
      nonRepris: wizard?.querySelectorAll('[data-non-repris]').length ?? 0,
    }
  })
}

function verifieApres(info, index, tag) {
  const etape = ETAPES[index]
  console.log('PREUVE APRÈS (maquette) étape ' + (index + 1) + ' ' + tag, JSON.stringify(info))
  assertEgal(info.debordement, false, 'débordement horizontal après étape ' + (index + 1) + ' ' + tag)
  assertEgal(info.wizardPresent, true, 'assistant maquette présent ' + tag)
  assertEgal(info.wizardVisible, true, 'carte assistant visible ' + tag)
  assertEgal(info.etape, String(index + 1), 'numéro d’étape ' + tag)
  assertEgal(info.maquette, 'dom-temporaire', 'maquette divulguée ' + tag)
  assertEgal(info.entete, 'Assistant de migration', 'titre assistant ' + tag)
  assertEgal(info.ordreEtapes, ETAPES.map((e) => e.titre), 'ordre DOM des étapes ' + tag)
  assertEgal(info.abandonVisible, true, 'abandon sans écriture visible ' + tag)
  assertVrai(info.boutons.includes(etape.suivant), 'bouton suivant « ' + etape.suivant + ' » ' + tag)
  if (index === 0) assertEgal(info.gestionnaires, GESTIONNAIRES.length, 'gestionnaires proposés ' + tag)
  if (index === 5) assertEgal(info.nonRepris, 4, 'lignes non-repris motivées ' + tag)
}

async function capturesAvant(page, format, theme) {
  const tag = format.label + ' ' + theme.label
  const settings = await openSettingsBackup(page)
  await scrollImportSectionIntoView(page)
  verifieAvant(await releveAvant(page, 'choix'), tag, 'choix')
  await shot(page, 'avant-choix-' + format.label + '-' + theme.label + '.png', format)

  const csv = [
    'name,url,username,password,notes',
    'GitHub,https://github.com,studio26,ancien-mot-de-passe,Compte existant',
    'Banque,https://banque.fr,client,secret-banque-1,Compte bancaire',
    'Ancien forum,https://forum.example,ada,secret-forum-1,',
  ].join('\n')
  await settings.locator('input[type="file"][accept*=".csv"]').setInputFiles({
    name: 'export.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  const importButton = settings.getByRole('button', { name: /Importer \d+ élément/ })
  await importButton.waitFor({ timeout: 30_000 })
  await scrollImportSectionIntoView(page)
  verifieAvant(await releveAvant(page, 'format'), tag, 'format')
  await shot(page, 'avant-format-' + format.label + '-' + theme.label + '.png', format)

  await importButton.click()
  await settings.locator('.import-report').waitFor({ timeout: 45_000 })
  await page.waitForTimeout(400)
  verifieAvant(await releveAvant(page, 'rapport'), tag, 'rapport')
  await shot(page, 'avant-rapport-' + format.label + '-' + theme.label + '.png', format)
}

async function capturesApres(page, format, theme) {
  const tag = format.label + ' ' + theme.label
  const noms = ['choisir', 'exporter', 'apercu', 'doublons', 'confirmation', 'rapport-non-repris', 'supprimer-fichier']
  for (let i = 0; i < ETAPES.length; i++) {
    await injecteEtape(page, i)
    verifieApres(await releveApres(page), i, tag)
    await shot(
      page,
      'apres-etape' + (i + 1) + '-' + noms[i] + '-' + format.label + '-' + theme.label + '.png',
      format,
    )
  }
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
        if (MODE === 'avant' || MODE === 'tout') {
          await capturesAvant(page, format, theme)
        }
        if (MODE === 'apres' || MODE === 'tout') {
          // Les maquettes « après » supposent les Réglages ouverts sur la
          // page Sauvegarde et import (rouvrir si le mode « avant » vient
          // de fermer la modale par le rapport, ou en mode « apres » seul).
          const settingsOpen = await page
            .getByRole('heading', { name: 'Sauvegarde et import' })
            .isVisible()
            .catch(() => false)
          if (!settingsOpen) {
            await openSettingsBackup(page)
          }
          await capturesApres(page, format, theme)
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
console.log('terminé (mode ' + MODE + ')')