import { expect, test, type Page } from '@playwright/test'
import {
  addLogin,
  closeDialog,
  createVault,
  openSettings,
} from './helpers'

async function createSharingIdentity(page: Page): Promise<string> {
  const settings = await openSettings(page, 'Sécurité')
  await settings.getByRole('button', { name: 'Créer mon identité' }).click()
  const identity = settings.getByLabel('Identité publique')
  await expect(identity).toBeVisible()
  const value = await identity.inputValue()
  expect(value).toContain('SHA256:')
  await closeDialog(page)
  return value
}

async function importBundle(page: Page, bundle: string): Promise<void> {
  const settings = await openSettings(page, 'Sécurité')
  await settings.getByText('Importer un coffre partagé').click()
  await settings.getByLabel('Paquet de partage').fill(bundle)
  await settings.getByLabel('Nom du coffre importé').fill('Famille')
  await settings.getByRole('button', { name: 'Importer le coffre' }).click()
  await expect(page.getByText('Coffre partagé importé')).toBeVisible()
  await closeDialog(page)
}

async function openShareDialog(page: Page): Promise<Page> {
  const panel = page.locator('.item-panel')
  await panel.getByRole('button', { name: 'Plus d’actions' }).click()
  await page.getByRole('menuitem', { name: 'Partager hors ligne' }).click()
  return page
}

// S07 : deux fichiers distincts (deux contextes navigateur). L'enfant
// importé en lecture seule ne peut pas créer de partage ponctuel ; après
// promotion signée en adolescent, son rôle importé passe en écriture et le
// partage ponctuel redevient possible ; la rétrogradation le rend en lecture.
test('enfant en lecture, promotion en adolescent puis rétrogradation entre deux fichiers', async ({
  browser,
}) => {
  test.setTimeout(300_000)
  const adminContext = await browser.newContext()
  const childContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const child = await childContext.newPage()
  try {
    await createVault(admin)
    await createVault(child)
    await addLogin(admin, 'Élément familial')
    await closeDialog(admin)
    const childIdentity = await createSharingIdentity(child)
    await createSharingIdentity(admin)

    let settings = await openSettings(admin, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings
      .getByLabel('Identités des membres (une par ligne)')
      .fill(JSON.stringify(JSON.parse(childIdentity)))
    // Rôle par défaut (lecture seule) : cohérent avec la catégorie enfant.
    await expect(
      settings.getByLabel('Rôle des nouveaux membres'),
    ).toHaveValue('read')
    await settings.getByRole('button', { name: 'Générer le paquet', exact: true }).click()
    await expect(admin.getByText('Paquet de partage généré')).toBeVisible()

    await settings.getByText('Liens familiaux').click()
    await settings.getByRole('button', { name: 'Déclarer le lien familial' }).click()
    await expect(admin.getByText('Lien familial déclaré')).toBeVisible()
    await expect(settings.getByText('Famille · Enfant', { exact: true })).toBeVisible()

    await settings.getByRole('button', { name: 'Générer le paquet complet' }).click()
    await expect(admin.getByText('Paquet complet généré')).toBeVisible()
    const bundle = await settings
      .locator('textarea[aria-label="Paquet de partage"]')
      .inputValue()
    expect(bundle).toContain('coffre-shared-vault')
    await closeDialog(admin)

    await importBundle(child, bundle)

    settings = await openSettings(child, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings.getByLabel('Coffre à partager').selectOption({ label: 'Famille' })
    await settings.getByText('Membres du coffre').click()
    await expect(settings.getByText(/Lecture · Famille · Enfant/)).toBeVisible()
    await closeDialog(child)

    // En lecture seule, le partage ponctuel d'un élément familial est refusé.
    // Le filtre par défaut montre tous les coffres.
    const itemRow = child.getByRole('button', { name: /Élément familial/ })
    await expect(itemRow).toBeVisible()
    await itemRow.click({ timeout: 20_000 })
    await expect(
      child.locator('.item-panel').getByRole('heading', { name: 'Élément familial' }),
    ).toBeVisible()
    await openShareDialog(child)
    const shareDialog = child.getByRole('dialog').filter({
      has: child.getByRole('heading', { name: 'Partager hors ligne', level: 2 }),
    })
    await expect(
      shareDialog.getByText(/Partage ponctuel impossible/),
    ).toBeVisible()
    await expect(
      shareDialog.getByRole('button', { name: 'Générer le partage' }),
    ).toBeDisabled()
    await shareDialog
      .locator('.modal__footer')
      .getByRole('button', { name: 'Fermer' })
      .click()
    await closeDialog(child)

    // Promotion signée par l'administrateur épinglé.
    settings = await openSettings(admin, 'Sécurité')
    await settings.getByText('Liens familiaux').click()
    await settings
      .getByRole('button', { name: 'Promouvoir en adolescent' })
      .click()
    await expect(
      admin.getByText('Membre promu en adolescent, nouveau paquet généré.'),
    ).toBeVisible()
    await expect(settings.getByText('Famille · Adolescent', { exact: true })).toBeVisible()
    const promotionBundle = await settings
      .locator('textarea[aria-label="Paquet de partage"]')
      .evaluate((node) => (node as HTMLTextAreaElement).value)
    expect(promotionBundle).toContain('coffre-shared-vault')
    await closeDialog(admin)

    await importBundle(child, promotionBundle)

    settings = await openSettings(child, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings.getByLabel('Coffre à partager').selectOption({ label: 'Famille' })
    await settings.getByText('Membres du coffre').click()
    await expect(settings.getByText(/Écriture · Famille · Adolescent/)).toBeVisible()
    await closeDialog(child)

    // En écriture (adolescent), le partage ponctuel est de nouveau autorisé.
    const itemRow2 = child.getByRole('button', { name: /Élément familial/ })
    await expect(itemRow2).toBeVisible()
    await itemRow2.click({ timeout: 20_000 })
    await openShareDialog(child)
    const shareDialog2 = child.getByRole('dialog').filter({
      has: child.getByRole('heading', { name: 'Partager hors ligne', level: 2 }),
    })
    await expect(
      shareDialog2.getByRole('button', { name: 'Générer le partage' }),
    ).toBeEnabled()
    await shareDialog2.getByRole('button', { name: 'Générer le partage' }).click()
    await expect(
      shareDialog2.locator('.offline-share__word-groups code').first(),
    ).toBeVisible()
    await shareDialog2
      .locator('.modal__footer')
      .getByRole('button', { name: 'Fermer' })
      .click()
    await closeDialog(child)

    // Rétrogradation signée : retour en lecture seule.
    settings = await openSettings(admin, 'Sécurité')
    await settings.getByText('Liens familiaux').click()
    await settings.getByRole('button', { name: 'Rétrograder' }).click()
    await expect(
      admin.getByText('Membre rétrogradé, nouveau paquet généré.'),
    ).toBeVisible()
    const demotionBundle = await settings
      .locator('textarea[aria-label="Paquet de partage"]')
      .evaluate((node) => (node as HTMLTextAreaElement).value)
    await closeDialog(admin)

    await importBundle(child, demotionBundle)

    settings = await openSettings(child, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings.getByLabel('Coffre à partager').selectOption({ label: 'Famille' })
    await settings.getByText('Membres du coffre').click()
    await expect(settings.getByText(/Lecture · Famille · Enfant/)).toBeVisible()
    await closeDialog(child)
  } finally {
    await adminContext.close()
    await childContext.close()
  }
})
