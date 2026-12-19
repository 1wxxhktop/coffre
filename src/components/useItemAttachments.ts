/**
 * Écriture des pièces jointes d’un élément (O12, tranche 3) : extraction
 * mécanique du bloc correspondant d’ItemDialog, sans changement visible.
 * ItemDialog reste l’orchestrateur : il fournit l’élément courant, les
 * setters du brouillon et les fonctions du VaultProvider, que ce hook
 * appelle avec les mêmes paramètres et dans le même ordre qu’avant
 * l’extraction.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { randomId } from '../lib/crypto'
import {
  decryptBlob,
  encryptBlob,
  newBlobKey,
  removeBlob,
} from '../lib/blobStore'
import {
  attachmentMime,
  attachmentPreviewKind,
  TEXT_PREVIEW_MAX_BYTES,
  type AttachmentPreviewKind,
} from '../lib/attachments'
import {
  attachmentTooLargeMessage,
  attachmentsTotalTooLargeMessage,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_ATTACHMENTS_TOTAL_BYTES,
  tooManyAttachmentsMessage,
  type AttachmentMeta,
  type ItemDraft,
  type VaultItem,
} from '../lib/types'

export interface AttachmentPreview {
  id: string
  name: string
  mime: string
  size: number
  kind: AttachmentPreviewKind
  url?: string
  text?: string
  truncated?: boolean
}

/** Progression d’ajout d’une pièce jointe, affichée dans la section dédiée. */
export interface AttachmentProgress {
  name: string
  loaded: number
  total: number
}

/** Taille des tranches du repli sans File.stream() (1 Mio). */
export const ATTACHMENT_READ_CHUNK_BYTES = 1024 * 1024

function attachmentAbortError(): Error {
  const error = new Error('Ajout de la pièce jointe annulé')
  error.name = 'AbortError'
  return error
}

export function isAttachmentAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

/**
 * Lit un fichier par morceaux (C06) : File.stream() quand il est
 * disponible, sinon des tranches Blob bornées lues l’une après l’autre.
 * Les morceaux sont copiés dans un tampon unique préalloué à File.size
 * (aucune concaténation par copies répétées) et chaque morceau est
 * passé à onProgress. La signature reste totale ou rien : annulation
 * (AbortSignal) ou échec rejettent sans renvoyer de tampon partiel, et
 * l’appelant ne crée alors aucune pièce. Le tampon final est exigé par
 * l’API bytes de vault.ts ; le pic mémoire reste donc borné par le
 * stockage inline existant, pas par cette lecture.
 */
export async function readFileInChunks(
  file: File,
  options: {
    chunkBytes?: number
    signal?: AbortSignal
    onProgress?: (loaded: number, total: number) => void
  } = {},
): Promise<Uint8Array> {
  const chunkBytes =
    options.chunkBytes && options.chunkBytes > 0
      ? Math.floor(options.chunkBytes)
      : ATTACHMENT_READ_CHUNK_BYTES
  const total = file.size
  const bytes = new Uint8Array(total)
  let loaded = 0
  const throwIfAborted = () => {
    if (options.signal?.aborted) throw attachmentAbortError()
  }
  const copyChunk = (chunk: Uint8Array) => {
    if (chunk.length === 0) return
    if (loaded + chunk.length > total) {
      throw new Error(attachmentTooLargeMessage(file.name))
    }
    bytes.set(chunk, loaded)
    loaded += chunk.length
    options.onProgress?.(loaded, total)
  }

  try {
    throwIfAborted()
    if (typeof file.stream === 'function') {
      const reader = file.stream().getReader()
      // Un read() en attente ne se réveille pas tout seul à l’abort :
      // le signal annule activement le lecteur, le read() se termine
      // alors en done et le contrôle ci-dessous rejette en AbortError.
      const cancelReader = () => {
        void reader.cancel().catch(() => undefined)
      }
      options.signal?.addEventListener('abort', cancelReader, { once: true })
      try {
        for (;;) {
          throwIfAborted()
          const { done, value } = await reader.read()
          if (done) break
          if (value) {
            copyChunk(
              value instanceof Uint8Array ? value : new Uint8Array(value),
            )
          }
          throwIfAborted()
        }
      } catch (caught) {
        await reader.cancel().catch(() => undefined)
        throw caught
      } finally {
        options.signal?.removeEventListener('abort', cancelReader)
        reader.releaseLock()
      }
    } else {
      for (let offset = 0; offset < total; offset += chunkBytes) {
        throwIfAborted()
        const part = await file
          .slice(offset, Math.min(offset + chunkBytes, total))
          .arrayBuffer()
        copyChunk(new Uint8Array(part))
      }
    }
    throwIfAborted()
  } catch (caught) {
    bytes.fill(0)
    throw caught
  }
  if (loaded !== total) {
    bytes.fill(0)
    throw new Error(`Lecture de « ${file.name} » incomplète`)
  }
  return bytes
}

