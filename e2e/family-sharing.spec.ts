import { expect, test, type Page } from '@playwright/test'
import { closeDialog, createVault, openSettings, PASSWORD } from './helpers'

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

// S06 tranche 1 (option A) : deux fichiers distincts (deux contextes
// navigateur), l’administrateur déclare un lien familial « enfant », le
// bundle complet le porte chez l’enfant, le badge survit au verrouillage.
test('lien familial déclaré par l’administrateur, badge relu après réouverture chez l’enfant', async ({
  browser,
}) => {
  test.setTimeout(240_000)
  const adminContext = await browser.newContext()
  const childContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const child = await childContext.newPage()
  try {
    await createVault(admin)
    await createVault(child)
    const childIdentity = await createSharingIdentity(child)
    await createSharingIdentity(admin)

    let settings = await openSettings(admin, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings
      .getByLabel('Identités des membres (une par ligne)')
      // L’UI attend une identité JSON compacte par ligne.
      .fill(JSON.stringify(JSON.parse(childIdentity)))
    await settings.getByRole('button', { name: 'Générer le paquet', exact: true }).click()
    await expect(admin.getByText('Paquet de partage généré')).toBeVisible()

    await settings.getByText('Liens familiaux').click()
    await settings
      .getByRole('button', { name: 'Déclarer le lien familial' })
      .click()
    await expect(admin.getByText('Lien familial déclaré')).toBeVisible()
    await expect(settings.getByText('Famille · Enfant', { exact: true })).toBeVisible()

    await settings
      .getByRole('button', { name: 'Générer le paquet complet' })
      .click()
    await expect(admin.getByText('Paquet complet généré')).toBeVisible()
    const bundle = await settings
      .locator('textarea[aria-label="Paquet de partage"]')
      .inputValue()
    expect(bundle).toContain('coffre-shared-vault')
    await closeDialog(admin)

    settings = await openSettings(child, 'Sécurité')
    await settings.getByText('Importer un coffre partagé').click()
    await settings.getByLabel('Paquet de partage').fill(bundle)
    await settings.getByLabel('Nom du coffre importé').fill('Famille')
    await settings.getByRole('button', { name: 'Importer le coffre' }).click()
    await expect(child.getByText('Coffre partagé importé')).toBeVisible()

    await settings.getByText('Créer un paquet de partage').click()
    await settings
      .getByLabel('Coffre à partager')
      .selectOption({ label: 'Famille' })
    await settings.getByText('Membres du coffre').click()
    await expect(settings.getByText(/Lecture · Famille · Enfant/)).toBeVisible()
    await closeDialog(child)

    await child.getByRole('button', { name: 'Verrouiller' }).first().click()
    await expect(
      child.getByRole('heading', { name: 'Déverrouiller' }),
    ).toBeVisible()
    await child.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
    await child.getByRole('button', { name: 'Déverrouiller' }).click()
    await expect(child.locator('.dashboard')).toBeVisible({ timeout: 45_000 })

    settings = await openSettings(child, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings
      .getByLabel('Coffre à partager')
      .selectOption({ label: 'Famille' })
    await settings.getByText('Liens familiaux').click()
    await expect(settings.getByText('Famille · Enfant', { exact: true })).toBeVisible()
    await closeDialog(child)
  } finally {
    await adminContext.close()
    await childContext.close()
  }
})
