// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttachmentMeta, VaultItem } from '../lib/types'
import { useItemAttachments } from './useItemAttachments'

/**
 * O12, tranche 3 — le hook des pièces jointes extrait d’ItemDialog garde
 * les bornes, l’ordre des appels VaultProvider/blobStore et les libellés
 * d’erreur d’avant l’extraction.
 */

const blobMocks = vi.hoisted(() => ({
  decryptBlob: vi.fn(async () => ({})),
  encryptBlob: vi.fn(async () => ({ name: '', size: 0, sha256: '' })),
  newBlobKey: vi.fn(() => 'cle-factice'),
  removeBlob: vi.fn(async () => undefined),
}))

vi.mock('../lib/blobStore', () => blobMocks)

type Deps = Parameters<typeof useItemAttachments>[0]
type Api = ReturnType<typeof useItemAttachments>

let api: Api | null = null
let root: ReturnType<typeof createRoot> | null = null

function Probe({ deps }: { deps: Deps }) {
  api = useItemAttachments(deps)
  return null
}

async function mount(deps: Deps) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(createElement(Probe, { deps }))
  })
  return api!
}

function attachment(partial: Partial<AttachmentMeta> = {}): AttachmentMeta {
  return {
    id: 'a1',
    name: 'notes.txt',
    mime: 'text/plain',
    size: 5,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  }
}

function itemWith(attachments: AttachmentMeta[]): VaultItem {
  return {
    id: 'item1',
    vaultId: 'v1',
    type: 'note',
    title: 'Élément de test',
    favorite: false,
    attachments,
  } as unknown as VaultItem
}

function makeDeps(overrides: Partial<Deps> = {}): Deps {
  return {
    current: itemWith([]),
    setCurrent: vi.fn(),
    setDraft: vi.fn(),
    addAttachment: vi.fn(
      async (item: VaultItem, file: File): Promise<VaultItem> => ({
        ...item,
        attachments: [
          ...item.attachments,
          attachment({ id: file.name, name: file.name, size: file.size }),
        ],
      }),
    ),
    removeAttachment: vi.fn(
      async (item: VaultItem, attachmentId: string): Promise<VaultItem> => ({
        ...item,
        attachments: item.attachments.filter((entry) => entry.id !== attachmentId),
      }),
    ),
    downloadAttachment: vi.fn(async () => undefined),
    readAttachment: vi.fn(
      async (_item: VaultItem, meta: AttachmentMeta) => ({
        meta,
        bytes: new TextEncoder().encode('bonjour'),
      }),
    ),
    updateItem: vi.fn(async (item: VaultItem) => item),
    toast: vi.fn(),
    tt: (text: string) => text,
    ...overrides,
  }
}

function fileList(...files: File[]): FileList {
  return files as unknown as FileList
}

beforeEach(() => {
  blobMocks.decryptBlob.mockResolvedValue({})
  blobMocks.encryptBlob.mockResolvedValue({
    name: 'document.pdf',
    size: 123,
    sha256: 'abc123',
  })
  blobMocks.newBlobKey.mockReturnValue('cle-factice')
  blobMocks.removeBlob.mockResolvedValue(undefined)
})

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount())
    root = null
  }
  api = null
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

describe('useItemAttachments — ajout et bornes', () => {
  it('enchaîne les ajouts sur l’élément actif et met à jour current et draft à chaque fichier', async () => {
    const deps = makeDeps()
    const hook = await mount(deps)
    const first = new File(['un'], 'un.txt', { type: 'text/plain' })
    const second = new File(['deux'], 'deux.txt', { type: 'text/plain' })

    await act(async () => {
      await hook.uploadAttachments(fileList(first, second))
    })

    const add = deps.addAttachment as ReturnType<typeof vi.fn>
    expect(add).toHaveBeenCalledTimes(2)
    const afterFirst = add.mock.results[0].value as Promise<VaultItem>
    await expect(afterFirst).resolves.toMatchObject({ attachments: [{ id: 'un.txt' }] })
    expect(add.mock.calls[1][0]).toMatchObject({ attachments: [{ id: 'un.txt' }] })
    expect(deps.setCurrent).toHaveBeenCalledTimes(2)
    expect(deps.toast).toHaveBeenCalledWith('Pièces jointes ajoutées', 'success')
    expect(api!.attachmentError).toBeNull()
    expect(api!.attachmentBusy).toBe(false)
  })

  it('refuse un fichier vide avec le libellé historique, sans appeler addAttachment', async () => {
    const deps = makeDeps()
    const hook = await mount(deps)
    await act(async () => {
      await hook.uploadAttachments(fileList(new File([], 'vide.txt')))
    })
    expect(deps.addAttachment).not.toHaveBeenCalled()
    expect(api!.attachmentError).toBe('« vide.txt » est vide.')
    expect(api!.attachmentBusy).toBe(false)
  })

  it('refuse au-delà de 5 Mo, au-delà de 10 pièces et au-delà de 25 Mo au total', async () => {
    const tooBig = makeDeps()
    const hookBig = await mount(tooBig)
    await act(async () => {
      await hookBig.uploadAttachments(
        fileList(new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'gros.bin')),
      )
    })
    expect(api!.attachmentError).toBe('« gros.bin » dépasse la limite de 5 Mo.')
    await act(async () => root!.unmount())
    root = null

    const ten = Array.from({ length: 10 }, (_, index) =>
      attachment({ id: String(index), size: 1 }),
    )
    const counted = makeDeps({ current: itemWith(ten) })
    const hookCount = await mount(counted)
    await act(async () => {
      await hookCount.uploadAttachments(fileList(new File(['x'], 'x.txt')))
    })
    expect(api!.attachmentError).toBe(
      'Un élément ne peut pas contenir plus de 10 pièces jointes.',
    )
    await act(async () => root!.unmount())
    root = null

    const total = makeDeps({
      current: itemWith([attachment({ size: 25 * 1024 * 1024 })]),
    })
    const hookTotal = await mount(total)
    await act(async () => {
      await hookTotal.uploadAttachments(fileList(new File(['x'], 'x.txt')))
    })
    expect(api!.attachmentError).toBe(
      'Les pièces jointes de cet élément dépasseraient 25 Mo.',
    )
    expect(total.addAttachment).not.toHaveBeenCalled()
  })

  it('ne fait rien sans élément courant ni fichier', async () => {
    const deps = makeDeps({ current: undefined })
    const hook = await mount(deps)
    await act(async () => {
      await hook.uploadAttachments(fileList(new File(['x'], 'x.txt')))
      await hook.uploadAttachments(null)
    })
    expect(deps.addAttachment).not.toHaveBeenCalled()
    expect(api!.attachmentBusy).toBe(false)
  })
})

