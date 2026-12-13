import fc from 'fast-check'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { exportCxf, parseCxf } from './cxf'
import { detectImportFormat, ImportError, parseImport } from './import'
import { KdbxError, parseKeePassXml, readKdbx, writeKdbx } from './kdbx'
import { parse1pux } from './onePassword'
import { parseShareInput } from './shamir'
import { parseTotpUri } from './totp'
import type { LoginItem, NoteItem } from './types'

/**
 * Tests de robustesse des parseurs exposés à des fichiers ou à des liens
 * externes. Le but n’est pas de valider le format, mais de vérifier qu’aucune
 * entrée arbitraire ne provoque de crash non contrôlé ni de boucle infinie.
 */

const RUNS = 80
const TEXT_LIMIT = 240

async function readCxf(value: unknown) {
  const text =
    typeof value === 'string' ? value : (JSON.stringify(value) ?? '')
  try {
    await parseCxf(text, 'v_fuzz')
  } catch (error) {
    expect(error, 'CXF doit échouer avec ImportError').toBeInstanceOf(ImportError)
  }
}

describe('fuzzing des parseurs', () => {
  it('detectImportFormat accepte tout texte sans lever', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: TEXT_LIMIT }), (text) => {
        const format = detectImportFormat(text)
        expect(
          format === null ||
            [
              'bitwarden-json',
              'protonpass-json',
              'enpass-json',
              'dashlane-json',
              'cxf',
              '1pux',
              'keepass-xml',
              'csv',
            ].includes(format),
        ).toBe(true)
      }),
      { numRuns: RUNS },
    )
  })

  it('parseImport ne lève que des erreurs de format', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: TEXT_LIMIT }), (text) => {
        try {
          const parsed = parseImport(text, 'v_fuzz')
          expect(Array.isArray(parsed.items)).toBe(true)
        } catch (error) {
          expect(error).toBeInstanceOf(ImportError)
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('parseCxf ne lève que des erreurs de format', async () => {
    await fc.assert(
      fc.asyncProperty(fc.anything(), readCxf),
      { numRuns: RUNS },
    )
  })

  it('parseCxf résiste aux structures JSON profondes ou atypiques', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.dictionary(
          fc.string({ maxLength: 20 }),
          fc.oneof(
            fc.string({ maxLength: 40 }),
            fc.integer(),
            fc.boolean(),
            fc.constant(null),
            fc.array(fc.string({ maxLength: 20 }), { maxLength: 4 }),
          ),
          { maxKeys: 8 },
        ),
        readCxf,
      ),
      { numRuns: RUNS },
    )
  })

  it('parseTotpUri ne plante pas sur des URI arbitraires', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: TEXT_LIMIT }), (uri) => {
        try {
          const config = parseTotpUri(uri)
          expect(config.period).toBeGreaterThanOrEqual(1)
          expect(config.period).toBeLessThanOrEqual(300)
          expect(config.digits).toBeGreaterThanOrEqual(6)
          expect(config.digits).toBeLessThanOrEqual(8)
        } catch (error) {
          expect(error).toBeInstanceOf(Error)
          expect(String((error as Error).message).length).toBeGreaterThan(0)
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('parseShareInput ne plante pas sur des parts arbitraires', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: TEXT_LIMIT }), (part) => {
        try {
          expect(parseShareInput(part)).toBeInstanceOf(Uint8Array)
        } catch (error) {
          expect(error).toBeInstanceOf(Error)
          expect(String((error as Error).message).length).toBeGreaterThan(0)
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('readKdbx refuse les octets arbitraires avec KdbxError', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ maxLength: 512 }),
        async (bytes) => {
          try {
            await readKdbx(bytes, 'mot de passe', 'v_fuzz')
          } catch (error) {
            expect(error).toBeInstanceOf(KdbxError)
          }
        },
      ),
      { numRuns: 30 },
    )
  })
})

