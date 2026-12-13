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

test('U19 accueil rempli : recherche, récents, actions de sécurité sans défiler, un seul Nouvel élément', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)
  await addLogin(page, 'Compte faible', 'ada', 'abc123')
  await closeDialog(page)

  await openDashboard(page)
  await expect(page.getByRole('heading', { name: 'Tableau de bord' })).toBeVisible()
  // Ni statistiques par type, ni anneau, ni premiers pas réduits, ni
  // stockage sans action, ni bouton propre à l’accueil.
  await expect(page.locator('.dashboard__stats')).toHaveCount(0)
  await expect(page.locator('.dashboard__health')).toHaveCount(0)
  await expect(page.locator('[data-first-steps]')).toHaveCount(0)
  await expect(
    page.locator('.dashboard-card').filter({ hasText: 'Stockage' }),
  ).toHaveCount(0)
  await expect(page.locator('.dashboard__quick-actions')).toHaveCount(0)
  await expect(
    page.locator('.topbar').getByRole('button', { name: 'Nouvel élément' }),
  ).toBeVisible()

  const searchBox = page.locator('.topbar').getByRole('searchbox')
  await expect(searchBox).toBeVisible()
  const recents = page.locator('[data-dashboard-recents]')
  await expect(recents).toContainText('Compte faible')
  const security = page.locator('[data-security-actions]')
  await expect(security.getByRole('heading', { name: 'Actions de sécurité' })).toBeVisible()
  await expect(security).toContainText(
    'Les signaux qui demandent votre attention, par priorité.',
  )
  await expect(security.getByRole('button', { name: /Voir le bilan de sécurité/ })).toBeVisible()
  const weakRow = security
    .locator('.dashboard-watch__row')
    .filter({ hasText: 'Mots de passe faibles' })
  await expect(weakRow).toContainText('1')
  // Au plus trois actions, aucun compteur à zéro.
  const rowCount = await security.locator('.dashboard-watch__row').count()
  expect(rowCount).toBeGreaterThanOrEqual(1)
  expect(rowCount).toBeLessThanOrEqual(3)
  const counterTexts = await security
    .locator('.dashboard-watch__count')
    .evaluateAll((els) => els.map((el) => el.textContent?.trim()))
  expect(counterTexts).not.toContain('0')

  // Ordre recherche < récents < sécurité, tout visible sans défiler à 860 px.
  const searchBoxTop = (await searchBox.boundingBox())?.y ?? 0
  const recentsBox = await recents.boundingBox()
  const securityBox = await security.boundingBox()
  expect(recentsBox).not.toBeNull()
  expect(securityBox).not.toBeNull()
  if (recentsBox && securityBox) {
    expect(searchBoxTop).toBeLessThan(recentsBox.y)
    expect(recentsBox.y).toBeLessThan(securityBox.y)
    expect(securityBox.y + securityBox.height).toBeLessThanOrEqual(860)
  }

  await weakRow.click()
  await expect(page.locator('.dashboard')).toHaveCount(0)
  await expect(page.locator('.security-filter-bar')).toContainText(
    'Mots de passe faibles',
  )
  await expect(
    page.locator('.item-row').filter({ hasText: 'Compte faible' }),
  ).toBeVisible()
})

test('ouvre un élément depuis l’accueil et crée via la barre supérieure', async ({ page }) => {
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
    .locator('.topbar')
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

  // Contrôle vertical restauré (correctif audit U19, supprimé par
  // inadvertance dans le lot initial) : sur l’accueil rempli, la page
  // mobile tient dans l’écran — aucun défilement vertical — et la carte
  // Récents commence dans la fenêtre visible. Mesuré sur le nouveau
  // contenu : scrollHeight == innerHeight à 375×812 comme à 390×844.
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerWidth,
    innerHeight,
  }))
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight)
  const recentsBox = await page.locator('[data-dashboard-recents]').boundingBox()
  expect(recentsBox).not.toBeNull()
  if (recentsBox) {
    expect(recentsBox.y).toBeGreaterThanOrEqual(0)
    expect(recentsBox.y).toBeLessThan(metrics.innerHeight)
  }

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

