import { expect, test, type Locator } from '@playwright/test'
import { addLogin, closeDialog, createVault, openSettings, showItems } from './helpers'

const REMINDER_KEY = 'coffre:migration:delete-file-reminder:v1'

function wizard(settings: Locator): Locator {
  return settings.locator('[data-migration-wizard]')
}

/** Étapes 1-2 : choisir le gestionnaire, puis déposer le fichier en étape 2. */
async function wizardChooseAndLoad(
  settings: Locator,
  manager: RegExp,
  file: { name: string; mimeType: string; buffer: Buffer },
) {
  const box = wizard(settings)
  await expect(box).toBeVisible()
  await box.getByRole('radio', { name: manager }).check()
  await box.getByRole('button', { name: 'Continuer' }).click()
  await box
    .locator('input[type="file"][accept*=".csv"]')
    .setInputFiles(file)
}

/** Aperçu, doublons (défauts conservés), puis confirmation par case. */
async function wizardThroughDuplicates(settings: Locator) {
  const box = wizard(settings)
  await box.getByRole('button', { name: 'Voir l’aperçu' }).click()
  await box.getByRole('button', { name: 'Voir les doublons' }).click()
  await box.getByRole('button', { name: 'Continuer' }).click()
}

async function wizardConfirmAndImport(settings: Locator) {
  const box = wizard(settings)
  await box
    .locator('.checkbox')
    .filter({ hasText: 'Je confirme' })
    .locator('input[type="checkbox"]')
    .check()
  await box.getByRole('button', { name: 'Importer définitivement' }).click()
}

const csvFile = (csv: string, name = 'export.csv') => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from(csv),
})

/**
 * Non-persistance après abandon/fermeture : ni le contenu du fichier lu
 * (mots de passe d'export), ni son nom n'apparaissent dans les stockages
 * du navigateur. Seule la clé du rappel de suppression peut exister,
 * avec sa valeur constante.
 */
async function assertStorageWithoutSecrets(page: import('@playwright/test').Page, secrets: string[]) {
  const dump = await page.evaluate(() => {
    const dumpStorage = (storage: Storage) =>
      Object.fromEntries(
        Array.from({ length: storage.length }, (_, index) => {
          const key = storage.key(index) as string
          return [key, storage.getItem(key)]
        }),
      )
    return { local: dumpStorage(localStorage), session: dumpStorage(sessionStorage) }
  })
  const serialized = JSON.stringify(dump)
  for (const secret of secrets) expect(serialized).not.toContain(secret)
  for (const entries of [dump.local, dump.session]) {
    for (const [key, value] of Object.entries(entries)) {
      if (key === REMINDER_KEY) expect(value).toBe('1')
    }
  }
}