/* ------------------------------------------------------------------ */
/* P14 — corpus déterministe de fichiers VALIDES mutés                 */
/*                                                                    */
/* Les tests fast-check ci-dessus envoient des données presque        */
/* toujours rejetées dès l'en-tête. Ici, chaque entrée part d'un      */
/* fichier KDBX, CXF, .1pux ou XML KeePass valide, puis est abîmée    */
/* (flips, troncatures, tailles déclarées mensongères, échanges de    */
/* champs) pour atteindre le cœur des lecteurs. Oracle : réussite     */
/* éventuelle, sinon uniquement les erreurs typées des parseurs       */
/* (KdbxError / ImportError) — jamais de RangeError, TypeError ou     */
/* DOMException qui s'échappe, ni de boucle sans fin. Corpus seedé,   */
/* itérations et tailles plafonnés ; les compteurs ci-dessous         */
/* prouvent que les mutations atteignent bien les cœurs.              */
/* ------------------------------------------------------------------ */

const NOW_P14 = '2026-11-08T10:00:00.000Z'
const KDBX_PASSWORD = 'mot de passe fuzz P14'
const FAST_KDF_P14 = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }
/** Plafonds du corpus : taille d'entrée et durée mesurée en CI. */
const MAX_MUTATED_BYTES = 256 * 1024
const CORPUS_BUDGET_MS = 60_000

/** RNG seedé (mulberry32) : corpus reproductible d'une exécution à l'autre. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function fuzzLogin(): LoginItem {
  return {
    id: 'i_login', vaultId: 'v1', type: 'login', title: 'GitHub',
    favorite: false, notes: 'Compte principal', tags: ['dev'],
    customFields: [{ id: 'f1', label: 'Clé API', value: 'abc-123', type: 'hidden' }],
    attachments: [], deletedAt: null, expiresAt: '',
    createdAt: NOW_P14, updatedAt: NOW_P14,
    username: 'ada', password: 's3cret!', urls: ['https://github.com'],
    totp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP',
  }
}

function fuzzNote(): NoteItem {
  return {
    id: 'i_note', vaultId: 'v1', type: 'note', title: 'Note interne',
    favorite: false, notes: 'Contenu de la note', tags: [],
    customFields: [], attachments: [], deletedAt: null, expiresAt: '',
    createdAt: NOW_P14, updatedAt: NOW_P14,
  }
}

async function validKdbxBytes(): Promise<Uint8Array> {
  return writeKdbx({
    password: KDBX_PASSWORD,
    items: [fuzzLogin(), fuzzNote()],
    vaultNames: new Map([['v1', 'Personnel']]),
    databaseName: 'Fuzz P14',
    kdf: FAST_KDF_P14,
  })
}

function validCxfText(): string {
  return exportCxf([fuzzLogin(), fuzzNote()], {
    timestamp: 1_700_000_000,
    email: 'ada@example.com',
  }).json
}

function valid1puxData(): Record<string, unknown> {
  return {
    accounts: [
      {
        attrs: { name: 'Compte' },
        vaults: [
          {
            attrs: { name: 'Privé' },
            items: [
              {
                uuid: 'login', favIndex: 1, state: 'active', categoryUuid: '001',
                overview: { title: 'GitHub', url: 'https://github.com', tags: ['travail'] },
                details: {
                  loginFields: [
                    { value: 'ada', designation: 'username' },
                    { value: 's3cret!', designation: 'password' },
                  ],
                  notesPlain: 'Compte principal',
                  sections: [
                    {
                      title: 'Fichiers',
                      fields: [
                        {
                          title: 'Reçu',
                          value: { file: { documentId: 'doc1', fileName: 'recu.txt', decryptedSize: 5 } },
                        },
                      ],
                    },
                  ],
                },
              },
              {
                uuid: 'note', favIndex: 0, state: 'active', categoryUuid: '003',
                overview: { title: 'Note interne' },
                details: { notesPlain: 'Contenu de la note' },
              },
            ],
          },
        ],
      },
    ],
  }
}

function zip1pux(data: unknown): Uint8Array {
  return zipSync({
    'export.attributes': strToU8(JSON.stringify({ version: 3, description: '1Password Unencrypted Export' })),
    'export.data': strToU8(JSON.stringify(data)),
    'files/doc1__recu.txt': strToU8('hello'),
  })
}

const VALID_XML_P14 =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<KeePassFile><Meta><Generator>fuzz</Generator><DatabaseName>P14</DatabaseName></Meta>' +
  '<Root><Group><Name>Racine</Name>' +
  '<Entry><String><Key>Title</Key><Value>GitHub</Value></String>' +
  '<String><Key>UserName</Key><Value>ada</Value></String>' +
  '<String><Key>Password</Key><Value>s3cret!</Value></String>' +
  '<String><Key>URL</Key><Value>https://github.com</Value></String></Entry>' +
  '<Entry><String><Key>Title</Key><Value>Note interne</Value></String>' +
  '<String><Key>Notes</Key><Value>Contenu de la note</Value></String></Entry>' +
  '</Group></Root></KeePassFile>'

interface CorpusCounters {
  accepted: number
  acceptedWithItems: number
  typedErrors: number
  /** Mutations rejetées après l'en-tête (preuve d'atteinte du cœur). */
  beyondHeader: number
}

