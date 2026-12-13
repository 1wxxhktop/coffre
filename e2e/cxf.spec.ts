import { expect, test } from '@playwright/test'
import { PASSWORD, addLogin, closeDialog, createVault, openSettings } from './helpers'

test('exporte en CXF puis réimporte le fichier', async ({ page }, testInfo) => {
  await createVault(page)
  await addLogin(page, 'Compte CXF')
  await closeDialog(page)

  let settings = await openSettings(page, 'Sauvegarde et import')
  await settings.getByRole('button', { name: 'Exporter en CXF' }).click()

  const exportDialog = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Exporter en CXF', level: 2 }),
  })
  await exportDialog.getByLabel('Mot de passe maître').fill(PASSWORD)
  await exportDialog.getByRole('checkbox').check()

  const downloadPromise = page.waitForEvent('download')
  await exportDialog.getByRole('button', { name: 'Exporter le fichier CXF' }).click()
  const download = await downloadPromise
  const path = await download.path()
  expect(path).not.toBeNull()
  const exportPath = testInfo.outputPath('coffre.cxf.json')
  await download.saveAs(exportPath)
  await expect(exportDialog).toHaveCount(0)
  await closeDialog(page)

  settings = await openSettings(page, 'Sauvegarde et import')
  const wizard = settings.locator('[data-migration-wizard]')
  await wizard.getByRole('radio', { name: /CXF/ }).check()
  await wizard.getByRole('button', { name: 'Continuer' }).click()
  await wizard
    .locator('input[type="file"][accept*=".cxf"]')
    .setInputFiles(exportPath)

  await wizard.getByRole('button', { name: 'Voir l’aperçu' }).click()
  await expect(wizard.getByText(/détectés/)).toBeVisible()
  await wizard.getByRole('button', { name: 'Voir les doublons' }).click()
  // L'élément existe déjà : choix « Importer une copie » par élément.
  await wizard
    .locator('[data-migration-duplicate]')
    .getByRole('radio', { name: /Importer une copie/ })
    .check()
  await wizard.getByRole('button', { name: 'Continuer' }).click()
  await wizard
    .locator('.checkbox')
    .filter({ hasText: 'Je confirme' })
    .locator('input[type="checkbox"]')
    .check()
  await wizard.getByRole('button', { name: 'Importer définitivement' }).click()
  await expect(settings.getByText(/1 élément ajouté au coffre/)).toBeVisible()
  await closeDialog(page)

  await expect(page.locator('.item-row').filter({ hasText: 'Compte CXF' })).toHaveCount(2)
})
