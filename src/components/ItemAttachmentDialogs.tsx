/**
 * Modales des pièces jointes (O12, tranche 3) : aperçu en mémoire et
 * confirmation de suppression, extraits mécaniquement d’ItemDialog.
 * Mêmes DOM, classes et libellés qu’avant l’extraction.
 */
import { Download } from 'lucide-react'
import { Modal } from './Modal'
import { ConfirmDialog } from './ConfirmDialog'
import { useI18n } from '../state/I18nProvider'
import { formatBytes } from '../lib/formatBytes'
import type { AttachmentMeta } from '../lib/types'
import type { AttachmentPreview } from './useItemAttachments'

interface ItemAttachmentDialogsProps {
  preview: AttachmentPreview | null
  attachmentBusy: boolean
  onClosePreview: () => void
  onSaveAttachment: (attachmentId: string) => Promise<void>
  attachmentToDelete: AttachmentMeta | null
  onCloseDelete: () => void
  onConfirmDelete: () => Promise<void>
}

export function ItemAttachmentDialogs({
  preview,
  attachmentBusy,
  onClosePreview,
  onSaveAttachment,
  attachmentToDelete,
  onCloseDelete,
  onConfirmDelete,
}: ItemAttachmentDialogsProps) {
  const { tt } = useI18n()
  return (
    <>
      {preview && (
        <Modal
          title={preview.name}
          description={`${formatBytes(preview.size)} · ${preview.mime} — ${tt(
            'Aperçu en mémoire, sans écriture en clair sur le disque.',
          )}`}
          size="xl"
          fullscreen
          onClose={onClosePreview}
          footer={
            <div className="modal__footer-actions">
              <button
                type="button"
                className="button button--secondary"
                onClick={() => void onSaveAttachment(preview.id)}
                disabled={attachmentBusy}
              >
                <Download size={16} />
                {tt('Télécharger')}
              </button>
            </div>
          }
        >
          {preview.kind === 'image' && preview.url ? (
            <img className="blob-preview" src={preview.url} alt={preview.name} />
          ) : preview.kind === 'pdf' && preview.url ? (
            <iframe className="blob-preview-frame" src={preview.url} title={preview.name} />
          ) : preview.kind === 'audio' && preview.url ? (
            <audio className="blob-preview-audio" controls src={preview.url}>
              {preview.name}
            </audio>
          ) : preview.kind === 'video' && preview.url ? (
            <video className="blob-preview-video" controls src={preview.url}>
              {preview.name}
            </video>
          ) : (
            <div className="blob-preview-text-wrapper">
              <pre className="blob-preview-text">{preview.text}</pre>
              {preview.truncated && (
                <p className="field__hint">
                  {tt('Aperçu tronqué aux 2 premiers Mo.')}
                </p>
              )}
            </div>
          )}
        </Modal>
      )}
      {attachmentToDelete && (
        <ConfirmDialog
          title={tt('Supprimer cette pièce jointe ?')}
          description={`« ${attachmentToDelete.name} » sera définitivement supprimée de cet élément.`}
          confirmLabel={tt('Supprimer')}
          onClose={onCloseDelete}
          onConfirm={onConfirmDelete}
        />
      )}
    </>
  )
}
