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
 *
 * Dates du semis : l’import CSV ignore les colonnes de dates
 * (métadonnées écartées), donc un lot est semé avec l’horloge
 * de la page décalée de trois jours (même technique que le test mobile
 * de date-groups) : deux groupes, « aujourd’hui » puis « 7 derniers
 * jours », et un en-tête intermédiaire doit réapparaître quand la
 * fenêtre défile jusqu’à la frontière des groupes.
 */
const TOTAL = 10_000

test.setTimeout(300_000)

/** Horloge de page décalable (même technique que e2e/date-groups). */
async function installerHorlogeDecalee(page: Page): Promise<void> {
  await page.addInitScript(`
    (() => {
      const RealDate = Date;
      let offset = 0;
      class FakeDate extends RealDate {
        constructor(...args) {
          if (args.length === 0) super(RealDate.now() + offset);
          else super(...args);
        }
        static now() { return RealDate.now() + offset; }
      }
      window.__CoffreRealDate = RealDate;
      window.Date = FakeDate;
      window.__setCoffreDateOffset = (ms) => { offset = ms; };
    })();
  `)
}

async function decalerHorloge(page: Page, ms: number): Promise<void> {
  await page.evaluate(
    (value) =>
      (window as unknown as { __setCoffreDateOffset: (n: number) => void }).__setCoffreDateOffset(value),
    ms,
  )
}

