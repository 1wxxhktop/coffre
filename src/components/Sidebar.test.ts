// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('../state/SettingsProvider', () => ({
  useSettings: () => ({ settings: { autoLockMinutes: 0 } }),
}))

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params?.count !== undefined ? key + ':' + params.count : key,
    tt: (text: string) => text,
  }),
}))

vi.mock('../hooks/useMediaQuery', () => ({
  useMediaQuery: () => false,
}))

import { Sidebar } from './Sidebar'
import type { SecurityReport } from '../lib/security'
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

const MARKER = {
  versionId: 'ivc_perdante',
  rev: 3,
  writer: 'appareil-b',
  at: '2026-12-09T10:00:00.000Z',
}

function securityReport(): SecurityReport {
  return {
    total: 0,
    score: 100,
    scoreLabel: 'Excellent',
    scoreReason: 'Aucune connexion analysée.',
    weak: [],
    reused: [],
    similar: [],
    old: [],
    no2fa: [],
    passkeyAvailable: [],
    noHttps: [],
    duplicates: [],
    incomplete: [],
    breached: [],
    strongCount: 0,
    mediumCount: 0,
    affected: 0,
    weakOrReusedCount: 0,
    issueIds: [],
  }
}

describe('Sidebar — badge des conflits de synchronisation', () => {
  let container: HTMLDivElement
  let root: Root
  let onOpenSettings: Mock<(page?: 'sync') => void>
  let onClose: Mock<() => void>

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    onOpenSettings = vi.fn<(page?: 'sync') => void>()
    onClose = vi.fn<() => void>()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function render(items: LoginItem[], vaultFilter: 'all' | string = 'all') {
    act(() => {
      root.render(
        createElement(Sidebar, {
          vaults: [],
          items,
          usage: {},
          filter: 'all',
          vaultFilter,
          open: false,
          collapsed: false,
          dashboardActive: false,
          onOpenDashboard: vi.fn(),
          onFilterChange: vi.fn(),
          onVaultChange: vi.fn(),
          onAddVault: vi.fn(),
          onRenameVault: vi.fn(),
          onDeleteVault: vi.fn(),
          onOpenSettings,
          onOpenSecurity: vi.fn(),
          onOpenGenerator: vi.fn(),
          securityReport: securityReport(),
          syncPending: false,
          onLock: vi.fn(),
          onClose,
        }),
      )
    })
  }

  function conflictButton(): HTMLButtonElement | undefined {
    return [...document.querySelectorAll('button')].find((entry) =>
      entry.getAttribute('aria-label')?.startsWith('Conflits à examiner'),
    ) as HTMLButtonElement | undefined
  }

  it('affiche le badge compteur et ouvre les réglages au clic', () => {
    render([
      loginItem({ id: 'i_1', syncConflict: { ...MARKER } }),
      loginItem({ id: 'i_2', title: 'Deuxième', syncConflict: { ...MARKER } }),
      loginItem({ id: 'i_3', title: 'Sans conflit' }),
    ])
    const button = conflictButton()
    expect(button).toBeDefined()
    expect(button?.querySelector('.sidebar__count')?.textContent).toBe('2')
    act(() => {
      button?.click()
    })
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    expect(onOpenSettings).toHaveBeenCalledWith('sync')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ouvre les réglages sur la page générale, pas sur la synchronisation', () => {
    render([loginItem({ id: 'i_1' })])
    act(() => {
      document.querySelector<HTMLButtonElement>('.sidebar__action--settings')?.click()
    })
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    expect(onOpenSettings).toHaveBeenCalledWith()
  })

  it('n’affiche pas le badge sans conflit en attente', () => {
    render([loginItem({ id: 'i_1' })])
    expect(conflictButton()).toBeUndefined()
  })

  it('ne compte pas les éléments en corbeille', () => {
    render([
      loginItem({
        id: 'i_corbeille',
        deletedAt: '2026-12-09T11:00:00.000Z',
        syncConflict: { ...MARKER },
      }),
    ])
    expect(conflictButton()).toBeUndefined()
  })

  it('limite le badge au coffre sélectionné dans la barre latérale', () => {
    render([loginItem({ id: 'i_1', syncConflict: { ...MARKER } })], 'v_2')
    expect(conflictButton()).toBeUndefined()
  })
})
