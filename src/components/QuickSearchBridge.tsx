/**
 * Pont de la mini-fenêtre d’accès rapide (U23), côté fenêtre principale.
 *
 * Monté en permanence dans la fenêtre principale (même verrouillé, là où
 * VaultApp n’existe pas), il est le seul à détenir la session : la
 * mini-fenêtre ne lui envoie que des intentions (requête tapée, identifiant
 * d’élément et nature du champ à copier, mot de passe maître pour un
 * déverrouillage sur place) et ne reçoit que des métadonnées ou un libellé
 * de copie. Aucun secret ne transite vers la mini-fenêtre ; le mot de passe
 * maître ne transite qu’une fois, vers la fenêtre principale, et n’est
 * jamais journalisé ni renvoyé.
 */

import { useEffect, useRef } from 'react'
import { emitTo, listen } from '@tauri-apps/api/event'
import { useVault } from '../state/VaultProvider'
import { useSettings } from '../state/SettingsProvider'
import { useI18n } from '../state/I18nProvider'
import { invoke } from '../lib/invoke'
import { isTauriRuntime } from '../lib/external'
import { copySensitive } from '../lib/clipboard'
import { generateTotp, parseTotpUri } from '../lib/totp'
import { recordItemUsage, loadUsage } from '../lib/usage'
import {
  searchQuickItems,
  setQuickWindowVisibleForBlurLock,
  type QuickCopyField,
  type QuickItemMeta,
} from '../lib/quickSearch'

const QUICK_LABEL = 'quick'

interface QuickQueryPayload {
  query: string
  requestId: number
}

interface QuickCopyPayload {
  id: string
  field: QuickCopyField
}

interface QuickUnlockPayload {
  password: string
}

interface QuickStatePayload {
  epoch: number
  locked: boolean
  items: QuickItemMeta[]
  requestId: number
}

