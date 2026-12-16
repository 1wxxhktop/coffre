// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const vaultMock = vi.hoisted(() => ({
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

import { ConflictResolutionDialog } from './ConflictResolutionDialog'
import type {
  BankAccountItem,
  LoginItem,
  RecoveryCodesItem,
  SoftwareLicenseItem,
  VaultItem,
} from '../lib/types'
import type { ItemVersion } from '../lib/vault'

const MARKER = {
  versionId: 'ivc_perdante',
  rev: 3,
  writer: 'appareil-b',
  at: '2026-12-09T10:00:00.000Z',
}

function currentItem(): LoginItem {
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
    syncConflict: { ...MARKER },
  }
}

function losingVersion(): ItemVersion {
  const { id: _id, vaultId: _vaultId, createdAt: _createdAt, updatedAt: _updatedAt, syncConflict: _marker, ...content } =
    currentItem()
  return {
    id: MARKER.versionId,
    itemId: 'i_1',
    createdAt: MARKER.at,
    content: {
      ...content,
      username: 'bob',
      password: 'secret-perdant',
    },
  }
}

function losingFor(
  current: VaultItem,
  overrides: Record<string, unknown>,
): ItemVersion {
  const {
    id: _id,
    vaultId: _vaultId,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    syncConflict: _marker,
    ...content
  } = current as unknown as Record<string, unknown>
  return {
    id: MARKER.versionId,
    itemId: current.id,
    createdAt: MARKER.at,
    content: {
      ...content,
      ...overrides,
    } as ItemVersion['content'],
  }
}

function licenseItem(): SoftwareLicenseItem {
  return {
    id: 'i_lic',
    vaultId: 'v_1',
    type: 'software-license',
    title: 'Logiciel',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    licenseKey: 'LICENSE-SECRET-ACTUEL-XYZ',
    licensedTo: 'Alice',
    version: '2',
    website: 'https://example.com',
    purchaseDate: '2026-01-01',
    syncConflict: { ...MARKER },
  }
}

function bankItem(): BankAccountItem {
  return {
    id: 'i_bank',
    vaultId: 'v_1',
    type: 'bank-account',
    title: 'Compte',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    accountHolder: 'Alice',
    bankName: 'Banque',
    iban: 'FR76IBANACTUELXYZ',
    swift: '',
    accountNumber: 'ACCOUNTNUMBERSECRET',
    routingNumber: '',
    branch: '',
    currency: 'EUR',
    cardholder: 'Alice',
    cardNumber: '4111CARDSECRETXYZ',
    cardExpiry: '12/30',
    cardCvc: '123',
    cardPin: '9876',
    cardBrand: 'Visa',
    syncConflict: { ...MARKER },
  }
}

function recoveryCodesItem(): RecoveryCodesItem {
  return {
    id: 'i_rec',
    vaultId: 'v_1',
    type: 'recovery-codes',
    title: 'Codes',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    codes: [{ id: 'rc1', code: 'RECOVERYSECRET-ACTUEL-XYZ', usedAt: null }],
    syncConflict: { ...MARKER },
  }
}

