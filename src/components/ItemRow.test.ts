// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({
    locale: 'fr',
    intl: 'fr-FR',
    tt: (text: string) => text,
    t: (key: string) => key,
  }),
}))

import {
  ItemRow,
  LIST_BADGE_CATEGORIES,
  itemContextCopyActions,
  listBadgeForIssue,
} from './ItemRow'
import type { ItemSecurityIssue } from '../lib/security'
import type { LoginItem, NoteItem } from '../lib/types'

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
    urls: ['https://github.com'],
    totp: '',
    ...overrides,
  }
}

function issueFor(category: ItemSecurityIssue['category']): ItemSecurityIssue {
  return {
    category,
    label: category,
    shortLabel: category,
    description: category,
  }
}

describe('ItemRow — badge de liste (U17, alertes calmes)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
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

  function render(issue: ItemSecurityIssue | null) {
    act(() => {
      root.render(
        createElement(ItemRow, {
          item: loginItem(),
          vaultName: 'Coffre',
          showVault: false,
          selected: false,
          issue,
          onSelect: () => {},
        }),
      )
    })
    return container.querySelector('.item-row__issue')
  }

  it('ne montre aucun badge pour un mot de passe solide sans 2FA', () => {
    expect(render(issueFor('no2fa'))).toBeNull()
  })

  it.each(['similar', 'passkey', 'noHttps', 'old', 'incomplete', 'duplicates'] as const)(
    'ne montre pas de badge de liste pour la catégorie %s',
    (category) => {
      expect(render(issueFor(category))).toBeNull()
    },
  )

  it.each([
    ['breached', 'Compromis'],
    ['weak', 'Faible'],
    ['reused', 'Réutilisé'],
  ] as const)('montre un badge lisible pour %s', (category, label) => {
    const badge = render(issueFor(category))
    expect(badge).not.toBeNull()
    expect(badge?.className).toContain(`item-row__issue--${category}`)
    expect(badge?.textContent).toContain(label)
  })

  it('distingue les trois badges par une icône différente, pas seulement la couleur', () => {
    const icons = (['breached', 'weak', 'reused'] as const).map((category) => {
      const badge = render(issueFor(category))
      return badge?.querySelector('svg')?.getAttribute('class') ?? ''
    })
    expect(new Set(icons).size).toBe(3)
  })

  it('choix des badges : seules breached, weak et reused passent la liste', () => {
    expect(LIST_BADGE_CATEGORIES).toEqual(['breached', 'weak', 'reused'])
    const all = [
      'breached',
      'weak',
      'reused',
      'similar',
      'no2fa',
      'passkey',
      'noHttps',
      'old',
      'incomplete',
      'duplicates',
    ] as const
    for (const category of all) {
      const descriptor = listBadgeForIssue(issueFor(category))
      if (category === 'breached' || category === 'weak' || category === 'reused') {
        expect(descriptor?.category).toBe(category)
      } else {
        expect(descriptor).toBeNull()
      }
    }
    expect(listBadgeForIssue(null)).toBeNull()
    expect(listBadgeForIssue(undefined)).toBeNull()
  })

  it('chaque badge a une forme distinctive : icône, sévérité et libellé propres', () => {
    const breached = listBadgeForIssue(issueFor('breached'))
    const weak = listBadgeForIssue(issueFor('weak'))
    const reused = listBadgeForIssue(issueFor('reused'))
    expect(breached).toMatchObject({ severity: 'critical', icon: 'shield-alert', shortLabel: 'Compromis' })
    expect(weak).toMatchObject({ severity: 'warning', icon: 'triangle-alert', shortLabel: 'Faible' })
    expect(reused).toMatchObject({ severity: 'warning', icon: 'copy', shortLabel: 'Réutilisé' })
    expect(new Set([breached?.icon, weak?.icon, reused?.icon]).size).toBe(3)
    expect(new Set([breached?.shortLabel, weak?.shortLabel, reused?.shortLabel]).size).toBe(3)
  })

  it('ne montre rien sans problème', () => {
    expect(render(null)).toBeNull()
  })
})