export function QuickSearchBridge() {
  const vault = useVault()
  const { settings } = useSettings()
  const { tt } = useI18n()

  const epochRef = useRef(0)
  const lastRequestIdRef = useRef(0)
  const latestRef = useRef({ vault, settings, tt })
  useEffect(() => {
    latestRef.current = { vault, settings, tt }
  })

  // Verrouillage conjoint : dès que la session se verrouille, la
  // mini-fenêtre est purgée puis masquée par Rust. Un nouveau déverrouillage
  // démarre une époque suivante, ce qui rejette toute réponse antérieure.
  const { status } = vault
  useEffect(() => {
    if (!isTauriRuntime()) return
    if (status === 'locked') {
      setQuickWindowVisibleForBlurLock(false)
      epochRef.current += 1
      void emitTo(QUICK_LABEL, 'coffre:quick-locked', {}).catch(() => undefined)
      void invoke('quick_hide').catch(() => undefined)
    } else if (status === 'unlocked') {
      epochRef.current += 1
    }
  }, [status])

  // Le mode choisi dans les réglages est porté par Rust, seul à connaître
  // le raccourci global et l’icône de barre de menus.
  const quickSearchMode = settings.quickSearchMode
  useEffect(() => {
    if (!isTauriRuntime()) return
    void invoke('quick_set_mode', { mode: quickSearchMode }).catch(() => undefined)
  }, [quickSearchMode])

  useEffect(() => {
    if (!isTauriRuntime()) return
    let disposed = false
    const cleanups: Array<() => void> = []

    const on = <T,>(event: string, handler: (payload: T) => void) => {
      void listen<T>(event, (tauriEvent) => handler(tauriEvent.payload))
        .then((cleanup) => {
          if (disposed) cleanup()
          else cleanups.push(cleanup)
        })
        .catch(() => undefined)
    }
    const sendState = (query: string) => {
      const { vault: current } = latestRef.current
      const locked = current.status !== 'unlocked'
      const payload: QuickStatePayload = {
        epoch: epochRef.current,
        requestId: lastRequestIdRef.current,
        locked,
        items: locked
          ? []
          : searchQuickItems(query, current.items, loadUsage()),
      }
      void emitTo(QUICK_LABEL, 'coffre:quick-results', payload).catch(
        () => undefined,
      )
    }

    on('coffre:quick-opening', () => {
      // Rust signale l’ouverture avant de focaliser la mini-fenêtre :
      // le blur de main qui suit ne doit pas verrouiller (U23).
      setQuickWindowVisibleForBlurLock(true)
    })
    on<{ requestId?: number }>('coffre:quick-ready', (payload) => {
      if (typeof payload?.requestId === 'number') {
        lastRequestIdRef.current = payload.requestId
      }
      setQuickWindowVisibleForBlurLock(true)
      // Preparation confirmee a Rust : une activation en attente (premiere
      // creation) peut afficher la fenêtre.
      void invoke('quick_ready').catch(() => undefined)
      sendState('')
    })
    on<QuickQueryPayload>('coffre:quick-query', (payload) => {
      if (typeof payload?.requestId === 'number') {
        lastRequestIdRef.current = payload.requestId
      }
      if (typeof payload?.query === 'string') sendState(payload.query)
    })

    on<QuickCopyPayload>('coffre:quick-copy', (payload) => {
      void (async () => {
        const { vault: current, settings: currentSettings, tt: translate } =
          latestRef.current
        const fail = () =>
          void emitTo(QUICK_LABEL, 'coffre:quick-copy-error', {}).catch(
            () => undefined,
          )
        if (current.status !== 'unlocked' || !payload?.id) {
          fail()
          return
        }
        const item = current.items.find((entry) => entry.id === payload.id)
        if (!item || item.type !== 'login') {
          fail()
          return
        }
        let value = ''
        let label = ''
        try {
          if (payload.field === 'username') {
            value = item.username
            label = translate('Identifiant')
          } else if (payload.field === 'totp') {
            value = item.totp.trim()
              ? await generateTotp(parseTotpUri(item.totp))
              : ''
            label = translate('Code TOTP')
          } else if (payload.field === 'password') {
            value = item.password
            label = translate('Mot de passe')
          } else {
            fail()
            return
          }
        } catch {
          fail()
          return
        }
        if (!value) {
          fail()
          return
        }
        const success = await copySensitive(
          value,
          currentSettings.clipboardClearSeconds,
        )
        if (!success) {
          fail()
          return
        }
        recordItemUsage(item.id)
        // La fenêtre principale relit son compteur d’usage pour que la
        // palette et les récents restent cohérents après une copie rapide.
        window.dispatchEvent(new CustomEvent('coffre:quick-usage-recorded'))
        void emitTo(QUICK_LABEL, 'coffre:quick-copied', {
          label: `${label} · ${item.title} · ${translate('copié')}`,
        }).catch(() => undefined)
      })()
    })

    on<QuickUnlockPayload>('coffre:quick-unlock', (payload) => {
      void (async () => {
        const { vault: current } = latestRef.current
        if (typeof payload?.password !== 'string' || !payload.password) {
          void emitTo(QUICK_LABEL, 'coffre:quick-unlock-error', {}).catch(
            () => undefined,
          )
          return
        }
        try {
          await current.unlock(payload.password)
          sendState('')
        } catch {
          void emitTo(QUICK_LABEL, 'coffre:quick-unlock-error', {}).catch(
            () => undefined,
          )
        }
      })()
    })

    on('coffre:quick-biometric', () => {
      void (async () => {
        const { vault: current } = latestRef.current
        try {
          const unlocked = await current.unlockWithBiometrics()
          if (unlocked) sendState('')
          else
            void emitTo(QUICK_LABEL, 'coffre:quick-unlock-cancelled', {}).catch(
              () => undefined,
            )
        } catch {
          void emitTo(QUICK_LABEL, 'coffre:quick-unlock-error', {}).catch(
            () => undefined,
          )
        }
      })()
    })

    on('coffre:quick-close-request', () => {
      setQuickWindowVisibleForBlurLock(false)
      void invoke('quick_hide').catch(() => undefined)
    })

    // Perte de focus de la mini-fenêtre seule : Rust masque. Le coffre ne se
    // verrouille conjointement que si le réglage de verrouillage à la perte
    // de focus est actif.
    on('coffre:quick-focus-lost', () => {
      setQuickWindowVisibleForBlurLock(false)
      const { vault: current, settings: currentSettings } = latestRef.current
      if (currentSettings.lockOnFocusLoss) current.lock()
    })

    return () => {
      disposed = true
      for (const cleanup of cleanups) cleanup()
    }
  }, [])

  return null
}