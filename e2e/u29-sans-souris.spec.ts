import { expect, test, type Page } from '@playwright/test'
import { PASSWORD } from './helpers'

/**
 * U29 — parcours complet sans souris : créer un coffre, ajouter, trouver,
 * copier, modifier, supprimer et verrouiller au clavier seul, en français
 * puis en anglais, avec un focus toujours visible.
 *
 * Aucun clic souris ni .focus() programmatique dans ce fichier : uniquement
 * Tab / Maj+Tab, flèches, Entrée, Espace, Échap et frappe au clavier.
 * Les assertions ne font que lire l'état (visibilité, élément focalisé).
 *
 * WebKit (Playwright) ne focalise pas les boutons par Tabulation sans
 * l'option système macOS de tabulation complète — même limite que dans
 * accessibility.spec.ts. Le parcours y est donc sauté ; il est prouvé en
 * Chromium. En vrai Safari, il suppose ce réglage activé.
 */

interface FocusInfo {
  name: string
  tag: string
  focusVisible: boolean
  ring: boolean
  isBody: boolean
}

async function focusInfo(page: Page): Promise<FocusInfo> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) {
      return { name: '(body)', tag: 'BODY', focusVisible: false, ring: false, isBody: true }
    }
    const aria = el.getAttribute('aria-label') ?? ''
    const labels = Array.from(
      (el as HTMLInputElement).labels ?? [],
    ).map((label) => label.textContent?.trim() ?? '')
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
    const name =
      aria || labels.join(' ') || text || el.getAttribute('placeholder') || ''
    const style = getComputedStyle(el)
    const ring =
      el.matches(':focus-visible') ||
      (style.outlineStyle !== 'none' && style.outlineWidth !== '0px') ||
      style.boxShadow !== 'none'
    return {
      name,
      tag: el.tagName,
      focusVisible: el.matches(':focus-visible'),
      ring,
      isBody: false,
    }
  })
}

async function expectVisibleFocus(page: Page, where: string): Promise<FocusInfo> {
  const info = await focusInfo(page)
  expect(info.isBody, where).toBe(false)
  expect(info.ring, where).toBe(true)
  return info
}

/** Tabule jusqu'à atteindre un contrôle dont le nom correspond. */
async function tabUntil(page: Page, pattern: RegExp, where: string): Promise<FocusInfo> {
  for (let attempt = 0; attempt < 160; attempt += 1) {
    const info = await focusInfo(page)
    if (pattern.test(info.name)) return info
    await page.keyboard.press('Tab')
  }
  const last = await focusInfo(page)
  throw new Error(
    'tabUntil: cible introuvable (' + where + '), dernier focus: ' + JSON.stringify(last),
  )
}

async function typeFocused(page: Page, text: string): Promise<void> {
  await page.keyboard.type(text)
}

async function replaceFocusedValue(page: Page, text: string): Promise<void> {
  await page.keyboard.press('Control+a')
  await page.keyboard.type(text)
}

async function installClipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          ;(window as unknown as { __copied: string }).__copied = text
        },
        readText: async () =>
          (window as unknown as { __copied?: string }).__copied ?? '',
      },
    })
  })
}

function copied(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __copied?: string }).__copied,
  )
}

/** Crée un coffre neuf uniquement au clavier (écran français). */
async function createVaultByKeyboard(page: Page): Promise<void> {
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Créer votre coffre' }),
  ).toBeVisible()

  // Le champ mot de passe reçoit le focus initial (autoFocus).
  await expect
    .poll(async () => (await focusInfo(page)).name)
    .toContain('Mot de passe maître')
  await page.keyboard.press('Shift+Tab')
  const nameInfo = await focusInfo(page)
  expect(nameInfo.name).toContain('Nom du coffre')
  await expectVisibleFocus(page, 'nom du coffre')
  await replaceFocusedValue(page, 'Personnel')

  await tabUntil(page, /Mot de passe maître/, 'mot de passe maître')
  await expectVisibleFocus(page, 'mot de passe maître')
  await typeFocused(page, PASSWORD)

  await tabUntil(page, /Afficher le mot de passe/, 'bouton afficher')
  await expectVisibleFocus(page, 'bouton afficher le mot de passe')

  await tabUntil(page, /Confirmer le mot de passe/, 'confirmation')
  await typeFocused(page, PASSWORD)

  await tabUntil(page, /Aucune récupération par défaut/, 'case à cocher')
  await page.keyboard.press('Space')

  await tabUntil(page, /Créer mon coffre/, 'bouton créer')
  await expectVisibleFocus(page, 'bouton créer mon coffre')
  await page.keyboard.press('Enter')
  await expect(page.locator('.dashboard')).toBeVisible({ timeout: 45_000 })
}

