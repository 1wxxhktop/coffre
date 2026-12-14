import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cx } from '../lib/cx'
import { lockRootInert, unlockRootInert } from '../lib/rootInert'
import { useI18n } from '../state/I18nProvider'

interface ModalProps {
  title: string
  description?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  /** Sur mobile, occupe tout l’écran au lieu d’une feuille basse. */
  fullscreen?: boolean
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  closeLabel?: string
  className?: string
}

/**
 * Pile de modales : seul le dernier niveau répond à Échap et piège le focus.
 * Rendu hors de #root via un portail pour que les notifications restent
 * visibles au-dessus de l’interface.
 */
const modalStack: string[] = []
let previousFocus: HTMLElement | null = null

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Focalisabilité réelle d’un élément de retour de focus : un élément encore
 * présent dans le DOM peut être devenu infocalisable (disabled ou masqué),
 * auquel cas `.focus()` est un no-op silencieux et le focus retombe sur
 * `<body>`. On vérifie donc l’état réel avant de tenter le retour.
 */
function isFocusableTarget(element: HTMLElement | null): element is HTMLElement {
  if (!element || !document.contains(element)) return false
  if ((element as HTMLButtonElement).disabled) return false
  if (element.hasAttribute('disabled')) return false
  let current: HTMLElement | null = element
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    ) {
      return false
    }
    current = current.parentElement
  }
  return true
}

/**
 * Repli de focus quand le déclencheur d’origine a disparu ou n’est plus
 * focalisable. La recherche est scopée à la racine applicative montée
 * (`#root`, là où vit le champ de recherche marqué `data-focus-fallback`) :
 * tout marqueur futur posé hors de cette racine, ou sur la surface active
 * d’une modale encore ouverte, doit rester non focalisable tant qu’une
 * modale est ouverte — l’inertie existante ne couvre que `#root`, les
 * portails de modales vivent dans `document.body`.
 */
function focusFallbackInRoot(): void {
  const fallback =
    document
      .getElementById('root')
      ?.querySelector<HTMLElement>('[data-focus-fallback]') ?? null
  if (isFocusableTarget(fallback)) {
    fallback.focus({ preventScroll: true })
  }
}

export function Modal({
  title,
  description,
  size = 'md',
  fullscreen = false,
  children,
  footer,
  onClose,
  closeLabel,
  className,
}: ModalProps) {
  const { t } = useI18n()
  const titleId = useId()
  const descriptionId = useId()
  const modalId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  /** Élément à re-focaliser à la fermeture, y compris pour une modale imbriquée. */
  const returnFocusRef = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const id = modalId
    const panel = panelRef.current
    if (!panel) return

    if (modalStack.length === 0) {
      previousFocus = document.activeElement as HTMLElement | null
    } else {
      // Modale imbriquée : le focus doit revenir au déclencheur de la modale
      // parente, et non au document, une fois celle-ci refermée.
      returnFocusRef.current = document.activeElement as HTMLElement | null
    }
    lockRootInert()
    modalStack.push(id)

    const focusInitial = () => {
      // Ne jamais voler le focus si l’utilisateur (ou un test) a déjà commencé
      // à interagir avec la modale : un focus différé déplacerait la saisie
      // vers un autre champ.
      if (panel.contains(document.activeElement)) return
      const autofocus = panel.querySelector<HTMLElement>('[data-autofocus]')
      const first = panel.querySelector<HTMLElement>(FOCUSABLE)
      const target = autofocus ?? first ?? panel
      target.focus({ preventScroll: true })
    }
    focusInitial()

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== id) return

      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeRef.current()
        return
      }

      if (event.key !== 'Tab') return

      const focusables = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((element) => element.offsetParent !== null || element === document.activeElement)

      if (focusables.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement

      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)

    return () => {
      document.removeEventListener('keydown', onKeyDown, true)

      const index = modalStack.lastIndexOf(id)
      if (index !== -1) modalStack.splice(index, 1)
      unlockRootInert()

      if (modalStack.length === 0) {
        // U29 : le déclencheur d'origine peut avoir disparu (par exemple
        // l'entrée d'un menu refermé qui a ouvert ce dialogue, cas de la
        // suppression depuis « Plus d'actions »). Sans repli, le focus
        // tomberait sur <body> et le parcours clavier repartirait de zéro :
        // on rend alors la main au champ marqué data-focus-fallback.
        // Le déclencheur peut exister encore sans être focalisable
        // (disabled, masqué) : focus() serait alors un no-op.
        const target = isFocusableTarget(previousFocus) ? previousFocus : null
        if (target) {
          target.focus({ preventScroll: true })
        } else {
          focusFallbackInRoot()
        }
      } else {
        const target = returnFocusRef.current
        returnFocusRef.current = null
        if (isFocusableTarget(target)) {
          target.focus({ preventScroll: true })
        } else {
          document.querySelector<HTMLElement>('.modal')?.focus({ preventScroll: true })
        }
      }
    }
  }, [modalId])

  const trapTab = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Tab') event.stopPropagation()
  }

  return createPortal(
    <div
      className={cx(
        'modal-overlay',
        fullscreen ? 'modal-overlay--fullscreen' : 'modal-overlay--sheet',
      )}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeRef.current()
      }}
    >
      <div
        ref={panelRef}
        className={cx(
          'modal',
          `modal--${size}`,
          fullscreen && 'modal--fullscreen',
          className,
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        <header className="modal__header">
          <div>
            <h2 id={titleId} className="modal__title">
              {title}
            </h2>
            {description && (
              <p id={descriptionId} className="modal__description">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => closeRef.current()}
            aria-label={closeLabel ?? t('common.close')}
          >
            <X size={18} />
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  )
}
