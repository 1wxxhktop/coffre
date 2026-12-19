import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createVaultFile,
  openWebDavCredentials,
  setWebDavCredentials,
  signVaultFile,
} from './vault'
import {
  describeNextcloudError,
  isNextcloudDavUrl,
  nextcloudDavCredentials,
  normalizeNextcloudServerUrl,
  validateNextcloudConfig,
  type NextcloudConfigInput,
} from './nextcloudSync'
import {
  getSyncConfig,
  saveSyncConfig,
  SYNC_CONFIG_KEY,
} from './syncConfig'
import {
  getWebDavFile,
  listWebDavFiles,
  prepareWebDavCollection,
  putWebDavFile,
} from './syncService'

const APP_PASSWORD = 'app-secret-never-in-urls'

interface DavCall {
  command: string
  args: Record<string, unknown>
}

const davCalls: DavCall[] = []
const remoteFiles = new Map<string, { contents: string; etag: string }>()

vi.mock('./invoke', () => ({
  invoke: vi.fn(async (command: string, args?: Record<string, unknown>) => {
    davCalls.push({ command, args: args ?? {} })
    const url = String(args?.url ?? '')
    switch (command) {
      case 'webdav_prepare':
        return undefined
      case 'webdav_propfind':
        return [...remoteFiles.keys()]
          .filter((key) => key.startsWith(url))
          .map((key) => key)
      case 'webdav_get': {
        const found = remoteFiles.get(url)
        return found ? { etag: found.etag, contents: found.contents } : null
      }
      case 'webdav_put': {
        const etag = '"etag-test"'
        remoteFiles.set(url, { contents: String(args?.contents ?? ''), etag })
        return etag
      }
      default:
        return undefined
    }
  }),
}))

