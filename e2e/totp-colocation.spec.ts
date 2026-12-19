import { expect, test } from '@playwright/test'
import { closeDialog, createVault, expandMoreOptions, openSettings } from './helpers'

const BANNER = 'Mot de passe et code 2FA au même endroit'
const TOGGLE =
  'M’avertir quand un mot de passe et son code 2FA sont dans le même élément'

test('P21 : l’alerte mot de passe + 2FA suit la bascule des réglages', async ({
  page,
}) => {
  await createVault(page)
  await page.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  await dialog.getByLabel('Titre', { exact: true }).fill('GitHub P21')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada@example.com')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-test')
  await expandMoreOptions(dialog)
  await dialog.getByLabel('Clé TOTP (2FA)').fill('JBSWY3DPEHPK3PXP')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'GitHub P21' })).toBeVisible()
  // Option désactivée par défaut : aucun signalement.
  await expect(panel.getByText(BANNER)).toHaveCount(0)

  const settings = await openSettings(page, 'Sécurité')
  const toggle = settings.getByRole('checkbox', { name: TOGGLE })
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await closeDialog(page)

  await expect(panel.getByText(BANNER)).toBeVisible()

  const settingsOff = await openSettings(page, 'Sécurité')
  await settingsOff.getByRole('checkbox', { name: TOGGLE }).uncheck()
  await closeDialog(page)
  await expect(panel.getByText(BANNER)).toHaveCount(0)
})
