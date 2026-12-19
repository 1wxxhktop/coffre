import { expect, test, type Page } from '@playwright/test'
import { closeDialog, createVault, openSettings } from './helpers'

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

function compactIdentity(pretty: string): string {
  return JSON.stringify(JSON.parse(pretty))
}

function fingerprintOf(pretty: string): string {
  return JSON.parse(pretty).fingerprint as string
}

// S10 : préréglages familiaux guidés sur le coffre personnel de l’enfant.
// Le parent fournit son identité publique (JSON ici ; le payload QR S08 est
// couvert en test unitaire), l’enfant la configure sur SON appareil.
// Le second parent du parcours deux-parents est l’identité distincte de
// l’enfant : seul le caractère distinct compte pour l’interface (la
// restauration Shamir à deux parents distincts est prouvée en unitaire).
test('préréglages familiaux : un parent puis deux parents sur le coffre personnel de l’enfant', async ({
  browser,
}) => {
  test.setTimeout(300_000)
  const parentContext = await browser.newContext()
  const childContext = await browser.newContext()
  const parent = await parentContext.newPage()
  const child = await childContext.newPage()
  try {
    await createVault(parent)
    await createVault(child)
    const parentIdentity = await createSharingIdentity(parent)
    const childIdentity = await createSharingIdentity(child)
    const parentJson = compactIdentity(parentIdentity)
    const parentFingerprint = fingerprintOf(parentIdentity)

    let settings = await openSettings(child, 'Sécurité')

    // « Famille : un parent » : enveloppe immédiate au parent contact.
    await settings
      .getByLabel('Configuration d’accès d’urgence')
      .selectOption('one-parent')
    await settings
      .getByLabel('Identité publique du parent (QR S08 ou JSON)')
      .fill(parentJson)
    await settings.getByRole('button', { name: 'Configurer l’accès d’urgence' }).click()
    await expect(settings.getByText('Contact configuré le')).toBeVisible({
      timeout: 30_000,
    })
    await expect(settings.getByText(parentFingerprint)).toBeVisible()

    await settings.getByRole('button', { name: 'Supprimer l’accès d’urgence' }).click()
    await expect(settings.getByText('Contact configuré le')).toHaveCount(0)

    // « Famille : deux parents » : Shamir seuil 2, les deux parents requis.
    await settings
      .getByLabel('Configuration d’accès d’urgence')
      .selectOption('two-parents')
    await settings
      .getByLabel('Identité publique du premier parent (QR S08 ou JSON)')
      .fill(parentJson)
    await settings
      .getByLabel('Identité publique du deuxième parent (QR S08 ou JSON)')
      .fill(compactIdentity(childIdentity))
    await settings.getByRole('button', { name: 'Configurer l’accès d’urgence' }).click()
    await expect(settings.getByText(/2\/2/)).toBeVisible({ timeout: 30_000 })
    await expect(settings.getByText(parentFingerprint)).toBeVisible()

    await settings.getByRole('button', { name: 'Supprimer l’accès d’urgence' }).click()
    await expect(settings.getByText(/2\/2/)).toHaveCount(0)

    // Une identité invalide est refusée : aucun accès n’est configuré.
    await settings
      .getByLabel('Configuration d’accès d’urgence')
      .selectOption('one-parent')
    await settings
      .getByLabel('Identité publique du parent (QR S08 ou JSON)')
      .fill('bonjour')
    await settings.getByRole('button', { name: 'Configurer l’accès d’urgence' }).click()
    await expect(settings.getByText('Contact configuré le')).toHaveCount(0)
    await expect(
      settings.getByLabel('Configuration d’accès d’urgence'),
    ).toBeVisible()
    await closeDialog(child)
  } finally {
    await parentContext.close()
    await childContext.close()
  }
})
