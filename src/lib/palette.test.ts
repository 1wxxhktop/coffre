import { describe, expect, it } from 'vitest'
import { moveEntry, quickAccessItems, searchPalette, type PaletteAction } from './palette'
import type { LoginItem, VaultItem } from './types'

const NOW = '2026-01-01T00:00:00.000Z'

function login(id: string, title: string, overrides: Partial<LoginItem> = {}): LoginItem {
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
    createdAt: NOW,
    updatedAt: NOW,
    username: '',
    password: '',
    urls: [],
    totp: '',
    ...overrides,
  }
}

const ACTIONS: PaletteAction[] = [
  { id: 'new', label: 'Nouvel élément', keywords: 'creer ajouter' },
  { id: 'lock', label: 'Verrouiller le coffre', keywords: 'lock' },
  { id: 'settings', label: 'Réglages', keywords: 'settings preferences' },
]

const ITEMS: VaultItem[] = [
  login('a', 'Banque Postale', { username: 'ada@exemple.fr' }),
  login('b', 'GitHub', { username: 'ada', urls: ['https://github.com'] }),
  login('c', 'Ma banque en ligne', { password: 'secret-github' }),
  login('d', 'Ancien compte', { deletedAt: NOW }),
  login('e', 'Impôts', { notes: 'banque', customFields: [
    { id: 'f1', label: 'Code', value: 'banque', type: 'hidden' },
  ] }),
]

describe('palette de commandes', () => {
  it('sans requête : toutes les actions et les éléments utilisés récemment', () => {
    const result = searchPalette('', ACTIONS, ITEMS, {
      b: { count: 1, lastUsedAt: 20 },
      a: { count: 5, lastUsedAt: 10 },
      d: { count: 9, lastUsedAt: 30 },
    })
    expect(result.actions).toHaveLength(3)
    // « d » est en corbeille : ignoré même s’il est le plus récent.
    expect(result.items.map((item) => item.id)).toEqual(['b', 'a'])
  })

  it('ignore les accents et la casse', () => {
    expect(searchPalette('reglages', ACTIONS, ITEMS, {}).actions.map((a) => a.id)).toEqual([
      'settings',
    ])
    expect(searchPalette('IMPOTS', ACTIONS, ITEMS, {}).items.map((i) => i.id)).toEqual(['e'])
  })

  it('reconnaît les mots-clés d’une action', () => {
    expect(searchPalette('lock', ACTIONS, ITEMS, {}).actions.map((a) => a.id)).toEqual(['lock'])
  })

  it('classe d’abord les titres qui commencent par la requête', () => {
    expect(searchPalette('banque', ACTIONS, ITEMS, {}).items.map((i) => i.id)).toEqual([
      'a',
      'c',
    ])
  })

  it('cherche dans l’identifiant et l’adresse, jamais dans les secrets', () => {
    expect(searchPalette('ada@exemple', ACTIONS, ITEMS, {}).items.map((i) => i.id)).toEqual(['a'])
    expect(searchPalette('github.com', ACTIONS, ITEMS, {}).items.map((i) => i.id)).toEqual(['b'])
    // « secret-github » est un mot de passe ; « banque » est dans des notes
    // et un champ masqué : aucun des deux ne doit faire remonter l’élément.
    expect(searchPalette('secret-github', ACTIONS, ITEMS, {}).items).toEqual([])
    expect(
      searchPalette('banque', ACTIONS, ITEMS, {}).items.some((item) => item.id === 'e'),
    ).toBe(false)
  })

  it('exige tous les mots de la requête', () => {
    expect(searchPalette('banque ligne', ACTIONS, ITEMS, {}).items.map((i) => i.id)).toEqual(['c'])
    expect(searchPalette('banque zzz', ACTIONS, ITEMS, {}).items).toEqual([])
  })
})

