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
    phishing: [],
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

  function render(
    items: LoginItem[],
    report: SecurityReport = securityReport(),
    syncPending = false,
  ) {
    act(() => {
      root.render(
        createElement(Dashboard, {
          items,
          usage: {},
          securityReport: report,
          backupAlert: null,
          readOnly: false,
          syncPending,
          lastSavedAt: null,
          onNewItem: vi.fn(),
          onGeneratePassword: vi.fn(),
          onOpenSecurity: vi.fn(),
          onOpenItem: vi.fn(),
          onOpenCategory: vi.fn(),
          onOpenFilter: vi.fn(),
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

  it('U19 coffre rempli : récents puis trois actions de sécurité, sans stats ni premiers pas', () => {
    const weak = loginItem({ id: 'i_weak', title: 'Faible' })
    const no2fa = loginItem({ id: 'i_no2fa', title: 'Sans 2FA' })
    const passkey = loginItem({ id: 'i_passkey', title: 'Passkey' })
    const old = loginItem({ id: 'i_old', title: 'Ancien' })
    const report = securityReport()
    report.weak = [weak]
    report.no2fa = [no2fa]
    report.passkeyAvailable = [passkey]
    report.old = [old]
    render([weak, no2fa, passkey, old], report)

    expect(document.querySelector('.dashboard__stats')).toBeNull()
    expect(document.querySelector('.dashboard__quick-actions')).toBeNull()
    expect(document.querySelector('[data-first-steps]')).toBeNull()
    expect(document.body.textContent ?? '').not.toContain('Points d’attention')

    const recents = document.querySelector('[data-dashboard-recents]')
    const actions = document.querySelector('[data-security-actions]')
    expect(recents).not.toBeNull()
    expect(actions).not.toBeNull()
    // Ordre DOM : récents avant actions de sécurité.
    const following =
      recents && actions
        ? recents.compareDocumentPosition(actions) &
          Node.DOCUMENT_POSITION_FOLLOWING
        : 0
    expect(following).toBeTruthy()

    const labels = [...document.querySelectorAll('[data-security-actions] .dashboard-watch__row strong')].map(
      (el) => el.textContent?.trim(),
    )
    // Trois premières catégories non vides, dans l’ordre des points
    // d’attention ; la quatrième (« Non modifiés depuis un an ») est coupée.
    expect(labels).toEqual([
      'Mots de passe faibles',
      'Sans double authentification',
      'Passkey disponible',
    ])
    const counters = [...document.querySelectorAll('[data-security-actions] .dashboard-watch__count')].map(
      (el) => el.textContent?.trim(),
    )
    expect(counters).toEqual(['1', '1', '1'])
    expect(document.body.textContent ?? '').toContain('Actions de sécurité')
    expect(document.body.textContent ?? '').toContain(
      'Les signaux qui demandent votre attention, par priorité.',
    )
    expect(document.body.textContent ?? '').toContain('Voir le bilan de sécurité')
  })

  it('U19 masque le bloc sécurité quand aucune catégorie n’est non vide', () => {
    render([loginItem({ id: 'i_1' })])
    expect(document.querySelector('[data-security-actions]')).toBeNull()
    expect(document.querySelector('[data-dashboard-recents]')).not.toBeNull()
  })

  it('U19 affiche Stockage seulement quand la synchronisation demande une action', () => {
    render([loginItem({ id: 'i_1' })], securityReport(), false)
    expect(document.body.textContent ?? '').not.toContain('Synchronisation en attente')
    render([loginItem({ id: 'i_1' })], securityReport(), true)
    expect(document.body.textContent ?? '').toContain('Synchronisation en attente')
  })

  it('U19 coffre vide : premiers pas complets conservés, aucun bloc rempli', () => {
    render([])
    expect(document.querySelector('[data-first-steps]')).not.toBeNull()
    expect(document.querySelector('.dashboard__stats')).toBeNull()
    expect(document.querySelector('[data-dashboard-recents]')).toBeNull()
    expect(document.querySelector('[data-security-actions]')).toBeNull()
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
