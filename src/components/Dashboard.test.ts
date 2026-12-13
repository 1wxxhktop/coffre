// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'

vi.mock('../state/SettingsProvider', () => ({
  useSettings: () => ({ settings: { backupLastSuccessAt: null } }),
}))

vi.mock('../state/VaultProvider', () => ({
  useVault: () => ({ file: null }),
}))

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({
    tt: (text: string) => text,
    t: (key: string) => key,
  }),
}))

import { Dashboard } from './Dashboard'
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

describe('Dashboard — conflits de synchronisation à examiner', () => {
  let container: HTMLDivElement
  let root: Root
  let onOpenSettings: Mock<() => void>

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    onOpenSettings = vi.fn<() => void>()
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function render(items: LoginItem[]) {
    act(() => {
      root.render(
        createElement(Dashboard, {
          vaults: [],
          items,
          usage: {},
          securityReport: securityReport(),
          expiryEvents: [],
          backupAlert: null,
          readOnly: false,
          syncPending: false,
          lastSavedAt: null,
          onNewItem: vi.fn(),
          onGeneratePassword: vi.fn(),
          onOpenSecurity: vi.fn(),
          onOpenItem: vi.fn(),
          onOpenCategory: vi.fn(),
          onOpenFilter: vi.fn(),
          onOpenVault: vi.fn(),
          onAddVault: vi.fn(),
          onOpenSettings,
        }),
      )
    })
  }

  it('affiche le point d’attention et ouvre les réglages au clic', () => {
    render([
      loginItem({ id: 'i_1', syncConflict: { ...MARKER } }),
      loginItem({ id: 'i_2', title: 'Deuxième', syncConflict: { ...MARKER } }),
    ])
    const text = document.body.textContent ?? ''
    expect(text).toContain('Conflits à examiner')
    expect(text).toContain('2 éléments présentent un conflit de synchronisation à examiner dans vos coffres.')
    const button = [...document.querySelectorAll('button')].find(
      (entry) => entry.textContent?.trim() === 'Examiner',
    )
    expect(button).toBeDefined()
    act(() => {
      button?.click()
    })
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('adapte le texte au singulier', () => {
    render([loginItem({ id: 'i_1', syncConflict: { ...MARKER } })])
    expect(document.body.textContent ?? '').toContain(
      'Un élément présente un conflit de synchronisation à examiner dans vos coffres.',
    )
  })

  it('n’affiche rien sans conflit, y compris en corbeille', () => {
    render([
      loginItem({ id: 'i_1' }),
      loginItem({
        id: 'i_corbeille',
        deletedAt: '2026-12-09T11:00:00.000Z',
        syncConflict: { ...MARKER },
      }),
    ])
    expect(document.body.textContent ?? '').not.toContain('Conflits à examiner')
  })
})
