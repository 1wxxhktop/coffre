import { describe, expect, it } from 'vitest'
import {
  createItem,
  createVaultFile,
  readVaultSharing,
  rotateVaultKey,
  setVaultFamilyLinks,
  setVaultSharingMembers,
  signVaultFile,
  unlockVaultFile,
} from './vault'
import { emptyDraft } from './types'
import { generateSharingIdentity, publicSharingIdentity } from './sharing'
import { createSharedVaultPackage, openSharedVaultPackage } from './sharingPackage'
import {
  createSharedVaultBundle,
  importSharedVaultBundle,
  signSharedVaultBundle,
} from './sharedVaultBundle'
import type { FamilyLink } from './familySharing'

const password = 'phrase de passe de test solide'
const fastKdf = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }
const createdAt = '2026-12-15T10:00:00.000Z'

function publicMember(
  identity: Awaited<ReturnType<typeof generateSharingIdentity>>,
  role: 'read' | 'write',
) {
  return { identity: publicSharingIdentity(identity), role }
}

/**
 * Coffre familial admin + enfant (lecture) + adolescent (écriture), liens
 * déclarés, un élément « avant rotation ». Les fichiers de l’enfant et de
 * l’adolescent ont importé le bundle initial (trois fichiers distincts).
 */
async function familyWithThreeFiles() {
  const opened = await createVaultFile(password, 'Coffre familial', fastKdf)
  const vaultId = opened.vaults[0].id
  const admin = await generateSharingIdentity()
  const child = await generateSharingIdentity()
  const teen = await generateSharingIdentity()
  const members = [
    { ...publicSharingIdentity(admin), role: 'write' as const },
    { ...publicSharingIdentity(child), role: 'read' as const },
    { ...publicSharingIdentity(teen), role: 'write' as const },
  ]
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
  const created = await createItem(opened.file, opened.session, {
    ...emptyDraft('login', vaultId),
    title: 'Avant rotation',
  })
  const withMembers = await setVaultSharingMembers(
    created.file,
    opened.session,
    vaultId,
    members,
    admin.fingerprint,
    pkg,
  )
  const childLink: FamilyLink = {
    parentFingerprint: admin.fingerprint,
    childFingerprint: child.fingerprint,
    category: 'enfant',
    createdAt,
  }
  const teenLink: FamilyLink = {
    parentFingerprint: admin.fingerprint,
    childFingerprint: teen.fingerprint,
    category: 'adolescent',
    createdAt,
  }
  const withLinks = await setVaultFamilyLinks(
    withMembers,
    opened.session,
    vaultId,
    [childLink, teenLink],
    admin.fingerprint,
  )
  const bundle1 = await signSharedVaultBundle(
    createSharedVaultBundle(withLinks, vaultId, pkg),
    admin,
  )
  const childFile = await createVaultFile(password, 'Enfant', fastKdf)
  const childImport = await importSharedVaultBundle(
    bundle1,
    child,
    childFile.file,
    childFile.session,
    'Famille',
  )
  const teenFile = await createVaultFile(password, 'Adolescent', fastKdf)
  const teenImport = await importSharedVaultBundle(
    bundle1,
    teen,
    teenFile.file,
    teenFile.session,
    'Famille',
  )
  return {
    opened,
    vaultId,
    admin,
    child,
    teen,
    members,
    pkg,
    childLink,
    teenLink,
    withLinks,
    bundle1,
    childFile,
    childImport,
    teenFile,
    teenImport,
  }
}

/**
 * Révocation guidée S09 côté administrateur, mêmes chemins que le provider :
 * rotation de clé, nouveau paquet pour les restants, bundle complet signé.
 */
async function revokeChildAndRotate(
  base: Awaited<ReturnType<typeof familyWithThreeFiles>>,
) {
  const { opened, vaultId, admin, child, members } = base
  const remaining = members.filter(
    (member) => member.fingerprint !== child.fingerprint,
  )
  const rotated = await rotateVaultKey(
    base.withLinks,
    opened.session,
    vaultId,
    new Uint8Array(32).fill(9),
  )
  const rotatedKey = opened.session.vaultKey(vaultId)
  if (!rotatedKey) throw new Error('Clé tournée absente')
  const pkg2 = await createSharedVaultPackage({
    vaultId,
    vaultKey: rotatedKey,
    admin,
    members: remaining.map((member) => ({
      identity: {
        encryptionPublicKey: member.encryptionPublicKey,
        signingPublicKey: member.signingPublicKey,
        fingerprint: member.fingerprint,
      },
      role: member.role,
    })),
    createdAt: '2026-12-16T10:00:00.000Z',
  })
  const withRemaining = await setVaultSharingMembers(
    rotated,
    opened.session,
    vaultId,
    remaining,
    admin.fingerprint,
    pkg2,
  )
  const after = await createItem(withRemaining, opened.session, {
    ...emptyDraft('login', vaultId),
    title: 'Après rotation',
  })
  const bundle2 = await signSharedVaultBundle(
    createSharedVaultBundle(after.file, vaultId, pkg2),
    admin,
  )
  return { remaining, rotated, pkg2, withRemaining, after, bundle2 }
}

