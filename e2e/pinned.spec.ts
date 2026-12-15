import { expect, test } from '@playwright/test'
import { addLogin, createVault, PASSWORD } from './helpers'

/**
 * C11 — épinglage et accès rapide personnalisable : épingler deux éléments
 * depuis le menu contextuel de la ligne, réordonner au clavier dans la
 * barre latérale, retrouver le même ordre après verrouillage /
 * déverrouillage, puis désépingler.
 */
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
})

function pinnedTitles(page: import('@playwright/test').Page) {
  return page
    .locator('[data-pinned-section] [data-pinned-id]')
    .evaluateAll((entries) =>
      entries.map((entry) => entry.getAttribute('data-pin-title')),
    )
}

test('épingler, réordonner au clavier, verrouiller/déverrouiller, désépingler', async ({
  page,
}) => {
  await createVault(page)

  await addLogin(page, 'Alpha', 'ada.alpha', 'mot-de-passe-alpha')
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)
  await addLogin(page, 'Beta', 'grace.beta', 'mot-de-passe-beta')
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)

  const rowAlpha = page.locator('.item-row').filter({ hasText: 'Alpha' })
  const rowBeta = page.locator('.item-row').filter({ hasText: 'Beta' })
  const pinEntry = page.getByRole('menuitem', { name: 'Épingler' })
  const unpinEntry = page.getByRole('menuitem', { name: 'Désépingler' })

  // Beta épinglé en premier, puis Alpha : ordre d’épinglage Beta, Alpha.
  await rowBeta.click({ button: 'right' })
  await expect(pinEntry).toBeVisible()
  await pinEntry.click()
  await expect(page.getByRole('menu')).toHaveCount(0)

  await rowAlpha.click({ button: 'right' })
  await expect(pinEntry).toBeVisible()
  await pinEntry.click()
  await expect(page.getByRole('menu')).toHaveCount(0)

  const section = page.locator('[data-pinned-section]')
  await expect(section).toBeVisible()
  await expect(section.getByText('Épinglés')).toBeVisible()
  expect(await pinnedTitles(page)).toEqual(['Beta', 'Alpha'])

  // Réordonnancement au clavier : monter Alpha (le bouton garde le focus).
  const moveUpAlpha = page.getByRole('button', { name: 'Monter Alpha' })
  await moveUpAlpha.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => pinnedTitles(page)).toEqual(['Alpha', 'Beta'])
  // Bouton « Monter Alpha » désactivé en tête de liste : le focus est rendu
  // à l’entrée déplacée, pas perdu sur le bouton désactivé.
  await expect(moveUpAlpha).toBeDisabled()
  await expect(
    section.getByRole('button', { name: 'Alpha', exact: true }),
  ).toBeFocused()

  // Symétrique : descendre Alpha en fin de liste — Descendre désactivé
  // en queue, le focus est rendu à l’entrée déplacée.
  const moveDownAlpha = page.getByRole('button', { name: 'Descendre Alpha' })
  await moveDownAlpha.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => pinnedTitles(page)).toEqual(['Beta', 'Alpha'])
  await expect(moveDownAlpha).toBeDisabled()
  await expect(
    section.getByRole('button', { name: 'Alpha', exact: true }),
  ).toBeFocused()

  // L’entrée ouvre la fiche de l’élément (Alpha, en fin de liste après
  // le Descendre ci-dessus).
  await section.getByRole('button', { name: 'Alpha', exact: true }).click()
  await expect(page.locator('.item-panel').getByRole('heading', { name: 'Alpha' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.item-panel')).toHaveCount(0)

  // Verrouillage puis déverrouillage : le même ordre est relu du coffre.
  await page.getByRole('button', { name: 'Verrouiller' }).first().click()
  await expect(page.getByRole('heading', { name: 'Déverrouiller' })).toBeVisible()
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Déverrouiller', exact: true }).click()
  await expect(page.locator('.dashboard, .list-pane').first()).toBeVisible({
    timeout: 45_000,
  })

  await expect(section).toBeVisible()
  await expect.poll(() => pinnedTitles(page)).toEqual(['Beta', 'Alpha'])

  // Désépingler Alpha depuis sa ligne : il quitte la section.
  await page.locator('.sidebar').getByRole('button', { name: /^Tous les éléments/ }).click()
  await rowAlpha.click({ button: 'right' })
  await expect(unpinEntry).toBeVisible()
  await unpinEntry.click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect.poll(() => pinnedTitles(page)).toEqual(['Beta'])
})