import { describe, expect, it } from 'vitest'
import { titleFromSiteUrl } from './domains'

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
