import { describe, expect, it } from 'vitest'
import {
  isQuickWindowVisibleForBlurLock,
  isStaleQuickResponse,
  quickCopyFieldForAltCode,
  quickCopyFieldForKey,
  quickItemMeta,
  searchQuickItems,
  setQuickWindowVisibleForBlurLock,
  shouldLockOnMainBlur,
} from './quickSearch'
import type { VaultItem } from './types'
import type { UsageMap } from './usage'

function login(overrides: Record<string, unknown> = {}): VaultItem {
  return {
    id: 'item-1',
    vaultId: 'vault-1',
    type: 'login',
    title: 'GitHub',
    username: 'marie@example.fr',
    password: 'secret-a-ne-pas-diffuser',
    urls: ['https://github.com'],
    totp: 'otpauth://totp/x?secret=ABC',
    notes: 'note secrete',
    tags: [],
    favorite: false,
    customFields: [],
    attachments: [],
    relatedIds: [],
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as unknown as VaultItem
}

describe('quickItemMeta', () => {
  it('ne projette que les métadonnées affichées, jamais de secret', () => {
    const meta = quickItemMeta(login())
    expect(meta).toEqual({
      id: 'item-1',
      title: 'GitHub',
      type: 'login',
      username: 'marie@example.fr',
      url: 'https://github.com',
      hasTotp: true,
    })
    const serialized = JSON.stringify(meta)
    expect(serialized).not.toContain('secret-a-ne-pas-diffuser')
    expect(serialized).not.toContain('note secrete')
    expect(serialized).not.toContain('otpauth')
  })

  it('masque identifiant et adresse hors connexion', () => {
    const meta = quickItemMeta(
      login({ type: 'note', title: 'Idées', body: 'texte' }),
    )
    expect(meta.username).toBe('')
    expect(meta.url).toBe('')
    expect(meta.hasTotp).toBe(false)
  })
})

describe('searchQuickItems', () => {
  const usage: UsageMap = {
    'item-1': {
      count: 3,
      lastUsedAt: 1767225600000,
    },
  }

  it('cherche par titre, identifiant et adresse, sans secret', () => {
    expect(searchQuickItems('git', [login()], {}).map((item) => item.id)).toEqual(['item-1'])
    expect(searchQuickItems('marie@', [login()], {}).map((item) => item.id)).toEqual(['item-1'])
    expect(searchQuickItems('github.com', [login()], {}).map((item) => item.id)).toEqual(['item-1'])
    expect(searchQuickItems('introuvable-xyz', [login()], {})).toEqual([])
    expect(searchQuickItems('secret-a-ne-pas', [login()], {})).toEqual([])
  })

  it('propose les récents à vide', () => {
    expect(searchQuickItems('', [login()], usage).map((item) => item.id)).toEqual(['item-1'])
    expect(searchQuickItems('', [login()], {})).toEqual([])
  })
})

describe('quickCopyFieldForKey', () => {
  it('mappe i/p/t comme U21', () => {
    expect(quickCopyFieldForKey('i')).toBe('username')
    expect(quickCopyFieldForKey('p')).toBe('password')
    expect(quickCopyFieldForKey('t')).toBe('totp')
    expect(quickCopyFieldForKey('P')).toBe('password')
  })

  it('ignore les autres touches, Entrée comprise', () => {
    expect(quickCopyFieldForKey('Enter')).toBeNull()
    expect(quickCopyFieldForKey('x')).toBeNull()
    expect(quickCopyFieldForKey('ArrowDown')).toBeNull()
  })
})

describe('quickCopyFieldForAltCode (macOS, Alt composée)', () => {
  it('utilise event.code, jamais la touche composée', () => {
    expect(quickCopyFieldForAltCode('KeyI')).toBe('username')
    expect(quickCopyFieldForAltCode('KeyP')).toBe('password')
    expect(quickCopyFieldForAltCode('KeyT')).toBe('totp')
    expect(quickCopyFieldForAltCode('KeyX')).toBeNull()
    expect(quickCopyFieldForAltCode('i')).toBeNull()
  })

  it('ne déclenche rien pendant une composition IME', () => {
    expect(quickCopyFieldForAltCode('KeyP', true)).toBeNull()
    expect(quickCopyFieldForAltCode('KeyP', false)).toBe('password')
  })
})

describe('isStaleQuickResponse (requestId de même époque)', () => {
  it('rejette une époque révolue', () => {
    expect(isStaleQuickResponse({ epoch: 1, requestId: 9 }, 2, 3)).toBe(true)
  })

  it('accepte une époque nouvelle quel que soit le requestId', () => {
    expect(isStaleQuickResponse({ epoch: 3, requestId: 0 }, 2, 7)).toBe(false)
    expect(isStaleQuickResponse({ epoch: 3 }, 2, 7)).toBe(false)
  })

  it('rejette même époque avec requestId inférieur au courant', () => {
    expect(isStaleQuickResponse({ epoch: 2, requestId: 4 }, 2, 7)).toBe(true)
    expect(isStaleQuickResponse({ epoch: 2, requestId: 7 }, 2, 7)).toBe(false)
    expect(isStaleQuickResponse({ epoch: 2, requestId: 8 }, 2, 7)).toBe(false)
    expect(isStaleQuickResponse({ epoch: 2 }, 2, 7)).toBe(false)
  })
})

describe('exemption blur-lock pendant la mini-fenêtre visible', () => {
  it('ne verrouille pas au blur de main quand la mini est visible', () => {
    setQuickWindowVisibleForBlurLock(true)
    expect(isQuickWindowVisibleForBlurLock()).toBe(true)
    expect(shouldLockOnMainBlur(true, isQuickWindowVisibleForBlurLock())).toBe(false)
    setQuickWindowVisibleForBlurLock(false)
    expect(isQuickWindowVisibleForBlurLock()).toBe(false)
    expect(shouldLockOnMainBlur(true, isQuickWindowVisibleForBlurLock())).toBe(true)
    expect(shouldLockOnMainBlur(false, false)).toBe(false)
  })
})