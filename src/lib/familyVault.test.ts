import { describe, expect, it } from 'vitest'
import {
  addSharedVault,
  createItem,
  createVaultFile,
  openVaultFileWithMasterKey,
  readVaultSharing,
  renameVault,
  setVaultFamilyLinks,
  setVaultSharingMembers,
  signVaultFile,
} from './vault'
import { emptyDraft } from './types'
import { generateSharingIdentity, publicSharingIdentity } from './sharing'
import { createSharedVaultPackage, openSharedVaultPackage } from './sharingPackage'
import {
  createSharedVaultBundle,
  importSharedVaultBundle,
} from './sharedVaultBundle'
import { familyCategoryRole, type FamilyLink } from './familySharing'

const password = 'phrase de passe de test solide'
const fastKdf = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }

async function adminVaultWithChild() {
  const opened = await createVaultFile(password, 'Coffre familial', fastKdf)
  const vaultId = opened.vaults[0].id
  const admin = await generateSharingIdentity()
  const child = await generateSharingIdentity()
  const members = [
    { ...publicSharingIdentity(admin), role: 'write' as const },
    { ...publicSharingIdentity(child), role: 'read' as const },
  ]
  const createdAt = '2026-12-15T10:00:00.000Z'
  const vaultKey = opened.session.vaultKey(vaultId)
  if (!vaultKey) throw new Error('Clé de coffre absente')
  const pkg = await createSharedVaultPackage({
    vaultId,
    vaultKey,
    admin,
    members: members.map((member) => ({
      identity: {
        encryptionPublicKey: member.encryptionPublicKey,
        signingPublicKey: member.signingPublicKey,
        fingerprint: member.fingerprint,
      },
      role: member.role,
    })),
    createdAt,
  })
  const withMembers = await setVaultSharingMembers(
    opened.file,
    opened.session,
    vaultId,
    members,
    admin.fingerprint,
    pkg,
  )
  const link: FamilyLink = {
    parentFingerprint: admin.fingerprint,
    childFingerprint: child.fingerprint,
    category: 'enfant',
    createdAt,
  }
  return { opened, vaultId, admin, child, members, pkg, link, withMembers }
}

describe('métadonnées familiales du coffre (S06, option A)', () => {
  it('crée un lien familial par l’administrateur épinglé et le relit', async () => {
    const { opened, vaultId, admin, link, withMembers } = await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const sharing = await readVaultSharing(withLink, opened.session, vaultId)
    expect(sharing.familyLinks).toEqual([link])
    expect(sharing.adminFingerprint).toBe(admin.fingerprint)
    expect(sharing.members).toHaveLength(2)
    opened.session.lock()
  })

  it('refuse un lien créé par un non-administrateur', async () => {
    const { opened, vaultId, child, link, withMembers } = await adminVaultWithChild()
    await expect(
      setVaultFamilyLinks(withMembers, opened.session, vaultId, [link], child.fingerprint),
    ).rejects.toThrow()
    opened.session.lock()
  })

  it('refuse un lien dont le parent n’est pas l’administrateur épinglé', async () => {
    const { opened, vaultId, admin, child, link, withMembers } =
      await adminVaultWithChild()
    await expect(
      setVaultFamilyLinks(
        withMembers,
        opened.session,
        vaultId,
        [{ ...link, parentFingerprint: child.fingerprint }],
        admin.fingerprint,
      ),
    ).rejects.toThrow()
    opened.session.lock()
  })

  it('refuse un lien vers un membre absent du coffre', async () => {
    const { opened, vaultId, admin, withMembers } = await adminVaultWithChild()
    const outsider = await generateSharingIdentity()
    await expect(
      setVaultFamilyLinks(
        withMembers,
        opened.session,
        vaultId,
        [
          {
            parentFingerprint: admin.fingerprint,
            childFingerprint: outsider.fingerprint,
            category: 'enfant',
            createdAt: '2026-12-15T10:00:00.000Z',
          },
        ],
        admin.fingerprint,
      ),
    ).rejects.toThrow()
    opened.session.lock()
  })

  it('préserve les liens à la réécriture des membres et au renommage', async () => {
    const { opened, vaultId, admin, members, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const rewritten = await setVaultSharingMembers(
      withLink,
      opened.session,
      vaultId,
      members,
      admin.fingerprint,
    )
    expect(
      (await readVaultSharing(rewritten, opened.session, vaultId)).familyLinks,
    ).toEqual([link])
    const renamed = await renameVault(rewritten, opened.session, vaultId, 'Famille')
    const afterRename = await readVaultSharing(renamed, opened.session, vaultId)
    expect(afterRename.familyLinks).toEqual([link])
    expect(afterRename.members).toHaveLength(2)
    expect(afterRename.adminFingerprint).toBe(admin.fingerprint)
    opened.session.lock()
  })

  it('relit la catégorie déclarative après réouverture, format toujours v4', async () => {
    const { opened, vaultId, admin, link, withMembers } = await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const signed = await signVaultFile(withLink, opened.session, withMembers)
    expect(signed.version).toBe(4)
    const reopened = await openVaultFileWithMasterKey(signed, opened.session.masterKey)
    const sharing = await readVaultSharing(signed, reopened.session, vaultId)
    expect(sharing.familyLinks).toEqual([link])
    expect(familyCategoryRole(sharing.familyLinks[0]!.category)).toBe('read')
    reopened.session.lock()
    opened.session.lock()
  })

  it('un enfant en lecture ne peut pas écrire dans le coffre familial', async () => {
    const { opened, vaultId, admin, child, pkg, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const childFile = await createVaultFile(password, 'Enfant', fastKdf)
    const imported = await openSharedVaultPackage(pkg, child)
    const added = await addSharedVault(childFile.file, childFile.session, {
      vaultId,
      name: 'Famille',
      key: imported.vaultKey,
      role: imported.role,
      adminFingerprint: imported.admin.fingerprint,
    })
    expect(imported.role).toBe(familyCategoryRole(link.category))
    await expect(
      createItem(added.file, childFile.session, {
        ...emptyDraft('login', vaultId),
        title: 'Écriture interdite',
      }),
    ).rejects.toThrow('lecture seule')
    childFile.session.lock()
    opened.session.lock()
  })

  it('propage le lien déclaratif au membre qui importe le bundle complet', async () => {
    const { opened, vaultId, admin, child, pkg, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const bundle = createSharedVaultBundle(withLink, vaultId, pkg)
    const childFile = await createVaultFile(password, 'Enfant', fastKdf)
    const result = await importSharedVaultBundle(
      bundle,
      child,
      childFile.file,
      childFile.session,
      'Famille',
    )
    const sharing = await readVaultSharing(result.file, childFile.session, vaultId)
    expect(sharing.familyLinks).toEqual([link])
    expect(sharing.members).toHaveLength(2)
    childFile.session.lock()
    opened.session.lock()
  })

  it('retire le lien d’un membre révoqué lors de la réécriture des membres', async () => {
    const { opened, vaultId, admin, child, members, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const remaining = members.filter(
      (member) => member.fingerprint !== child.fingerprint,
    )
    const afterRevoke = await setVaultSharingMembers(
      withLink,
      opened.session,
      vaultId,
      remaining,
      admin.fingerprint,
    )
    const sharing = await readVaultSharing(afterRevoke, opened.session, vaultId)
    expect(sharing.familyLinks).toEqual([])
    expect(sharing.members.map((member) => member.fingerprint)).toEqual([
      admin.fingerprint,
    ])
    opened.session.lock()
  })
})
