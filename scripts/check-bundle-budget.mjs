#!/usr/bin/env node
/**
 * Budget de poids du premier écran (O11) — version initiale de preuve.
 *
 * Mesure les JS/CSS sous /assets/ cites par dist/index.html et echoue tant
 * qu'aucun budget n'est fixe : c'est le test rouge de O11, qui prouve
 * qu'aucun controle n'empeche l'application de grossir. Les seuils
 * (mesure actuelle + 3 %) sont fixes dans le commit suivant.
 */
import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const distIndex = new URL('../dist/index.html', import.meta.url)
if (!existsSync(distIndex)) {
  console.error("dist/index.html absent : lancer 'bun run build' d'abord.")
  process.exit(1)
}
const html = readFileSync(distIndex, 'utf8')
const allRefs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
const refs = [...new Set(allRefs.filter((r) => r.startsWith('/assets/') && (r.endsWith('.js') || r.endsWith('.css'))))]
let total = 0
let totalGzip = 0
let principal = 0
for (const ref of refs) {
  const bytes = readFileSync(new URL('../dist' + ref, import.meta.url))
  const gz = gzipSync(bytes, { level: 9 }).length
  total += bytes.length
  totalGzip += gz
  principal = Math.max(principal, bytes.length)
  console.log(ref, bytes.length, '(gzip ' + gz + ')')
}
console.log('Total premier ecran (brut) :', total)
console.log('Total premier ecran (gzip) :', totalGzip)
console.log('Plus gros JS (brut) :', principal)
console.error("Budget O11 non defini : aucun seuil ne bloque encore une regression.")
process.exit(1)