test('U19 après le premier élément : premiers pas réduits masqués, ni stats ni anneau', async ({
  page,
}) => {
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)
  await openDashboard(page)

  // U19 : sur un coffre rempli, la carte « Premiers pas » réduite est
  // masquée (le retour Réglages > Général ne redevient effectif que sur
  // le coffre vide, comportement U18 conservé).
  await expect(page.locator('[data-first-steps]')).toHaveCount(0)
  await expect(page.locator('.dashboard__stats')).toHaveCount(0)
  await expect(page.locator('.dashboard__health')).toHaveCount(0)
  await expect(page.locator('[data-dashboard-recents]')).toContainText('GitHub')
  await expect(page.locator('[data-security-actions]')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Accueil' }).first().click()
  await expect(page.locator('[data-first-steps]')).toHaveCount(0)
  await expect(page.locator('[data-dashboard-recents]')).toBeVisible()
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

test('U19 recherche de l’accueil : la frappe bascule vers la liste filtrée', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)
  await addLogin(page, 'Forum', 'ada', 'abc123')
  await closeDialog(page)
  await openDashboard(page)

  const searchBox = page.locator('.topbar').getByRole('searchbox')
  await expect(searchBox).toBeVisible()
  await searchBox.fill('Git')
  // Même état partagé : la vue liste s’ouvre, filtrée, champ conservé.
  await expect(page.locator('.dashboard')).toHaveCount(0)
  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
  await expect(page.locator('.item-row')).toHaveCount(1)
  await expect(searchBox).toHaveValue('Git')
})

test('U19 barre latérale : types vides groupés, type affiché visible, bascule clavier', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)
  await openDashboard(page)

  const sidebar = page.locator('.sidebar')
  const toggle = sidebar.locator('[data-other-types-toggle]')
  await expect(toggle).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(sidebar.getByRole('button', { name: 'Wi-Fi' })).toBeHidden()
  await expect(sidebar.getByRole('button', { name: 'Connexions' })).toBeVisible()

  // Bascule au clavier (bouton natif, Entrée), contenu déplié.
  await toggle.focus()
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(sidebar.getByRole('button', { name: 'Wi-Fi' })).toBeVisible()

  // Activation clavier du type groupé : le bouton est extrait du groupe
  // vers la liste directe, le focus doit suivre le bouton extrait.
  const wifiButton = sidebar.getByRole('button', { name: 'Wi-Fi' })
  await wifiButton.focus()
  await expect(wifiButton).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('.topbar__heading h1')).toContainText('Wi-Fi')
  await expect(wifiButton).toBeFocused()
  // Repli : le type affiché, même vide, reste visible hors du groupe.
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  const wifi = sidebar.getByRole('button', { name: 'Wi-Fi' })
  await expect(wifi).toBeVisible()
  await expect(wifi).toHaveAttribute('aria-current', 'page')
  const group = sidebar.locator('[data-other-types-group]')
  await expect(group.getByRole('button', { name: 'Notes' })).toBeHidden()
  await expect(group.getByRole('button', { name: 'Wi-Fi' })).toHaveCount(0)
})

test('U19 palette ⌘K : chaque type est listé et ouvre sa vue, même vide', async ({ page }) => {
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)

  for (const label of ['Notes', 'Wi-Fi', 'Passkeys', 'Codes de secours']) {
    await page.keyboard.press('ControlOrMeta+k')
    const palette = page.getByRole('dialog', { name: 'Palette de commandes' })
    await expect(palette).toBeVisible()
    await palette.getByLabel('Rechercher un élément ou une action').fill(label)
    await palette.getByRole('option', { name: label }).click()
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toHaveCount(0)
    await expect(page.locator('.topbar__heading h1')).toContainText(label)
    await page
      .locator('.sidebar')
      .getByRole('button', { name: 'Tous les éléments' })
      .click()
  }
})

test('U19 390 px : accueil rempli sans débordement, onglet central seul bouton de création', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123')
  await closeDialog(page)
  await page.getByRole('button', { name: 'Accueil' }).first().click()
  await expect(page.locator('.dashboard')).toBeVisible()

  await expect(page.locator('.topbar').getByRole('searchbox')).toBeVisible()
  await expect(page.locator('[data-dashboard-recents]')).toContainText('GitHub')
  await expect(page.locator('[data-security-actions]')).toBeVisible()
  await expect(page.locator('.dashboard__quick-actions')).toHaveCount(0)
  await expect(page.locator('.mobile-tab-create')).toBeVisible()

  // Même contrôle vertical qu’à 375 px : accueil rempli sans défilement
  // de page, bloc sécurité entièrement dans la fenêtre (bas ≤ 844 mesuré).
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerWidth,
    innerHeight,
  }))
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth)
  expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight)
  const securityBox = await page.locator('[data-security-actions]').boundingBox()
  expect(securityBox).not.toBeNull()
  if (securityBox) {
    expect(securityBox.y + securityBox.height).toBeLessThanOrEqual(metrics.innerHeight)
  }

  // La recherche mobile bascule aussi vers la liste filtrée.
  await page.locator('.topbar').getByRole('searchbox').fill('Git')
  await expect(page.locator('.dashboard')).toHaveCount(0)
  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
})

