import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  isPublicSuffix,
  isPublicSuffixListLoaded,
  publicSuffixOf,
  registrableDomain,
} from './publicSuffix'
import { loadPublicSuffixList } from './publicSuffixList'

interface PublicSuffixVector {
  host: string
  publicSuffix: string | null
  registrableDomain: string | null
  isPublicSuffix: boolean
  note: string
}

const vectors = JSON.parse(
  readFileSync('test-vectors/public-suffix.json', 'utf8'),
) as { description: string; cases: PublicSuffixVector[] }

describe('publicSuffix — vecteurs officiels PSL (P22)', () => {
  beforeAll(async () => {
    await loadPublicSuffixList()
  })

  it('charge le jeu complet paresseux', () => {
    expect(isPublicSuffixListLoaded()).toBe(true)
    expect(vectors.cases.length).toBeGreaterThanOrEqual(30)
  })

  for (const vector of vectors.cases) {
    it(`${vector.host || '(vide)'} : ${vector.note}`, () => {
      expect(registrableDomain(vector.host)).toBe(vector.registrableDomain)
      expect(isPublicSuffix(vector.host)).toBe(vector.isPublicSuffix)
      expect(publicSuffixOf(vector.host)).toBe(vector.publicSuffix)
    })
  }
})

describe('publicSuffix — repli synchrone avant chargement', () => {
  it('utilise le jeu réduit tant que le chargeur paresseux n a pas tourné', async () => {
    vi.resetModules()
    const fresh = await import('./publicSuffix')
    expect(fresh.isPublicSuffixListLoaded()).toBe(false)
    expect(fresh.registrableDomain('x.k12.ca.us')).toBe('ca.us')
    expect(fresh.registrableDomain('test.sch.uk')).toBe('test.sch.uk')
    const loader = await import('./publicSuffixList')
    await loader.loadPublicSuffixList()
    expect(fresh.isPublicSuffixListLoaded()).toBe(true)
    expect(fresh.registrableDomain('x.k12.ca.us')).toBe('x.k12.ca.us')
    expect(fresh.registrableDomain('test.sch.uk')).toBeNull()
  })
})