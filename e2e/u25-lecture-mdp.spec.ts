import { expect, test } from '@playwright/test'
import { addLogin, createVault, PASSWORD } from './helpers'

const SECRET = 'Mt7!ab'

test.describe('U25 — lire un mot de passe sans erreur', () => {
  test('chaque caractère numéroté et classé, copie inchangée, Échap puis verrouillage masquent', async ({
    page,
  }) => {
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
    await createVault(page)
    const panel = await addLogin(page, 'GitHub', 'studio26', SECRET, 'https://github.com')

    const openReading = panel.getByRole('button', {
      name: 'Lire le mot de passe en grand',
    })
    await expect(openReading).toBeVisible()
    await expect(openReading).toHaveAttribute('aria-expanded', 'false')
    await openReading.click()
    await expect(openReading).toHaveAttribute('aria-expanded', 'true')

    const reading = panel.locator('.pw-reading')
    await expect(reading).toBeVisible()
    const tiles = reading.locator('.pw-reading__tile')
    await expect(tiles).toHaveCount([...SECRET].length)
    // Chaque caractère une fois, dans l’ordre, numéroté de 1 à n.
    const chars = await tiles.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-char')),
    )
    expect(chars.join('')).toBe(SECRET)
    const indexes = await tiles.evaluateAll((elements) =>
      elements.map(
        (element) => element.querySelector('.pw-reading__index')?.textContent,
      ),
    )
    expect(indexes).toEqual(['1', '2', '3', '4', '5', '6'])
    // M, t lettres ; 7 chiffre (point) ; ! symbole (cadre) ; a, b lettres.
    const kinds = await tiles.evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-char-kind')),
    )
    expect(kinds).toEqual([
      'letter',
      'letter',
      'digit',
      'symbol',
      'letter',
      'letter',
    ])
    await expect(tiles.nth(2).locator('.pw-reading__sign')).toHaveText('•')
    await expect(tiles.nth(3).locator('.pw-reading__sign')).toHaveText('▢')

    // La copie depuis la ligne copie toujours la valeur exacte inchangée.
    await panel.getByRole('button', { name: 'Copier Mot de passe' }).click()
    await expect
      .poll(
        () => page.evaluate(() => (window as unknown as { __copied?: string }).__copied),
      )
      .toBe(SECRET)

    // Échap ferme la lecture seule : la fiche reste ouverte, les tuiles disparaissent.
    await page.keyboard.press('Escape')
    await expect(panel.locator('.pw-reading')).toHaveCount(0)
    await expect(panel.getByRole('heading', { name: 'GitHub' })).toBeVisible()
    await expect(openReading).toHaveAttribute('aria-expanded', 'false')

    // La bascule rouvre puis referme la lecture.
    await openReading.click()
    await expect(panel.locator('.pw-reading__tile')).toHaveCount(6)
    await openReading.click()
    await expect(panel.locator('.pw-reading')).toHaveCount(0)

    // En 390 px, la lecture reste utilisable.
    await page.setViewportSize({ width: 390, height: 844 })
    await openReading.click()
    await expect(panel.locator('.pw-reading__tile').first()).toBeVisible()
    await expect(panel.locator('.pw-reading__tile')).toHaveCount(6)
    const readingBox = await panel
      .locator('.pw-reading')
      .evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      }))
    expect(readingBox.scrollWidth).toBeLessThanOrEqual(readingBox.clientWidth + 1)
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect(panel.locator('.pw-reading__tile')).toHaveCount(6)

    // Le verrouillage du coffre masque immédiatement la lecture.
    await page.getByRole('button', { name: 'Verrouiller' }).first().click()
    await expect(page.getByRole('heading', { name: 'Déverrouiller' })).toBeVisible()
    await expect(page.locator('.pw-reading__tile')).toHaveCount(0)

    // Après déverrouillage, aucun fragment de l’ancienne lecture ne réapparaît.
    await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Déverrouiller' }).click()
    await expect(page.locator('.pw-reading__tile')).toHaveCount(0)
  })
})