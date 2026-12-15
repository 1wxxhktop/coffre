#!/usr/bin/env node
/**
 * Génère le jeu de données de la Public Suffix List embarqué par Coffre.
 *
 * Source unique autorisée : https://publicsuffix.org/list/public_suffix_list.dat
 * (en-tête du fichier — ne pas tirer la liste d'ailleurs). Licence : Mozilla
 * Public License 2.0 ; attribution dans NOTICE, section Public Suffix List.
 * Le script peut relire un fichier local avec --source, ou télécharger la
 * liste officielle lorsqu'il est lancé explicitement par un mainteneur.
 * Aucun appel réseau n'est fait par l'application : le fichier généré est
 * commité sous src/lib/ et lu localement (TypeScript et Rust).
 *
 * Utilisation :
 *   node scripts/update-public-suffix-list.mjs
 *   node scripts/update-public-suffix-list.mjs --source /tmp/public_suffix_list.dat
 *
 * La régénération est reproductible : règles triées lexicographiquement et
 * dédupliquées, en-tête daté (generatedAt = jour de génération, sourceVersion
 * et sourceCommit repris de l'en-tête de la liste officielle). Toute source
 * sans en-têtes VERSION/COMMIT ou sans les marqueurs de section officiels
 * (BEGIN/END ICANN et PRIVATE) est refusée avant toute écriture : ni défauts
 * silencieux, ni jeu tronqué écrasé en silence.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const TARGET = join(ROOT, 'src/lib/public-suffix-list.json')
const SOURCE_URL = 'https://publicsuffix.org/list/public_suffix_list.dat'
const LICENSE = 'MPL-2.0'

function parse(text) {
  let sourceVersion = null
  let sourceCommit = null
  const rules = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    const versionMatch = /^\/\/ VERSION:\s*(\S+)/.exec(line)
    if (versionMatch) sourceVersion = versionMatch[1]
    const commitMatch = /^\/\/ COMMIT:\s*(\S+)/.exec(line)
    if (commitMatch) sourceCommit = commitMatch[1]
    if (!line || line.startsWith('//')) continue
    // Règle normale, joker (*.sch.uk) ou exception (!www.ck) : aucune autre forme.
    if (!/^!?(\*\.)?[^\s*!]+$/.test(line) || line === '*' || line === '*.') {
      throw new Error('Ligne de règle invalide dans la liste source : ' + JSON.stringify(line))
    }
    rules.push(line.toLowerCase())
  }
  // Intégrité de la source (audit P22) : en-têtes officiels et marqueurs de
  // fin de sections exigés avant toute écriture — jamais de défauts silencieux.
  if (!sourceVersion || !sourceCommit) {
    throw new Error(
      'En-têtes VERSION/COMMIT absents de la liste source : génération refusée.',
    )
  }
  const sectionMarkers = [
    '// ===BEGIN ICANN DOMAINS===',
    '// ===END ICANN DOMAINS===',
    '// ===BEGIN PRIVATE DOMAINS===',
    '// ===END PRIVATE DOMAINS===',
  ]
  const trimmedLines = new Set(text.split('\n').map((line) => line.trim()))
  const missingMarkers = sectionMarkers.filter(
    (marker) => !trimmedLines.has(marker),
  )
  if (missingMarkers.length > 0) {
    throw new Error(
      'Marqueurs de section officiels manquants (' +
        missingMarkers.join(', ') +
        ') : génération refusée.',
    )
  }
  const sorted = [...new Set(rules)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  const wildcard = sorted.filter((rule) => rule.startsWith('*.')).length
  const exception = sorted.filter((rule) => rule.startsWith('!')).length
  // Garde-fou : une liste tronquée (téléchargement coupé, mauvaise source)
  // ne doit jamais écraser le jeu commité en silence.
  if (sorted.length < 9000 || wildcard === 0 || exception === 0) {
    throw new Error(
      'Liste source suspecte : ' + sorted.length + ' règles, ' + wildcard + ' jokers, ' + exception + ' exceptions. Génération refusée.',
    )
  }
  return { sourceVersion, sourceCommit, rules: sorted, wildcard, exception }
}

async function readSource() {
  const index = process.argv.indexOf('--source')
  if (index >= 0) {
    const path = process.argv[index + 1]
    if (!path) throw new Error('Chemin manquant après --source')
    return readFileSync(path, 'utf8')
  }
  const response = await fetch(SOURCE_URL, {
    headers: { 'User-Agent': 'Coffre-public-suffix-updater' },
  })
  if (!response.ok) throw new Error('Téléchargement impossible : ' + response.status)
  return response.text()
}

const text = await readSource()
const { sourceVersion, sourceCommit, rules, wildcard, exception } = parse(text)
const payload = {
  generatedAt: new Date().toISOString().slice(0, 10),
  source: SOURCE_URL,
  sourceVersion,
  sourceCommit,
  license: LICENSE,
  rules,
}
writeFileSync(TARGET, JSON.stringify(payload, null, 2) + '\n')
console.log(
  'Public Suffix List : ' + rules.length + ' règles (' + wildcard + ' jokers, ' + exception + ' exceptions), version ' + sourceVersion + ' écrite dans ' + TARGET,
)