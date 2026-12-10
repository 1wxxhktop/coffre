import { useMemo, useState } from 'react'
import { GitMerge } from 'lucide-react'
import { Modal } from './Modal'
import { useI18n } from '../state/I18nProvider'
import { pluralKey, type MessageKey } from '../lib/i18n'
import {
  defaultMergeSurvivorId,
  mergeDuplicateGroup,
  MergeRefusedError,
  type MergeRefusalCode,
  type MergeSummary,
} from '../lib/mergeItems'
import type { VaultItem } from '../lib/types'

interface MergeDuplicatesDialogProps {
  items: VaultItem[]
  onClose: () => void
  onMerge: (survivorId: string, duplicateId: string) => Promise<unknown>
}

const REFUSAL_KEYS: Record<MergeRefusalCode, MessageKey> = {
  passkey: 'merge.refused.passkey',
  'same-item': 'merge.refused.same-item',
  'type-mismatch': 'merge.refused.type-mismatch',
  deleted: 'merge.refused.deleted',
}

const FIELD_LABEL_KEYS: Record<string, MessageKey> = {
  title: 'merge.field.title',
  username: 'merge.field.username',
  password: 'merge.field.password',
  urls: 'merge.field.urls',
  totp: 'merge.field.totp',
  notes: 'merge.field.notes',
  expiresAt: 'merge.field.expiresAt',
  templateId: 'merge.field.templateId',
  autotypeSequence: 'merge.field.autotypeSequence',
  emailAlias: 'merge.field.emailAlias',
}

/**
 * Choix du survivant parmi les doublons d’un même site, résumé des champs
 * repris (noms et compteurs seulement, jamais de valeurs) et confirmation.
 * La fusion elle-même est réversible : les perdants partent en corbeille.
 */
export function MergeDuplicatesDialog({
  items,
  onClose,
  onMerge,
}: MergeDuplicatesDialogProps) {
  const { t, intl } = useI18n()
  const [survivorId, setSurvivorId] = useState(() => defaultMergeSurvivorId(items))
  const [completedIds, setCompletedIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const others = items.filter(
    (item) => item.id !== survivorId && !completedIds.includes(item.id),
  )

  const preview = useMemo<{ summary: MergeSummary | null; refusal: MergeRefusalCode | null }>(() => {
    const survivor = items.find((item) => item.id === survivorId)
    if (!survivor) return { summary: null, refusal: null }
    try {
      return { summary: mergeDuplicateGroup(survivor, others).summary, refusal: null }
    } catch (caught) {
      if (caught instanceof MergeRefusedError) {
        return { summary: null, refusal: caught.code }
      }
      throw caught
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, survivorId, completedIds.join(',')])

  const fieldLabel = (field: string): string => {
    const key = FIELD_LABEL_KEYS[field]
    return key ? t(key) : field
  }

  const countRow = (
    count: number,
    one: MessageKey,
    other: MessageKey,
  ): string | null =>
    count > 0 ? t(pluralKey(count, one, other), { count }) : null

  const summary = preview.summary
  const summaryRows: string[] = []
  if (summary) {
    if (summary.filledFields.length > 0) {
      summaryRows.push(
        t('merge.summary.fields', {
          fields: summary.filledFields.map(fieldLabel).join(', '),
        }),
      )
    }
    if (summary.favoriteAdded) summaryRows.push(t('merge.summary.favorite'))
    for (const row of [
      countRow(summary.tagsAdded, 'merge.summary.tags.one', 'merge.summary.tags.other'),
      countRow(summary.urlsAdded, 'merge.summary.urls.one', 'merge.summary.urls.other'),
      countRow(
        summary.customFieldsAdded,
        'merge.summary.customAdded.one',
        'merge.summary.customAdded.other',
      ),
      countRow(
        summary.customFieldsFilled,
        'merge.summary.customFilled.one',
        'merge.summary.customFilled.other',
      ),
      countRow(
        summary.attachmentsAdded,
        'merge.summary.attachments.one',
        'merge.summary.attachments.other',
      ),
      countRow(
        summary.relatedAdded,
        'merge.summary.related.one',
        'merge.summary.related.other',
      ),
      countRow(
        summary.recoveryCodesAdded,
        'merge.summary.codes.one',
        'merge.summary.codes.other',
      ),
    ]) {
      if (row) summaryRows.push(row)
    }
  }

  const confirmMerge = async () => {
    if (busy || !survivorId || preview.refusal || others.length === 0) return
    setBusy(true)
    setError(null)
    try {
      for (const duplicate of others) {
        await onMerge(survivorId, duplicate.id)
        setCompletedIds((previous) => [...previous, duplicate.id])
      }
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('common.error'))
      setBusy(false)
    }
  }

  const subtitleFor = (item: VaultItem): string => {
    const username = (item as { username?: string }).username?.trim() ?? ''
    const updated = Date.parse(item.updatedAt)
    const date = Number.isFinite(updated)
      ? new Date(updated).toLocaleDateString(intl)
      : ''
    return [username, date].filter(Boolean).join(' · ')
  }

  return (
    <Modal
      title={t('merge.title')}
      description={t('merge.description')}
      size="md"
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <div className="modal__footer-actions">
          <button
            type="button"
            className="button button--secondary"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => void confirmMerge()}
            disabled={busy || !survivorId || Boolean(preview.refusal) || others.length === 0}
          >
            <GitMerge size={16} aria-hidden="true" />
            {t('merge.action')}
          </button>
        </div>
      }
    >
      <p className="security-plan__copy">{t('merge.confirmCopy')}</p>

      <div role="radiogroup" aria-label={t('merge.survivorLabel')}>
        <p className="security-plan__title">{t('merge.survivorLabel')}</p>
        <div className="security-plan__list" role="presentation">
          {items.map((item) => {
            const subtitle = subtitleFor(item)
            return (
              <label key={item.id} className="security-plan__item">
                <input
                  type="radio"
                  name="merge-survivor"
                  value={item.id}
                  checked={item.id === survivorId}
                  disabled={busy}
                  onChange={() => setSurvivorId(item.id)}
                />
                <span className="security-plan__body">
                  <strong>{item.title}</strong>
                  {subtitle && <small>{subtitle}</small>}
                </span>
              </label>
            )
          })}
        </div>
      </div>

      {preview.refusal ? (
        <p role="alert" className="security-plan__copy">
          {t(REFUSAL_KEYS[preview.refusal])}
        </p>
      ) : (
        <section aria-labelledby="merge-summary-title">
          <p className="security-plan__title" id="merge-summary-title">
            {t('merge.summary.title')}
          </p>
          {summaryRows.length > 0 ? (
            <ul>
              {summaryRows.map((row) => (
                <li key={row}>{row}</li>
              ))}
            </ul>
          ) : (
            <p className="security-plan__copy">{t('merge.summary.none')}</p>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="security-plan__copy">
          {error}
        </p>
      )}
    </Modal>
  )
}
