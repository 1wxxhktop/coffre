import { describe, expect, it } from 'vitest'
import {
  cardLast4,
  hostFromUrl,
  hostMatches,
  identityFullName,
  loginAllowsHost,
  loginUrlForService,
  pageServiceFromUrl,
  searchCards,
  searchIdentities,
  searchLogins,
} from './extensionProtocol'
import type {
  BankAccountItem,
  CardItem,
  IdentityItem,
  LoginItem,
  VaultItem,
} from './types'

function login(
  id: string,
  title: string,
  username: string,
  urls: string[],
  extra: Partial<VaultItem> = {},
): VaultItem {
  return {
    id,
    vaultId: 'v1',
    type: 'login',
    title,
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    username,
    password: 'secret',
    urls,
    totp: '',
    ...extra,
  } as VaultItem
}

const items: VaultItem[] = [
  login('1', 'GitHub', 'studio26', ['https://github.com']),
  login('2', 'Gist', 'studio26', ['https://gist.github.com']),
  login('3', 'Proton Mail', 'ada@proton.me', [], { totp: 'otpauth://totp/x?secret=ABC' }),
  login('4', 'Supprimé', 'ada', ['https://github.com'], {
    deletedAt: '2026-02-01T00:00:00.000Z',
  }),
  {
    id: '5',
    vaultId: 'v1',
    type: 'note',
    title: 'Note GitHub',
    favorite: false,
    notes: 'github',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
]

describe('passerelle extension', () => {
  it('normalise les URL et compare les domaines', () => {
    expect(hostFromUrl('https://www.Example.com/login')).toBe('example.com')
    expect(hostFromUrl('example.com')).toBe('example.com')
    expect(hostFromUrl('pas une url')).toBe('')
    expect(hostMatches('example.com', 'login.example.com')).toBe(false)
    expect(hostMatches('example.com', 'www.example.com')).toBe(true)
    expect(hostMatches('example.com', 'example.org')).toBe(false)
  })

  it('retrouve les connexions par domaine', () => {
    const results = searchLogins(items, 'github.com')
    expect(results.map((entry) => entry.id).sort()).toEqual(['1'])
    expect(results[0]).toMatchObject({
      title: expect.any(String),
      host: expect.any(String),
      urls: ['https://github.com'],
    })
  })

  it('retrouve une connexion par texte', () => {
    const results = searchLogins(items, 'proton')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      id: '3',
      title: 'Proton Mail',
      username: 'ada@proton.me',
      hasTotp: true,
    })
  })

  it('liste les connexions actives sans requête', () => {
    const results = searchLogins(items, '')
    expect(results.map((entry) => entry.id).sort()).toEqual(['1', '2', '3'])
    expect(results[0]).toMatchObject({
      favorite: false,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('place les favoris puis les plus récents en tête', () => {
    const recent = login('5', 'Récent', 'ada', [], {
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    const favorite = login('6', 'Favori', 'ada', [], {
      favorite: true,
      updatedAt: '2025-12-01T00:00:00.000Z',
    })
    const results = searchLogins([...items, recent, favorite], '')
    expect(results.map((entry) => entry.id).slice(0, 2)).toEqual(['6', '5'])
  })

  it('ne renvoie rien pour un domaine inconnu', () => {
    expect(searchLogins(items, 'inconnu.example')).toEqual([])
  })

  it('refuse un remplissage pour un autre domaine', () => {
    const github = items[0] as LoginItem
    const proton = items[2] as LoginItem
    expect(loginAllowsHost(github, 'github.com')).toBe(true)
    expect(loginAllowsHost(github, 'https://www.github.com/')).toBe(true)
    expect(loginAllowsHost(github, 'https://login.github.com/')).toBe(false)
    expect(loginAllowsHost(github, 'github.io')).toBe(false)
    expect(loginAllowsHost(github, 'evil.example')).toBe(false)
    expect(loginAllowsHost(proton, 'proton.me')).toBe(false)
    expect(loginAllowsHost(github, '')).toBe(false)
  })
})


describe('recherche de cartes et d’identités', () => {
  const card: CardItem = {
    id: 'c1',
    vaultId: 'v1',
    type: 'card',
    title: 'Visa perso',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    cardholder: 'Ada Lovelace',
    number: '4242 4242 4242 4242',
    expiry: '12/28',
    cvc: '123',
    pin: '4321',
    brand: 'Visa',
  }
  const identity: IdentityItem = {
    id: 'i1',
    vaultId: 'v1',
    type: 'identity',
    title: 'Adresse perso',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    phone: '+33 6 12 34 56 78',
    address: '1 rue de Paris',
    city: 'Paris',
    postalCode: '75001',
    country: 'France',
    birthDate: '1815-12-10',
    passportExpiry: '',
    idCardExpiry: '',
    licenseExpiry: '',
  }
  const entries: VaultItem[] = [card, identity]

  it('ne renvoie que des résumés non sensibles', () => {
    const cards = searchCards(entries, 'visa')
    expect(cards).toEqual([
      {
        id: 'c1',
        kind: 'card',
        title: 'Visa perso',
        brand: 'Visa',
        last4: '4242',
        expiry: '12/28',
      },
    ])
    expect(JSON.stringify(cards)).not.toContain('4242 4242')
    expect(cardLast4(card)).toBe('4242')
  })

  it('traite la carte d’un compte fusionné comme une carte', () => {
    const account: BankAccountItem = {
      ...card,
      id: 'a1',
      type: 'bank-account',
      title: 'Compte courant',
      accountHolder: 'Ada Lovelace',
      bankName: 'Banque de test',
      iban: 'FR76 3000 6000 0112 3456 7890 189',
      swift: 'AGRIFRPP',
      accountNumber: '',
      routingNumber: '',
      branch: '',
      currency: 'EUR',
      cardholder: card.cardholder,
      cardNumber: card.number,
      cardExpiry: card.expiry,
      cardCvc: card.cvc,
      cardPin: card.pin,
      cardBrand: card.brand,
    }
    expect(searchCards([account], 'visa')).toEqual([
      {
        id: 'a1',
        kind: 'card',
        title: 'Compte courant',
        brand: 'Visa',
        last4: '4242',
        expiry: '12/28',
      },
    ])
  })

  it('retrouve une identité par nom ou e-mail', () => {
    expect(identityFullName(identity)).toBe('Ada Lovelace')
    expect(searchIdentities(entries, 'lovelace')[0]).toMatchObject({
      id: 'i1',
      kind: 'identity',
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
    })
    expect(searchIdentities(entries, 'ada@example.com')).toHaveLength(1)
    expect(searchIdentities(entries, 'inconnu')).toEqual([])
  })
})

describe('service de page (schéma et port)', () => {
  it('conserve le schéma et le port de la page', () => {
    expect(pageServiceFromUrl('http://127.0.0.1:8099/login?x=1')).toBe(
      'http://127.0.0.1:8099',
    )
    expect(pageServiceFromUrl('https://Example.COM/')).toBe(
      'https://example.com',
    )
    expect(pageServiceFromUrl('https://example.com:443/')).toBe(
      'https://example.com',
    )
    expect(pageServiceFromUrl('example.com')).toBe('')
    expect(pageServiceFromUrl('ftp://example.com')).toBe('')
  })

  it('autorise un élément avec port quand la page envoie son origine', () => {
    const item = { urls: ['http://127.0.0.1:8099'] }
    expect(loginAllowsHost(item, 'http://127.0.0.1:8099')).toBe(true)
    expect(loginAllowsHost(item, 'http://127.0.0.1:3000')).toBe(false)
    // L’hôte seul ne porte pas le port : c’était la cause du refus.
    expect(loginAllowsHost(item, '127.0.0.1')).toBe(false)
  })

  it('refuse un élément HTTPS sur une page HTTP grâce à l’origine', () => {
    const item = { urls: ['https://example.com'] }
    expect(loginAllowsHost(item, 'http://example.com')).toBe(false)
    expect(loginAllowsHost(item, 'https://www.example.com')).toBe(true)
  })

  it('enregistre l’origine de la page plutôt que https://hôte', () => {
    expect(loginUrlForService('http://localhost:3000')).toBe(
      'http://localhost:3000',
    )
    expect(loginUrlForService('example.com')).toBe('https://example.com')
    const saved = { urls: [loginUrlForService('http://localhost:3000')] }
    expect(loginAllowsHost(saved, 'http://localhost:3000')).toBe(true)
  })
})

describe('passkey et méthode dans les résumés (A18)', () => {
  const pk = {
    id: 'pk1',
    vaultId: 'v1',
    type: 'passkey' as const,
    title: 'Passkey · github.com',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    relatedIds: [] as string[],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rpId: 'github.com',
    userHandle: 'h',
    userName: 'studio26',
    credentialId: 'c',
    privateKey: 'JAMAIS-EN-RESUME',
    publicKeyCose: 'pub',
    signCount: 0,
  }

  it('expose hasPasskey/passkeyPriority/signInMethod sans donnée de clé', () => {
    const withMethod = login('10', 'GitHub', 'studio26', ['https://github.com'], {
      customFields: [
        { id: 'f1', label: 'Je me connecte avec', value: 'Passkey', type: 'text', expiresAt: '' },
      ],
    })
    const results = searchLogins([withMethod, pk as unknown as VaultItem], 'github.com')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      id: '10',
      hasPasskey: true,
      passkeyPriority: true,
      signInMethod: 'Passkey',
    })
    expect(JSON.stringify(results)).not.toContain('JAMAIS-EN-RESUME')
    expect(JSON.stringify(results)).not.toContain('credentialId')
  })

  it('préséance douce : après les favoris, avant récence, hors recherche texte', () => {
    const passkeyLogin = login('p', 'Compte Alpha', 'studio26', ['https://github.com'], {
      updatedAt: '2025-01-01T00:00:00.000Z',
    })
    const favorite = login('f', 'Compte Zeta', 'fav-user', ['https://github.com'], {
      favorite: true,
      updatedAt: '2024-01-01T00:00:00.000Z',
    })
    const recent = login('r', 'Compte Milieu', 'recent-user', ['https://github.com'], {
      updatedAt: '2026-06-01T00:00:00.000Z',
    })
    const all = [recent, passkeyLogin, favorite, pk as unknown as VaultItem]
    // Requête d’hôte (site courant) : favori, puis passkey, puis récent.
    expect(searchLogins(all, 'github.com').map((e) => e.id)).toEqual(['f', 'p', 'r'])
    // Liste complète : même préséance.
    expect(searchLogins(all, '').slice(0, 3).map((e) => e.id)).toEqual(['f', 'p', 'r'])
    // Recherche texte libre (« compte » matche les titres) : aucun effet,
    // la récence reprend la main après le favori.
    expect(searchLogins(all, 'compte').map((e) => e.id)).toEqual(['f', 'r', 'p'])
  })

  it('R3 domaine seul : hasPasskey neutre, sans priorité d’ordre', () => {
    const noName = login('n', 'SansNom', '', ['https://github.com'], {
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    const withName = login('m', 'AvecNom', 'studio26', ['https://github.com'], {
      updatedAt: '2025-01-01T00:00:00.000Z',
    })
    const results = searchLogins([withName, noName, pk as unknown as VaultItem], 'github.com')
    const byId = new Map(results.map((e) => [e.id, e]))
    expect(byId.get('n')).toMatchObject({ hasPasskey: true })
    expect(byId.get('n')?.passkeyPriority).toBeUndefined()
    expect(byId.get('m')).toMatchObject({ hasPasskey: true, passkeyPriority: true })
    // Le compte prioritaire passe devant malgré sa date plus ancienne.
    expect(results.map((e) => e.id)).toEqual(['m', 'n'])
  })

  it('compte sans site ou sans identifiant : résumé présent, aucun blocage ajouté', () => {
    const noSite = login('s', 'SansSite', 'ada', [])
    const noUser = login('u', 'SansId', '', ['https://sans-id.example.com'])
    const results = searchLogins([noSite, noUser], '')
    expect(results.map((e) => e.id).sort()).toEqual(['s', 'u'])
    expect(results.find((e) => e.id === 'u')).toMatchObject({ username: '', host: 'sans-id.example.com' })
    expect(results.find((e) => e.id === 's')).toMatchObject({ host: '' })
  })
})
