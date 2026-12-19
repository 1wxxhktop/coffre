import { expect, test } from '@playwright/test'
import {
  PASSWORD,
  addLogin,
  createVault,
  expandMoreOptions,
  showItems,
} from './helpers'

/** Fixture synthétique générée par le test : motif déterministe, pas de fichier embarqué. */
function syntheticBuffer(bytes: number): Buffer {
  const buffer = Buffer.alloc(bytes)
  for (let index = 0; index < buffer.length; index += 4096) {
    buffer[index] = index % 251
  }
  buffer[buffer.length - 1] = 99
  return buffer
}

const PNG_PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nXQAAAAASUVORK5CYII=',
  'base64',
)

test('prévisualise une pièce jointe image sans la télécharger', async ({ page }) => {
  await createVault(page)
  const panel = await addLogin(page, 'Aperçu')

  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.locator('input[type="file"].file-input-hidden').setInputFiles({
    name: 'pixel.png',
    mimeType: 'image/png',
    buffer: PNG_PIXEL,
  })
  await expect(panel.getByText('pixel.png')).toBeVisible()
  await panel.getByRole('button', { name: 'Enregistrer' }).click()

  const previewButton = panel.getByRole('button', { name: 'Aperçu de pixel.png' })
  await expect(previewButton).toBeVisible()
  await previewButton.click()

  const preview = page.getByRole('dialog', { name: 'pixel.png' })
  await expect(preview).toBeVisible()
  await expect(preview.locator('img.blob-preview')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(preview).toHaveCount(0)
})

test('ajoute une pièce de plus de 5 Mo et la relit après verrouillage/déverrouillage', async ({
  page,
}) => {
  await createVault(page)
  const panel = await addLogin(page, 'Scan')

  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.locator('input[type="file"].file-input-hidden').setInputFiles({
    name: 'scan.bin',
    mimeType: 'application/octet-stream',
    buffer: syntheticBuffer(6 * 1024 * 1024),
  })
  await expect(panel.getByText('scan.bin')).toBeVisible()
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(panel.getByText('scan.bin')).toBeVisible()
  await expect(panel.getByText(/6\.0 Mo/)).toBeVisible()

  // Verrouillage puis réouverture complète : la pièce relue est celle persistée.
  await page.getByRole('button', { name: 'Verrouiller' }).first().click()
  await expect(page.getByRole('heading', { name: 'Déverrouiller' })).toBeVisible()
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Déverrouiller', exact: true }).click()
  await expect(
    page.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }),
  ).toBeVisible({ timeout: 45_000 })

  await showItems(page)
  await page.locator('.item-row').filter({ hasText: 'Scan' }).first().click()
  const reopened = page.locator('.item-panel')
  await expect(reopened.getByText('scan.bin')).toBeVisible()
  await expect(reopened.getByText(/6\.0 Mo/)).toBeVisible()
})

test('refuse une pièce au-dessus de 25 Mo sans la lire', async ({ page }) => {
  await createVault(page)
  const panel = await addLogin(page, 'Trop gros')

  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.locator('input[type="file"].file-input-hidden').setInputFiles({
    name: 'gros.bin',
    mimeType: 'application/octet-stream',
    buffer: syntheticBuffer(25 * 1024 * 1024 + 1),
  })
  await expect(panel.getByText(/dépasse la limite de 25 Mo/)).toBeVisible()
  await expect(panel.getByText('gros.bin', { exact: true })).toHaveCount(0)
  await expect(panel.locator('.attachment')).toHaveCount(0)
})

test('annule un ajout en cours de lecture sans créer de pièce partielle', async ({
  page,
}) => {
  // Flux ralenti côté page : le premier morceau arrive, les suivants
  // restent en attente — l’annulation doit couper la lecture en cours.
  await page.addInitScript(() => {
    const original = File.prototype.stream
    File.prototype.stream = function () {
      const reader = original.call(this).getReader()
      let started = false
      return new ReadableStream<Uint8Array<ArrayBuffer>>({
        async pull(controller) {
          if (started) {
            await new Promise((resolve) => setTimeout(resolve, 60_000))
          }
          started = true
          const { done, value } = await reader.read()
          if (done) {
            controller.close()
            return
          }
          controller.enqueue(value)
        },
        cancel(reason) {
          return reader.cancel(reason)
        },
      })
    }
  })
  await createVault(page)
  const panel = await addLogin(page, 'Annulation')

  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.locator('input[type="file"].file-input-hidden').setInputFiles({
    name: 'lent.bin',
    mimeType: 'application/octet-stream',
    buffer: syntheticBuffer(2 * 1024 * 1024),
  })
  await expect(panel.getByRole('progressbar')).toBeVisible()
  await panel.getByRole('button', { name: 'Annuler l’ajout' }).click()
  await expect(panel.getByRole('progressbar')).toHaveCount(0)
  await expect(panel.getByText('lent.bin', { exact: true })).toHaveCount(0)

  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(panel.getByText('lent.bin', { exact: true })).toHaveCount(0)
})
