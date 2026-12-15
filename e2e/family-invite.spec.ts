import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import {
  addLogin,
  closeDialog,
  createVault,
  openSettings,
} from './helpers'

async function createSharingIdentity(page: Page): Promise<void> {
  const settings = await openSettings(page, 'Sécurité')
  await settings.getByRole('button', { name: 'Créer mon identité' }).click()
  await expect(settings.getByLabel('Identité publique')).toBeVisible()
  await closeDialog(page)
}

// S08 : deux fichiers distincts (deux contextes navigateur). L'enfant
// affiche le QR de son identité publique ; le parent le vérifie (payload
// collé, scan caméra simulé en headless), génère le paquet complet et le
// transmet comme fichier .coffre-invite, importé par l'enfant via le
// chemin paquet existant. Caméra réelle : non vérifié (voir PR).
test('invitation par QR vérifié puis fichier .coffre-invite importé', async ({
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

    // Côté enfant : le payload d'invitation et son QR code sont affichés.
    await createSharingIdentity(child)
    let childSettings = await openSettings(child, 'Sécurité')
    await expect(
      childSettings.getByAltText('QR code de mon identité publique'),
    ).toBeVisible()
    const payload = await childSettings
      .getByLabel('Payload d’invitation')
      .inputValue()
    expect(payload.startsWith('coffre-invite-id:v1:')).toBe(true)
    await expect(childSettings.getByText(/confronter hors bande/)).toBeVisible()
    await closeDialog(child)

    await createSharingIdentity(admin)

    // Côté parent : payload vérifié avant remplissage de l'ajout de membre.
    let settings = await openSettings(admin, 'Sécurité')
    await settings.getByText('Créer un paquet de partage').click()
    await settings
      .getByLabel('QR d’identité de l’enfant (scanné ou saisi)')
      .fill(payload)
    await settings
      .getByRole('button', { name: 'Vérifier et ajouter le membre' })
      .click()
    await expect(settings.getByText(/Empreinte vérifiée/)).toBeVisible()
    const membersValue = await settings
      .getByLabel('Identités des membres (une par ligne)')
      .inputValue()
    expect(membersValue).toContain('SHA256:')

    await expect(
      settings.getByLabel('Rôle des nouveaux membres'),
    ).toHaveValue('read')
    await settings
      .getByRole('button', { name: 'Générer le paquet', exact: true })
      .click()
    await expect(admin.getByText('Paquet de partage généré')).toBeVisible()

    await settings.getByText('Liens familiaux').click()
    await settings
      .getByRole('button', { name: 'Déclarer le lien familial' })
      .click()
    await expect(admin.getByText('Lien familial déclaré')).toBeVisible()
    await expect(
      settings.getByText('Famille · Enfant', { exact: true }),
    ).toBeVisible()

    await settings
      .getByRole('button', { name: 'Générer le paquet complet' })
      .click()
    await expect(admin.getByText('Paquet complet généré')).toBeVisible()

    // Le fichier d'invitation est le paquet existant renommé .coffre-invite.
    const downloadPromise = admin.waitForEvent('download')
    await settings
      .getByRole('button', { name: 'Télécharger l’invitation (.coffre-invite)' })
      .click()
    const download = await downloadPromise
    const inviteName = download.suggestedFilename()
    expect(inviteName.endsWith('.coffre-invite')).toBe(true)
    const invitePath = await download.path()
    expect(invitePath).toBeTruthy()
    const inviteContent = await readFile(invitePath!)
    expect(inviteContent.toString('utf8')).toContain('coffre-shared-vault')
    await closeDialog(admin)

    // Côté enfant : import du fichier .coffre-invite par le chemin paquet.
    childSettings = await openSettings(child, 'Sécurité')
    await childSettings.getByText('Importer un coffre partagé').click()
    await childSettings.locator('input[type="file"]').setInputFiles({
      name: inviteName,
      mimeType: 'application/json',
      buffer: inviteContent,
    })
    await childSettings
      .getByLabel('Nom du coffre importé')
      .fill('Famille')
    await childSettings
      .getByRole('button', { name: 'Importer le coffre' })
      .click()
    await expect(child.getByText('Coffre partagé importé')).toBeVisible()
    await closeDialog(child)

    // Le coffre familial est ouvert en lecture seule pour l'enfant.
    const itemRow = child.getByRole('button', { name: /Élément familial/ })
    await expect(itemRow).toBeVisible()

    childSettings = await openSettings(child, 'Sécurité')
    await childSettings.getByText('Créer un paquet de partage').click()
    await childSettings
      .getByLabel('Coffre à partager')
      .selectOption({ label: 'Famille' })
    await childSettings.getByText('Membres du coffre').click()
    await expect(
      childSettings.getByText(/Lecture · Famille · Enfant/),
    ).toBeVisible()
    await closeDialog(child)
  } finally {
    await adminContext.close()
    await childContext.close()
  }
})
