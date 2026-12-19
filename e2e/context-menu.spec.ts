import { createHmac } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import {
  addLogin,
  createVault,
  expandMoreOptions,
  newItemButton,
  selectItemType,
} from './helpers'

/**
 * A10 — menu contextuel de la liste : « Copier le mot de passe » et
 * « Copier le code 2FA », via le même circuit presse-papiers que la fiche
 * (stub ci-dessous, pattern de keyboard-shortcuts.spec.ts). Le code TOTP
 * attendu est recalculé ici pour le secret fictif, fenêtre de 30 s comprise.
 */

async function installClipboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          ;(window as unknown as { __copied: string }).__copied = text
        },
        readText: async () =>
          (window as unknown as { __copied?: string }).__copied ?? '',
      },
    })
  })
}

function copied(page: Page) {
  return page.evaluate(() => (window as unknown as { __copied?: string }).__copied)
}

async function setCopied(page: Page, value: string): Promise<void> {
  await page.evaluate((v) => {
    ;(window as unknown as { __copied?: string }).__copied = v
  }, value)
}

/** Code TOTP courant (SHA-1, 6 chiffres, 30 s) du secret base32 fictif. */
function expectedTotpCode(secretBase32: string, atMs: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const clean = secretBase32.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of clean) {
    const index = alphabet.indexOf(char)
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  const counter = BigInt(Math.floor(atMs / 1000 / 30))
  const message = Buffer.alloc(8)
  message.writeBigUint64BE(counter)
  const digest = createHmac('sha1', Buffer.from(bytes)).update(message).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff)
  return String(binary % 1_000_000).padStart(6, '0')
}

test('menu contextuel : copier le mot de passe puis le code 2FA courant', async ({
  page,
}) => {
  await installClipboard(page)
  await createVault(page)

  const panel = await addLogin(page, 'Alpha', 'ada.alpha', 'mot-de-passe-alpha')
  await panel.getByRole('button', { name: 'Modifier' }).click()
  await expandMoreOptions(panel)
  await panel.getByLabel('Clé TOTP (2FA)').fill('JBSW Y3DP EHPK 3PXP')
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(panel.getByText(/^\d{3} \d{3}$/).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)

  await addLogin(page, 'Beta', 'grace.beta', 'mot-de-passe-beta')
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)

  const rowAlpha = page.locator('.item-row').filter({ hasText: 'Alpha' })
  const rowBeta = page.locator('.item-row').filter({ hasText: 'Beta' })
  const menu = page.getByRole('menu')
  const copyPassword = page.getByRole('menuitem', {
    name: 'Copier le mot de passe',
  })
  const copyTotp = page.getByRole('menuitem', { name: 'Copier le code 2FA' })
  const pinEntry = page.getByRole('menuitem', { name: 'Épingler' })

  // Beta : mot de passe seul, pas de secret TOTP — une seule action, et le
  // mot de passe n'apparaît jamais en clair dans le menu.
  await setCopied(page, 'sentinelle')
  await rowBeta.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await expect(copyPassword).toBeVisible()
  await expect(copyTotp).toHaveCount(0)
  expect(await menu.textContent()).not.toContain('mot-de-passe-beta')

  // Échap referme le menu et rend le focus à la ligne (parcours sans souris).
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(rowBeta).toBeFocused()

  // Alpha : les deux actions ; copie du mot de passe = valeur exacte.
  await rowAlpha.click({ button: 'right' })
  await expect(copyPassword).toBeVisible()
  await expect(copyTotp).toBeVisible()
  const menuText = (await menu.textContent()) ?? ''
  expect(menuText).not.toContain('mot-de-passe-alpha')
  expect(menuText).not.toContain(expectedTotpCode('JBSWY3DPEHPK3PXP', Date.now()))

  await copyPassword.click()
  await expect.poll(() => copied(page)).toBe('mot-de-passe-alpha')
  await expect(menu).toHaveCount(0)

  // Copie du code 2FA = code courant du secret fictif (avant/après le clic,
  // pour absorber le changement de fenêtre de 30 s pendant l'action).
  await rowAlpha.click({ button: 'right' })
  await expect(copyTotp).toBeVisible()
  const before = Date.now()
  await copyTotp.click()
  await expect.poll(() => copied(page)).toMatch(/^\d{6}$/)
  const after = Date.now()
  const copiedCode = await copied(page)
  expect([
    expectedTotpCode('JBSWY3DPEHPK3PXP', before),
    expectedTotpCode('JBSWY3DPEHPK3PXP', after),
  ]).toContain(copiedCode)
  await expect(menu).toHaveCount(0)

  // Ouverture au clavier (Maj+F10), flèches dans le menu, Échap rend le focus.
  await rowAlpha.focus()
  await page.keyboard.press('Shift+F10')
  await expect(copyPassword).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(copyTotp).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(copyPassword).toBeFocused()
  // C11 : « Épingler » suit les copies — End vise donc la dernière entrée.
  await page.keyboard.press('End')
  await expect(pinEntry).toBeFocused()
  await page.keyboard.press('Home')
  await expect(copyPassword).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(rowAlpha).toBeFocused()
  expect(await copied(page)).toBe(copiedCode)

  // Touche Menu dédiée du clavier : même ouverture, Échap rend le focus.
  await page.keyboard.press('ContextMenu')
  await expect(copyPassword).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(rowAlpha).toBeFocused()
})

test('élément sans mot de passe ni TOTP : seul Épingler au menu (C11)', async ({ page }) => {
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  await selectItemType(page, 'Note')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Titre', { exact: true }).fill('GammaNote')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)

  const row = page.locator('.item-row').filter({ hasText: 'GammaNote' })
  await row.click({ button: 'right' })
  // C11 : sans copie possible, le menu s’ouvre quand même avec Épingler.
  await expect(page.getByRole('menu')).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Épingler' })).toBeVisible()
  await expect(
    page.getByRole('menuitem', { name: 'Copier le mot de passe' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('menuitem', { name: 'Copier le code 2FA' }),
  ).toHaveCount(0)
})
