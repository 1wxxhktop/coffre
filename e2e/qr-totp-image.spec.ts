import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { encode } from 'uqr'
import { addLogin, createVault, expandMoreOptions } from './helpers'

const URI =
  'otpauth://totp/ACME%20Co:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co'

/** Fabrique un PNG de QR code en mémoire (aucune image réseau). */
async function qrPng(text: string): Promise<Buffer> {
  const scale = 8
  const border = 4
  const { data, size } = encode(text)
  const dim = (size + border * 2) * scale
  const raw = Buffer.alloc(dim * dim * 4, 255)
  for (let y = 0; y < dim; y += 1) {
    for (let x = 0; x < dim; x += 1) {
      const mx = Math.floor(x / scale) - border
      const my = Math.floor(y / scale) - border
      const dark =
        mx >= 0 && my >= 0 && mx < size && my < size ? data[my][mx] : false
      if (dark) {
        const offset = (y * dim + x) * 4
        raw[offset] = 0
        raw[offset + 1] = 0
        raw[offset + 2] = 0
      }
    }
  }
  return sharp(raw, {
    raw: { width: dim, height: dim, channels: 4 },
  })
    .png()
    .toBuffer()
}

async function blankPng(): Promise<Buffer> {
  return sharp({
    create: { width: 120, height: 120, channels: 4, background: '#ffffff' },
  })
    .png()
    .toBuffer()
}

test.describe('2FA depuis une image de QR code (U24)', () => {
  test('un fichier image remplit le champ TOTP, puis l’élément est enregistré', async ({
    page,
  }) => {
    await createVault(page)
    const panel = await addLogin(page)
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)

    await panel
      .locator('.totp-qr-zone input[type="file"]')
      .setInputFiles({
        name: 'qr-2fa.png',
        mimeType: 'image/png',
        buffer: await qrPng(URI),
      })

    // Aperçu émetteur/compte avant sauvegarde, sans le secret.
    const preview = panel.locator('.totp-qr-zone [role="status"]')
    await expect(preview).toContainText('ACME Co')
    await expect(preview).toContainText('ada@example.com')
    await expect(preview).not.toContainText('JBSWY3DP')
    await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue(
      'JBSW Y3DP EHPK 3PXP',
    )

    await panel.getByRole('button', { name: 'Enregistrer' }).click()
    // Le TOTP est fonctionnel : un code à six chiffres est affiché.
    await expect(panel.getByText(/^\d{3} \d{3}$/).first()).toBeVisible()
  })

  test('une image sans QR code est refusée sans remplir le champ', async ({
    page,
  }) => {
    await createVault(page)
    const panel = await addLogin(page)
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)

    await panel
      .locator('.totp-qr-zone input[type="file"]')
      .setInputFiles({
        name: 'sans-qr.png',
        mimeType: 'image/png',
        buffer: await blankPng(),
      })

    await expect(panel.locator('.totp-qr-zone [role="alert"]')).toContainText(
      'Aucun QR code lisible',
    )
    await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue('')
  })
  test('coller ou déposer une image du QR code remplit aussi le champ', async ({
    page,
  }) => {
    await createVault(page)
    const panel = await addLogin(page)
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)
    await expect(panel.locator('.totp-qr-zone')).toBeVisible()
    const bytes = Array.from(await qrPng(URI))

    await page.evaluate(
      async ({ data }) => {
        const zone = document.querySelector('.totp-qr-zone')
        if (!zone) throw new Error('zone TOTP introuvable')
        const transfer = new DataTransfer()
        transfer.items.add(
          new File([new Uint8Array(data)], 'qr-colle.png', {
            type: 'image/png',
          }),
        )
        zone.dispatchEvent(
          new ClipboardEvent('paste', {
            clipboardData: transfer,
            bubbles: true,
            cancelable: true,
          }),
        )
      },
      { data: bytes },
    )
    await expect(panel.locator('.totp-qr-zone [role="status"]')).toContainText(
      'ACME Co',
    )
    await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue(
      'JBSW Y3DP EHPK 3PXP',
    )

    await panel.getByLabel('Clé TOTP (2FA)').fill('')
    await page.evaluate(
      async ({ data }) => {
        const zone = document.querySelector('.totp-qr-zone')
        if (!zone) throw new Error('zone TOTP introuvable')
        const transfer = new DataTransfer()
        transfer.items.add(
          new File([new Uint8Array(data)], 'qr-depose.png', {
            type: 'image/png',
          }),
        )
        zone.dispatchEvent(
          new DragEvent('drop', {
            dataTransfer: transfer,
            bubbles: true,
            cancelable: true,
          }),
        )
      },
      { data: bytes },
    )
    await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue(
      'JBSW Y3DP EHPK 3PXP',
    )
  })

  test('annuler puis rééditer ne réaffiche pas l’aperçu du QR annulé', async ({
    page,
  }) => {
    await createVault(page)
    const panel = await addLogin(page)
    const autreUri =
      'otpauth://totp/Autre%20Service:bob%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Autre%20Service'

    // Enregistre d’abord une valeur TOTP (ACME) comme valeur conservée.
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)
    await panel
      .locator('.totp-qr-zone input[type="file"]')
      .setInputFiles({
        name: 'qr-acme.png',
        mimeType: 'image/png',
        buffer: await qrPng(URI),
      })
    await expect(panel.locator('.totp-qr-zone [role="status"]')).toContainText(
      'ACME Co',
    )
    await panel.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(panel.getByText(/^\d{3} \d{3}$/).first()).toBeVisible()

    // Lit un autre QR (Autre Service), puis annule l’édition.
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)
    await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue(
      'JBSW Y3DP EHPK 3PXP',
    )
    await panel
      .locator('.totp-qr-zone input[type="file"]')
      .setInputFiles({
        name: 'qr-autre.png',
        mimeType: 'image/png',
        buffer: await qrPng(autreUri),
      })
    await expect(panel.locator('.totp-qr-zone [role="status"]')).toContainText(
      'Autre Service',
    )
    await panel.getByRole('button', { name: 'Annuler' }).click()

    // Réédition : aucun aperçu périmé du QR annulé, champ = valeur enregistrée.
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)
    await expect(
      panel.locator('.totp-qr-zone [role="status"]'),
    ).toHaveCount(0)
    await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue(
      'JBSW Y3DP EHPK 3PXP',
    )
  })
})