import { expect, test } from '@playwright/test'
import {
  PASSWORD,
  addLogin,
  closeDialog,
  createVault,
  openSettings,
  showItems,
} from './helpers'

test('U12 bascule densité compacte et très grande taille, persiste, puis revient aux défauts', async ({
  page,
}) => {
  await createVault(page)
  await addLogin(page, 'GitHub U12', 'studio26@example.com', 's3cret!')

  const row = page.locator('.item-row').first()
  await expect(row).toBeVisible()
  const comfortable = await row.evaluate((el) => {
    const style = getComputedStyle(el)
    const title = el.querySelector('.item-row__title')
    return {
      paddingTop: parseFloat(style.paddingTop),
      height: el.getBoundingClientRect().height,
      titleSize: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
    }
  })
  expect(comfortable.height).toBeGreaterThanOrEqual(44)

  const settings = await openSettings(page)
  await settings.getByLabel('Densité').selectOption('compact')
  await settings.getByLabel('Taille du texte').selectOption('xlarge')

  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-density', 'compact')
  await expect(html).toHaveAttribute('data-text-size', 'xlarge')

  const compact = await row.evaluate((el) => {
    const style = getComputedStyle(el)
    const title = el.querySelector('.item-row__title')
    return {
      paddingTop: parseFloat(style.paddingTop),
      height: el.getBoundingClientRect().height,
      titleSize: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
    }
  })
  // Densité compacte : moins d'air vertical, jamais sous le minimum tactile.
  expect(compact.paddingTop).toBeLessThan(comfortable.paddingTop)
  expect(compact.height).toBeGreaterThanOrEqual(44)
  // Très grande taille : texte réellement plus grand.
  expect(compact.titleSize).toBeGreaterThan(comfortable.titleSize)

  // Aucun débordement horizontal pendant que le dialogue Réglages est
  // encore ouvert en très grande taille.
  const dialogOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(dialogOverflow).toBeLessThanOrEqual(0)

  await closeDialog(page)
  // Aucun débordement horizontal aux tailles extrêmes.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact')
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xlarge')
  await page.getByLabel('Mot de passe', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Déverrouiller' }).click()
  await showItems(page)
  await expect(page.locator('.item-row').first()).toBeVisible({ timeout: 45_000 })

  const back = await openSettings(page)
  await back.getByLabel('Densité').selectOption('comfortable')
  await back.getByLabel('Taille du texte').selectOption('standard')
  await expect(page.locator('html')).toHaveAttribute('data-density', 'comfortable')
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'standard')
})

test('U12 à 390 px : compacte + très grande taille sans débordement horizontal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await createVault(page)
  // À 390 px, le premier bouton « Réglages » du DOM est celui du tiroir
  // fermé : on vise celui de la bannière, visible.
  await page.getByRole('banner').getByRole('button', { name: 'Réglages' }).click()
  const settings = page.getByRole('dialog')
  await expect(settings.getByRole('heading', { name: 'Réglages' })).toBeVisible()
  await settings.getByRole('button', { name: 'Général', exact: true }).click()
  await settings.getByLabel('Densité').selectOption('compact')
  await settings.getByLabel('Taille du texte').selectOption('xlarge')
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact')
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xlarge')
  await closeDialog(page)
  await addLogin(page, 'GitHub U12 mobile', 'studio26@example.com', 's3cret!')
  await closeDialog(page)
  await showItems(page)

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  const rowHeight = await page
    .locator('.item-row')
    .first()
    .evaluate((el) => el.getBoundingClientRect().height)
  expect(rowHeight).toBeGreaterThanOrEqual(44)
})
