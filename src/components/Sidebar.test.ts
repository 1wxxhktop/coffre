// @vitest-environment jsdom
import { act, createElement, useState } from 'react'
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
import type { ItemFilter } from '../lib/filters'
import type { SecurityReport } from '../lib/security'
import type { LoginItem, VaultItem } from '../lib/types'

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

// Harnais fidèle au parent réel : le filtre appliqué déclenche un nouveau
// rendu dans le même commit que le clic clavier (extraction du bouton).
function SidebarHarness({ items }: { items: LoginItem[] }) {
  const [currentFilter, setCurrentFilter] = useState<ItemFilter>('all')
  return createElement(Sidebar, {
    vaults: [],
    items,
    usage: {},
    filter: currentFilter,
    vaultFilter: 'all',
    open: false,
    collapsed: false,
    dashboardActive: false,
    onOpenDashboard: () => undefined,
    onFilterChange: setCurrentFilter,
    onVaultChange: () => undefined,
    onAddVault: () => undefined,
    onRenameVault: () => undefined,
    onDeleteVault: () => undefined,
    onOpenSettings: () => undefined,
    onOpenSecurity: () => undefined,
    onOpenGenerator: () => undefined,
    securityReport: securityReport(),
    syncPending: false,
    onLock: () => undefined,
    onClose: () => undefined,
  })
}

