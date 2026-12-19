import { Check, LayoutTemplate, LoaderCircle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../state/I18nProvider'

interface ItemEditActionsProps {
  busy: boolean
  saveDisabled: boolean
  onCancel: () => void
  onSave: () => void
  /** Création uniquement : enregistrer la structure courante comme modèle local (C03). */
  onSaveAsTemplate?: () => void
  label: (text: string, short?: string) => ReactNode
}

/** Boutons d’annulation et d’enregistrement de la zone édition. */
export function ItemEditActions({
  busy,
  saveDisabled,
  onCancel,
  onSave,
  onSaveAsTemplate,
  label,
}: ItemEditActionsProps) {
  const { tt } = useI18n()
  return (
    <>
      {onSaveAsTemplate && (
        <button
          type="button"
          className="button button--ghost"
          onClick={onSaveAsTemplate}
          aria-label={tt('Créer un modèle local')}
          title={tt('Créer un modèle local')}
        >
          <LayoutTemplate size={16} className="button__icon-compact" />
          {label(tt('Créer un modèle local'))}
        </button>
      )}
      <button
        type="button"
        className="button button--ghost"
        onClick={onCancel}
        aria-label={tt('Annuler')}
        title={tt('Annuler')}
      >
        <X size={16} className="button__icon-compact" />
        {label(tt('Annuler'))}
      </button>
      <button
        type="button"
        className="button button--primary"
        onClick={() => void onSave()}
        disabled={saveDisabled}
        aria-label={tt('Enregistrer')}
        title={tt('Enregistrer')}
      >
        {busy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
        {label(busy ? tt('Enregistrement…') : tt('Enregistrer'))}
      </button>
    </>
  )
}