function newCounters(): CorpusCounters {
  return { accepted: 0, acceptedWithItems: 0, typedErrors: 0, beyondHeader: 0 }
}

const corpusDurations: Array<{ name: string; ms: number }> = []

/** Flips d'octets, troncature, taille déclarée mensongère ou échange de tranche. */
function mutateBytes(bytes: Uint8Array, rng: () => number): Uint8Array {
  const mutated = bytes.slice()
  const mode = rng()
  if (mode < 0.5) {
    const flips = 1 + Math.floor(rng() * 3)
    for (let i = 0; i < flips; i += 1) {
      const pos = Math.floor(rng() * mutated.length)
      mutated[pos] ^= 1 + Math.floor(rng() * 255)
    }
    return mutated
  }
  if (mode < 0.7) {
    return mutated.slice(0, Math.floor(rng() * mutated.length))
  }
  if (mode < 0.85) {
    const pos = Math.floor(rng() * Math.max(1, mutated.length - 4))
    mutated[pos] = 0xff
    mutated[pos + 1] = 0xff
    mutated[pos + 2] = 0xff
    mutated[pos + 3] = 0x7f
    return mutated
  }
  const from = Math.floor(rng() * mutated.length)
  const width = 1 + Math.floor(rng() * 64)
  const slice = mutated.slice(from, from + width)
  const to = Math.floor(rng() * mutated.length)
  for (let i = 0; i < slice.length && to + i < mutated.length; i += 1) {
    mutated[to + i] = slice[i]
  }
  return mutated
}

type JsonPath = Array<string | number>

function collectPaths(value: unknown, path: JsonPath, acc: JsonPath[]): void {
  acc.push(path)
  if (Array.isArray(value)) {
    value.forEach((entry, index) => collectPaths(entry, [...path, index], acc))
  } else if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      collectPaths(entry, [...path, key], acc)
    }
  }
}

const JUNK_VALUES: unknown[] = [
  null, 42, 1e12, -1, {}, [], ['x'], { value: 7 }, true,
  { file: { documentId: 42, fileName: null } },
  'x'.repeat(4_000),
]

