import { expect, test } from '@playwright/test'
import { addLogin, createVault, expandMoreOptions, newItemButton, showItems } from './helpers'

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
const PNG_PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXQAAAAASUVORK5CYII=',
  'base64',
)

/**
 * C02 — champ fichier : pièce jointe existante de l’élément, champ
 * fichier la sélectionnant dans l’éditeur, fiche rouverte, action du
 * champ (aperçu) exercée avec succès.
 */
test('fichier : pièce existante choisie dans l’éditeur, aperçu depuis la fiche', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)

  // Élément avec une pièce jointe existante (ajout puis enregistrement).
  const panel = await addLogin(page, 'Élément avec pièce')
  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.locator('input[type="file"].file-input-hidden').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: PNG_PIXEL,
  })
  await expect(panel.getByText('pixel.png')).toBeVisible()
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(panel.getByRole('button', { name: 'Aperçu de pixel.png' })).toBeVisible()

  // Réédition : création du champ fichier sélectionnant cette pièce.
  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.getByRole('button', { name: 'Ajouter un champ' }).click()
  const fileField = panel.locator('.custom-field').first()
  await fileField.getByLabel('Nom du champ personnalisé').fill('Justificatif')
  await fileField.getByLabel('Type du champ personnalisé').selectOption('file')
  await fileField.getByLabel('Valeur de Justificatif').selectOption({ label: 'pixel.png' })
  await panel.getByRole('button', { name: 'Enregistrer' }).click()

  // Réouverture de la fiche depuis la liste (accueil puis retour aux éléments).
  await page.getByRole('button', { name: 'Tableau de bord' }).click()
  await expect(page.locator('.item-panel')).toHaveCount(0)
  await showItems(page)
  await page.locator('.item-row').filter({ hasText: 'Élément avec pièce' }).first().click()
  const reopened = page.locator('.item-panel')
  await expect(reopened.getByRole('heading', { name: 'Élément avec pièce' })).toBeVisible()

  // Action du champ fichier : bouton au nom de la pièce, aperçu ouvert.
  const fileAction = reopened.getByRole('button', { name: 'pixel.png', exact: true })
  await expect(fileAction).toBeVisible()
  await fileAction.click()
  const preview = page.getByRole('dialog', { name: 'pixel.png' })
  await expect(preview).toBeVisible()
  await expect(preview.locator('img.blob-preview')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
})