async function seedVault(page: Page): Promise<void> {
  await installerHorlogeDecalee(page)
  await createVault(page)
  const settings = await openSettings(page, 'Sauvegarde et import')
  // L’import plafonne à 5 000 éléments par fichier : deux lots réels.
  // Le lot daté de trois jours plus tôt (horloge décalée) est importé
  // en premier, comme dans le test mobile de date-groups : le dernier
  // import, à l’horloge réelle, recalcule les groupes sur les dates
  // effectives des éléments (sinon le mémo figerait un jour relatif
  // décalé où tout tombe dans « aujourd’hui »).
  for (const { depart, decalage } of [
    { depart: TOTAL / 2 + 1, decalage: -3 * 24 * 60 * 60 * 1000 },
    { depart: 1, decalage: 0 },
  ]) {
    await decalerHorloge(page, decalage)
    // Activité pointeur réelle : après un retour à l’horloge réelle,
    // l’auto-verrouillage comparerait sinon l’horodatage décalé de la
    // dernière activité à l’heure réelle et verrouillerait le coffre
    // avant le prochain geste.
    await page.mouse.move(320, 200)
    const lines = ['name,url,username,password,notes']
    for (let i = depart; i < depart + TOTAL / 2; i += 1) {
      lines.push(
        `Element-${String(i).padStart(5, '0')},https://example.com/${i},user${i},mot-de-passe-${i},`,
      )
    }
    const wizard = settings.locator('[data-migration-wizard]')
    // Après le premier lot, l'assistant est à l'étape rapport : l'acquitter
    // le remet à l'étape 1 pour le lot suivant.
    if ((await wizard.getAttribute('data-migration-step')) !== '1') {
      await wizard.getByRole('button', { name: 'Continuer' }).click()
      await wizard
        .getByRole('button', { name: 'J’ai supprimé le fichier exporté' })
        .click()
    }
    await wizard.getByRole('radio', { name: /CSV générique/ }).check()
    await wizard.getByRole('button', { name: 'Continuer' }).click()
    await wizard
      .locator('input[type="file"][accept*=".csv"]')
      .setInputFiles({
        name: `dix-mille-${depart}.csv`,
        mimeType: 'text/csv',
        buffer: Buffer.from(lines.join('\n')),
      })
    await wizard
      .getByRole('button', { name: 'Voir l’aperçu' })
      .click({ timeout: 60_000 })
    await wizard.getByRole('button', { name: 'Voir les doublons' }).click()
    await wizard.getByRole('button', { name: 'Continuer' }).click()
    await wizard
      .locator('.checkbox')
      .filter({ hasText: 'Je confirme' })
      .locator('input[type="checkbox"]')
      .check()
    await wizard.getByRole('button', { name: 'Importer définitivement' }).click()
    await expect(
      settings.getByText(/\d+ éléments ajoutés au coffre/),
    ).toBeVisible({ timeout: 240_000 })
  }
  await decalerHorloge(page, 0)
  // Restaurer le vrai Date pour la suite du parcours : les dates des
  // éléments et les groupes sont déjà fixés à ce stade, le reste de
  // la spec tourne à l’heure réelle.
  await page.evaluate(() => {
    const w = window as unknown as { __CoffreRealDate?: typeof Date }
    if (w.__CoffreRealDate) window.Date = w.__CoffreRealDate
  })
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

  // En-tête intermédiaire : en défilant à la frontière des deux groupes
  // (5 000 lignes « aujourd’hui » puis l’en-tête « 7 derniers jours »),
  // l’en-tête du second groupe doit réapparaître dans la fenêtre.
  await page.evaluate(() => {
    const pane = document.querySelector('.list-pane') as HTMLElement
    const list = pane.querySelector<HTMLElement>('.item-list') as HTMLElement
    const base =
      list.getBoundingClientRect().top -
      pane.getBoundingClientRect().top +
      pane.scrollTop
    // Décalage du second en-tête dans le modèle du fenêtrage :
    // en-tête (26 + 2) + 5 000 lignes (56,5 + 2), moins une marge.
    pane.scrollTop = base + 28 + 5000 * 58.5 - 300
  })
  await expect(
    page.locator('.item-group__title').filter({ hasText: /7 derniers jours/i }),
  ).toBeVisible({ timeout: 30_000 })
  await expect(ligneTitre(page, 'Element-05001')).toBeVisible({
    timeout: 30_000,
  })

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
  const positionDixMille = await ligneTitre(page, 'Element-10000').evaluate(
    (el) => {
      const item = el.closest('[role="listitem"]')
      return {
        posinset: item?.getAttribute('aria-posinset'),
        setsize: item?.getAttribute('aria-setsize'),
      }
    },
  )
  expect(positionDixMille).toEqual({ posinset: '10000', setsize: '10000' })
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

  // Taille totale exposée au lecteur d’écran : la ligne rendue porte sa
  // position dans la liste filtrée complète (10000), pas dans la fenêtre.
  const positionDeux = await ligneTitre(page, 'Element-00002').evaluate((el) => {
    const item = el.closest('[role="listitem"]')
    return {
      posinset: item?.getAttribute('aria-posinset'),
      setsize: item?.getAttribute('aria-setsize'),
    }
  })
  expect(positionDeux).toEqual({ posinset: '2', setsize: '10000' })
  // Une liste par segment rendu (l’en-tête de date reste hors liste).
  expect(await page.locator('.item-list [role="list"]').count()).toBe(1)

  // Focus perdu au démontage : la ligne focalisée (Element-00002) sort de
  // la fenêtre pendant un défilement à la molette bien au-delà de la
  // marge de survol ; le focus doit être reposé sur une ligne rendue de
  // la nouvelle fenêtre, et ArrowDown doit avancer depuis cette ligne.
  const boitePanneau = await page.locator('.list-pane').boundingBox()
  expect(boitePanneau).not.toBeNull()
  await page.mouse.move(
    boitePanneau!.x + boitePanneau!.width / 2,
    boitePanneau!.y + boitePanneau!.height / 2,
  )
  // Molette par à-coups (comme un geste réel) plutôt qu’un seul delta :
  // un unique delta de 12 000 px ne défile pas de façon fiable dans
  // Chromium headless sur une liste de 585 000 px de haut.
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.wheel(0, 2_000)
    await page.waitForTimeout(400)
  }
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null
          const texte = active?.textContent ?? ''
          // Ligne encore focalisée sur une vraie ligne, mais plus la
          // ligne de départ démontée par le défilement.
          return active?.dataset.itemId && !texte.includes('Element-00002')
            ? texte
            : ''
        }),
      { timeout: 30_000 },
    )
    .toContain('Element-')
  // Laisser l’animation de défilement se poser avant de figer le repère.
  await page.waitForTimeout(1_000)
  const focaliseApresMolette = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null
    const texte = active?.textContent ?? ''
    const numero = /Element-(\d+)/.exec(texte)?.[1]
    return {
      numero: numero ? Number(numero) : null,
      posinset: active
        ?.closest('[role="listitem"]')
        ?.getAttribute('aria-posinset'),
    }
  })
  expect(focaliseApresMolette.numero).not.toBeNull()
  expect(focaliseApresMolette.posinset).toBe(
    String(focaliseApresMolette.numero),
  )
  await page.keyboard.press('ArrowDown')
  // Poll sur dataset.itemId (pas textContent, que le corps du document
  // contient aussi quand le focus y est retombé).
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null
        return active?.dataset.itemId
          ? (active.textContent ?? '')
          : ''
      }),
    )
    .toContain(
      'Element-' + String(focaliseApresMolette.numero! + 1).padStart(5, '0'),
    )
  // Retour en haut pour la sélection qui suit (même chemin que Home).
  await page.keyboard.press('Home')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null
        return active?.dataset.itemId
          ? (active.textContent ?? '')
          : ''
      }),
    )
    .toContain('Element-00001')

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
