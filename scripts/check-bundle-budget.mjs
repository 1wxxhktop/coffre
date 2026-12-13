#!/usr/bin/env node
/**
 * Budget de poids du premier écran (O11).
 *
 * Mesure les fichiers JS/CSS sous /assets/ cités par dist/index.html
 * (script d'entrée, modulepreload et feuilles de style) et échoue si
 * l'un des seuils est dépassé. Les seuils valent la mesure du build réel
 * du 13 décembre 2026 (base df93551, PR #213) augmentée de 3 %, arrondie
 * au Ko supérieur :
 *
 *   - total premier écran brut : 1 395 409 o -> budget 1 404 Ko
 *   - total premier écran gzip :   414 062 o -> budget   417 Ko
 *   - plus gros JS brut         :   851 493 o -> budget   857 Ko
 *   - plus gros JS gzip         :   269 740 o -> budget   272 Ko
 *
 * Hausse assumée par rapport à la mesure du 11 décembre : les fonc-
 * tionnalités mergées depuis (#209 U17, #210 A09, #211 U21) et l'accueil
 * U18 (#213) ont fait grossir le premier écran au-delà de +3 %. La PR
 * #212 (U26) abaissera ensuite ces seuils sur sa propre mesure, les
 * catalogues anglais sortant du chunk principal.
 *
 * La compression est celle de cette machine (zlib niveau 9), pas celle
 * affichée par Vite : le contrôle doit être reproductible partout.
 * Les icônes, le manifeste PWA et registerSW.js ne sont pas du JS/CSS
 * applicatif et restent hors périmètre.
 *
 * Prérequis : `bun run build` d'abord (dist/ est ignoré par Git).
 * Variable de test : COFFRE_BUDGET_SCALE multiplie tous les seuils
 * (par exemple 0.5 pour prouver que le contrôle devient rouge) ;
 * elle ne sert pas en CI.
 *
 * Câblage : la CI « Qualité » appelle ce script après le build PWA,
 * car `bun run lint` y tourne avant que dist/ existe. En local :
 * `bun run build && bun run budget`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'

export const BUDGETS_KIB = {
  totalBrut: 1404,
  totalGzip: 417,
  principalBrut: 857,
  principalGzip: 272,
}

const KIB = 1024

export function firstScreenRefs(html) {
  const all = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
  return [
    ...new Set(
      all.filter(
        (r) =>
          r.startsWith('/assets/') &&
          (r.endsWith('.js') || r.endsWith('.css')),
      ),
    ),
  ]
}

export function measureFirstScreen(distDir = new URL('../dist/', import.meta.url)) {
  const indexPath = new URL('index.html', distDir)
  if (!existsSync(indexPath)) return null
  const html = readFileSync(indexPath, 'utf8')
  const files = firstScreenRefs(html).map((ref) => {
    const bytes = readFileSync(new URL('.' + ref, distDir))
    return { ref, brut: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }
  })
  const totalBrut = files.reduce((s, f) => s + f.brut, 0)
  const totalGzip = files.reduce((s, f) => s + f.gzip, 0)
  const jsFiles = files.filter((f) => f.ref.endsWith('.js'))
  const pool = jsFiles.length > 0 ? jsFiles : files
  const principal = pool.reduce((m, f) => (f.brut > m.brut ? f : m), pool[0] ?? { ref: '', brut: 0, gzip: 0 })
  return { files, totalBrut, totalGzip, principalBrut: principal.brut, principalGzip: principal.gzip, principalRef: principal.ref }
}

export function budgetsInBytes(scale = 1) {
  return {
    totalBrut: Math.floor(BUDGETS_KIB.totalBrut * KIB * scale),
    totalGzip: Math.floor(BUDGETS_KIB.totalGzip * KIB * scale),
    principalBrut: Math.floor(BUDGETS_KIB.principalBrut * KIB * scale),
    principalGzip: Math.floor(BUDGETS_KIB.principalGzip * KIB * scale),
  }
}

function main() {
  const scale = Number(process.env.COFFRE_BUDGET_SCALE ?? 1)
  if (!Number.isFinite(scale) || scale <= 0) {
    console.error('COFFRE_BUDGET_SCALE invalide : nombre positif attendu.')
    process.exit(1)
  }
  if (scale !== 1 && process.env.GITHUB_ACTIONS === 'true') {
    console.error('COFFRE_BUDGET_SCALE est interdit en CI : le budget ne se négocie pas par variable d’environnement.')
    process.exit(1)
  }
  const measured = measureFirstScreen()
  if (!measured) {
    console.error("dist/index.html absent : lancer « bun run build » d'abord.")
    process.exit(1)
  }
  for (const f of measured.files) {
    console.log(`${f.ref}  ${f.brut} o (gzip ${f.gzip} o)`)
  }
  const budgets = budgetsInBytes(scale)
  const rows = [
    ['Total premier écran (brut)', measured.totalBrut, budgets.totalBrut],
    ['Total premier écran (gzip)', measured.totalGzip, budgets.totalGzip],
    [`Plus gros JS (brut) — ${measured.principalRef}`, measured.principalBrut, budgets.principalBrut],
    [`Plus gros JS (gzip) — ${measured.principalRef}`, measured.principalGzip, budgets.principalGzip],
  ]
  let failed = false
  for (const [label, value, budget] of rows) {
    const ok = value <= budget
    if (!ok) failed = true
    console.log(`${ok ? 'OK  ' : 'KO  '} ${label} : ${value} o / budget ${budget} o`)
  }
  if (failed) {
    console.error(
      'Budget de poids dépassé (O11) : le premier écran a grossi au-delà de la mesure de référence + 3 %. ' +
        'Si la hausse est assumée, relever les seuils dans scripts/check-bundle-budget.mjs en expliquant pourquoi.',
    )
    process.exit(1)
  }
  console.log('Budget de poids respecté (O11).')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}