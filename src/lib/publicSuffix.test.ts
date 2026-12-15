import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isPublicSuffix, registrableDomain } from './publicSuffix'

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
  it('contient au moins 30 cas', () => {
    expect(vectors.cases.length).toBeGreaterThanOrEqual(30)
  })

  for (const vector of vectors.cases) {
    it(`${vector.host || '(vide)'} : ${vector.note}`, () => {
      expect(registrableDomain(vector.host)).toBe(vector.registrableDomain)
      expect(isPublicSuffix(vector.host)).toBe(vector.isPublicSuffix)
    })
  }
})