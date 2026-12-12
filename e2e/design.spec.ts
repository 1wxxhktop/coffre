import { expect, test } from '@playwright/test'
import {
  addLogin,
  clickItemMenu,
  closeDialog,
  createVault,
  expandMoreOptions,
  newItemButton,
  openSettings,
  selectItemType,
} from './helpers'

test.describe('système de design', () => {
  test('aucun débordement horizontal ou vertical aux tailles clés', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await createVault(page)
    await addLogin(page)
    await closeDialog(page)

    for (const [width, height] of [
      [1280, 800],
      [1024, 768],
      [768, 900],
      [700, 800],
      [375, 812],
      [360, 600],
      [1280, 480],
      [375, 480],
    ] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(150)

      if (width <= 767) {
        await expect(page.locator('.search__hint')).toBeHidden()
      } else {
        await expect(page.locator('.search__hint')).toBeVisible()
      }

      const listMetrics = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: innerWidth,
        scrollHeight: document.documentElement.scrollHeight,
        innerHeight,
        bodyScrollHeight: document.body.scrollHeight,
        panes: [...document.querySelectorAll<HTMLElement>('.topbar, .content__bar, .list-pane')].map(
          (element) => ({
            name: element.className,
            scroll: element.scrollWidth,
            client: element.clientWidth,
          }),
        ),
      }))
      expect(listMetrics.scroll, `document ${width}px`).toBeLessThanOrEqual(listMetrics.inner)
      expect(listMetrics.scrollHeight, `hauteur document ${height}px`).toBeLessThanOrEqual(
        listMetrics.innerHeight,
      )
      expect(listMetrics.bodyScrollHeight, `hauteur body ${height}px`).toBeLessThanOrEqual(
        listMetrics.innerHeight,
      )
      for (const pane of listMetrics.panes) {
        expect(pane.scroll, `${pane.name} ${width}px`).toBeLessThanOrEqual(pane.client + 1)
      }

      await page.locator('.item-row').filter({ hasText: 'GitHub' }).click()
      const detailMetrics = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        inner: innerWidth,
        scrollHeight: document.documentElement.scrollHeight,
        innerHeight,
        panel: (() => {
          const element = document.querySelector<HTMLElement>('.item-panel')
          return element
            ? { scroll: element.scrollWidth, client: element.clientWidth }
            : null
        })(),
      }))
      expect(detailMetrics.scroll, `document détail ${width}px`).toBeLessThanOrEqual(
        detailMetrics.inner,
      )
      expect(
        detailMetrics.scrollHeight,
        `hauteur document détail ${height}px`,
      ).toBeLessThanOrEqual(detailMetrics.innerHeight)
      if (detailMetrics.panel) {
        expect(detailMetrics.panel.scroll, `panneau ${width}px`).toBeLessThanOrEqual(
          detailMetrics.panel.client + 1,
        )
      }
      await closeDialog(page)
    }
  })

  test('le menu mobile fermé est inerte et non focusable', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await createVault(page)

    const sidebar = page.locator('.sidebar')
    await expect(sidebar).toHaveAttribute('inert', '')
    await expect
      .poll(() => sidebar.evaluate((element) => getComputedStyle(element).visibility))
      .toBe('hidden')

    for (let index = 0; index < 12; index += 1) {
      await page.keyboard.press('Tab')
      expect(
        await page.evaluate(() => Boolean(document.activeElement?.closest('.sidebar'))),
        `tabulation ${index + 1}`,
      ).toBe(false)
    }

    await page.getByRole('button', { name: 'Ouvrir le menu' }).click()
    await expect(sidebar).not.toHaveAttribute('inert', '')
    expect(await sidebar.evaluate((element) => getComputedStyle(element).visibility)).toBe(
      'visible',
    )
    await page.keyboard.press('Escape')
    await expect(sidebar).toHaveAttribute('inert', '')
  })

  test('la vue détail mobile affiche le retour et les actions dans l’en-tête', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await createVault(page)
    const panel = await addLogin(page)

    await expect(panel.getByRole('heading', { name: 'GitHub' })).toBeVisible()
    // « Modifier » sur la ligne du titre, en icône à cette largeur.
    const primary = panel.locator('.item-panel__primary')
    await expect(primary.getByRole('button', { name: 'Modifier' })).toBeVisible()
    await expect(primary.locator('.button__label')).toBeHidden()
    // Les autres actions sur une seule ligne, en icônes.
    const actions = panel.locator('.item-panel__actions')
    await expect(actions.getByRole('button', { name: 'Copier le mot de passe' })).toBeVisible()
    const tops = await actions
      .locator(':scope > *')
      .evaluateAll((elements) =>
        elements.map((element) => Math.round(element.getBoundingClientRect().top)),
      )
    expect(new Set(tops).size).toBe(1)
    await expect(page.locator('.detail-actionbar')).toHaveCount(0)
    await expect(page.locator('.mobile-tabs')).toBeVisible()
    const topActions = page.locator('.mobile-top-actions')
    await expect(
      topActions.getByRole('button', { name: 'Générateur' }),
    ).toBeVisible()
    await expect(
      topActions.getByRole('button', { name: 'Réglages' }),
    ).toBeVisible()
    await expect(
      topActions.getByRole('button', { name: 'Sécurité du coffre' }),
    ).toBeVisible()
    const back = page.locator('.topbar__back')
    await expect(back).toHaveAttribute('aria-label', 'Retour à Tous les éléments')
    await expect(back).toContainText('Tous les éléments')
    await expect(
      page.getByRole('button', { name: 'Retour à Tous les éléments' }),
    ).toBeVisible()
    const topbarHeight = await page
      .locator('.topbar')
      .evaluate((element) => element.getBoundingClientRect().height)
    expect(topbarHeight).toBeLessThan(72)

    await back.click()
    await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
    await expect(page.locator('.mobile-tabs')).toBeVisible()
  })

  test('la barre mobile garde la même transparence sur l’accueil et la sécurité', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await createVault(page)
    const nav = page.locator('.mobile-tabs')
    const home = await nav.evaluate((element) => ({
      background: getComputedStyle(element).backgroundColor,
      backdrop: getComputedStyle(element).backdropFilter,
      radius: getComputedStyle(element).borderRadius,
    }))
    expect(home.background).toBe('rgba(255, 255, 255, 0.72)')
    expect(home.backdrop).toContain('blur(20px)')
    expect(home.radius).toBe('20px')
    // Le contenu doit défiler sous la barre : pas de bande blanche réservée.
    const mainPadding = await page
      .locator('.app-main')
      .evaluate((element) => getComputedStyle(element).paddingBottom)
    expect(mainPadding).toBe('0px')

    await page.locator('.mobile-security-badge').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    const security = await nav.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    )
    expect(security).toBe(home.background)
  })

  test('un seul onglet mobile est actif à la fois', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await createVault(page)
    await addLogin(page)
    await closeDialog(page)

    const tabs = page.locator('.mobile-tabs')
    const active = tabs.locator('.mobile-tabs__item.is-active')
    await expect(active).toHaveCount(1)
    await expect(active).toContainText('Coffre')

    await tabs.getByRole('button', { name: 'Accueil', exact: true }).click()
    await expect(active).toHaveCount(1)
    await expect(active).toContainText('Accueil')

    await tabs.getByRole('button', { name: 'Coffre', exact: true }).click()
    await expect(active).toHaveCount(1)
    await expect(active).toContainText('Coffre')

    await tabs.getByRole('button', { name: 'Favoris', exact: true }).click()
    await expect(active).toHaveCount(1)
    await expect(active).toContainText('Favoris')

    await tabs.getByRole('button', { name: 'Récents', exact: true }).click()
    await expect(active).toHaveCount(1)
    await expect(active).toContainText('Récents')

    // Les actions globales restent dans la barre haute et la navigation
    // flottante reste visible au-dessus des pages plein écran.
    const topActions = page.locator('.mobile-top-actions')
    await topActions.getByRole('button', { name: 'Sécurité du coffre' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(tabs).toBeVisible()
    await tabs.getByRole('button', { name: 'Coffre', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    await topActions.getByRole('button', { name: 'Réglages' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(tabs).toBeVisible()
    await tabs.getByRole('button', { name: 'Accueil', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('le menu du détail regroupe les actions secondaires', async ({ page }) => {
    await createVault(page)
    const panel = await addLogin(page)

    await panel.getByRole('button', { name: 'Plus d’actions' }).click()
    await expect(page.getByRole('menuitem', { name: 'Historique' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Dupliquer' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: 'Supprimer…' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menuitem', { name: 'Historique' })).toHaveCount(0)
  })

  test('U15 : copier en action principale, ouvrir le site, alias dans le menu', async ({
    page,
  }) => {
    await createVault(page)
    const panel = await addLogin(
      page,
      'GitHub',
      'studio26',
      's3cret!',
      'https://github.com/login',
    )

    // « Modifier » reste sur la ligne du titre, en style secondaire.
    const primary = panel.locator('.item-panel__primary')
    const modifier = primary.getByRole('button', { name: 'Modifier' })
    await expect(modifier).toBeVisible()
    await expect(modifier).toHaveClass(/button--secondary/)
    expect(await modifier.evaluate((el) => el.className)).not.toContain('button--primary')

    // « Copier le mot de passe » est le bouton le plus visible des actions.
    const actions = panel.locator('.item-panel__actions')
    const copier = actions.getByRole('button', { name: 'Copier le mot de passe' })
    await expect(copier).toBeVisible()
    await expect(copier).toHaveClass(/button--primary/)
    await expect(actions.getByRole('button', { name: 'Ouvrir le site' })).toBeVisible()
    await expect(actions.getByRole('button', { name: 'Alias e-mail' })).toHaveCount(0)

    await panel.getByRole('button', { name: 'Plus d’actions' }).click()
    await expect(page.getByRole('menuitem', { name: 'Alias e-mail' })).toBeVisible()
    await page.keyboard.press('Escape')
  })

  test('U15 : sans adresse, copier seul sur la ligne, sans bouton mort', async ({
    page,
  }) => {
    await createVault(page)
    const panel = await addLogin(page, 'Compte local', 'marie', 's3cret!')

    const actions = panel.locator('.item-panel__actions')
    const copier = actions.getByRole('button', { name: 'Copier le mot de passe' })
    await expect(copier).toBeVisible()
    await expect(copier).toHaveClass(/button--primary/)
    await expect(actions.getByRole('button', { name: 'Ouvrir le site' })).toHaveCount(0)
    await expect(actions.getByRole('button', { name: 'Alias e-mail' })).toHaveCount(0)
    await expect(actions.locator(':scope > .button')).toHaveCount(1)
    const centers = await actions
      .locator(':scope > *')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect()
          return rect.top + rect.height / 2
        }),
      )
    // Une seule ligne : les centres sont alignés (±1 px, sous-pixel).
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2)
  })

  test('U15 : alias e-mail atteignable au clavier par le menu « … »', async ({ page }) => {
    await createVault(page)
    const panel = await addLogin(
      page,
      'GitHub',
      'studio26',
      's3cret!',
      'https://github.com/login',
    )
    const trigger = panel.getByRole('button', { name: 'Plus d’actions' })
    const aliasItem = page.getByRole('menuitem', { name: 'Alias e-mail' })

    // Ouverture au clavier : le premier item reçoit le focus, les flèches
    // naviguent, Échap referme et rend le focus au déclencheur.
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Historique' })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(
      page.getByRole('menuitem', { name: 'Changer le mot de passe…' }),
    ).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(aliasItem).toHaveCount(0)
    await expect(trigger).toBeFocused()

    // « Alias e-mail » est avant « Supprimer… » : deux flèches haut depuis le
    // premier item (bouclage en fin de liste) y mènent, Entrée ouvre le dialogue.
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'Historique' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(page.getByRole('menuitem', { name: 'Supprimer…' })).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await expect(aliasItem).toBeFocused()
    await page.keyboard.press('Enter')

    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Alias e-mail' })).toBeVisible()
    await expect(aliasItem).toHaveCount(0)
    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('le thème clair ne change pas le sens des états', async ({ page }) => {
    await createVault(page)
    await addLogin(page, 'Compte faible', 'ada', 'abc123')
    await closeDialog(page)

    const settings = await openSettings(page)
    await settings.getByLabel('Apparence').selectOption('light')
    await page.waitForTimeout(350)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(250)

    const colors = await page.evaluate(() => {
      const active = document.querySelector<HTMLElement>('.sidebar__item.is-active')
      const score = document.querySelector<HTMLElement>('.sidebar__security')
      const root = getComputedStyle(document.documentElement)
      return {
        text1: root.getPropertyValue('--text-1').trim(),
        active: active ? getComputedStyle(active).color : null,
        tone: score?.className ?? '',
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    expect(colors.text1).toBe('#09090b')
    expect(colors.active).toBe('rgb(9, 9, 11)')
    expect(colors.tone).toContain('sidebar__security--danger')
    expect(colors.overflow).toBe(false)

    const gridDisplay = await page.evaluate(
      () => getComputedStyle(document.body, '::before').display,
    )
    expect(gridDisplay).toBe('none')
  })

  test('les flèches parcourent la liste au clavier', async ({ page }) => {
    await createVault(page)
    await addLogin(page, 'Alpha', 'ada', 'mot-de-passe-alpha')
    await closeDialog(page)
    await addLogin(page, 'Beta', 'grace', 'mot-de-passe-beta')
    await closeDialog(page)

    const rows = page.locator('.item-row')
    await rows.first().focus()
    await page.keyboard.press('ArrowDown')
    expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('Beta')
    await page.keyboard.press('ArrowUp')
    expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('Alpha')
    await page.keyboard.press('End')
    expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('Beta')
    await page.keyboard.press('Home')
    expect(await page.evaluate(() => document.activeElement?.textContent)).toContain('Alpha')
  })
})


test('crée, lit, modifie et supprime depuis le panneau de détail', async ({ page }) => {
  await createVault(page)
  const panel = await addLogin(page, 'Cycle', 'ada', 'mot-de-passe-solide-123')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await panel.getByRole('button', { name: 'Modifier' }).click()
  await panel.getByLabel('Mot de passe', { exact: true }).fill('nouveau-mot-de-passe-solide')
  await panel.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(panel.getByRole('heading', { name: 'Cycle' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await clickItemMenu(page, panel, 'Supprimer…')
  const confirm = page.getByRole('dialog')
  await expect(confirm.getByRole('heading', { name: 'Déplacer vers la corbeille ?' })).toBeVisible()
  await confirm.getByRole('button', { name: 'Mettre à la corbeille' }).click()

  await expect(page.locator('.item-panel')).toHaveCount(0)
  await expect(page.locator('.item-row')).toHaveCount(0)
})

test('remplace un mot de passe faible depuis le bandeau du détail', async ({ page }) => {
  await createVault(page)
  const panel = await addLogin(page, 'Faible', 'ada', 'abc123', 'https://github.com')
  const alert = panel.locator('.alert-banner')
  await expect(alert).toContainText('Mot de passe faible')

  await alert.getByRole('button', { name: 'Générer' }).click()
  const generator = page.getByRole('dialog')
  await expect(generator.getByRole('heading', { name: 'Générateur' })).toBeVisible()
  await generator.getByRole('button', { name: 'Utiliser' }).click()

  await expect(page.getByText('Mot de passe remplacé')).toBeVisible()
  await expect(alert).toContainText('Sans 2FA')
})

test('glisse vers la droite pour revenir à la liste sur mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await createVault(page)
  await addLogin(page)

  const pane = page.locator('.detail-pane')
  await pane.dispatchEvent('touchstart', {
    touches: [{ identifier: 1, clientX: 30, clientY: 300 }],
    changedTouches: [{ identifier: 1, clientX: 30, clientY: 300 }],
  })
  await pane.dispatchEvent('touchend', {
    touches: [],
    changedTouches: [{ identifier: 1, clientX: 200, clientY: 305 }],
  })

  await expect(page.locator('.item-row').filter({ hasText: 'GitHub' })).toBeVisible()
  await expect(page.locator('.mobile-tabs')).toBeVisible()
})

test('navigue entre les pages de réglages et revient à la liste sur mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await createVault(page)
  const settings = await openSettings(page)

  await expect(settings.getByRole('button', { name: 'Général', exact: true })).toBeVisible()
  await expect(
    settings.getByRole('button', { name: 'Verrouiller maintenant' }),
  ).toHaveCount(0)

  await settings.getByRole('button', { name: 'Sauvegarde et import', exact: true }).click()
  await expect(settings.getByRole('heading', { name: 'Sauvegarde et import' })).toBeVisible()
  await expect(settings.getByRole('button', { name: 'Exporter le coffre' })).toBeVisible()

  await settings.getByRole('button', { name: 'Toutes les sections' }).click()
  await expect(settings.getByRole('button', { name: 'Zone dangereuse', exact: true })).toBeVisible()
})

test('le menu des réglages reste sticky pendant le défilement', async ({ page }) => {
  await createVault(page)
  const settings = await openSettings(page, 'Sauvegarde et import')
  const nav = settings.locator('.settings__nav')
  const content = settings.locator('.settings__content')
  await expect(nav).toBeVisible()
  // Mesurer après l’animation d’entrée du panneau (glissement de quelques
  // pixels), sinon la position de départ est fausse et le test est instable.
  await settings.evaluate((element) =>
    Promise.all(
      element
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  )

  const before = await nav.boundingBox()
  const scrollable = await content.evaluate(
    (element) => element.scrollHeight > element.clientHeight + 4,
  )
  expect(scrollable).toBe(true)

  await content.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect
    .poll(async () => (await nav.boundingBox())?.y ?? Number.NaN)
    .toBeCloseTo(before?.y ?? 0, 0)
  await expect(nav).toBeVisible()
})

test('le contenu des réglages revient en haut au changement de section', async ({
  page,
}) => {
  await createVault(page)
  const settings = await openSettings(page, 'Sauvegarde et import')
  const content = settings.locator('.settings__content')

  await expect
    .poll(() =>
      content.evaluate(
        (element) => element.scrollHeight > element.clientHeight + 4,
      ),
    )
    .toBe(true)
  await content.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect
    .poll(() => content.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0)

  await settings.getByRole('button', { name: 'Général', exact: true }).click()
  await expect(settings.getByRole('heading', { name: 'Général' })).toBeVisible()
  await expect
    .poll(() => content.evaluate((element) => element.scrollTop))
    .toBe(0)
})

test('le panneau de détail ne déborde pas à 768 px', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 800 })
  await createVault(page)
  await addLogin(page, 'GitHub', 'ada', 'abc123!')
  await closeDialog(page)
  await page.locator('.item-row').first().click()
  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'GitHub' })).toBeVisible()
  expect(
    await panel.evaluate(
      (element) => element.scrollWidth - element.clientWidth,
    ),
  ).toBeLessThanOrEqual(1)
})

test('les actions et les champs restent dans la largeur sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await createVault(page)

  const settings = await openSettings(page, 'Sauvegarde et import')
  for (const name of [
    'Exporter le coffre',
    'Exporter en KDBX',
    'Exporter en CXF',
  ]) {
    const button = settings.getByRole('button', { name })
    const box = await button.boundingBox()
    expect(box, name).not.toBeNull()
    expect(box!.x, name).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width, name).toBeLessThanOrEqual(375)
    expect(
      await button.evaluate(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
      name,
    ).toBe(true)
  }
  await closeDialog(page)

  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Titre', { exact: true }).fill('Site mobile')
  // U16 : les champs personnalisés sont sous « Plus d'options ».
  await expandMoreOptions(dialog)
  await dialog.getByLabel('Ajouter un champ prédéfini').selectOption('IBAN')
  const field = dialog.locator('.custom-field').first()
  await expect(
    field.getByRole('button', { name: /Supprimer le champ/ }),
  ).toBeVisible()
  const overflow = await page
    .locator('.modal__body')
    .evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)

})
test('U15 : sur un compte et carte, l action principale copie le numéro de carte', async ({
  page,
}) => {
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  await selectItemType(page, 'Compte et carte')

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Titre', { exact: true }).fill('Compte courant')
  await dialog.getByLabel('Titulaire du compte').fill('Ada Lovelace')
  await dialog
    .getByLabel('IBAN', { exact: true })
    .fill('FR76 3000 6000 0112 3456 7890 189')
  await dialog.getByLabel('Titulaire de la carte').fill('Ada Lovelace')
  await dialog.getByLabel('Numéro de carte').fill('4242 4242 4242 4242')
  await dialog.getByLabel('Expiration').fill('1229')
  await dialog.getByLabel('CVC').fill('123')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()

  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'Compte courant' })).toBeVisible()
  const copier = panel
    .locator('.item-panel__actions')
    .getByRole('button', { name: 'Copier le numéro de carte' })
  await expect(copier).toBeVisible()
  await expect(copier).toHaveClass(/button--primary/)
})

