// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImportedAttachment } from '../lib/import'
import { emptyDraft, type ItemDraft } from '../lib/types'

/**
 * E05 — Pièces jointes d'import sur le vrai VaultProvider : les pièces
 * orphelines (lot vide ou index hors lot) et celles d'un élément non
 * importé sont signalées nommément, sans empêcher le reste de l'import.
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

function loginDraft(vaultId: string, title: string): ItemDraft {
  return {
    ...emptyDraft('login', vaultId),
    title,
    username: 'studio26',
    password: 's3cret!',
    type: 'login',
    totp: '',
  } as ItemDraft
}

function attachment(itemIndex: number, name: string): ImportedAttachment {
  return {
    itemIndex,
    name,
    mime: 'text/plain',
    bytes: new TextEncoder().encode('contenu de test'),
  }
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

describe('VaultProvider — importItems et pièces jointes orphelines (E05)', () => {
  it('signale les pièces orphelines (lot vide et index hors lot) et importe le reste', async () => {
    await mountUnlocked()
    const vaultId = vault!.vaults[0].id

    let emptyReport: { imported: number; warnings: string[] } | null = null
    await act(async () => {
      emptyReport = await vault!.importItems([], [attachment(0, 'sans-element.txt')])
    })
    expect(emptyReport!.imported).toBe(0)
    expect(emptyReport!.warnings.join('\n')).toMatch(
      /sans-element\.txt.*introuvable dans le lot/
    )

    let report: { imported: number; warnings: string[] } | null = null
    await act(async () => {
      report = await vault!.importItems(
        [loginDraft(vaultId, 'Élément importé orphelin')],
        [attachment(999, 'orpheline.txt'), attachment(0, 'rattachee.txt')],
      )
    })
    expect(report!.imported).toBe(1)
    expect(report!.warnings.join('\n')).toMatch(
      /orpheline\.txt.*introuvable dans le lot/
    )
    await vi.waitFor(() =>
      expect(
        vault?.items.find((item) => item.title === 'Élément importé orphelin'),
      ).toBeDefined(),
    )
    const created = vault!.items.find(
      (item) => item.title === 'Élément importé orphelin',
    )!
    expect(created.attachments.map((meta) => meta.name)).toEqual(['rattachee.txt'])
  }, 30_000)

  it('signale nommément la pièce d’un élément non importé sans bloquer l’élément suivant', async () => {
    await mountUnlocked()
    const vaultId = vault!.vaults[0].id
    const drafts = [
      loginDraft('v_inexistant', 'Élément refusé'),
      loginDraft(vaultId, 'Élément importé après refus'),
    ]
    let report: { imported: number; warnings: string[] } | null = null
    await act(async () => {
      report = await vault!.importItems(drafts, [
        attachment(0, 'piece-element-refuse.txt'),
        attachment(1, 'piece-ok.txt'),
      ])
    })
    expect(report!.imported).toBe(1)
    expect(report!.warnings.join('\n')).toMatch(
      /« Élément refusé » : pièce jointe « piece-element-refuse\.txt » non importée : élément non importé/
    )
    await vi.waitFor(() =>
      expect(
        vault?.items.find((item) => item.title === 'Élément importé après refus'),
      ).toBeDefined(),
    )
    const created = vault!.items.find(
      (item) => item.title === 'Élément importé après refus',
    )!
    expect(created.attachments.map((meta) => meta.name)).toEqual(['piece-ok.txt'])
    expect(vault!.items.some((item) => item.title === 'Élément refusé')).toBe(false)
  }, 30_000)
})
