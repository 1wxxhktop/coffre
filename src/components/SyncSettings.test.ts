// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const vaultMock = vi.hoisted(() => ({
  file: { id: 'f_1' },
  items: [] as unknown[],
  syncPending: false,
  configureSync: vi.fn(),
  configureWebSync: vi.fn(),
  disableSync: vi.fn(),
  syncNow: vi.fn(),
  getItemVersions: vi.fn(),
  updateItem: vi.fn(),
}))

vi.mock('../state/VaultProvider', () => ({
  useVault: () => vaultMock,
}))

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({
    tt: (text: string) => text,
    t: (key: string) => key,
  }),
}))

vi.mock('../state/ToastProvider', () => ({
  useToast: () => ({ toast: () => undefined }),
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn(),
}))

vi.mock('./LanSyncSettings', () => ({
  LanSyncSettings: () => null,
}))

vi.mock('./TravelModeSettings', () => ({
  TravelModeSettings: () => null,
}))

import { SyncSettings } from './SyncSettings'
import type { LoginItem } from '../lib/types'

function loginItem(overrides: Partial<LoginItem> = {}): LoginItem {
  return {
    id: 'i_1',
    vaultId: 'v_1',
    type: 'login',
    title: 'GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    username: 'alice',
    password: 'secret-actuel',
    urls: [],
    totp: '',
    ...overrides,
  }
}

describe('SyncSettings — conflits à examiner', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    vaultMock.getItemVersions.mockReset().mockResolvedValue([])
    vaultMock.updateItem.mockReset().mockImplementation(async (item: LoginItem) => item)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
    localStorage.clear()
  })

  it('compte les éléments porteurs d’un marqueur et ouvre le dialogue', async () => {
    vaultMock.items = [
      loginItem({
        syncConflict: {
          versionId: 'ivc_perdante',
          rev: 3,
          writer: 'appareil-b',
          at: '2026-12-09T10:00:00.000Z',
        },
      }),
      loginItem({ id: 'i_2', title: 'Sans conflit' }),
    ]
    act(() => {
      root.render(createElement(SyncSettings))
    })
    await act(async () => {})

    const text = document.body.textContent ?? ''
    expect(text).toContain('Conflits à examiner')
    expect(text).toContain('1 élément(s) avec un conflit de synchronisation')
    expect(text).toContain('GitHub')
    expect(text).not.toContain('Sans conflit')

    const button = [...document.querySelectorAll('button')].find((entry) =>
      entry.textContent?.trim().startsWith('Examiner'),
    )
    expect(button).toBeDefined()
    act(() => {
      button?.click()
    })
    await act(async () => {})

    expect(document.body.textContent ?? '').toContain('Conflit de synchronisation')
    expect(vaultMock.getItemVersions).toHaveBeenCalledWith('i_1')
  })

  it('n’affiche pas la section quand aucun élément ne porte de marqueur', async () => {
    vaultMock.items = [loginItem({ id: 'i_2', title: 'Sans conflit' })]
    act(() => {
      root.render(createElement(SyncSettings))
    })
    await act(async () => {})

    const text = document.body.textContent ?? ''
    expect(text).not.toContain('Conflits à examiner')
    expect(text).not.toContain('Examiner')
  })

  it('ne compte pas les éléments en corbeille parmi les conflits à examiner', async () => {
    const marker = {
      versionId: 'ivc_perdante',
      rev: 3,
      writer: 'appareil-b',
      at: '2026-12-09T10:00:00.000Z',
    }
    vaultMock.items = [
      loginItem({ syncConflict: { ...marker } }),
      loginItem({
        id: 'i_corbeille',
        title: 'ElementEnCorbeille',
        deletedAt: '2026-12-09T11:00:00.000Z',
        syncConflict: { ...marker },
      }),
    ]
    act(() => {
      root.render(createElement(SyncSettings))
    })
    await act(async () => {})

    const text = document.body.textContent ?? ''
    expect(text).toContain('1 élément(s) avec un conflit de synchronisation')
    expect(text).not.toContain('ElementEnCorbeille')
  })

  it('n’affiche pas la section si seul un élément en corbeille porte un marqueur', async () => {
    vaultMock.items = [
      loginItem({
        id: 'i_corbeille',
        title: 'ElementEnCorbeille',
        deletedAt: '2026-12-09T11:00:00.000Z',
        syncConflict: {
          versionId: 'ivc_perdante',
          rev: 3,
          writer: 'appareil-b',
          at: '2026-12-09T10:00:00.000Z',
        },
      }),
    ]
    act(() => {
      root.render(createElement(SyncSettings))
    })
    await act(async () => {})

    const text = document.body.textContent ?? ''
    expect(text).not.toContain('Conflits à examiner')
    expect(text).not.toContain('ElementEnCorbeille')
  })
})
