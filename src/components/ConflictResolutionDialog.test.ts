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
import type { LoginItem } from '../lib/types'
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
})