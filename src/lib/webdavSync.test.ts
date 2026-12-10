import { describe, expect, it } from 'vitest'
import {
  createVaultFile,
  changeMasterPassword,
  openWebDavCredentials,
  setWebDavCredentials,
  deleteWebDavCredentials,
  signVaultFile,
  verifyVaultFile,
  unlockVaultFile,
} from './vault'
import { mergeVaultFiles } from './sync'
import {
  validateWebDavUrl,
  webDavCollectionPath,
  normalizeWebDavBaseUrl,
} from './syncConfig'

describe('WebDAV (S01) — validation d’URL', () => {
  it('accepte HTTPS et boucle locale, refuse le reste', () => {
    expect(validateWebDavUrl('https://dav.example.com/')).toBeNull()
    expect(validateWebDavUrl('http://127.0.0.1:8080/dav')).toBeNull()
    expect(validateWebDavUrl('http://localhost:8080/dav')).toBeNull()
    expect(validateWebDavUrl('http://example.com/dav')).not.toBeNull()
    expect(validateWebDavUrl('https://user:pw@example.com/dav')).not.toBeNull()
    expect(validateWebDavUrl('pas une url')).not.toBeNull()
  })

  it('normalise la base et le chemin de collection', () => {
    expect(normalizeWebDavBaseUrl('https://dav.example.com///')).toBe(
      'https://dav.example.com',
    )
    expect(webDavCollectionPath('vf_test')).toBe('Coffre/vf_test')
    expect(() => webDavCollectionPath('../evasion')).toThrow()
  })
})

describe('WebDAV (S01) — sidecar chiffré', () => {
  it('scelle puis déchiffre les identifiants, sans clair dans le fichier', async () => {
    const opened = await createVaultFile('mot-de-passe-test')
    const withCreds = await setWebDavCredentials(opened.file, opened.session, {
      url: 'https://dav.example.com/',
      username: 'alice',
      password: 'secret-serveur',
    })
    const serialized = JSON.stringify(withCreds)
    expect(serialized).not.toContain('secret-serveur')
    expect(serialized).not.toContain('alice')
    expect(withCreds.webdavCredentials).toBeDefined()

    const signed = await signVaultFile(withCreds, opened.session, opened.file)
    const creds = await openWebDavCredentials(signed, opened.session)
    expect(creds).toEqual({
      url: 'https://dav.example.com/',
      username: 'alice',
      password: 'secret-serveur',
    })

    // Le manifeste 3 couvre le ciphertext : une modification casse le MAC.
    const tampered = {
      ...signed,
      webdavCredentials: {
        ...signed.webdavCredentials!,
        data: { ...signed.webdavCredentials!.data, c: 'AAAA' },
      },
    }
    await expect(verifyVaultFile(tampered, opened.session)).rejects.toThrow()

    const reopened = await unlockVaultFile(signed, 'mot-de-passe-test')
    expect(reopened.webDavCredentials?.username).toBe('alice')
  })

  it('rescoue lors d’un changement de mot de passe et se supprime', async () => {
    const opened = await createVaultFile('ancien-mot-de-passe')
    const withCreds = await setWebDavCredentials(opened.file, opened.session, {
      url: 'https://dav.example.com/',
      username: 'bob',
      password: 'pw-serveur',
    })
    const changed = await changeMasterPassword(
      withCreds,
      opened.session,
      'nouveau-mot-de-passe',
    )
    const signed = await signVaultFile(changed, opened.session, changed)
    const reopened = await unlockVaultFile(signed, 'nouveau-mot-de-passe')
    expect(reopened.webDavCredentials).toEqual({
      url: 'https://dav.example.com/',
      username: 'bob',
      password: 'pw-serveur',
    })

    const stripped = deleteWebDavCredentials(signed)
    expect(stripped.webdavCredentials).toBeUndefined()
    expect(await openWebDavCredentials(stripped, reopened.session)).toBeNull()
  })

  it('la fusion garde les identifiants les plus récents', async () => {
    const opened = await createVaultFile('mot-de-passe-test')
    const older = await setWebDavCredentials(opened.file, opened.session, {
      url: 'https://ancien.example.com/',
      username: 'alice',
      password: 'ancien',
    })
    const newerSigned = await signVaultFile(
      await setWebDavCredentials(
        deleteWebDavCredentials(older),
        opened.session,
        {
          url: 'https://nouveau.example.com/',
          username: 'alice',
          password: 'nouveau',
        },
      ),
      opened.session,
      older,
    )
    const merged = mergeVaultFiles(older, [newerSigned]).file
    expect(merged.webdavCredentials).toEqual(newerSigned.webdavCredentials)
    // Le gagnant ne dépend pas de l’ordre local/distants : même résultat inversé.
    expect(
      mergeVaultFiles(newerSigned, [older]).file.webdavCredentials,
    ).toEqual(newerSigned.webdavCredentials)
    // L’horloge logique prime sur `updatedAt` (horloge murale de l’appareil
    // écrivain, sujette à désynchronisation entre appareils).
    const skewed = {
      ...newerSigned,
      webdavCredentials: {
        ...newerSigned.webdavCredentials!,
        updatedAt: '2000-01-01T00:00:00.000Z',
      },
    }
    expect(mergeVaultFiles(older, [skewed]).file.webdavCredentials).toEqual(
      skewed.webdavCredentials,
    )
  })
})