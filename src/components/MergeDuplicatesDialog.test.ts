// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../state/I18nProvider', async () => {
  const { translate, intlLocale } = await import('../lib/i18n')
  type TranslateFn = typeof translate
  return {
    useI18n: () => ({
      locale: 'fr' as const,
      intl: intlLocale('fr'),
      t: (
        key: Parameters<TranslateFn>[1],
        params?: Record<string, string | number>,
      ) => translate('fr', key, params),
      tt: (text: string) => text,
    }),
  }
})

import { MergeDuplicatesDialog } from './MergeDuplicatesDialog'
import {
  emptyDraft,
  type LoginItem,
  type PasskeyItem,
  type VaultItem,
} from '../lib/types'

function login(overrides: Partial<LoginItem> = {}): LoginItem {
  return {
    ...(emptyDraft('login', 'vault-1') as LoginItem),
    id: 'item-1',
    title: 'GitHub',
    username: 'studio26',
    password: 'mot-de-passe-de-test',
    urls: ['https://github.com'],
    totp: '',
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    relatedIds: [],
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

function passkey(overrides: Partial<PasskeyItem> = {}): PasskeyItem {
  return {
    ...(emptyDraft('passkey', 'vault-1') as PasskeyItem),
    id: 'item-passkey',
    title: 'Passkey GitHub',
    rpId: 'github.com',
    userHandle: 'dGVzdA',
    userName: 'studio26',
    credentialId: 'Y3JlZA',
    privateKey: 'cle-privee-de-test',
    publicKeyCose: 'Y2VzdA',
    signCount: 0,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  }
}

type OnMerge = (survivorId: string, duplicateId: string) => Promise<unknown>

describe('MergeDuplicatesDialog', () => {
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

  function renderDialog(items: VaultItem[], onMerge: OnMerge, onClose: () => void) {
    act(() => {
      root.render(createElement(MergeDuplicatesDialog, { items, onMerge, onClose }))
    })
  }

  function mergeButton(): HTMLButtonElement {
    const button = [...document.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === 'Fusionner',
    )
    if (!button) throw new Error('Bouton de fusion introuvable')
    return button
  }

  function radioFor(id: string): HTMLInputElement {
    const radio = document.querySelector<HTMLInputElement>(
      'input[type="radio"][value="' + id + '"]',
    )
    if (!radio) throw new Error('Radio ' + id + ' introuvable')
    return radio
  }

  it('affiche le résumé en noms de champs et compteurs, sans aucune valeur secrète', () => {
    const survivor = login({
      id: 'item-1',
      password: 'secret-survivant-a-ne-pas-afficher',
      totp: '',
      notes: '',
      tags: ['dev'],
      updatedAt: '2026-03-01T00:00:00.000Z',
    })
    const duplicate = login({
      id: 'item-2',
      password: 'secret-doublon-a-ne-pas-afficher',
      totp: 'otpauth://totp/GitHub?secret=OTPSECRETANEPAISAFFICHER',
      notes: 'note-secrete-du-doublon',
      tags: ['personnel'],
      customFields: [
        { id: 'f-1', label: 'Code equipe', value: 'valeur-custom-secrete', type: 'text' },
      ],
      updatedAt: '2026-01-02T00:00:00.000Z',
    })

    renderDialog([survivor, duplicate], vi.fn(async () => undefined), () => undefined)

    const text = document.body.textContent ?? ''
    expect(text).toContain('Champs remplis')
    expect(text).toContain('Double authentification (TOTP)')
    expect(text).toContain('Notes')
    expect(text).toContain('1 étiquette ajoutée')
    expect(text).toContain('1 champ personnalisé ajouté')
    expect(text).not.toContain('secret-survivant-a-ne-pas-afficher')
    expect(text).not.toContain('secret-doublon-a-ne-pas-afficher')
    expect(text).not.toContain('OTPSECRETANEPAISAFFICHER')
    expect(text).not.toContain('note-secrete-du-doublon')
    expect(text).not.toContain('valeur-custom-secrete')
  })

  it('appelle onMerge en boucle avec le survivant choisi, puis ferme', async () => {
    const items = [
      login({ id: 'item-1', updatedAt: '2026-03-01T00:00:00.000Z' }),
      login({ id: 'item-2', updatedAt: '2026-02-01T00:00:00.000Z' }),
      login({ id: 'item-3', updatedAt: '2026-01-01T00:00:00.000Z' }),
    ]
    const onMerge = vi.fn(async (_survivorId: string, _duplicateId: string) => undefined)
    const onClose = vi.fn()

    renderDialog(items, onMerge, onClose)

    act(() => {
      radioFor('item-2').click()
    })
    expect(radioFor('item-2').checked).toBe(true)

    await act(async () => {
      mergeButton().click()
    })

    expect(onMerge.mock.calls).toEqual([
      ['item-2', 'item-1'],
      ['item-2', 'item-3'],
    ])
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('affiche le refus passkey sans appeler onMerge', () => {
    const onMerge = vi.fn(async (_survivorId: string, _duplicateId: string) => undefined)
    const onClose = vi.fn()

    renderDialog([login({ id: 'item-1' }), passkey()], onMerge, onClose)

    const text = document.body.textContent ?? ''
    expect(text).toContain('Les passkeys ne peuvent pas être fusionnées.')
    expect(text).not.toContain('Champs repris des autres éléments')
    expect(mergeButton().disabled).toBe(true)

    act(() => {
      mergeButton().click()
    })

    expect(onMerge).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})
