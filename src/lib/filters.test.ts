import { describe, expect, it } from 'vitest'
import { countTrashedByVault } from './filters'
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

function sommeParCoffre(counts: { byVault: Record<string, number> }): number {
  return Object.values(counts.byVault).reduce((sum, n) => sum + n, 0)
}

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

  it('un coffre absent de la liste reste compté sous son identifiant (total = somme par coffre)', () => {
    // Sonde d’audit : un vaultId absent de la liste doit être compté
    // sous son propre identifiant, pour que total = somme des compteurs.
    const counts = countTrashedByVault(items, ['vault-a', 'vault-vide'])
    expect(counts.byVault['vault-b']).toBe(2)
    expect(sommeParCoffre(counts)).toBe(counts.total)

    const avecOrphelin = [
      ...items,
      item('o1', 'vault-orphelin', '2026-12-04T00:00:00.000Z'),
      item('o2', 'vault-orphelin', null),
    ]
    const counts2 = countTrashedByVault(avecOrphelin, ['vault-a', 'vault-b'])
    expect(counts2.byVault['vault-orphelin']).toBe(1)
    expect(counts2.total).toBe(4)
    expect(sommeParCoffre(counts2)).toBe(counts2.total)
  })

  it('exclut les coffres en lecture seule du compteur de vidage (tous et filtré)', () => {
    // `emptyTrash` du Provider ignore les coffres `read` : le compteur
    // de confirmation doit annoncer le même nombre, en vue « tous
    // les coffres » (total) comme avec un filtre actif (byVault).
    // Ici vault-b joue le coffre partagé en lecture seule.
    const counts = countTrashedByVault(items, ['vault-a', 'vault-b'], {
      excludedVaultIds: ['vault-b'],
    })
    expect(counts.total).toBe(1)
    expect(counts.byVault).toEqual({ 'vault-a': 1, 'vault-b': 0 })
    expect(sommeParCoffre(counts)).toBe(counts.total)

    const lectureSeule = countTrashedByVault(items, ['vault-a', 'vault-b'], {
      excludedVaultIds: ['vault-a'],
    })
    expect(lectureSeule.total).toBe(2)
    expect(lectureSeule.byVault['vault-a']).toBe(0)
    expect(lectureSeule.byVault['vault-b']).toBe(2)
  })
})
