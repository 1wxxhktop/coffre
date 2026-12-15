import { describe, expect, it } from 'vitest'
import {
  addSharedVault,
  createItem,
  createVaultFile,
  openVaultFileWithMasterKey,
  readVaultSharing,
  renameVault,
  rotateVaultKey,
  setVaultFamilyLinks,
  setVaultSharingMembers,
  signVaultFile,
} from './vault'
import { openJson, sealJson, vaultMetaAad } from './crypto'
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

/** Ré-scelle les métadonnées d'un coffre après mutation directe (forgé). */
async function forgeMeta(
  file: Awaited<ReturnType<typeof adminVaultWithChild>>['withMembers'],
  vaultId: string,
  session: Awaited<ReturnType<typeof adminVaultWithChild>>['opened']['session'],
  mutate: (meta: Record<string, unknown>) => void,
) {
  const record = file.vaults.find((vault) => vault.id === vaultId)
  if (!record) throw new Error('Coffre introuvable')
  const key = session.vaultKey(vaultId)
  const meta = await openJson<Record<string, unknown>>(
    record.name,
    key,
    vaultMetaAad(vaultId),
  )
  mutate(meta)
  const sealed = await sealJson(meta, key, vaultMetaAad(vaultId))
  return {
    ...file,
    vaults: file.vaults.map((vault) =>
      vault.id === vaultId ? { ...vault, name: sealed } : vault,
    ),
  }
}

async function rawMeta(
  file: Awaited<ReturnType<typeof adminVaultWithChild>>['withMembers'],
  vaultId: string,
  key: Uint8Array,
) {
  const record = file.vaults.find((vault) => vault.id === vaultId)
  if (!record) throw new Error('Coffre introuvable')
  return openJson<Record<string, unknown>>(record.name, key, vaultMetaAad(vaultId))
}

