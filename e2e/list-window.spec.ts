import { expect, test, type Page } from '@playwright/test'
import {
  closeDialog,
  createVault,
  enableSelection,
  openSettings,
  showItems,
} from './helpers'

/**
 * U27 — la liste n’affiche que les lignes visibles (fenêtrage manuel).
 *
 * Les 10 000 éléments sont semés par un import CSV réel (même chemin
 * qu’un utilisateur), pas par 10 000 créations dans l’interface. Le
 * harnais vérifie ensuite le contrat de la fiche : moins de 100 lignes
 * dans le DOM après un défilement complet, en-têtes de date en place,
 * sélection multiple, flèches et Début/Fin, position restaurée au retour.
 */
const TOTAL = 10_000

test.setTimeout(300_000)

async function seedVault(page: Page): Promise<void> {
  await createVault(page)
  const settings = await openSettings(page, 'Sauvegarde et import')
  // L’import plafonne à 5 000 éléments par fichier : deux lots réels.
  for (const depart of [1, TOTAL / 2 + 1]) {
    const lines = ['name,url,username,password,notes']
    for (let i = depart; i < depart + TOTAL / 2; i += 1) {
      lines.push(
        `Element-${String(i).padStart(5, '0')},https://example.com/${i},user${i},mot-de-passe-${i},`,
      )
    }
    await settings
      .locator('input[type="file"][accept*=".csv"]')
      .setInputFiles({
        name: `dix-mille-${depart}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(lines.join('\n')),
      })
    const importer = settings.getByRole('button', {
      name: /Importer \d+ éléments/,
    })
    await expect(importer).toBeVisible({ timeout: 60_000 })
    await importer.click()
    await expect(
      settings.getByText(/\d+ éléments ajoutés au coffre/),
    ).toBeVisible({ timeout: 240_000 })
  }
  await closeDialog(page)
  await showItems(page)
}

/** Défile jusqu’en bas, en rechargeant par lots sur l’ancien code. */
async function scrollerEnBas(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const pane = document.querySelector('.list-pane') as HTMLElement
    let precedent = -1
    for (let i = 0; i < 400; i += 1) {
      pane.scrollTop = pane.scrollHeight
      await new Promise((resolve) => setTimeout(resolve, 120))
      if (pane.scrollTop === precedent) break
      precedent = pane.scrollTop
    }
  })
}

async function positionListe(page: Page): Promise<number> {
  return page.evaluate(
    () => (document.querySelector('.list-pane') as HTMLElement).scrollTop,
  )
}

/** Titre de la première ligne dont le centre est sous le haut du panneau. */
async function premierTitreVisible(page: Page): Promise<string> {
  return page.evaluate(() => {
    const pane = document.querySelector('.list-pane') as HTMLElement
    const haut = pane.getBoundingClientRect().top
    for (const row of document.querySelectorAll('.item-row')) {
      const rect = row.getBoundingClientRect()
      if (rect.top + rect.height / 2 > haut) {
        return row.textContent ?? ''
      }
    }
    return ''
  })
}

function ligneTitre(page: Page, titre: string) {
  return page.locator('.item-row').filter({ hasText: titre })
}

test('moins de 100 lignes dans le DOM après un défilement complet', async ({
  page,
}) => {
  await seedVault(page)

  // L’en-tête de date du groupe courant ouvre la liste.
  await expect(page.locator('.item-group__title').first()).toContainText(
    /aujourd/i,
  )
  await expect(ligneTitre(page, 'Element-00001')).toBeVisible()

  await scrollerEnBas(page)
  await expect(ligneTitre(page, 'Element-10000')).toBeVisible({
    timeout: 60_000,
  })
  const lignesApresDefilement = await page.locator('.item-row').count()
  expect(
    lignesApresDefilement,
    `lignes dans le DOM après défilement complet : ${lignesApresDefilement}`,
  ).toBeLessThan(100)

  // Flèches, Début et Fin traversent toute la liste fenêtrée. Le clic
  // pose le focus sur une ligne réellement visible (la première ligne du
  // DOM peut être dans la marge de survol, hors écran).
  await page.locator('.item-row').last().click()
  await page.keyboard.press('End')
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.textContent ?? ''),
    )
    .toContain('Element-10000')
  await expect(ligneTitre(page, 'Element-10000')).toBeVisible()
  await page.keyboard.press('ArrowUp')
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.textContent ?? ''),
    )
    .toContain('Element-09999')
  await page.keyboard.press('Home')
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.textContent ?? ''),
    )
    .toContain('Element-00001')
  await page.keyboard.press('ArrowDown')
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.textContent ?? ''),
    )
    .toContain('Element-00002')
  expect(await page.locator('.item-row').count()).toBeLessThan(100)

  // Sélection multiple sur des lignes venues de fenêtres différentes.
  await enableSelection(page)
  await ligneTitre(page, 'Element-00001').click()
  await expect(ligneTitre(page, 'Element-00001')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('End')
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.textContent ?? ''),
    )
    .toContain('Element-10000')
  await ligneTitre(page, 'Element-10000').click()
  await expect(page.locator('.bulk-bar')).toContainText('2 sélectionnés')

  // La position de défilement survit à un aller-retour par le tableau de bord.
  await page.evaluate(() => {
    const pane = document.querySelector('.list-pane') as HTMLElement
    pane.scrollTop = pane.scrollHeight / 2
  })
  await page.waitForTimeout(500)
  const avant = await positionListe(page)
  const titreAvant = await premierTitreVisible(page)
  expect(avant).toBeGreaterThan(0)
  expect(titreAvant).toContain('Element-')

  await page
    .locator('.sidebar')
    .getByRole('button', { name: 'Tableau de bord' })
    .click()
  await expect(page.locator('.dashboard')).toBeVisible()
  await showItems(page)

  await expect
    .poll(async () => Math.abs((await positionListe(page)) - avant))
    .toBeLessThan(150)
  await expect
    .poll(() => premierTitreVisible(page))
    .toContain(titreAvant.slice(0, 12))
  expect(await page.locator('.item-row').count()).toBeLessThan(100)
})
