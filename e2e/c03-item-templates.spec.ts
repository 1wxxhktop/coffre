import { expect, test } from '@playwright/test'
import {
  closeDialog,
  createVault,
  expandMoreOptions,
  newItemButton,
  openSettings,
} from './helpers'

/**
 * C03 — modèles d’éléments locaux : créer depuis un modèle livré dans le
 * flux Nouveau, enregistrer le modèle courant depuis le formulaire (avec
 * un mot de passe rempli, jamais repris), le réappliquer et le supprimer.
 */
test('crée un élément depuis un modèle livré', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)

  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()

  await dialog.getByLabel('Modèle', { exact: true }).selectOption('factory-note-reunion')
  await expect(dialog.getByLabel('Nom du champ personnalisé').first()).toHaveValue(
    'Participants',
  )
  await expect(dialog.getByLabel('Notes')).toHaveValue(/Ordre du jour/)

  await dialog.getByLabel('Titre', { exact: true }).fill('Réunion du 12 janvier')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(
    page.locator('.item-panel').getByRole('heading', { name: 'Réunion du 12 janvier' }),
  ).toBeVisible()
})

test('enregistre le modèle courant sans secret, l’applique puis le supprime', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)

  const trigger = await newItemButton(page)
  await trigger.click()
  let dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  await dialog.getByLabel('Titre', { exact: true }).fill('Serveur prod')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada-prod')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('M0T-DE-PASSE-SECRETE')
  await expandMoreOptions(dialog)
  await dialog.getByLabel('Étiquettes').fill('infra')
  await dialog.getByRole('button', { name: 'Ajouter un champ' }).click()
  const field = dialog.locator('.custom-field').first()
  await field.getByLabel('Nom du champ personnalisé').fill('Hôte')
  await field.getByLabel('Valeur de Hôte').fill('hote-interne-valeur')

  await dialog.getByRole('button', { name: 'Créer un modèle local' }).click()
  const modal = page.getByRole('dialog').last()
  await modal.getByLabel('Nom du modèle').fill('Modèle serveur')
  await modal.getByRole('button', { name: 'Enregistrer le modèle' }).click()
  await expect(page.getByText('Modèle enregistré sur cet appareil')).toBeVisible()

  const stored = await page.evaluate(() =>
    localStorage.getItem('coffre:settings:v1') ?? '',
  )
  expect(stored).toContain('Modèle serveur')
  expect(stored).not.toContain('M0T-DE-PASSE-SECRETE')
  expect(stored).not.toContain('hote-interne-valeur')
  expect(stored).not.toContain('ada-prod')

  await closeDialog(page)

  const trigger2 = await newItemButton(page)
  await trigger2.click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  await dialog
    .getByLabel('Modèle', { exact: true })
    .selectOption({ label: 'Modèle serveur — Connexion' })
  await expect(dialog.getByLabel('Titre', { exact: true })).toHaveValue('')
  await expect(dialog.getByLabel('Mot de passe', { exact: true })).toHaveValue('')
  await expect(dialog.getByLabel('Identifiant', { exact: true })).toHaveValue('')
  await expandMoreOptions(dialog)
  await expect(dialog.getByLabel('Étiquettes')).toHaveValue('infra')
  await expect(dialog.getByLabel('Nom du champ personnalisé').first()).toHaveValue('Hôte')
  await expect(dialog.getByLabel('Valeur de Hôte')).toHaveValue('')
  await closeDialog(page)

  const settings = await openSettings(page, 'Modèles')
  await expect(settings.getByText('Modèles locaux de cet appareil')).toBeVisible()
  await expect(settings.getByText('Modèle serveur')).toBeVisible()
  await settings
    .getByRole('button', { name: 'Supprimer le modèle local Modèle serveur' })
    .click()
  await expect(settings.getByText('Aucun modèle local enregistré.')).toBeVisible()
})
