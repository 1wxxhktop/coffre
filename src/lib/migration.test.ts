import { describe, expect, it } from 'vitest'
import { parseImport, type ParsedImport } from './import'
import {
  buildMigrationFinalDrafts,
  buildMigrationPreview,
  buildMigrationReport,
  findMigrationDuplicateIndexes,
  migrationConfirmationSignature,
  migrationPreviewIdentifier,
  remapMigrationAttachments,
} from './migration'
import { emptyDraft, type VaultItem } from './types'

const VAULT_ID = 'v_test'

const CSV = [
  'name,url,username,password,notes',
  'GitHub,https://github.com,studio26,s3cret!,Compte principal',
  'Banque,https://banque.fr,client,secret-banque,',
  'GitHub,https://github.com,studio26,s3cret!,Copie dans le fichier',
].join('\n')

function existingLogin(title: string, username: string): VaultItem {
  return {
    ...emptyDraft('login', VAULT_ID),
    id: 'existant-' + title,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    title,
    username,
    urls: [],
  } as unknown as VaultItem
}

function parsedWithAttachment(): ParsedImport {
  const parsed = parseImport(CSV, VAULT_ID)
  return {
    ...parsed,
    attachments: [
      {
        itemIndex: 0,
        name: 'photo.png',
        mime: 'image/png',
        bytes: new Uint8Array(2048),
      },
      {
        itemIndex: 1,
        name: 'releve.pdf',
        mime: 'application/pdf',
        bytes: new Uint8Array(10),
      },
    ],
  }
}

describe('aperçu de migration', () => {
  it('liste titres, identifiants et types sans aucun mot de passe', () => {
    const parsed = parseImport(CSV, VAULT_ID)
    const preview = buildMigrationPreview(parsed)

    expect(preview.total).toBe(3)
    expect(preview.byType).toEqual([{ type: 'login', count: 3 }])
    expect(preview.entries[0]).toMatchObject({
      index: 0,
      title: 'GitHub',
      identifier: 'studio26',
      type: 'login',
      attachments: [],
    })
    const serialized = JSON.stringify(preview)
    expect(serialized).not.toContain('s3cret!')
    expect(serialized).not.toContain('secret-banque')
    expect(serialized).not.toContain('password')
  })

  it('nomme les pièces jointes avec leur taille', () => {
    const preview = buildMigrationPreview(parsedWithAttachment())
    expect(preview.attachmentCount).toBe(2)
    expect(preview.entries[0].attachments).toEqual([
      { name: 'photo.png', size: 2048 },
    ])
    expect(preview.entries[1].attachments).toEqual([
      { name: 'releve.pdf', size: 10 },
    ])
  })
})

describe('aperçu : aucun secret, par type (liste blanche)', () => {
  const drafts = [
    {
      ...emptyDraft('card', VAULT_ID),
      title: 'Carte Alice',
      cardholder: 'Alice Martin',
      number: '4111111111111111',
      expiry: '12/30',
      cvc: '987',
      pin: '1357',
      brand: 'Visa',
      notes: 'note-secret-carte-1',
    },
    {
      ...emptyDraft('bank-account', VAULT_ID),
      title: 'Compte Alice',
      username: 'alice.banque',
      password: 'banque-secret-1',
      accountHolder: 'Alice Martin',
      iban: 'FR7612345678901234567890123',
      accountNumber: '00012345678',
      routingNumber: '3000102030',
      cardholder: 'Alice Martin',
      cardNumber: '5500005555555559',
      cardExpiry: '11/29',
      cardCvc: '321',
      cardPin: '2468',
    },
    {
      ...emptyDraft('passkey', VAULT_ID),
      title: 'Passkey alice',
      rpId: 'exemple.fr',
      userName: 'alice@exemple.fr',
      userHandle: 'handle-secret-1',
      credentialId: 'credential-secret-id',
      privateKey: 'PRIVATE-KEY-PASSKEY-SECRET',
      publicKeyCose: 'public-cose-secret',
    },
    {
      ...emptyDraft('ssh-key', VAULT_ID),
      title: 'Clé alice',
      comment: 'cle alice portable',
      privateKey: 'OPENSSH-PRIVATE-KEY-SECRET',
      publicKey: 'ssh-ed25519 PUBLIC-KEY-SECRET',
      fingerprint: 'SHA256:FINGERPRINT-SECRET',
    },
    {
      ...emptyDraft('wifi', VAULT_ID),
      title: 'Wi-Fi maison',
      ssid: 'Box-Maison',
      password: 'wifi-secret-42',
      security: 'WPA' as const,
    },
    {
      ...emptyDraft('api-credential', VAULT_ID),
      title: 'API exemple',
      keyId: 'key-public-1',
      secret: 'api-secret-xyz',
      endpoint: 'https://api.exemple.fr',
    },
    {
      ...emptyDraft('document', VAULT_ID),
      title: 'Passeport',
      issuer: 'Préfecture',
      documentNumber: 'DOC-NUMBER-SECRET-99',
    },
  ]
  const secrets = [
    '4111111111111111',
    '1357',
    'note-secret-carte-1',
    'FR7612345678901234567890123',
    '00012345678',
    '5500005555555559',
    'banque-secret-1',
    'PRIVATE-KEY-PASSKEY-SECRET',
    'credential-secret-id',
    'handle-secret-1',
    'public-cose-secret',
    'OPENSSH-PRIVATE-KEY-SECRET',
    'PUBLIC-KEY-SECRET',
    'FINGERPRINT-SECRET',
    'wifi-secret-42',
    'api-secret-xyz',
    'DOC-NUMBER-SECRET-99',
  ]

  it('l’identifiant affiché vient de la liste blanche, jamais d’un champ secret', () => {
    expect(drafts.map(migrationPreviewIdentifier)).toEqual([
      'Alice Martin',
      'alice.banque',
      'alice@exemple.fr',
      'cle alice portable',
      'Box-Maison',
      'key-public-1',
      'Préfecture',
    ])
  })

  it('aucun secret par type n’apparaît dans l’aperçu', () => {
    const parsed: ParsedImport = {
      format: 'csv',
      source: 'generic',
      items: drafts,
      warnings: [],
      attachments: [],
    }
    const serialized = JSON.stringify(buildMigrationPreview(parsed))
    for (const secret of secrets) {
      expect(serialized).not.toContain(secret)
    }
    // Les identifiants non secrets restent visibles.
    expect(serialized).toContain('Alice Martin')
    expect(serialized).toContain('Box-Maison')
    expect(serialized).toContain('key-public-1')
  })
})

