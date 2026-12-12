// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

import { ToastProvider, useToast } from './ToastProvider'
import {
  createItem,
  createVaultFile,
  restoreItem,
  trashItem,
  unlockVaultFile,
  updateItem,
  type VaultSession,
} from '../lib/vault'
import {
  emptyDraft,
  type ItemDraft,
  type LoginItem,
  type VaultFile,
  type VaultItem,
} from '../lib/types'

function Harness() {
  const { toast } = useToast()
  return createElement(
    'button',
    { id: 'toast-trigger', onClick: () => toast('hello') },
    'toast',
  )
}

function ActionHarness({ onAction }: { onAction: () => void }) {
  const { toast } = useToast()
  return createElement(
    'button',
    {
      id: 'action-trigger',
      onClick: () =>
        toast('Élément déplacé dans la corbeille', 'info', {
          action: { label: 'Annuler', onClick: onAction },
        }),
    },
    'action',
  )
}

const PASSWORD = 'phrase de passe de test solide'
const FAST_KDF = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

/**
 * Brouillon mutable du harnais (les props React sont gelées, donc le store
 * ne transite pas par les props).
 */
type VaultStore = {
  file: VaultFile
  session: VaultSession
  firstId: string
  secondId: string
  trashed?: VaultItem
}
let sharedStore: VaultStore | null = null

/**
 * Harnais qui rejoue le câblage attendu de VaultProvider sur les API vault
 * réelles (trashItem/restoreItem de lib/vault) : la suppression déplace
 * l'élément dans un fichier en mémoire, puis la notification propose
 * « Annuler », qui restaure depuis la corbeille via restoreItem.
 */
async function applyTrash(ids: string[], showToast: boolean) {
  const store = sharedStore!
  if (!showToast) return
  for (const id of ids) {
    const trashed = await trashItem(store.file, store.session, id)
    store.file = trashed.file
    store.trashed = trashed.item
  }
}

async function applyUndo(ids: string[]) {
  const store = sharedStore!
  for (const id of ids) {
    const restored = await restoreItem(store.file, store.session, id)
    store.file = restored.file
  }
}

function VaultUndoHarness() {
  const { toast } = useToast()
  const store = sharedStore!
  const trashWithUndo = async (ids: string[]) => {
    await applyTrash(ids, true)
    toast('Élément déplacé dans la corbeille', 'info', {
      action: { label: 'Annuler', onClick: () => applyUndo(ids) },
    })
  }
  return createElement(
    'div',
    null,
    createElement(
      'button',
      {
        id: 'trash-one',
        onClick: () => void trashWithUndo([store.firstId]),
      },
      'trash-one',
    ),
    createElement(
      'button',
      {
        id: 'trash-many',
        onClick: () => void trashWithUndo([store.firstId, store.secondId]),
      },
      'trash-many',
    ),
  )
}

async function makeStore() {
  const opened = await createVaultFile(PASSWORD, 'Personnel', FAST_KDF)
  let file = opened.file
  const add = async (title: string) => {
    const result = await createItem(file, opened.session, {
      ...emptyDraft('login', opened.vaults[0].id),
      title,
      username: 'studio26',
      password: 's3cret!',
      type: 'login',
      totp: '',
    } as ItemDraft)
    file = result.file
    return result.item as LoginItem
  }
  const first = await add('Premier')
  const second = await add('Second')
  sharedStore = {
    file,
    session: opened.session,
    firstId: first.id,
    secondId: second.id,
  }
  return sharedStore
}

async function unlockedItems(store: { file: VaultFile }) {
  const unlocked = await unlockVaultFile(store.file, PASSWORD)
  const items = unlocked.items
  unlocked.session.lock()
  return items
}