test('U16 : création minimale sans défiler à 1366 × 860, titre déduit puis protégé', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 860 })
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()

  await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
  await expect(dialog.getByLabel('Titre', { exact: true })).toHaveValue('GitHub')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada@example.com')

  // Une fois tapé par l'utilisateur, le titre n'est plus écrasé par le site.
  await dialog.getByLabel('Titre', { exact: true }).fill('Mon GitHub perso')
  await dialog.getByPlaceholder('https://exemple.com').fill('https://example.com')
  await expect(dialog.getByLabel('Titre', { exact: true })).toHaveValue(
    'Mon GitHub perso',
  )

  const password = dialog.getByLabel('Mot de passe', { exact: true })
  await expect(password).toHaveValue('')
  const suggestion = dialog.getByLabel('Mot de passe proposé')
  await expect(suggestion).not.toHaveValue('')

  const bodyBox = await page.locator('.modal__body').boundingBox()
  const passwordBox = await password.boundingBox()
  expect(bodyBox).not.toBeNull()
  expect(passwordBox).not.toBeNull()
  expect(passwordBox!.y).toBeGreaterThanOrEqual(bodyBox!.y)
  expect(passwordBox!.y + passwordBox!.height).toBeLessThanOrEqual(
    bodyBox!.y + bodyBox!.height,
  )
  await expect
    .poll(() => page.locator('.modal__body').evaluate((el) => el.scrollTop))
    .toBe(0)

  const siteBox = await dialog.getByPlaceholder('https://exemple.com').boundingBox()
  const titleBox = await dialog.getByLabel('Titre', { exact: true }).boundingBox()
  const idBox = await dialog.getByLabel('Identifiant', { exact: true }).boundingBox()
  expect(siteBox!.y).toBeLessThan(titleBox!.y)
  expect(titleBox!.y).toBeLessThan(idBox!.y)
  expect(idBox!.y).toBeLessThan(passwordBox!.y)

  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(
    page.locator('.item-panel').getByRole('heading', { name: 'Mon GitHub perso' }),
  ).toBeVisible()
})

