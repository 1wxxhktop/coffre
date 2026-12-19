import { beforeAll, describe, expect, it } from 'vitest'
import { isPublicSuffix, registrableDomain, titleFromSiteUrl } from './domains'
import { loadPublicSuffixList } from './publicSuffixList'

describe('titleFromSiteUrl', () => {
  it('déduit le titre du domaine enregistrable', () => {
    expect(titleFromSiteUrl('github.com')).toBe('GitHub')
    expect(titleFromSiteUrl('https://github.com/login')).toBe('GitHub')
    expect(titleFromSiteUrl('https://www.github.com/')).toBe('GitHub')
    expect(titleFromSiteUrl('exemple.com')).toBe('Exemple')
  })

  it('ignore les sous-domaines', () => {
    expect(titleFromSiteUrl('login.github.com')).toBe('GitHub')
    expect(titleFromSiteUrl('https://app.my-site.fr/compte')).toBe('My Site')
  })

  it('traite les suffixes publics multi-étiquettes', () => {
    expect(titleFromSiteUrl('https://www.bbc.co.uk/news')).toBe('BBC')
    expect(titleFromSiteUrl('shop.example.co.uk')).toBe('Example')
    expect(titleFromSiteUrl('foo.github.io')).toBe('Foo')
  })

  it('accepte un port et une casse quelconque', () => {
    expect(titleFromSiteUrl('https://GitHub.com:443/login')).toBe('GitHub')
  })

  it('ne déduit rien pour une adresse IP ou de bouclage', () => {
    expect(titleFromSiteUrl('192.168.1.1')).toBeNull()
    expect(titleFromSiteUrl('https://192.168.1.1/admin')).toBeNull()
    expect(titleFromSiteUrl('http://[::1]:8080/')).toBeNull()
    expect(titleFromSiteUrl('localhost:3000')).toBeNull()
  })

  it('ne déduit rien pour une saisie invalide ou incomplète', () => {
    expect(titleFromSiteUrl('')).toBeNull()
    expect(titleFromSiteUrl('   ')).toBeNull()
    expect(titleFromSiteUrl('pas un site')).toBeNull()
    expect(titleFromSiteUrl('intranet')).toBeNull()
    expect(titleFromSiteUrl('co.uk')).toBeNull()
    expect(titleFromSiteUrl('-mauvais.com')).toBeNull()
  })
})

describe('registrableDomain (domains.ts, sémantique chaîne) — PSL complète', () => {
  beforeAll(async () => {
    await loadPublicSuffixList()
  })

  it.each([
    ['foo.bar.co.uk', 'bar.co.uk'],
    ['a.b.test.sch.uk', 'b.test.sch.uk'],
    ['test.sch.uk', 'test.sch.uk'],
    ['x.k12.ca.us', 'x.k12.ca.us'],
    ['foo.bar.kawasaki.jp', 'foo.bar.kawasaki.jp'],
    ['city.kawasaki.jp', 'city.kawasaki.jp'],
    ['foo.github.io', 'foo.github.io'],
    ['github.io', 'github.io'],
    ['co.uk', 'co.uk'],
    ['www.paypal.com', 'paypal.com'],
  ])('%s → %s', (host, expected) => {
    expect(registrableDomain(host)).toBe(expected)
  })

  it('isPublicSuffix suit les jokers après chargement', () => {
    expect(isPublicSuffix('test.sch.uk')).toBe(true)
    expect(isPublicSuffix('sch.uk')).toBe(false)
    expect(isPublicSuffix('www.ck')).toBe(false)
  })
})