// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  emptyDraft,
  type ItemDraft,
  type VaultItem,
} from '../lib/types'

/**
 * U20 — Annuler une suppression, sur le vrai VaultProvider : la mise en
 * corbeille (unitaire ou groupée) émet une notification « Annuler » dont le
 * clic restaure les éléments depuis la corbeille via restoreItem.
 */

const PASSWORD = 'phrase de passe de test solide'

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => undefined),
}))

vi.mock('../lib/invoke', () => ({
  invoke: vi.fn(async (command: string) => {
    if (command === 'startup_is_hidden') return false
    return undefined
  }),
}))

vi.mock('../lib/external', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/external')>()
  return { ...actual, isTauriRuntime: () => true }
})

const saveVaultFile = vi.fn(async () => undefined)

vi.mock('../lib/storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/storage')>()
  return {
    ...actual,
    loadVaultState: vi.fn(async () => null),
    saveVaultState: vi.fn(async () => undefined),
    saveVaultFile,
    loadVaultFile: vi.fn(async () => {
      const { parseVaultFileText } = await import('../lib/vault')
      return parseVaultFileText(
        readFileSync('src/lib/__fixtures__/v4.coffre.json', 'utf8'),
      )
    }),
  }
})

vi.mock('../lib/systemIntegration', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/systemIntegration')>()
  return {
    ...actual,
    isStartedHidden: vi.fn(async () => false),
    setTrayLanguage: vi.fn(async () => undefined),
    setTrayKeepOnClose: vi.fn(async () => undefined),
  }
})

const { SettingsProvider } = await import('./SettingsProvider')
const { I18nProvider } = await import('./I18nProvider')
const { ToastProvider } = await import('./ToastProvider')
const { VaultProvider, useVault } = await import('./VaultProvider')

let vault: ReturnType<typeof useVault> | null = null
let root: ReturnType<typeof createRoot> | null = null

function Probe({ publish }: { publish: (value: ReturnType<typeof useVault>) => void }) {
  const value = useVault()
  useEffect(() => {
    publish(value)
  }, [publish, value])
  return null
}

async function mountUnlocked() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  const publish = (value: ReturnType<typeof useVault>) => {
    vault = value
  }
  await act(async () => {
    root!.render(
      createElement(
        SettingsProvider,
        null,
        createElement(
          I18nProvider,
          null,
          createElement(
            ToastProvider,
            null,
            createElement(VaultProvider, null, createElement(Probe, { publish })),
          ),
        ),
      ),
    )
  })
  await vi.waitFor(() => expect(vault?.status).toBe('locked'))
  await act(async () => {
    await vault!.unlock(PASSWORD)
  })
  await vi.waitFor(() => expect(vault?.status).toBe('unlocked'))
}

async function addLogin(title: string): Promise<VaultItem> {
  let item: VaultItem | null = null
  await act(async () => {
    item = await vault!.addItem({
      ...emptyDraft('login', vault!.vaults[0].id),
      title,
      username: 'studio26',
      password: 's3cret!',
      type: 'login',
      totp: '',
    } as ItemDraft)
  })
  return item!
}

function findItem(id: string) {
  return vault?.items.find((item) => item.id === id)
}

async function waitForUndoButton() {
  await vi.waitFor(
    () => expect(document.querySelector('.toast__action')?.textContent).toBe('Annuler'),
    { timeout: 15_000, interval: 50 },
  )
}

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount())
    root = null
  }
  vault = null
  saveVaultFile.mockClear()
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('VaultProvider — annuler une suppression (U20)', () => {
  it('annuler restaure l’élément mis en corbeille (unitaire)', async () => {
    await mountUnlocked()
    const item = await addLogin('À annuler')

    await act(async () => {
      await vault!.trashItem(item.id)
    })
    await vi.waitFor(() => expect(findItem(item.id)?.deletedAt).not.toBeNull())
    await waitForUndoButton()

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    await vi.waitFor(() => expect(findItem(item.id)?.deletedAt).toBeNull())
    expect(findItem(item.id)?.title).toBe('À annuler')
  }, 30_000)

  it('annuler restaure tous les éléments mis en corbeille (groupe)', async () => {
    await mountUnlocked()
    const first = await addLogin('Premier du groupe')
    const second = await addLogin('Second du groupe')

    await act(async () => {
      await vault!.trashItems([first.id, second.id])
    })
    await vi.waitFor(() => {
      expect(findItem(first.id)?.deletedAt).not.toBeNull()
      expect(findItem(second.id)?.deletedAt).not.toBeNull()
    })
    await waitForUndoButton()

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    await vi.waitFor(() => {
      expect(findItem(first.id)?.deletedAt).toBeNull()
      expect(findItem(second.id)?.deletedAt).toBeNull()
    })
  }, 30_000)

  it('conserve une modification survenue entre suppression et annulation', async () => {
    await mountUnlocked()
    const item = await addLogin('Avant modification')
    await act(async () => {
      await vault!.trashItem(item.id)
    })
    await waitForUndoButton()

    const trashed = findItem(item.id)!
    await act(async () => {
      await vault!.updateItem({ ...trashed, title: 'Modifié entre-temps' })
    })
    await vi.waitFor(() => expect(findItem(item.id)?.title).toBe('Modifié entre-temps'))

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    await vi.waitFor(() => {
      expect(findItem(item.id)?.deletedAt).toBeNull()
      expect(findItem(item.id)?.title).toBe('Modifié entre-temps')
    })
  }, 30_000)

  it('la suppression définitive ne propose pas d’annulation', async () => {
    await mountUnlocked()
    const item = await addLogin('À supprimer définitivement')

    await act(async () => {
      await vault!.deleteItemPermanently(item.id)
    })
    await vi.waitFor(() => expect(findItem(item.id)).toBeUndefined())
    expect(document.querySelector('.toast__action')).toBeNull()
  }, 30_000)

  it('le verrouillage purge le toast Annuler', async () => {
    await mountUnlocked()
    const item = await addLogin('À purger au verrouillage')
    await act(async () => {
      await vault!.trashItem(item.id)
    })
    await waitForUndoButton()

    await act(async () => {
      vault!.lock()
    })
    await vi.waitFor(() => expect(vault?.status).toBe('locked'))
    expect(document.querySelector('.toast__action')).toBeNull()
  }, 30_000)

  it('annulation partielle : un élément supprimé définitivement entre-temps compte en échec', async () => {
    await mountUnlocked()
    const first = await addLogin('Premier restauré')
    const second = await addLogin('Second supprimé définitivement')

    await act(async () => {
      await vault!.trashItems([first.id, second.id])
    })
    await waitForUndoButton()
    await act(async () => {
      await vault!.deleteItemPermanently(second.id)
    })

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    await vi.waitFor(() => expect(findItem(first.id)?.deletedAt).toBeNull())
    expect(document.body.textContent).toContain('Restauration partielle')
  }, 30_000)
})
