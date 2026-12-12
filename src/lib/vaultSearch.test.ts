import { describe, expect, it } from 'vitest'
import {
  FUZZY_FALLBACK_MAX_EXACT_RESULTS,
  buildSearchIndex,
  closeSearchScore,
  normalizeSearchText,
  searchQueryWords,
  searchableText,
  shouldSearchCloseMatches,
} from './vaultSearch'
import type { LoginItem, NoteItem } from './types'

function login(overrides: Partial<LoginItem> = {}): LoginItem {
  return {
    id: 'login-1',
    vaultId: 'vault-1',
    type: 'login',
    title: 'Café GitHub',
    favorite: false,
    notes: '',
    tags: ['Travail'],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    username: 'Ada@Example.com',
    password: 'secret-à-ne-pas-indexer',
    urls: ['https://github.com/ada'],
    totp: '',
    ...overrides,
  }
}

describe('index de recherche du coffre', () => {
  it('normalise la casse et les accents', () => {
    expect(normalizeSearchText('Café ÉLAN')).toBe('cafe elan')
  })

  it('trouve un titre accentué avec une requête sans accent', () => {
    const item = login()
    const index = buildSearchIndex([item])
    expect(index.get(item.id)).toContain('cafe github')
    expect(index.get(item.id)).toContain('travail')
    expect(index.get(item.id)).toContain('ada@example.com')
  })

  it('n’indexe jamais les valeurs secrètes', () => {
    const item = login({
      customFields: [
        {
          id: 'field-1',
          label: 'Code de secours',
          type: 'password',
          value: 'code-très-secret',
        },
        {
          id: 'field-2',
          label: 'Environnement',
          type: 'text',
          value: 'production',
        },
      ],
    })
    const text = searchableText(item)
    expect(text).not.toContain('secret-à-ne-pas-indexer')
    expect(text).not.toContain('code-très-secret')
    expect(text).toContain('code de secours')
    expect(text).toContain('production')
  })

  it('ajoute les champs spécifiques au type', () => {
    const note: NoteItem = {
      id: 'note-1',
      vaultId: 'vault-1',
      type: 'note',
      title: 'Wi-Fi maison',
      favorite: false,
      notes: 'Box au salon',
      tags: [],
      customFields: [],
      attachments: [],
      deletedAt: null,
      expiresAt: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    expect(searchableText(note)).toContain('wi-fi maison')
    expect(searchableText(note)).toContain('box au salon')
  })
})

describe('recherche tolérante aux fautes (U22) — logique de liste', () => {
  const haystack = 'cafe github travail https github com ada@example.com'

  it('score 0 quand tous les mots sont présents tels quels', () => {
    expect(closeSearchScore(haystack, ['github', 'ada'])).toBe(0)
    expect(closeSearchScore(haystack, searchQueryWords('github ada'))).toBe(0)
  })

  it.each([
    ['gihub', 1], // lettre oubliée
    ['githb', 1], // lettre oubliée
    ['gihtub', 1], // transposition
    ['githubb', 1], // lettre doublée
    ['githhub', 1], // lettre doublée
  ])('« %s » est à distance %i de « github »', (word, expected) => {
    expect(closeSearchScore(haystack, [word])).toBe(expected)
  })

  it('tolère deux erreurs sur un mot long (au-delà de 6 lettres)', () => {
    // production → produtionn : lettre oubliée + lettre doublée.
    expect(closeSearchScore('production', ['produtionn'])).toBe(2)
    // …mais pas trois.
    expect(closeSearchScore('production', ['produtionnn'])).toBeNull()
  })

  it('exige chaque mot de la requête, exact ou proche', () => {
    expect(closeSearchScore(haystack, ['gihub', 'travail'])).toBe(1)
    expect(closeSearchScore(haystack, ['gihub', 'zzz'])).toBeNull()
    expect(closeSearchScore(haystack, [])).toBeNull()
  })

  it('reste bornée : GitLab n’est pas un proche de GitHub', () => {
    // github → gitlab : deux substitutions sur 6 lettres (1 erreur tolérée).
    expect(closeSearchScore('gitlab', ['github'])).toBeNull()
    expect(closeSearchScore('github', ['gitlab'])).toBeNull()
    // Mot trop court : pas de rapprochement.
    expect(closeSearchScore(haystack, ['gt'])).toBeNull()
  })

  it('aucun secret ne devient trouvable par une faute approchante', () => {
    const text = searchableText(login())
    // Le mot de passe et sa faute (« secrett ») ne sont pas dans l’index.
    expect(closeSearchScore(text, ['secrett'])).toBeNull()
    expect(closeSearchScore(text, searchQueryWords('secret a ne pas indexer'))).toBeNull()
  })

  it('les proches ne sont cherchés qu’en dessous du seuil documenté', () => {
    expect(FUZZY_FALLBACK_MAX_EXACT_RESULTS).toBe(5)
    expect(shouldSearchCloseMatches(0)).toBe(true)
    expect(shouldSearchCloseMatches(FUZZY_FALLBACK_MAX_EXACT_RESULTS - 1)).toBe(true)
    expect(shouldSearchCloseMatches(FUZZY_FALLBACK_MAX_EXACT_RESULTS)).toBe(false)
    expect(shouldSearchCloseMatches(50)).toBe(false)
  })
})

