import { argon2id } from 'hash-wasm'
import { describe, expect, it } from 'vitest'
import {
  bitwardenEncryptedKind,
  decryptBitwardenPasswordExport,
  deriveBitwardenKdfKey,
  stretchBitwardenKey,
  type BitwardenKdfConfig,
} from './bitwarden'
import { toBase64, utf8 } from './crypto'
import { ImportError, parseImport } from './import'

const VAULT_ID = 'v_test'
const EXPORT_PASSWORD = 'mot de passe d’export'

/**
 * Export Bitwarden « protégé par mot de passe » construit ici selon les
 * sources publiques (voir la PR) :
 *  - fichier : { encrypted, passwordProtected, salt, kdfType (0 PBKDF2,
 *    1 Argon2id), kdfIterations, kdfMemory, kdfParallelism,
 *    encKeyValidation_DO_NOT_EDIT, data } ;
 *  - le sel du KDF est la chaîne base64 telle quelle (non décodée), hachée
 *    en SHA-256 pour Argon2id ;
 *  - la clé KDF est étirée par HKDF-Expand (« enc » / « mac ») ;
 *  - data et la validation sont des EncString type 2 :
 *    « 2.<iv base64>|<ciphertext base64>|<mac base64> », AES-256-CBC,
 *    MAC = HMAC-SHA-256(macKey, iv || ciphertext).
 * Le constructeur ci-dessous ré-implémente l’expéditeur Bitwarden de façon
 * indépendante du lecteur testé.
 */

type TestKdf =
  | { kdfType: 0; iterations: number }
  | { kdfType: 1; iterations: number; memoryMiB: number; parallelism: number }

async function hmacKey(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return new Uint8Array(
    await crypto.subtle.sign({ name: 'HMAC' }, cryptoKey, data as BufferSource),
  )
}

async function hkdfExpand32(prk: Uint8Array, info: string): Promise<Uint8Array> {
  const message = new Uint8Array([...utf8(info), 1])
  return hmacKey(prk, message)
}

async function builderKeys(
  password: string,
  salt: string,
  kdf: TestKdf,
): Promise<{ encKey: Uint8Array; macKey: Uint8Array }> {
  let material: Uint8Array
  if (kdf.kdfType === 0) {
    const key = await crypto.subtle.importKey(
      'raw',
      utf8(password) as BufferSource,
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    )
    material = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          hash: 'SHA-256',
          salt: utf8(salt) as BufferSource,
          iterations: kdf.iterations,
        },
        key,
        256,
      ),
    )
  } else {
    const saltHash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', utf8(salt) as BufferSource),
    )
    material = await argon2id({
      password: utf8(password),
      salt: saltHash,
      memorySize: kdf.memoryMiB * 1024,
      iterations: kdf.iterations,
      parallelism: kdf.parallelism,
      hashLength: 32,
      outputType: 'binary',
    })
  }
  return {
    encKey: await hkdfExpand32(material, 'enc'),
    macKey: await hkdfExpand32(material, 'mac'),
  }
}

async function builderEncString(
  plaintext: string,
  encKey: Uint8Array,
  macKey: Uint8Array,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(16))
  const aesKey = await crypto.subtle.importKey(
    'raw',
    encKey as BufferSource,
    { name: 'AES-CBC' },
    false,
    ['encrypt'],
  )
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-CBC', iv: iv as BufferSource },
      aesKey,
      utf8(plaintext) as BufferSource,
    ),
  )
  const macData = new Uint8Array(iv.length + ciphertext.length)
  macData.set(iv)
  macData.set(ciphertext, iv.length)
  const mac = await hmacKey(macKey, macData)
  return '2.' + toBase64(iv) + '|' + toBase64(ciphertext) + '|' + toBase64(mac)
}

