import { beforeAll, describe, expect, it } from 'vitest'
import { loadPublicSuffixList } from '../src/lib/publicSuffixList'
import { isSiteExcluded, siteKey } from './siteExclusions'

describe('siteKey — PSL partagée (P22)', () => {
  beforeAll(async () => {
    await loadPublicSuffixList()
  })

  it.each([
    ['https://login.example.com/path', 'example.com'],
    ['www.example.com', 'example.com'],
    ['foo.bar.co.uk', 'bar.co.uk'],
    ['a.b.test.sch.uk', 'b.test.sch.uk'],
    ['foo.bar.kawasaki.jp', 'foo.bar.kawasaki.jp'],
    ['www.city.kawasaki.jp', 'city.kawasaki.jp'],
    ['x.k12.ca.us', 'x.k12.ca.us'],
    ['foo.github.io', 'foo.github.io'],
    ['github.io', 'github.io'],
    ['http://localhost:8080', 'localhost'],
  ])('%s → %s', (value, expected) => {
    expect(siteKey(value)).toBe(expected)
  })

  it('reconnaît une exclusion derrière un joker PSL', () => {
    expect(isSiteExcluded(['b.test.sch.uk'], 'a.b.test.sch.uk')).toBe(true)
    expect(isSiteExcluded(['example.com'], 'login.example.com')).toBe(true)
    expect(isSiteExcluded(['example.com'], 'example.org')).toBe(false)
  })
})