import { expect, test, type Locator, type Page } from '@playwright/test'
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

// La persistance d’un lien recharge les membres et peut refermer le
// <details> : on le rouvre seulement s’il est fermé.
async function ensureFamilyLinksOpen(settings: Locator): Promise<void> {
  const summary = settings.getByText('Liens familiaux', { exact: true })
  const open = await summary.evaluate(
    (el) =>
      (el.closest('details') as HTMLDetailsElement | null)?.open ?? false,
  )
  if (!open) await summary.click()
}

function familyRow(settings: Locator, fingerprint: string): Locator {
  // Enveloppe d’un lien familial : la ligne et ses boutons de guidage.
  return settings.locator('.detail-list > div', { hasText: fingerprint })
}

// S09 : trois fichiers distincts (trois contextes navigateur). Le guidage
// « retirer un membre » (avec annulation) précède le guidage « appareil
// perdu » de l’enfant : les cinq limites s’affichent avant confirmation
// explicite, la clé tourne, le bundle régénéré est réaffiché ; l’ancien
// membre ne peut plus l’importer, l’adolescent restant l’adopte.
test('appareil perdu : limites avant confirmation, rotation adoptée par le membre restant', async ({
  browser,
}) => {
  test.setTimeout(600_000)
  const adminContext = await browser.newContext()
  const childContext = await browser.newContext()
  const teenContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const child = await childContext.newPage()
  const teen = await teenContext.newPage()
  try {
    await createVault(admin)
    await createVault(child)
    await createVault(teen)
    await addLogin(admin, 'Élément familial')
    await closeDialog(admin)
    const childIdentity = await createSharingIdentity(child)
    const teenIdentity = await createSharingIdentity(teen)
    await createSharingIdentity(admin)
    const childFingerprint = (JSON.parse(childIdentity) as { fingerprint: string })
      .fingerprint
    const teenFingerprint = (JSON.parse(teenIdentity) as { fingerprint: string })
      .fingerprint

    let settings = await openSettings(admin, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings
      .getByLabel('Identités des membres (une par ligne)')
      .fill(JSON.stringify(JSON.parse(childIdentity)))
    await settings.getByRole('button', { name: 'Générer le paquet', exact: true }).click()
    await expect(admin.getByText('Paquet de partage généré')).toBeVisible()
    // L’adolescent rejoint ensuite en écriture (nouveau membre : rôle choisi).
    await settings.getByLabel('Rôle des nouveaux membres').selectOption('write')
    await settings
      .getByLabel('Identités des membres (une par ligne)')
      .fill(JSON.stringify(JSON.parse(teenIdentity)))
    await settings.getByRole('button', { name: 'Générer le paquet', exact: true }).click()
    await expect(admin.getByText('Paquet de partage généré')).toBeVisible()

    await settings.getByText('Liens familiaux').click()
    await settings.getByLabel('Membre enfant').selectOption(childFingerprint)
    await settings.getByLabel('Catégorie familiale').selectOption('enfant')
    await settings.getByRole('button', { name: 'Déclarer le lien familial' }).click()
    await expect(admin.getByText('Lien familial déclaré')).toBeVisible()
    await settings.getByLabel('Membre enfant').selectOption(teenFingerprint)
    await settings.getByLabel('Catégorie familiale').selectOption('adolescent')
    await settings.getByRole('button', { name: 'Déclarer le lien familial' }).click()
    await ensureFamilyLinksOpen(settings)
    await expect(settings.getByText('Famille · Adolescent', { exact: true })).toBeVisible()

    await settings.getByRole('button', { name: 'Générer le paquet complet' }).click()
    await expect(admin.getByText('Paquet complet généré')).toBeVisible()
    const bundle1 = await settings
      .locator('textarea[aria-label="Paquet de partage"]')
      .inputValue()
    expect(bundle1).toContain('coffre-shared-vault')
    await closeDialog(admin)

    await importBundle(child, bundle1)
    await importBundle(teen, bundle1)
    await expect(teen.getByRole('button', { name: /Élément familial/ })).toBeVisible()

    // Guidage « retirer un membre » : limites visibles, confirmation
    // impossible sans la case, annulation sans effet.
    settings = await openSettings(admin, 'Sécurité')
    await ensureFamilyLinksOpen(settings)
    await familyRow(settings, teenFingerprint)
      .getByRole('button', { name: 'Retirer ce membre' })
      .click()
    const removeRegion = settings.getByRole('region', { name: 'Retirer un membre' })
    await expect(removeRegion).toBeVisible()
    await expect(removeRegion.getByText(/restent lisibles/)).toBeVisible()
    await expect(
      removeRegion.getByRole('button', { name: 'Révoquer et tourner la clé' }),
    ).toBeDisabled()
    await removeRegion.getByRole('checkbox').check()
    await expect(
      removeRegion.getByRole('button', { name: 'Révoquer et tourner la clé' }),
    ).toBeEnabled()
    await removeRegion.getByRole('button', { name: 'Annuler' }).click()
    await expect(removeRegion).toBeHidden()
    await expect(settings.getByText('Famille · Adolescent', { exact: true })).toBeVisible()

    // Guidage « appareil perdu » de l’enfant : rotation puis bundle régénéré.
    await familyRow(settings, childFingerprint)
      .getByRole('button', { name: 'Appareil perdu' })
      .click()
    const lostRegion = settings.getByRole('region', { name: 'Appareil perdu' })
    await expect(lostRegion).toBeVisible()
    await expect(lostRegion.getByText(/désactivée/)).toBeVisible()
    await expect(lostRegion.getByText(/ne revient pas/)).toBeVisible()
    const confirmButton = lostRegion.getByRole('button', {
      name: 'Révoquer, tourner la clé et préparer la ré-invitation',
    })
    await expect(confirmButton).toBeDisabled()
    await lostRegion.getByRole('checkbox').check()
    await confirmButton.click()
    await expect(
      admin.getByText(
        'Appareil perdu : membre révoqué, clé tournée, nouveau paquet généré.',
      ),
    ).toBeVisible()
    await ensureFamilyLinksOpen(settings)
    await expect(settings.getByText('Famille · Enfant', { exact: true })).toBeHidden()
    const resultRegion = settings.getByRole('region', {
      name: 'Nouveau paquet pour les membres restants',
    })
    await expect(resultRegion).toBeVisible()
    await expect(resultRegion.getByText(/Ré-invitez le membre/)).toBeVisible()
    // Le bundle tourné est proposé aux membres restants, pas comme
    // invitation du nouvel appareil : aucun téléchargement .coffre-invite.
    await expect(
      resultRegion.getByRole('button', {
        name: 'Télécharger le bundle pour les membres restants (.coffre-shared.json)',
      }),
    ).toBeVisible()
    await expect(
      resultRegion.getByRole('button', {
        name: 'Télécharger l’invitation (.coffre-invite)',
      }),
    ).toHaveCount(0)
    const bundle2 = await settings
      .getByLabel('Nouveau paquet après révocation')
      .inputValue()
    expect(bundle2).toContain('coffre-shared-vault')
    await closeDialog(admin)

    // L’enfant révoqué ne peut pas importer le bundle tourné.
    const childSettings = await openSettings(child, 'Sécurité')
    await childSettings.getByText('Importer un coffre partagé').click()
    await childSettings.getByLabel('Paquet de partage').fill(bundle2)
    await childSettings.getByLabel('Nom du coffre importé').fill('Famille')
    await childSettings.getByRole('button', { name: 'Importer le coffre' }).click()
    await expect(child.getByText(/ne contient pas votre identité/)).toBeVisible({
      timeout: 20_000,
    })
    await closeDialog(child)

    // L’adolescent restant adopte la rotation du même administrateur.
    await importBundle(teen, bundle2)
    await expect(teen.getByRole('button', { name: /Élément familial/ })).toBeVisible()
    const teenSettings = await openSettings(teen, 'Sécurité')
    await teenSettings.getByText('Créer un paquet de partage').click()
    await teenSettings.getByLabel('Coffre à partager').selectOption({ label: 'Famille' })
    await teenSettings.getByText('Membres du coffre').click()
    await expect(teenSettings.getByText(childFingerprint)).toHaveCount(0)
    await expect(teenSettings.getByText(/Écriture · Famille · Adolescent/)).toBeVisible()
    await closeDialog(teen)

    // Guidage « retirer un membre » confirmé : seul le bundle tourné
    // pour les membres restants est proposé, aucune invitation.
    settings = await openSettings(admin, 'Sécurité')
    await ensureFamilyLinksOpen(settings)
    await familyRow(settings, teenFingerprint)
      .getByRole('button', { name: 'Retirer ce membre' })
      .click()
    const removeConfirmRegion = settings.getByRole('region', {
      name: 'Retirer un membre',
    })
    await expect(removeConfirmRegion).toBeVisible()
    await expect(removeConfirmRegion.getByText(/sans ré-invitation/)).toBeVisible()
    await removeConfirmRegion.getByRole('checkbox').check()
    await removeConfirmRegion
      .getByRole('button', { name: 'Révoquer et tourner la clé' })
      .click()
    await expect(
      admin.getByText('Membre retiré, clé tournée, nouveau paquet généré.'),
    ).toBeVisible()
    await ensureFamilyLinksOpen(settings)
    await expect(settings.getByText('Famille · Adolescent', { exact: true })).toBeHidden()
    const removeResultRegion = settings.getByRole('region', {
      name: 'Nouveau paquet pour les membres restants',
    })
    await expect(removeResultRegion).toBeVisible()
    await expect(removeResultRegion.getByText(/Aucune ré-invitation/)).toBeVisible()
    await expect(
      removeResultRegion.getByRole('button', {
        name: 'Télécharger le bundle pour les membres restants (.coffre-shared.json)',
      }),
    ).toBeVisible()
    await expect(
      removeResultRegion.getByRole('button', {
        name: 'Télécharger l’invitation (.coffre-invite)',
      }),
    ).toHaveCount(0)
    await closeDialog(admin)
  } finally {
    await adminContext.close()
    await childContext.close()
    await teenContext.close()
  }
})
