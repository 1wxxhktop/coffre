import { expect, test } from '@playwright/test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A17 — preuve initiale du manque.
 *
 * Le corpus de détection (e2e/corpus, 65 pages) ne tourne qu'en JSDOM :
 * chaque attente déclare `environments: ["jsdom"]`, aucun échantillon
 * n'est rejoué dans Chromium avec l'extension chargée, et il n'existe ni
 * pages structurelles (iframes, injection tardive, champ masqué puis
 * affiché) ni taux navigateur de référence. Ce test échoue tant que
 * l'échantillon navigateur de la fiche A17 n'existe pas ; la suite
 * complète ci-dessous le remplace dans le commit d'implémentation.
 */
test.describe('A17 — corpus navigateur (preuve du manque)', () => {
  test.skip(({ browserName }) => browserName !== 'chromium')

  test('un échantillon du corpus est rejoué dans Chromium', () => {
    const corpusDir = join(process.cwd(), 'e2e', 'corpus')
    const expectedDir = join(corpusDir, 'expected')
    const environments = readdirSync(expectedDir)
      .filter((name) => name.endsWith('.expected.json'))
      .map((name) =>
        JSON.parse(readFileSync(join(expectedDir, name), 'utf8')) as {
          environments?: string[]
        },
      )
      .flatMap((entry) => entry.environments ?? [])
    // Preuve mesurée le 13 décembre 2026 : 65 cas, tous « jsdom » seul.
    expect(environments.filter((env) => env === 'browser').length).toBeGreaterThan(0)
    expect(existsSync(join(corpusDir, 'baseline-browser.json'))).toBe(true)
    expect(existsSync(join(corpusDir, 'browser-pages'))).toBe(true)
  })
})
