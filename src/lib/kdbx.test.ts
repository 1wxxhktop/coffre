import { describe, expect, it } from 'vitest'
import fixtureBase64 from './__fixtures__/NewDatabaseBrowser.kdbx.b64?raw'
import { KdbxError, parseKeePassDocument, parseKeePassXml, readKdbx, writeKdbx } from './kdbx'
import { MAX_ATTACHMENT_BYTES, type LoginItem, type NoteItem, type RecoveryCodesItem, type VaultItem } from './types'

const NOW = '2026-11-08T10:00:00.000Z'
const FAST_KDF = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

function login(overrides: Partial<LoginItem> = {}): LoginItem {
  return {
    id: 'i_login',
    vaultId: 'v1',
    type: 'login',
    title: 'GitHub',
    favorite: false,
    notes: 'Compte principal',
    tags: ['dev'],
    customFields: [
      { id: 'f1', label: 'Clé API', value: 'abc-123', type: 'hidden' },
    ],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: NOW,
    updatedAt: NOW,
    username: 'ada',
    password: 's3cret!',
    urls: ['https://github.com'],
    totp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP',
    ...overrides,
  }
}

function recoveryCodes(): RecoveryCodesItem {
  return {
    id: 'i_recovery',
    vaultId: 'v1',
    type: 'recovery-codes',
    title: 'Codes GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: NOW,
    updatedAt: NOW,
    codes: [
      { id: 'rc_1', code: 'AAAA-BBBB', usedAt: null },
      { id: 'rc_2', code: 'CCCC-DDDD', usedAt: '2026-11-09T10:00:00.000Z' },
    ],
  }
}

