import { describe, expect, it } from 'vitest'
import { countTrashedByVault, trashedInVault } from './filters'
import type { VaultItem } from './types'

function item(
  id: string,
  vaultId: string,
  deletedAt: string | null,
): VaultItem {
  return { id, vaultId, deletedAt } as unknown as VaultItem
}

/** Fixture à deux coffres : A1 en corbeille, B1 et B2 en corbeille. */
const items: VaultItem[] = [
  item('a1', 'vault-a', '2026-12-01T00:00:00.000Z'),
  item('a2', 'vault-a', null),
  item('b1', 'vault-b', '2026-12-02T00:00:00.000Z'),
  item('b2', 'vault-b', '2026-12-03T00:00:00.000Z'),
  item('b3', 'vault-b', null),
]

describe('C09 — corbeille par coffre', () => {
  it('compte les éléments en corbeille par coffre, actifs exclus', () => {
    const counts = countTrashedByVault(items, ['vault-a', 'vault-b'])
    expect(counts.total).toBe(3)
    expect(counts.byVault).toEqual({ 'vault-a': 1, 'vault-b': 2 })
  })

  it('initialise chaque coffre donné à zéro même sans corbeille', () => {
    const counts = countTrashedByVault(items, ['vault-a', 'vault-vide'])
    expect(counts.byVault['vault-vide']).toBe(0)
    expect(counts.total).toBe(3)
  })

  it('« tous les coffres » garde toute la corbeille', () => {
    expect(trashedInVault(items, 'all').map((entry) => entry.id)).toEqual([
      'a1',
      'b1',
      'b2',
    ])
  })

  it('un coffre donné ne garde que sa corbeille', () => {
    expect(trashedInVault(items, 'vault-a').map((entry) => entry.id)).toEqual([
      'a1',
    ])
    expect(trashedInVault(items, 'vault-b').map((entry) => entry.id)).toEqual([
      'b1',
      'b2',
    ])
    expect(trashedInVault(items, 'vault-vide')).toEqual([])
  })
})