describe('ItemRow — menu contextuel copier (A10)', () => {
  const TOTP_VALIDE = 'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP'

  function noteItem(): NoteItem {
    return {
      id: 'i_note',
      vaultId: 'v_1',
      type: 'note',
      title: 'Journal',
      favorite: false,
      notes: 'texte',
      tags: [],
      customFields: [],
      attachments: [],
      deletedAt: null,
      expiresAt: '',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
    }
  }

  it('choix des actions : mot de passe et TOTP seulement quand ils existent', () => {
    expect(itemContextCopyActions(loginItem({ totp: TOTP_VALIDE }))).toEqual([
      'password',
      'totp',
    ])
    expect(itemContextCopyActions(loginItem())).toEqual(['password'])
    expect(itemContextCopyActions(loginItem({ password: '', totp: TOTP_VALIDE }))).toEqual([
      'totp',
    ])
    expect(itemContextCopyActions(loginItem({ password: '', totp: '' }))).toEqual([])
    expect(
      itemContextCopyActions(
        loginItem({ totp: 'otpauth://totp/GitHub?secret=!!!' }),
      ),
    ).toEqual(['password'])
    expect(itemContextCopyActions(noteItem())).toEqual([])
  })

  describe('rendu du menu', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(() => {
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

    function renderRow(
      item: LoginItem | NoteItem,
      handlers: { onCopyPassword?: () => void; onCopyTotpCode?: () => void } = {},
    ) {
      act(() => {
        root.render(
          createElement(ItemRow, {
            item,
            vaultName: 'Coffre',
            showVault: false,
            selected: false,
            onSelect: () => {},
            ...handlers,
          }),
        )
      })
      const row = container.querySelector<HTMLElement>('.item-row')
      act(() => {
        row?.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, clientX: 12, clientY: 34 }),
        )
      })
      return row
    }

    function menuLabels(): string[] {
      return Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
      ).map((entry) => entry.textContent?.trim() ?? '')
    }

    it('mot de passe + TOTP : les deux actions, jamais les secrets en clair', () => {
      renderRow(loginItem({ totp: TOTP_VALIDE }), {
        onCopyPassword: () => {},
        onCopyTotpCode: () => {},
      })
      expect(menuLabels()).toEqual(['Copier le mot de passe', 'Copier le code 2FA'])
      const menu = document.querySelector('[role="menu"]')
      expect(menu?.textContent).not.toContain('secret-actuel')
      expect(menu?.textContent).not.toContain('JBSWY3DPEHPK3PXP')
    })

    it('sans TOTP : seule la copie du mot de passe', () => {
      renderRow(loginItem(), { onCopyPassword: () => {}, onCopyTotpCode: () => {} })
      expect(menuLabels()).toEqual(['Copier le mot de passe'])
    })

    it('sans mot de passe : seule la copie du code 2FA', () => {
      renderRow(loginItem({ password: '', totp: TOTP_VALIDE }), {
        onCopyPassword: () => {},
        onCopyTotpCode: () => {},
      })
      expect(menuLabels()).toEqual(['Copier le code 2FA'])
    })

    it('élément sans mot de passe ni TOTP : aucun menu', () => {
      renderRow(noteItem(), { onCopyPassword: () => {}, onCopyTotpCode: () => {} })
      expect(document.querySelector('[role="menu"]')).toBeNull()
    })

    it('valider une action appelle le gestionnaire et referme le menu', () => {
      const onCopyPassword = vi.fn()
      const onCopyTotpCode = vi.fn()
      renderRow(loginItem({ totp: TOTP_VALIDE }), { onCopyPassword, onCopyTotpCode })
      const passwordItem = document.querySelector<HTMLElement>(
        '[role="menuitem"]',
      )
      act(() => {
        passwordItem?.click()
      })
      expect(onCopyPassword).toHaveBeenCalledTimes(1)
      expect(onCopyTotpCode).not.toHaveBeenCalled()
      expect(document.querySelector('[role="menu"]')).toBeNull()
    })
  })
})

describe('ItemRow — épinglage (C11)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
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

  function renderPinnedRow(
    item: LoginItem | NoteItem,
    handlers: { onTogglePin?: () => void } = {},
  ) {
    act(() => {
      root.render(
        createElement(ItemRow, {
          item,
          vaultName: 'Coffre',
          showVault: false,
          selected: false,
          onSelect: () => {},
          ...handlers,
        }),
      )
    })
    const row = container.querySelector<HTMLElement>('.item-row')
    act(() => {
      row?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, clientX: 12, clientY: 34 }),
      )
    })
    return row
  }

  function menuLabelsPin(): string[] {
    return Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).map((entry) => entry.textContent?.trim() ?? '')
  }

  const noteSansCopie: NoteItem = {
    id: 'i_note',
    vaultId: 'v_1',
    type: 'note',
    title: 'Journal',
    favorite: false,
    notes: 'texte',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
  }

  it('propose Épingler pour un élément sans action de copie', () => {
    renderPinnedRow(noteSansCopie, { onTogglePin: () => {} })
    expect(menuLabelsPin()).toEqual(['Épingler'])
  })

  it('propose Désépingler pour un élément épinglé', () => {
    renderPinnedRow(
      { ...noteSansCopie, pinnedAt: '2026-12-09T10:00:00.000Z' },
      { onTogglePin: () => {} },
    )
    expect(menuLabelsPin()).toEqual(['Désépingler'])
  })

  it('sans gestionnaire, aucun menu pour un élément sans copie', () => {
    renderPinnedRow(noteSansCopie)
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })

  it('valider Épingler appelle le gestionnaire et referme le menu', () => {
    const onTogglePin = vi.fn()
    renderPinnedRow(noteSansCopie, { onTogglePin })
    const entry = document.querySelector<HTMLElement>('[role="menuitem"]')
    act(() => {
      entry?.click()
    })
    expect(onTogglePin).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })

  it('affiche un badge quand l’élément est épinglé', () => {
    const row = renderPinnedRow(
      { ...noteSansCopie, pinnedAt: '2026-12-09T10:00:00.000Z' },
      { onTogglePin: () => {} },
    )
    expect(row?.querySelector('.item-row__pinned')).not.toBeNull()
  })
})