test.describe('assistant de migration', () => {
  test('parcours complet : doublon copié, doublon ignoré, rapport, rappel acquitté', async ({
    page,
  }) => {
    await createVault(page)
    await addLogin(page, 'GitHub', 'studio26', 's3cret!')
    await closeDialog(page)
    await addLogin(page, 'Banque', 'client', 'secret-banque!')
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const box = wizard(settings)
    await expect(box).toHaveAttribute('data-migration-step', '1')
    await expect(box.getByRole('heading', { name: 'Assistant de migration' })).toBeVisible()

    const csv = [
      'name,url,username,password,notes',
      'GitHub,https://github.com,studio26,csv-secret-github,',
      'Banque,https://banque.fr,client,csv-secret-banque,',
      'Ancien forum,https://forum.example,ada,csv-secret-forum,',
    ].join('\n')
    await wizardChooseAndLoad(settings, /CSV générique/, csvFile(csv))

    await box.getByRole('button', { name: 'Voir l’aperçu' }).click()
    await expect(box.locator('[data-import-preview-item]')).toHaveCount(3)
    await expect(box.getByText('studio26').first()).toBeVisible()
    await expect(box.getByText('Ancien forum')).toBeVisible()
    // Jamais de mot de passe dans l'aperçu.
    await expect(box.getByText('csv-secret-github')).toHaveCount(0)
    await expect(box.getByText('csv-secret-banque')).toHaveCount(0)
    await expect(box.getByText('csv-secret-forum')).toHaveCount(0)

    await box.getByRole('button', { name: 'Voir les doublons' }).click()
    await expect(box.locator('[data-migration-duplicate]')).toHaveCount(2)
    // GitHub importé en copie ; Banque reste sur le défaut « Ignorer ».
    await box
      .locator('[data-migration-duplicate="0"]')
      .getByRole('radio', { name: /Importer une copie/ })
      .check()
    await expect(box.getByText('GitHub (copie)')).toBeVisible()

    await box.getByRole('button', { name: 'Continuer' }).click()
    await expect(box.getByText(/1 copie importée/)).toBeVisible()
    await expect(
      box.getByRole('button', { name: 'Importer définitivement' }),
    ).toBeDisabled()
    await wizardConfirmAndImport(settings)

    // Étape 6 : rapport regroupé par raison.
    await expect(box.getByText(/2 éléments ajoutés au coffre/)).toBeVisible({
      timeout: 45_000,
    })
    await expect(box.getByText('Doublons ignorés')).toBeVisible()
    await expect(box.locator('[data-non-repris]').filter({ hasText: 'Banque' })).toBeVisible()

    // Étape 7 : acquittement du rappel de suppression.
    await box.getByRole('button', { name: 'Continuer' }).click()
    await expect(box.getByText(/Supprimez le fichier exporté/)).toBeVisible()
    await box.getByRole('button', { name: 'J’ai supprimé le fichier exporté' }).click()
    await expect(box).toHaveAttribute('data-migration-step', '1')
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), REMINDER_KEY))
      .toBeNull()

    await closeDialog(page)
    await showItems(page)
    await expect(
      page.locator('.item-row').filter({ hasText: 'GitHub (copie)' }),
    ).toBeVisible()
    await expect(
      page.locator('.item-row').filter({ hasText: 'Ancien forum' }),
    ).toBeVisible()
    await expect(page.locator('.item-row').filter({ hasText: 'Banque' })).toHaveCount(1)
  })

  test('abandon après lecture : confirmation, coffre inchangé, aucune reprise d’étape', async ({
    page,
  }) => {
    await createVault(page)
    await addLogin(page, 'GitHub', 'studio26', 's3cret!')
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const box = wizard(settings)
    const csv = [
      'name,url,username,password,notes',
      'GitHub,https://github.com,studio26,csv-secret-github,',
      'NouveauSite,https://nouveau.example,ada,csv-secret-nouveau,',
    ].join('\n')
    await wizardChooseAndLoad(settings, /CSV générique/, csvFile(csv))
    await box.getByRole('button', { name: 'Voir l’aperçu' }).click()
    await expect(box.locator('[data-import-preview-item]')).toHaveCount(2)

    await box.getByRole('button', { name: 'Abandonner — rien n’est écrit' }).click()
    await expect(box.getByText(/ne sont pas conservés/)).toBeVisible()
    await box.getByRole('button', { name: 'Abandonner', exact: true }).click()
    await expect(box).toHaveAttribute('data-migration-step', '1')
    await expect(box.locator('input[name="migration-manager"]:checked')).toHaveCount(0)
    // Non-persistance : aucun secret du fichier dans les stockages.
    await assertStorageWithoutSecrets(page, [
      'csv-secret-github',
      'csv-secret-nouveau',
    ])
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), REMINDER_KEY))
      .toBeNull()

    await closeDialog(page)
    await showItems(page)
    await expect(page.locator('.item-row').filter({ hasText: 'NouveauSite' })).toHaveCount(0)
    await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toHaveCount(1)

    // Réouverture : l'assistant repart à l'étape 1, rien n'est mémorisé.
    const reopened = await openSettings(page, 'Sauvegarde et import')
    await expect(wizard(reopened)).toHaveAttribute('data-migration-step', '1')
    await closeDialog(page)
  })

  test('rappel réaffiché à l’accueil quand l’étape 7 est fermée plus tard', async ({
    page,
  }) => {
    await createVault(page)
    const settings = await openSettings(page, 'Sauvegarde et import')
    await wizardChooseAndLoad(
      settings,
      /Je ne sais pas/,
      csvFile('name,url,username,password\nSolo,https://solo.example,ada,csv-secret-solo\n'),
    )
    await wizardThroughDuplicates(settings)
    await wizardConfirmAndImport(settings)
    const box = wizard(settings)
    await expect(box.getByText(/1 élément ajouté au coffre/)).toBeVisible({ timeout: 45_000 })
    await box.getByRole('button', { name: 'Continuer' }).click()
    await box.getByRole('button', { name: 'Fermer plus tard' }).click()

    // « Fermer plus tard » ferme réellement le dialogue, sans acquitter
    // le rappel, qui réapparaît à l'accueil.
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // L'accueil (tableau de bord) réaffiche le rappel tant qu'il n'est pas acquitté.
    await page.getByRole('button', { name: 'Tableau de bord' }).click()
    const reminder = page.locator('[data-migration-delete-reminder]')
    await expect(reminder).toBeVisible()
    await reminder.getByRole('button', { name: 'J’ai supprimé le fichier exporté' }).click()
    await expect(reminder).toHaveCount(0)
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), REMINDER_KEY))
      .toBeNull()
  })

  test('entrée depuis la carte Premiers pas : atterrissage sur l’assistant', async ({
    page,
  }) => {
    await createVault(page)
    await page.getByRole('button', { name: 'Importer', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Sauvegarde et import' })).toBeVisible()
    await expect(wizard(dialog)).toHaveAttribute('data-migration-step', '1')
    await expect(
      wizard(dialog).getByRole('heading', { name: 'Assistant de migration' }),
    ).toBeVisible()
  })

  test('destination : un autre coffre reçoit l’import', async ({ page }) => {
    await createVault(page)
    const trigger = page.locator('.sidebar__vault-trigger')
    await trigger.click()
    await page.getByRole('menu', { name: 'Choisir un coffre' }).getByRole('menuitem', { name: 'Créer un coffre' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Nom du coffre').fill('Travail')
    await dialog.getByRole('button', { name: 'Créer', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const box = wizard(settings)
    await box.getByRole('radio', { name: /CSV générique/ }).check()
    await box.getByRole('button', { name: 'Continuer' }).click()
    await box.getByLabel('Coffre de destination').selectOption({ label: 'Travail' })
    await box
      .locator('input[type="file"][accept*=".csv"]')
      .setInputFiles(
        csvFile('name,url,username,password\nVoyage,https://voyage.example,ada,csv-secret-voyage\n'),
      )
    await wizardThroughDuplicates(settings)
    await wizardConfirmAndImport(settings)
    await expect(box.getByText(/1 élément ajouté au coffre/)).toBeVisible({ timeout: 45_000 })
    await box.getByRole('button', { name: 'Continuer' }).click()
    await box.getByRole('button', { name: 'J’ai supprimé le fichier exporté' }).click()
    await closeDialog(page)

    await trigger.click()
    await page
      .getByRole('menu', { name: 'Choisir un coffre' })
      .getByRole('menuitemradio', { name: /Travail/ })
      .click()
    await showItems(page)
    await expect(page.locator('.item-row').filter({ hasText: 'Voyage' })).toBeVisible()
  })

  test('confirmation invalidée quand un doublon change après retour à l’étape 4', async ({
    page,
  }) => {
    await createVault(page)
    await addLogin(page, 'GitHub', 'studio26', 's3cret!')
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const box = wizard(settings)
    const csv = [
      'name,url,username,password,notes',
      'GitHub,https://github.com,studio26,csv-secret-github,',
      'NouveauSite,https://nouveau.example,ada,csv-secret-nouveau,',
    ].join('\n')
    await wizardChooseAndLoad(settings, /CSV générique/, csvFile(csv))
    await wizardThroughDuplicates(settings)

    // Étape 5 : confirmation cochée, import possible.
    const confirmBox = box.locator('.checkbox').filter({ hasText: 'Je confirme' }).locator('input[type="checkbox"]')
    await confirmBox.check()
    await expect(box.getByRole('button', { name: 'Importer définitivement' })).toBeEnabled()

    // Retour 5 → 4, changement du doublon, retour à l'étape 5 : la
    // confirmation ne vaut plus pour l'ensemble final modifié.
    await box.getByRole('button', { name: 'Retour' }).click()
    await box
      .locator('[data-migration-duplicate="0"]')
      .getByRole('radio', { name: /Importer une copie/ })
      .check()
    await box.getByRole('button', { name: 'Continuer' }).click()
    await expect(confirmBox).not.toBeChecked()
    await expect(
      box.getByRole('button', { name: 'Importer définitivement' }),
    ).toBeDisabled()

    // Un nouveau cochage revalide l'import de l'ensemble courant.
    await confirmBox.check()
    await expect(box.getByRole('button', { name: 'Importer définitivement' })).toBeEnabled()
  })

  test('fermeture par le bouton X : même confirmation d’abandon, aucune écriture', async ({
    page,
  }) => {
    await createVault(page)
    await addLogin(page, 'GitHub', 'studio26', 's3cret!')
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const box = wizard(settings)
    const csv = [
      'name,url,username,password,notes',
      'NouveauSite,https://nouveau.example,ada,secret-fermeture-x-42,',
    ].join('\n')
    await wizardChooseAndLoad(settings, /CSV générique/, csvFile(csv, 'export-fermeture-x.csv'))
    await box.getByRole('button', { name: 'Voir l’aperçu' }).click()

    await settings
      .locator('.modal__header')
      .getByRole('button', { name: /^(Fermer|Close)$/ })
      .click()
    await expect(box.getByText(/ne sont pas conservés/)).toBeVisible()
    await box.getByRole('button', { name: 'Abandonner', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await assertStorageWithoutSecrets(page, [
      'secret-fermeture-x-42',
      'export-fermeture-x.csv',
    ])

    await showItems(page)
    await expect(page.locator('.item-row').filter({ hasText: 'NouveauSite' })).toHaveCount(0)
    await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toHaveCount(1)
  })

  test('fermeture par Échap : même confirmation d’abandon, aucune écriture', async ({
    page,
  }) => {
    await createVault(page)
    await addLogin(page, 'GitHub', 'studio26', 's3cret!')
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const box = wizard(settings)
    const csv = [
      'name,url,username,password,notes',
      'NouveauSite,https://nouveau.example,ada,secret-echap-42,',
    ].join('\n')
    await wizardChooseAndLoad(settings, /CSV générique/, csvFile(csv, 'export-echap.csv'))
    await box.getByRole('button', { name: 'Voir l’aperçu' }).click()

    await page.keyboard.press('Escape')
    await expect(box.getByText(/ne sont pas conservés/)).toBeVisible()
    await box.getByRole('button', { name: 'Abandonner', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await assertStorageWithoutSecrets(page, ['secret-echap-42', 'export-echap.csv'])

    await showItems(page)
    await expect(page.locator('.item-row').filter({ hasText: 'NouveauSite' })).toHaveCount(0)
  })

  test('mobile 390 : aperçu sans débordement horizontal', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await createVault(page)
    const settings = await openSettings(page, 'Sauvegarde et import')
    await wizardChooseAndLoad(
      settings,
      /CSV générique/,
      csvFile('name,url,username,password\nMobile,https://mobile.example,ada,csv-secret-mobile\n'),
    )
    await wizard(settings).getByRole('button', { name: 'Voir l’aperçu' }).click()
    await expect(wizard(settings).locator('[data-import-preview-item]')).toHaveCount(1)
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1)
  })
})