const CLEAR_EXPORT = {
  encrypted: false,
  folders: [{ id: 'folder-1', name: 'Travail' }],
  items: [
    {
      type: 1,
      name: 'GitHub',
      notes: 'Compte principal',
      favorite: true,
      folderId: 'folder-1',
      login: {
        username: 'studio26',
        password: 's3cret!',
        totp: 'otpauth://totp/GitHub?secret=ABC',
        uris: [{ uri: 'https://github.com' }],
      },
      fields: [{ name: 'Clé API', value: 'abc-123', type: 1 }],
      reprompt: 0,
      organizationId: null,
    },
    { type: 2, name: 'Note interne', notes: 'Contenu de la note' },
    {
      type: 3,
      name: 'Carte perso',
      card: {
        cardholderName: 'Ada Lovelace',
        number: '4242424242424242',
        expMonth: '12',
        expYear: '2028',
        code: '123',
        brand: 'Visa',
      },
    },
    {
      type: 4,
      name: 'Identité',
      identity: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        phone: '+33 1 00 00 00 00',
        address1: '1 rue de Paris',
        city: 'Paris',
        postalCode: '75001',
        country: 'France',
        birthDate: '1990-01-01',
      },
    },
  ],
}

async function buildProtectedExport(
  password: string,
  kdf: TestKdf,
  clearExport: unknown = CLEAR_EXPORT,
): Promise<string> {
  const salt = toBase64(crypto.getRandomValues(new Uint8Array(16)))
  const keys = await builderKeys(password, salt, kdf)
  const validation = '3f8a2c1e-5b6d-4a7e-9c0d-1a2b3c4d5e6f'
  const doc: Record<string, unknown> = {
    encrypted: true,
    passwordProtected: true,
    salt,
    kdfType: kdf.kdfType,
    kdfIterations: kdf.iterations,
    encKeyValidation_DO_NOT_EDIT: await builderEncString(validation, keys.encKey, keys.macKey),
    data: await builderEncString(JSON.stringify(clearExport), keys.encKey, keys.macKey),
  }
  if (kdf.kdfType === 1) {
    doc.kdfMemory = kdf.memoryMiB
    doc.kdfParallelism = kdf.parallelism
  }
  return JSON.stringify(doc, null, '  ')
}

/** Remplace un caractère base64 par un autre, en gardant un texte décodable. */
function flipBase64Char(value: string): string {
  const index = 8
  const original = value[index]
  const replacement = original === 'A' ? 'B' : 'A'
  return value.slice(0, index) + replacement + value.slice(index + 1)
}

function tamperEncStringPart(encString: string, part: number): string {
  const pipe = encString.indexOf('|')
  const head = encString.slice(0, pipe)
  const rest = encString.slice(pipe + 1).split('|')
  rest[part] = flipBase64Char(rest[part])
  return head + '|' + rest.join('|')
}

describe('vecteurs publiés du SDK Bitwarden', () => {
  // bitwarden_crypto (kdf.rs / utils.rs, tests upstream du SDK) : ces octets
  // sont la référence indépendante de la dérivation et de l’extension.
  it('PBKDF2-SHA256 (10000 itérations, sel « test_key »)', async () => {
    const config: BitwardenKdfConfig = { type: 'pbkdf2', iterations: 10_000 }
    const material = await deriveBitwardenKdfKey('67t9b5g67$%Dh89n', 'test_key', config)
    expect(Array.from(material)).toEqual([
      31, 79, 104, 226, 150, 71, 177, 90, 194, 80, 172, 209, 17, 129, 132, 81, 138, 167,
      69, 167, 254, 149, 2, 27, 39, 197, 64, 42, 22, 195, 86, 75,
    ])
  })

  it('Argon2id (4 itérations, 32 Mio, parallélisme 2, sel haché SHA-256)', async () => {
    const config: BitwardenKdfConfig = {
      type: 'argon2id',
      iterations: 4,
      memoryMiB: 32,
      parallelism: 2,
    }
    const material = await deriveBitwardenKdfKey('67t9b5g67$%Dh89n', 'test_key', config)
    expect(Array.from(material)).toEqual([
      207, 240, 225, 177, 162, 19, 163, 76, 98, 106, 179, 175, 224, 9, 17, 240, 20, 147,
      237, 47, 246, 150, 141, 184, 62, 225, 131, 242, 51, 53, 225, 242,
    ])
  })

  it('extension HKDF-Expand « enc » / « mac » de la clé PBKDF2 ci-dessus', async () => {
    const material = Uint8Array.from([
      31, 79, 104, 226, 150, 71, 177, 90, 194, 80, 172, 209, 17, 129, 132, 81, 138, 167,
      69, 167, 254, 149, 2, 27, 39, 197, 64, 42, 22, 195, 86, 75,
    ])
    const { encKey, macKey } = await stretchBitwardenKey(material)
    expect(Array.from(encKey)).toEqual([
      111, 31, 178, 45, 238, 152, 37, 114, 143, 215, 124, 83, 135, 173, 195, 23, 142,
      134, 120, 249, 61, 132, 163, 182, 113, 197, 189, 204, 188, 21, 237, 96,
    ])
    expect(Array.from(macKey)).toEqual([
      221, 127, 206, 234, 101, 27, 202, 38, 86, 52, 34, 28, 78, 28, 185, 16, 48, 61, 127,
      166, 209, 247, 194, 87, 232, 26, 48, 85, 193, 249, 179, 155,
    ])
  })
})

