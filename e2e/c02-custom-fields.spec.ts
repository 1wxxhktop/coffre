import { expect, test } from '@playwright/test'
import { addLogin, createVault, expandMoreOptions, newItemButton } from './helpers'

/**
 * C02 — champs personnalisés supplémentaires : créer un champ couleur
 * (hex normalisé, échantillon en fiche) et un champ référence (même
 * coffre), rouvrir la fiche et suivre la référence.
 */
test('couleur et référence : création, fiche et lien suivi', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)

  await addLogin(page, 'Compte cible', 'cible', 'mot-de-passe-cible')
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)

  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  await dialog.getByLabel('Titre', { exact: true }).fill('Élément source')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('source')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-source')

  await expandMoreOptions(dialog)

  // Champ couleur : hex saisi sans #, normalisé, sélecteur synchronisé.
  await dialog.getByRole('button', { name: 'Ajouter un champ' }).click()
  const colorField = dialog.locator('.custom-field').first()
  await colorField.getByLabel('Nom du champ personnalisé').fill('Teinte')
  await colorField.getByLabel('Type du champ personnalisé').selectOption('color')
  await colorField.getByLabel('Valeur de Teinte').fill('12AB34')
  await expect(
    colorField.getByLabel('Sélecteur de couleur — Teinte'),
  ).toHaveValue('#12ab34')

  // Champ référence : recherche dans le coffre, choix de la cible.
  await dialog.getByRole('button', { name: 'Ajouter un champ' }).click()
  const referenceField = dialog.locator('.custom-field').nth(1)
  await referenceField.getByLabel('Nom du champ personnalisé').fill('Compte lié')
  await referenceField.getByLabel('Type du champ personnalisé').selectOption('reference')
  await referenceField.getByLabel('Rechercher un élément du coffre').fill('Compte cible')
  await referenceField.getByLabel('Valeur de Compte lié').selectOption({ label: 'Compte cible' })

  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'Élément source' })).toBeVisible()
  // Fiche : hex normalisé lisible et échantillon de la couleur.
  await expect(panel.getByText('#12ab34')).toBeVisible()
  const swatch = panel.locator('.color-swatch')
  await expect(swatch).toBeVisible()
  await expect.poll(async () =>
    swatch.evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe('rgb(18, 171, 52)')

  // Fiche : la référence s’affiche comme un lien vers la cible.
  const referenceLink = panel.getByRole('button', { name: /Compte cible/ })
  await expect(referenceLink).toBeVisible()
  await referenceLink.click()
  await expect(
    page.locator('.item-panel').getByRole('heading', { name: 'Compte cible' }),
  ).toBeVisible()
})
