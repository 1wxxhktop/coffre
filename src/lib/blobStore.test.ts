import { describe, expect, it } from 'vitest'
import {
  blobStoreAvailable,
  davBlobIds,
  newBlobKey,
  referencedBlobIds,
  verifyBlobPlaintext,
} from './blobStore'
import { sha256 as sha256Bytes } from './crypto'
import { mergeVaultFiles } from './sync'
import {
  emptyDraft,
  type AttachmentMeta,
  type ItemDraft,
  type LoginItem,
  type VaultItem,
} from './types'
import {
  createItem,
  createVaultFile,
  listItemVersions,
  preserveConflictVersion,
  signVaultFile,
  unlockVaultFile,
  updateItem,
} from './vault'

describe('coffre de fichiers en flux', () => {
  it('génère une clé de 32 octets en base64', () => {
    const key = newBlobKey()
    expect(atob(key)).toHaveLength(32)
    expect(newBlobKey()).not.toBe(key)
  })

  it('refuse les commandes hors desktop', () => {
    expect(blobStoreAvailable()).toBe(false)
  })

  it('liste les blobs référencés par les pièces jointes', () => {
    const items = [
      {
        attachments: [
          { storage: 'blob', blobId: 'b_one' },
          { storage: 'blob', blobId: 'b_one' },
          { storage: 'inline', blobId: 'b_ignore' },
          { storage: 'blob' },
        ],
      },
      {
        attachments: [{ storage: 'blob', blobId: 'b_two' }],
      },
    ] as unknown as VaultItem[]
    expect(referencedBlobIds(items).sort()).toEqual(['b_one', 'b_two'])
  })

  it('inclut les blobs référencés uniquement par une version archivée (conflit)', () => {
    const items = [
      {
        attachments: [{ storage: 'blob', blobId: 'b_actuel' }],
      },
    ] as unknown as VaultItem[]
    // Contenu déchiffré d'une version perdante archivée par preserveConflictVersion :
    // sa pièce jointe blob n'est référencée par aucun élément courant.
    const versionAttachments = [
      { storage: 'blob', blobId: 'b_version_perdante' },
      { storage: 'inline', blobId: 'b_ignore' },
      { storage: 'blob', blobId: 'b_actuel' },
    ] as unknown as VaultItem['attachments']
    expect(referencedBlobIds(items, versionAttachments).sort()).toEqual([
      'b_actuel',
      'b_version_perdante',
    ])
  })
})

function blobAttachment(blobId: string): AttachmentMeta {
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

describe('davBlobIds — composition (versions archivées)', () => {
  it('inclut un blob référencé uniquement par une version archivée fabriquée et signale un élément illisible', async () => {
    const items = [
      { id: 'i_un', attachments: [blobAttachment('b_actuel')] },
      { id: 'i_deux', attachments: [blobAttachment('b_deux')] },
    ] as unknown as VaultItem[]
    const result = await davBlobIds(items, async (itemId) => {
      if (itemId === 'i_un') return [blobAttachment('b_version_perdante')]
      throw new Error('version illisible')
    })
    expect(result.ids.sort()).toEqual(['b_actuel', 'b_deux', 'b_version_perdante'])
    expect(result.unreadableItemIds).toEqual(['i_deux'])
  })

  it('inclut le blob de la version perdante archivée par preserveConflictVersion (état fusionné réel)', async () => {
    const password = 'phrase de passe de test solide'
    const fastKdf = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }
    const opened = await createVaultFile(password, 'Personnel', fastKdf)
    const vaultId = opened.vaults[0].id
    const created = await createItem(opened.file, opened.session, {
      ...emptyDraft('login', vaultId),
      title: 'Base',
      username: 'studio26',
      password: 's3cret!',
      type: 'login',
      totp: '',
    } as ItemDraft)
    const base = await signVaultFile(created.file, opened.session, opened.file)
    const login = created.item as LoginItem
    const leftDraft = await updateItem(base, opened.session, {
      ...login,
      title: 'Titre gauche',
      attachments: [blobAttachment('b_gauche')],
    })
    const left = await signVaultFile(leftDraft.file, opened.session, base)
    const rightDraft = await updateItem(base, opened.session, {
      ...login,
      title: 'Titre droite',
      attachments: [blobAttachment('b_droite')],
    })
    const right = await signVaultFile(rightDraft.file, opened.session, base)
    const merged = mergeVaultFiles(left, [right])
    expect(merged.conflicts).toHaveLength(1)
    const conflict = merged.conflicts[0]
    if (conflict.kind !== 'item') throw new Error('conflit attendu sur un élément')
    const preserved = await preserveConflictVersion(merged.file, opened.session, conflict.losing)
    expect(preserved.warning).toBeUndefined()
    expect(preserved.archived).toBe(true)
    const signed = await signVaultFile(preserved.file, opened.session, left)
    const reopened = await unlockVaultFile(signed, password)
    const winner = reopened.items[0]
    const winnerBlobIds = (winner.attachments ?? []).flatMap((a) => (a.blobId ? [a.blobId] : []))
    const versions = await listItemVersions(reopened.file, reopened.session, winner.id)
    const versionBlobIds = versions.flatMap((v) => (v.content.attachments ?? []).flatMap((a) => (a.blobId ? [a.blobId] : [])))
    const loserOnly = versionBlobIds.filter((id) => !winnerBlobIds.includes(id))
    expect(loserOnly).toHaveLength(1)
    const result = await davBlobIds(reopened.items, async (itemId) => {
      const listed = await listItemVersions(reopened.file, reopened.session, itemId)
      return listed.flatMap((v) => v.content.attachments ?? [])
    })
    expect(result.ids).toContain(loserOnly[0])
    expect(result.unreadableItemIds).toEqual([])
    reopened.session.lock()
    opened.session.lock()
  })
})

describe('verifyBlobPlaintext — même blobId, octets divergents', () => {
  async function hex(bytes: Uint8Array): Promise<string> {
    const digest = await sha256Bytes(bytes)
    return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
  }

  it('accepte les octets conformes aux métadonnées', async () => {
    const bytes = new TextEncoder().encode('contenu de test')
    await expect(
      verifyBlobPlaintext(bytes, { size: bytes.length, sha256: await hex(bytes) }),
    ).resolves.toBeUndefined()
    await expect(
      verifyBlobPlaintext(bytes, { size: bytes.length }),
    ).resolves.toBeUndefined()
  })

  it('refuse une taille différente ou une empreinte différente (divergence même blobId)', async () => {
    const bytes = new TextEncoder().encode('contenu de test')
    await expect(
      verifyBlobPlaintext(bytes, { size: bytes.length + 1, sha256: await hex(bytes) }),
    ).rejects.toThrow('incohérente')
    await expect(
      verifyBlobPlaintext(bytes, { size: bytes.length, sha256: '00'.repeat(32) }),
    ).rejects.toThrow('incohérente')
  })
})
