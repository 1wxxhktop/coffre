/**
 * Preuve de mesure reproductible pour U28 (analyse de sécurité découpée).
 *
 * Usage : bun scripts/bench-security.mjs
 *
 * Génère un corpus déterministe (graine fixe 42, mulberry32) de 10 000
 * connexions synthétiques réalistes, puis mesure sur des objets frais à
 * chaque exécution (copie superficielle hors chronomètre, comme après un
 * déverrouillage : le cache d’entropie WeakMap est vide) :
 * - la médiane de l’analyse synchrone (analyzeSecurity) ;
 * - la médiane de l’analyse asynchrone par tranches (analyzeSecurityAsync) ;
 * - une sonde de réactivité : délai maximum constaté entre deux
 *   setTimeout(0) enchaînés pendant une analyse asynchrone.
 *
 * Le script n’écrit rien sur le disque, ne fait aucun appel réseau et ne
 * contient aucune assertion de seuil de temps : il rapporte les chiffres de
 * la machine courante. Seule l’identité des rapports synchrone/asynchrone
 * fait échouer le processus (code de sortie 1), car c’est une propriété du
 * calcul, pas une mesure de performance.
 */

import { analyzeSecurity, analyzeSecurityAsync } from '../src/lib/security.ts'

const SEED = 42
const COUNT = 10_000
const NOW_MS = Date.parse('2026-11-08T12:00:00.000Z')
const NOW = '2026-11-08T12:00:00.000Z'
const lookup = () => null
const breachedIds = new Set()

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = mulberry32(SEED)
const randInt = (min, max) => min + Math.floor(random() * (max - min + 1))
const pick = (list) => list[Math.floor(random() * list.length)]

const STRONG_CHARS =
  'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789!@#$%&*+-_='
function strongPassword(length = randInt(18, 24)) {
  let password = ''
  for (let i = 0; i < length; i += 1) {
    password += STRONG_CHARS[Math.floor(random() * STRONG_CHARS.length)]
  }
  return password
}

const WORDS = [
  'soleil', 'lune', 'cheval', 'batterie', 'correcte', 'agrafe', 'riviere',
  'montagne', 'foret', 'ocean', 'fenetre', 'jardin', 'atelier', 'grenier',
  'village', 'horizon', 'silence', 'lumiere', 'voyage', 'mémoire',
]
const WEAK_BASES = [
  'Soleil', 'Lune', 'Bonjour', 'Paris', 'Chaton', 'Licorne',
  'Dragon', 'Travail', 'Azerty', 'Maman', 'Pomme', 'Citron', 'Bateau',
]

// Pool de mots de passe réutilisés et de bases des variantes proches.
const reusedPool = Array.from({ length: 100 }, () => strongPassword())

function passwordFor() {
  const roll = random()
  if (roll < 0.55) return strongPassword()
  if (roll < 0.7) {
    return (
      pick(WORDS) + '-' + pick(WORDS) + '-' + pick(WORDS) + '-' +
      pick(WORDS) + '-' + randInt(10, 99)
    )
  }
  if (roll < 0.85) {
    return pick(WEAK_BASES) + randInt(2019, 2026) + pick(['!', '?', '.'])
  }
  if (roll < 0.92) return pick(reusedPool)
  if (roll < 0.97) return pick(reusedPool) + pick(['-2', '!', '2026'])
  return pick(['', 'a', '123', 'abc', 'motdepasse'])
}

const items = Array.from({ length: COUNT }, (_, index) => {
  const https = random() < 0.95
  return {
    id: 'login-' + index,
    vaultId: 'vault-1',
    type: 'login',
    title: 'Compte ' + index,
    favorite: random() < 0.1,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: random() < 0.8 ? NOW : '2021-03-04T00:00:00.000Z',
    username: 'user' + index + '@exemple.fr',
    password: passwordFor(),
    urls: [
      (https ? 'https://service' : 'http://service') +
        index + '.exemple.fr/login',
    ],
    totp: random() < 0.7 ? 'otpauth://totp/Compte?secret=JBSWY3DPEHPK3PXP' : '',
  }
})

const fresh = (list) => list.map((item) => ({ ...item }))
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}
const summary = (report) =>
  JSON.stringify([
    report.total,
    report.score,
    report.affected,
    report.weakOrReusedCount,
    report.strongCount,
    report.mediumCount,
    report.issueIds,
  ])

// Warm-up JIT hors mesure (100 éléments).
analyzeSecurity(fresh(items.slice(0, 100)), NOW_MS, breachedIds, lookup)

const distinct = new Set(items.map((item) => item.password)).size
console.log(
  'Corpus : ' + items.length + ' connexions, ' + distinct +
    ' mots de passe distincts (graine ' + SEED + ').',
)

let syncReport = null
const syncTimes = []
for (let run = 0; run < 11; run += 1) {
  const freshItems = fresh(items)
  const start = performance.now()
  const report = analyzeSecurity(freshItems, NOW_MS, breachedIds, lookup)
  syncTimes.push(performance.now() - start)
  syncReport ??= report
}
console.log(
  'Synchrone : médiane ' + median(syncTimes).toFixed(1) + ' ms (' +
    Math.min(...syncTimes).toFixed(1) + '–' +
    Math.max(...syncTimes).toFixed(1) +
    ' ms, 11 exécutions à froid).',
)

let asyncReport = null
const asyncTimes = []
for (let run = 0; run < 5; run += 1) {
  const freshItems = fresh(items)
  const start = performance.now()
  const report = await analyzeSecurityAsync(
    freshItems,
    NOW_MS,
    breachedIds,
    lookup,
  )
  asyncTimes.push(performance.now() - start)
  asyncReport ??= report
}
console.log(
  'Asynchrone : médiane ' + median(asyncTimes).toFixed(1) + ' ms (' +
    Math.min(...asyncTimes).toFixed(1) + '–' +
    Math.max(...asyncTimes).toFixed(1) +
    ' ms, 5 exécutions à froid).',
)

const identical = summary(syncReport) === summary(asyncReport)
console.log(
  identical
    ? 'Identité synchrone/asynchrone : rapports identiques.'
    : 'Identité synchrone/asynchrone : ÉCART entre les rapports.',
)
if (!identical) process.exitCode = 1

let stopped = false
let maxGap = 0
let lastProbe = performance.now()
const probe = () => {
  const now = performance.now()
  maxGap = Math.max(maxGap, now - lastProbe)
  lastProbe = now
  if (!stopped) setTimeout(probe, 0)
}
probe()
await analyzeSecurityAsync(fresh(items), NOW_MS, breachedIds, lookup)
stopped = true
console.log(
  'Réactivité pendant l’analyse asynchrone : délai maximum entre deux ' +
    'setTimeout(0) = ' + maxGap.toFixed(1) + ' ms.',
)