describe('révocation familiale guidée (S09, trois fichiers)', () => {
  it('après révocation + rotation : le révoqué ne déchiffre pas le bundle tourné, les restants adoptent la rotation du même administrateur', async () => {
    const base = await familyWithThreeFiles()
    const { opened, vaultId, teen, teenFile, teenImport, child, childFile, childImport } =
      base
    const { pkg2, withRemaining, after, bundle2 } =
      await revokeChildAndRotate(base)

    // Le lien familial du révoqué est retiré ; celui de l’adolescent reste.
    const sharing = await readVaultSharing(after.file, opened.session, vaultId)
    expect(sharing.members.map((member) => member.fingerprint)).toEqual([
      base.admin.fingerprint,
      teen.fingerprint,
    ])
    expect(sharing.familyLinks).toEqual([base.teenLink])
    expect(after.file.version).toBe(4)
    void withRemaining
    void pkg2

    // L’ancien membre ne peut pas ouvrir le nouveau paquet (aucune enveloppe).
    await expect(openSharedVaultPackage(bundle2.package, child)).rejects.toThrow()
    await expect(
      importSharedVaultBundle(bundle2, child, childImport.file, childFile.session),
    ).rejects.toThrow()

    // L’adolescent restant adopte la rotation du même administrateur épinglé
    // et lit l’élément créé après la rotation.
    const adopted = await importSharedVaultBundle(
      bundle2,
      teen,
      teenImport.file,
      teenFile.session,
    )
    const signed = await signVaultFile(adopted.file, teenFile.session, teenImport.file)
    const reopened = await unlockVaultFile(signed, password)
    expect(reopened.items.some((item) => item.title === 'Après rotation')).toBe(true)
    expect(reopened.items.some((item) => item.title === 'Avant rotation')).toBe(true)
    reopened.session.lock()
    childFile.session.lock()
    teenFile.session.lock()
    opened.session.lock()
  })

  it('un bundle tourné par un autre administrateur reste refusé à l’adoption', async () => {
    const base = await familyWithThreeFiles()
    const { opened, vaultId, teen, teenFile, teenImport } = base
    const { after } = await revokeChildAndRotate(base)
    const otherAdmin = await generateSharingIdentity()
    const forgedPkg = await createSharedVaultPackage({
      vaultId,
      vaultKey: new Uint8Array(32).fill(22),
      admin: otherAdmin,
      members: [publicMember(teen, 'write')],
    })
    const forgedBundle = await signSharedVaultBundle(
      createSharedVaultBundle(after.file, vaultId, forgedPkg),
      otherAdmin,
    )
    await expect(
      importSharedVaultBundle(forgedBundle, teen, teenImport.file, teenFile.session),
    ).rejects.toThrow('Changement d’administrateur')
    teenFile.session.lock()
    opened.session.lock()
  })

  it('comportement assumé (note §2.8.1) : l’ancien contenu reste lisible par le révoqué, pas un bug', async () => {
    const base = await familyWithThreeFiles()
    const { opened, child, childFile, childImport, bundle1 } = base
    await revokeChildAndRotate(base)
    // L’ancien paquet ouvre toujours l’ancienne clé pour l’enfant révoqué…
    const openedPkg = await openSharedVaultPackage(bundle1.package, child)
    expect(openedPkg.role).toBe('read')
    // …et son fichier importé avant rotation lit encore l’ancien contenu.
    // La rotation ne protège que les écritures futures (forward-only).
    const signed = await signVaultFile(
      childImport.file,
      childFile.session,
      childFile.file,
    )
    const reopened = await unlockVaultFile(signed, password)
    expect(reopened.items.some((item) => item.title === 'Avant rotation')).toBe(true)
    expect(reopened.items.some((item) => item.title === 'Après rotation')).toBe(false)
    reopened.session.lock()
    childFile.session.lock()
    opened.session.lock()
  })
})
