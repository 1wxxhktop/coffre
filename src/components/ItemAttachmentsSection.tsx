import {
  Download,
  Eye,
  FileUp,
  LoaderCircle,
  Paperclip,
  Trash2,
} from 'lucide-react'
import { useI18n } from '../state/I18nProvider'
import { attachmentPreviewKind } from '../lib/attachments'
import type { AttachmentMeta } from '../lib/types'
import type { AttachmentProgress } from './useItemAttachments'

import { formatBytes } from '../lib/formatBytes'
interface AttachmentsSectionProps {
  attachments: AttachmentMeta[]
  busy: boolean
  error: string | null
  canAdd: boolean
  canDelete?: boolean
  hint?: string
  onAdd: (files: FileList | null) => Promise<void>
  onAddLarge?: () => Promise<void>
  onPreview?: (attachment: AttachmentMeta) => Promise<void>
  onDownload: (attachmentId: string) => Promise<void>
  onDelete: (attachment: AttachmentMeta) => void
  /** Lecture en cours d’un ajout (C06) : progression et annulation. */
  progress?: AttachmentProgress | null
  onCancelUpload?: () => void
}

export function AttachmentsSection({
  attachments,
  busy,
  error,
  canAdd,
  canDelete = true,
  hint,
  onAdd,
  onAddLarge,
  onPreview,
  onDownload,
  onDelete,
  progress,
  onCancelUpload,
}: AttachmentsSectionProps) {
  const { tt } = useI18n()
  const canPreview = (attachment: AttachmentMeta) =>
    attachmentPreviewKind(attachment) !== null &&
    (attachment.storage !== 'blob' ||
      Boolean(attachment.blobId && attachment.blobKey))
  return (
    <div className="attachments">
      <div className="custom-fields__head">
        <span className="field__label">
          Pièces jointes
          {attachments.length > 0 && (
            <span className="attachments__count">{attachments.length}</span>
          )}
        </span>
        {canAdd && onAddLarge && (
          <button
            type="button"
            className="button button--ghost button--sm"
            onClick={() => void onAddLarge()}
            disabled={busy}
          >
            <FileUp size={14} />
            {tt('Document volumineux')}
          </button>
        )}
        {canAdd && (
          <label className={`button button--ghost button--sm ${busy ? 'is-disabled' : ''}`}>
            {busy ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <FileUp size={14} />
            )}
            Ajouter
            <input
              className="file-input-hidden"
              type="file"
              multiple
              onChange={(event) => {
                void onAdd(event.target.files)
                event.target.value = ''
              }}
              disabled={busy}
            />
          </label>
        )}
      </div>

      {hint && <p className="field__hint">{hint}</p>}

      {progress && (
        <div className="attachment-progress">
          <span className="attachment-progress__label">
            {tt('Ajout de')} « {progress.name} » — {formatBytes(progress.loaded)} /{' '}
            {formatBytes(progress.total)} (
            {progress.total > 0
              ? Math.round((progress.loaded / progress.total) * 100)
              : 0}{' '}
            %)
          </span>
          <div
            className="attachment-progress__track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              progress.total > 0
                ? Math.round((progress.loaded / progress.total) * 100)
                : 0
            }
            aria-label={`${tt('Ajout de')} ${progress.name}`}
          >
            <div
              className="attachment-progress__fill"
              style={{
                width: `${
                  progress.total > 0
                    ? Math.round((progress.loaded / progress.total) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          {onCancelUpload && (
            <button
              type="button"
              className="button button--ghost button--sm"
              onClick={onCancelUpload}
            >
              {tt('Annuler l’ajout')}
            </button>
          )}
        </div>
      )}

      {attachments.length > 0 ? (
        <ul className="attachment-list">
          {attachments.map((attachment) => (
            <li className="attachment" key={attachment.id}>
              <span className="attachment__icon">
                <Paperclip size={16} />
              </span>
              <span className="attachment__body">
                <span className="attachment__name">{attachment.name}</span>
                <span className="attachment__meta">
                  {formatBytes(attachment.size)} · {attachment.mime}
                </span>
              </span>
              {onPreview &&
                canPreview(attachment) && (
                  <button
                    type="button"
                    className="icon-button icon-button--sm"
                    onClick={() => void onPreview(attachment)}
                    disabled={busy}
                    aria-label={`Aperçu de ${attachment.name}`}
                    title={tt('Aperçu')}
                  >
                    <Eye size={15} />
                  </button>
                )}
              <button
                type="button"
                className="icon-button icon-button--sm"
                onClick={() => void onDownload(attachment.id)}
                disabled={busy}
                aria-label={`Télécharger ${attachment.name}`}
                title={tt('Télécharger')}
              >
                <Download size={15} />
              </button>
              {canDelete && (
                <button
                  type="button"
                  className="icon-button icon-button--sm icon-button--danger"
                  onClick={() => onDelete(attachment)}
                  disabled={busy}
                  aria-label={`Supprimer ${attachment.name}`}
                  title={tt('Supprimer')}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="field__hint">
          Aucune pièce jointe. Les fichiers sont chiffrés avec la clé de l’élément.
        </p>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
