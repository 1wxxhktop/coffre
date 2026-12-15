// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AttachmentMeta, VaultItem } from '../lib/types'
import { readFileInChunks, useItemAttachments } from './useItemAttachments'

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
      async (
        item: VaultItem,
        input: { name: string; mime: string; bytes: Uint8Array },
      ): Promise<VaultItem> => ({
        ...item,
        attachments: [
          ...item.attachments,
          attachment({
            id: input.name,
            name: input.name,
            mime: input.mime,
            size: input.bytes.length,
          }),
        ],
      }),
    ) as unknown as Deps['addAttachment'],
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

/** Fichier factice dont le flux est piloté par le test, morceau par morceau. */
function streamedFile(name: string, total: number) {
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null
  const flux = new ReadableStream<Uint8Array>({
    start(scontroller) {
      controller = scontroller
    },
  })
  const file = new File([], name, { type: 'application/octet-stream' })
  Object.defineProperty(file, 'size', { value: total })
  Object.assign(file, { stream: () => flux })
  return {
    file,
    push: (chunk: Uint8Array) => controller!.enqueue(chunk),
    close: () => controller!.close(),
  }
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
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

  it('refuse au-delà de 25 Mo par fichier, au-delà de 10 pièces et au-delà de 100 Mo au total, sans lire le fichier refusé', async () => {
    const tooBig = makeDeps()
    const hookBig = await mount(tooBig)
    const gros = new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'gros.bin')
    const lire = vi.spyOn(gros, 'arrayBuffer')
    await act(async () => {
      await hookBig.uploadAttachments(fileList(gros))
    })
    expect(api!.attachmentError).toBe('« gros.bin » dépasse la limite de 25 Mo.')
    // Refus sur File.size (métadonnée) : aucune lecture du contenu.
    expect(lire).not.toHaveBeenCalled()
    expect(tooBig.addAttachment).not.toHaveBeenCalled()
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
      current: itemWith([attachment({ size: 100 * 1024 * 1024 })]),
    })
    const hookTotal = await mount(total)
    await act(async () => {
      await hookTotal.uploadAttachments(fileList(new File(['x'], 'x.txt')))
    })
    expect(api!.attachmentError).toBe(
      'Les pièces jointes de cet élément dépasseraient 100 Mo.',
    )
    expect(total.addAttachment).not.toHaveBeenCalled()
  })

  it('accepte un fichier de plus de 5 Mo, sous la nouvelle limite', async () => {
    const deps = makeDeps()
    const hook = await mount(deps)
    const contenu = new Uint8Array(6 * 1024 * 1024)
    contenu[0] = 7
    contenu[contenu.length - 1] = 9
    await act(async () => {
      await hook.uploadAttachments(
        fileList(new File([contenu], 'scan.bin', { type: 'application/octet-stream' })),
      )
    })
    expect(api!.attachmentError).toBeNull()
    const add = deps.addAttachment as ReturnType<typeof vi.fn>
    expect(add).toHaveBeenCalledTimes(1)
    const input = add.mock.calls[0][1] as { name: string; bytes: Uint8Array }
    expect(input.name).toBe('scan.bin')
    expect(input.bytes).toHaveLength(contenu.length)
    expect(input.bytes[0]).toBe(7)
    expect(input.bytes[input.bytes.length - 1]).toBe(9)
    expect(api!.attachmentProgress).toBeNull()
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

describe('useItemAttachments — lecture en morceaux, progression et annulation', () => {
  it('affiche la progression pendant la lecture en flux et ajoute la pièce entière', async () => {
    const deps = makeDeps()
    const hook = await mount(deps)
    const first = new Uint8Array(4)
    first.fill(1)
    const second = new Uint8Array(4)
    second.fill(2)
    const { file, push, close } = streamedFile('morceaux.bin', 8)

    let upload: Promise<void> | undefined
    await act(async () => {
      upload = hook.uploadAttachments(fileList(file))
    })
    push(first)
    await flush()
    expect(api!.attachmentProgress).toEqual({
      name: 'morceaux.bin',
      loaded: 4,
      total: 8,
    })
    push(second)
    close()
    await act(async () => {
      await upload
    })
    expect(api!.attachmentError).toBeNull()
    expect(api!.attachmentProgress).toBeNull()
    const add = deps.addAttachment as ReturnType<typeof vi.fn>
    expect(add).toHaveBeenCalledTimes(1)
    const input = add.mock.calls[0][1] as { bytes: Uint8Array }
    expect([...input.bytes]).toEqual([1, 1, 1, 1, 2, 2, 2, 2])
  })

  it('annule sans créer de pièce partielle ni toucher à l’historique', async () => {
    const deps = makeDeps()
    const hook = await mount(deps)
    const { file, push } = streamedFile('lent.bin', 8)

    let upload: Promise<void> | undefined
    await act(async () => {
      upload = hook.uploadAttachments(fileList(file))
    })
    push(new Uint8Array(4))
    await flush()
    expect(api!.attachmentProgress).toEqual({
      name: 'lent.bin',
      loaded: 4,
      total: 8,
    })
    await act(async () => {
      api!.cancelAttachmentUpload()
    })
    await act(async () => {
      await upload
    })
    expect(deps.addAttachment).not.toHaveBeenCalled()
    expect(deps.setCurrent).not.toHaveBeenCalled()
    expect(deps.setDraft).not.toHaveBeenCalled()
    expect(api!.attachmentProgress).toBeNull()
    expect(api!.attachmentBusy).toBe(false)
    expect(api!.attachmentError).toBeNull()
  })
})

describe('readFileInChunks', () => {
  it('assemble les morceaux du flux sans lecture d’un bloc', async () => {
    const { file, push, close } = streamedFile('assemble.bin', 6)
    const progresses: Array<[number, number]> = []
    const lecture = readFileInChunks(file, {
      onProgress: (loaded, total) => progresses.push([loaded, total]),
    })
    push(new Uint8Array([1, 2]))
    push(new Uint8Array([3, 4, 5]))
    push(new Uint8Array([6]))
    close()
    const bytes = await lecture
    expect([...bytes]).toEqual([1, 2, 3, 4, 5, 6])
    expect(progresses).toEqual([
      [2, 6],
      [5, 6],
      [6, 6],
    ])
  })

  it('repli par tranches bornées quand stream() est indisponible', async () => {
    const contenu = new Uint8Array(2_500_000)
    contenu[contenu.length - 1] = 42
    const file = new File([contenu], 'tranches.bin')
    Object.assign(file, { stream: undefined })
    const progresses: number[] = []
    const bytes = await readFileInChunks(file, {
      chunkBytes: 1024 * 1024,
      onProgress: (loaded) => progresses.push(loaded),
    })
    expect(bytes).toHaveLength(contenu.length)
    expect(bytes[bytes.length - 1]).toBe(42)
    expect(progresses.length).toBeGreaterThanOrEqual(3)
    expect(progresses[progresses.length - 1]).toBe(contenu.length)
  })

  it('rejette en AbortError dès l’annulation, sans renvoyer de tampon partiel', async () => {
    const { file, push } = streamedFile('annule.bin', 8)
    const controller = new AbortController()
    const lecture = readFileInChunks(file, { signal: controller.signal })
    push(new Uint8Array(4))
    await new Promise((resolve) => setTimeout(resolve, 0))
    controller.abort()
    await expect(lecture).rejects.toMatchObject({ name: 'AbortError' })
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