describe('recherche tolérante aux fautes (U22)', () => {
  const ghItems: VaultItem[] = [
    login('gh', 'GitHub', { username: 'ada', urls: ['https://github.com'] }),
    login('gl', 'GitLab', { username: 'ada', urls: ['https://gitlab.com'] }),
    login('net', 'Réseau', { username: 'ada' }),
  ]

  it.each([
    ['gihub', 'gh'], // lettre oubliée
    ['githb', 'gh'], // lettre oubliée
    ['gihtub', 'gh'], // transposition
    ['githubb', 'gh'], // lettre doublée
    ['githhub', 'gh'], // lettre doublée
    ['Github', 'gh'], // casse
    ['resau', 'net'], // lettre oubliée sur un mot accentué (requête sans accent)
  ])('faute courante « %s » retrouve l’élément visé', (query, expectedId) => {
    const ids = searchPalette(query, [], ghItems, {}).items.map((item) => item.id)
    expect(ids[0]).toBe(expectedId)
    expect(ids).toContain(expectedId)
  })

  it('une requête exacte ne laisse pas GitLab devant GitHub', () => {
    expect(searchPalette('github', [], ghItems, {}).items.map((i) => i.id)).toEqual(['gh'])
    expect(searchPalette('gitlab', [], ghItems, {}).items.map((i) => i.id)).toEqual(['gl'])
  })

  it('tolère aussi une faute sur une action, après les actions exactes', () => {
    expect(searchPalette('reglage', ACTIONS, ITEMS, {}).actions.map((a) => a.id)).toEqual([
      'settings',
    ])
    // Une requête exacte reste seule en tête, même avec une action proche.
  })

  it('une faute proche d’un secret ne fait remonter aucun élément', () => {
    expect(searchPalette('secret-github', [], ITEMS, {}).items).toEqual([])
    expect(searchPalette('secrett-github', [], ITEMS, {}).items).toEqual([])
  })

  it('les proches ne s’ajoutent que s’il y a peu de résultats exacts', () => {
    const exacts = (n: number): VaultItem[] =>
      Array.from({ length: n }, (_, index) => login(`b${index}`, `Banque ${index}`))
    const close = login('close', 'Bunque')
    // 4 résultats exacts (< seuil documenté de 5) : le proche est ajouté en dernier.
    const withFour = searchPalette('banque', [], [...exacts(4), close], {}).items.map(
      (item) => item.id,
    )
    expect(withFour).toContain('close')
    expect(withFour[withFour.length - 1]).toBe('close')
    // 5 résultats exacts : déjà assez de résultats, le proche est écarté.
    const withFive = searchPalette('banque', [], [...exacts(5), close], {}).items.map(
      (item) => item.id,
    )
    expect(withFive).not.toContain('close')
    expect(withFive).toHaveLength(5)
  })
})

describe('accès rapide', () => {
  it('garde les éléments les plus utilisés, puis les plus récents', () => {
    expect(
      quickAccessItems(
        ITEMS,
        {
          a: { count: 2, lastUsedAt: 5 },
          c: { count: 1, lastUsedAt: 50 },
          b: { count: 4, lastUsedAt: 20 },
          d: { count: 10, lastUsedAt: 99 },
        },
        2,
      ).map((item) => item.id),
    ).toEqual(['b', 'a'])
    expect(quickAccessItems(ITEMS, {})).toEqual([])
  })

  it('départage à nombre égal par la dernière utilisation', () => {
    expect(
      quickAccessItems(
        ITEMS,
        {
          a: { count: 3, lastUsedAt: 10 },
          b: { count: 3, lastUsedAt: 30 },
          c: { count: 3, lastUsedAt: 20 },
        },
        3,
      ).map((item) => item.id),
    ).toEqual(['b', 'c', 'a'])
  })

  it('limite l’accès rapide aux dix éléments les plus utilisés', () => {
    const items = Array.from({ length: 12 }, (_, index) =>
      login(`item-${index}`, `Élément ${index}`),
    )
    const usage = Object.fromEntries(
      items.map((item, index) => [
        item.id,
        { count: index + 1, lastUsedAt: index },
      ]),
    )
    const result = quickAccessItems(items, usage)
    expect(result).toHaveLength(10)
    expect(result[0].id).toBe('item-11')
    expect(result[9].id).toBe('item-2')
  })
})

describe('déplacement d’un champ', () => {
  it('déplace sans modifier le tableau d’origine', () => {
    const list = ['a', 'b', 'c', 'd']
    expect(moveEntry(list, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveEntry(list, 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(list).toEqual(['a', 'b', 'c', 'd'])
  })

  it('renvoie le même tableau pour un déplacement impossible', () => {
    const list = ['a', 'b']
    expect(moveEntry(list, 0, 0)).toBe(list)
    expect(moveEntry(list, -1, 1)).toBe(list)
    expect(moveEntry(list, 1, 2)).toBe(list)
  })
})