/** Remplacement, suppression ou duplication d'un champ JSON choisi au hasard. */
function mutateJsonObject(root: unknown, rng: () => number): unknown {
  const doc = JSON.parse(JSON.stringify(root)) as Record<string, unknown>
  const paths: JsonPath[] = []
  collectPaths(doc, [], paths)
  const candidates = paths.filter((path) => path.length > 0)
  const path = candidates[Math.floor(rng() * candidates.length)]
  let parent: Record<string, unknown> = doc
  for (const step of path.slice(0, -1)) {
    parent = parent[String(step)] as Record<string, unknown>
  }
  const last = String(path[path.length - 1])
  const mode = rng()
  if (mode < 0.6) parent[last] = JUNK_VALUES[Math.floor(rng() * JUNK_VALUES.length)]
  else if (mode < 0.8) delete parent[last]
  else if (Array.isArray(parent[last])) parent[last] = [...parent[last], ...parent[last]]
  else parent[last] = String(parent[last] ?? '').slice(0, 2)
  return doc
}

const KDBX_BEYOND_HEADER_PREFIXES = [
  'HMAC KDBX invalide',
  'Hash d',
  "HMAC d'en-tête",
  'Bloc KDBX',
  'Flux de blocs',
  'Décompression',
  'En-tête interne',
  'Clé de flux',
]

