import { describe, expect, it } from 'vitest'
import {
  applyFamilyCategoryChange,
  canTransitionFamilyCategory,
  familyCategoryRole,
  type FamilyLink,
} from './familySharing'
import {
  buildPackageMembers,
  createMemberRoleChangePackage,
  createSharedVaultPackage,
  openSharedVaultPackage,
  parseSharedVaultPackage,
} from './sharingPackage'
import {
  createItem,
  createVaultFile,
  openVaultFileWithMasterKey,
  readVaultSharing,
  setVaultFamilyLinks,
  setVaultSharingMembers,
  signVaultFile,
} from './vault'
import { generateSharingIdentity, publicSharingIdentity } from './sharing'
import {
  createSharedVaultBundle,
  importSharedVaultBundle,
  signSharedVaultBundle,
} from './sharedVaultBundle'
import {
  sharedBundleFileName,
  syncSharedVault,
  type SharedSyncIO,
} from './sharedSync'
import { emptyDraft } from './types'

const password = 'phrase de passe de test solide'
const fastKdf = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }
const T1 = '2026-12-15T10:00:00.000Z'
const T2 = '2026-12-15T11:00:00.000Z'
const T3 = '2026-12-15T12:00:00.000Z'

async function adminFamily() {
  const opened = await createVaultFile(password, 'Coffre familial', fastKdf)
  const vaultId = opened.vaults[0].id
  const admin = await generateSharingIdentity()
  const child = await generateSharingIdentity()
  const vaultKey = opened.session.vaultKey(vaultId)
  if (!vaultKey) throw new Error('Cle de coffre absente')
  const members = [
    { ...publicSharingIdentity(admin), role: 'write' as const },
    { ...publicSharingIdentity(child), role: 'read' as const },
  ]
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
    createdAt: T1,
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
    createdAt: T1,
  }
  const withLink = await setVaultFamilyLinks(
    withMembers,
    opened.session,
    vaultId,
    [link],
    admin.fingerprint,
  )
  return { opened, vaultId, admin, child, pkg, members, link, withLink }
}

type AdminFamily = Awaited<ReturnType<typeof adminFamily>>

async function adoptedChild(ctx: AdminFamily) {
  const childFile = await createVaultFile(password, 'Enfant', fastKdf)
  const result = await importSharedVaultBundle(
    createSharedVaultBundle(ctx.withLink, ctx.vaultId, ctx.pkg),
    ctx.child,
    childFile.file,
    childFile.session,
    'Famille',
  )
  return { childFile, result }
}

async function changeCategory(
  ctx: AdminFamily,
  baseFile: AdminFamily['withLink'],
  currentMembers: AdminFamily['members'],
  currentLinks: FamilyLink[],
  category: FamilyLink['category'],
  createdAt: string,
) {
  const vaultKey = ctx.opened.session.vaultKey(ctx.vaultId)
  if (!vaultKey) throw new Error('Cle de coffre absente')
  const nextLinks = applyFamilyCategoryChange(
    currentLinks,
    ctx.admin.fingerprint,
    ctx.child.fingerprint,
    category,
    createdAt,
  )
  const change = await createMemberRoleChangePackage({
    vaultId: ctx.vaultId,
    vaultKey,
    admin: ctx.admin,
    pinnedAdminFingerprint: ctx.admin.fingerprint,
    currentMembers,
    targetFingerprint: ctx.child.fingerprint,
    nextRole: familyCategoryRole(category),
    createdAt,
  })
  const withMembers = await setVaultSharingMembers(
    baseFile,
    ctx.opened.session,
    ctx.vaultId,
    change.members,
    ctx.admin.fingerprint,
    change.package,
    nextLinks,
  )
  return {
    nextLinks,
    change,
    withMembers,
    bundle: createSharedVaultBundle(withMembers, ctx.vaultId, change.package),
  }
}

