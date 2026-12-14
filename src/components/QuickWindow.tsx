/**
 * Mini-fenêtre d’accès rapide (U23) : surface d’affichage et de saisie
 * non digne de confiance.
 *
 * Elle ne détient ni session, ni copie du coffre, ni secret : elle reçoit
 * des métadonnées du pont de la fenêtre principale et lui délègue copie,
 * déverrouillage par mot de passe maître et biométrie. Sa capacité Tauri
 * (capabilities/quick.json) se limite aux événements et au masquage ; elle
 * ne peut invoquer ni coffre, ni presse-papiers, ni trousseau.
 *
 * Après une copie, la fenêtre reste ouverte pour une seconde copie
 * (arbitrage mainteneur) : seul un bref retour « copié » s’affiche.
 */

import { useEffect, useRef, useState } from 'react'
import { emitTo, listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { CornerDownLeft, LoaderCircle, Lock, Search } from 'lucide-react'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { biometricSupported } from '../lib/biometrics'
import {
  isStaleQuickResponse,
  quickCopyFieldForAltCode,
  quickCopyFieldForKey,
  type QuickCopyField,
  type QuickItemMeta,
} from '../lib/quickSearch'

interface QuickStatePayload {
  epoch: number
  locked: boolean
  items: QuickItemMeta[]
  requestId?: number
}

interface QuickCopiedPayload {
  label: string
}

const MAIN_LABEL = 'main'

export function QuickWindow() {
  const { t } = useI18n()
  const { settings } = useSettings()
  const [locked, setLocked] = useState<boolean | null>(null)
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<QuickItemMeta[]>([])
  const [selected, setSelected] = useState(0)
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null)
  const [copyFailed, setCopyFailed] = useState(false)
  const [password, setPassword] = useState('')
  const [unlockFailed, setUnlockFailed] = useState(false)
  const [unlockBusy, setUnlockBusy] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const epochRef = useRef(-1)
  const requestIdRef = useRef(0)
  const copiedTimerRef = useRef<number | null>(null)
  const stateRef = useRef({ items, selected, locked })
  useEffect(() => {
    stateRef.current = { items, selected, locked }
  })

  const emitToMain = (event: string, payload?: unknown) => {
    void emitTo(MAIN_LABEL, event, payload).catch(() => undefined)
  }

  const resetForOpen = () => {
    setQuery('')
    setItems([])
    setSelected(0)
    setCopiedLabel(null)
    setCopyFailed(false)
    setPassword('')
    setUnlockFailed(false)
    setUnlockBusy(false)
    requestIdRef.current += 1
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }

  // Purge déterministe avant tout masquage : mot de passe saisi,
  // requête, métadonnées affichées et retours de copie disparaissent
  // avant le hide (Échap côté JS ; blur/fermeture via coffre:quick-purge).
  const purgeSensitiveState = () => {
    setQuery('')
    setItems([])
    setSelected(0)
    setPassword('')
    setCopiedLabel(null)
    setCopyFailed(false)
    setUnlockFailed(false)
    setUnlockBusy(false)
    requestIdRef.current += 1
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
  }

  const requestCopy = (field: QuickCopyField, indexOverride?: number) => {
    const { items: current, selected: index, locked: isLocked } = stateRef.current
    if (isLocked !== false) return
    const item = current[indexOverride ?? index]
    if (!item) return
    if (field === 'totp' && !item.hasTotp) return
    setCopyFailed(false)
    emitToMain('coffre:quick-copy', { id: item.id, field })
  }

  useEffect(() => {
    let disposed = false
    const cleanups: Array<() => void> = []
    const registrations: Array<Promise<unknown>> = []
    const on = <T,>(event: string, handler: (payload: T) => void) => {
      registrations.push(listen<T>(event, (tauriEvent) => handler(tauriEvent.payload))
        .then((cleanup) => {
          if (disposed) cleanup()
          else cleanups.push(cleanup)
        })
        .catch(() => undefined))
    }

    on('coffre:quick-opened', () => {
      resetForOpen()
      emitToMain('coffre:quick-ready', { requestId: requestIdRef.current })
    })
    on<QuickStatePayload>('coffre:quick-results', (payload) => {
      if (!payload || typeof payload.epoch !== 'number') return
      if (isStaleQuickResponse(payload, epochRef.current, requestIdRef.current)) return
      if (payload.epoch > epochRef.current && typeof payload.requestId === 'number') {
        requestIdRef.current = payload.requestId
      }
      epochRef.current = payload.epoch
      setLocked(Boolean(payload.locked))
      setUnlockBusy(false)
      if (!payload.locked) {
        setUnlockFailed(false)
        setItems(Array.isArray(payload.items) ? payload.items : [])
        setSelected(0)
      } else {
        setItems([])
        setPassword('')
      }
    })
    on('coffre:quick-blurred', () => {
      // Perte de focus : Rust masque la fenêtre ; purge avant masquage.
      purgeSensitiveState()
    })
    on('coffre:quick-purge', () => {
      // Rust demande une purge avant masquage (fermeture interceptée) :
      // même purge déterministe, acquittement synchrone impossible.
      purgeSensitiveState()
    })
    on('coffre:quick-locked', () => {
      epochRef.current += 1
      setLocked(true)
      setItems([])
      setQuery('')
      setPassword('')
      setCopiedLabel(null)
      setCopyFailed(false)
      setUnlockBusy(false)
    })
    on<QuickCopiedPayload>('coffre:quick-copied', (payload) => {
      setCopiedLabel(typeof payload?.label === 'string' ? payload.label : null)
      setCopyFailed(false)
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedLabel(null)
        inputRef.current?.focus()
        inputRef.current?.select()
      }, 1600)
    })
    on('coffre:quick-copy-error', () => {
      setCopyFailed(true)
      setCopiedLabel(null)
    })
    on('coffre:quick-unlock-error', () => {
      setUnlockBusy(false)
      setUnlockFailed(true)
      setPassword('')
    })
    on('coffre:quick-unlock-cancelled', () => {
      setUnlockBusy(false)
    })

    // Handshake de montage : une fois les écouteurs enregistrés, la
    // mini-fenêtre notifie sa préparation et demande l’état courant
    // au pont. À la première création, coffre:quick-opened peut être
    // émis avant cet enregistrement et être perdu : cet envoi le supplée.
    void Promise.allSettled(registrations).then(() => {
      if (!disposed) {
        emitToMain('coffre:quick-ready', { requestId: requestIdRef.current })
      }
    })

    return () => {
      disposed = true
      for (const cleanup of cleanups) cleanup()
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
    }
    // Les écouteurs sont enregistrés une fois ; les valeurs courantes
    // passent par les références ci-dessus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hideWindow = () => {
    purgeSensitiveState()
    // La capacité de cette fenêtre n’autorise que le masquage (et les
    // événements) : la destruction reste du ressort de Rust à la demande.
    void getCurrentWindow()
      .hide()
      .catch(() => emitToMain('coffre:quick-close-request', {}))
  }

  const applyQuery = (value: string) => {
    setQuery(value)
    setSelected(0)
    setCopiedLabel(null)
    setCopyFailed(false)
    requestIdRef.current += 1
    emitToMain('coffre:quick-query', {
      query: value,
      requestId: requestIdRef.current,
    })
  }

  const submitUnlock = (event: React.FormEvent) => {
    event.preventDefault()
    const value = password
    // Le champ est effacé dès l’envoi : le mot de passe ne reste ni dans
    // la fenêtre, ni journalisé, ni renvoyé par la suite.
    setPassword('')
    if (!value) return
    setUnlockBusy(true)
    setUnlockFailed(false)
    emitToMain('coffre:quick-unlock', { password: value })
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      hideWindow()
      return
    }
    if (locked !== false) return

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((previous) => {
        if (items.length === 0) return 0
        const delta = event.key === 'ArrowDown' ? 1 : -1
        return (previous + delta + items.length) % items.length
      })
      return
    }

    const typing =
      document.activeElement === inputRef.current ||
      document.activeElement instanceof HTMLTextAreaElement

    // Entrée hors champ (liste focalisée) : même copie que dans le champ.
    if (event.key === 'Enter' && !typing && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      requestCopy('password')
      return
    }

    if (event.altKey && !event.metaKey && !event.ctrlKey) {
      // macOS : event.code (KeyI/KeyP/KeyT), jamais event.key composée.
      const field = quickCopyFieldForAltCode(event.code, event.nativeEvent.isComposing)
      if (field) {
        event.preventDefault()
        requestCopy(field)
        return
      }
    }

    // U21 hors saisie : quand le champ de recherche n’a pas le focus
    // (liste focalisée après un clic), i/p/t copient directement. Dans le
    // champ, ces lettres restent de la frappe de recherche ; Alt+i/p/t
    // ci-dessus couvre la copie pendant la saisie.
    if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      const field = quickCopyFieldForKey(event.key)
      if (field) {
        event.preventDefault()
        requestCopy(field)
      }
    }
  }

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      requestCopy('password')
    }
  }

  const showBiometric = settings.biometricUnlock && biometricSupported()

  if (locked === true) {
    return (
      <div className="quick-window" onKeyDown={onKeyDown}>
        <form className="palette quick-window__panel" onSubmit={submitUnlock}>
          <div className="palette__search">
            <Lock size={18} aria-hidden="true" />
            <div className="quick-window__lockcopy">
              <span className="quick-window__locktitle">{t('quick.lockedTitle')}</span>
              <span className="quick-window__lockhint">{t('quick.lockedCopy')}</span>
            </div>
          </div>
          <div className="quick-window__lockrow">
            <label className="field quick-window__field">
              <span className="field__label">{t('quick.masterPassword')}</span>
              <input
                ref={inputRef}
                className="input"
                type="password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setUnlockFailed(false)
                }}
                autoComplete="off"
                autoFocus
              />
            </label>
            <button
              type="submit"
              className="button button--primary"
              disabled={!password || unlockBusy}
            >
              {unlockBusy ? (
                <LoaderCircle size={16} className="spin" aria-hidden="true" />
              ) : null}
              {t('quick.unlock')}
            </button>
          </div>
          {unlockFailed && <p className="form-error">{t('quick.unlockFailed')}</p>}
          {showBiometric && (
            <div className="quick-window__lockrow quick-window__lockrow--center">
              <button
                type="button"
                className="button button--ghost"
                disabled={unlockBusy}
                onClick={() => {
                  setUnlockBusy(true)
                  setUnlockFailed(false)
                  emitToMain('coffre:quick-biometric', {})
                }}
              >
                {t('quick.biometric')}
              </button>
            </div>
          )}
        </form>
      </div>
    )
  }

  return (
    <div className="quick-window" onKeyDown={onKeyDown}>
      <div className="palette quick-window__panel" role="search">
        <div className="palette__search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            disabled={locked === null}
            onChange={(event) => applyQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder={t('quick.searchPlaceholder')}
            aria-label={t('quick.searchPlaceholder')}
            autoComplete="off"
            autoFocus
          />
          <kbd className="palette__kbd">{t('quick.escape')}</kbd>
        </div>

        <div
          className="palette__list quick-window__list"
          ref={listRef}
          tabIndex={-1}
          role="listbox"
          aria-label={t('quick.results')}
        >
          <div className="palette__section">
            {query ? t('quick.results') : t('quick.recent')}
          </div>
          {items.length === 0 ? (
            <p className="palette__empty">{t('quick.empty')}</p>
          ) : (
            items.map((item, index) => (
              <div
                key={item.id}
                className="palette__option"
                role="option"
                aria-selected={index === selected}
                onMouseEnter={() => setSelected(index)}
                onMouseDown={(event) => {
                  event.preventDefault()
                  setSelected(index)
                  listRef.current?.focus()
                  requestCopy('password', index)
                }}
              >
                <span className="palette__title">{item.title}</span>
                {item.username ? (
                  <span className="palette__detail">{item.username}</span>
                ) : null}
                {item.url ? <span className="palette__detail">{item.url}</span> : null}
                <span className="palette__enter" aria-hidden="true">
                  <CornerDownLeft size={14} />
                </span>
              </div>
            ))
          )}
        </div>

        <div className="quick-window__foot" aria-live="polite">
          {copiedLabel ? (
            <span className="quick-window__copied">{copiedLabel}</span>
          ) : copyFailed ? (
            <span className="quick-window__failed">{t('quick.copyFailed')}</span>
          ) : (
            <span className="quick-window__hint">{t('quick.hint')}</span>
          )}
        </div>
      </div>
    </div>
  )
}