describe('signature de confirmation (ensemble final)', () => {
  it('change quand un choix de doublon ou la destination change', () => {
    const parsed = parseImport(CSV, VAULT_ID)
    const duplicates = new Set([0])
    const skip = buildMigrationFinalDrafts(parsed.items, duplicates, {}, ' (copie)')
    const copy = buildMigrationFinalDrafts(
      parsed.items,
      duplicates,
      { 0: 'copy' },
      ' (copie)',
    )
    const base = migrationConfirmationSignature(VAULT_ID, skip)
    expect(migrationConfirmationSignature(VAULT_ID, skip)).toBe(base)
    expect(migrationConfirmationSignature(VAULT_ID, copy)).not.toBe(base)
    expect(migrationConfirmationSignature('v_autre', skip)).not.toBe(base)
  })

  it('ne contient aucun champ secret des brouillons', () => {
    const parsed = parseImport(CSV, VAULT_ID)
    const final = buildMigrationFinalDrafts(parsed.items, new Set(), {}, ' (copie)')
    const signature = migrationConfirmationSignature(VAULT_ID, final)
    expect(signature).not.toContain('s3cret!')
    expect(signature).not.toContain('secret-banque')
  })
})

describe('doublons par élément', () => {
  it('retrouve les doublons du coffre et ceux répétés dans le fichier', () => {
    const parsed = parseImport(CSV, VAULT_ID)
    const existing = [
      existingLogin('GitHub', 'studio26'),
      existingLogin('Banque', 'client'),
    ]
    const indexes = findMigrationDuplicateIndexes(parsed.items, existing)
    expect([...indexes].sort()).toEqual([0, 1, 2])
  })

  it('ignore par défaut et suffixe la copie choisie sans muter l’original', () => {
    const parsed = parseImport(CSV, VAULT_ID)
    const duplicates = new Set([0, 1])
    const final = buildMigrationFinalDrafts(parsed.items, duplicates, {
      0: 'copy',
    }, ' (copie)')

    expect(final.drafts.map((d) => d.title)).toEqual(['GitHub (copie)', 'GitHub'])
    expect(final.sourceIndexes).toEqual([0, 2])
    expect(final.skippedDuplicateIndexes).toEqual([1])
    expect(final.copiedDuplicateIndexes).toEqual([0])
    // L'abandon reste possible : les brouillons parsés sont intacts.
    expect(parsed.items[0].title).toBe('GitHub')
    expect(final.drafts[0]).not.toBe(parsed.items[0])
  })

  it('rattache les pièces jointes aux copies et nomme celles des ignorés', () => {
    const parsed = parsedWithAttachment()
    const final = buildMigrationFinalDrafts(
      parsed.items,
      new Set([0, 1]),
      { 0: 'copy' },
      ' (copie)',
    )
    const { attachments, dropped } = remapMigrationAttachments(
      parsed.attachments,
      final.sourceIndexes,
      parsed.items.map((d) => d.title),
    )
    expect(attachments).toEqual([
      expect.objectContaining({ itemIndex: 0, name: 'photo.png' }),
    ])
    expect(dropped).toEqual([
      { itemIndex: 1, title: 'Banque', name: 'releve.pdf', size: 10 },
    ])
  })
})

describe('rapport par raison', () => {
  it('regroupe doublons, pièces jointes et avertissements nommés', () => {
    const parsed = parsedWithAttachment()
    const preview = buildMigrationPreview(parsed)
    const groups = buildMigrationReport({
      skippedDuplicates: [preview.entries[1]],
      droppedAttachments: [
        { itemIndex: 1, title: 'Banque', name: 'releve.pdf', size: 10 },
      ],
      warnings: ['Colonnes ignorées : ancien_champ.', '« GitHub » : TOTP non exporté.'],
    })

    expect(groups.map((g) => g.reason)).toEqual([
      'duplicate',
      'attachment',
      'warning',
    ])
    expect(groups[0].entries[0]).toMatchObject({
      title: 'Banque',
      identifier: 'client',
    })
    expect(groups[1].entries[0]).toMatchObject({
      title: 'Banque',
      detail: 'releve.pdf',
      size: 10,
    })
    expect(groups[2].entries.map((e) => e.detail)).toEqual([
      'Colonnes ignorées : ancien_champ.',
      '« GitHub » : TOTP non exporté.',
    ])
  })

  it('omet les groupes vides', () => {
    expect(
      buildMigrationReport({
        skippedDuplicates: [],
        droppedAttachments: [],
        warnings: [],
      }),
    ).toEqual([])
  })
})