test('U16 : suggestion utilisée remplit le champ et alimente l’historique du générateur', async ({
  page,
}) => {
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada@example.com')

  const value = await dialog.getByLabel('Mot de passe proposé').inputValue()
  expect(value.length).toBeGreaterThan(8)
  await dialog
    .locator('.password-suggestion')
    .getByRole('button', { name: 'Utiliser' })
    .click()
  await expect(dialog.getByLabel('Mot de passe', { exact: true })).toHaveValue(value)

  // L'historique du générateur est alimenté avant l'enregistrement (le
  // générateur s'ouvre par-dessus la modale, sans perdre le brouillon).
  await dialog.getByRole('button', { name: 'Générer un mot de passe' }).click()
  const generator = page.locator('.generator')
  await generator.getByRole('button', { name: 'Historique', exact: true }).click()
  const historyDialog = page
    .getByRole('dialog')
    .filter({ has: page.getByRole('heading', { name: 'Historique du générateur' }) })
  await historyDialog.getByRole('button', { name: 'Afficher' }).first().click()
  await expect(historyDialog.getByText(value)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog.getByLabel('Mot de passe', { exact: true })).toHaveValue(value)

  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.locator('.item-panel').getByRole('heading', { name: 'GitHub' })).toBeVisible()
  await closeDialog(page)

  // Comme aujourd'hui, l'entrée est consommée par la création de la connexion.
  await page
    .locator('.sidebar')
    .getByRole('button', { name: 'Générateur', exact: true })
    .click()
  const generatorAfter = page.locator('.generator')
  await generatorAfter.getByRole('button', { name: 'Historique', exact: true }).click()
  await expect(page.getByText('Aucun mot de passe généré récemment.')).toBeVisible()
})

