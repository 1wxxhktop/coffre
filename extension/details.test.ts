// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'

let loginLinks: typeof import('./details')['loginLinks']
let renderLoginDetails: typeof import('./details')['renderLoginDetails']

beforeAll(async () => {
  vi.stubGlobal('chrome', {
    i18n: {
      getMessage: (key: string) => key,
      getUILanguage: () => 'fr',
    },
  })
  ;({ loginLinks, renderLoginDetails } = await import('./details'))
})

describe('liens d’une connexion dans l’extension', () => {
  it('rend des liens web absolus, ouverts dans un nouvel onglet', () => {
    const row = loginLinks([
      'https://github.com/login',
      'example.com/account',
      'javascript:alert(1)',
      'ftp://example.com/fichier',
    ])
    expect(row).not.toBeNull()
    const links = Array.from(row!.querySelectorAll('a'))
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://github.com/login',
      'https://example.com/account',
    ])
    expect(links.every((link) => link.target === '_blank')).toBe(true)
    expect(links.every((link) => link.rel.includes('noopener'))).toBe(true)
    expect(links[0].textContent).toContain('github.com/login')
  })

  it('ne rend rien sans lien valide', () => {
    expect(loginLinks([])).toBeNull()
    expect(loginLinks(['javascript:alert(1)'])).toBeNull()
  })
})

describe('méthode et passkey dans les détails (A18)', () => {
  it('affiche la méthode et le badge passkey prioritaire', () => {
    const panel = document.createElement('div')
    renderLoginDetails(panel, {
      id: '1',
      title: 'GitHub',
      username: 'ada',
      password: 'secret',
      totp: '',
      signInMethod: 'Continuer avec Google',
      hasPasskey: true,
      passkeyPriority: true,
    })
    const text = panel.textContent ?? ''
    expect(text).toContain('details_signInMethod')
    expect(text).toContain('Continuer avec Google')
    expect(text).toContain('details_passkey')
    expect(text).toContain('details_passkeyFirst')
  })

  it('badge neutre R3 et aucun secret supplémentaire', () => {
    const panel = document.createElement('div')
    renderLoginDetails(panel, {
      id: '1',
      title: 'GitHub',
      username: 'ada',
      password: 'secret',
      totp: '',
      hasPasskey: true,
    })
    const text = panel.textContent ?? ''
    expect(text).toContain('details_passkeyOnSite')
    expect(text).not.toContain('details_passkeyFirst')
    expect(text).not.toContain('details_signInMethod')
  })

  it('sans méthode ni passkey, le rendu reste identifiant/mot de passe', () => {
    const panel = document.createElement('div')
    renderLoginDetails(panel, {
      id: '1',
      title: 'GitHub',
      username: 'ada',
      password: 'secret',
      totp: '',
    })
    const text = panel.textContent ?? ''
    expect(text).toContain('details_username')
    expect(text).not.toContain('details_passkey')
  })
})