describe('useItemAttachments — suppression', () => {
  it('retire la métadonnée avant le blob, puis acquitte la confirmation', async () => {
    const blobAttachment = attachment({
      storage: 'blob',
      blobId: 'blob1',
      blobKey: 'cle',
    })
    const deps = makeDeps({ current: itemWith([blobAttachment]) })
    const hook = await mount(deps)
    await act(async () => {
      hook.setAttachmentToDelete(blobAttachment)
    })
    await act(async () => {
      await api!.deleteAttachment()
    })

    const removeOrder = (deps.removeAttachment as ReturnType<typeof vi.fn>).mock
      .invocationCallOrder[0]
    const blobOrder = blobMocks.removeBlob.mock.invocationCallOrder[0]
    expect(removeOrder).toBeLessThan(blobOrder)
    expect(blobMocks.removeBlob).toHaveBeenCalledWith('blob1')
    expect(api!.attachmentToDelete).toBeNull()
    expect(deps.toast).toHaveBeenCalledWith('Pièce jointe supprimée', 'info')
  })

  it('ne retire pas le blob quand la suppression échoue', async () => {
    const blobAttachment = attachment({ storage: 'blob', blobId: 'blob1' })
    const deps = makeDeps({
      current: itemWith([blobAttachment]),
      removeAttachment: vi.fn(async () => {
        throw new Error('écriture refusée')
      }),
    })
    const hook = await mount(deps)
    await act(async () => {
      hook.setAttachmentToDelete(blobAttachment)
    })
    await act(async () => {
      await api!.deleteAttachment()
    })
    expect(blobMocks.removeBlob).not.toHaveBeenCalled()
    expect(api!.attachmentError).toBe('écriture refusée')
    expect(api!.attachmentBusy).toBe(false)
  })
})

describe('useItemAttachments — document volumineux, aperçu et téléchargement', () => {
  it('chiffre le document puis écrit la métadonnée blob via updateItem', async () => {
    const deps = makeDeps()
    const hook = await mount(deps)
    await act(async () => {
      await hook.uploadLargeAttachment()
    })
    expect(blobMocks.newBlobKey).toHaveBeenCalledOnce()
    expect(blobMocks.encryptBlob).toHaveBeenCalledWith({
      id: expect.any(String),
      key: 'cle-factice',
    })
    expect(deps.updateItem).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [
          expect.objectContaining({
            name: 'document.pdf',
            mime: 'application/pdf',
            size: 123,
            storage: 'blob',
            blobKey: 'cle-factice',
            sha256: 'abc123',
          }),
        ],
      }),
    )
    expect(deps.toast).toHaveBeenCalledWith('Document chiffré ajouté', 'success')
  })

  it('prévisualise un texte en mémoire et efface les octets après lecture', async () => {
    const bytes = new TextEncoder().encode('bonjour')
    const deps = makeDeps({
      current: itemWith([attachment()]),
      readAttachment: vi.fn(async (_item: VaultItem, meta: AttachmentMeta) => ({
        meta,
        bytes,
      })),
    })
    const hook = await mount(deps)
    await act(async () => {
      await hook.previewAttachment(attachment())
    })
    expect(api!.preview).toMatchObject({
      id: 'a1',
      kind: 'text',
      text: 'bonjour',
      truncated: false,
    })
    expect([...bytes].every((byte) => byte === 0)).toBe(true)
    await act(async () => {
      api!.closePreview()
    })
    expect(api!.preview).toBeNull()
  })

  it('télécharge un blob via decryptBlob et une pièce inline via downloadAttachment', async () => {
    const blobAttachment = attachment({
      id: 'b1',
      storage: 'blob',
      blobId: 'blob9',
      blobKey: 'cle9',
      name: 'image.png',
    })
    const inlineAttachment = attachment({ id: 'i1' })
    const deps = makeDeps({
      current: itemWith([blobAttachment, inlineAttachment]),
    })
    const hook = await mount(deps)
    await act(async () => {
      await hook.saveAttachment('b1')
    })
    expect(blobMocks.decryptBlob).toHaveBeenCalledWith({
      id: 'blob9',
      key: 'cle9',
      suggestedName: 'image.png',
    })
    expect(deps.downloadAttachment).not.toHaveBeenCalled()

    await act(async () => {
      await api!.saveAttachment('i1')
    })
    expect(deps.downloadAttachment).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'item1' }),
      'i1',
    )
    expect(deps.toast).toHaveBeenCalledWith('Pièce jointe téléchargée', 'success')
  })
})
