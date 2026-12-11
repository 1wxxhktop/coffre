/**
 * Rapport de vitesse local (O11) : lancement (proxy), déverrouillage,
 * recherche et ouverture d'une fiche, pour plusieurs tailles de coffre.
 *
 * Usage :
 *   bun scripts/bench-report.ts [--sizes 100,1000,10000] [--iterations 3]
 *                               [--markdown bench-report.md] [--ci]
 *
 * Réutilise les mêmes APIs que bench-vault.ts (index de recherche,
 * analyse de sécurité) et bench-unlock.ts (création et ouverture d'un
 * fichier .coffre en mémoire, KDF volontairement réduite). Chaque mesure
 * est répétée et la médiane est rapportée : machine de développement
 * partagée, aucun seuil ne bloque dessus, y compris en CI (--ci publie
 * seulement la comparaison). Le script n'écrit que le fichier markdown
 * demandé et ne fait aucun appel réseau.
 *
 * Proxies assumés, à lire avant les chiffres :
 * - « Lancement » = démarrage du processus de mesure et import des
 *   modules, pas le lancement de l'application Tauri/WebView.
 * - « Déverrouillage » = déchiffrement complet du fichier
 *   (openVaultFileWithMasterKey) avec une KDF réduite : le coût Argon2id
 *   réel, ajouté en production, n'est pas mesuré ici.
 * - « Ouverture de fiche » = déchiffrement d'un seul élément (clé puis
 *   contenu), sans le rendu React de l'interface.
 */
import { writeFileSync } from 'node:fs'
import { arch, cpus, platform, totalmem } from 'node:os'
import {
  itemContentAad,
  itemKeyAad,
  openBytes,
  openJson,
  randomBytes,
  randomId,
  sealBytes,
  sealJson,
} from '../src/lib/crypto'
import { analyzeSecurity } from '../src/lib/security'
import { emptyDraft, type ItemContent } from '../src/lib/types'
import { buildSearchIndex, normalizeSearchText } from '../src/lib/vaultSearch'
import { createVaultFile, openVaultFileWithMasterKey } from '../src/lib/vault'

const processStartMs = Date.now() - performance.timeOrigin

