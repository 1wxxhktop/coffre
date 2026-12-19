import { createCipheriv, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test, type Locator } from '@playwright/test'
import { addLogin, closeDialog, createVault, openSettings, PASSWORD } from './helpers'

const EXPORT_PASSWORD = 'mot de passe d’export Bitwarden'

/** Parcours assisté (U01) : aperçu, doublons par défaut, confirmation par case. */
async function wizardImport(settings: Locator) {
  const box = settings.locator('[data-migration-wizard]')
  await box.getByRole('button', { name: 'Voir l’aperçu' }).click()
  await box.getByRole('button', { name: 'Voir les doublons' }).click()
  await box.getByRole('button', { name: 'Continuer' }).click()
  await box
    .locator('.checkbox')
    .filter({ hasText: 'Je confirme' })
    .locator('input[type="checkbox"]')
    .check()
  await box.getByRole('button', { name: 'Importer définitivement' }).click()
}

async function wizardChooseManager(settings: Locator, manager: RegExp) {
  const box = settings.locator('[data-migration-wizard]')
  await box.getByRole('radio', { name: manager }).check()
  await box.getByRole('button', { name: 'Continuer' }).click()
}

test.describe('import et sauvegarde', () => {
  test('importe un CSV générique dans le coffre', async ({ page }) => {
    await createVault(page)
    const settings = await openSettings(page, 'Sauvegarde et import')

    const csv = [
      'name,url,username,password,notes',
      'GitLab,https://gitlab.com,studio26,motdepasse1,Compte professionnel',
      'Banque,https://banque.fr,client,secret2,',
    ].join('\n')

    await wizardChooseManager(settings, /CSV générique/)
    await settings.locator('input[type="file"][accept*=".csv"]').setInputFiles({
      name: 'export.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv),
    })

    await wizardImport(settings)
    await expect(settings.getByText(/2 éléments ajoutés au coffre/)).toBeVisible({
      timeout: 45_000,
    })
    await closeDialog(page)

    await expect(page.locator('.item-row').filter({ hasText: 'GitLab' })).toBeVisible()
    await expect(page.locator('.item-row').filter({ hasText: 'Banque' })).toBeVisible()
  })

  test('importe un export Proton Pass en ignorant les doublons', async ({ page }) => {
    await createVault(page)
    await addLogin(page)
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const protonExport = {
      version: '1.0.0',
      userId: 'user-1',
      encrypted: false,
      vaults: {
        'share-1': {
          name: 'Personnel',
          items: [
            {
              itemId: 'item-1',
              state: 1,
              data: {
                metadata: { name: 'GitHub', note: 'Compte principal' },
                type: 'login',
                content: {
                  username: 'studio26',
                  password: 's3cret!',
                  urls: ['https://github.com'],
                },
              },
            },
            {
              itemId: 'item-2',
              state: 1,
              data: {
                metadata: { name: 'Proton Mail' },
                type: 'login',
                content: {
                  username: 'ada@proton.me',
                  password: 'autre-secret',
                  urls: ['https://mail.proton.me'],
                },
              },
            },
          ],
        },
      },
    }

    await wizardChooseManager(settings, /Proton Pass/)
    await settings.locator('input[type="file"][accept*=".csv"]').setInputFiles({
      name: 'proton-pass.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(protonExport)),
    })

    await settings.getByRole('button', { name: 'Voir l’aperçu' }).click()
    await expect(
      settings.locator('.import-summary').getByText(/JSON Proton Pass/),
    ).toBeVisible()
    await expect(
      settings.locator('.import-summary').getByText(/1 doublon/),
    ).toBeVisible()
    await settings.getByRole('button', { name: 'Voir les doublons' }).click()
    await settings.getByRole('button', { name: 'Continuer' }).click()
    await settings
      .locator('.checkbox')
      .filter({ hasText: 'Je confirme' })
      .locator('input[type="checkbox"]')
      .check()
    await settings.getByRole('button', { name: 'Importer définitivement' }).click()
    await expect(settings.getByText(/1 élément ajouté au coffre/)).toBeVisible({
      timeout: 45_000,
    })
    await expect(settings.getByText(/Doublon ignoré/)).toBeVisible()
    await closeDialog(page)

    await expect(page.locator('.item-row').filter({ hasText: 'Proton Mail' })).toBeVisible()
    await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toHaveCount(1)
  })

  test('importe un export Enpass avec dossiers et champs', async ({ page }) => {
    await createVault(page)
    const settings = await openSettings(page, 'Sauvegarde et import')

    const enpassExport = {
      folders: [
        { uuid: 'folder-1', parent_uuid: '', title: 'Travail' },
      ],
      items: [
        {
          uuid: 'item-1',
          title: 'Enpass',
          subtitle: 'ada',
          category: 'login',
          favorite: 1,
          folders: ['folder-1'],
          note: 'Compte importé depuis Enpass',
          fields: [
            { label: 'Username', type: 'username', value: 'ada', sensitive: 0 },
            { label: 'Password', type: 'password', value: 's3cret!', sensitive: 1 },
            { label: 'Website', type: 'url', value: 'https://enpass.io', sensitive: 0 },
            { label: 'Clé API', type: 'text', value: 'abc-123', sensitive: 1 },
          ],
        },
      ],
    }

    await wizardChooseManager(settings, /Enpass/)
    await settings.locator('input[type="file"][accept*=".csv"]').setInputFiles({
      name: 'enpass.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(enpassExport)),
    })

    await settings.getByRole('button', { name: 'Voir l’aperçu' }).click()
    await expect(
      settings.locator('.import-summary').getByText(/JSON Enpass/),
    ).toBeVisible()
    await settings.getByRole('button', { name: 'Voir les doublons' }).click()
    await settings.getByRole('button', { name: 'Continuer' }).click()
    await settings
      .locator('.checkbox')
      .filter({ hasText: 'Je confirme' })
      .locator('input[type="checkbox"]')
      .check()
    await settings.getByRole('button', { name: 'Importer définitivement' }).click()
    await expect(settings.getByText(/1 élément ajouté au coffre/)).toBeVisible({
      timeout: 45_000,
    })
    await closeDialog(page)

    const card = page.locator('.item-row').filter({ hasText: 'Enpass' })
    await expect(card).toBeVisible()
    await card.click()

    const panel = page.locator('.item-panel')
    await expect(panel.getByRole('heading', { name: 'Enpass' })).toBeVisible()
    await panel.getByRole('button', { name: 'Afficher Mot de passe' }).click()
    await expect(panel.getByText('s3cret!')).toBeVisible()
    await panel.getByRole('button', { name: 'Afficher Clé API' }).click()
    await expect(panel.getByText('abc-123')).toBeVisible()
  })


  test('exporte en CSV Apple puis au format complet', async ({
    page,
  }, testInfo) => {
    await createVault(page)
    await addLogin(page, 'GitHub', 'studio26', 's3cret!', 'https://github.com')
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    await expect(settings.getByLabel('Format CSV')).toHaveValue('apple')

    // L’export en clair exige le mot de passe maître.
    const csvPassword = settings.getByLabel('Mot de passe maître pour l’export CSV')
    await expect(settings.getByRole('button', { name: 'Exporter en CSV' })).toBeDisabled()
    await csvPassword.fill('mauvais mot de passe')
    await settings.getByRole('button', { name: 'Exporter en CSV' }).click()
    await expect(page.getByText('Mot de passe maître incorrect')).toBeVisible({ timeout: 45_000 })

    await csvPassword.fill(PASSWORD)
    const downloadPromise = page.waitForEvent('download')
    await settings.getByRole('button', { name: 'Exporter en CSV' }).click()
    const download = await downloadPromise
    const csvPath = testInfo.outputPath('mots-de-passe.csv')
    await download.saveAs(csvPath)

    const content = await readFile(csvPath, 'utf8')
    const [header, row] = content.split('\r\n')
    expect(header).toBe('Title,URL,Username,Password,Notes,OTPAuth')
    expect(row).toContain('GitHub,https://github.com,studio26,s3cret!')
    expect(content.endsWith('\r\n')).toBe(true)

    await settings.getByLabel('Format CSV').selectOption('coffre')
    await csvPassword.fill(PASSWORD)
    const fullDownloadPromise = page.waitForEvent('download')
    await settings.getByRole('button', { name: 'Exporter en CSV' }).click()
    const fullDownload = await fullDownloadPromise
    const fullPath = testInfo.outputPath('coffre-complet.csv')
    await fullDownload.saveAs(fullPath)
    const fullContent = await readFile(fullPath, 'utf8')
    const [fullHeader] = fullContent.split('\r\n')
    expect(fullHeader).toContain('type,title,url,username,password')
    expect(fullContent).toContain('GitHub')
  })

  test('exporte puis réimporte le coffre', async ({ page }, testInfo) => {
    await createVault(page)
    await addLogin(page)
    await closeDialog(page)

    const settings = await openSettings(page, 'Sauvegarde et import')
    const downloadPromise = page.waitForEvent('download')
    await settings.getByRole('button', { name: 'Exporter le coffre' }).click()
    const download = await downloadPromise
    const exportPath = testInfo.outputPath('sauvegarde.coffre')
    await download.saveAs(exportPath)

    await settings
      .locator('input[type="file"][accept=".coffre,.json,application/json"]')
      .setInputFiles(exportPath)
    await settings.getByLabel('Mot de passe du fichier').fill(PASSWORD)
    await settings.getByLabel(/Je comprends que le coffre local actuel/).check()
    await settings.getByRole('button', { name: 'Remplacer par ce coffre' }).click()

    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 45_000 })
    const card = page.locator('.item-row').filter({ hasText: 'GitHub' })
    await expect(card).toBeVisible()
    await card.click()

    const panel = page.locator('.item-panel')
    await expect(panel.getByRole('heading', { name: 'GitHub' })).toBeVisible()
    await panel.getByRole('button', { name: 'Afficher Mot de passe' }).click()
    await expect(panel.getByText('s3cret!')).toBeVisible()
  })
  test('lit un export Bitwarden protégé par mot de passe et refuse celui lié au compte', async ({
    page,
  }) => {
    await createVault(page)
    const settings = await openSettings(page, 'Sauvegarde et import')
    await wizardChooseManager(settings, /Bitwarden/)
    const fileInput = settings.locator('input[type="file"][accept*=".csv"]')

    // Export chiffré lié au compte Bitwarden : refus explicite, aucun
    // mot de passe n’est demandé.
    await fileInput.setInputFiles({
      name: 'bitwarden-compte.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          encrypted: true,
          encKeyValidation_DO_NOT_EDIT: '2.dGVzdA==|dGVzdA==|dGVzdA==',
          folders: [],
          items: [{ type: 1, name: 'GitHub' }],
        }),
      ),
    })
    await expect(settings.getByText(/lié au compte : Coffre ne peut pas le lire/)).toBeVisible()

    // Export protégé par un mot de passe dédié, construit ici selon le
    // format publié (PBKDF2-SHA256, HKDF-Expand, AES-256-CBC + HMAC).
    const salt = randomBytes(16).toString('base64')
    const material = pbkdf2Sync(EXPORT_PASSWORD, salt, 100_000, 32, 'sha256')
    const expand = (info: string) =>
      createHmac('sha256', material)
        .update(Buffer.concat([Buffer.from(info), Buffer.from([1])]))
        .digest()
    const encKey = expand('enc')
    const macKey = expand('mac')
    const encString = (plaintext: string) => {
      const iv = randomBytes(16)
      const cipher = createCipheriv('aes-256-cbc', encKey, iv)
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
      const mac = createHmac('sha256', macKey)
        .update(Buffer.concat([iv, ciphertext]))
        .digest()
      return [
        '2.' + iv.toString('base64'),
        ciphertext.toString('base64'),
        mac.toString('base64'),
      ].join('|')
    }
    const clearExport = {
      encrypted: false,
      folders: [{ id: 'folder-1', name: 'Travail' }],
      items: [
        {
          type: 1,
          name: 'GitHub protégé',
          favorite: false,
          folderId: 'folder-1',
          login: {
            username: 'studio26',
            password: 's3cret!',
            uris: [{ uri: 'https://github.com' }],
          },
        },
      ],
    }
    const protectedExport = JSON.stringify({
      encrypted: true,
      passwordProtected: true,
      salt,
      kdfType: 0,
      kdfIterations: 100_000,
      encKeyValidation_DO_NOT_EDIT: encString('12345678-1234-4123-8123-123456789012'),
      data: encString(JSON.stringify(clearExport)),
    })

    await fileInput.setInputFiles({
      name: 'bitwarden-protege.json',
      mimeType: 'application/json',
      buffer: Buffer.from(protectedExport),
    })

    const exportPassword = settings.getByLabel('Mot de passe de l’export Bitwarden')
    await expect(exportPassword).toBeVisible()
    await exportPassword.fill('mauvais mot de passe')
    await settings.getByRole('button', { name: 'Lire l’export protégé' }).click()
    await expect(settings.getByText(/incorrect ou export corrompu/)).toBeVisible()

    await exportPassword.fill(EXPORT_PASSWORD)
    await settings.getByRole('button', { name: 'Lire l’export protégé' }).click()
    await wizardImport(settings)
    await expect(settings.getByText(/1 élément ajouté au coffre/)).toBeVisible({
      timeout: 45_000,
    })
    await closeDialog(page)

    await expect(
      page.locator('.item-row').filter({ hasText: 'GitHub protégé' }),
    ).toBeVisible()
  })

  test('importe un export Dashlane JSON (connexion, note, carte)', async ({ page }) => {
    await createVault(page)
    const settings = await openSettings(page, 'Sauvegarde et import')

    const dashlaneExport = {
      AUTHENTIFIANT: [
        {
          title: 'Banque Dashlane',
          domain: 'https://banque.example',
          login: 'ada',
          password: 's3cret!',
          note: 'Compte principal',
          secondaryLogin: '',
        },
      ],
      NOTE_SECUR: [
        { title: 'Code du casier', content: '1234 puis tourne à gauche' },
      ],
      PAYMENT_CC_CLIENT: [
        {
          title: 'Carte perso',
          cardHolder: 'Ada Lovelace',
          cardNumber: '4111 1111 1111 1111',
          expDate: '2028-12',
          cvc: '123',
          brand: 'Visa',
        },
      ],
    }

    await wizardChooseManager(settings, /Dashlane/)
    await settings.locator('input[type="file"][accept*=".csv"]').setInputFiles({
      name: 'dashlane-export.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(dashlaneExport)),
    })

    await settings.getByRole('button', { name: 'Voir l’aperçu' }).click()
    await expect(
      settings.locator('.import-summary').getByText(/JSON Dashlane|Dashlane/),
    ).toBeVisible()
    await settings.getByRole('button', { name: 'Voir les doublons' }).click()
    await settings.getByRole('button', { name: 'Continuer' }).click()
    await settings
      .locator('.checkbox')
      .filter({ hasText: 'Je confirme' })
      .locator('input[type="checkbox"]')
      .check()
    await settings.getByRole('button', { name: 'Importer définitivement' }).click()
    await expect(settings.getByText(/3 éléments ajoutés au coffre/)).toBeVisible({
      timeout: 45_000,
    })
    await closeDialog(page)

    await expect(
      page.locator('.item-row').filter({ hasText: 'Banque Dashlane' }),
    ).toBeVisible()
    await expect(
      page.locator('.item-row').filter({ hasText: 'Code du casier' }),
    ).toBeVisible()
    await expect(
      page.locator('.item-row').filter({ hasText: 'Carte perso' }),
    ).toBeVisible()
  })
})