function note(overrides: Partial<NoteItem> = {}): NoteItem {
  return {
    id: 'i_note',
    vaultId: 'v1',
    type: 'note',
    title: 'Note interne',
    favorite: false,
    notes: 'Contenu de la note',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

describe('KDBX 4', () => {
  it('exporte les codes de secours dans un champ protégé', async () => {
    const bytes = await writeKdbx({
      password: 'mot de passe KDBX',
      items: [recoveryCodes()],
      vaultNames: new Map([['v1', 'Personnel']]),
      databaseName: 'Test Coffre',
      kdf: FAST_KDF,
    })
    const result = await readKdbx(bytes, 'mot de passe KDBX', 'v_import')
    const imported = result.items[0]
    expect(imported.notes).toBe('')
    expect(
      imported.customFields.find((field) => field.label === 'Codes de secours'),
    ).toMatchObject({
      type: 'hidden',
      value: expect.stringContaining('AAAA-BBBB'),
    })
  })

  it('exporte puis relit les éléments, champs protégés et TOTP', async () => {
    const bytes = await writeKdbx({
      password: 'mot de passe KDBX',
      items: [login(), note()],
      vaultNames: new Map([['v1', 'Personnel']]),
      databaseName: 'Test Coffre',
      kdf: FAST_KDF,
    })
    expect(bytes.length).toBeGreaterThan(100)

    const result = await readKdbx(bytes, 'mot de passe KDBX', 'v_import')
    expect(result.databaseName).toBe('Test Coffre')
    expect(result.items).toHaveLength(2)

    const imported = result.items[0]
    expect(imported).toMatchObject({
      type: 'login',
      title: 'GitHub',
      username: 'ada',
      password: 's3cret!',
      urls: ['https://github.com'],
      totp: 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP',
      notes: 'Compte principal',
      tags: ['Personnel', 'dev'],
    })
    expect(imported.customFields[0]).toMatchObject({
      label: 'Clé API',
      value: 'abc-123',
      type: 'hidden',
    })
    expect(result.items[1]).toMatchObject({
      type: 'note',
      title: 'Note interne',
      notes: 'Contenu de la note',
    })
  })

  it('C02 : à l’export KDBX, référence et fichier deviennent un placeholder, jamais l’id', async () => {
    const bytes = await writeKdbx({
      password: 'mot de passe KDBX',
      items: [
        login({
          customFields: [
            { id: 'f-ref', label: 'Compte lié', value: 'uuid-reference-secret-XYZ', type: 'reference' },
            { id: 'f-file', label: 'Justificatif', value: 'att-secret-XYZ', type: 'file' },
            { id: 'f-txt', label: 'Ville', value: 'Lyon', type: 'text' },
          ],
        }),
      ],
      vaultNames: new Map([['v1', 'Personnel']]),
      databaseName: 'Test Coffre',
      kdf: FAST_KDF,
    })
    const result = await readKdbx(bytes, 'mot de passe KDBX', 'v_import')
    const imported = result.items[0]
    const byLabel = (label: string) =>
      imported.customFields.find((field) => field.label === label)
    expect(byLabel('Compte lié')?.value).toBe('(valeur non exportée)')
    expect(byLabel('Justificatif')?.value).toBe('(valeur non exportée)')
    expect(byLabel('Ville')?.value).toBe('Lyon')
    expect(JSON.stringify(imported.customFields)).not.toContain('uuid-reference-secret-XYZ')
    expect(JSON.stringify(imported.customFields)).not.toContain('att-secret-XYZ')
  })

  it('lit un fichier KeePassXC réel (KDBX 4, AES-KDF)', async () => {
    const bytes = Uint8Array.from(atob(fixtureBase64.trim()), (char) =>
      char.charCodeAt(0),
    )
    const result = await readKdbx(bytes, 'a', 'v_import')
    expect(result.items.length).toBeGreaterThan(0)
    expect(result.items.some((item) => item.title === 'Sample Entry')).toBe(true)
  }, 60_000)

  it('refuse un mot de passe incorrect', async () => {
    const bytes = await writeKdbx({
      password: 'correct',
      items: [login()],
      kdf: FAST_KDF,
    })
    await expect(readKdbx(bytes, 'incorrect', 'v1')).rejects.toThrow(KdbxError)
  })

  it('accepte un fichier de clé binaire', async () => {
    const keyFile = new Uint8Array(32)
    for (let index = 0; index < keyFile.length; index += 1) keyFile[index] = index + 1
    const bytes = await writeKdbx({
      password: 'correct',
      keyFile,
      items: [login()],
      kdf: FAST_KDF,
    })
    const result = await readKdbx(bytes, 'correct', 'v1', keyFile)
    expect(result.items[0].title).toBe('GitHub')

    await expect(readKdbx(bytes, 'correct', 'v1')).rejects.toThrow(KdbxError)
  })

  it('refuse un fichier tronqué', async () => {
    const bytes = await writeKdbx({
      password: 'correct',
      items: [login()],
      kdf: FAST_KDF,
    })
    await expect(readKdbx(bytes.slice(0, 40), 'correct', 'v1')).rejects.toThrow(KdbxError)
  })

  it('refuse un fichier sans élément', async () => {
    await expect(
      writeKdbx({ password: 'correct', items: [] as VaultItem[], kdf: FAST_KDF }),
    ).rejects.toThrow(KdbxError)
  })
})



describe('régressions P14 — KDBX forgé et fichier de clé', () => {
  function forgedArgon2Header(pValue: Uint8Array, pType = 0x18): Uint8Array {
    const u32 = (n: number) => {
      const bytes = new Uint8Array(4)
      new DataView(bytes.buffer).setUint32(0, n, true)
      return bytes
    }
    const u64 = (n: bigint) => {
      const bytes = new Uint8Array(8)
      new DataView(bytes.buffer).setBigInt64(0, n, true)
      return bytes
    }
    const field = (id: number, data: Uint8Array) =>
      Uint8Array.from([id, ...u32(data.length), ...data])
    const entry = (type: number, key: string, value: Uint8Array) => {
      const keyBytes = new TextEncoder().encode(key)
      return Uint8Array.from([
        type, ...u32(keyBytes.length), ...keyBytes, ...u32(value.length), ...value,
      ])
    }
    const hexBytes = (hex: string) =>
      Uint8Array.from(hex.match(/../g)!, (h) => Number.parseInt(h, 16))
    const dictionary = Uint8Array.from([
      0, 1,
      ...entry(0x42, '$UUID', hexBytes('9e298b1956db4773b23dfc3ec6f0a1e6')),
      ...entry(0x42, 'S', new Uint8Array(16).fill(7)),
      ...entry(pType, 'P', pValue),
      ...entry(0x0d, 'M', u64(8192n)),
      ...entry(0x0d, 'I', u64(1n)),
      0,
    ])
    const parts: Uint8Array[] = [
      Uint8Array.from([0x03, 0xd9, 0xa2, 0x9a, 0x67, 0xfb, 0x4b, 0xb5]),
      u32(4 << 16),
      field(2, hexBytes('31c1f2e6bf714350be5805216afc5aff')),
      field(3, u32(0)),
      field(4, new Uint8Array(32)),
      field(7, new Uint8Array(16)),
      field(11, dictionary),
      field(0, new TextEncoder().encode('\r\n\r\n')),
    ]
    const header = new Uint8Array(parts.reduce((t, p) => t + p.length, 0))
    let offset = 0
    for (const part of parts) { header.set(part, offset); offset += part.length }
    return header
  }

  it('refuse un paramètre Argon2 non numérique ou non entier avec KdbxError', async () => {
    // P/M/I lus via Number(...) : une chaîne forgée donne NaN ou un
    // nombre non entier, ce qui rendait les comparaisons de bornes
    // fausses et laissait argon2 lever une erreur non typée.
    const enc = new TextEncoder()
    for (const forged of [enc.encode('abc'), enc.encode('1.5'), enc.encode('')]) {
      await expect(readKdbx(forgedArgon2Header(forged), 'pw', 'v1'))
        .rejects.toBeInstanceOf(KdbxError)
    }
  }, 60_000)

  it('enveloppe un fichier de clé XML profondément imbriqué en KdbxError', async () => {
    const bytes = await writeKdbx({ password: 'correct', items: [login()], kdf: FAST_KDF })
    const deep =
      '<KeyFile>' + '<a>'.repeat(20_000) + '</a>'.repeat(20_000) + '</KeyFile>'
    await expect(
      readKdbx(bytes, 'correct', 'v1', new TextEncoder().encode(deep)),
    ).rejects.toBeInstanceOf(KdbxError)
  }, 60_000)
})

describe('parseKeePassXml — bornes XML (sondes P18)', () => {
  const doc = (inner: string) =>
    `<?xml version="1.0" encoding="utf-8"?><KeePassFile><Meta><Generator>test</Generator></Meta><Root>${inner}</Root></KeePassFile>`
  it('rejette proprement une imbrication profonde', () => {
    let groups =
      '<Entry><String><Key>Title</Key><Value>profond</Value></String></Entry>'
    for (let i = 0; i < 500; i += 1) {
      groups = `<Group><Name>n${i}</Name>${groups}</Group>`
    }
    expect(() => parseKeePassXml(doc(groups), 'v1')).toThrow(KdbxError)
  })
  it('borne les expansions d’entités imbriquées (billion laughs)', () => {
    const entities = [0, 1, 2, 3, 4, 5, 6, 7, 8]
      .map((n) =>
        `<!ENTITY e${n} "${n === 0 ? '0123456789' : Array(10).fill(`&e${n - 1};`).join('')}">`,
      )
      .join('')
    const xml =
      `<?xml version="1.0"?><!DOCTYPE KeePassFile [${entities}]>` +
      '<KeePassFile><Meta><Generator>test</Generator></Meta><Root><Group><Name>r</Name>' +
      '<Entry><String><Key>Title</Key><Value>&e8;</Value></String>' +
      '<String><Key>UserName</Key><Value>ada</Value></String></Entry></Group></Root></KeePassFile>'
    const result = parseKeePassXml(xml, 'v1')
    expect(String(result.items[0]?.title ?? '').length).toBeLessThan(1000)
  })
})

describe('parseKeePassDocument — avertissement des binaires KDBX (C06)', () => {
  const docWithBinaryRef = () => ({
    KeePassFile: {
      Meta: { Generator: 'test' },
      Root: {
        Group: {
          Name: 'Racine',
          Entry: [
            {
              String: [
                { Key: 'Title', Value: 'Élément avec pièce' },
                { Key: 'UserName', Value: 'ada' },
              ],
              Binary: [{ Key: 'contrat.bin', Value: { '@_Ref': '0' } }],
            },
          ],
        },
      },
    },
  })

  it('compte un binaire au-dessus de l’ancienne limite locale de 5 Mio dans l’avertissement, sans importer la pièce', () => {
    // Avant C06, kdbx.ts doublonnait un plafond local de 5 Mio : un
    // binaire de 6 Mio n’était pas compté et disparaissait sans
    // avertissement. La constante centrale (25 Mio) le compte
    // désormais dans l’avertissement « pièce non importée ».
    const sixMio = 6 * 1024 * 1024
    expect(sixMio).toBeGreaterThan(5 * 1024 * 1024)
    expect(sixMio).toBeLessThanOrEqual(MAX_ATTACHMENT_BYTES)
    const binaries = [new Uint8Array(sixMio)]
    const result = parseKeePassDocument(docWithBinaryRef(), 'v1', null, binaries)
    expect(result.items).toHaveLength(1)
    expect(result.items[0].title).toBe('Élément avec pièce')
    expect(result.items[0].attachments).toEqual([])
    expect(result.warnings.join(' ')).toMatch(/1 pièce jointe KDBX non importée/)
    // Aucun état caché : un second passage donne le même résultat.
    const again = parseKeePassDocument(docWithBinaryRef(), 'v1', null, binaries)
    expect(again.warnings).toEqual(result.warnings)
    expect(again.items[0].attachments).toEqual([])
  })

  it('ne compte pas un binaire au-delà de la limite centrale par fichier', () => {
    const result = parseKeePassDocument(
      docWithBinaryRef(),
      'v1',
      null,
      [new Uint8Array(MAX_ATTACHMENT_BYTES + 1)],
    )
    expect(result.items).toHaveLength(1)
    expect(result.items[0].attachments).toEqual([])
    expect(result.warnings.join(' ')).not.toMatch(/pièce.*KDBX non importée/)
  })
})
