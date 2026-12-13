import { expect, test, type Page } from '@playwright/test'
import { addLogin, closeDialog, createVault, openSettings } from './helpers'

/** Le bord droit du bouton « Verrouiller » ne dépasse pas celui de la barre latérale. */
async function expectLockInsideSidebar(page: Page, lockName: string) {
  const sidebar = page.locator('.sidebar')
  await expect(sidebar).toBeVisible()
  const lock = sidebar.getByRole('button', { name: lockName })
  await expect(lock).toBeVisible()
  const sidebarBox = await sidebar.boundingBox()
  const lockBox = await lock.boundingBox()
  expect(sidebarBox).not.toBeNull()
  expect(lockBox).not.toBeNull()
  if (!sidebarBox || !lockBox) return
  expect(lockBox.x + lockBox.width).toBeLessThanOrEqual(sidebarBox.x + sidebarBox.width + 1)
  expect(lockBox.x).toBeGreaterThanOrEqual(sidebarBox.x)
}

test('U14 — « Verrouiller » tient dans la barre latérale (FR) et le lien ouvre le bilan', async ({
  page,
}) => {
  await createVault(page)

  for (const width of [1180, 1366, 1920]) {
    await page.setViewportSize({ width, height: 860 })
    await expectLockInsideSidebar(page, 'Verrouiller')
  }

  // Coffre vide : les étapes « Premiers pas » remplacent les statistiques (U18) ;
  // le bilan reparaît dès le premier élément.
  await addLogin(page, 'GitHub', 'ada', 'mot-de-passe-long-42')
  await closeDialog(page)
  await page.getByRole('button', { name: 'Tableau de bord' }).click()

  // U19 : la carte des points d’attention est devenue « Actions de sécurité ».
  const watchCard = page
    .locator('.dashboard-card')
    .filter({ hasText: 'Actions de sécurité' })
  const bilanLink = watchCard.getByRole('button', {
    name: 'Voir le bilan de sécurité',
  })
  await expect(bilanLink).toBeVisible()
  await bilanLink.click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Sécurité du coffre' }),
  ).toBeVisible()
  await closeDialog(page)
})

test('U14 — « Lock » tient dans la barre latérale (EN) et le lien du bilan est traduit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)

  // Le helper addLogin est francophone : créer l'élément avant de basculer
  // en anglais (le bilan n'apparaît qu'avec le premier élément, cf. U18).
  await addLogin(page, 'GitHub', 'ada', 'mot-de-passe-long-42')
  await closeDialog(page)
  await page.getByRole('button', { name: 'Tableau de bord' }).click()

  const settings = await openSettings(page, 'Général')
  await settings
    .locator('.settings-section')
    .filter({ hasText: 'Langue' })
    .locator('select')
    .selectOption('en')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await closeDialog(page)

  for (const width of [1180, 1366, 1920]) {
    await page.setViewportSize({ width, height: 860 })
    await expectLockInsideSidebar(page, 'Lock')
  }

  await expect(
    page.getByRole('button', { name: 'View the security review' }),
  ).toBeVisible()
})

test('U14 — un compte sans 2FA au mot de passe solide ne propose pas de le changer', async ({
  page,
}) => {
  await createVault(page)
  const panel = await addLogin(
    page,
    'GitHub',
    'ada',
    'TresLongMotDePasseUnique!42xyz-2026',
    'https://github.com',
  )
  const banner = panel.locator('.alert-banner')
  await expect(banner).toContainText('Sans 2FA')
  await expect(
    banner.getByRole('button', { name: 'Changer le mot de passe' }),
  ).toHaveCount(0)
})

test('U14 — un compte faible propose de changer le mot de passe', async ({ page }) => {
  await createVault(page)
  const panel = await addLogin(page, 'Compte faible', 'ada', 'abc123')
  const banner = panel.locator('.alert-banner')
  await expect(banner).toBeVisible()
  await expect(
    banner.getByRole('button', { name: 'Changer le mot de passe' }),
  ).toBeVisible()
})
