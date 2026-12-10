import { describe, expect, it } from 'vitest'
import { pendingConflictItems } from './syncConflicts'
import type { LoginItem } from './types'

const MARKER = {
  versionId: 'ivc_perdante',
  rev: 3,
  writer: 'appareil-b',
  at: '2026-12-09T10:00:00.000Z',
}

function loginItem(overrides: Partial<LoginItem> = {}): LoginItem {
  return {
    id: 'i_1',
    vaultId: 'v_1',
    type: 'login',
    title: 'GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    username: 'alice',
    password: 'secret-actuel',
    urls: [],
    totp: '',
    ...overrides,
  }
}

describe('pendingConflictItems', () => {
  it('retourne les éléments porteurs d’un marqueur, dans l’ordre', () => {
    const items = [
      loginItem({ id: 'i_1', title: 'Premier' }),
      loginItem({ id: 'i_2', title: 'Deuxième', syncConflict: { ...MARKER } }),
      loginItem({ id: 'i_3', title: 'Troisième', syncConflict: { ...MARKER } }),
    ]
    expect(pendingConflictItems(items).map((item) => item.id)).toEqual(['i_2', 'i_3'])
  })

  it('exclut les éléments en corbeille, même porteurs d’un marqueur', () => {
    const items = [
      loginItem({
        id: 'i_corbeille',
        deletedAt: '2026-12-09T11:00:00.000Z',
        syncConflict: { ...MARKER },
      }),
    ]
    expect(pendingConflictItems(items)).toEqual([])
  })

  it('retourne une liste vide sans marqueur ni élément', () => {
    expect(pendingConflictItems([])).toEqual([])
    expect(pendingConflictItems([loginItem({ id: 'i_seul' })])).toEqual([])
  })

  it('ne modifie pas la liste reçue', () => {
    const items = [loginItem({ syncConflict: { ...MARKER } })]
    const result = pendingConflictItems(items)
    expect(result).not.toBe(items)
    expect(items).toHaveLength(1)
    expect(result).toHaveLength(1)
  })
})
