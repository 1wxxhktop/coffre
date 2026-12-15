import { expect, test, type Page } from '@playwright/test'
import {
  addLogin,
  clickItemMenu,
  closeDialog,
  createVault,
  newItemButton,
} from './helpers'

/** Ajoute une connexion dans le coffre nommé via le champ « Coffre ». */
async function addLoginInVault(page: Page, title: string, vaultName: string) {
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  await dialog.getByLabel('Coffre').selectOption({ label: vaultName })
  await dialog.getByLabel('Titre', { exact: true }).fill(title)
  await dialog.getByLabel('Identifiant', { exact: true }).fill('studio26')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('s3cret!')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.item-panel')).toBeVisible()
}

/** Déplace un élément vers la corbeille depuis sa fiche. */
async function trashFromCard(page: Page, title: string): Promise<void> {
  await page.locator('.item-row').filter({ hasText: title }).click()
  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: title })).toBeVisible()
  await clickItemMenu(page, panel, 'Supprimer…')
  const confirm = page.getByRole('dialog').last()
  await expect(
    confirm.getByRole('heading', { name: 'Déplacer vers la corbeille ?' }),
  ).toBeVisible()
  await confirm.getByRole('button', { name: 'Mettre à la corbeille' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.item-panel')).toHaveCount(0)
}

test('C09 : corbeille filtrable par coffre, compteurs et restauration filtrée', async ({
  page,
}) => {
  await createVault(page)
  await addLogin(page, 'GitHub')
  await closeDialog(page)

  // Deuxième coffre « Travail » via le sélecteur de la barre latérale.
  await page.locator('.sidebar__vault-trigger').click()
  await page
    .getByRole('menu', { name: 'Choisir un coffre' })
    .getByRole('menuitem', { name: 'Créer un coffre' })
    .click()
  const vaultDialog = page.getByRole('dialog')
  await vaultDialog.getByLabel('Nom du coffre').fill('Travail')
  await vaultDialog.getByRole('button', { name: 'Créer', exact: true }).click()
  await expect(vaultDialog).toBeHidden()

  await addLoginInVault(page, 'Voyage', 'Travail')
  await closeDialog(page)

  await trashFromCard(page, 'GitHub')
  await trashFromCard(page, 'Voyage')

  await page.locator('.sidebar').getByRole('button', { name: /^Corbeille/ }).click()
  const vaultSelect = page.getByLabel('Coffre de la corbeille')
  await expect(vaultSelect).toBeVisible()
  await expect(vaultSelect.locator('option')).toHaveText([
    'Tous les coffres (2)',
    'Personnel (1)',
    'Travail (1)',
  ])

  // Navigation clavier : le sélecteur natif est dans l’ordre de
  // tabulation (Tab en sort, Maj+Tab y revient) — le menu déroulant
  // natif ouvert au clavier n’est pas pilotable en headless, son
  // comportement reste celui du navigateur.
  await vaultSelect.focus()
  await expect(vaultSelect).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(vaultSelect).not.toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(vaultSelect).toBeFocused()
  await vaultSelect.selectOption({ label: 'Personnel (1)' })
  await expect(vaultSelect.locator('option:checked')).toHaveText('Personnel (1)')
  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
  await expect(page.locator('.item-row').filter({ hasText: 'Voyage' })).toHaveCount(0)

  // Filtre explicite : Travail ne montre que son élément en corbeille.
  await vaultSelect.selectOption({ label: 'Travail (1)' })
  await expect(page.locator('.item-row').filter({ hasText: 'Voyage' })).toBeVisible()
  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toHaveCount(0)

  // Restauration depuis la vue filtrée, par l’appel existant.
  await page.locator('.item-row').filter({ hasText: 'Voyage' }).click()
  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'Voyage' })).toBeVisible()
  await panel.getByRole('button', { name: 'Restaurer' }).click()
  await expect(panel.getByText(/Dans la corbeille depuis le/)).toHaveCount(0)
  await closeDialog(page)

  // Travail n’a plus rien en corbeille : état vide filtré, sélecteur
  // toujours présent pour revenir en arrière.
  await expect(vaultSelect.locator('option')).toHaveText([
    'Tous les coffres (1)',
    'Personnel (1)',
    'Travail (0)',
  ])
  await expect(page.getByRole('heading', { name: 'Corbeille vide pour ce coffre' })).toBeVisible()
  await expect(vaultSelect).toBeVisible()

  await vaultSelect.selectOption({ label: 'Tous les coffres (1)' })
  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
  await expect(page.locator('.item-row').filter({ hasText: 'Voyage' })).toHaveCount(0)
})
