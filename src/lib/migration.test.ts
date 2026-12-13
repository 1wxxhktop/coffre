import { describe, expect, it } from 'vitest'
import { parseImport, type ParsedImport } from './import'
import {
  buildMigrationFinalDrafts,
  buildMigrationPreview,
  buildMigrationReport,
  findMigrationDuplicateIndexes,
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