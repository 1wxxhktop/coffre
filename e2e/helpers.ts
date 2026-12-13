import { expect, type Locator, type Page } from '@playwright/test'

export const PASSWORD = 'phrase de passe de test solide'

/** Crée un coffre neuf dans un contexte navigateur vierge. */
export async function createVault(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Créer votre coffre' })).toBeVisible()

  await page.getByLabel('Nom du coffre').fill('Personnel')
  await page.getByLabel('Mot de passe maître').fill(PASSWORD)
  await page.getByLabel('Confirmer le mot de passe').fill(PASSWORD)
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Créer mon coffre' }).click()

  await expect(page.locator('.dashboard')).toBeVisible({ timeout: 45_000 })
}

/** Bouton de création visible : action du bureau ou bouton flottant mobile. */
export async function newItemButton(page: Page): Promise<Locator> {
  const candidates = [
    page.locator('.mobile-tab-create'),
    page
      .locator('.empty__actions')
      .getByRole('button', { name: 'Ajouter un élément' }),
    page.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }),
  ]
  for (const candidate of candidates) {
    if (await candidate.isVisible()) return candidate
  }
  return candidates[candidates.length - 1]
}

/** Déplie « Autres types » dans la barre latérale s’il est replié (U19). */
export async function expandOtherTypes(page: Page): Promise<void> {
  const toggle = page.locator('[data-other-types-toggle]')
  if ((await toggle.count()) === 0) return
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click()
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
}

/** Affiche la liste « Tous les éléments », quel que soit le palier responsive. */
export async function showItems(page: Page): Promise<void> {
  const mobileTab = page
    .locator('.mobile-tabs')
    .getByRole('button', { name: 'Coffre', exact: true })
  if (await mobileTab.isVisible()) {
    await mobileTab.click()
  } else {
    await page
      .locator('.sidebar')
      .getByRole('button', { name: /^Tous les éléments/ })
      .click()
  }
  await expect(page.locator('.list-pane')).toBeVisible()
}

/**
 * Ajoute une connexion via la modale de création et renvoie le panneau de
 * détail resté ouvert sur la fiche de l’élément.
 */
export async function addLogin(
  page: Page,
  title = 'GitHub',
  username = 'studio26',
  password = 's3cret!',
  url = '',
): Promise<Locator> {
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()

  await dialog.getByLabel('Titre', { exact: true }).fill(title)
  await dialog.getByLabel('Identifiant', { exact: true }).fill(username)
  await dialog.getByLabel('Mot de passe', { exact: true }).fill(password)
  if (url) {
    await dialog.getByPlaceholder('https://exemple.com').fill(url)
  }
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: title })).toBeVisible()
  return panel
}

/** Ouvre les réglages, éventuellement sur une page donnée. */
export async function openSettings(page: Page, section?: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Réglages' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Réglages' })).toBeVisible()
  if (section) {
    await dialog.getByRole('button', { name: section, exact: true }).click()
  }
  return dialog
}

/** Ferme la vue courante (modale ou panneau de détail) avec Échap. */
export async function closeDialog(page: Page): Promise<void> {
  await page.keyboard.press('Escape')
  const dialogs = page.getByRole('dialog')
  if ((await dialogs.count()) === 0) return

  try {
    await expect(dialogs).toHaveCount(0, { timeout: 1_500 })
  } catch {
    // Après un téléchargement, WebKit peut laisser le focus hors de la page et
    // ignorer Échap. Le bouton de fermeture de la modale reste équivalent.
    await dialogs
      .last()
      .locator('.modal__header')
      .getByRole('button', { name: /^(Fermer|Close)$/ })
      .click()
    await expect(dialogs).toHaveCount(0)
  }
}

/**
 * Choisit un type d’élément dans le dialogue de création. Les types qui ne
 * tiennent pas sur la ligne sont repliés dans le menu « … ».
 */
export async function selectItemType(page: Page, label: string): Promise<void> {
  const dialog = page.getByRole('dialog')
  await dialog
    .getByRole('radiogroup', { name: 'Type d’élément' })
    .waitFor({ state: 'visible' })
  // Laisser le calcul de largeur du sélecteur se stabiliser avant de choisir
  // entre une pastille visible et le menu « … ».
  await page.waitForTimeout(250)
  const radio = dialog.getByRole('radio', { name: label })
  if ((await radio.count()) > 0) {
    await radio.click()
    return
  }
  await dialog.getByRole('button', { name: 'Plus de types d’éléments' }).click()
  await page.getByRole('menuitemradio', { name: label }).click()
}

/** Ouvre le menu d’actions d’un élément et clique sur une entrée. */
export async function clickItemMenu(page: Page, panel: Locator, label: string) {
  await panel.getByRole('button', { name: 'Plus d’actions' }).click()
  await page.getByRole('menuitem', { name: label }).click()
}

/** Active la sélection multiple depuis le menu de la liste. */
export async function enableSelection(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Options de la liste' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Sélection multiple' }).click()
}

/** Déplie « Plus d'options » du formulaire de connexion s'il est replié. */
export async function expandMoreOptions(scope: Locator): Promise<void> {
  const toggle = scope.getByRole('button', { name: 'Plus d’options' })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click()
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
}

/** Change le tri depuis le menu de la liste. */
export async function sortItems(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: 'Options de la liste' }).click()
  await page.getByRole('menuitemradio', { name: label }).click()
}