describe('Sidebar — badge des conflits de synchronisation', () => {
  let container: HTMLDivElement
  let root: Root
  let onOpenSettings: Mock<(page?: 'sync') => void>
  let onClose: Mock<() => void>

  beforeEach(() => {
    localStorage.clear()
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

  function render(
    items: LoginItem[],
    vaultFilter: 'all' | string = 'all',
    filter: ItemFilter = 'all',
    dashboardActive = false,
    collapsed = false,
    onFilterChange: (id: ItemFilter) => void = () => undefined,
  ) {
    act(() => {
      root.render(
        createElement(Sidebar, {
          vaults: [],
          items,
          usage: {},
          filter,
          vaultFilter,
          open: false,
          collapsed,
          dashboardActive,
          onOpenDashboard: vi.fn(),
          onFilterChange,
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

  function toggle(): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>('[data-other-types-toggle]')
  }
  function group(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[data-other-types-group]')
  }
  function itemButton(key: string): HTMLButtonElement | undefined {
    return [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (entry) => entry.getAttribute('aria-label') === key,
    )
  }

  it('U19 regroupe les types vides sous « Autres types » replié par défaut', () => {
    render([loginItem({ id: 'i_1' })])
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false')
    expect(group()?.hidden).toBe(true)
    expect(group()?.contains(itemButton('filter.note') ?? null)).toBe(true)
    expect(group()?.contains(itemButton('filter.wifi') ?? null)).toBe(true)
    expect(group()?.contains(itemButton('filter.login') ?? null)).toBe(false)
    expect(itemButton('filter.login')).toBeDefined()
  })

  it('U19 déplie/replie au clavier par le bouton natif et persiste la préférence', () => {
    render([loginItem({ id: 'i_1' })])
    const button = toggle()
    expect(button).not.toBeNull()
    button?.focus()
    expect(document.activeElement).toBe(button)
    act(() => {
      button?.click()
    })
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true')
    expect(group()?.hidden).toBe(false)
    expect(localStorage.getItem('coffre:sidebar-other-types:expanded:v1')).toBe('1')
    act(() => {
      toggle()?.click()
    })
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false')
    expect(group()?.hidden).toBe(true)
    expect(localStorage.getItem('coffre:sidebar-other-types:expanded:v1')).toBeNull()
  })

  it('U19 relit la préférence dépliée au montage', () => {
    localStorage.setItem('coffre:sidebar-other-types:expanded:v1', '1')
    render([loginItem({ id: 'i_1' })])
    expect(toggle()?.getAttribute('aria-expanded')).toBe('true')
    expect(group()?.hidden).toBe(false)
  })

  it('U19 garde le type affiché vide visible hors groupe sans toucher à la préférence', () => {
    render([loginItem({ id: 'i_1' })], 'all', 'wifi')
    const wifi = itemButton('filter.wifi')
    expect(wifi).toBeDefined()
    expect(group()?.contains(wifi ?? null)).toBe(false)
    expect(wifi?.classList.contains('is-active')).toBe(true)
    expect(wifi?.getAttribute('aria-current')).toBe('page')
    expect(toggle()?.getAttribute('aria-expanded')).toBe('false')
    expect(localStorage.getItem('coffre:sidebar-other-types:expanded:v1')).toBeNull()
    // Sur l’accueil, aucun type n’est affiché : Wi-Fi retourne dans le groupe.
    render([loginItem({ id: 'i_1' })], 'all', 'wifi', true)
    expect(group()?.contains(itemButton('filter.wifi') ?? null)).toBe(true)
  })

  it('U19 sort un type du groupe dès son premier élément', () => {
    render([loginItem({ id: 'i_1' })])
    expect(group()?.contains(itemButton('filter.note') ?? null)).toBe(true)
    const note = {
      ...loginItem({ id: 'i_note', title: 'Note' }),
      type: 'note',
    } as unknown as LoginItem
    render([loginItem({ id: 'i_1' }), note])
    const noteButton = itemButton('filter.note')
    expect(noteButton).toBeDefined()
    expect(group()?.contains(noteButton ?? null)).toBe(false)
    expect(noteButton?.querySelector('.sidebar__count')?.textContent).toBe('1')
  })

  it('U19 masque les compteurs à zéro des vues directes', () => {
    render([loginItem({ id: 'i_1' })])
    // « Tous les éléments » compte 1 ; « Corbeille » à zéro n’affiche rien.
    expect(itemButton('filter.trash')?.querySelector('.sidebar__count')).toBeNull()
  })

  it('U19 rail 64 px replié : bascule « Autres types » nommée, groupe présent', () => {
    render([loginItem({ id: 'i_1' })], 'all', 'all', false, true)
    const button = toggle()
    expect(button).not.toBeNull()
    expect(button?.getAttribute('aria-label')).toBe('sidebar.otherTypes')
    expect(button?.getAttribute('aria-expanded')).toBe('false')
    expect(group()).not.toBeNull()
    expect(group()?.contains(itemButton('filter.wifi') ?? null)).toBe(true)
  })

  it('U19 activation clavier d’un type groupé : le focus suit le bouton extrait', () => {
    act(() => {
      root.render(
        createElement(SidebarHarness, { items: [loginItem({ id: 'i_1' })] }),
      )
    })
    act(() => {
      toggle()?.click()
    })
    const wifi = itemButton('filter.wifi')
    expect(group()?.contains(wifi ?? null)).toBe(true)
    wifi?.focus()
    expect(document.activeElement).toBe(wifi)
    // Entrée/Espace sur un bouton natif = clic detail 0 ; le harnais applique
    // le filtre comme le parent réel, React extrait le bouton du groupe.
    act(() => {
      wifi?.click()
    })
    const extracted = itemButton('filter.wifi')
    expect(extracted).toBeDefined()
    expect(group()?.contains(extracted ?? null)).toBe(false)
    expect(document.activeElement).toBe(extracted)
  })
})

describe('Sidebar — section Épinglés (C11)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function pinnedItem(overrides: Partial<LoginItem>): LoginItem {
    return loginItem(overrides)
  }

  function renderSidebar(
    items: LoginItem[],
    handlers: {
      onOpenItem?: (itemId: string) => void
      onReorderPinned?: (itemId: string, direction: -1 | 1) => void
      canReorderPinnedItem?: (item: VaultItem) => boolean
    } = {},
  ) {
    act(() => {
      root.render(
        createElement(Sidebar, {
          vaults: [],
          items,
          usage: {},
          filter: 'all',
          vaultFilter: 'all',
          open: false,
          collapsed: false,
          dashboardActive: false,
          onOpenDashboard: () => undefined,
          onFilterChange: () => undefined,
          onVaultChange: () => undefined,
          onAddVault: () => undefined,
          onRenameVault: () => undefined,
          onDeleteVault: () => undefined,
          onOpenSettings: () => undefined,
          onOpenSecurity: () => undefined,
          onOpenGenerator: () => undefined,
          securityReport: securityReport(),
          syncPending: false,
          onLock: () => undefined,
          onClose: () => undefined,
          ...handlers,
        }),
      )
    })
  }

  function pinnedTitles(): string[] {
    return Array.from(
      container.querySelectorAll<HTMLElement>('[data-pinned-id]'),
    ).map((entry) => entry.getAttribute('data-pin-title') ?? '')
  }

  it('liste les épinglés dans l’ordre, sans la corbeille ni les non-épinglés', () => {
    renderSidebar(
      [
        pinnedItem({ id: 'i_2', title: 'Beta', pinnedAt: '2026-12-10T10:00:00.000Z' }),
        pinnedItem({ id: 'i_1', title: 'Alpha', pinnedAt: '2026-12-09T10:00:00.000Z' }),
        pinnedItem({ id: 'i_3', title: 'Corbeille', pinnedAt: '2026-12-08T10:00:00.000Z', deletedAt: '2026-12-11T10:00:00.000Z' }),
        pinnedItem({ id: 'i_4', title: 'Simple' }),
      ],
      { onOpenItem: () => undefined },
    )
    expect(pinnedTitles()).toEqual(['Alpha', 'Beta'])
  })

  it('sans épinglé, aucune section', () => {
    renderSidebar([pinnedItem({ id: 'i_1', title: 'Alpha' })], {
      onOpenItem: () => undefined,
    })
    expect(container.querySelector('[data-pinned-section]')).toBeNull()
  })

  it('activer une entrée ouvre l’élément', () => {
    const onOpenItem = vi.fn<(itemId: string) => void>()
    renderSidebar(
      [pinnedItem({ id: 'i_1', title: 'Alpha', pinnedAt: '2026-12-09T10:00:00.000Z' })],
      { onOpenItem },
    )
    const entry = container.querySelector<HTMLElement>('[data-pinned-open="i_1"]')
    act(() => {
      entry?.click()
    })
    expect(onOpenItem).toHaveBeenCalledWith('i_1')
  })

  it('monter et descendre appellent le réordonnancement, extrémités désactivées', () => {
    const onReorderPinned = vi.fn<(itemId: string, direction: -1 | 1) => void>()
    renderSidebar(
      [
        pinnedItem({ id: 'i_1', title: 'Alpha', pinnedAt: '2026-12-09T10:00:00.000Z' }),
        pinnedItem({ id: 'i_2', title: 'Beta', pinnedAt: '2026-12-10T10:00:00.000Z' }),
      ],
      { onOpenItem: () => undefined, onReorderPinned },
    )
    const upAlpha = container.querySelector<HTMLButtonElement>('[data-pin-move="up"][data-pin-id="i_1"]')
    const downAlpha = container.querySelector<HTMLButtonElement>('[data-pin-move="down"][data-pin-id="i_1"]')
    const downBeta = container.querySelector<HTMLButtonElement>('[data-pin-move="down"][data-pin-id="i_2"]')
    expect(upAlpha?.disabled).toBe(true)
    expect(downBeta?.disabled).toBe(true)
    act(() => {
      downAlpha?.click()
    })
    const upBeta = container.querySelector<HTMLButtonElement>('[data-pin-move="up"][data-pin-id="i_2"]')
    act(() => {
      upBeta?.click()
    })
    expect(onReorderPinned.mock.calls).toEqual([
      ['i_1', 1],
      ['i_2', -1],
    ])
  })

  it('boutons absents pour une épingle en lecture seule, présents sinon (C11 correctif)', () => {
    const onReorderPinned = vi.fn<(itemId: string, direction: -1 | 1) => void>()
    renderSidebar(
      [
        pinnedItem({ id: 'i_1', title: 'Alpha', vaultId: 'v_write', pinnedAt: '2026-12-09T10:00:00.000Z' }),
        pinnedItem({ id: 'i_2', title: 'Beta', vaultId: 'v_read', pinnedAt: '2026-12-10T10:00:00.000Z' }),
      ],
      {
        onOpenItem: () => undefined,
        onReorderPinned,
        canReorderPinnedItem: (item) => item.vaultId === 'v_write',
      },
    )
    // L’épingle en écriture garde ses boutons ; celle du coffre en
    // lecture seule n’en affiche aucun (ni affichés, ni actifs).
    expect(container.querySelector('[data-pin-move="up"][data-pin-id="i_1"]')).not.toBeNull()
    expect(container.querySelector('[data-pin-move="down"][data-pin-id="i_1"]')).not.toBeNull()
    expect(container.querySelector('[data-pin-move][data-pin-id="i_2"]')).toBeNull()
    // L’entrée en lecture seule reste visible et ouvrable.
    expect(pinnedTitles()).toEqual(['Alpha', 'Beta'])
    expect(container.querySelector('[data-pinned-open="i_2"]')).not.toBeNull()
  })

  it('sans gestionnaire de réordonnancement, aucun bouton de déplacement', () => {
    renderSidebar(
      [pinnedItem({ id: 'i_1', title: 'Alpha', pinnedAt: '2026-12-09T10:00:00.000Z' })],
      { onOpenItem: () => undefined },
    )
    expect(container.querySelector('[data-pin-move]')).toBeNull()
  })
})