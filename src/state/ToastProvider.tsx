import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { useI18n } from './I18nProvider'

type ToastTone = 'success' | 'error' | 'info'

/** Action facultative affichée dans la notification (bouton texte). */
export interface ToastAction {
  label: string
  /** Callback appelé au clic ; ses erreurs restent à sa charge (il notifie). */
  onClick: () => void | Promise<void>
}

export interface ToastOptions {
  action?: ToastAction
  /** Durée d'affichage en ms ; une action impose un minimum de 8 secondes. */
  durationMs?: number
}

interface ToastItem {
  id: number
  message: string
  tone: ToastTone
  action?: ToastAction
}

interface ToastContextValue {
  toast: (message: string, tone?: ToastTone, options?: ToastOptions) => void
  clearToasts: () => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

/** Durée minimale d'une notification portant une action (bouton Annuler). */
const ACTION_MIN_DURATION_MS = 8_000

interface ToastTimer {
  timer?: ReturnType<typeof setTimeout>
  remaining: number
  startedAt: number
  hovered: boolean
  focused: boolean
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const counter = useRef(0)
  const timers = useRef(new Map<number, ToastTimer>())

  const dismiss = useCallback((id: number) => {
    setToasts((previous) => previous.filter((item) => item.id !== id))
    const entry = timers.current.get(id)
    if (entry?.timer) clearTimeout(entry.timer)
    timers.current.delete(id)
  }, [])

  const clearToasts = useCallback(() => {
    timers.current.forEach((entry) => {
      if (entry.timer) clearTimeout(entry.timer)
    })
    timers.current.clear()
    setToasts([])
  }, [])

  const schedule = useCallback(
    (id: number, entry: ToastTimer, delay: number) => {
      if (entry.timer) clearTimeout(entry.timer)
      entry.remaining = delay
      entry.startedAt = Date.now()
      entry.timer = setTimeout(() => dismiss(id), delay)
    },
    [dismiss],
  )

  /** Suspend le compte à rebours (survol ou focus) en gardant le temps restant. */
  const pauseTimer = useCallback(
    (id: number, reason: 'hovered' | 'focused') => {
      const entry = timers.current.get(id)
      if (!entry) return
      entry[reason] = true
      if (!entry.timer) return
      clearTimeout(entry.timer)
      entry.timer = undefined
      entry.remaining = Math.max(0, entry.remaining - (Date.now() - entry.startedAt))
    },
    [],
  )

  /** Reprend le compte à rebours quand ni survol ni focus ne le retiennent. */
  const resumeTimer = useCallback(
    (id: number, reason: 'hovered' | 'focused') => {
      const entry = timers.current.get(id)
      if (!entry) return
      entry[reason] = false
      if (entry.hovered || entry.focused || entry.timer) return
      if (entry.remaining <= 0) {
        dismiss(id)
        return
      }
      schedule(id, entry, entry.remaining)
    },
    [dismiss, schedule],
  )

  const toast = useCallback(
    (message: string, tone: ToastTone = 'info', options?: ToastOptions) => {
      const id = ++counter.current
      // Une seule notification à la fois : sur mobile, les empiler créait
      // une pile de bandeaux sombres qui masquait le bas de l’écran.
      for (const entry of timers.current.values()) {
        if (entry.timer) clearTimeout(entry.timer)
      }
      timers.current.clear()
      const item: ToastItem = { id, message, tone, action: options?.action }
      setToasts([item])
      const requested =
        options?.durationMs ?? (options?.action ? ACTION_MIN_DURATION_MS : tone === 'error' ? 6000 : 3000)
      const duration = options?.action
        ? Math.max(requested, ACTION_MIN_DURATION_MS)
        : requested
      const entry: ToastTimer = {
        remaining: duration,
        startedAt: Date.now(),
        hovered: false,
        focused: false,
      }
      timers.current.set(id, entry)
      schedule(id, entry, duration)
    },
    [schedule],
  )

  const runAction = useCallback(
    (item: ToastItem) => {
      dismiss(item.id)
      try {
        void Promise.resolve(item.action?.onClick()).catch(() => undefined)
      } catch {
        // Le callback gère ses propres erreurs et notifie ; ici on évite
        // simplement une rejection non traitée dans le gestionnaire de clic.
      }
    },
    [dismiss],
  )

  useEffect(
    () => () => {
      for (const entry of timers.current.values()) {
        if (entry.timer) clearTimeout(entry.timer)
      }
      timers.current.clear()
    },
    [],
  )

  return (
    <ToastContext.Provider value={{ toast, clearToasts }}>
      {children}
      {createPortal(
        <div className="toast-stack" aria-live="polite" aria-atomic="false">
          {toasts.map((item) => (
            <div
              key={item.id}
              className={`toast toast--${item.tone}`}
              role="status"
              onMouseEnter={() => pauseTimer(item.id, 'hovered')}
              onMouseLeave={() => resumeTimer(item.id, 'hovered')}
              onFocus={() => pauseTimer(item.id, 'focused')}
              onBlur={() => resumeTimer(item.id, 'focused')}
            >
              {item.tone === 'success' ? (
                <CheckCircle2 size={18} />
              ) : item.tone === 'error' ? (
                <CircleAlert size={18} />
              ) : (
                <Info size={18} />
              )}
              <span>{item.message}</span>
              {item.action && (
                <button
                  type="button"
                  className="toast__action"
                  onClick={() => runAction(item)}
                >
                  {item.action.label}
                </button>
              )}
              <button
                type="button"
                className="toast__close"
                onClick={() => dismiss(item.id)}
                aria-label={t('common.closeNotification')}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast doit être utilisé dans ToastProvider')
  return context
}

/** Comme useToast, sans lever d'erreur quand le provider est absent (tests du VaultProvider seul). */
export function useOptionalToast(): ToastContextValue | null {
  return useContext(ToastContext)
}