interface UseItemAttachmentsOptions {
  current: VaultItem | undefined
  setCurrent: Dispatch<SetStateAction<VaultItem | undefined>>
  setDraft: Dispatch<SetStateAction<ItemDraft>>
  addAttachment: (
    item: VaultItem,
    input: { name: string; mime: string; bytes: Uint8Array },
  ) => Promise<VaultItem>
  removeAttachment: (item: VaultItem, attachmentId: string) => Promise<VaultItem>
  downloadAttachment: (item: VaultItem, attachmentId: string) => Promise<void>
  readAttachment: (
    item: VaultItem,
    attachment: AttachmentMeta,
  ) => Promise<{ meta: AttachmentMeta; bytes: Uint8Array }>
  updateItem: (item: VaultItem) => Promise<VaultItem>
  toast: (message: string, tone?: 'success' | 'error' | 'info') => void
  tt: (text: string) => string
}

export function useItemAttachments({
  current,
  setCurrent,
  setDraft,
  addAttachment,
  removeAttachment,
  downloadAttachment,
  readAttachment,
  updateItem,
  toast,
  tt,
}: UseItemAttachmentsOptions) {
  const [preview, setPreview] = useState<AttachmentPreview | null>(null)
  const [attachmentBusy, setAttachmentBusy] = useState(false)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [attachmentToDelete, setAttachmentToDelete] = useState<AttachmentMeta | null>(null)
  const [attachmentProgress, setAttachmentProgress] =
    useState<AttachmentProgress | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)

  /**
   * Annule la lecture en cours d’un ajout (C06). Propre tant que la
   * lecture n’est pas terminée : aucun appel d’ajout n’a eu lieu, donc
   * aucune pièce partielle et aucun changement d’historique. Pendant
   * le chiffrement/écriture qui suit la lecture, l’annulation ne peut
   * plus interrompre l’écriture déjà engagée.
   */
  const cancelAttachmentUpload = useCallback(() => {
    uploadAbortRef.current?.abort()
  }, [])

  const uploadAttachments = async (files: FileList | null) => {
    if (!current || !files || files.length === 0) return
    const controller = new AbortController()
    uploadAbortRef.current = controller
    setAttachmentBusy(true)
    setAttachmentError(null)
    let active = current
    let added = 0

    try {
      for (const file of Array.from(files)) {
        // Refus sur la métadonnée File.size, avant toute lecture.
        if (file.size === 0) throw new Error(`« ${file.name} » est vide.`)
        if (file.size > MAX_ATTACHMENT_BYTES) {
          throw new Error(attachmentTooLargeMessage(file.name))
        }
        if (active.attachments.length >= MAX_ATTACHMENTS_PER_ITEM) {
          throw new Error(`${tooManyAttachmentsMessage()}.`)
        }
        const total = active.attachments.reduce(
          (sum, attachment) => sum + attachment.size,
          0,
        )
        if (total + file.size > MAX_ATTACHMENTS_TOTAL_BYTES) {
          throw new Error(attachmentsTotalTooLargeMessage(true))
        }

        const bytes = await readFileInChunks(file, {
          signal: controller.signal,
          onProgress: (loaded, fileTotal) =>
            setAttachmentProgress({ name: file.name, loaded, total: fileTotal }),
        })
        setAttachmentProgress(null)
        active = await addAttachment(active, {
          name: file.name,
          mime: file.type,
          bytes,
        })
        added += 1
        setCurrent(active)
        setDraft((previous) => ({ ...previous, attachments: active.attachments }))
      }
      if (added > 0) {
        toast(
          added > 1 ? 'Pièces jointes ajoutées' : 'Pièce jointe ajoutée',
          'success',
        )
      }
    } catch (caught) {
      // Annulation propre : rien n’a été ajouté pour le fichier en cours
      // de lecture, aucun message d’erreur (les fichiers déjà ajoutés
      // dans le même lot restent ajoutés et l’historique le reflète).
      if (!isAttachmentAbort(caught)) {
        setAttachmentError(
          tt(
            caught instanceof Error
              ? caught.message
              : 'Ajout de la pièce jointe impossible',
          ),
        )
      }
    } finally {
      setAttachmentProgress(null)
      if (uploadAbortRef.current === controller) uploadAbortRef.current = null
      setAttachmentBusy(false)
    }
  }

  const deleteAttachment = async () => {
    if (!current || !attachmentToDelete) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      const updated = await removeAttachment(current, attachmentToDelete.id)
      // Le blob n’est retiré qu’après l’écriture signée réussie : un échec ne
      // doit pas laisser une métadonnée pointant vers un fichier disparu.
      if (attachmentToDelete.storage === 'blob' && attachmentToDelete.blobId) {
        await removeBlob(attachmentToDelete.blobId).catch(() => undefined)
      }
      setCurrent(updated)
      setDraft((previous) => ({ ...previous, attachments: updated.attachments }))
      setAttachmentToDelete(null)
      toast(tt('Pièce jointe supprimée'), 'info')
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : 'Suppression de la pièce jointe impossible',
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  const uploadLargeAttachment = async () => {
    if (!current) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      if (current.attachments.length >= MAX_ATTACHMENTS_PER_ITEM) {
        throw new Error(`${tooManyAttachmentsMessage()}.`)
      }
      const blobId = randomId('blob')
      const blobKey = newBlobKey()
      const info = await encryptBlob({ id: blobId, key: blobKey })
      const name = info.name || 'document'
      const extension = name.split('.').pop()?.toLowerCase() ?? ''
      const mime =
        extension === 'pdf'
          ? 'application/pdf'
          : ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension)
            ? `image/${extension === 'jpg' ? 'jpeg' : extension}`
            : 'application/octet-stream'
      const updated = await updateItem({
        ...current,
        attachments: [
          ...current.attachments,
          {
            id: randomId('a'),
            name,
            mime,
            size: info.size,
            createdAt: new Date().toISOString(),
            storage: 'blob',
            blobId,
            blobKey,
            sha256: info.sha256,
          },
        ],
      })
      setCurrent(updated)
      setDraft((previous) => ({ ...previous, attachments: updated.attachments }))
      toast(tt('Document chiffré ajouté'), 'success')
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : tt('Ajout du document impossible'),
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  const previewAttachment = async (attachment: AttachmentMeta) => {
    if (!current) return
    const kind = attachmentPreviewKind(attachment)
    if (!kind) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      const { meta, bytes } = await readAttachment(current, attachment)
      try {
        const mime = attachmentMime(meta)
        if (kind === 'text') {
          const truncated = bytes.length > TEXT_PREVIEW_MAX_BYTES
          setPreview({
            id: meta.id,
            name: meta.name,
            mime,
            size: meta.size,
            kind,
            text: new TextDecoder('utf-8').decode(
              bytes.subarray(0, TEXT_PREVIEW_MAX_BYTES),
            ),
            truncated,
          })
        } else {
          setPreview({
            id: meta.id,
            name: meta.name,
            mime,
            size: meta.size,
            kind,
            url: URL.createObjectURL(
              new Blob([new Uint8Array(bytes)], { type: mime }),
            ),
          })
        }
      } finally {
        bytes.fill(0)
      }
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : tt('Aperçu impossible'),
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  useEffect(() => {
    if (!preview?.url) return
    const url = preview.url
    return () => URL.revokeObjectURL(url)
  }, [preview])

  const closePreview = () => {
    setPreview(null)
  }

  const saveAttachment = async (attachmentId: string) => {
    if (!current) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      const attachment = current.attachments.find((entry) => entry.id === attachmentId)
      if (attachment?.storage === 'blob' && attachment.blobId && attachment.blobKey) {
        await decryptBlob({
          id: attachment.blobId,
          key: attachment.blobKey,
          suggestedName: attachment.name,
        })
      } else {
        await downloadAttachment(current, attachmentId)
      }
      toast(tt('Pièce jointe téléchargée'), 'success')
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : 'Téléchargement de la pièce jointe impossible',
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  return {
    preview,
    attachmentBusy,
    attachmentError,
    attachmentProgress,
    cancelAttachmentUpload,
    attachmentToDelete,
    setAttachmentToDelete,
    uploadAttachments,
    deleteAttachment,
    uploadLargeAttachment,
    previewAttachment,
    closePreview,
    saveAttachment,
  }
}