describe('ConflictResolutionDialog', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    vaultMock.getItemVersions.mockReset().mockResolvedValue([losingVersion()])
    vaultMock.updateItem.mockReset().mockImplementation(async (item: LoginItem) => item)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  async function renderDialog(onClose = () => undefined) {
    act(() => {
      root.render(
        createElement(ConflictResolutionDialog, {
          item: currentItem(),
          onClose,
        }),
      )
    })
    await act(async () => {})
  }


  async function renderWith(item: VaultItem, losing: ItemVersion) {
    vaultMock.getItemVersions.mockResolvedValue([losing])
    act(() => {
      root.render(
        createElement(ConflictResolutionDialog, {
          item,
          onClose: () => undefined,
        }),
      )
    })
    await act(async () => {})
  }

  it('masque les secrets des deux versions par défaut', async () => {
    await renderDialog()
    const text = document.body.textContent ?? ''
    expect(text).toContain('alice')
    expect(text).toContain('bob')
    expect(text).toContain('••••••••')
    expect(text).not.toContain('secret-actuel')
    expect(text).not.toContain('secret-perdant')

    const reveal = document.querySelector('button[aria-label="Afficher"]')
    expect(reveal).not.toBeNull()
    act(() => {
      ;(reveal as HTMLButtonElement).click()
    })
    const revealedText = document.body.textContent ?? ''
    expect(revealedText).toContain('secret-actuel')
    expect(revealedText).toContain('secret-perdant')
  })

  it('garder la version actuelle efface le marqueur via updateItem', async () => {
    const onClose = vi.fn()
    await renderDialog(onClose)
    const button = [...document.querySelectorAll('button')].find((entry) =>
      entry.textContent?.includes('Garder la version actuelle'),
    )
    expect(button).toBeDefined()
    act(() => {
      button?.click()
    })
    await act(async () => {})
    expect(vaultMock.updateItem).toHaveBeenCalledTimes(1)
    const submitted = vaultMock.updateItem.mock.calls[0][0] as LoginItem
    expect(submitted.syncConflict).toBeUndefined()
    expect(submitted.password).toBe('secret-actuel')
    expect(onClose).toHaveBeenCalled()
  })

  it('masque les champs personnalisés secrets (hidden, pin, totp, card, iban) par défaut', async () => {
    const current = currentItem()
    const fields = (suffix: string) => [
      { id: 'cf-visible', label: 'Visible', type: 'text' as const, value: `valeur-visible-${suffix}` },
      { id: 'cf-hidden', label: 'Cache', type: 'hidden' as const, value: `hidden-secret-${suffix}` },
      { id: 'cf-pin', label: 'Pin', type: 'pin' as const, value: `pin-secret-${suffix}` },
      { id: 'cf-totp', label: 'Totp', type: 'totp' as const, value: `totp-secret-${suffix}` },
      { id: 'cf-card', label: 'Carte', type: 'card' as const, value: `card-secret-${suffix}` },
      { id: 'cf-iban', label: 'Iban', type: 'iban' as const, value: `FR76-IBAN-${suffix}` },
      { id: 'cf-pass', label: 'Pass', type: 'password' as const, value: `custom-password-${suffix}` },
      {
        id: 'cf-url',
        label: 'Lien',
        type: 'url' as const,
        value: `https://alice:url-secret-${suffix}@example.com`,
      },
    ]
    await renderWith(
      { ...current, customFields: fields('ACTUEL-XYZ') },
      losingFor(current, { customFields: fields('PERDANT-XYZ') }),
    )
    const text = document.body.textContent ?? ''
    expect(text).toContain('valeur-visible-ACTUEL-XYZ')
    expect(text).toContain('valeur-visible-PERDANT-XYZ')
    for (const secret of [
      'hidden-secret-ACTUEL-XYZ',
      'hidden-secret-PERDANT-XYZ',
      'pin-secret-ACTUEL-XYZ',
      'pin-secret-PERDANT-XYZ',
      'totp-secret-ACTUEL-XYZ',
      'totp-secret-PERDANT-XYZ',
      'card-secret-ACTUEL-XYZ',
      'card-secret-PERDANT-XYZ',
      'FR76-IBAN-ACTUEL-XYZ',
      'FR76-IBAN-PERDANT-XYZ',
      'custom-password-ACTUEL-XYZ',
      'custom-password-PERDANT-XYZ',
      'url-secret-ACTUEL-XYZ',
      'url-secret-PERDANT-XYZ',
    ]) {
      expect(text).not.toContain(secret)
    }
    expect(text).toContain('••••••••')

    const reveal = document.querySelector('button[aria-label="Afficher"]')
    expect(reveal).not.toBeNull()
    act(() => {
      ;(reveal as HTMLButtonElement).click()
    })
    const revealed = document.body.textContent ?? ''
    expect(revealed).toContain('hidden-secret-ACTUEL-XYZ')
    expect(revealed).toContain('FR76-IBAN-PERDANT-XYZ')
  })

  it('masque le mot de passe dans les urls et celui d’une url dans une note', async () => {
    const current = currentItem()
    await renderWith(
      {
        ...current,
        urls: ['https://alice:urlpass-actuel-XYZ@example.com/login'],
        notes: 'voir https://alice:notespass-actuel-XYZ@example.com/aide',
      },
      losingFor(current, {
        urls: ['https://bob:urlpass-perdant-XYZ@example.com/login'],
        notes: 'voir https://bob:notespass-perdant-XYZ@example.com/aide',
      }),
    )
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('urlpass-actuel-XYZ')
    expect(text).not.toContain('urlpass-perdant-XYZ')
    expect(text).not.toContain('notespass-actuel-XYZ')
    expect(text).not.toContain('notespass-perdant-XYZ')
    // La note n’est pas masquée en entier : seul le mot de passe de l’URL l’est.
    expect(text).toContain('example.com/aide')
    expect(text).toContain('alice:••••••••@')
  })

  it('masque la clé de licence par défaut', async () => {
    const current = licenseItem()
    await renderWith(
      current,
      losingFor(current, { licenseKey: 'LICENSE-SECRET-PERDANT-XYZ' }),
    )
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('LICENSE-SECRET-ACTUEL-XYZ')
    expect(text).not.toContain('LICENSE-SECRET-PERDANT-XYZ')
    expect(text).toContain('••••••••')
  })

  it('masque iban et numéro de carte d’un compte bancaire par défaut', async () => {
    const current = bankItem()
    await renderWith(
      current,
      losingFor(current, {
        iban: 'FR76IBANPERDANTXYZ',
        cardNumber: '4222CARDSECRETXYZ',
        accountNumber: 'ACCOUNTNUMBERPERDANT',
      }),
    )
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('FR76IBANACTUELXYZ')
    expect(text).not.toContain('FR76IBANPERDANTXYZ')
    expect(text).not.toContain('4111CARDSECRETXYZ')
    expect(text).not.toContain('4222CARDSECRETXYZ')
    expect(text).not.toContain('ACCOUNTNUMBERSECRET')
    expect(text).not.toContain('ACCOUNTNUMBERPERDANT')
  })

  it('masque les codes de secours et les secrets du repli JSON par défaut', async () => {
    const recovery = recoveryCodesItem()
    await renderWith(
      recovery,
      losingFor(recovery, {
        codes: [{ id: 'rc1', code: 'RECOVERYSECRET-PERDANT-XYZ', usedAt: null }],
      }),
    )
    let text = document.body.textContent ?? ''
    expect(text).not.toContain('RECOVERYSECRET-ACTUEL-XYZ')
    expect(text).not.toContain('RECOVERYSECRET-PERDANT-XYZ')
    act(() => root.unmount())
    container.remove()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)

    // Repli tableau/objet : un champ inconnu futur ne doit jamais laisser
    // passer une clé sensible ou un mot de passe d’URL en clair.
    const current = {
      ...currentItem(),
      extraData: [
        {
          label: 'x',
          token: 'TOKEN-SECRET-ACTUEL-XYZ',
          password: 'nested-pass-actuel-XYZ',
          lien: 'https://u:urlfallback-actuel-XYZ@example.com',
        },
      ],
    } as unknown as LoginItem
    await renderWith(
      current,
      losingFor(current, {
        extraData: [
          {
            label: 'x',
            token: 'TOKEN-SECRET-PERDANT-XYZ',
            password: 'nested-pass-perdant-XYZ',
            lien: 'https://u:urlfallback-perdant-XYZ@example.com',
          },
        ],
      }),
    )
    text = document.body.textContent ?? ''
    expect(text).not.toContain('TOKEN-SECRET-ACTUEL-XYZ')
    expect(text).not.toContain('TOKEN-SECRET-PERDANT-XYZ')
    expect(text).not.toContain('nested-pass-actuel-XYZ')
    expect(text).not.toContain('urlfallback-actuel-XYZ')
    expect(text).toContain('example.com')
  })

  it('C02 : le masquage d’un champ personnalisé est symétrique (type ou libellé sensible d’un côté masque les deux)', async () => {
    const current = currentItem()
    await renderWith(
      {
        ...current,
        customFields: [
          { id: 'cf-ref', label: 'Compte lié', type: 'text' as const, value: 'texte-clair-actuel-XYZ' },
          { id: 'cf-lab', label: 'Note libre', type: 'text' as const, value: 'libre-clair-actuel-XYZ' },
        ],
      },
      losingFor(current, {
        customFields: [
          { id: 'cf-ref', label: 'Compte lié', type: 'reference' as const, value: 'uuid-reference-perdant-XYZ' },
          { id: 'cf-lab', label: 'Code secret', type: 'text' as const, value: 'libre-clair-perdant-XYZ' },
        ],
      }),
    )
    const text = document.body.textContent ?? ''
    // Changement de type text -> reference : le côté texte ne s'affiche pas en clair.
    expect(text).not.toContain('texte-clair-actuel-XYZ')
    expect(text).not.toContain('uuid-reference-perdant-XYZ')
    // Libellé sensible d'un seul côté : les deux valeurs restent masquées.
    expect(text).not.toContain('libre-clair-actuel-XYZ')
    expect(text).not.toContain('libre-clair-perdant-XYZ')
    expect(text).toContain('••••••••')
  })
})