describe('fuzzing P14 — fichiers valides mutés', () => {
  it('les graines valides se relisent (KDBX, CXF, .1pux, XML)', async () => {
    const kdbx = await readKdbx(await validKdbxBytes(), KDBX_PASSWORD, 'v_fuzz')
    expect(kdbx.items.length).toBeGreaterThan(0)
    const cxf = await parseCxf(validCxfText(), 'v_fuzz')
    expect(cxf.items.length).toBeGreaterThan(0)
    const pux = await parse1pux(zip1pux(valid1puxData()), 'v_fuzz')
    expect(pux.items.length).toBeGreaterThan(0)
    expect(parseKeePassXml(VALID_XML_P14, 'v_fuzz').items.length).toBeGreaterThan(0)
  }, 60_000)

  it('régression P14 : CXF à collections profondément imbriquées', async () => {
    // La descente dans subCollections était récursive sans borne :
    // à 10 000 niveaux, RangeError s'échappait au lieu d'ImportError.
    let nested = JSON.stringify({ title: 'feuille', items: [], subCollections: [] })
    for (let i = 0; i < 50_000; i += 1) {
      nested = '{"title":"n","items":[],"subCollections":[' + nested + ']}'
    }
    const text =
      '{"version":{"major":1,"minor":0},"exporterRpId":"x","timestamp":1,' +
      '"accounts":[{"id":"a","collections":[' + nested + '],' +
      '"items":[{"id":"i1","title":"T","credentials":[{"type":"note","content":{"value":"hello"}}]}]}]}'
    const parsed = await parseCxf(text, 'v_fuzz')
    expect(parsed.items).toHaveLength(1)
  }, 60_000)

  it('régression P14 : en-tête KDBX VariantDictionary désaligné', async () => {
    // Les types 0x0c/0x0d se lisaient par vues typées, sensibles à
    // l'alignement : une entrée décalée levait RangeError (avant tout
    // contrôle d'intégrité) au lieu de KdbxError.
    const u32 = (n: number) => {
      const bytes = new Uint8Array(4)
      new DataView(bytes.buffer).setUint32(0, n, true)
      return bytes
    }
    const field = (id: number, data: Uint8Array) =>
      Uint8Array.from([id, ...u32(data.length), ...data])
    const entry = (type: number, key: string, value: Uint8Array) => {
      const keyBytes = new TextEncoder().encode(key)
      return Uint8Array.from([type, ...u32(keyBytes.length), ...keyBytes, ...u32(value.length), ...value])
    }
    const dictionary = Uint8Array.from([
      0, 1,
      ...entry(0x42, 'X', new Uint8Array([1, 2, 3])),
      ...entry(0x0c, 'P', u32(1)),
      ...entry(0x0d, 'M', Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0])),
      0,
    ])
    const parts: Uint8Array[] = [
      Uint8Array.from([0x03, 0xd9, 0xa2, 0x9a, 0x67, 0xfb, 0x4b, 0xb5]),
      u32(4 << 16),
      field(2, Uint8Array.from('31c1f2e6bf714350be5805216afc5aff'.match(/../g)!, (h) => parseInt(h, 16))),
      field(3, u32(0)),
      field(4, new Uint8Array(32)),
      field(7, new Uint8Array(16)),
      field(11, dictionary),
      field(0, new TextEncoder().encode('\r\n\r\n')),
    ]
    const header = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
    let offset = 0
    for (const part of parts) {
      header.set(part, offset)
      offset += part.length
    }
    await expect(readKdbx(header, KDBX_PASSWORD, 'v_fuzz')).rejects.toBeInstanceOf(KdbxError)
  }, 60_000)

  it('KDBX valide muté : jamais que KdbxError, rejet post-en-tête', async () => {
    const started = Date.now()
    const seed = await validKdbxBytes()
    expect(seed.length).toBeLessThan(MAX_MUTATED_BYTES)
    const rng = mulberry32(0x9_14_01)
    const counters = newCounters()
    for (let iteration = 0; iteration < 160; iteration += 1) {
      const mutated = mutateBytes(seed, rng)
      expect(mutated.length).toBeLessThanOrEqual(MAX_MUTATED_BYTES)
      try {
        const result = await readKdbx(mutated, KDBX_PASSWORD, 'v_fuzz')
        counters.accepted += 1
        if (result.items.length > 0) counters.acceptedWithItems += 1
      } catch (error) {
        expect(error, 'KDBX muté doit échouer avec KdbxError').toBeInstanceOf(KdbxError)
        counters.typedErrors += 1
        const message = (error as Error).message
        if (KDBX_BEYOND_HEADER_PREFIXES.some((prefix) => message.startsWith(prefix))) {
          counters.beyondHeader += 1
        }
      }
    }
    // Le HMAC d'en-tête et de blocs rejette toute mutation sans la clé :
    // aucune mutation aveugle ne doit produire d'éléments.
    expect(counters.accepted).toBe(0)
    expect(counters.typedErrors).toBe(160)
    // Rejet post-en-tête pour la plupart. Le cœur XML n'est pas éprouvé
    // ici : il l'est séparément via parseKeePassXml (corpus XML ci-dessous).
    expect(counters.beyondHeader).toBeGreaterThanOrEqual(40)
    corpusDurations.push({ name: 'KDBX binaire (rejet post-en-tête)', ms: Date.now() - started })
  }, 120_000)

  it('CXF valide muté (texte et sémantique) : jamais que ImportError', async () => {
    const started = Date.now()
    const seedText = validCxfText()
    const seedBytes = new TextEncoder().encode(seedText)
    const rng = mulberry32(0x9_14_02)
    const counters = newCounters()
    for (let iteration = 0; iteration < 120; iteration += 1) {
      const text = new TextDecoder().decode(mutateBytes(seedBytes, rng))
      expect(text.length).toBeLessThanOrEqual(MAX_MUTATED_BYTES)
      try {
        const result = await parseCxf(text, 'v_fuzz')
        counters.accepted += 1
        if (result.items.length > 0) counters.acceptedWithItems += 1
      } catch (error) {
        expect(error, 'CXF muté doit échouer avec ImportError').toBeInstanceOf(ImportError)
        counters.typedErrors += 1
      }
    }
    const seedObject = JSON.parse(seedText) as Record<string, unknown>
    for (let iteration = 0; iteration < 200; iteration += 1) {
      const text = JSON.stringify(mutateJsonObject(seedObject, rng))
      expect(text.length).toBeLessThanOrEqual(MAX_MUTATED_BYTES)
      try {
        const result = await parseCxf(text, 'v_fuzz')
        counters.accepted += 1
        if (result.items.length > 0) counters.acceptedWithItems += 1
      } catch (error) {
        expect(error, 'CXF muté doit échouer avec ImportError').toBeInstanceOf(ImportError)
        counters.typedErrors += 1
      }
    }
    expect(counters.acceptedWithItems).toBeGreaterThanOrEqual(100)
    corpusDurations.push({ name: 'CXF', ms: Date.now() - started })
  }, 120_000)

  it('.1pux valide muté (ZIP et sémantique) : jamais que ImportError', async () => {
    const started = Date.now()
    const seed = zip1pux(valid1puxData())
    const rng = mulberry32(0x9_14_03)
    const counters = newCounters()
    for (let iteration = 0; iteration < 160; iteration += 1) {
      const mutated = mutateBytes(seed, rng)
      expect(mutated.length).toBeLessThanOrEqual(MAX_MUTATED_BYTES)
      try {
        const result = await parse1pux(mutated, 'v_fuzz')
        counters.accepted += 1
        if (result.items.length > 0) counters.acceptedWithItems += 1
      } catch (error) {
        expect(error, '.1pux muté doit échouer avec ImportError').toBeInstanceOf(ImportError)
        counters.typedErrors += 1
      }
    }
    for (let iteration = 0; iteration < 120; iteration += 1) {
      const mutated = zip1pux(mutateJsonObject(valid1puxData(), rng))
      expect(mutated.length).toBeLessThanOrEqual(MAX_MUTATED_BYTES)
      try {
        const result = await parse1pux(mutated, 'v_fuzz')
        counters.accepted += 1
        if (result.items.length > 0) counters.acceptedWithItems += 1
      } catch (error) {
        expect(error, '.1pux muté doit échouer avec ImportError').toBeInstanceOf(ImportError)
        counters.typedErrors += 1
      }
    }
    // Flips ZIP survivants : JSON résiduel converti en éléments (cœur atteint).
    expect(counters.acceptedWithItems).toBeGreaterThanOrEqual(40)
    corpusDurations.push({ name: '.1pux', ms: Date.now() - started })
  }, 120_000)

  it('XML KeePass valide muté : jamais que KdbxError', async () => {
    const started = Date.now()
    const rng = mulberry32(0x9_14_04)
    const counters = newCounters()
    for (let iteration = 0; iteration < 160; iteration += 1) {
      const mode = rng()
      let text: string
      if (mode < 0.5) {
        const chars = VALID_XML_P14.split('')
        const pos = Math.floor(rng() * chars.length)
        chars[pos] = String.fromCharCode(chars[pos].charCodeAt(0) ^ (1 + Math.floor(rng() * 127)))
        text = chars.join('')
      } else if (mode < 0.75) {
        text = VALID_XML_P14.slice(0, Math.floor(rng() * VALID_XML_P14.length))
      } else {
        let groups = '<Entry><String><Key>Title</Key><Value>x</Value></String></Entry>'
        for (let depth = 0; depth < 2_000; depth += 1) {
          groups = '<Group><Name>n</Name>' + groups + '</Group>'
        }
        text = VALID_XML_P14.replace('</Group></Root>', groups + '</Root>')
      }
      try {
        const result = parseKeePassXml(text, 'v_fuzz')
        counters.accepted += 1
        if (result.items.length > 0) counters.acceptedWithItems += 1
      } catch (error) {
        expect(error, 'XML muté doit échouer avec KdbxError').toBeInstanceOf(KdbxError)
        counters.typedErrors += 1
      }
    }
    expect(counters.acceptedWithItems).toBeGreaterThanOrEqual(10)
    corpusDurations.push({ name: 'XML KeePass', ms: Date.now() - started })
  }, 120_000)

  it('bornes P14 : corpus complet sous 60 s', () => {
    // Ne conclut que si les quatre corpus ont tourné dans ce run :
    // un run filtré (-t) ne doit ni échouer ni conclure à tort.
    if (corpusDurations.length !== 4) return
    const total = corpusDurations.reduce((sum, entry) => sum + entry.ms, 0)
    expect(total).toBeLessThan(CORPUS_BUDGET_MS)
  })
})