describe('roles et promotion familiale (S07)', () => {
  it('generation : le role choisi pour un nouveau membre est signe dans le paquet', async () => {
    const admin = await generateSharingIdentity()
    const child = await generateSharingIdentity()
    const members = buildPackageMembers(publicSharingIdentity(admin), [], [
      { identity: publicSharingIdentity(child), role: 'write' },
    ])
    expect(members[0]?.identity.fingerprint).toBe(admin.fingerprint)
    expect(members[0]?.role).toBe('write')
    expect(members.find((m) => m.identity.fingerprint === child.fingerprint)?.role).toBe('write')
    const pkg = await createSharedVaultPackage({
      vaultId: 'v-famille',
      vaultKey: new Uint8Array(32).fill(3),
      admin,
      members,
      createdAt: T1,
    })
    const opened = await openSharedVaultPackage(pkg, child)
    expect(opened.role).toBe('write')
  })

  it('generation : un membre deja present garde son role signe existant', async () => {
    const admin = await generateSharingIdentity()
    const child = await generateSharingIdentity()
    const teen = await generateSharingIdentity()
    const members = buildPackageMembers(
      publicSharingIdentity(admin),
      [
        { identity: publicSharingIdentity(admin), role: 'write' },
        { identity: publicSharingIdentity(child), role: 'write' },
      ],
      [
        { identity: publicSharingIdentity(child), role: 'read' },
        { identity: publicSharingIdentity(teen), role: 'read' },
      ],
    )
    expect(members).toHaveLength(3)
    expect(members.find((m) => m.identity.fingerprint === child.fingerprint)?.role).toBe('write')
    expect(members.find((m) => m.identity.fingerprint === teen.fingerprint)?.role).toBe('read')
  })

  it('transitions familiales : seuls les passages prevus sont acceptes', () => {
    const link: FamilyLink = {
      parentFingerprint: 'SHA256:admin',
      childFingerprint: 'SHA256:enfant',
      category: 'enfant',
      createdAt: T1,
    }
    expect(canTransitionFamilyCategory('enfant', 'adolescent')).toBe(true)
    expect(canTransitionFamilyCategory('enfant', 'adulte')).toBe(false)
    expect(canTransitionFamilyCategory('adolescent', 'adulte')).toBe(true)
    expect(canTransitionFamilyCategory('adolescent', 'enfant')).toBe(true)
    expect(canTransitionFamilyCategory('adulte', 'enfant')).toBe(true)
    expect(canTransitionFamilyCategory('adulte', 'adolescent')).toBe(false)
    expect(canTransitionFamilyCategory('enfant', 'enfant')).toBe(false)
    expect(
      applyFamilyCategoryChange([link], 'SHA256:admin', 'SHA256:enfant', 'adolescent', T2),
    ).toEqual([{ ...link, category: 'adolescent', createdAt: T2 }])
    expect(() =>
      applyFamilyCategoryChange([link], 'SHA256:admin', 'SHA256:enfant', 'adulte', T2),
    ).toThrow()
    expect(() =>
      applyFamilyCategoryChange([link], 'SHA256:autre', 'SHA256:enfant', 'adolescent', T2),
    ).toThrow(/administrateur/)
    expect(() =>
      applyFamilyCategoryChange([link], 'SHA256:admin', 'SHA256:inconnu', 'adolescent', T2),
    ).toThrow()
    expect(() =>
      applyFamilyCategoryChange([link], 'SHA256:admin', 'SHA256:enfant', 'enfant', T2),
    ).toThrow()
  })

  it('promotion signee par l administrateur epingle : le membre passe en ecriture', async () => {
    const ctx = await adminFamily()
    const vaultKey = ctx.opened.session.vaultKey(ctx.vaultId)
    if (!vaultKey) throw new Error('Cle de coffre absente')
    const change = await createMemberRoleChangePackage({
      vaultId: ctx.vaultId,
      vaultKey,
      admin: ctx.admin,
      pinnedAdminFingerprint: ctx.admin.fingerprint,
      currentMembers: ctx.members,
      targetFingerprint: ctx.child.fingerprint,
      nextRole: 'write',
      createdAt: T2,
    })
    expect(change.members.find((m) => m.fingerprint === ctx.child.fingerprint)?.role).toBe('write')
    expect(change.members.find((m) => m.fingerprint === ctx.admin.fingerprint)?.role).toBe('write')
    const opened = await openSharedVaultPackage(change.package, ctx.child)
    expect(opened.role).toBe('write')
    expect(opened.admin.fingerprint).toBe(ctx.admin.fingerprint)
    ctx.opened.session.lock()
  })

  it('promotion signee par un non-administrateur refusee, role et issuedBy proteges par la signature', async () => {
    const ctx = await adminFamily()
    const vaultKey = ctx.opened.session.vaultKey(ctx.vaultId)
    if (!vaultKey) throw new Error('Cle de coffre absente')
    await expect(
      createMemberRoleChangePackage({
        vaultId: ctx.vaultId,
        vaultKey,
        admin: ctx.child,
        pinnedAdminFingerprint: ctx.admin.fingerprint,
        currentMembers: ctx.members,
        targetFingerprint: ctx.child.fingerprint,
        nextRole: 'write',
        createdAt: T2,
      }),
    ).rejects.toThrow(/administrateur/)
    const tampered = JSON.parse(JSON.stringify(ctx.pkg)) as {
      members: Array<{ identity: { fingerprint: string }; role: { role: string; issuedBy: string } }>
    }
    const childEntry = tampered.members.find(
      (m) => m.identity.fingerprint === ctx.child.fingerprint,
    )
    if (!childEntry) throw new Error('Membre introuvable dans le paquet')
    childEntry.role.role = 'write'
    await expect(parseSharedVaultPackage(tampered)).rejects.toThrow(
      'Signature du rôle invalide',
    )
    const tamperedBy = JSON.parse(JSON.stringify(ctx.pkg)) as typeof tampered
    const childEntry2 = tamperedBy.members.find(
      (m) => m.identity.fingerprint === ctx.child.fingerprint,
    )
    if (!childEntry2) throw new Error('Membre introuvable dans le paquet')
    childEntry2.role.issuedBy = ctx.child.fingerprint
    await expect(parseSharedVaultPackage(tamperedBy)).rejects.toThrow()
    ctx.opened.session.lock()
  })

  it('enfant en lecture puis adolescent en ecriture : adoption du bundle de promotion entre deux fichiers', async () => {
    const ctx = await adminFamily()
    const { childFile, result } = await adoptedChild(ctx)
    expect(childFile.session.vaultRole(ctx.vaultId)).toBe('read')
    await expect(
      createItem(result.file, childFile.session, {
        ...emptyDraft('login', ctx.vaultId),
        title: 'Ecriture interdite',
      }),
    ).rejects.toThrow('lecture seule')

    const promoted = await changeCategory(
      ctx,
      ctx.withLink,
      ctx.members,
      [ctx.link],
      'adolescent',
      T2,
    )
    const adopted = await importSharedVaultBundle(
      promoted.bundle,
      ctx.child,
      result.file,
      childFile.session,
    )
    expect(childFile.session.vaultRole(ctx.vaultId)).toBe('write')
    const sharing = await readVaultSharing(adopted.file, childFile.session, ctx.vaultId)
    expect(sharing.familyLinks).toEqual(promoted.nextLinks)
    expect(
      sharing.members.find((m) => m.fingerprint === ctx.child.fingerprint)?.role,
    ).toBe('write')

    const created = await createItem(adopted.file, childFile.session, {
      ...emptyDraft('login', ctx.vaultId),
      title: 'Ecriture autorisee',
    })
    expect(created.item.title).toBe('Ecriture autorisee')
    const signed = await signVaultFile(created.file, childFile.session, result.file)
    expect(signed.version).toBe(4)
    const reopened = await openVaultFileWithMasterKey(signed, childFile.session.masterKey)
    expect(reopened.session.vaultRole(ctx.vaultId)).toBe('write')
    const reopenedSharing = await readVaultSharing(signed, reopened.session, ctx.vaultId)
    expect(reopenedSharing.familyLinks).toEqual(promoted.nextLinks)
    reopened.session.lock()
    childFile.session.lock()
    ctx.opened.session.lock()
  })

  it('retrogradation signee : l adolescent repasse en lecture et ne peut plus ecrire apres adoption', async () => {
    const ctx = await adminFamily()
    const { childFile, result } = await adoptedChild(ctx)
    const promoted = await changeCategory(
      ctx,
      ctx.withLink,
      ctx.members,
      [ctx.link],
      'adolescent',
      T2,
    )
    const afterPromotion = await importSharedVaultBundle(
      promoted.bundle,
      ctx.child,
      result.file,
      childFile.session,
    )
    expect(childFile.session.vaultRole(ctx.vaultId)).toBe('write')

    const demoted = await changeCategory(
      ctx,
      promoted.withMembers,
      promoted.change.members,
      promoted.nextLinks,
      'enfant',
      T3,
    )
    expect(demoted.change.members.find((m) => m.fingerprint === ctx.child.fingerprint)?.role).toBe('read')
    const afterDemotion = await importSharedVaultBundle(
      demoted.bundle,
      ctx.child,
      afterPromotion.file,
      childFile.session,
    )
    expect(childFile.session.vaultRole(ctx.vaultId)).toBe('read')
    const sharing = await readVaultSharing(afterDemotion.file, childFile.session, ctx.vaultId)
    expect(sharing.familyLinks).toEqual(demoted.nextLinks)
    await expect(
      createItem(afterDemotion.file, childFile.session, {
        ...emptyDraft('login', ctx.vaultId),
        title: 'Ecriture interdite',
      }),
    ).rejects.toThrow('lecture seule')
    childFile.session.lock()
    ctx.opened.session.lock()
  })

  it('declarer adulte : nouveau paquet signe meme si le role reste en ecriture', async () => {
    const ctx = await adminFamily()
    const promoted = await changeCategory(
      ctx,
      ctx.withLink,
      ctx.members,
      [ctx.link],
      'adolescent',
      T2,
    )
    const adult = await changeCategory(
      ctx,
      promoted.withMembers,
      promoted.change.members,
      promoted.nextLinks,
      'adulte',
      T3,
    )
    expect(adult.nextLinks[0]?.category).toBe('adulte')
    expect(adult.change.package.createdAt).toBe(T3)
    expect(adult.change.members.find((m) => m.fingerprint === ctx.child.fingerprint)?.role).toBe('write')
    const opened = await openSharedVaultPackage(adult.change.package, ctx.child)
    expect(opened.role).toBe('write')
    ctx.opened.session.lock()
  })

  it('AUD-13 rejouee : un bundle signe par un autre administrateur est refuse a l adoption', async () => {
    const ctx = await adminFamily()
    const { childFile, result } = await adoptedChild(ctx)
    const vaultKey = ctx.opened.session.vaultKey(ctx.vaultId)
    if (!vaultKey) throw new Error('Cle de coffre absente')
    const forgedPkg = await createSharedVaultPackage({
      vaultId: ctx.vaultId,
      vaultKey,
      admin: ctx.child,
      members: [{ identity: publicSharingIdentity(ctx.child), role: 'write' }],
      createdAt: T2,
    })
    const forgedBundle = createSharedVaultBundle(ctx.withLink, ctx.vaultId, forgedPkg)
    await expect(
      importSharedVaultBundle(forgedBundle, ctx.child, result.file, childFile.session),
    ).rejects.toThrow(/Changement d/)
    expect(childFile.session.vaultRole(ctx.vaultId)).toBe('read')
    childFile.session.lock()
    ctx.opened.session.lock()
  })

  it('sync : un bundle expedie par un membre en lecture est ignore', async () => {
    const opened = await createVaultFile(password, 'Coffre familial', fastKdf)
    const vaultId = opened.vaults[0].id
    const admin = await generateSharingIdentity()
    const reader = await generateSharingIdentity()
    const vaultKey = opened.session.vaultKey(vaultId)
    if (!vaultKey) throw new Error('Cle de coffre absente')
    const pkg = await createSharedVaultPackage({
      vaultId,
      vaultKey,
      admin,
      members: [
        { identity: publicSharingIdentity(admin), role: 'write' },
        { identity: publicSharingIdentity(reader), role: 'read' },
      ],
      createdAt: T1,
    })
    const members = [
      { ...publicSharingIdentity(admin), role: 'write' as const },
      { ...publicSharingIdentity(reader), role: 'read' as const },
    ]
    const withMembers = await setVaultSharingMembers(
      opened.file,
      opened.session,
      vaultId,
      members,
      admin.fingerprint,
      pkg,
    )
    const readerFile = await createVaultFile(password, 'Lecteur', fastKdf)
    const readerImport = await importSharedVaultBundle(
      createSharedVaultBundle(withMembers, vaultId, pkg),
      reader,
      readerFile.file,
      readerFile.session,
      'Famille',
    )
    const readerBundle = await signSharedVaultBundle(
      createSharedVaultBundle(readerImport.file, vaultId, pkg),
      reader,
    )
    const files = new Map<string, string>()
    files.set(
      sharedBundleFileName(vaultId, reader.fingerprint),
      JSON.stringify(readerBundle),
    )
    const io: SharedSyncIO = {
      list: async () =>
        [...files.keys()].sort().map((name) => ({
          name,
          size: files.get(name)?.length ?? 0,
          modifiedAt: null,
        })),
      read: async (name) => files.get(name) ?? null,
      write: async (name, contents) => {
        files.set(name, contents)
      },
    }
    const result = await syncSharedVault({
      file: withMembers,
      session: opened.session,
      identity: admin,
      vaultId,
      package: pkg,
      io,
      lastImports: {},
    })
    expect(result.warnings.join(' ')).toContain('membre en lecture')
    readerFile.session.lock()
    opened.session.lock()
  })
})