test('U16 : suggestion ignorée, l’enregistrement garde le mot de passe saisi', async ({
  page,
}) => {
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Titre', { exact: true }).fill('Mon site')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada@example.com')
  await dialog
    .getByLabel('Mot de passe', { exact: true })
    .fill('mot-de-passe-existant-123!')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()

  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'Mon site' })).toBeVisible()
  await panel.getByRole('button', { name: 'Afficher Mot de passe' }).click()
  await expect(panel.getByText('mot-de-passe-existant-123!')).toBeVisible()
})

test('U16 : modification d’un élément complet rouvre « Plus d’options » sans suggestion', async ({
  page,
}) => {
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('https://exemple.com').fill('https://github.com/login')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada@example.com')
  await dialog
    .getByLabel('Mot de passe', { exact: true })
    .fill('TresLongMotDePasseUnique!42xyz-2026')
  await expandMoreOptions(dialog)
  await dialog.getByPlaceholder('travail, perso').fill('travail, perso')
  await dialog
    .locator('.expiry-reminder')
    .getByRole('checkbox', { name: 'Rappel d’échéance' })
    .check()
  await dialog.getByPlaceholder('JBSW Y3DP EHPK 3PXP').fill('JBSW Y3DP EHPK 3PXP')
  await dialog.getByPlaceholder('Informations complémentaires…').fill('Compte principal.')
  await dialog.getByRole('button', { name: 'Ajouter un champ' }).click()
  await dialog.getByLabel('Nom du champ personnalisé').fill('Code de secours')
  await dialog.getByLabel('Valeur de Code de secours').fill('alpha bravo delta')
  await dialog.getByRole('button', { name: 'Enregistrer' }).click()

  const panel = page.locator('.item-panel')
  await expect(panel.getByRole('heading', { name: 'GitHub' })).toBeVisible()
  await panel.getByRole('button', { name: 'Modifier' }).click()

  const toggle = panel.getByRole('button', { name: 'Plus d’options' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(panel.getByLabel('Mot de passe proposé')).toHaveCount(0)
  await expect(panel.getByPlaceholder('travail, perso')).toHaveValue('travail, perso')
  await expect(panel.getByLabel('Clé TOTP (2FA)')).toHaveValue('JBSW Y3DP EHPK 3PXP')
  await expect(panel.getByPlaceholder('Informations complémentaires…')).toHaveValue(
    'Compte principal.',
  )
  await expect(panel.getByLabel('Nom du champ personnalisé')).toHaveValue('Code de secours')
  await expect(panel.getByLabel('Valeur de Code de secours')).toHaveValue('alpha bravo delta')
})

test('U16 : avec deux coffres, le coffre de destination reste visible sans déplier', async ({
  page,
}) => {
  await createVault(page)
  await page.locator('.sidebar__vault-trigger').click()
  const menu = page.getByRole('menu', { name: 'Choisir un coffre' })
  await menu.getByRole('menuitem', { name: 'Créer un coffre' }).click()
  const vaultDialog = page.getByRole('dialog')
  await vaultDialog.getByLabel('Nom du coffre').fill('Travail')
  await vaultDialog.getByRole('button', { name: 'Créer', exact: true }).click()
  await expect(vaultDialog).toBeHidden()

  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Nouvel élément' })).toBeVisible()
  const coffre = dialog.getByLabel('Coffre')
  await expect(coffre).toBeVisible()
  await expect(coffre.locator('option')).toHaveCount(2)
  await expect(
    dialog.getByRole('button', { name: 'Plus d’options' }),
  ).toHaveAttribute('aria-expanded', 'false')
})

test('U16 : une erreur dans un champ replié déplie la section et y place le focus', async ({
  page,
}) => {
  await createVault(page)
  const trigger = await newItemButton(page)
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Titre', { exact: true }).fill('GitHub')
  await dialog.getByLabel('Identifiant', { exact: true }).fill('ada@example.com')
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('abc123!')
  await expandMoreOptions(dialog)
  await dialog.getByLabel('Séquence de saisie automatique').fill('{SECRET}')
  const toggle = dialog.getByRole('button', { name: 'Plus d’options' })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await dialog.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'Jeton de saisie inconnu : SECRET' }),
  ).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(dialog.getByLabel('Séquence de saisie automatique')).toBeFocused()
})

