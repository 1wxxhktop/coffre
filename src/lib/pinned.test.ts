// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  canApplyPinSwap,
  isPinned,
  nextPinAt,
  pinnedItems,
  pinSwapAssignments,
} from './pinned'
import { emptyDraft, type ItemDraft, type LoginItem, type NoteItem } from './types'
import {
  createItem,
  createVaultFile,
  parseItemContent,
  unlockVaultFile,
  updateItem,
} from './vault'

const PASSWORD = 'phrase de passe de test solide'
const FAST_KDF = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

function noteItem(overrides: Partial<NoteItem> = {}): NoteItem {
  return {
    id: 'i_1',
    vaultId: 'v_1',
    type: 'note',
    title: 'Note',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  }
}

describe('pinnedItems — ordre et filtres (C11)', () => {
  it('trie par pinnedAt croissant, à égalité titre puis identifiant', () => {
    const items = [
      noteItem({ id: 'i_b', title: 'Beta', pinnedAt: '2026-12-10T10:00:00.000Z' }),
      noteItem({ id: 'i_a', title: 'Alpha', pinnedAt: '2026-12-09T10:00:00.000Z' }),
      noteItem({ id: 'i_c', title: 'Alpha', pinnedAt: '2026-12-09T10:00:00.000Z' }),
      noteItem({ id: 'i_d', title: 'Delta' }),
    ]
    expect(pinnedItems(items).map((item) => item.id)).toEqual(['i_a', 'i_c', 'i_b'])
  })

  it('départage déterministe indépendant de la locale (unités de code)', () => {
    // À pinnedAt égal : « Z » (0x5A) précède « a » (0x61) en unités de
    // code, partout. Une comparaison de locale les ordonnerait à
    // l’inverse en en-US : deux appareils ne doivent pas diverger.
    const stamp = '2026-12-09T10:00:00.000Z'
    const items = [
      noteItem({ id: 'i_a', title: 'apple', pinnedAt: stamp }),
      noteItem({ id: 'i_z', title: 'Zebra', pinnedAt: stamp }),
    ]
    expect(pinnedItems(items).map((item) => item.id)).toEqual(['i_z', 'i_a'])
    expect(pinnedItems([...items].reverse()).map((item) => item.id)).toEqual(['i_z', 'i_a'])
  })

  it('filtre la corbeille, les éléments sans épingle et les horodatages vides', () => {
    const items = [
      noteItem({ id: 'i_1', pinnedAt: '2026-12-09T10:00:00.000Z' }),
      noteItem({
        id: 'i_2',
        pinnedAt: '2026-12-08T10:00:00.000Z',
        deletedAt: '2026-12-11T10:00:00.000Z',
      }),
      noteItem({ id: 'i_3' }),
      noteItem({ id: 'i_4', pinnedAt: '' }),
    ]
    expect(pinnedItems(items).map((item) => item.id)).toEqual(['i_1'])
    expect(isPinned(items[0])).toBe(true)
    expect(isPinned(items[2])).toBe(false)
    expect(isPinned(items[3])).toBe(false)
  })

  it('ne modifie pas le tableau reçu', () => {
    const items = [
      noteItem({ id: 'i_b', pinnedAt: '2026-12-10T10:00:00.000Z' }),
      noteItem({ id: 'i_a', pinnedAt: '2026-12-09T10:00:00.000Z' }),
    ]
    pinnedItems(items)
    expect(items.map((item) => item.id)).toEqual(['i_b', 'i_a'])
  })
})

describe('nextPinAt — ajout en fin de liste (C11)', () => {
  it('vaut maintenant quand il dépasse toutes les épingles', () => {
    const items = [noteItem({ pinnedAt: '2026-12-09T10:00:00.000Z' })]
    expect(nextPinAt(items, new Date('2026-12-12T10:00:00.000Z'))).toBe(
      '2026-12-12T10:00:00.000Z',
    )
  })

  it('dépasse strictement la dernière épingle à horodatage égal', () => {
    const items = [
      noteItem({ id: 'i_1', pinnedAt: '2026-12-09T10:00:00.000Z' }),
      noteItem({ id: 'i_2', pinnedAt: '2026-12-09T10:00:00.001Z' }),
    ]
    const next = nextPinAt(items, new Date('2026-12-09T10:00:00.000Z'))
    expect(next > '2026-12-09T10:00:00.001Z').toBe(true)
    expect(pinnedItems([...items, noteItem({ id: 'i_3', pinnedAt: next })]).map((i) => i.id)).toEqual([
      'i_1',
      'i_2',
      'i_3',
    ])
  })

  it('sans aucune épingle, vaut maintenant', () => {
    expect(nextPinAt([], new Date('2026-12-12T10:00:00.000Z'))).toBe(
      '2026-12-12T10:00:00.000Z',
    )
  })
})

