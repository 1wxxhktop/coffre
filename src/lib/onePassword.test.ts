import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { ImportError, type ImportedAttachment } from './import'
import { parse1pux } from './onePassword'
import { addAttachment, createItem, createVaultFile, openAttachment } from './vault'
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_TOTAL_BYTES,
  MAX_VAULT_ATTACHMENT_BYTES,
  type LoginItem,
} from './types'

function archive(data: unknown, version = 3): Uint8Array {
  return zipSync({
    'export.attributes': strToU8(JSON.stringify({ version, description: '1Password Unencrypted Export' })),
    'export.data': strToU8(JSON.stringify(data)),
  })
}

function sampleData() {
  return {
    accounts: [
      {
        attrs: { name: 'Compte' },
        vaults: [
          {
            attrs: { name: 'Privé' },
            items: [
              {
                uuid: 'login',
                favIndex: 2,
                state: 'active',
                categoryUuid: '001',
                overview: {
                  title: 'GitHub',
                  url: 'https://github.com',
                  urls: [{ url: 'https://gist.github.com' }],
                  tags: ['travail'],
                },
                details: {
                  loginFields: [
                    { value: 'studio26', designation: 'username', name: 'username' },
                    { value: 's3cret!', designation: 'password', name: 'password' },
                  ],
                  notesPlain: 'Compte principal',
                  sections: [
                    {
                      title: 'Sécurité',
                      fields: [
                        { title: 'one-time password', value: 'JBSWY3DPEHPK3PXP' },
                        { title: 'Clé API', value: { concealed: 'abc-123' } },
                      ],
                    },
                  ],
                  passwordHistory: [{ value: 'ancien', time: 1 }],
                },
              },
              {
                uuid: 'card',
                favIndex: 0,
                state: 'active',
                categoryUuid: '002',
                overview: { title: 'Carte perso' },
                details: {
                  notesPlain: '',
                  sections: [
                    {
                      title: 'Carte',
                      fields: [
                        { title: 'cardholder name', value: 'Ada Lovelace' },
                        { title: 'number', value: '4242 4242 4242 4242' },
                        { title: 'expiry date', value: '12/28' },
                        { title: 'verification number', value: '123' },
                        { title: 'PIN', value: '4567' },
                        { title: 'type', value: 'Visa' },
                      ],
                    },
                  ],
                },
              },
              {
                uuid: 'note',
                favIndex: 0,
                state: 'active',
                categoryUuid: '003',
                overview: { title: 'Note interne' },
                details: { notesPlain: 'Contenu de la note' },
              },
              {
                uuid: 'identity',
                favIndex: 0,
                state: 'active',
                categoryUuid: '004',
                overview: { title: 'Identité' },
                details: {
                  sections: [
                    {
                      title: 'Identité',
                      fields: [
                        { title: 'first name', value: 'Ada' },
                        { title: 'last name', value: 'Lovelace' },
                        { title: 'email', value: 'ada@example.com' },
                        { title: 'address', value: '1 rue de Paris' },
                        { title: 'city', value: 'Paris' },
                        { title: 'postal code', value: '75001' },
                        { title: 'country', value: 'France' },
                        { title: 'birth date', value: '1815-12-10' },
                      ],
                    },
                  ],
                },
              },
              {
                uuid: 'archived',
                favIndex: 0,
                state: 'archived',
                categoryUuid: '001',
                overview: { title: 'Ancien compte', url: 'https://old.example.com' },
                details: {
                  loginFields: [
                    { value: 'ada', designation: 'username' },
                    { value: 'old-secret', designation: 'password' },
                  ],
                },
              },
              {
                uuid: 'trash',
                favIndex: 0,
                state: 'deleted',
                categoryUuid: '001',
                overview: { title: 'Supprimé' },
                details: {},
              },
              {
                uuid: 'document',
                favIndex: 0,
                state: 'active',
                categoryUuid: '006',
                overview: { title: 'Document' },
                details: {
                  notesPlain: 'Document important',
                  documentAttributes: { fileName: 'passeport.png', decryptedSize: 1200 },
                },
              },
            ],
          },
        ],
      },
    ],
  }
}

