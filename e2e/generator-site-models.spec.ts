import { expect, test, type Page } from '@playwright/test'
import { addLogin, createVault } from './helpers'

function generatorDialog(page: Page) {
  return page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Générateur' }),
  })
}

async function openGenerator(page: Page) {
  await page.getByRole('button', { name: 'Générer un mot de passe' }).first().click()
  const generator = generatorDialog(page)
  await expect(generator.getByRole('heading', { name: 'Générateur' })).toBeVisible()
  return generator
}

async function closeGenerator(page: Page) {
  await generatorDialog(page)
    .locator('.modal__header')
    .getByRole('button', { name: /^(Fermer|Close)$/ })
    .click()
  await expect(generatorDialog(page)).toHaveCount(0)
}

async function moveLength(page: Page, generator: ReturnType<typeof generatorDialog>, key: string, times: number) {
  const length = generator.locator('input[type="range"]').first()
  await length.focus()
  for (let i = 0; i < times; i++) await page.keyboard.press(key)
  return length
}

test('C12 : modèle par site enregistré, appliqué à la réouverture, puis supprimé', async ({ page }) => {
  await createVault(page)
  const panel = await addLogin(
    page,
    'Compte exemple',
    'alice',
    's3cret!',
    'https://app.exemple.com/login',
  )
  await panel.getByRole('button', { name: 'Modifier' }).click()

  // Première ouverture pour l’élément : le site proposé est le domaine de son URL.
  let generator = await openGenerator(page)
  await expect(generator.getByLabel('Site (domaine)')).toHaveValue('exemple.com')
  const length = generator.locator('input[type="range"]').first()
  await expect(length).toHaveValue('20')

  // Domaine invalide : refus nommé, rien n’est enregistré.
  await generator.getByLabel('Site (domaine)').fill('pas un domaine')
  await generator.getByRole('button', { name: 'Enregistrer comme modèle de ce site' }).click()
  await expect(generator.getByRole('alert')).toContainText('Domaine invalide')
  await expect(generator.getByText('Modèle enregistré pour exemple.com')).toBeHidden()
  await generator.getByLabel('Site (domaine)').fill('exemple.com')

  // Longueur distinctive, enregistrement explicite du modèle, puis retour à 20 (préférence globale).
  await moveLength(page, generator, 'ArrowRight', 12)
  await expect(length).toHaveValue('32')
  await generator.getByRole('button', { name: 'Enregistrer comme modèle de ce site' }).click()
  await expect(generator.getByText('Modèle enregistré pour exemple.com')).toBeVisible()
  await moveLength(page, generator, 'ArrowLeft', 12)
  await expect(length).toHaveValue('20')
  await closeGenerator(page)

  // Réouverture pour le même site : le modèle pré-remplit (32), pas la préférence globale (20).
  generator = await openGenerator(page)
  await expect(generator.locator('input[type="range"]').first()).toHaveValue('32')

  // Suppression explicite du modèle, puis réouverture : la préférence globale revient.
  await generator.getByRole('button', { name: 'Supprimer le modèle', exact: true }).click()
  await expect(generator.getByText('Modèle enregistré pour exemple.com')).toBeHidden()
  await closeGenerator(page)
  generator = await openGenerator(page)
  await expect(generator.locator('input[type="range"]').first()).toHaveValue('20')
})
