import { expect, test, type Page } from '@playwright/test'
import { addLogin, closeDialog, createVault, openSettings } from './helpers'

async function openDashboard(page: Page) {
  const sidebarButton = page.getByRole('button', { name: 'Tableau de bord' }).first()
  if (await sidebarButton.isVisible()) {
    await sidebarButton.click()
  } else {
    await page.getByRole('button', { name: 'Accueil' }).click()
  }
  await expect(page.locator('.dashboard')).toBeVisible()
}

test('affiche le tableau de bord et ouvre une catégorie de sécurité', async ({ page }) => {
  await createVault(page)
  await addLogin(page, 'Compte faible', 'ada', 'abc123')
  await closeDialog(page)

  await openDashboard(page)
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible()
  await expect(page.locator('.dashboard__stats')).toContainText('Connexions')
  await expect(page.locator('.dashboard__health')).toContainText('/100')
  const storage = page.locator('.dashboard-card').filter({ hasText: 'Stockage' })
  await expect(storage).toContainText('Coffre local à jour')
  await expect(storage).toContainText('Dernière écriture')
  await expect(storage).toContainText('3 sauvegardes locales tournantes')
  const weakRow = page
    .locator('.dashboard-watch__row')
    .filter({ hasText: 'Mots de passe faibles' })
  await expect(weakRow).toContainText('1')

  await weakRow.click()
  await expect(page.locator('.dashboard')).toHaveCount(0)
  await expect(page.locator('.security-filter-bar')).toContainText(
    'Mots de passe faibles',
  )
  await expect(
    page.locator('.item-row').filter({ hasText: 'Compte faible' }),
  ).toBeVisible()
})

test('ouvre un élément et crée depuis le tableau de bord', async ({ page }) => {
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)

  await openDashboard(page)
  await page.locator('.dashboard-item').filter({ hasText: 'GitHub' }).first().click()
  await expect(
    page.locator('.item-panel').getByRole('heading', { name: 'GitHub' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')

  await openDashboard(page)
  await page
    .locator('.dashboard__quick-actions')
    .getByRole('button', { name: 'Nouvel élément' })
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('le tableau de bord est accessible sur mobile et sans débordement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await createVault(page)
  await expect(page.locator('.dashboard')).toBeVisible()
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)

  await page.getByRole('button', { name: 'Accueil' }).click()
  await expect(page.locator('.dashboard')).toBeVisible()
  const accueil = page.locator('.mobile-tabs').getByRole('button', { name: 'Accueil' })
  await expect(accueil).toHaveAttribute('aria-current', 'page')
  await expect(
    page.locator('.mobile-tabs').getByRole('button', { name: 'Coffre', exact: true }),
  ).not.toHaveAttribute('aria-current', 'page')
  await expect(
    page.locator('.mobile-top-actions').getByRole('button', {
      name: 'Sécurité du coffre',
    }),
  ).toBeVisible()

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight,
  }))
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight)

  await page
    .locator('.mobile-tabs')
    .getByRole('button', { name: 'Coffre', exact: true })
    .click()
  await expect(
    page.locator('.mobile-tabs').getByRole('button', { name: 'Coffre', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
  await expect(page.locator('.dashboard')).toHaveCount(0)
})

test('U18 coffre vide : premiers pas à la place des statistiques, import en un clic', async ({
  page,
}) => {
  await createVault(page)

  const steps = page.locator('[data-first-steps]')
  await expect(steps).toBeVisible()
  await expect(steps.getByRole('heading', { name: 'Premiers pas' })).toBeVisible()
  const importer = page.locator('[data-first-step="importer"]')
  const recuperation = page.locator('[data-first-step="recuperation"]')
  await expect(importer).toContainText('Importer vos mots de passe')
  await expect(importer).toHaveAttribute('data-state', 'a-faire')
  await expect(importer).toContainText('À faire')
  await expect(recuperation).toContainText('Prévoir la récupération')
  await expect(recuperation).toHaveAttribute('data-state', 'a-faire')
  // Harnais web : l’extension est indisponible, son étape est masquée.
  await expect(page.locator('[data-first-step="extension"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Installer l’extension' })).toHaveCount(0)
  // Aucun zéro, anneau ni score vide tant qu’il n’y a rien à mesurer.
  await expect(page.locator('.dashboard__stats')).toHaveCount(0)
  await expect(page.locator('.dashboard__health')).toHaveCount(0)
  await expect(page.locator('.dashboard__grid')).toHaveCount(0)
  await expect(page.locator('.dashboard')).not.toContainText('Aucune connexion analysée')

  await importer.getByRole('button', { name: 'Importer', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Sauvegarde et import' })).toBeVisible()
  await closeDialog(page)
  // Retour à l'accueil après fermeture de la page d'import.
  await expect(steps).toBeVisible()
  await expect(page.locator('.dashboard')).toBeVisible()
})

test('U18 après le premier élément : étape 1 cochée, format réduit, statistiques restaurées', async ({
  page,
}) => {
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)
  await openDashboard(page)

  const steps = page.locator('[data-first-steps]')
  await expect(steps).toBeVisible()
  await expect(steps).toHaveClass(/dashboard-steps--reduced/)
  const importer = page.locator('[data-first-step="importer"]')
  await expect(importer).toHaveAttribute('data-state', 'fait')
  await expect(importer).toContainText('Fait')
  await expect(importer.getByRole('button')).toHaveCount(0)
  await expect(importer.locator('.dashboard-steps__hint')).toBeHidden()
  await expect(page.locator('.dashboard__stats')).toContainText('Éléments')
  await expect(page.locator('.dashboard__health')).toContainText('/100')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Accueil' }).first().click()
  await expect(page.locator('[data-first-steps]')).toBeVisible()
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
  }))
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)
})

test('U18 masquer puis retrouver les premiers pas dans Réglages > Général', async ({
  page,
}) => {
  await createVault(page)
  await page
    .locator('[data-first-steps]')
    .getByRole('button', { name: 'Masquer' })
    .click()
  await expect(page.locator('[data-first-steps]')).toHaveCount(0)

  const settings = await openSettings(page, 'Général')
  const reafficher = settings.getByRole('button', {
    name: 'Réafficher les premiers pas',
  })
  await expect(reafficher).toBeVisible()
  await reafficher.click()
  await expect(reafficher).toHaveCount(0)
  await closeDialog(page)

  await expect(page.locator('[data-first-steps]')).toBeVisible()
})

test('U18 clavier : actions des rangées focusables dans l’ordre du DOM, état en texte', async ({
  page,
}) => {
  await createVault(page)
  const card = page.locator('[data-first-steps]')
  const actions = card.getByRole('button')
  const labels = await actions.evaluateAll((buttons) =>
    buttons.map((button) => button.textContent.trim()),
  )
  expect(labels).toEqual(['Masquer', 'Importer', 'Ajouter à la main', 'Prévoir la récupération'])
  await expect(page.locator('[data-first-step="importer"]')).toContainText('À faire')

  for (let index = 0; index < labels.length; index += 1) {
    await actions.nth(index).focus()
    await expect(actions.nth(index)).toBeFocused()
    if (index + 1 < labels.length) {
      await page.keyboard.press('Tab')
      await expect(actions.nth(index + 1)).toBeFocused()
    }
  }
})