describe('import 1PUX', () => {
  it('convertit les connexions, cartes, notes et identités', async () => {
    const parsed = await parse1pux(archive(sampleData()), 'v_test')

    expect(parsed.format).toBe('1pux')
    expect(parsed.source).toBe('1password')
    expect(parsed.items).toHaveLength(6)

    expect(parsed.items[0]).toMatchObject({
      type: 'login',
      title: 'GitHub',
      username: 'studio26',
      password: 's3cret!',
      favorite: true,
      notes: 'Compte principal',
      urls: ['https://github.com', 'https://gist.github.com'],
    })
    expect((parsed.items[0] as LoginItem).totp).toContain('otpauth://totp/GitHub')
    expect(parsed.items[0].tags).toEqual(expect.arrayContaining(['travail', 'Privé']))
    expect(parsed.items[0].customFields).toEqual([
      expect.objectContaining({
        label: 'Clé API',
        value: 'abc-123',
        type: 'hidden',
      }),
    ])

    expect(parsed.items[1]).toMatchObject({
      type: 'card',
      title: 'Carte perso',
      cardholder: 'Ada Lovelace',
      number: '4242 4242 4242 4242',
      expiry: '12/28',
      cvc: '123',
      pin: '4567',
      brand: 'Visa',
    })

    expect(parsed.items[2]).toMatchObject({
      type: 'note',
      title: 'Note interne',
      notes: 'Contenu de la note',
    })

    expect(parsed.items[3]).toMatchObject({
      type: 'identity',
      title: 'Identité',
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      postalCode: '75001',
      country: 'France',
    })

    expect(parsed.items[4].tags).toContain('Archivé')
    expect(parsed.items[5]).toMatchObject({ type: 'note', title: 'Document' })
    expect(parsed.warnings.join(' ')).toMatch(/pièce jointe/)
    expect(parsed.warnings.join(' ')).toMatch(/historique 1Password/)
  })

  it('refuse une archive invalide', async () => {
    await expect(parse1pux(new Uint8Array([1, 2, 3]), 'v_test')).rejects.toBeInstanceOf(
      ImportError,
    )
  })

  it('refuse une version 1PUX future', async () => {
    const data = sampleData()
    await expect(parse1pux(archive(data, 4), 'v_test')).rejects.toThrow(
      /Version 1PUX 4/,
    )
  })
})

