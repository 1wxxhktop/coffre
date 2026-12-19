import { useCallback, useEffect, useRef, useState } from 'react'
import { invoke } from '../lib/invoke'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { Modal } from './Modal'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { isTauriRuntime } from '../lib/external'
import { isMobileRuntime } from '../lib/platform'
import {
  deleteBridgeCliKey,
  deleteBridgeKey,
  loadBridgeCliKey,
  loadBridgeKey,
  storeBridgeCliKey,
  storeBridgeKey,
} from '../lib/keychain'
import {
  cliKindAllows,
  handleCliBridgePayload,
  type BridgeSessionKind,
} from '../lib/bridgeCli'
import { BRIDGE_FORGET_EVENT, extensionInstallInfo } from '../lib/extensionInstall'
import { generateTotp, isTotpUri, parseTotpUri } from '../lib/totp'
import { confirmSensitiveFill } from '../lib/biometrics'
import {
  createPasskeyInVault,
  getPasskeyAssertion,
  toExtensionCreateResult,
  toExtensionGetResult,
} from '../lib/passkeyBridge'
import {
  cardDetailsOf,
  hostFromUrl,
  loginUrlForService,
  pageServiceFromUrl,
  identityFullName,
  loginAllowsHost,
  searchCards,
  searchIdentities,
  searchLogins,
} from '../lib/extensionProtocol'
import { assessPhishingForItems } from '../lib/phishing'
import { loginPasskeyAssociation, signInMethodOf } from '../lib/loginMethod'
import {
  emptyDraft,
  type IdentityItem,
  type ItemDraft,
  type LoginItem,
} from '../lib/types'
import {
  BRIDGE_PAIRING_TTL_MS,
  BRIDGE_PROTOCOL_VERSION,
  BridgePairingAttemptLimiter,
  bridgePublicKeyFingerprint,
  bridgeRandomId,
  computeNativeBridgePairingCode,
  createBridgeKeyPair,
  decryptBridgePayload,
  deriveBridgeSessionKeyV3,
  encryptBridgePayload,
  validateBridgePairBeginForm,
  type BridgeEncryptedEnvelope,
  type BridgePairBegin,
  type BridgePlainMessage,
} from '../lib/bridgeProtocol'

interface BridgeFrameEvent {
  connectionId: number
  data: number[]
}

interface BridgeSessionState {
  session: string
  key: string | null
  extCounter: number
  appCounter: number
  /** Type de client de la connexion : extension (défaut historique) ou CLI. */
  kind: 'extension' | 'cli'
}