describe('ToastProvider', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    vi.useRealTimers()
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  it('affiche la pile de notifications directement sous body', () => {
    act(() =>
      root.render(
        createElement(
          'div',
          { id: 'root' },
          createElement(ToastProvider, null, createElement(Harness)),
        ),
      ),
    )
    act(() => document.getElementById('toast-trigger')!.click())

    const stack = document.querySelector('.toast-stack')
    expect(stack).not.toBeNull()
    expect(stack?.parentElement).toBe(document.body)
    expect(document.getElementById('root')?.contains(stack!)).toBe(false)
  })

  it('déclenche le callback de l’action et ferme la notification', () => {
    vi.useFakeTimers()
    const onAction = vi.fn()
    act(() =>
      root.render(
        createElement(
          ToastProvider,
          null,
          createElement(ActionHarness, { onAction }),
        ),
      ),
    )
    act(() => document.getElementById('action-trigger')!.click())

    const action = document.querySelector<HTMLButtonElement>('.toast__action')
    expect(action).not.toBeNull()
    expect(action!.textContent).toBe('Annuler')

    act(() => action!.click())
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.toast')).toBeNull()
  })

  it('garde une notification avec action au moins 8 secondes', () => {
    vi.useFakeTimers()
    const onAction = vi.fn()
    act(() =>
      root.render(
        createElement(
          ToastProvider,
          null,
          createElement(ActionHarness, { onAction }),
        ),
      ),
    )
    act(() => document.getElementById('action-trigger')!.click())
    expect(document.querySelector('.toast')).not.toBeNull()

    act(() => vi.advanceTimersByTime(7_999))
    expect(document.querySelector('.toast')).not.toBeNull()
    act(() => vi.advanceTimersByTime(2))
    expect(document.querySelector('.toast')).toBeNull()
  })

  it('suspend le compte à rebours au survol puis le reprend', () => {
    vi.useFakeTimers()
    const onAction = vi.fn()
    act(() =>
      root.render(
        createElement(
          ToastProvider,
          null,
          createElement(ActionHarness, { onAction }),
        ),
      ),
    )
    act(() => document.getElementById('action-trigger')!.click())
    const toastEl = document.querySelector<HTMLElement>('.toast')!
    expect(toastEl).not.toBeNull()

    act(() => vi.advanceTimersByTime(7_000))
    act(() =>
      toastEl.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })),
    )
    act(() => vi.advanceTimersByTime(10_000))
    expect(document.querySelector('.toast')).not.toBeNull()

    act(() =>
      toastEl.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })),
    )
    act(() => vi.advanceTimersByTime(999))
    expect(document.querySelector('.toast')).not.toBeNull()
    act(() => vi.advanceTimersByTime(2))
    expect(document.querySelector('.toast')).toBeNull()
  })

  it('suspend le compte à rebours au focus puis le reprend au blur', () => {
    vi.useFakeTimers()
    const onAction = vi.fn()
    act(() =>
      root.render(
        createElement(
          ToastProvider,
          null,
          createElement(ActionHarness, { onAction }),
        ),
      ),
    )
    act(() => document.getElementById('action-trigger')!.click())
    const action = document.querySelector<HTMLButtonElement>('.toast__action')!
    expect(action).not.toBeNull()

    act(() => vi.advanceTimersByTime(7_000))
    act(() => action.focus())
    act(() => vi.advanceTimersByTime(10_000))
    expect(document.querySelector('.toast')).not.toBeNull()

    act(() => action.blur())
    act(() => vi.advanceTimersByTime(999))
    expect(document.querySelector('.toast')).not.toBeNull()
    act(() => vi.advanceTimersByTime(2))
    expect(document.querySelector('.toast')).toBeNull()
  })

  it('annuler rend l’élément mis en corbeille (unitaire)', async () => {
    const store = await makeStore()
    act(() =>
      root.render(
        createElement(ToastProvider, null, createElement(VaultUndoHarness)),
      ),
    )
    await act(async () => document.getElementById('trash-one')!.click())
    await vi.waitFor(
      () => expect(document.querySelector('.toast__action')).not.toBeNull(),
      { timeout: 15_000, interval: 50 },
    )

    let items = await unlockedItems(store)
    expect(items.find((item) => item.id === store.firstId)?.deletedAt).not.toBeNull()

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    await vi.waitFor(
      async () => {
        const current = await unlockedItems(store)
        expect(current.find((item) => item.id === store.firstId)?.deletedAt).toBeNull()
        expect(current.find((item) => item.id === store.firstId)?.title).toBe('Premier')
      },
      { timeout: 15_000, interval: 100 },
    )
    store.session.lock()
  }, 30_000)

  it('annuler rend tous les éléments mis en corbeille (groupe)', async () => {
    const store = await makeStore()
    act(() =>
      root.render(
        createElement(ToastProvider, null, createElement(VaultUndoHarness)),
      ),
    )
    await act(async () => document.getElementById('trash-many')!.click())
    await vi.waitFor(
      () => expect(document.querySelector('.toast__action')).not.toBeNull(),
      { timeout: 15_000, interval: 50 },
    )

    let items = await unlockedItems(store)
    expect(items.find((item) => item.id === store.firstId)?.deletedAt).not.toBeNull()
    expect(items.find((item) => item.id === store.secondId)?.deletedAt).not.toBeNull()

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    await vi.waitFor(
      async () => {
        const current = await unlockedItems(store)
        expect(current.find((item) => item.id === store.firstId)?.deletedAt).toBeNull()
        expect(current.find((item) => item.id === store.secondId)?.deletedAt).toBeNull()
      },
      { timeout: 15_000, interval: 100 },
    )
    store.session.lock()
  }, 30_000)

  it('préserve une modification survenue entre suppression et annulation', async () => {
    const store = await makeStore()
    act(() =>
      root.render(
        createElement(ToastProvider, null, createElement(VaultUndoHarness)),
      ),
    )
    await act(async () => document.getElementById('trash-one')!.click())
    await vi.waitFor(
      () => expect(store.trashed).toBeTruthy(),
      { timeout: 15_000, interval: 50 },
    )
    // Modification « reçue » entre-temps (autre appareil synchronisé) :
    // l'élément est modifié alors qu'il est en corbeille, via l'API vault
    // réelle (celle qu'applique un fichier synchronisé fusionné).
    const modified = await updateItem(store.file, store.session, {
      ...store.trashed!,
      title: 'Modifié après la suppression',
    })
    store.file = modified.file
    store.trashed = modified.item

    let items = await unlockedItems(store)
    expect(items.find((item) => item.id === store.firstId)?.title).toBe(
      'Modifié après la suppression',
    )
    expect(items.find((item) => item.id === store.firstId)?.deletedAt).not.toBeNull()

    await act(async () =>
      document.querySelector<HTMLButtonElement>('.toast__action')!.click(),
    )
    items = await unlockedItems(store)
    // Choix documenté : l'annulation retire l'élément de la corbeille dans
    // son état courant ; elle ne rejoue jamais un instantané antérieur à la
    // suppression, donc la modification postérieure est conservée.
    await vi.waitFor(
      async () => {
        const current = await unlockedItems(store)
        expect(current.find((item) => item.id === store.firstId)?.deletedAt).toBeNull()
        expect(current.find((item) => item.id === store.firstId)?.title).toBe(
          'Modifié après la suppression',
        )
      },
      { timeout: 15_000, interval: 100 },
    )
    store.session.lock()
  }, 30_000)
})