function argValue(name: string): string | undefined {
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`))
  if (eq) return eq.slice(name.length + 3)
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const ciMode = process.argv.includes('--ci')
const sizes = (argValue('sizes') ?? (ciMode ? '100,1000' : '100,1000,10000'))
  .split(',')
  .map((s) => Math.max(1, Number(s.trim())))
  .filter((n) => Number.isFinite(n))
const iterations = Math.max(1, Number(argValue('iterations') ?? (ciMode ? 1 : 3)))
const markdownPath = argValue('markdown')

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

async function timedMedian(times: number, fn: () => Promise<unknown> | unknown): Promise<number> {
  const samples: number[] = []
  for (let i = 0; i < times; i += 1) {
    const start = performance.now()
    await fn()
    samples.push(performance.now() - start)
  }
  return median(samples)
}

const cpu = cpus()[0]?.model ?? 'inconnu'
const machine = `${cpu} (${arch()}), ${cpus().length} coeurs, ${(totalmem() / 1024 ** 3).toFixed(0)} Gio RAM, ${platform()}`
console.log(`Machine : ${machine}`)
console.log(`Tailles : ${sizes.join(', ')} — médiane de ${iterations} répétition(s)${ciMode ? ' (mode CI, rapport seul)' : ''}`)
console.log(`Lancement (proxy, imports inclus) : ${processStartMs.toFixed(0)} ms`)

interface SizeResult {
  count: number
  generationMs: number
  unlockMs: number
  indexMs: number
  search120Ms: number
  securityMs: number
  ficheMs: number
  opened: number
}

const results: SizeResult[] = []

for (const count of sizes) {
  const opened = await createVaultFile('benchmark password', 'Bench', {
    memoryKiB: 8_192,
    iterations: 1,
    parallelism: 1,
  })
  const vaultId = opened.vaults[0].id
  const vaultKey = opened.session.vaultKey(vaultId)
  const now = new Date().toISOString()
  const generationStart = performance.now()
  const records = []
  for (let index = 0; index < count; index += 1) {
    const draft = emptyDraft('login', vaultId)
    const content = {
      ...draft,
      title: `Compte ${index}`,
      username: `ada${index}@example.com`,
      password: `secret-${index}`,
      urls: [`https://example.com/${index}`],
      attachments: [],
      deletedAt: null,
    } as ItemContent
    const id = randomId('i')
    const itemKey = randomBytes(32)
    records.push({
      id,
      vaultId,
      key: await sealBytes(itemKey, vaultKey, itemKeyAad(vaultId, id)),
      content: await sealJson(content, itemKey, itemContentAad(vaultId, id)),
      createdAt: now,
      updatedAt: now,
    })
  }
  const generationMs = performance.now() - generationStart
  const file = { ...opened.file, items: records }
  const masterKey = opened.session.masterKey

  let lastOpened: Awaited<ReturnType<typeof openVaultFileWithMasterKey>> | null = null
  const unlockMs = await timedMedian(iterations, async () => {
    lastOpened = await openVaultFileWithMasterKey(file, masterKey)
  })
  const items = lastOpened?.items ?? []

  const indexMs = await timedMedian(iterations, () => buildSearchIndex(items))
  const searchIndex = buildSearchIndex(items)
  const queries = ['compte 42', 'ada9999', 'production', 'example.com/9999', 'introuvable', 'travail']
  const search120Ms = await timedMedian(iterations, () => {
    for (let round = 0; round < 20; round += 1) {
      const query = normalizeSearchText(queries[round % queries.length])
      for (const item of items) {
        void (searchIndex.get(item.id) ?? '').includes(query)
      }
    }
  })

  const securityStart = performance.now()
  analyzeSecurity(items)
  const securityMs = performance.now() - securityStart

  const trials = 99
  const ficheSamples: number[] = []
  for (let round = 0; round < iterations; round += 1) {
    for (let t = 0; t < trials; t += 1) {
      const record = records[t % records.length]
      const start = performance.now()
      const itemKey = await openBytes(record.key, vaultKey, itemKeyAad(vaultId, record.id))
      await openJson(record.content, itemKey, itemContentAad(vaultId, record.id))
      ficheSamples.push(performance.now() - start)
    }
  }
  const ficheMs = median(ficheSamples)

  const row: SizeResult = {
    count,
    generationMs: Math.round(generationMs),
    unlockMs: Math.round(unlockMs),
    indexMs: Math.round(indexMs),
    search120Ms: Math.round(search120Ms),
    securityMs: Math.round(securityMs),
    ficheMs: Math.round(ficheMs * 100) / 100,
    opened: items.length,
  }
  results.push(row)
  console.log(
    `${count} éléments : déverrouillage ${row.unlockMs} ms, index ${row.indexMs} ms, ` +
      `120 recherches ${row.search120Ms} ms, analyse sécu. ${row.securityMs} ms, fiche ${row.ficheMs} ms ` +
      `(génération, hors mesure : ${row.generationMs} ms, ouverts : ${row.opened})`,
  )
}

const table = [
  '| Éléments | Déverrouillage (médiane) | Index de recherche | 120 recherches | Analyse de sécurité (1er passage) | Ouverture de fiche (médiane) |',
  '| ---: | ---: | ---: | ---: | ---: | ---: |',
  ...results.map(
    (r) =>
      `| ${r.count} | ${r.unlockMs} ms | ${r.indexMs} ms | ${r.search120Ms} ms | ${r.securityMs} ms | ${r.ficheMs} ms |`,
  ),
].join('\n')

const report = [
  '## Rapport de vitesse (O11)' + (ciMode ? ' — CI, rapport seul, aucun seuil bloquant' : ''),
  '',
  `- Machine : ${machine}`,
  `- Lancement (proxy : démarrage du processus et imports) : ${processStartMs.toFixed(0)} ms`,
  `- Méthode : médiane de ${iterations} répétition(s) ; KDF réduite pour le déverrouillage (Argon2id réel non mesuré) ; fiche = déchiffrement d'un élément seul, hors rendu.`,
  '',
  table,
  '',
].join('\n')

console.log('\n' + report)
if (markdownPath) {
  writeFileSync(markdownPath, report, 'utf8')
  console.log(`Rapport écrit dans ${markdownPath}`)
}
process.exit(0)