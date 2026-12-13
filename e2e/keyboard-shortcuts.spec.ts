import { expect, test } from '@playwright/test'
import { addLogin, createVault, enableSelection, expandMoreOptions } from './helpers'

/**
 * U21 — copier au clavier et aide des raccourcis.
 *
 * Touches retenues après inventaire (Cmd-K palette, Cmd-N nouvel élément,
 * Cmd-, réglages, Cmd-D dupliquer dans la fiche, n sans modificateur,
 * Échap, flèches de liste) : i identifiant, p mot de passe, t code 2FA,
 * o ouvrir le site, ? aide. Aucune ne reprend Cmd/Ctrl-C/V/X/F/K/N/O/P.
 */

async function installClipboard(page: Parameters<typeof createVault>[0]) {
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

function copied(page: Parameters<typeof createVault>[0]) {
  return page.evaluate(
    () => (window as unknown as { __copied?: string }).__copied,
  )
}

async function setCopied(page: Parameters<typeof createVault>[0], value: string) {
  await page.evaluate((v) => {
    ;(window as unknown as { __copied?: string }).__copied = v
  }, value)
}

test.describe('U21 — copier au clavier', () => {
  test('naviguer au clavier et copier identifiant, mot de passe, code 2FA, ouvrir le site', async ({
    page,
  }) => {
    await installClipboard(page)
    await createVault(page)

    const panel = await addLogin(
      page,
      'Alpha',
      'ada.alpha',
      'mot-de-passe-alpha',
      'https://example.com/alpha',
    )
    await panel.getByRole('button', { name: 'Modifier' }).click()
    await expandMoreOptions(panel)
    await panel.getByLabel('Clé TOTP (2FA)').fill('JBSW Y3DP EHPK 3PXP')
    await panel.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(panel.getByText(/^\d{3} \d{3}$/).first()).toBeVisible()

    await addLogin(page, 'Beta', 'grace.beta', 'mot-de-passe-beta')
    await page.keyboard.press('Escape')
    await expect(page.locator('.item-panel')).toHaveCount(0)

    await setCopied(page, 'sentinelle')
    const rows = page.locator('.item-row')
    await rows.first().focus()
    await page.keyboard.press('ArrowDown')
    expect(await page.evaluate(() => document.activeElement?.textContent)).toContain(
      'Beta',
    )

    await page.keyboard.press('i')
    await expect.poll(() => copied(page)).toBe('grace.beta')
    await page.keyboard.press('p')
    await expect.poll(() => copied(page)).toBe('mot-de-passe-beta')

    let popupSeen = false
    const onPopup = () => {
      popupSeen = true
    }
    page.on('popup', onPopup)
    await page.keyboard.press('t')
    await page.keyboard.press('o')
    await page.waitForTimeout(300)
    page.off('popup', onPopup)
    expect(popupSeen).toBe(false)
    expect(await copied(page)).toBe('mot-de-passe-beta')

    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('t')
    await expect.poll(() => copied(page)).toMatch(/^\d{6}$/)

    await page.keyboard.press('Enter')
    await expect(page.locator('.item-panel')).toBeVisible()
    const codeText = await page
      .locator('.item-panel')
      .getByText(/^\d{3} \d{3}$/)
      .first()
      .textContent()
    if (codeText?.replace(/\s/g, '') !== (await copied(page))) {
      await page.keyboard.press('t')
      const copiedNow = await copied(page)
      await expect
        .poll(async () =>
          (
            await page
              .locator('.item-panel')
              .getByText(/^\d{3} \d{3}$/)
              .first()
              .textContent()
          )?.replace(/\s/g, ''),
        )
        .toBe(copiedNow)
    }

    const popupPromise = page.waitForEvent('popup', { timeout: 10_000 })
    await page.keyboard.press('o')
    const popup = await popupPromise
    await popup.waitForURL(/example\.com\/alpha/, { timeout: 10_000 })
    expect(popup.url()).toContain('example.com/alpha')
    await popup.close()

    const openPanel = page.locator('.item-panel')
    const copyPassword = openPanel.getByRole('button', {
      name: 'Copier le mot de passe',
    })
    await expect(copyPassword.locator('kbd')).toHaveText('p')
    await expect(copyPassword).toHaveAttribute('title', /\(p\)/)
    const openSite = openPanel.getByRole('button', { name: 'Ouvrir le site' })
    await expect(openSite.locator('kbd')).toHaveText('o')
    await expect(openSite).toHaveAttribute('title', /\(o\)/)
    await expect(
      openPanel.getByRole('button', { name: 'Copier Identifiant' }),
    ).toHaveAttribute('title', /\(i\)/)
    await expect(
      openPanel.getByRole('button', { name: 'Copier Mot de passe' }),
    ).toHaveAttribute('title', /\(p\)/)
    await expect(
      openPanel.getByRole('button', { name: 'Copier le code TOTP' }),
    ).toHaveAttribute('title', /\(t\)/)
  })

  test('? affiche l’aide avec tous les raccourcis réels', async ({ page }) => {
    await createVault(page)
    await addLogin(page, 'Alpha', 'ada.alpha', 'mot-de-passe-alpha')
    await page.keyboard.press('Escape')

    await page.keyboard.press('?')
    const help = page.getByRole('dialog', { name: 'Raccourcis clavier' })
    await expect(help).toBeVisible()

    for (const label of [
      'Ouvrir la palette de commandes',
      'Nouvel élément',
      'Ouvrir les réglages',
      'Dupliquer l’élément affiché dans le détail',
      'Copier l’identifiant',
      'Copier le mot de passe',
      'Copier le code 2FA',
      'Ouvrir le site',
      'Afficher cette aide',
      'Parcourir la liste',
      'Aller au premier ou au dernier élément',
      'Ouvrir l’élément',
      'Fermer le dialogue, le menu ou désélectionner',
      'Choisir dans la palette ou un menu',
      'Valider dans la palette',
      'Déplacer le focus dans le dialogue (la palette piège Tab sur place)',
      'Première ou dernière entrée du menu',
      'Redimensionner la colonne latérale au séparateur focalisé',
    ]) {
      await expect(help, label).toContainText(label)
    }
    const kbdTexts = (await help.locator('kbd').allTextContents()).map((text) =>
      text.trim(),
    )
    for (const key of ['i', 'p', 't', 'o', '?', 'Home', 'End', '←', '→']) {
      expect(kbdTexts, `touche ${key}`).toContain(key)
    }

    await page.keyboard.press('Escape')
    await expect(help).toHaveCount(0)
  })

  test('aucun raccourci si sélection de texte, saisie, rien de sélectionné, ou champ absent', async ({
    page,
  }) => {
    await installClipboard(page)
    await createVault(page)
    await addLogin(
      page,
      'Alpha',
      'ada.alpha',
      'mot-de-passe-alpha',
      'https://example.com/alpha',
    )
    await addLogin(page, 'Beta', 'grace.beta', 'mot-de-passe-beta')
    await page.keyboard.press('Escape')
    await expect(page.locator('.item-panel')).toHaveCount(0)

    await setCopied(page, 'sentinelle')
    await page.evaluate(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
    })
    let popupSeen = false
    const onPopup = () => {
      popupSeen = true
    }
    page.on('popup', onPopup)
    for (const key of ['i', 'p', 't', 'o']) {
      await page.keyboard.press(key)
    }
    await page.waitForTimeout(300)
    page.off('popup', onPopup)
    expect(popupSeen).toBe(false)
    expect(await copied(page)).toBe('sentinelle')

    const search = page.getByLabel('Rechercher un élément')
    await search.focus()
    await page.keyboard.press('p')
    await expect(search).toHaveValue('p')
    expect(await copied(page)).toBe('sentinelle')
    await search.fill('')

    const rows = page.locator('.item-row')
    await rows.first().focus()
    await page.keyboard.press('Enter')
    const panel = page.locator('.item-panel')
    await expect(panel.getByRole('heading', { name: 'Alpha' })).toBeVisible()
    await panel.evaluate((element) => {
      const heading = element.querySelector('h2')
      const range = document.createRange()
      range.selectNodeContents(heading ?? element)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    })
    expect(
      await page.evaluate(() => window.getSelection()?.toString()),
    ).toContain('Alpha')
    await page.keyboard.press('p')
    await page.waitForTimeout(200)
    expect(await copied(page)).toBe('sentinelle')
    await page.evaluate(() => window.getSelection()?.removeAllRanges())

    await page.keyboard.press('Escape')
    await rows.nth(1).focus()
    await page.keyboard.press('t')
    await page.keyboard.press('o')
    await page.waitForTimeout(300)
    expect(await copied(page)).toBe('sentinelle')
    await page.keyboard.press('p')
    await expect.poll(() => copied(page)).toBe('mot-de-passe-beta')
  })

  test('aucun raccourci répété quand la touche est maintenue (event.repeat)', async ({
    page,
  }) => {
    await installClipboard(page)
    await createVault(page)
    await addLogin(page, 'Alpha', 'ada.alpha', 'mot-de-passe-alpha')
    const rows = page.locator('.item-row')
    await rows.first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.item-panel')).toBeVisible()
    await setCopied(page, 'sentinelle')
    await page.evaluate(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'p', repeat: true, bubbles: true }),
      )
    })
    await page.waitForTimeout(300)
    expect(await copied(page)).toBe('sentinelle')
  })

  test('aucun raccourci depuis un contenteditable sans valeur explicite', async ({ page }) => {
    await installClipboard(page)
    await createVault(page)
    await addLogin(page, 'Alpha', 'ada.alpha', 'mot-de-passe-alpha')
    const rows = page.locator('.item-row')
    await rows.first().focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.item-panel')).toBeVisible()
    await setCopied(page, 'sentinelle')
    await page.evaluate(() => {
      const zone = document.createElement('div')
      zone.setAttribute('contenteditable', '')
      document.body.appendChild(zone)
      zone.focus()
    })
    await page.keyboard.press('p')
    await page.waitForTimeout(200)
    expect(await copied(page)).toBe('sentinelle')
  })

  test('aucun raccourci menu ouvert, sélection multiple ou fiche en édition', async ({
    page,
  }) => {
    await installClipboard(page)
    await createVault(page)
    const panel = await addLogin(
      page,
      'Alpha',
      'ada.alpha',
      'mot-de-passe-alpha',
      'https://example.com/alpha',
    )
    await setCopied(page, 'sentinelle')

    await panel.getByRole('button', { name: 'Plus d’actions' }).click()
    await page.keyboard.press('i')
    await page.waitForTimeout(200)
    expect(await copied(page)).toBe('sentinelle')
    await page.keyboard.press('Escape')

    await enableSelection(page)
    await page.keyboard.press('i')
    await page.waitForTimeout(200)
    expect(await copied(page)).toBe('sentinelle')

    await panel.getByRole('button', { name: 'Modifier' }).click()
    await page.evaluate(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
    })
    await page.keyboard.press('p')
    await page.waitForTimeout(200)
    expect(await copied(page)).toBe('sentinelle')
  })
})
