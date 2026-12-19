// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, createElement, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  emptyDraft,
  type AttachmentMeta,
  type ItemDraft,
  type VaultItem,
} from '../lib/types'
import { getSyncConfig } from '../lib/syncConfig'

/**
 * S01 correctif — preuve de composition WebDAV sur le vrai VaultProvider :
 * un blob référencé uniquement par une version archivée (l’étape
 * précédente de l’élément, restaurable) doit figurer dans les
 * identifiants transmis aux passages de synchronisation WebDAV
 * (davBlobIds dans syncNow), au téléversement comme au téléchargement.
 */

const PASSWORD = 'phrase de passe de test solide'

const webdavCalls: Array<{
  command: string
  args: Record<string, unknown> | undefined
}> = []

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => undefined),
}))

vi.mock('../lib/invoke', () => ({
  invoke: vi.fn(async (command: string, args?: Record<string, unknown>) => {
    webdavCalls.push({ command, args })
    switch (command) {
      case 'startup_is_hidden':
        return false
      case 'webdav_propfind':
        return []
      case 'webdav_get':
        return null
      case 'webdav_put':
        return 'etag-test'
      case 'webdav_blobs_upload':
        return {
          uploaded: 0,
          present: 0,
          missingLocal: [],
          failed: [],
          listingFailed: false,
        }
      case 'webdav_blobs_download':
        return {
          downloaded: 0,
          presentLocal: 0,
          missingRemote: [],
          failed: [],
        }
      default:
        return undefined
    }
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

function blobMeta(blobId: string): AttachmentMeta {
  return {
    id: 'a_' + blobId,
    name: blobId + '.pdf',
    mime: 'application/pdf',
    size: 10,
    createdAt: '2026-01-01T00:00:00.000Z',
    storage: 'blob',
    blobId,
    blobKey: 'cle-de-test',
    sha256: '00',
  }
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

function blobIdsOf(command: string): string[] {
  const call = webdavCalls.find((entry) => entry.command === command)
  return (call?.args?.ids as string[] | undefined) ?? []
}

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount())
    root = null
  }
  vault = null
  webdavCalls.length = 0
  localStorage.clear()
  saveVaultFile.mockClear()
  vi.clearAllMocks()
  document.body.innerHTML = ''
})

describe('VaultProvider — syncNow WebDAV et blob de version archivée (S01)', () => {
  it('inclut le blob référencé uniquement par la version archivée dans les passages WebDAV', async () => {
    await mountUnlocked()
    localStorage.clear()
    const vaultId = vault!.vaults[0].id

    let created: VaultItem | null = null
    await act(async () => {
      created = await vault!.addItem(loginDraft(vaultId, 'Élément blobs'))
    })
    // v1 : pièce blob b_archivee ; v2 : elle est remplacée par b_actuelle,
    // donc b_archivee ne subsiste que dans la version archivée de v1
    // (mécanisme listItemVersions utilisé par davBlobIds dans syncNow).
    let v1: VaultItem | null = null
    await act(async () => {
      v1 = await vault!.updateItem({
        ...(created as unknown as VaultItem),
        attachments: [blobMeta('b_archivee')],
      })
    })
    let v2: VaultItem | null = null
    await act(async () => {
      v2 = await vault!.updateItem({
        ...(v1 as unknown as VaultItem),
        title: 'Élément blobs modifié',
        attachments: [blobMeta('b_actuelle')],
      })
    })
    expect(v2!.attachments.map((a) => a.blobId)).toEqual(['b_actuelle'])

    await act(async () => {
      await vault!.configureWebDavSync({
        url: 'https://dav.example.com',
        username: 'alice',
        password: 'secret-serveur',
      })
    })
    webdavCalls.length = 0

    let result: { warnings: string[] } | null = null
    await act(async () => {
      result = await vault!.syncNow()
    })

    expect(blobIdsOf('webdav_blobs_upload')).toContain('b_archivee')
    expect(blobIdsOf('webdav_blobs_upload')).toContain('b_actuelle')
    expect(blobIdsOf('webdav_blobs_download')).toContain('b_archivee')
    expect(blobIdsOf('webdav_blobs_download')).toContain('b_actuelle')
    expect(result!.warnings.some((w) => w.includes('versions archivées'))).toBe(false)
  })
})

describe('VaultProvider — configuration Nextcloud (S03)', () => {
  it('configure Nextcloud sur le sidecar WebDAV existant, après provisionnement', async () => {
    await mountUnlocked()
    localStorage.clear()
    const fileId = vault!.file!.id
    await act(async () => {
      await vault!.configureNextcloudSync({
        serverUrl: 'https://cloud.example.com/',
        username: 'alice',
        appPassword: 'app-secret-s03',
      })
    })
    const commands = webdavCalls.map((call) => call.command)
    expect(commands).toContain('webdav_prepare')
    expect(commands.indexOf('webdav_prepare')).toBeLessThan(commands.indexOf('webdav_put'))
    const prepare = webdavCalls.find((call) => call.command === 'webdav_prepare')
    expect(prepare?.args).toMatchObject({
      url: 'https://cloud.example.com/remote.php/dav/files/alice',
      username: 'alice',
      fileId,
    })
    expect(getSyncConfig(fileId)).toMatchObject({ target: 'dav', provider: 'nextcloud' })
    // Le fichier persisté ne contient ni le mot de passe d'application ni l'URL en clair.
    const persisted = JSON.stringify(saveVaultFile.mock.calls)
    expect(persisted).not.toContain('app-secret-s03')
    expect(persisted).not.toContain('cloud.example.com')
    for (const call of webdavCalls) {
      expect(String(call.args?.url ?? '')).not.toContain('app-secret-s03')
      expect(String(call.args?.url ?? '')).not.toContain('@')
    }
  })

  it('refuse une URL avec identifiant embarqué sans aucun appel réseau', async () => {
    await mountUnlocked()
    localStorage.clear()
    webdavCalls.length = 0
    let error: unknown = null
    await act(async () => {
      try {
        await vault!.configureNextcloudSync({
          serverUrl: 'https://alice:motdepasse@cloud.example.com/',
          username: 'alice',
          appPassword: 'app-secret-s03',
        })
      } catch (caught) {
        error = caught
      }
    })
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain('identifiant')
    expect((error as Error).message).not.toContain('motdepasse')
    expect(webdavCalls).toEqual([])
  })
})
