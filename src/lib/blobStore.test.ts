import { describe, expect, it } from 'vitest'
import { blobStoreAvailable, newBlobKey, referencedBlobIds } from './blobStore'
import type { VaultItem } from './types'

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