describe('export Bitwarden protégé par mot de passe (E06)', () => {
  it('décode puis importe les quatre types (PBKDF2)', async () => {
    const text = await buildProtectedExport(EXPORT_PASSWORD, {
      kdfType: 0,
      iterations: 100_000,
    })
    expect(bitwardenEncryptedKind(text)).toBe('password-protected')

    const clear = await decryptBitwardenPasswordExport(text, EXPORT_PASSWORD)
    const parsed = parseImport(clear, VAULT_ID)
    expect(parsed.format).toBe('bitwarden-json')
    expect(parsed.source).toBe('bitwarden')
    expect(parsed.items).toHaveLength(4)
    expect(parsed.items[0]).toMatchObject({
      type: 'login',
      title: 'GitHub',
      username: 'studio26',
      password: 's3cret!',
      urls: ['https://github.com'],
      tags: ['Travail'],
    })
    expect(parsed.items[1]).toMatchObject({ type: 'note', notes: 'Contenu de la note' })
    expect(parsed.items[2]).toMatchObject({
      type: 'card',
      number: '4242424242424242',
      expiry: '12/28',
    })
    expect(parsed.items[3]).toMatchObject({
      type: 'identity',
      firstName: 'Ada',
      email: 'ada@example.com',
    })
  })

  it('décode un export Argon2id aux paramètres minimaux publiés', async () => {
    const text = await buildProtectedExport(EXPORT_PASSWORD, {
      kdfType: 1,
      iterations: 2,
      memoryMiB: 16,
      parallelism: 1,
    })
    const clear = await decryptBitwardenPasswordExport(text, EXPORT_PASSWORD)
    expect(parseImport(clear, VAULT_ID).items).toHaveLength(4)
  })

  it('refuse un mauvais mot de passe sans produire de contenu', async () => {
    const text = await buildProtectedExport(EXPORT_PASSWORD, {
      kdfType: 0,
      iterations: 100_000,
    })
    await expect(
      decryptBitwardenPasswordExport(text, 'mauvais mot de passe'),
    ).rejects.toThrowError(ImportError)
    await expect(
      decryptBitwardenPasswordExport(text, 'mauvais mot de passe'),
    ).rejects.toThrow(/incorrect|corrompu/)
  })

  it('refuse un contenu modifié (ciphertext ou MAC altéré)', async () => {
    const text = await buildProtectedExport(EXPORT_PASSWORD, {
      kdfType: 0,
      iterations: 100_000,
    })
    const doc = JSON.parse(text) as Record<string, string>

    // Ciphertext altéré : la validation reste juste (mot de passe correct),
    // le MAC des données doit refuser le fichier.
    const alteredData = { ...doc, data: tamperEncStringPart(doc.data, 0) }
    await expect(
      decryptBitwardenPasswordExport(JSON.stringify(alteredData), EXPORT_PASSWORD),
    ).rejects.toThrow(/modifié|corrompu|MAC/)

    const alteredMac = { ...doc, data: tamperEncStringPart(doc.data, 1) }
    await expect(
      decryptBitwardenPasswordExport(JSON.stringify(alteredMac), EXPORT_PASSWORD),
    ).rejects.toThrow(/modifié|corrompu|MAC/)
  })

  it('refuse les paramètres KDF extrêmes avant toute dérivation', async () => {
    const base = JSON.parse(
      await buildProtectedExport(EXPORT_PASSWORD, { kdfType: 0, iterations: 100_000 }),
    ) as Record<string, unknown>
    const saltTooLong = toBase64(crypto.getRandomValues(new Uint8Array(64)))

    const cases: Array<[string, Record<string, unknown>]> = [
      ['PBKDF2 quasi infinie', { ...base, kdfIterations: 999_999_999 }],
      ['PBKDF2 sous le minimum Bitwarden', { ...base, kdfIterations: 100 }],
      ['PBKDF2 non entière', { ...base, kdfIterations: 100_000.5 }],
      ['sel trop long', { ...base, salt: saltTooLong }],
      ['sel absent', { ...base, salt: undefined }],
      [
        'Argon2id mémoire géante',
        { ...base, kdfType: 1, kdfIterations: 3, kdfMemory: 999_999, kdfParallelism: 4 },
      ],
      [
        'Argon2id parallélisme géant',
        { ...base, kdfType: 1, kdfIterations: 3, kdfMemory: 64, kdfParallelism: 999_999 },
      ],
      [
        'Argon2id itérations géantes',
        { ...base, kdfType: 1, kdfIterations: 999_999, kdfMemory: 64, kdfParallelism: 4 },
      ],
      [
        'Argon2id mémoire absente',
        { ...base, kdfType: 1, kdfIterations: 3, kdfParallelism: 4 },
      ],
      ['type KDF inconnu', { ...base, kdfType: 9 }],
      ['mot de passe vide', base],
    ]

    for (const [label, doc] of cases) {
      const password = label === 'mot de passe vide' ? '' : EXPORT_PASSWORD
      const start = Date.now()
      await expect(
        decryptBitwardenPasswordExport(JSON.stringify(doc), password),
      ).rejects.toThrowError(ImportError)
      // Le refus précède la dérivation : aucune KDF géante ne tourne.
      expect(Date.now() - start, label).toBeLessThan(2_000)
    }
  })

  it('refuse un export lié au compte Bitwarden avec un message clair', async () => {
    const accountExport = JSON.stringify({
      encrypted: true,
      encKeyValidation_DO_NOT_EDIT: '2.dGVzdA==|dGVzdA==|dGVzdA==',
      folders: [{ id: 'f-1', name: 'Travail' }],
      items: [{ type: 1, name: 'GitHub' }],
    })
    expect(bitwardenEncryptedKind(accountExport)).toBe('account-restricted')
    await expect(
      decryptBitwardenPasswordExport(accountExport, EXPORT_PASSWORD),
    ).rejects.toThrow(/compte Bitwarden/)
    expect(() => parseImport(accountExport, VAULT_ID)).toThrow(/compte Bitwarden/)
  })

  it('le parseur synchrone oriente l’export protégé vers le flux dédié', async () => {
    const text = await buildProtectedExport(EXPORT_PASSWORD, {
      kdfType: 0,
      iterations: 100_000,
    })
    expect(() => parseImport(text, VAULT_ID)).toThrow(/protégé par un mot de passe/)
    expect(bitwardenEncryptedKind(JSON.stringify(CLEAR_EXPORT))).toBeNull()
    expect(bitwardenEncryptedKind('pas du JSON')).toBeNull()
  })
})

describe('bitwardenEncryptedKind — marqueurs Bitwarden requis', () => {
  it('ne classe pas un JSON chiffré autre (forme Proton) comme lié au compte', () => {
    expect(
      bitwardenEncryptedKind(JSON.stringify({ encrypted: true, vaults: {} })),
    ).toBeNull()
  })
  it('classe un export protégé avec marqueurs Bitwarden', () => {
    const text = JSON.stringify({
      encrypted: true,
      passwordProtected: true,
      salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
      kdfType: 0,
      encKeyValidation_DO_NOT_EDIT: '2.x|y|z',
      data: '2.x|y|z',
    })
    expect(bitwardenEncryptedKind(text)).toBe('password-protected')
  })
  it('classe un export lié au compte avec marqueurs Bitwarden', () => {
    const text = JSON.stringify({
      encrypted: true,
      passwordProtected: false,
      encKeyValidation_DO_NOT_EDIT: '2.x|y|z',
      data: '2.x|y|z',
    })
    expect(bitwardenEncryptedKind(text)).toBe('account-restricted')
  })
})