test.describe('U29 — parcours complet sans souris', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(
      browserName === 'webkit',
      'WebKit/Playwright : Tab ne focalise pas les boutons sans tabulation complète (voir en-tête)',
    )
  })

  test('français : créer, ajouter, trouver, copier, modifier, supprimer, verrouiller au clavier seul', async ({
    page,
  }) => {
    await installClipboard(page)
    await createVaultByKeyboard(page)

    // Ajouter un élément : Tab jusqu'au bouton, Entrée, frappe dans le dialogue.
    await tabUntil(page, /Nouvel élément/, 'bouton nouvel élément')
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(
      dialog.getByRole('heading', { name: 'Nouvel élément' }),
    ).toBeVisible()

    await expect
      .poll(async () => (await focusInfo(page)).name)
      .toContain('Titre')
    await typeFocused(page, 'Alpha U29')

    await tabUntil(page, /Identifiant/, 'champ identifiant')
    await typeFocused(page, 'ada.u29')

    await tabUntil(page, /Mot de passe/, 'champ mot de passe')
    await typeFocused(page, 'mot-de-passe-u29!')

    await tabUntil(page, /Enregistrer/, 'bouton enregistrer (création)')
    await page.keyboard.press('Enter')
    const panel = page.locator('.item-panel')
    await expect(panel.getByRole('heading', { name: 'Alpha U29' })).toBeVisible()

    // Trouver : Échap ferme la fiche, Tab jusqu'à la recherche, frappe, Tab jusqu'à la ligne.
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await tabUntil(page, /Rechercher un élément/, 'recherche')
    await typeFocused(page, 'Alpha')
    const rowInfo = await tabUntil(page, /Alpha U29/, 'ligne Alpha U29')
    expect(rowInfo.tag).toBe('BUTTON')
    await expectVisibleFocus(page, 'ligne de liste')

    // Copier au clavier (raccourci p de U21, ligne focalisée).
    await page.keyboard.press('p')
    await expect.poll(() => copied(page)).toBe('mot-de-passe-u29!')

    // Modifier : Entrée ouvre la fiche, Tab jusqu'à Modifier, édition, Enregistrer.
    await page.keyboard.press('Enter')
    await expect(panel.getByRole('heading', { name: 'Alpha U29' })).toBeVisible()
    await tabUntil(page, /Modifier/, 'bouton modifier')
    await page.keyboard.press('Enter')
    await expect
      .poll(async () => (await focusInfo(page)).name)
      .toContain('Titre')
    await tabUntil(page, /Identifiant/, 'champ identifiant (édition)')
    await replaceFocusedValue(page, 'ada.u29.modifie')
    await tabUntil(page, /Enregistrer/, 'bouton enregistrer (édition)')
    await page.keyboard.press('Enter')
    await expect(panel.getByText('ada.u29.modifie')).toBeVisible()
    // Après l'enregistrement, le focus ne doit pas être perdu sur <body>.
    await expectVisibleFocus(page, 'focus après enregistrement de la modification')

    // Supprimer : menu « Plus d'actions » au clavier jusqu'à « Supprimer… »,
    // confirmation « Mettre à la corbeille » au clavier.
    await tabUntil(page, /Plus d’actions/, 'menu plus d’actions')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('End')
    await expect
      .poll(async () => (await focusInfo(page)).name)
      .toContain('Supprimer')
    await page.keyboard.press('Enter')
    const confirmTitle = page.getByRole('heading', {
      name: 'Déplacer vers la corbeille ?',
    })
    await expect(confirmTitle).toBeVisible()
    await tabUntil(page, /Mettre à la corbeille/, 'confirmation corbeille')
    await expectVisibleFocus(page, 'bouton de confirmation de suppression')
    await page.keyboard.press('Enter')
    await expect(panel).toHaveCount(0)
    await expect(page.locator('.item-row', { hasText: 'Alpha U29' })).toHaveCount(0)
    // Après la suppression, le focus ne doit pas être perdu sur <body>.
    await expectVisibleFocus(page, 'focus après suppression')

    // Verrouiller au clavier, puis déverrouiller au clavier.
    await tabUntil(page, /^Verrouiller/, 'bouton verrouiller')
    await expectVisibleFocus(page, 'bouton verrouiller')
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('heading', { name: 'Déverrouiller' }),
    ).toBeVisible()
    await expect
      .poll(async () => (await focusInfo(page)).name)
      .toContain('Mot de passe')
    await expectVisibleFocus(page, 'champ mot de passe (déverrouillage)')
    await typeFocused(page, PASSWORD)
    await page.keyboard.press('Enter')
    await expect(page.locator('.dashboard')).toBeVisible({ timeout: 45_000 })
  })

  test('assistant de migration : choix, fichier, aperçu et sortie au clavier', async ({
    page,
  }) => {
    await createVaultByKeyboard(page)

    await tabUntil(page, /Réglages/, 'bouton réglages (migration)')
    await page.keyboard.press('Enter')
    await tabUntil(page, /Sauvegarde et import/, 'section sauvegarde et import')
    await page.keyboard.press('Enter')
    const wizard = page.locator('[data-migration-wizard]')
    await expect(wizard).toBeVisible()
    await expect(wizard).toHaveAttribute('data-migration-step', '1')

    // Groupe de radios natif : Tab jusqu'au groupe, flèches jusqu'à
    // « CSV générique », focus visible à chaque arrêt.
    await tabUntil(page, /générique|1Password|Bitwarden/i, 'groupe de radios migration')
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const info = await focusInfo(page)
      if (/CSV générique/.test(info.name)) break
      await page.keyboard.press('ArrowDown')
    }
    expect((await focusInfo(page)).name).toContain('CSV générique')
    await expectVisibleFocus(page, 'radio CSV générique (migration)')

    await tabUntil(page, /Continuer/, 'bouton continuer (migration)')
    await expectVisibleFocus(page, 'bouton continuer (migration)')
    await page.keyboard.press('Enter')
    await expect(wizard).toHaveAttribute('data-migration-step', '2')

    // Le sélecteur de fichier natif ne se pilote pas en headless : on
    // dépose le fichier par l'API Playwright (aucun clic), comme le reste
    // de la suite, puis tout le reste du parcours est au clavier.
    const csv = [
      'name,url,username,password,notes',
      'Forum U29,https://forum.example,ada,mot-de-passe-forum,',
    ].join('\n')
    await wizard
      .locator('input[type="file"][accept*=".csv"]')
      .setInputFiles({
        name: 'export.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv),
      })

    await tabUntil(page, /Voir l’aperçu/, 'bouton voir l’aperçu')
    await expectVisibleFocus(page, 'bouton voir l’aperçu')
    await page.keyboard.press('Enter')
    await expect(wizard.locator('[data-import-preview-item]')).toHaveCount(1)
    await expect(wizard.getByText('Forum U29')).toBeVisible()

    // Échap avec un fichier lu : l'assistant demande confirmation d'abandon
    // au lieu de fermer les réglages ; on reprend ensuite l'import.
    await page.keyboard.press('Escape')
    await expect(
      page.getByRole('alertdialog', { name: 'Abandonner l’import ?' }),
    ).toBeVisible()
    await tabUntil(page, /Continuer l’import/, 'reprendre l’import')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('alertdialog', { name: 'Abandonner l’import ?' })).toBeVisible()
    await tabUntil(page, /^Abandonner$/, 'confirmer l’abandon')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('anglais : langue, verrouillage et déverrouillage au clavier seul', async ({
    page,
  }) => {
    await createVaultByKeyboard(page)

    await tabUntil(page, /Réglages/, 'bouton réglages')
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('heading', { name: 'Réglages' }),
    ).toBeVisible()

    const languageInfo = await tabUntil(page, /^Langue/, 'sélecteur de langue')
    expect(languageInfo.tag).toBe('SELECT')
    await expectVisibleFocus(page, 'sélecteur de langue')
    // Select natif au clavier : flèche puis initiale de l'option
    // (« e » pour English, mécanisme standard des listes natives),
    // Entrée pour valider si la liste est ouverte (WebKit).
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('e')
    await page.keyboard.press('Enter')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await page.keyboard.press('Escape')
    await expect
      .poll(async () => {
        await page.keyboard.press('Escape')
        return page.getByRole('dialog').count()
      })
      .toBe(0)

    await tabUntil(page, /^Lock/, 'bouton lock')
    await expectVisibleFocus(page, 'bouton lock')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Unlock' })).toBeVisible()
    await expect
      .poll(async () => (await focusInfo(page)).name)
      .toContain('Password')
    await expectVisibleFocus(page, 'password field (unlock)')
    await typeFocused(page, PASSWORD)
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('button', { name: 'New item' }),
    ).toBeVisible({ timeout: 45_000 })
  })
})