describe('import 1PUX avec pièces jointes (E05)', () => {
  const PASSWORD = 'phrase de passe de test solide'
  const FAST_KDF = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

  function oneLoginArchive(
    details: Record<string, unknown>,
    files: Record<string, Uint8Array> = {},
  ): Uint8Array {
    const data = {
      accounts: [
        {
          attrs: { name: 'Compte' },
          vaults: [
            {
              attrs: { name: 'Privé' },
              items: [
                {
                  uuid: 'login',
                  favIndex: 0,
                  state: 'active',
                  categoryUuid: '001',
                  overview: { title: 'Banque' },
                  details,
                },
              ],
            },
          ],
        },
      ],
    }
    return zipSync({
      'export.attributes': strToU8(JSON.stringify({ version: 3 })),
      'export.data': strToU8(JSON.stringify(data)),
      ...files,
    })
  }

  function fileField(title: string, documentId: string, fileName: string, size: number) {
    return { title, value: { file: { fileName, documentId, decryptedSize: size } } }
  }

  /** Patche la taille décompressée déclarée (en-têtes local + central) d'une entrée. */
  function patchDeclaredUncompressedSize(
    bytes: Uint8Array,
    entryName: string,
    fakeSize: number,
  ): void {
    const name = new TextEncoder().encode(entryName)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    for (let index = 0; index + name.length <= bytes.length; index += 1) {
      if (!name.every((byte, offset) => bytes[index + offset] === byte)) continue
      // En-tête local : nom à +30, taille décompressée à +22.
      if (
        index >= 30 &&
        bytes[index - 30] === 0x50 &&
        bytes[index - 29] === 0x4b &&
        bytes[index - 28] === 3 &&
        bytes[index - 27] === 4
      ) {
        view.setUint32(index - 30 + 22, fakeSize, true)
      }
      // Directory central : nom à +46, taille décompressée à +24.
      if (
        index >= 46 &&
        bytes[index - 46] === 0x50 &&
        bytes[index - 45] === 0x4b &&
        bytes[index - 44] === 1 &&
        bytes[index - 43] === 2
      ) {
        view.setUint32(index - 46 + 24, fakeSize, true)
      }
    }
  }

  it('importe les pièces jointes .1pux sur le bon élément, octet pour octet', async () => {
    const contrat = new Uint8Array([37, 80, 68, 70, 0, 1, 2, 250, 251])
    const recovery = new TextEncoder().encode('codes de secours\n')
    const data = {
      accounts: [
        {
          attrs: { name: 'Compte' },
          vaults: [
            {
              attrs: { name: 'Privé' },
              items: [
                {
                  uuid: 'login-avec-pieces',
                  favIndex: 0,
                  state: 'active',
                  categoryUuid: '001',
                  overview: { title: 'Banque' },
                  details: {
                    loginFields: [
                      { value: 'ada', designation: 'username' },
                      { value: 's3cret!', designation: 'password' },
                    ],
                    sections: [
                      {
                        title: 'Sécurité',
                        fields: [
                          {
                            title: 'Codes de secours',
                            value: {
                              file: {
                                fileName: 'recovery.txt',
                                documentId: 'docrecovery123',
                                decryptedSize: recovery.length,
                              },
                            },
                          },
                        ],
                      },
                    ],
                    documentAttributes: {
                      fileName: 'contrat.pdf',
                      documentId: 'doccontrat123',
                      decryptedSize: contrat.length,
                    },
                  },
                },
                {
                  uuid: 'note-sans-piece',
                  favIndex: 0,
                  state: 'active',
                  categoryUuid: '003',
                  overview: { title: 'Note simple' },
                  details: { notesPlain: 'Rien à joindre.' },
                },
              ],
            },
          ],
        },
      ],
    }
    const bytes = zipSync({
      'export.attributes': strToU8(JSON.stringify({ version: 3 })),
      'export.data': strToU8(JSON.stringify(data)),
      'files/doccontrat123__contrat.pdf': contrat,
      'files/docrecovery123__recovery.txt': recovery,
    })
    const parsed = await parse1pux(bytes, 'v_test')
    const attachments: ImportedAttachment[] | undefined = parsed.attachments

    expect(parsed.items).toHaveLength(2)
    expect(attachments).toHaveLength(2)
    expect(attachments?.map((entry) => entry.itemIndex)).toEqual([0, 0])
    expect(attachments?.map((entry) => entry.name)).toEqual([
      'contrat.pdf',
      'recovery.txt',
    ])
    expect(Array.from(attachments?.[0].bytes ?? [])).toEqual(Array.from(contrat))
    expect(Array.from(attachments?.[1].bytes ?? [])).toEqual(Array.from(recovery))
    expect(parsed.warnings.join(' ')).not.toMatch(/non importée/)
  })

  it('signale une pièce jointe absente ou corrompue sans bloquer le reste', async () => {
    const ok = strToU8('contenu sain')
    const bytes = oneLoginArchive(
      {
        loginFields: [{ value: 'ada', designation: 'username' }],
        sections: [
          {
            title: 'Fichiers',
            fields: [
              fileField('Absent', 'docabsent', 'absent.txt', 4),
              fileField('Corrompu', 'doccorrompu', 'corrompu.txt', 99),
            ],
          },
        ],
        documentAttributes: {
          fileName: 'sain.txt',
          documentId: 'docsain',
          decryptedSize: ok.length,
        },
      },
      {
        'files/docsain__sain.txt': ok,
        'files/doccorrompu__corrompu.txt': strToU8('abc'),
      },
    )
    const parsed = await parse1pux(bytes, 'v_test')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.attachments).toHaveLength(1)
    expect(parsed.attachments?.[0].name).toBe('sain.txt')
    expect(Array.from(parsed.attachments?.[0].bytes ?? [])).toEqual(Array.from(ok))
    const warnings = parsed.warnings.join('\n')
    expect(warnings).toMatch(/absent\.txt.*absente de l’archive/)
    expect(warnings).toMatch(/corrompu\.txt.*contenu corrompu/)
  })

  it('refuse une entrée d’archive en traversée et une référence en traversée', async () => {
    const ok = strToU8('ok')
    const bytes = oneLoginArchive(
      {
        sections: [
          {
            title: 'Fichiers',
            fields: [fileField('Sain', 'docsain', 'sain.txt', ok.length)],
          },
        ],
        documentAttributes: {
          fileName: 'evil.txt',
          documentId: 'doctrav',
          decryptedSize: 4,
        },
        files: [{ fileName: 'piege.txt', documentId: '../docpiege', decryptedSize: 1 }],
      },
      {
        'files/docsain__sain.txt': ok,
        'files/doctrav__../../evil.txt': strToU8('evil'),
      },
    )
    const parsed = await parse1pux(bytes, 'v_test')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.attachments?.map((entry) => entry.name)).toEqual(['sain.txt'])
    const warnings = parsed.warnings.join('\n')
    expect(warnings).toMatch(/evil\.txt.*refusée/)
    expect(warnings).toMatch(/piege\.txt.*référence illisible/)
  })

  it('refuse proprement une pièce jointe au-delà de la borne unitaire', async () => {
    const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1)
    const bytes = oneLoginArchive(
      {
        documentAttributes: {
          fileName: 'big.bin',
          documentId: 'docbig',
          decryptedSize: big.length,
        },
      },
      { 'files/docbig__big.bin': big },
    )
    const parsed = await parse1pux(bytes, 'v_test')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.attachments).toEqual([])
    expect(parsed.warnings.join(' ')).toMatch(
      /big\.bin.*trop volumineuse \(25 Mo maximum\)/,
    )
  })

  it('plafonne les pièces jointes par élément à dix', async () => {
    const fields = Array.from({ length: 11 }, (_, index) =>
      fileField(`Fichier ${index}`, `doc${index}`, `f${index}.txt`, 1),
    )
    const files: Record<string, Uint8Array> = {}
    for (let index = 0; index < 11; index += 1) {
      files[`files/doc${index}__f${index}.txt`] = strToU8('x')
    }
    const parsed = await parse1pux(
      oneLoginArchive(
        { sections: [{ title: 'Fichiers', fields }] },
        files,
      ),
      'v_test',
    )
    expect(parsed.attachments).toHaveLength(10)
    expect(parsed.warnings.join(' ')).toMatch(/plus de 10 pièces jointes par élément/)
  })

  it('relit octet pour octet les pièces jointes chiffrées dans le coffre', async () => {
    const contrat = new Uint8Array([37, 80, 68, 70, 0, 9, 8, 7])
    const recovery = strToU8('codes\n')
    const opened = await createVaultFile(PASSWORD, 'Personnel', FAST_KDF)
    try {
      const vaultId = opened.vaults[0].id
      const parsed = await parse1pux(
        oneLoginArchive(
          {
            loginFields: [
              { value: 'ada', designation: 'username' },
              { value: 's3cret!', designation: 'password' },
            ],
            sections: [
              {
                title: 'Sécurité',
                fields: [
                  fileField('Codes', 'doccodes', 'codes.txt', recovery.length),
                ],
              },
            ],
            documentAttributes: {
              fileName: 'contrat.pdf',
              documentId: 'doccontrat',
              decryptedSize: contrat.length,
            },
          },
          {
            'files/doccontrat__contrat.pdf': contrat,
            'files/doccodes__codes.txt': recovery,
          },
        ),
        vaultId,
      )
      let file = opened.file
      let created = null as Awaited<ReturnType<typeof createItem>>['item'] | null
      for (const draft of parsed.items) {
        const result = await createItem(file, opened.session, draft)
        file = result.file
        created = result.item
      }
      for (const imported of parsed.attachments ?? []) {
        const withAttachment = await addAttachment(file, opened.session, created!, {
          name: imported.name,
          mime: imported.mime,
          bytes: imported.bytes,
        })
        file = withAttachment.file
        created = withAttachment.item
      }
      expect(created?.attachments.map((meta) => meta.name)).toEqual([
        'contrat.pdf',
        'codes.txt',
      ])
      expect(created?.attachments.map((meta) => meta.mime)).toEqual([
        'application/pdf',
        'text/plain',
      ])
      const relu: number[][] = []
      for (const meta of created!.attachments) {
        const openedAttachment = await openAttachment(file, opened.session, created!, meta.id)
        relu.push(Array.from(openedAttachment.bytes))
      }
      expect(relu).toEqual([Array.from(contrat), Array.from(recovery)])
    } finally {
      opened.session.lock()
    }
  })

  it('ignore les entrées piégées avant la pièce valide sans la perdre', async () => {
    const ok = strToU8('contenu sain')
    const big = new Uint8Array(MAX_ATTACHMENT_BYTES + 1)
    const parsed = await parse1pux(
      oneLoginArchive(
        {
          sections: [
            {
              title: 'Fichiers',
              fields: [
                fileField('Gros', 'docbig', 'big.bin', big.length),
                fileField('Sain', 'docsain', 'sain.txt', ok.length),
              ],
            },
          ],
        },
        {
          'files/zzautre__autre.txt': strToU8('autre'),
          'files/docbig__big.bin': big,
          'files/../../evil__evil.txt': strToU8('evil'),
          'files/docsain__sain.txt': ok,
        },
      ),
      'v_test',
    )
    expect(parsed.attachments?.map((entry) => entry.name)).toEqual(['sain.txt'])
    expect(Array.from(parsed.attachments?.[0].bytes ?? [])).toEqual(Array.from(ok))
    expect(parsed.warnings.join(' ')).toMatch(/big\.bin.*trop volumineuse/)
  })

  it('refuse une pièce jointe vide sans bloquer l’élément', async () => {
    const parsed = await parse1pux(
      oneLoginArchive(
        {
          sections: [
            {
              title: 'Fichiers',
              fields: [fileField('Vide', 'docvide', 'vide.txt', 0)],
            },
          ],
        },
        { 'files/docvide__vide.txt': new Uint8Array(0) },
      ),
      'v_test',
    )
    expect(parsed.items).toHaveLength(1)
    expect(parsed.attachments).toEqual([])
    expect(parsed.warnings.join(' ')).toMatch(/vide\.txt.*pièce jointe vide/)
  })

  it('plafonne le total des pièces jointes d’un élément à 50 Mo', async () => {
    // Trois pièces de 21 Mio : l’extraction les laisse passer
    // (63 Mio ≤ total importé de 64 Mio), mais à l’assemblage les
    // deux premières tiennent (42 Mio) et la troisième franchit le
    // total par élément (63 Mio > 50 Mio).
    const chunk = 21 * 1024 * 1024
    expect(2 * chunk).toBeLessThanOrEqual(MAX_ATTACHMENTS_TOTAL_BYTES)
    expect(3 * chunk).toBeGreaterThan(MAX_ATTACHMENTS_TOTAL_BYTES)
    expect(3 * chunk).toBeLessThanOrEqual(MAX_VAULT_ATTACHMENT_BYTES)
    const fields = Array.from({ length: 3 }, (_, index) =>
      fileField(`Fichier ${index}`, `doc${index}`, `f${index}.bin`, chunk),
    )
    const files: Record<string, Uint8Array> = {}
    for (let index = 0; index < 3; index += 1) {
      files[`files/doc${index}__f${index}.bin`] = new Uint8Array(chunk)
    }
    const parsed = await parse1pux(
      oneLoginArchive({ sections: [{ title: 'Fichiers', fields }] }, files),
      'v_test',
    )
    expect(parsed.attachments).toHaveLength(2)
    expect(parsed.warnings.join(' ')).toMatch(
      /total des pièces jointes de l’élément trop volumineux \(50 Mo maximum\)/,
    )
  })

  it('plafonne le total des pièces jointes importées à 64 Mo', async () => {
    // Deux éléments de trois pièces de 16 Mio : les trois pièces du
    // premier élément tiennent (48 Mio, sous le plafond par élément),
    // la première pièce du second atteint le total importé de 64 Mio,
    // les deux suivantes sont refusées au nom du plafond d’import.
    const chunk = 16 * 1024 * 1024
    const items = [0, 1].map((item) => ({
      uuid: `item-${item}`,
      favIndex: 0,
      state: 'active',
      categoryUuid: '001',
      overview: { title: `Élément ${item}` },
      details: {
        sections: [
          {
            title: 'Fichiers',
            fields: Array.from({ length: 3 }, (_, index) =>
              fileField(
                `Fichier ${index}`,
                `doc-${item}-${index}`,
                `i${item}f${index}.bin`,
                chunk,
              ),
            ),
          },
        ],
      },
    }))
    const files: Record<string, Uint8Array> = {}
    for (let item = 0; item < 2; item += 1) {
      for (let index = 0; index < 3; index += 1) {
        files[`files/doc-${item}-${index}__i${item}f${index}.bin`] = new Uint8Array(
          chunk,
        )
      }
    }
    const data = {
      accounts: [
        {
          attrs: { name: 'Compte' },
          vaults: [{ attrs: { name: 'Privé' }, items }],
        },
      ],
    }
    const bytes = zipSync({
      'export.attributes': strToU8(JSON.stringify({ version: 3 })),
      'export.data': strToU8(JSON.stringify(data)),
      ...files,
    })
    const parsed = await parse1pux(bytes, 'v_test')
    const total = (parsed.attachments ?? []).reduce(
      (sum, entry) => sum + entry.bytes.length,
      0,
    )
    expect(parsed.attachments).toHaveLength(4)
    expect(total).toBe(MAX_VAULT_ATTACHMENT_BYTES)
    expect(parsed.warnings.join(' ')).toMatch(
      /total des pièces jointes importées trop volumineux \(64 Mo maximum\)/,
    )
  })

  it('refuse une bombe zip à en-tête mensonger et cesse d’alimenter l’archive', async () => {
    // Pièce de 32 Mio de zéros (compressée en quelques dizaines de Kio) dont
    // les en-têtes local et central déclarent 10 octets : la garde par
    // en-tête est contournée, seul le comptage en décompression peut refuser.
    // L'alimentation par segments doit s'arrêter dès le refus, donc la pièce
    // valide placée après la bombe n'est pas importée non plus.
    const bombe = new Uint8Array(32 * 1024 * 1024)
    const sain = strToU8('ok')
    const bytes = oneLoginArchive(
      {
        sections: [
          {
            title: 'Fichiers',
            fields: [
              fileField('Bombe', 'docbombe', 'bombe.bin', bombe.length),
              fileField('Sain', 'docsain2', 'sain.txt', sain.length),
            ],
          },
        ],
      },
      {
        'files/docbombe__bombe.bin': bombe,
        'files/docsain2__sain.txt': sain,
      },
    )
    patchDeclaredUncompressedSize(bytes, 'files/docbombe__bombe.bin', 10)
    const parsed = await parse1pux(bytes, 'v_test')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.attachments).toEqual([])
    expect(parsed.warnings.join(' ')).toMatch(
      /bombe\.bin.*trop volumineuse \(25 Mo maximum\)/,
    )
  })

  it('compte le total du parseur par pièce poussée quand un document est partagé', async () => {
    // 11 éléments référençant le même document de 16 Mio :
    // le total logique poussé atteint 64 Mio dès la quatrième pièce ;
    // le plafond parseur doit refuser la cinquième au lieu de compter
    // le document une seule fois (16 Mio).
    const chunk = 16 * 1024 * 1024
    const items = Array.from({ length: 11 }, (_, index) => ({
      uuid: `item-${index}`,
      favIndex: 0,
      state: 'active',
      categoryUuid: '001',
      overview: { title: `Élément ${index}` },
      details: {
        sections: [
          {
            title: 'Fichiers',
            fields: [
              fileField('Partagé', 'docpartage', `f${index}.txt`, chunk),
            ],
          },
        ],
      },
    }))
    const data = {
      accounts: [
        {
          attrs: { name: 'Compte' },
          vaults: [{ attrs: { name: 'Privé' }, items }],
        },
      ],
    }
    const bytes = zipSync({
      'export.attributes': strToU8(JSON.stringify({ version: 3 })),
      'export.data': strToU8(JSON.stringify(data)),
      'files/docpartage__f0.txt': new Uint8Array(chunk),
    })
    const parsed = await parse1pux(bytes, 'v_test')
    const totalLogique = (parsed.attachments ?? []).reduce(
      (sum, entry) => sum + entry.bytes.length,
      0,
    )
    expect(parsed.attachments).toHaveLength(4)
    expect(totalLogique).toBe(MAX_VAULT_ATTACHMENT_BYTES)
    expect(parsed.warnings.join(' ')).toMatch(
      /f4\.txt.*total des pièces jointes importées trop volumineux \(64 Mo maximum\)/,
    )
  })

  it('refuse un nom de fichier en traversée et nettoie les avertissements des caractères de contrôle', async () => {
    const bytes = oneLoginArchive(
      {
        sections: [
          {
            title: 'Fichiers',
            fields: [
              fileField('Piège', 'docpiege', '../../evil\u0001.txt', 4),
            ],
          },
        ],
      },
      { 'files/docpiege__evil.txt': strToU8('evil') },
    )
    const parsed = await parse1pux(bytes, 'v_test')
    expect(parsed.items).toHaveLength(1)
    expect(parsed.attachments).toEqual([])
    const warnings = parsed.warnings.join('\n')
    expect(warnings).not.toContain('\u0001')
    expect(warnings).toMatch(/evil\.txt.*nom de fichier non sûr/)
  })

  it('extrait le documentId d’une entrée files/<documentId>___<nom> (trois underscores)', async () => {
    const contenu = strToU8('contenu du séparateur triple')
    const parsed = await parse1pux(
      oneLoginArchive(
        {
          documentAttributes: {
            fileName: 'sept.txt',
            documentId: 'docsep',
            decryptedSize: contenu.length,
          },
        },
        { 'files/docsep___sept.txt': contenu },
      ),
      'v_test',
    )
    expect(parsed.attachments?.map((entry) => entry.name)).toEqual(['sept.txt'])
    expect(Array.from(parsed.attachments?.[0].bytes ?? [])).toEqual(
      Array.from(contenu),
    )
  })

  it('refuse un export.data dont la taille déclarée ment (plafond sur octets réels)', async () => {
    // Entrée réelle > 100 Mio (plafond existant) mais en-têtes local et
    // central déclarant 10 octets : l'ancien filtre central laissait
    // décompresser et parser intégralement avant tout refus.
    const data = { ...sampleData(), padding: 'a'.repeat(101 * 1024 * 1024) }
    const bytes = zipSync({
      'export.attributes': strToU8(JSON.stringify({ version: 3 })),
      'export.data': strToU8(JSON.stringify(data)),
    })
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const decoder = new TextDecoder()
    const entryNameAt = (nameAt: number, nameLength: number) =>
      decoder.decode(bytes.subarray(nameAt, nameAt + nameLength))
    for (let i = 0; i + 30 <= bytes.length; i += 1) {
      const sig = view.getUint32(i, true)
      if (sig === 0x04034b50) {
        const nameLength = view.getUint16(i + 26, true)
        const extraLength = view.getUint16(i + 28, true)
        if (entryNameAt(i + 30, nameLength) === 'export.data') {
          view.setUint32(i + 22, 10, true)
          i += 30 + nameLength + extraLength - 1
        }
      } else if (sig === 0x02014b50 && i + 46 <= bytes.length) {
        const nameLength = view.getUint16(i + 28, true)
        const extraLength = view.getUint16(i + 30, true)
        const commentLength = view.getUint16(i + 32, true)
        if (entryNameAt(i + 46, nameLength) === 'export.data') {
          view.setUint32(i + 24, 10, true)
          i += 46 + nameLength + extraLength + commentLength - 1
        }
      }
    }
    let error: unknown
    try {
      await parse1pux(bytes, 'v_test')
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(ImportError)
    expect((error as Error).message).toMatch(/trop volumineuse/)
    // Un export valide reste lu.
    const ok = await parse1pux(archive(sampleData()), 'v_test')
    expect(ok.items.length).toBeGreaterThan(0)
  }, 120_000)
})