class MemoryStorage implements Storage {
  #values = new Map<string, string>()
  get length(): number { return this.#values.size }
  clear(): void { this.#values.clear() }
  getItem(key: string): string | null { return this.#values.get(key) ?? null }
  key(index: number): string | null { return [...this.#values.keys()][index] ?? null }
  removeItem(key: string): void { this.#values.delete(key) }
  setItem(key: string, value: string): void { this.#values.set(key, value) }
}

beforeEach(() => {
  davCalls.length = 0
  remoteFiles.clear()
  vi.stubGlobal('localStorage', new MemoryStorage())
})

const VALID: NextcloudConfigInput = {
  serverUrl: 'https://cloud.example.com/',
  username: 'alice',
  appPassword: APP_PASSWORD,
}

describe('Nextcloud (S03) — validation de configuration', () => {
  it('accepte HTTPS et la boucle locale, refuse le reste sans secret', () => {
    expect(validateNextcloudConfig(VALID)).toBeNull()
    expect(validateNextcloudConfig({ ...VALID, serverUrl: 'http://127.0.0.1:8080' })).toBeNull()
    const httpDistant = validateNextcloudConfig({ ...VALID, serverUrl: 'http://cloud.example.com' })
    expect(httpDistant).toContain('HTTPS')
    expect(validateNextcloudConfig({ ...VALID, serverUrl: 'pas une url' })).not.toBeNull()
    const embedded = validateNextcloudConfig({
      ...VALID,
      serverUrl: 'https://alice:motdepasse@cloud.example.com/',
    })
    expect(embedded).toContain('identifiant')
    expect(embedded).not.toContain('motdepasse')
    expect(
      validateNextcloudConfig({ ...VALID, serverUrl: 'https://cloud.example.com/?x=1' }),
    ).not.toBeNull()
  })

  it('refuse les identifiants vides ou invalides', () => {
    expect(validateNextcloudConfig({ ...VALID, username: '  ' })).toContain('identifiant')
    expect(validateNextcloudConfig({ ...VALID, username: 'a/b' })).not.toBeNull()
    expect(validateNextcloudConfig({ ...VALID, username: 'a b' })).not.toBeNull()
    const emptyPassword = validateNextcloudConfig({ ...VALID, appPassword: '   ' })
    expect(emptyPassword).toContain('mot de passe d’application')
    expect(emptyPassword).not.toContain(APP_PASSWORD)
  })
})

describe('Nextcloud (S03) — dérivation de l’URL WebDAV', () => {
  it('ajoute /remote.php/dav/files/<identifiant> à la racine du serveur', () => {
    expect(normalizeNextcloudServerUrl('https://cloud.example.com/', 'alice')).toBe(
      'https://cloud.example.com/remote.php/dav/files/alice',
    )
    expect(normalizeNextcloudServerUrl('https://cloud.example.com/nextcloud/', 'alice')).toBe(
      'https://cloud.example.com/nextcloud/remote.php/dav/files/alice',
    )
    expect(normalizeNextcloudServerUrl('https://cloud.example.com/remote.php/dav', 'alice')).toBe(
      'https://cloud.example.com/remote.php/dav/files/alice',
    )
  })

  it('garde une URL dav complète et l’ancien point de terminaison webdav', () => {
    expect(
      normalizeNextcloudServerUrl(
        'https://cloud.example.com/remote.php/dav/files/alice/',
        'alice',
      ),
    ).toBe('https://cloud.example.com/remote.php/dav/files/alice')
    expect(
      normalizeNextcloudServerUrl('https://cloud.example.com/remote.php/webdav/', 'alice'),
    ).toBe('https://cloud.example.com/remote.php/webdav')
    expect(isNextcloudDavUrl('https://cloud.example.com/remote.php/dav/files/alice')).toBe(true)
    expect(isNextcloudDavUrl('https://dav.example.com/')).toBe(false)
  })

  it('encode l’identifiant dans le segment de chemin', () => {
    expect(normalizeNextcloudServerUrl('https://cloud.example.com', 'a@b.fr')).toBe(
      'https://cloud.example.com/remote.php/dav/files/a%40b.fr',
    )
  })

  it('produit exactement les identifiants WebDAV du sidecar existant', () => {
    expect(nextcloudDavCredentials(VALID)).toEqual({
      url: 'https://cloud.example.com/remote.php/dav/files/alice',
      username: 'alice',
      password: APP_PASSWORD,
    })
    expect(() => nextcloudDavCredentials({ ...VALID, appPassword: '' })).toThrow(
      'mot de passe d’application',
    )
  })
})

describe('Nextcloud (S03) — sidecar du coffre inchangé', () => {
  it('scelle le mot de passe d’application comme les autres transports', async () => {
    const opened = await createVaultFile('mot-de-passe-test')
    const withCreds = await setWebDavCredentials(
      opened.file,
      opened.session,
      nextcloudDavCredentials(VALID),
    )
    const serialized = JSON.stringify(withCreds)
    expect(serialized).not.toContain(APP_PASSWORD)
    expect(serialized).not.toContain('cloud.example.com')
    const signed = await signVaultFile(withCreds, opened.session, opened.file)
    expect(await openWebDavCredentials(signed, opened.session)).toEqual({
      url: 'https://cloud.example.com/remote.php/dav/files/alice',
      username: 'alice',
      password: APP_PASSWORD,
    })
  })

  it('marque la configuration locale du fournisseur sans y mettre de secret', () => {
    saveSyncConfig({
      version: 1,
      platform: 'desktop',
      target: 'dav',
      provider: 'nextcloud',
      fileId: 'vf_test',
      baseDir: '',
      dir: 'Coffre/vf_test',
      deviceId: 'w_abcdef',
    })
    const config = getSyncConfig('vf_test')
    expect(config?.provider).toBe('nextcloud')
    expect(localStorage.getItem(SYNC_CONFIG_KEY)).not.toContain(APP_PASSWORD)
    // Un fournisseur inconnu invalide la configuration relue, jamais un repli silencieux.
    localStorage.setItem(
      SYNC_CONFIG_KEY,
      JSON.stringify({
        vf_test: {
          version: 1,
          target: 'dav',
          provider: 'inconnu',
          fileId: 'vf_test',
          baseDir: '',
          dir: 'Coffre/vf_test',
          deviceId: 'w_abcdef',
        },
      }),
    )
    expect(getSyncConfig('vf_test')).toBeNull()
  })
})

describe('Nextcloud (S03) — erreurs nommées sans secret', () => {
  it('nomme URL injoignable, authentification refusée et dossier non créable', () => {
    expect(describeNextcloudError(new Error('Serveur WebDAV injoignable'))).toContain(
      'injoignable',
    )
    expect(
      describeNextcloudError(
        new Error('Le serveur WebDAV a répondu avec le statut 401 Unauthorized'),
      ),
    ).toContain('Authentification Nextcloud refusée')
    expect(
      describeNextcloudError(
        new Error('Le serveur WebDAV a répondu avec le statut 403 Forbidden'),
      ),
    ).toContain('Authentification Nextcloud refusée')
    expect(
      describeNextcloudError(
        new Error('Le serveur WebDAV a répondu avec le statut 409 Conflict'),
      ),
    ).toContain('dossier')
    expect(describeNextcloudError(new Error('WEBDAV_CONFLICT : modifié'))).toContain(
      'Conflit',
    )
  })

  it('ne laisse jamais passer un message inconnu pouvant contenir un secret', () => {
    const described = describeNextcloudError(new Error('boom ' + APP_PASSWORD))
    expect(described).not.toContain(APP_PASSWORD)
    expect(described).toContain('Nextcloud')
  })

  it('laisse passer les messages de validation Nextcloud existants', () => {
    expect(
      describeNextcloudError(new Error('Saisissez le mot de passe d’application Nextcloud.')),
    ).toBe('Saisissez le mot de passe d’application Nextcloud.')
  })
})

describe('Nextcloud (S03) — provisionnement et échange par le moteur WebDAV', () => {
  it('provisionne Coffre/<id>/ puis échange un fichier entre deux appareils simulés', async () => {
    const creds = nextcloudDavCredentials(VALID)
    await prepareWebDavCollection(creds, 'vf_nc')
    await putWebDavFile(creds, 'vf_nc', 'w_appareil_a.coffre', '{"format":"coffre","n":1}', null)
    // Second appareil simulé : même serveur, autre nom de fichier d’appareil.
    await putWebDavFile(creds, 'vf_nc', 'w_appareil_b.coffre', '{"format":"coffre","n":2}', null)
    const readByB = await getWebDavFile(creds, 'vf_nc', 'w_appareil_a.coffre')
    expect(readByB?.contents).toBe('{"format":"coffre","n":1}')
    expect(await listWebDavFiles(creds, 'vf_nc')).toEqual(
      expect.arrayContaining(['w_appareil_a.coffre', 'w_appareil_b.coffre']),
    )
    const prepare = davCalls.find((call) => call.command === 'webdav_prepare')
    expect(prepare?.args).toMatchObject({
      url: 'https://cloud.example.com/remote.php/dav/files/alice',
      fileId: 'vf_nc',
      username: 'alice',
    })
    expect(davCalls.map((call) => call.command)).toEqual([
      'webdav_prepare',
      'webdav_put',
      'webdav_put',
      'webdav_get',
      'webdav_propfind',
    ])
    for (const call of davCalls) {
      expect(String(call.args.url)).not.toContain(APP_PASSWORD)
      expect(String(call.args.url)).not.toContain('@')
    }
  })
})