interface PendingPairing {
  connectionId: number
  id: string
  code: string
  extensionPublicKey: string
  extensionFingerprint: string
  appFingerprint: string
  /** Identité déclarative de l’extension (EXT-08, affichage seulement). */
  extensionId?: string
  extensionName?: string
  appPrivateKey: CryptoKey
  appPublicKey: string
  /** Récupération de la clé existante au lieu d’en créer une nouvelle. */
  recover: boolean
  existingKey: string | null
  /** Type de client demandeur : extension ou CLI (clé stockée séparément). */
  kind: 'extension' | 'cli'
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

async function focusWindow(): Promise<void> {
  const window = getCurrentWindow()
  try {
    await window.unminimize()
  } catch {
    // La fenêtre peut déjà être restaurée.
  }
  try {
    await window.show()
  } catch {
    // Certaines plateformes refusent show() sans focus.
  }
  try {
    await window.setFocus()
  } catch {
    // Le focus est un confort : l’appairage reste possible si l’OS le refuse.
  }
}

function isEncryptedEnvelope(value: unknown): value is BridgeEncryptedEnvelope {
  if (!value || typeof value !== 'object') return false
  const envelope = value as Record<string, unknown>
  return (
    envelope.type === 'enc' &&
    typeof envelope.id === 'string' &&
    typeof envelope.session === 'string' &&
    typeof envelope.counter === 'number' &&
    Number.isSafeInteger(envelope.counter) &&
    envelope.counter > 0 &&
    typeof envelope.iv === 'string' &&
    typeof envelope.data === 'string'
  )
}

/**
 * Pont natif actif uniquement dans l’application desktop. Il reçoit les trames
 * du relais, gère l’appairage et ne répond aux recherches et remplissages que
 * lorsque le coffre est déverrouillé.
 */
export function NativeBridge() {
  const {
    status,
    items,
    templates,
    vaults,
    addItem,
    updateItem,
    unlockWithBiometrics,
    recordActivity,
    recordGeneratedPassword,
  } = useVault()
  const { settings } = useSettings()
  const { tt } = useI18n()
  const statusRef = useRef(status)
  const itemsRef = useRef(items)
  const templatesRef = useRef(templates)
  const vaultsRef = useRef(vaults)
  const biometricsRef = useRef(settings.biometricUnlock)

  useEffect(() => {
    statusRef.current = status
  }, [status])

  useEffect(() => {
    itemsRef.current = items
  }, [items])

  useEffect(() => {
    templatesRef.current = templates
  }, [templates])

  useEffect(() => {
    vaultsRef.current = vaults
  }, [vaults])

  useEffect(() => {
    biometricsRef.current = settings.biometricUnlock
  }, [settings.biometricUnlock])

  const [pendingPairing, setPendingPairing] = useState<PendingPairing | null>(null)
  const [pairingBusy, setPairingBusy] = useState(false)
  const [pairingError, setPairingError] = useState<string | null>(null)

  const sessionKeyRef = useRef<string | null>(null)
  const cliSessionKeyRef = useRef<string | null>(null)
  const extensionVersionRef = useRef<string | null | undefined>(undefined)
  const sessionsRef = useRef(new Map<number, BridgeSessionState>())
  const pendingPairingRef = useRef<PendingPairing | null>(null)
  const pairingTimerRef = useRef<number | null>(null)
  // Limite P19 (D5) : instance liée au composant, jamais remise à zéro au
  // verrouillage ni au succès ; un redémarrage de l’application la
  // réinitialise (limite assumée, docs/SECURITY.md § 2.11).
  const pairingLimiterRef = useRef(new BridgePairingAttemptLimiter())

  const clearPairingTimer = useCallback(() => {
    if (pairingTimerRef.current !== null) {
      window.clearTimeout(pairingTimerRef.current)
      pairingTimerRef.current = null
    }
  }, [])

  const send = useCallback(async (connectionId: number, payload: unknown): Promise<boolean> => {
    try {
      await invoke('bridge_send', {
        connectionId,
        data: Array.from(encoder.encode(JSON.stringify(payload))),
      })
      return true
    } catch {
      // La connexion a pu se fermer entre deux messages.
      return false
    }
  }, [])

  const managedExtensionVersion = useCallback(async (): Promise<string | null> => {
    if (extensionVersionRef.current === undefined) {
      const info = await extensionInstallInfo()
      extensionVersionRef.current = info.available ? info.version : null
    }
    return extensionVersionRef.current
  }, [])

  const loadSessionKey = useCallback(async (): Promise<string | null> => {
    if (sessionKeyRef.current) return sessionKeyRef.current
    const stored = await loadBridgeKey()
    if (stored) sessionKeyRef.current = stored
    return sessionKeyRef.current
  }, [])

  const loadCliSessionKey = useCallback(async (): Promise<string | null> => {
    if (cliSessionKeyRef.current) return cliSessionKeyRef.current
    const stored = await loadBridgeCliKey()
    if (stored) cliSessionKeyRef.current = stored
    return cliSessionKeyRef.current
  }, [])

  const loadKeyForKind = useCallback(
    async (kind: 'extension' | 'cli'): Promise<string | null> =>
      kind === 'cli' ? loadCliSessionKey() : loadSessionKey(),
    [loadCliSessionKey, loadSessionKey],
  )

  // L'oubli du pont (réglages extension) efface aussi l'appairage CLI : c'est
  // le seul point de révocation du pont natif exposé dans l'interface.
  const forgetBridgeKeys = useCallback(async (): Promise<void> => {
    cliSessionKeyRef.current = null
    sessionKeyRef.current = null
    await deleteBridgeKey().catch(() => undefined)
    await deleteBridgeCliKey().catch(() => undefined)
  }, [])

  const rejectPairing = useCallback(
    (reason: 'rejected' | 'expired') => {
      const pending = pendingPairingRef.current
      pendingPairingRef.current = null
      clearPairingTimer()
      setPendingPairing(null)
      setPairingBusy(false)
      setPairingError(null)
      if (pending) {
        void send(pending.connectionId, {
          id: pending.id,
          type: reason === 'rejected' ? 'pair-rejected' : 'pair-expired',
        })
      }
    },
    [clearPairingTimer, send],
  )

  const acceptPairing = useCallback(async () => {
    const pending = pendingPairingRef.current
    if (!pending || pairingBusy) return
    setPairingBusy(true)
    setPairingError(null)
    try {
      // La session peut avoir disparu si le navigateur a suspendu son
      // service worker pendant que l’utilisateur confirmait le code. Dans ce
      // cas, il ne faut surtout pas remplacer la clé déjà enregistrée : cela
      // invaliderait une extension qui fonctionnait.
      const session = sessionsRef.current.get(pending.connectionId)
      if (!session) {
        throw new Error('La session du pont natif a expiré. Réessayez.')
      }

      const previousKey = sessionKeyRef.current
      if (pending.kind === 'cli') {
        // Appairage CLI : clé dérivée comme pour l'extension mais stockée
        // dans l'emplacement CLI distinct. La clé de l'extension n'est
        // jamais touchée (ni en mémoire, ni dans le trousseau/fichier).
        const previousCliKey = cliSessionKeyRef.current
        const key = await deriveBridgeSessionKeyV3(
          pending.appPrivateKey,
          pending.extensionPublicKey,
          pending.appPublicKey,
          pending.extensionPublicKey,
          'cli',
          false,
        )
        cliSessionKeyRef.current = key
        session.key = key
        session.extCounter = 0
        session.appCounter = 0
        const stored = await storeBridgeCliKey(key)
        if (!stored) {
          cliSessionKeyRef.current = previousCliKey
          session.key = previousCliKey
          throw new Error(
            'La clé du pont CLI n’a pas pu être enregistrée.',
          )
        }
        const sent = await send(pending.connectionId, {
          id: pending.id,
          type: 'pair-accepted',
          session: session.session,
        })
        if (!sent) {
          cliSessionKeyRef.current = previousCliKey
          session.key = previousCliKey
          if (previousCliKey) {
            await storeBridgeCliKey(previousCliKey)
          } else {
            await deleteBridgeCliKey()
          }
          throw new Error('La session du pont natif a expiré. Réessayez.')
        }
      } else if (pending.recover && pending.existingKey) {
        // L’extension a perdu sa copie de la clé mais le desktop la possède
        // encore. On réutilise la clé existante : les autres contextes qui
        // l’ont déjà ne sont pas invalidés, et l’extension n’a pas besoin de
        // la persister pour cette session.
        const key = pending.existingKey
        const wrapKey = await deriveBridgeSessionKeyV3(
          pending.appPrivateKey,
          pending.extensionPublicKey,
          pending.appPublicKey,
          pending.extensionPublicKey,
          'extension',
          true,
        )
        const recovered = await encryptBridgePayload(
          wrapKey,
          session.session,
          1,
          'app-to-extension',
          { type: 'bridge-key', key },
        )
        sessionKeyRef.current = key
        session.key = key
        session.extCounter = 0
        session.appCounter = 0
        const sent = await send(pending.connectionId, {
          id: pending.id,
          type: 'pair-accepted',
          session: session.session,
          recovered,
        })
        if (!sent) {
          sessionKeyRef.current = previousKey
          session.key = previousKey
          throw new Error('La session du pont natif a expiré. Réessayez.')
        }
      } else {
        const key = await deriveBridgeSessionKeyV3(
          pending.appPrivateKey,
          pending.extensionPublicKey,
          pending.appPublicKey,
          pending.extensionPublicKey,
          'extension',
          false,
        )
        sessionKeyRef.current = key
        session.key = key
        session.extCounter = 0
        session.appCounter = 0

        const stored = await storeBridgeKey(key)
        if (!stored) {
          sessionKeyRef.current = previousKey
          session.key = previousKey
          throw new Error(
            'La clé du pont natif n’a pas pu être enregistrée.',
          )
        }

        const sent = await send(pending.connectionId, {
          id: pending.id,
          type: 'pair-accepted',
          session: session.session,
        })
        if (!sent) {
          // La trame n’est jamais partie : restaurer l’ancienne clé pour ne pas
          // déconnecter l’extension déjà associée.
          sessionKeyRef.current = previousKey
          session.key = previousKey
          if (previousKey) {
            await storeBridgeKey(previousKey)
          } else {
            await deleteBridgeKey()
          }
          throw new Error('La session du pont natif a expiré. Réessayez.')
        }
      }

      pendingPairingRef.current = null
      clearPairingTimer()
      setPendingPairing(null)
      setPairingBusy(false)
      window.dispatchEvent(new Event('coffre:bridge-paired'))
    } catch (error) {
      setPairingBusy(false)
      setPairingError(
        error instanceof Error ? error.message : 'Appairage impossible',
      )
    }
  }, [clearPairingTimer, pairingBusy, send])

  const handlePairBegin = useCallback(
    async (connectionId: number, message: BridgePairBegin) => {
      // Ordre P19 (D3/D5) : forme → verrouillage → recover disponible →
      // quota. Seuls les pair-begin bien formés atteignant l’acceptation
      // (demande en attente créée) sont comptés ; aucun secret ne part
      // avant l’autorisation explicite dans la modale.
      const form = validateBridgePairBeginForm(
        message as unknown as Record<string, unknown>,
      )
      if ('error' in form) {
        await send(connectionId, {
          id: message.id,
          type: 'protocol-error',
          error: form.error,
        })
        return
      }
      if (statusRef.current !== 'unlocked') {
        await send(connectionId, { id: message.id, type: 'locked' })
        await focusWindow()
        return
      }
      const existingKey =
        form.kind === 'extension' && form.recover
          ? await loadSessionKey()
          : null
      if (form.recover && !existingKey) {
        // Jamais de restauration silencieuse ni de nouvel appairage
        // déguisé : sans clé existante, refus explicite sans modale.
        await send(connectionId, {
          id: message.id,
          type: 'protocol-error',
          error: 'pairing-recover-unavailable',
        })
        return
      }
      if (!pairingLimiterRef.current.tryAcquire(form.kind)) {
        await send(connectionId, {
          id: message.id,
          type: 'protocol-error',
          error: 'pairing-rate-limited',
        })
        return
      }

      // Une seule demande à la fois : une nouvelle demande remplace la
      // précédente au lieu de laisser deux clés concurrentes.
      if (pendingPairingRef.current) {
        const previous = pendingPairingRef.current
        if (previous.connectionId === connectionId) {
          clearPairingTimer()
          pendingPairingRef.current = null
          setPendingPairing(null)
          setPairingError(null)
          // Répondre explicitement à l’ancienne tentative : sans cela,
          // l’extension attendait 120 s puis coupait la connexion de la
          // nouvelle tentative.
          await send(previous.connectionId, {
            id: previous.id,
            type: 'pair-rejected',
          })
        } else {
          rejectPairing('rejected')
        }
      }

      const pair = await createBridgeKeyPair()
      const pending: PendingPairing = {
        connectionId,
        id: message.id,
        code: await computeNativeBridgePairingCode(
          pair.publicKey,
          form.clientPublicKey,
          form.kind,
          form.recover,
        ),
        extensionPublicKey: form.clientPublicKey,
        extensionFingerprint: await bridgePublicKeyFingerprint(
          form.clientPublicKey,
        ),
        appFingerprint: await bridgePublicKeyFingerprint(pair.publicKey),
        ...(form.extensionId ? { extensionId: form.extensionId } : {}),
        ...(form.extensionName ? { extensionName: form.extensionName } : {}),
        appPrivateKey: pair.privateKey,
        appPublicKey: pair.publicKey,
        recover: form.recover,
        existingKey,
        kind: form.kind,
      }
      clearPairingTimer()
      pendingPairingRef.current = pending
      setPairingError(null)
      setPendingPairing(pending)
      await send(connectionId, {
        id: message.id,
        type: 'pair-pending',
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        code: pending.code,
        publicKey: pair.publicKey,
      })
      await focusWindow()
      pairingTimerRef.current = window.setTimeout(
        () => rejectPairing('expired'),
        BRIDGE_PAIRING_TTL_MS,
      )
    },
    [clearPairingTimer, loadSessionKey, rejectPairing, send],
  )

  const handlePayload = useCallback(
    async (
      kind: BridgeSessionKind,
      payload: BridgePlainMessage,
    ): Promise<unknown> => {
      // Cloisonnement par kind de session (sessionsRef, par connectionId) :
      // une session extension ne peut pas invoquer cli-*, une session CLI ne
      // peut pas invoquer le protocole extension (fill, save-*, passkey-*…).
      if (!cliKindAllows(kind, payload.type)) {
        return { type: 'protocol-error', error: 'kind-mismatch' }
      }
      // Requêtes du CLI sur le même canal chiffré (clé distincte, voir
      // loadKeyForKind) : logique bornée et journalisée dans bridgeCli.
      if (
        payload.type === 'cli-list' ||
        payload.type === 'cli-get' ||
        payload.type === 'cli-totp'
      ) {
        return handleCliBridgePayload(payload, {
          items: itemsRef.current,
          vaults: vaultsRef.current,
          recordActivity,
        })
      }
      switch (payload.type) {
        case 'search': {
          const query = typeof payload.query === 'string' ? payload.query : ''
          const kind =
            payload.kind === 'card' ||
            payload.kind === 'identity' ||
            payload.kind === 'custom'
              ? payload.kind
              : 'login'
          if (kind === 'custom') {
            const text = query.trim().toLowerCase()
            return {
              type: 'search-result',
              items: itemsRef.current
                .filter(
                  (item) =>
                    item.type === 'note' &&
                    !item.deletedAt &&
                    Boolean(item.templateId) &&
                    (!text || item.title.toLowerCase().includes(text)),
                )
                .slice(0, 50)
                .map((item) => {
                  const template = templatesRef.current.find(
                    (entry) => entry.id === item.templateId,
                  )
                  return {
                    id: item.id,
                    kind: 'custom',
                    title: item.title,
                    fieldCount: template
                      ? template.fields.filter((field) => field.fillable).length
                      : item.customFields.length,
                  }
                }),
            }
          }
          return {
            type: 'search-result',
            items:
              kind === 'card'
                ? searchCards(itemsRef.current, query)
                : kind === 'identity'
                  ? searchIdentities(itemsRef.current, query)
                  : searchLogins(itemsRef.current, query),
          }
        }
        case 'assess-host': {
          const host = typeof payload.host === 'string' ? payload.host : ''
          const url = typeof payload.url === 'string' ? payload.url : ''
          const username =
            typeof payload.username === 'string' ? payload.username : ''
          const mode = payload.mode === 'save' ? 'save' : 'fill'
          const itemId =
            typeof payload.itemId === 'string' ? payload.itemId : ''
          const item = itemId
            ? itemsRef.current.find(
                (candidate) => candidate.id === itemId && !candidate.deletedAt,
              )
            : undefined
          // Schéma et port comptent : la règle refuse HTTPS → HTTP et compare
          // le port quand l’élément en précise un.
          const normalizedHost =
            pageServiceFromUrl(url) ||
            pageServiceFromUrl(host) ||
            host.trim().toLowerCase()
          return {
            type: 'phishing-assessment',
            assessment: assessPhishingForItems(itemsRef.current, {
              host,
              url,
              username,
              mode,
              itemId,
              skipDomainSignals: Boolean(
                item &&
                  item.type === 'login' &&
                  normalizedHost &&
                  loginAllowsHost(item, normalizedHost),
              ),
            }),
          }
        }
        case 'phishing-choice': {
          const host = typeof payload.host === 'string' ? payload.host : ''
          const choice =
            payload.choice === 'continue' ? 'continue' : payload.choice === 'cancel' ? 'cancel' : ''
          const signals = Array.isArray(payload.signals)
            ? payload.signals
                .filter((entry): entry is string => typeof entry === 'string')
                .map((entry) => entry.slice(0, 40))
                .slice(0, 20)
            : []
          if (!host || !choice) {
            return { type: 'phishing-choice-result', ok: false, error: 'invalid' }
          }
          void recordActivity(
            'phishing-warning',
            `${choice}:${signals.join(',')}`,
            host,
          )
          return { type: 'phishing-choice-result', ok: true }
        }
        case 'fill': {
          const kind =
            payload.kind === 'card' ||
            payload.kind === 'identity' ||
            payload.kind === 'custom'
              ? payload.kind
              : 'login'
          if (kind === 'custom') {
            const item = itemsRef.current.find(
              (candidate) =>
                candidate.id === payload.itemId &&
                !candidate.deletedAt &&
                candidate.type === 'note' &&
                Boolean(candidate.templateId),
            )
            if (!item || item.type !== 'note') {
              return { type: 'credentials', credentials: null, error: 'not-found' }
            }
            const template = templatesRef.current.find(
              (entry) => entry.id === item.templateId,
            )
            const values = template
              ? template.fields
                  .filter((field) => field.fillable)
                  .map((field) => {
                    const value = item.customFields.find(
                      (entry) => entry.label === field.label,
                    )
                    return value ? { label: field.label, value: value.value } : null
                  })
                  .filter(
                    (entry): entry is { label: string; value: string } =>
                      entry !== null,
                  )
              : []
            return {
              type: 'credentials',
              credentials: { kind: 'custom', id: item.id, title: item.title, values },
            }
          }
          if (kind === 'card' || kind === 'identity') {
            const item = itemsRef.current.find(
              (candidate) =>
                candidate.id === payload.itemId && !candidate.deletedAt,
            )
            if (kind === 'card') {
              const card = item ? cardDetailsOf(item) : null
              if (!item || !card) {
                return {
                  type: 'credentials',
                  credentials: null,
                  error: 'not-found',
                }
              }
              const includeSensitive = payload.includeSensitive === true
              if (
                includeSensitive &&
                !(await confirmSensitiveFill(
                  'Remplir le code de sécurité de la carte',
                ))
              ) {
                return { type: 'credentials', credentials: null, error: 'cancelled' }
              }
              return {
                type: 'credentials',
                credentials: {
                  kind: 'card',
                  id: item.id,
                  title: item.title,
                  cardholder: card.cardholder,
                  number: card.number,
                  expiry: card.expiry,
                  cvc: includeSensitive ? card.cvc : '',
                  pin: includeSensitive ? card.pin : '',
                  brand: card.brand,
                },
              }
            }
            if (!item || item.type !== 'identity') {
              return { type: 'credentials', credentials: null, error: 'not-found' }
            }
            return {
              type: 'credentials',
              credentials: {
                kind: 'identity',
                id: item.id,
                title: item.title,
                fullName: identityFullName(item),
                firstName: item.firstName,
                lastName: item.lastName,
                email: item.email,
                phone: item.phone,
                address: item.address,
                city: item.city,
                postalCode: item.postalCode,
                country: item.country,
              },
            }
          }
          const item = itemsRef.current.find(
            (candidate) =>
              candidate.id === payload.itemId &&
              !candidate.deletedAt &&
              candidate.type === 'login',
          )
          if (!item || item.type !== 'login') {
            return { type: 'credentials', credentials: null, error: 'not-found' }
          }
          // Le service reçu peut être une origine (`http://hôte:port`) : il est
          // transmis tel quel à la règle de domaines.
          const host =
            typeof payload.host === 'string' ? payload.host.trim() : ''
          if (payload.allowMismatch !== true && !loginAllowsHost(item, host)) {
            return {
              type: 'credentials',
              credentials: null,
              error: 'domain-mismatch',
            }
          }
          let totp = ''
          if (item.totp && isTotpUri(item.totp)) {
            try {
              totp = await generateTotp(parseTotpUri(item.totp))
            } catch {
              totp = ''
            }
          }
          void recordActivity('extension-fill', item.title, host)
          const assoc = loginPasskeyAssociation(itemsRef.current, item)
          const method = signInMethodOf(item.customFields)
          return {
            type: 'credentials',
            credentials: {
              kind: 'login',
              id: item.id,
              title: item.title,
              username: item.username,
              password: item.password,
              totp,
              ...(assoc
                ? { hasPasskey: true, ...(assoc.priority ? { passkeyPriority: true } : {}) }
                : {}),
              ...(method ? { signInMethod: method } : {}),
            },
          }
        }
        case 'record-generated-password': {
          const password =
            typeof payload.password === 'string' ? payload.password : ''
          const host = typeof payload.host === 'string' ? payload.host : ''
          if (!password || password.length > 1024) {
            return { type: 'record-result', ok: false, error: 'invalid' }
          }
          try {
            await recordGeneratedPassword({ password, host })
            return { type: 'record-result', ok: true }
          } catch {
            return { type: 'record-result', ok: false, error: 'record-failed' }
          }
        }
        case 'save-card': {
          const number =
            typeof payload.number === 'string'
              ? payload.number.replace(/\s+/g, '').trim()
              : ''
          if (!number) {
            return { type: 'save-result', ok: false, error: 'invalid' }
          }
          const text = (value: unknown, max: number): string =>
            typeof value === 'string' ? value.trim().slice(0, max) : ''
          const expiry = text(payload.expiry, 20)
          const existing = itemsRef.current.find((candidate) => {
            if (candidate.deletedAt) return false
            const card = cardDetailsOf(candidate)
            return (
              card !== null &&
              card.number.replace(/\s+/g, '').slice(-4) === number.slice(-4) &&
              card.expiry.trim() === expiry
            )
          })
          try {
            if (existing) {
              if (existing.type === 'card') {
                await updateItem({
                  ...existing,
                  cardholder: text(payload.cardholder, 200) || existing.cardholder,
                  number,
                  expiry: expiry || existing.expiry,
                  cvc: text(payload.cvc, 8) || existing.cvc,
                  pin: text(payload.pin, 12) || existing.pin,
                  brand: text(payload.brand, 40) || existing.brand,
                })
              } else if (existing.type === 'bank-account') {
                await updateItem({
                  ...existing,
                  cardholder: text(payload.cardholder, 200) || existing.cardholder,
                  cardNumber: number,
                  cardExpiry: expiry || existing.cardExpiry,
                  cardCvc: text(payload.cvc, 8) || existing.cardCvc,
                  cardPin: text(payload.pin, 12) || existing.cardPin,
                  cardBrand: text(payload.brand, 40) || existing.cardBrand,
                })
              }
              return {
                type: 'save-result',
                ok: true,
                updated: true,
                itemId: existing.id,
              }
            }
            const vaultId = vaultsRef.current[0]?.id
            if (!vaultId) {
              return { type: 'save-result', ok: false, error: 'no-vault' }
            }
            const item = await addItem({
              ...emptyDraft('bank-account', vaultId),
              title:
                text(payload.title, 200) ||
                text(payload.brand, 40) ||
                'Compte et carte',
              type: 'bank-account',
              cardholder: text(payload.cardholder, 200),
              cardNumber: number,
              cardExpiry: expiry,
              cardCvc: text(payload.cvc, 8),
              cardPin: text(payload.pin, 12),
              cardBrand: text(payload.brand, 40),
            } as ItemDraft)
            return {
              type: 'save-result',
              ok: true,
              updated: false,
              itemId: item.id,
            }
          } catch {
            return { type: 'save-result', ok: false, error: 'save-failed' }
          }
        }
        case 'save-identity': {
          const text = (value: unknown, max: number): string =>
            typeof value === 'string' ? value.trim().slice(0, max) : ''
          const firstName = text(payload.firstName, 200)
          const lastName = text(payload.lastName, 200)
          const fullName = text(payload.fullName, 400)
          const email = text(payload.email, 500)
          const name = [firstName, lastName].filter(Boolean).join(' ').trim() || fullName
          if (!name && !email) {
            return { type: 'save-result', ok: false, error: 'invalid' }
          }
          const existing = itemsRef.current.find(
            (candidate): candidate is IdentityItem =>
              candidate.type === 'identity' &&
              !candidate.deletedAt &&
              ((Boolean(email) &&
                candidate.email.trim().toLowerCase() === email.toLowerCase()) ||
                (Boolean(name) && identityFullName(candidate) === name)),
          )
          try {
            if (existing) {
              await updateItem({
                ...existing,
                firstName: firstName || existing.firstName,
                lastName: lastName || existing.lastName,
                email: email || existing.email,
                phone: text(payload.phone, 100) || existing.phone,
                address: text(payload.address, 500) || existing.address,
                city: text(payload.city, 200) || existing.city,
                postalCode: text(payload.postalCode, 40) || existing.postalCode,
                country: text(payload.country, 200) || existing.country,
              })
              return {
                type: 'save-result',
                ok: true,
                updated: true,
                itemId: existing.id,
              }
            }
            const vaultId = vaultsRef.current[0]?.id
            if (!vaultId) {
              return { type: 'save-result', ok: false, error: 'no-vault' }
            }
            const item = await addItem({
              ...emptyDraft('identity', vaultId),
              title: text(payload.title, 200) || name || email || 'Identité',
              type: 'identity',
              firstName,
              lastName,
              email,
              phone: text(payload.phone, 100),
              address: text(payload.address, 500),
              city: text(payload.city, 200),
              postalCode: text(payload.postalCode, 40),
              country: text(payload.country, 200),
              birthDate: '',
              passportExpiry: '',
              idCardExpiry: '',
              licenseExpiry: '',
            })
            return {
              type: 'save-result',
              ok: true,
              updated: false,
              itemId: item.id,
            }
          } catch {
            return { type: 'save-result', ok: false, error: 'save-failed' }
          }
        }
        case 'check-login': {
          const host =
            typeof payload.host === 'string' ? payload.host.trim() : ''
          const username =
            typeof payload.username === 'string' ? payload.username.trim() : ''
          const password =
            typeof payload.password === 'string' ? payload.password : ''
          if (!host) return { type: 'login-state', state: 'missing' }
          const existing = itemsRef.current.filter(
            (candidate): candidate is LoginItem =>
              candidate.type === 'login' &&
              !candidate.deletedAt &&
              candidate.username.trim().toLowerCase() === username.toLowerCase() &&
              loginAllowsHost(candidate, host),
          )
          return {
            type: 'login-state',
            state:
              existing.length === 0
                ? 'missing'
                : existing.some((item) => item.password === password)
                  ? 'same'
                  : 'different',
          }
        }
        case 'save-login': {
          const service =
            typeof payload.host === 'string' ? payload.host.trim() : ''
          const host = hostFromUrl(service) || service.toLowerCase()
          const username =
            typeof payload.username === 'string' ? payload.username.trim() : ''
          const password =
            typeof payload.password === 'string' ? payload.password : ''
          if (!host || !password) {
            return { type: 'save-result', ok: false, error: 'domain-mismatch' }
          }
          const assessment = assessPhishingForItems(itemsRef.current, {
            host,
            url: service,
            username,
            mode: 'save',
          })
          if (
            assessment.signals.length > 0 &&
            payload.overridePhishing !== true
          ) {
            return {
              type: 'save-result',
              ok: false,
              error: 'phishing-warning',
            }
          }
          const existing = itemsRef.current.find(
            (candidate): candidate is LoginItem =>
              candidate.type === 'login' &&
              !candidate.deletedAt &&
              candidate.username.trim().toLowerCase() === username.toLowerCase() &&
              loginAllowsHost(candidate, service),
          )
          try {
            if (existing) {
              await updateItem({
                ...existing,
                password,
                urls:
                  existing.urls.filter(Boolean).length > 0
                    ? existing.urls
                    : [loginUrlForService(service)],
              })
              return {
                type: 'save-result',
                ok: true,
                updated: true,
                itemId: existing.id,
              }
            }
            const vaultId = vaultsRef.current[0]?.id
            if (!vaultId) {
              return { type: 'save-result', ok: false, error: 'no-vault' }
            }
            const item = await addItem({
              ...emptyDraft('login', vaultId),
              title:
                typeof payload.title === 'string' && payload.title.trim()
                  ? payload.title.trim().slice(0, 200)
                  : host,
              username,
              password,
              urls: [loginUrlForService(service)],
              type: 'login',
              totp: '',
            })
            return {
              type: 'save-result',
              ok: true,
              updated: false,
              itemId: item.id,
            }
          } catch {
            return { type: 'save-result', ok: false, error: 'save-failed' }
          }
        }
        case 'passkey-create': {
          const rpId =
            typeof payload.rpId === 'string'
              ? payload.rpId.trim().toLowerCase()
              : ''
          const origin =
            typeof payload.origin === 'string' ? payload.origin : ''
          const challenge =
            typeof payload.challenge === 'string' ? payload.challenge : ''
          const userName =
            typeof payload.userName === 'string'
              ? payload.userName.slice(0, 500)
              : ''
          if (!rpId || !origin || !challenge) {
            return {
              type: 'passkey-create-result',
              ok: false,
              error: 'invalid',
            }
          }
          const excludeCredentials = Array.isArray(payload.excludeCredentials)
            ? payload.excludeCredentials
                .filter((value): value is string => typeof value === 'string')
                .slice(0, 50)
            : []
          try {
            const result = await createPasskeyInVault(
              {
                items: itemsRef.current,
                vaults: vaultsRef.current,
                addItem,
              },
              {
                rpId,
                origin,
                challenge,
                userName,
                userHandle:
                  typeof payload.userHandle === 'string'
                    ? payload.userHandle
                    : undefined,
                excludeCredentials,
              },
            )
            return {
              type: 'passkey-create-result',
              ok: true,
              result: toExtensionCreateResult(result),
            }
          } catch {
            return {
              type: 'passkey-create-result',
              ok: false,
              error: 'passkey-failed',
            }
          }
        }
        case 'passkey-get': {
          const rpId =
            typeof payload.rpId === 'string'
              ? payload.rpId.trim().toLowerCase()
              : ''
          const origin =
            typeof payload.origin === 'string' ? payload.origin : ''
          const challenge =
            typeof payload.challenge === 'string' ? payload.challenge : ''
          if (!rpId || !origin || !challenge) {
            return {
              type: 'passkey-get-result',
              ok: false,
              error: 'invalid',
            }
          }
          const allowCredentials = Array.isArray(payload.allowCredentials)
            ? payload.allowCredentials
                .filter((value): value is string => typeof value === 'string')
                .slice(0, 50)
            : []
          try {
            const result = await getPasskeyAssertion(itemsRef.current, {
              rpId,
              origin,
              challenge,
              allowCredentials,
            })
            return {
              type: 'passkey-get-result',
              ok: true,
              result: result ? toExtensionGetResult(result) : null,
            }
          } catch {
            return {
              type: 'passkey-get-result',
              ok: false,
              error: 'passkey-failed',
            }
          }
        }
        case 'status':
          return {
            type: 'status',
            unlocked: statusRef.current === 'unlocked',
            paired: Boolean(await loadSessionKey()),
            extensionVersion: await managedExtensionVersion(),
          }
        default:
          return { type: 'protocol-error', error: 'unknown-type' }
      }
    },
    [
      addItem,
      loadSessionKey,
      managedExtensionVersion,
      recordActivity,
      recordGeneratedPassword,
      updateItem,
    ],
  )

  const handleEncrypted = useCallback(
    async (connectionId: number, envelope: BridgeEncryptedEnvelope) => {
      const session = sessionsRef.current.get(connectionId)
      if (!session) {
        await send(connectionId, {
          id: envelope.id,
          type: 'protocol-error',
          error: 'no-hello',
        })
        return
      }
      const key = session.key ?? (await loadKeyForKind(session.kind))
      session.key = key
      if (!key) {
        await send(connectionId, {
          id: envelope.id,
          type: 'protocol-error',
          error: 'unpaired',
        })
        return
      }
      if (envelope.session !== session.session) {
        await send(connectionId, {
          id: envelope.id,
          type: 'protocol-error',
          error: 'stale-session',
        })
        return
      }
      if (envelope.counter <= session.extCounter) {
        await send(connectionId, {
          id: envelope.id,
          type: 'protocol-error',
          error: 'replay',
        })
        return
      }

      let payload: BridgePlainMessage
      try {
        const decoded = await decryptBridgePayload(
          key,
          envelope.session,
          envelope.counter,
          'extension-to-app',
          envelope,
        )
        if (!decoded || typeof decoded !== 'object') {
          throw new Error('charge utile invalide')
        }
        payload = decoded as BridgePlainMessage
      } catch {
        await send(connectionId, {
          id: envelope.id,
          type: 'protocol-error',
          error: 'decrypt',
        })
        return
      }
      session.extCounter = envelope.counter

      // Chaque opération réelle de l’extension repousse le verrouillage
      // automatique. Les recherches de badge en arrière-plan sont exclues.
      if (!(payload.type === 'search' && payload.touch === false)) {
        window.dispatchEvent(new Event('coffre:activity'))
      }

      const response =
        statusRef.current === 'unlocked'
          ? await handlePayload(session.kind, payload)
          : { type: 'protocol-error', error: 'locked' }
      session.appCounter += 1
      try {
        const encrypted = await encryptBridgePayload(
          key,
          envelope.session,
          session.appCounter,
          'app-to-extension',
          response,
        )
        await send(connectionId, {
          id: envelope.id,
          type: 'enc',
          session: envelope.session,
          counter: session.appCounter,
          ...encrypted,
        })
      } catch {
        await send(connectionId, {
          id: envelope.id,
          type: 'protocol-error',
          error: 'encrypt',
        })
      }
    },
    [handlePayload, loadKeyForKind, send],
  )

  const handleFrame = useCallback(
    async (connectionId: number, data: Uint8Array) => {
      let message: Record<string, unknown>
      try {
        message = JSON.parse(decoder.decode(data)) as Record<string, unknown>
      } catch {
        return
      }
      if (typeof message.id !== 'string' || typeof message.type !== 'string') return

      if (message.type === 'hello') {
        const kind: 'extension' | 'cli' =
          message.client === 'cli' ? 'cli' : 'extension'
        const key = await loadKeyForKind(kind)
        // Tolérance hello bornée (P19, D3/D6, une release) : une version
        // absente ou entière < 3 (2.5 refusé) n’est tolérée que pour établir/rafraîchir le canal
        // chiffré d’une session DÉJÀ appairée (clé stockée présente) ; la
        // possession sera prouvée par le déchiffrement AES-GCM qui suit,
        // aucun secret ne part avant. Version > 3 refusée partout ; sans
        // clé stockée, absent/< 3 = refus explicite (aucun nouvel
        // appairage v2 ne peut démarrer par un hello toléré).
        const version = message.protocolVersion
        const legacyHello =
          version === undefined ||
          (typeof version === 'number' &&
            Number.isInteger(version) &&
            version < BRIDGE_PROTOCOL_VERSION)
        const versionAccepted =
          version === BRIDGE_PROTOCOL_VERSION ||
          (legacyHello && Boolean(key))
        if (!versionAccepted) {
          sessionsRef.current.delete(connectionId)
          await send(connectionId, {
            id: message.id,
            type: 'protocol-error',
            error: 'pairing-version',
          })
          return
        }
        const session = bridgeRandomId()
        sessionsRef.current.set(connectionId, {
          session,
          key,
          extCounter: 0,
          appCounter: 0,
          kind,
        })
        await send(connectionId, {
          id: message.id,
          type: 'hello',
          protocolVersion: BRIDGE_PROTOCOL_VERSION,
          session,
          paired: Boolean(key),
          unlocked: statusRef.current === 'unlocked',
          client: kind,
        })
        return
      }

      if (message.type === 'unlock-request' || message.type === 'focus') {
        await focusWindow()
        if (
          message.type === 'unlock-request' &&
          statusRef.current !== 'unlocked' &&
          biometricsRef.current &&
          Boolean(await loadSessionKey())
        ) {
          try {
            await unlockWithBiometrics()
          } catch {
            // Touch ID annulé ou indisponible : la fenêtre de déverrouillage
            // reste au premier plan et l’utilisateur garde la main.
          }
        }
        await send(connectionId, { id: message.id, type: 'focused' })
        return
      }

      if (message.type === 'status') {
        const kind = sessionsRef.current.get(connectionId)?.kind ?? 'extension'
        const key = await loadKeyForKind(kind)
        await send(connectionId, {
          id: message.id,
          type: 'status',
          unlocked: statusRef.current === 'unlocked',
          paired: Boolean(key),
          // Version de l’extension présente sur le disque : l’extension se
          // recharge d’elle-même si elle est plus ancienne.
          extensionVersion: await managedExtensionVersion(),
        })
        return
      }

      if (message.type === 'pair-begin') {
        await handlePairBegin(connectionId, message as unknown as BridgePairBegin)
        return
      }

      if (isEncryptedEnvelope(message)) {
        await handleEncrypted(connectionId, message)
      }
    },
    [
      handleEncrypted,
      handlePairBegin,
      loadKeyForKind,
      loadSessionKey,
      managedExtensionVersion,
      send,
      unlockWithBiometrics,
    ],
  )

  // La référence garde l’écouteur stable : le recréer à chaque changement
  // d’éléments laissait une fenêtre pendant laquelle une fermeture de
  // connexion pouvait être manquée.
  const handleFrameRef = useRef(handleFrame)
  useEffect(() => {
    handleFrameRef.current = handleFrame
  }, [handleFrame])

  useEffect(() => {
    if (!isTauriRuntime() || isMobileRuntime()) return
    let disposed = false
    let unlistenMessage: (() => void) | undefined
    let unlistenClosed: (() => void) | undefined

    void (async () => {
      unlistenMessage = await listen<BridgeFrameEvent>(
        'coffre:bridge-message',
        (event) => {
          if (disposed) return
          const data = new Uint8Array(event.payload.data)
          void handleFrameRef.current(event.payload.connectionId, data)
        },
      )
      unlistenClosed = await listen<{ connectionId: number }>(
        'coffre:bridge-closed',
        (event) => {
          sessionsRef.current.delete(event.payload.connectionId)
          const pending = pendingPairingRef.current
          if (pending?.connectionId === event.payload.connectionId) {
            rejectPairing('rejected')
          }
        },
      )
      await loadSessionKey()
    })()

    return () => {
      disposed = true
      unlistenMessage?.()
      unlistenClosed?.()
    }
  }, [loadSessionKey, rejectPairing])

  useEffect(() => {
    if (status !== 'unlocked' && pendingPairingRef.current) {
      rejectPairing('rejected')
    }
  }, [rejectPairing, status])

  useEffect(() => () => clearPairingTimer(), [clearPairingTimer])

  useEffect(() => {
    const forget = () => {
      sessionKeyRef.current = null
      cliSessionKeyRef.current = null
      sessionsRef.current.clear()
      if (pendingPairingRef.current) rejectPairing('rejected')
      void forgetBridgeKeys()
    }
    window.addEventListener(BRIDGE_FORGET_EVENT, forget)
    return () => window.removeEventListener(BRIDGE_FORGET_EVENT, forget)
  }, [forgetBridgeKeys, rejectPairing])

  if (!pendingPairing) return null

  return (
    <Modal
      title={tt(
        pendingPairing.recover
          ? 'Restaurer l’appairage existant'
          : pendingPairing.kind === 'cli'
            ? 'Associer le CLI Coffre'
            : 'Associer l’extension navigateur',
      )}
      description={tt(
        pendingPairing.recover
          ? 'L’extension a perdu sa copie de la clé d’appairage. La clé existante lui sera renvoyée chiffrée ; les autres contextes déjà associés ne sont pas invalidés.'
          : pendingPairing.kind === 'cli'
            ? 'Le CLI Coffre demande à se connecter à ce coffre.'
            : 'Une extension demande à se connecter à ce coffre.',
      )}
      size="sm"
      onClose={() => {
        if (!pairingBusy) rejectPairing('rejected')
      }}
      footer={
        <>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => rejectPairing('rejected')}
            disabled={pairingBusy}
          >
            Refuser
          </button>
          <button
            type="button"
            className="button button--primary"
            onClick={() => void acceptPairing()}
            disabled={pairingBusy}
          >
            {pairingBusy
              ? pendingPairing.recover
                ? 'Restauration…'
                : 'Association…'
              : pendingPairing.recover
                ? 'Restaurer'
                : pendingPairing.kind === 'cli'
                  ? 'Autoriser le CLI'
                  : 'Autoriser l’extension'}
          </button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: '14px', justifyItems: 'center' }}>
        {pendingPairing.kind === 'cli' ? (
          <p>
            {tt(
              'Vérifiez que le code et les deux empreintes affichés dans le terminal sont identiques à ceux-ci, puis autorisez l’accès. Comparer le seul code ne suffit pas. Le CLI pourra lister les éléments et révéler le champ demandé d’un élément uniquement lorsque ce coffre est déverrouillé ; chaque révélation est journalisée. Il ne reçoit jamais le mot de passe maître.',
            )}
          </p>
        ) : (
          <p>
            {tt(
              'Vérifiez que le code et les deux empreintes affichés dans l’extension sont identiques à ceux-ci, puis autorisez l’accès. Comparer le seul code ne suffit pas. L’extension pourra demander des identifiants uniquement lorsque ce coffre est déverrouillé.',
            )}
          </p>
        )}
        <strong
          className="mono"
          style={{
            fontSize: '34px',
            letterSpacing: '0.28em',
            paddingLeft: '0.28em',
          }}
          aria-label={`Code d’appairage ${pendingPairing.code}`}
        >
          {pendingPairing.code}
        </strong>
        <p className="field__hint">
          {tt('Empreinte de l’application')}:{' '}
          <span className="mono">{pendingPairing.appFingerprint}</span>
        </p>
        <p className="field__hint">
          {tt(
            pendingPairing.kind === 'cli'
              ? 'Empreinte du CLI'
              : 'Empreinte de l’extension',
          )}
          :{' '}
          <span className="mono">{pendingPairing.extensionFingerprint}</span>
        </p>
        {(pendingPairing.extensionId || pendingPairing.extensionName) && (
          <p className="field__hint">
            {tt(
              'Extension déclarée (indicatif seulement, non authentifié)',
            )}
            :{' '}
            {[pendingPairing.extensionName, pendingPairing.extensionId]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        {pairingError && <p className="form-error">{pairingError}</p>}
      </div>
    </Modal>
  )
}
