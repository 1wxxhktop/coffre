import { describe, expect, it } from 'vitest'
import { aliasKeyAad, openJson, sealJson } from './crypto'
import type { EncryptedAliasKeyRecord, VaultFile } from './types'
import {
  changeMasterPassword,
  createVaultFile,
  openVaultFileWithMasterKey,
  parseVaultFile,
  serializeVault,
  setAliasKey,
  signVaultFile,
  verifyVaultFile,
} from './vault'

const PASSWORD = 'phrase de passe de test solide'
const NEXT = 'nouvelle phrase de passe solide'
const FAST = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

describe('clés API d’alias chiffrées', () => {
  it('chiffre, relit et survit au changement de mot de passe', async () => {
    const opened = await createVaultFile(PASSWORD, 'Personnel', FAST)
    const withKey = await setAliasKey(opened.file, opened.session, 'simplelogin', 'sl-secret')
    const signed = await signVaultFile(withKey, opened.session, opened.file)
    expect(JSON.stringify(signed)).not.toContain('sl-secret')

    const reopened = await openVaultFileWithMasterKey(signed, opened.session.masterKey)
    expect(reopened.aliasKeys.simplelogin).toBe('sl-secret')
    reopened.session.lock()

    const rotated = await changeMasterPassword(signed, opened.session, NEXT, FAST)
    const reopenedRotated = await openVaultFileWithMasterKey(
      rotated,
      opened.session.masterKey,
    )
    expect(reopenedRotated.aliasKeys.simplelogin).toBe('sl-secret')
    reopenedRotated.session.lock()
    opened.session.lock()
  })
})

async function entreeInconnue(
  masterKey: Uint8Array,
  service = 'fastmail',
  key = 'fm-secret',
  createdAt = '2026-12-01T00:00:00.000Z',
): Promise<EncryptedAliasKeyRecord> {
  return {
    service,
    data: await sealJson({ key }, masterKey, aliasKeyAad(service)),
    createdAt,
    clock: { rev: 2, writer: 'w_futur' },
  }
}

describe('service d’alias inconnu (migration tolérante)', () => {
  it('le parse tolère un service inconnu borné et rejette les formes hors bornes', async () => {
    const opened = await createVaultFile(PASSWORD, 'Personnel', FAST)
    const inconnu = await entreeInconnue(opened.session.masterKey)
    const file: VaultFile = { ...opened.file, aliasKeys: [inconnu] }
    const parsed = parseVaultFile(JSON.parse(serializeVault(file)) as unknown)
    expect(parsed.aliasKeys).toEqual([inconnu])

    for (const service of ['Fastmail', '', 'a'.repeat(33), 'svc_inconnu', 'a b', 'sérvice']) {
      const raw = JSON.parse(serializeVault(file)) as { aliasKeys: { service: string }[] }
      raw.aliasKeys[0]!.service = service
      expect(() => parseVaultFile(raw)).toThrow()
    }
    opened.session.lock()
  })

  it('aller-retour d’ancienne version : préservé à l’identique, jamais exposé ni déchiffré', async () => {
    const opened = await createVaultFile(PASSWORD, 'Personnel', FAST)
    const inconnu = await entreeInconnue(opened.session.masterKey)
    const withUnknown: VaultFile = { ...opened.file, aliasKeys: [inconnu] }
    const withKey = await setAliasKey(withUnknown, opened.session, 'simplelogin', 'sl-secret')
    const signed = await signVaultFile(withKey, opened.session, withUnknown)

    expect(JSON.stringify(signed)).not.toContain('fm-secret')
    expect(JSON.stringify(signed)).not.toContain('sl-secret')
    const preserved = (signed.aliasKeys ?? []).find((entry) => entry.service === 'fastmail')
    expect(preserved).toEqual(inconnu)

    const report = await verifyVaultFile(signed, opened.session)
    expect(report.signedRecords).toBeGreaterThan(0)
    const tampered = structuredClone(signed)
    const entry = tampered.aliasKeys!.find((candidate) => candidate.service === 'fastmail')!
    entry.data = { ...entry.data, c: 'AAAA' }
    await expect(verifyVaultFile(tampered, opened.session)).rejects.toThrow()

    const reopened = await openVaultFileWithMasterKey(signed, opened.session.masterKey)
    expect(reopened.aliasKeys.simplelogin).toBe('sl-secret')
    expect((reopened.aliasKeys as Record<string, string>)['fastmail']).toBeUndefined()
    expect(reopened.file.aliasKeys).toContainEqual(inconnu)
    expect(reopened.warnings.some((warning) => warning.includes('non pris en charge'))).toBe(true)
    expect(reopened.warnings.join(' ')).not.toContain('fastmail')
    reopened.session.lock()
    opened.session.lock()
  })

  it('rotation de mot de passe : l’inconnu est rescellé génériquement et reste lisible', async () => {
    const opened = await createVaultFile(PASSWORD, 'Personnel', FAST)
    const inconnu = await entreeInconnue(opened.session.masterKey)
    const withUnknown: VaultFile = { ...opened.file, aliasKeys: [inconnu] }
    const signed = await signVaultFile(withUnknown, opened.session, withUnknown)

    const rotated = await changeMasterPassword(signed, opened.session, NEXT, FAST)
    const entry = (rotated.aliasKeys ?? []).find((candidate) => candidate.service === 'fastmail')
    expect(entry).toBeDefined()
    expect(entry!.createdAt).toBe(inconnu.createdAt)
    expect(entry!.data.c).not.toBe(inconnu.data.c)

    const reopened = await openVaultFileWithMasterKey(rotated, opened.session.masterKey)
    const value = await openJson<{ key?: unknown }>(
      entry!.data,
      reopened.session.masterKey,
      aliasKeyAad('fastmail'),
    )
    expect(value.key).toBe('fm-secret')
    reopened.session.lock()
    opened.session.lock()
  })
})