/** Fichier admin avec un adolescent en écriture en plus de l'enfant en lecture. */
async function adminVaultWithTeen() {
  const base = await adminVaultWithChild()
  const teen = await generateSharingIdentity()
  const members = [
    ...base.members,
    { ...publicSharingIdentity(teen), role: 'write' as const },
  ]
  const withMembers = await setVaultSharingMembers(
    base.withMembers,
    base.opened.session,
    base.vaultId,
    members,
    base.admin.fingerprint,
    base.pkg,
  )
  return { ...base, teen, members, withMembers }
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
    await setVaultFamilyLinks(withMembers, opened.session, vaultId, [link], admin.fingerprint)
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

  it('refuse de déclarer un enfant sur un membre en écriture (catégorie/rôle)', async () => {
    const { opened, vaultId, admin, teen, withMembers } = await adminVaultWithTeen()
    await expect(
      setVaultFamilyLinks(
        withMembers,
        opened.session,
        vaultId,
        [
          {
            parentFingerprint: admin.fingerprint,
            childFingerprint: teen.fingerprint,
            category: 'enfant',
            createdAt: '2026-12-15T10:00:00.000Z',
          },
        ],
        admin.fingerprint,
      ),
    ).rejects.toThrow('en lecture seule')
    opened.session.lock()
  })

  it('refuse de déclarer un adolescent sur un membre en lecture (catégorie/rôle)', async () => {
    const { opened, vaultId, admin, child, withMembers } = await adminVaultWithTeen()
    await expect(
      setVaultFamilyLinks(
        withMembers,
        opened.session,
        vaultId,
        [
          {
            parentFingerprint: admin.fingerprint,
            childFingerprint: child.fingerprint,
            category: 'adolescent',
            createdAt: '2026-12-15T10:00:00.000Z',
          },
        ],
        admin.fingerprint,
      ),
    ).rejects.toThrow('écriture')
    opened.session.lock()
  })

  it('accepte les déclarations catégorie/rôle cohérentes', async () => {
    const { opened, vaultId, admin, child, teen, link, withMembers } =
      await adminVaultWithTeen()
    const teenLink: FamilyLink = {
      parentFingerprint: admin.fingerprint,
      childFingerprint: teen.fingerprint,
      category: 'adolescent',
      createdAt: '2026-12-15T10:00:00.000Z',
    }
    const withLinks = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link, teenLink],
      admin.fingerprint,
    )
    expect(
      (await readVaultSharing(withLinks, opened.session, vaultId)).familyLinks,
    ).toEqual([link, teenLink])
    expect(child.fingerprint).not.toBe(teen.fingerprint)
    opened.session.lock()
  })

  it('masque les liens fantômes à la lecture et après renommage', async () => {
    const { opened, vaultId, admin, child, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const outsider = await generateSharingIdentity()
    const forged = await forgeMeta(withLink, vaultId, opened.session, (meta) => {
      meta.familyLinks = [
        link,
        {
          parentFingerprint: admin.fingerprint,
          childFingerprint: outsider.fingerprint,
          category: 'enfant',
          createdAt: '2026-12-15T10:00:00.000Z',
        },
        {
          parentFingerprint: child.fingerprint,
          childFingerprint: child.fingerprint,
          category: 'enfant',
          createdAt: '2026-12-15T10:00:00.000Z',
        },
      ]
    })
    expect(
      (await readVaultSharing(forged, opened.session, vaultId)).familyLinks,
    ).toEqual([link])
    const renamed = await renameVault(forged, opened.session, vaultId, 'Famille')
    expect(
      (await readVaultSharing(renamed, opened.session, vaultId)).familyLinks,
    ).toEqual([link])
    const key = opened.session.vaultKey(vaultId)
    expect((await rawMeta(renamed, vaultId, key)).familyLinks).toEqual([link])
    opened.session.lock()
  })

  it('préserve un champ inconnu synthétique à la rotation et à la réécriture des membres', async () => {
    const { opened, vaultId, admin, members, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const inconnu = { nid: 'synthetique', valeurs: [1, 2, 'x'], drapeau: true }
    const forged = await forgeMeta(withLink, vaultId, opened.session, (meta) => {
      meta.champSynthetiqueInconnu = inconnu
    })
    const nextKey = new Uint8Array(32).fill(7)
    const rotated = await rotateVaultKey(forged, opened.session, vaultId, nextKey)
    const apresRotation = await rawMeta(rotated, vaultId, nextKey)
    expect(apresRotation.champSynthetiqueInconnu).toEqual(inconnu)
    expect(apresRotation.familyLinks).toEqual([link])
    const rewritten = await setVaultSharingMembers(
      rotated,
      opened.session,
      vaultId,
      members,
      admin.fingerprint,
    )
    const apresReecriture = await rawMeta(
      rewritten,
      vaultId,
      opened.session.vaultKey(vaultId),
    )
    expect(apresReecriture.champSynthetiqueInconnu).toEqual(inconnu)
    expect(apresReecriture.familyLinks).toEqual([link])
    opened.session.lock()
  })

  it('adoption bundle : liste expéditeur explicitement vide efface les liens locaux', async () => {
    const { opened, vaultId, admin, child, members, pkg, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const childFile = await createVaultFile(password, 'Enfant', fastKdf)
    const first = await importSharedVaultBundle(
      createSharedVaultBundle(withLink, vaultId, pkg),
      child,
      childFile.file,
      childFile.session,
      'Famille',
    )
    expect(
      (await readVaultSharing(first.file, childFile.session, vaultId)).familyLinks,
    ).toEqual([link])
    const cleared = await setVaultFamilyLinks(
      withLink,
      opened.session,
      vaultId,
      [],
      admin.fingerprint,
    )
    const pkg2 = await createSharedVaultPackage({
      vaultId,
      vaultKey: opened.session.vaultKey(vaultId),
      admin,
      members: members.map((member) => ({
        identity: {
          encryptionPublicKey: member.encryptionPublicKey,
          signingPublicKey: member.signingPublicKey,
          fingerprint: member.fingerprint,
        },
        role: member.role,
      })),
      createdAt: '2026-12-16T10:00:00.000Z',
    })
    const second = await importSharedVaultBundle(
      createSharedVaultBundle(cleared, vaultId, pkg2),
      child,
      first.file,
      childFile.session,
    )
    expect(
      (await readVaultSharing(second.file, childFile.session, vaultId)).familyLinks,
    ).toEqual([])
    childFile.session.lock()
    opened.session.lock()
  })

  it('adoption bundle : métadonnées expéditeur sans familyLinks conservent les liens locaux', async () => {
    const { opened, vaultId, admin, child, members, pkg, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const childFile = await createVaultFile(password, 'Enfant', fastKdf)
    const first = await importSharedVaultBundle(
      createSharedVaultBundle(withLink, vaultId, pkg),
      child,
      childFile.file,
      childFile.session,
      'Famille',
    )
    const absent = await forgeMeta(withLink, vaultId, opened.session, (meta) => {
      delete meta.familyLinks
    })
    const pkg2 = await createSharedVaultPackage({
      vaultId,
      vaultKey: opened.session.vaultKey(vaultId),
      admin,
      members: members.map((member) => ({
        identity: {
          encryptionPublicKey: member.encryptionPublicKey,
          signingPublicKey: member.signingPublicKey,
          fingerprint: member.fingerprint,
        },
        role: member.role,
      })),
      createdAt: '2026-12-16T10:00:00.000Z',
    })
    const second = await importSharedVaultBundle(
      createSharedVaultBundle(absent, vaultId, pkg2),
      child,
      first.file,
      childFile.session,
    )
    expect(
      (await readVaultSharing(second.file, childFile.session, vaultId)).familyLinks,
    ).toEqual([link])
    childFile.session.lock()
    opened.session.lock()
  })

  it('adoption avec rotation de clé : reprend les liens de l’expéditeur', async () => {
    const { opened, vaultId, admin, child, members, link, withMembers } =
      await adminVaultWithChild()
    const withLink = await setVaultFamilyLinks(
      withMembers,
      opened.session,
      vaultId,
      [link],
      admin.fingerprint,
    )
    const childFile = await createVaultFile(password, 'Enfant', fastKdf)
    const childPkgFile = await createSharedVaultPackage({
      vaultId,
      vaultKey: opened.session.vaultKey(vaultId),
      admin,
      members: members.map((member) => ({
        identity: {
          encryptionPublicKey: member.encryptionPublicKey,
          signingPublicKey: member.signingPublicKey,
          fingerprint: member.fingerprint,
        },
        role: member.role,
      })),
      createdAt: '2026-12-15T10:00:00.000Z',
    })
    const first = await importSharedVaultBundle(
      createSharedVaultBundle(withMembers, vaultId, childPkgFile),
      child,
      childFile.file,
      childFile.session,
      'Famille',
    )
    expect(
      (await readVaultSharing(first.file, childFile.session, vaultId)).familyLinks,
    ).toEqual([])
    const nextKey = new Uint8Array(32).fill(9)
    const rotated = await rotateVaultKey(withLink, opened.session, vaultId, nextKey)
    const pkg2 = await createSharedVaultPackage({
      vaultId,
      vaultKey: nextKey,
      admin,
      members: members.map((member) => ({
        identity: {
          encryptionPublicKey: member.encryptionPublicKey,
          signingPublicKey: member.signingPublicKey,
          fingerprint: member.fingerprint,
        },
        role: member.role,
      })),
      createdAt: '2026-12-17T10:00:00.000Z',
    })
    const second = await importSharedVaultBundle(
      createSharedVaultBundle(rotated, vaultId, pkg2),
      child,
      first.file,
      childFile.session,
    )
    expect(
      (await readVaultSharing(second.file, childFile.session, vaultId)).familyLinks,
    ).toEqual([link])
    childFile.session.lock()
    opened.session.lock()
  })
})
