import { describe, expect, it } from 'vitest'
import {
  familyCategoryRole,
  isFamilyCategory,
  parseFamilyLinks,
  type FamilyLink,
} from './familySharing'

const admin = 'SHA256:administrateur'
const child = 'SHA256:enfant'
const createdAt = '2026-12-15T10:00:00.000Z'

const link: FamilyLink = {
  parentFingerprint: admin,
  childFingerprint: child,
  category: 'enfant',
  createdAt,
}

describe('liens familiaux déclaratifs (S06)', () => {
  it('parse un lien valide tel quel', () => {
    expect(parseFamilyLinks([link])).toEqual([link])
  })

  it('ignore les entrées invalides sans jeter', () => {
    expect(parseFamilyLinks(undefined)).toEqual([])
    expect(parseFamilyLinks('pas un tableau')).toEqual([])
    expect(
      parseFamilyLinks([
        { ...link, category: 'bebe' },
        { ...link, createdAt: 'pas une date' },
        { ...link, childFingerprint: '' },
        { ...link, parentFingerprint: 42 },
        null,
        'texte',
        link,
      ]),
    ).toEqual([link])
  })

  it('dédoublonne par parent et enfant, premier lien conservé', () => {
    expect(
      parseFamilyLinks([link, { ...link, category: 'adolescent' }]),
    ).toEqual([link])
  })

  it('reconnaît les trois catégories déclaratives', () => {
    expect(isFamilyCategory('enfant')).toBe(true)
    expect(isFamilyCategory('adolescent')).toBe(true)
    expect(isFamilyCategory('adulte')).toBe(true)
    expect(isFamilyCategory('read')).toBe(false)
    expect(isFamilyCategory(undefined)).toBe(false)
  })

  it('mappe les catégories sur les rôles signés existants', () => {
    expect(familyCategoryRole('enfant')).toBe('read')
    expect(familyCategoryRole('adolescent')).toBe('write')
    expect(familyCategoryRole('adulte')).toBe('write')
  })
})
