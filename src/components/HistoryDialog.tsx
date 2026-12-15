import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Clock, History, LoaderCircle, RotateCcw } from 'lucide-react'
import { Modal } from './Modal'
import { ConfirmDialog } from './ConfirmDialog'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { formatDateTime } from '../lib/settings'
import { itemTypeLabel, type VaultItem } from '../lib/types'
import type { ItemVersion } from '../lib/vault'
import { diffItemVersions, type HistoryDiffEntry } from '../lib/historyDiff'

interface HistoryDialogProps {
  item: VaultItem
  onClose: () => void
  onRestored?: (item: VaultItem) => void
}

/**
 * Liste les versions précédentes d’un élément. Le contenu des versions est
 * déchiffré à la demande, uniquement à l’ouverture de ce dialogue.
 */
export function HistoryDialog({ item, onClose, onRestored }: HistoryDialogProps) {
  const { getItemVersions, restoreItemVersion } = useVault()
  const { tt } = useI18n()
  const { toast } = useToast()

  const [versions, setVersions] = useState<ItemVersion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<ItemVersion | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = await getItemVersions(item.id)
        if (!cancelled) setVersions(list)
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof Error ? caught.message : 'Historique indisponible',
          )
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [getItemVersions, item.id])


  const selectedVersion = useMemo(
    () => versions?.find((version) => version.id === selectedId) ?? null,
    [versions, selectedId],
  )
  const diff = useMemo(
    () =>
      selectedVersion ? diffItemVersions(selectedVersion.content, item) : [],
    [selectedVersion, item],
  )

  const displayValue = (entry: HistoryDiffEntry, value: string | undefined) => {
    if (value === undefined) return ''
    // Les noms de types de champs personnalisés sont les libellés du
    // catalogue existant (CUSTOM_FIELD_TYPE_LABELS), traduits par tt.
    return entry.boolean || entry.key.endsWith(':type') ? tt(value) : value
  }

  const displayLabel = (label: string) => {
    // Suffixes ajoutés au libellé du champ (« — libellé du champ »,
    // « — type du champ », « — échéance ») : seul le suffixe, issu du
    // catalogue, est traduit ; le libellé propre reste tel quel.
    const sep = label.lastIndexOf(' — ')
    if (sep >= 0) {
      const suffix = label.slice(sep + 3)
      if (
        suffix === 'libellé du champ' ||
        suffix === 'type du champ' ||
        suffix === 'échéance'
      ) {
        return `${label.slice(0, sep)} — ${tt(suffix)}`
      }
    }
    return tt(label)
  }

  const secretValue = (entry: HistoryDiffEntry) => {
    const mask = '••••••••'
    if (entry.kind === 'added') return mask
    if (entry.kind === 'removed') return mask
    return `${mask} → ${mask}`
  }


  const diffGroups: Array<{ kind: HistoryDiffEntry['kind']; title: string }> = [
    { kind: 'modified', title: 'Modifiés' },
    { kind: 'added', title: 'Ajoutés' },
    { kind: 'removed', title: 'Retirés' },
  ]

  const restore = async () => {
    if (!pending) return
    const updated = await restoreItemVersion(item.id, pending.id)
    toast(tt('Version restaurée'), 'success')
    onRestored?.(updated)
    setPending(null)
    onClose()
  }

  return (
    <>
      <Modal
        title={tt('Historique')}
        description={`Versions précédentes de « ${item.title} ». Les 20 dernières modifications sont conservées.`}
        size="md"
        onClose={onClose}
        footer={
          <button type="button" className="button button--ghost" onClick={onClose}>
            Fermer
          </button>
        }
      >
        {error ? (
          <p className="form-error" role="alert">
            <AlertTriangle size={16} />
            {error}
          </p>
        ) : versions === null ? (
          <div className="history-empty" role="status">
            <LoaderCircle size={22} className="spin" />
            <p>{tt('Déchiffrement de l’historique…')}</p>
          </div>
        ) : versions.length === 0 ? (
          <div className="history-empty">
            <History size={26} />
            <h3>{tt('Aucune version enregistrée')}</h3>
            <p>
              Une version est créée automatiquement à chaque modification des champs
              d’un élément. Les changements de favori, les pièces jointes et les passages
              par la corbeille ne créent pas d’entrée.
            </p>
          </div>
        ) : (
          <>
          <ul className="history-list">
            {versions.map((version) => {
              const selected = version.id === selectedId
              return (
                <li
                  className={`history-item${selected ? ' is-selected' : ''}`}
                  key={version.id}
                >
                  <span className="history-item__icon">
                    <Clock size={16} />
                  </span>
                  <button
                    type="button"
                    className="history-item__select"
                    aria-expanded={selected}
                    aria-label={`${tt('Différences avec l’élément actuel')} — ${version.content.title}, ${formatDateTime(version.createdAt)}`}
                    onClick={() => setSelectedId(selected ? null : version.id)}
                  >
                    <span className="history-item__body">
                      <span className="history-item__title">{version.content.title}</span>
                      <span className="history-item__meta">
                        {itemTypeLabel(version.content.type)} · remplacée le{' '}
                        {formatDateTime(version.createdAt)}
                      </span>
                      {version.content.notes.trim() && (
                        <span className="history-item__preview">
                          {version.content.notes.replace(/\s+/g, ' ').trim().slice(0, 120)}
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="button button--secondary button--sm"
                    onClick={() => setPending(version)}
                  >
                    <RotateCcw size={14} />
                    Restaurer
                  </button>
                </li>
              )
            })}
          </ul>
          {selectedVersion && (
            <section
              className="history-diff"
              aria-label={tt('Différences avec l’élément actuel')}
            >
              <h3 className="history-diff__title">
                {tt('Différences avec l’élément actuel')}
                <span className="history-diff__date">
                  {tt('version du')} {formatDateTime(selectedVersion.createdAt)}
                </span>
              </h3>
              {diff.length === 0 ? (
                <p className="history-diff__empty">
                  {tt('Aucune différence avec l’élément actuel.')}
                </p>
              ) : (
                diffGroups.map((group) => {
                  const entries = diff.filter((entry) => entry.kind === group.kind)
                  if (entries.length === 0) return null
                  return (
                    <div className="history-diff__group" key={group.kind}>
                      <h4 className="history-diff__group-title">{tt(group.title)}</h4>
                      <ul className="history-diff__list">
                        {entries.map((entry) => (
                          <li className="history-diff__entry" key={entry.key}>
                            <span className="history-diff__label">{displayLabel(entry.label)}</span>
                            {entry.secret ? (
                              <span className="history-diff__value history-diff__value--secret">
                                {secretValue(entry)}{' '}
                                <span className="history-diff__masked">
                                  ({tt('valeur masquée')})
                                </span>
                              </span>
                            ) : entry.kind === 'modified' ? (
                              <span className="history-diff__value">
                                <del>{displayValue(entry, entry.before)}</del>{' '}
                                <span aria-hidden="true">→</span>{' '}
                                <ins>{displayValue(entry, entry.after)}</ins>
                              </span>
                            ) : entry.kind === 'added' ? (
                              <span className="history-diff__value">
                                <ins>{displayValue(entry, entry.after)}</ins>
                              </span>
                            ) : (
                              <span className="history-diff__value">
                                <del>{displayValue(entry, entry.before)}</del>
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })
              )}
            </section>
          )}
          </>
        )}
      </Modal>

      {pending && (
        <ConfirmDialog
          title={tt('Restaurer cette version ?')}
          description={`Le contenu actuel de « ${item.title} » sera remplacé par la version du ${formatDateTime(
            pending.createdAt,
          )}. Le contenu actuel sera conservé dans l’historique.`}
          confirmLabel={tt('Restaurer')}
          tone="primary"
          onClose={() => setPending(null)}
          onConfirm={restore}
        />
      )}
    </>
  )
}