describe('pinSwapAssignments — réordonnancement adjacent (C11)', () => {
  const ordered = [
    noteItem({ id: 'i_1', title: 'Un', pinnedAt: '2026-12-09T10:00:00.000Z' }),
    noteItem({ id: 'i_2', title: 'Deux', pinnedAt: '2026-12-09T11:00:00.000Z' }),
    noteItem({ id: 'i_3', title: 'Trois', pinnedAt: '2026-12-09T12:00:00.000Z' }),
  ]

  it('échange les pinnedAt des deux voisines', () => {
    expect(pinSwapAssignments(ordered, 1, -1)).toEqual([
      { id: 'i_2', pinnedAt: '2026-12-09T10:00:00.000Z' },
      { id: 'i_1', pinnedAt: '2026-12-09T11:00:00.000Z' },
    ])
    expect(pinSwapAssignments(ordered, 0, 1)).toEqual([
      { id: 'i_1', pinnedAt: '2026-12-09T11:00:00.000Z' },
      { id: 'i_2', pinnedAt: '2026-12-09T10:00:00.000Z' },
    ])
  })

  it('aux extrémités ou hors bornes, ne propose rien', () => {
    expect(pinSwapAssignments(ordered, 0, -1)).toEqual([])
    expect(pinSwapAssignments(ordered, 2, 1)).toEqual([])
    expect(pinSwapAssignments(ordered, 9, -1)).toEqual([])
    expect(pinSwapAssignments([], 0, 1)).toEqual([])
  })
})

describe('canApplyPinSwap — prévalidation lecture seule (C11, correctif d’audit)', () => {
  const items = [
    noteItem({ id: 'i_1', vaultId: 'v_write' }),
    noteItem({ id: 'i_2', vaultId: 'v_read' }),
  ]
  const isVaultWritable = (vaultId: string) => vaultId === 'v_write'
  const swap = [
    { id: 'i_1', pinnedAt: '2026-12-09T11:00:00.000Z' },
    { id: 'i_2', pinnedAt: '2026-12-09T10:00:00.000Z' },
  ]

  it('vrai seulement si tous les coffres touchés sont en écriture', () => {
    expect(canApplyPinSwap(swap, items, () => true)).toBe(true)
    expect(canApplyPinSwap(swap, items, isVaultWritable)).toBe(false)
    expect(canApplyPinSwap([swap[0]], items, isVaultWritable)).toBe(true)
  })

  it('faux si un élément touché est absent des items', () => {
    expect(canApplyPinSwap([{ id: 'i_absent', pinnedAt: 'x' }], items, () => true)).toBe(false)
  })

  it('vrai à vide (aucune écriture à prévalider)', () => {
    expect(canApplyPinSwap([], items, () => false)).toBe(true)
  })
})

function loginContent(pinnedAt?: string) {
  return {
    type: 'login' as const,
    title: 'GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    username: 'alice',
    password: 'secret',
    urls: ['https://github.com'],
    totp: '',
    ...(pinnedAt ? { pinnedAt } : {}),
  }
}

describe('schéma v4 tolérant — aller-retour de pinnedAt (C11)', () => {
  it('lit un contenu sans le champ (ancien fichier)', () => {
    const parsed = parseItemContent(loginContent())
    expect(parsed.type).toBe('login')
    expect('pinnedAt' in parsed ? parsed.pinnedAt : undefined).toBeUndefined()
  })

  it('lit un contenu avec le champ et le conserve', () => {
    const parsed = parseItemContent(loginContent('2026-12-09T10:00:00.000Z'))
    expect(parsed.pinnedAt).toBe('2026-12-09T10:00:00.000Z')
  })

  it('un schéma sans le champ (ancienne version) ignore la clé sans échouer', () => {
    const ancienSchema = z.object({ type: z.literal('login') })
    expect(ancienSchema.parse(loginContent('2026-12-09T10:00:00.000Z'))).toEqual({
      type: 'login',
    })
  })

  it('le champ survit à une écriture puis réouverture, sans créer de version', async () => {
    const opened = await createVaultFile(PASSWORD, 'Personnel', FAST_KDF)
    const vaultId = opened.vaults[0].id
    const added = await createItem(opened.file, opened.session, {
      ...emptyDraft('login', vaultId),
      title: 'GitHub',
      username: 'alice',
      password: 's3cret!',
      urls: ['https://github.com'],
    } as ItemDraft)
    const versionsBefore = added.file.versions.length

    const pinned = await updateItem(added.file, opened.session, {
      ...added.item,
      pinnedAt: '2026-12-09T10:00:00.000Z',
    } as LoginItem)
    expect(pinned.item.pinnedAt).toBe('2026-12-09T10:00:00.000Z')
    expect(pinned.file.versions.length).toBe(versionsBefore)

    const reopened = await unlockVaultFile(pinned.file, PASSWORD)
    expect(reopened.items[0].pinnedAt).toBe('2026-12-09T10:00:00.000Z')
    opened.session.lock()
  })
})