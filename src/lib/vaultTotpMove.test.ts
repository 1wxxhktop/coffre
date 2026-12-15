import { describe, expect, it } from 'vitest'
import {
  addVault,
  createItem,
  createVaultFile,
  listItemVersions,
  moveTotpToVault,
  restoreItemVersion,
  VaultValidationError,
} from './vault'
import { emptyDraft, type ItemDraft, type LoginItem } from './types'

const PASSWORD = 'phrase de passe de test solide'
const FAST_KDF = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }
const TOTP_URI =
  'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP&issuer=GitHub'

async function setup(totp = TOTP_URI) {
  const opened = await createVaultFile(PASSWORD, 'Personnel', FAST_KDF)
  const second = await addVault(opened.file, opened.session, 'Codes 2FA')
  const vaultId = opened.vaults[0].id
  const created = await createItem(second.file, opened.session, {
    ...emptyDraft('login', vaultId),
    title: 'GitHub',
    username: 'ada@example.com',
    password: 'mot-de-passe-test',
    urls: ['https://github.com/login'],
    totp,
    type: 'login',
  } as ItemDraft)
  return { opened, second, created }
}

describe('P21 — déplacement du seul code 2FA vers un autre coffre', () => {
  it('crée la cible sans mot de passe et retire le secret de la source', async () => {
    const { opened, second, created } = await setup()
    const result = await moveTotpToVault(
      created.file,
      opened.session,
      created.item as LoginItem,
      second.vault.id,
    )

    const source = result.source as LoginItem
    expect(source.password).toBe('mot-de-passe-test')
    expect(source.totp).toBe('')

    const target = result.item as LoginItem
    expect(target.vaultId).toBe(second.vault.id)
    expect(target.password).toBe('')
    expect(target.totp).toBe(TOTP_URI)
    expect(target.username).toBe('ada@example.com')
    expect(target.urls).toEqual(['https://github.com/login'])
  })

  it('reste réversible depuis l’historique de la source', async () => {
    const { opened, second, created } = await setup()
    const result = await moveTotpToVault(
      created.file,
      opened.session,
      created.item as LoginItem,
      second.vault.id,
    )

    const versions = await listItemVersions(
      result.file,
      opened.session,
      created.item.id,
    )
    expect(versions).toHaveLength(1)
    const restored = await restoreItemVersion(
      result.file,
      opened.session,
      created.item.id,
      versions[0].id,
    )
    expect((restored.item as LoginItem).totp).toBe(TOTP_URI)
    expect((restored.item as LoginItem).password).toBe('mot-de-passe-test')
  })

  it('refuse la même source et la même cible, sans rien changer', async () => {
    const { opened, created } = await setup()
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        created.item.vaultId,
      ),
    ).rejects.toBeInstanceOf(VaultValidationError)
  })

  it('refuse un coffre cible inconnu', async () => {
    const { opened, created } = await setup()
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        'v-inconnu',
      ),
    ).rejects.toBeInstanceOf(VaultValidationError)
  })

  it('refuse le déplacement depuis un coffre source en lecture seule, sans changer le fichier d’origine', async () => {
    const { opened, second, created } = await setup()
    opened.session.setVaultRole(created.item.vaultId, 'read')
    const before = JSON.stringify(created.file)
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        second.vault.id,
      ),
    ).rejects.toBeInstanceOf(VaultValidationError)
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        second.vault.id,
      ),
    ).rejects.toThrow(/lecture seule/)
    expect(JSON.stringify(created.file)).toBe(before)
  })

  it('refuse le déplacement vers un coffre cible en lecture seule, sans changer le fichier d’origine', async () => {
    const { opened, second, created } = await setup()
    opened.session.setVaultRole(second.vault.id, 'read')
    const before = JSON.stringify(created.file)
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        second.vault.id,
      ),
    ).rejects.toBeInstanceOf(VaultValidationError)
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        second.vault.id,
      ),
    ).rejects.toThrow(/lecture seule/)
    expect(JSON.stringify(created.file)).toBe(before)
  })

  it('refuse une connexion sans secret TOTP à déplacer', async () => {
    const { opened, second, created } = await setup('')
    await expect(
      moveTotpToVault(
        created.file,
        opened.session,
        created.item as LoginItem,
        second.vault.id,
      ),
    ).rejects.toBeInstanceOf(VaultValidationError)
  })
})
