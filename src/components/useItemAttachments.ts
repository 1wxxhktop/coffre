/**
 * Écriture des pièces jointes d’un élément (O12, tranche 3) : extraction
 * mécanique du bloc correspondant d’ItemDialog, sans changement visible.
 * ItemDialog reste l’orchestrateur : il fournit l’élément courant, les
 * setters du brouillon et les fonctions du VaultProvider, que ce hook
 * appelle avec les mêmes paramètres et dans le même ordre qu’avant
 * l’extraction.
 */
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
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
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_ATTACHMENTS_TOTAL_BYTES,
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

interface UseItemAttachmentsOptions {
  current: VaultItem | undefined
  setCurrent: Dispatch<SetStateAction<VaultItem | undefined>>
  setDraft: Dispatch<SetStateAction<ItemDraft>>
  addAttachment: (item: VaultItem, file: File) => Promise<VaultItem>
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

  const uploadAttachments = async (files: FileList | null) => {
    if (!current || !files || files.length === 0) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    let active = current
    let added = 0

    try {
      for (const file of Array.from(files)) {
        if (file.size === 0) throw new Error(`« ${file.name} » est vide.`)
        if (file.size > MAX_ATTACHMENT_BYTES) {
          throw new Error(`« ${file.name} » dépasse la limite de 5 Mo.`)
        }
        if (active.attachments.length >= MAX_ATTACHMENTS_PER_ITEM) {
          throw new Error(
            `Un élément ne peut pas contenir plus de ${MAX_ATTACHMENTS_PER_ITEM} pièces jointes.`,
          )
        }
        const total = active.attachments.reduce(
          (sum, attachment) => sum + attachment.size,
          0,
        )
        if (total + file.size > MAX_ATTACHMENTS_TOTAL_BYTES) {
          throw new Error('Les pièces jointes de cet élément dépasseraient 25 Mo.')
        }

        active = await addAttachment(active, file)
        added += 1
        setCurrent(active)
        setDraft((previous) => ({ ...previous, attachments: active.attachments }))
      }
      toast(
        added > 1 ? 'Pièces jointes ajoutées' : 'Pièce jointe ajoutée',
        'success',
      )
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : 'Ajout de la pièce jointe impossible',
      )
    } finally {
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
        throw new Error(
          `Un élément ne peut pas contenir plus de ${MAX_ATTACHMENTS_PER_ITEM} pièces jointes.`,
        )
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
