import type {
  ExtensionAutofillKind,
  ExtensionAutofillSummary,
  ExtensionCardSaveInput,
  ExtensionCredentials,
  ExtensionFillValues,
  ExtensionIdentitySaveInput,
  ExtensionLoginSummary,
  ExtensionPasskeyCreateInput,
  ExtensionPasskeyCreateResult,
  ExtensionPasskeyGetInput,
  ExtensionPasskeyGetResult,
} from '../src/lib/extensionProtocol'
import {
  EXTENSION_BRIDGE_VERSION,
  hostFromUrl,
  hostMatches,
  pageServiceFromUrl,
} from '../src/lib/extensionProtocol'
import {
  bridgePublicKeyFingerprint,
  bridgeRandomId,
  createBridgeKeyPair,
  deriveBridgeSessionKey,
} from '../src/lib/bridgeProtocol'
import {
  WEB_PAIRING_TTL_MS,
  computeWebPairingCode,
  verifyWebProof,
  type WebProofEnvelope,
} from '../src/lib/webBridgeProtocol'
import {
  forgetWebBridge,
  loadWebBridgeEntry,
  storeWebBridgeEntry,
} from './webBridge'
import {
  autofillOnLoadBlocked,
  selectAutofillLogin,
} from '../src/lib/extensionAutofill'
import type {
  PhishingAssessment,
  PhishingQuery,
} from '../src/lib/phishing'
import {
  DEFAULT_PASSWORD_OPTIONS,
  generatePassword,
} from '../src/lib/password'
import { isValidRpId } from '../src/lib/passkeys'
import {
  ensurePublicSuffixListLoaded,
  loadPublicSuffixList,
} from '../src/lib/publicSuffixList'
import { badgeText } from './badge'
import { chooseChangePasswordTarget } from './changePassword'
import {
  matchingLoginSummaries,
  totpLoginSummary,
} from './commandHelpers'
import {
  buildContextMenuModel,
  type ContextMenuEntry,
} from './contextMenuModel'
import { t } from './i18n'
import {
  loadSettings,
  saveSettings,
  usesNativeBridge,
} from './settings'
import { isSiteExcluded, siteKey } from './siteExclusions'
import { submitLoginForm } from './loginSubmit'
import { saveBannerView } from './saveBannerState'
import {
  PendingSaveStore,
  RecentSelectionStore,
  type SessionStorageArea,
  type StoredPendingSave,
} from './sessionState'
import {
  nativeAssessHost,
  nativeCheckLogin,
  nativeFill,
  nativeFocus,
  nativePair,
  nativePasskeyCreate,
  nativePasskeyGet,
  nativeRecordGeneratedPassword,
  nativeRecordPhishingChoice,
  nativeSaveCard,
  nativeSaveIdentity,
  nativeSaveLogin,
  nativeSearch,
  nativeStatus,
  nativeUnlock,
  nativeOpen,
  type BridgeStorageReport,
} from './nativeBridge'

/** Firefox expose `browser` (promesses) ; Chrome expose `chrome`. */
const api = (globalThis as unknown as { browser?: typeof chrome }).browser ?? chrome

// P22 : le service worker charge le chunk de la Public Suffix List complète
// dès son démarrage (contexte ESM, chunk dynamique permis) — comme le
// popup et la page d'options. Les validations RP-ID et la normalisation
// des clés d'exclusion persistées attendent ce chargement via
// ensurePublicSuffixListLoaded et échouent fermées en cas d'échec. Le
// content script, lui, reste en permanence sur le repli réduit (fichier
// IIFE unique de Manifest V3) pour ses décisions locales, revérifiées ici
// avec la liste complète avant toute libération de secret.
void loadPublicSuffixList()

const DEFAULT_APP_URL = 'http://localhost:1420'
const APP_URL_KEY = 'appUrl'

/**
 * Service transmis à l’application pour la règle de domaines : l’origine de la
 * page (`schéma://hôte[:port]`) quand l’URL est connue et correspond à l’hôte,
 * sinon l’hôte seul. Sans schéma ni port, un élément `http://hôte:8080` ne
 * correspondrait jamais, et le refus HTTPS → HTTP serait sans effet.
 */
function serviceFor(host: string, url: string | undefined): string {
  const origin = url ? pageServiceFromUrl(url) : ''
  return origin && hostFromUrl(origin) === host ? origin : host
}

/**
 * `storage.session` est le seul stockage partagé qui accepte un secret en
 * transit : il reste en mémoire et disparaît à la fermeture du navigateur.
 * Un repli mémoire couvre les navigateurs qui ne l’exposent pas encore.
 */
class MemorySessionArea implements SessionStorageArea {
  private values = new Map<string, unknown>()

  async get(keys?: string | string[] | null): Promise<Record<string, unknown>> {
    if (keys === null || keys === undefined) {
      return Object.fromEntries(this.values)
    }
    const wanted = Array.isArray(keys) ? keys : [keys]
    return Object.fromEntries(
      wanted
        .filter((key) => this.values.has(key))
        .map((key) => [key, this.values.get(key)]),
    )
  }

  async set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) this.values.set(key, value)
  }

  async remove(keys: string | string[]): Promise<void> {
    for (const key of Array.isArray(keys) ? keys : [keys]) this.values.delete(key)
  }
}

function sessionStorageArea(): SessionStorageArea {
  try {
    const session = api.storage.session as SessionStorageArea | undefined
    if (session) return session
  } catch {
    // Firefox avant 115 ou navigateur sans stockage de session.
  }
  return new MemorySessionArea()
}

async function prepareSessionStorage(): Promise<void> {
  try {
    const session = api.storage.session as
      | (SessionStorageArea & {
          setAccessLevel?: (value: {
            accessLevel: 'TRUSTED_CONTEXTS' | 'TRUSTED_AND_UNTRUSTED_CONTEXTS'
          }) => Promise<void>
        })
      | undefined
    await session?.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })
  } catch {
    // Firefox expose storage.session sans setAccessLevel : l’accès reste
    // limité aux pages d’extension par le manifeste.
  }
}

const sessionReady = prepareSessionStorage()
const sessionStorage = sessionStorageArea()
const pendingSaveStore = new PendingSaveStore(
  sessionStorage,
  Date.now,
  sessionReady,
)
const recentSelectionStore = new RecentSelectionStore(
  sessionStorage,
  Date.now,
  sessionReady,
)

/**
 * A09 — identifiant de première étape, en attente de la seconde.
 *
 * Quand un site demande d'abord l'identifiant puis le mot de passe sur
 * l'écran suivant, l'identifiant (saisi ou rempli par Coffre) est conservé
 * ici le temps d'aller à l'écran suivant : storage.session uniquement,
 * par onglet et par site, cinq minutes au plus, jamais avec un mot de
 * passe. Il sert à réunir identifiant et mot de passe en un seul compte à
 * l'enregistrement. L'état survit à l'arrêt du service worker, disparaît à
 * la fermeture du navigateur, à la fermeture de l'onglet (purge réelle,
 * tabs.onRemoved) et — paresseusement, à la prochaine lecture de statut
 * verrouillé, le TTL de cinq minutes faisant borne — au verrouillage.
 */
const FIRST_STEP_USERNAMES_STORAGE_KEY = 'coffre.firstStepUsernames.v1'
const FIRST_STEP_USERNAME_TTL_MS = 5 * 60_000
const MAX_FIRST_STEP_USERNAMES = 20

interface StoredFirstStepUsername {
  tabId: number
  host: string
  username: string
  itemId?: string
  expiresAt: number
}

let firstStepQueue: Promise<unknown> = Promise.resolve()

function queueFirstStep<T>(operation: () => Promise<T>): Promise<T> {
  const run = firstStepQueue.then(operation, operation)
  firstStepQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function readFirstStepUsername(value: unknown): StoredFirstStepUsername | null {
  if (!isRecord(value)) return null
  const tabId = value.tabId
  const expiresAt = value.expiresAt
  if (
    !Number.isInteger(tabId) ||
    (tabId as number) < 0 ||
    !Number.isInteger(expiresAt) ||
    typeof value.host !== 'string' ||
    typeof value.username !== 'string' ||
    !value.host ||
    !value.username
  ) {
    return null
  }
  return {
    tabId: tabId as number,
    host: value.host.slice(0, 253),
    username: value.username.slice(0, 500),
    itemId:
      typeof value.itemId === 'string' ? value.itemId.slice(0, 128) : undefined,
    expiresAt: expiresAt as number,
  }
}

async function writeFirstStepUsernames(
  entries: StoredFirstStepUsername[],
): Promise<void> {
  const now = Date.now()
  const alive = entries
    .filter((entry) => entry.expiresAt > now)
    .sort((left, right) => left.expiresAt - right.expiresAt)
    .slice(-MAX_FIRST_STEP_USERNAMES)
  if (alive.length === 0) {
    await sessionStorage.remove(FIRST_STEP_USERNAMES_STORAGE_KEY)
    return
  }
  await sessionStorage.set({ [FIRST_STEP_USERNAMES_STORAGE_KEY]: alive })
}

async function readFirstStepUsernames(): Promise<StoredFirstStepUsername[]> {
  await sessionReady
  const stored = await sessionStorage.get(FIRST_STEP_USERNAMES_STORAGE_KEY)
  const raw = stored[FIRST_STEP_USERNAMES_STORAGE_KEY]
  const entries = (Array.isArray(raw) ? raw : [])
    .map(readFirstStepUsername)
    .filter((entry): entry is StoredFirstStepUsername => entry !== null)
    .filter((entry) => entry.expiresAt > Date.now())
  return entries
}

function stashFirstStepUsername(
  tabId: number,
  host: string,
  username: string,
  itemId?: string,
): Promise<void> {
  const cleanUsername = username.trim().slice(0, 500)
  const cleanHost = host.trim().slice(0, 253)
  if (!Number.isInteger(tabId) || tabId < 0 || !cleanHost || !cleanUsername) {
    return Promise.resolve()
  }
  return queueFirstStep(async () => {
    const entries = (await readFirstStepUsernames()).filter(
      (entry) => !(entry.tabId === tabId && entry.host === cleanHost),
    )
    entries.push({
      tabId,
      host: cleanHost,
      username: cleanUsername,
      itemId: itemId?.slice(0, 128),
      expiresAt: Date.now() + FIRST_STEP_USERNAME_TTL_MS,
    })
    await writeFirstStepUsernames(entries)
  })
}

/** Retire et rend l'identifiant mémorisé pour cet onglet et ce site. */
function consumeFirstStepUsername(
  tabId: number,
  host: string,
): Promise<string | null> {
  return queueFirstStep(async () => {
    const entries = await readFirstStepUsernames()
    const index = entries.findIndex(
      (entry) =>
        entry.tabId === tabId &&
        (entry.host === host || hostMatches(entry.host, host)),
    )
    if (index < 0) return null
    const [found] = entries.splice(index, 1)
    await writeFirstStepUsernames(entries)
    return found.username
  })
}

function clearFirstStepUsernames(): Promise<void> {
  return queueFirstStep(async () => {
    await sessionReady
    await sessionStorage.remove(FIRST_STEP_USERNAMES_STORAGE_KEY)
  })
}

function removeFirstStepUsernamesForTab(tabId: number): Promise<void> {
  return queueFirstStep(async () => {
    const entries = (await readFirstStepUsernames()).filter(
      (entry) => entry.tabId !== tabId,
    )
    await writeFirstStepUsernames(entries)
  })
}

interface ExtensionMessage {
  type?: string
  query?: string
  itemId?: string
  tabId?: number
  frameId?: number
  host?: string
  username?: string
  password?: string
  url?: string
  appUrl?: string
  command?: string
  menuItemId?: string
  excluded?: boolean
  kind?: string
  formKind?: string
  includeSensitive?: boolean
  overridePhishing?: boolean
  card?: Record<string, unknown>
  identity?: Record<string, unknown>
  requestId?: string
  offerId?: string
  payload?: unknown
  decision?: string
  signals?: string[]
  choice?: string
  token?: string
  topHost?: string
  mode?: string
  /** Étape de connexion déclarée par le content script (A09). */
  step?: string
  missingUsername?: boolean
  /** Preuve de visibilité de la surface intégrée (P16). */
  proofId?: string
  confirmed?: boolean
  surface?: string
  purpose?: string
  shownAt?: number
}

interface AppStatus {
  appOpen: boolean
  unlocked: boolean
  paired?: boolean
  /** Diagnostic : Coffre desktop possède une clé d’appairage. */
  desktopPaired?: boolean
  /** Diagnostic : l’extension possède sa copie de la clé. */
  extensionKey?: boolean
  storage?: BridgeStorageReport
  hostAccess?: boolean
  siteAccess?: boolean
  mode?: 'native' | 'tab'
  tabId?: number
  appUrl: string
  /** Mode onglet : passerelle v<3 détectée, refus explicite (P20). */
  webOutdated?: boolean
  /** Mode onglet : application présente mais aucun appairage Web (P20). */
  webPairingRequired?: boolean
}

async function getAppUrl(): Promise<string> {
  const stored = await api.storage.local.get(APP_URL_KEY)
  const value = stored[APP_URL_KEY]
  const url = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_APP_URL
  return url.replace(/\/+$/, '')
}

async function findAppTab(appUrl: string): Promise<chrome.tabs.Tab | undefined> {
  // Le filtre `url` s’appuie sur la permission d’hôte de l’application, ce qui
  // évite d’accorder la permission `tabs` (accès aux URL de tous les onglets).
  const tabs = await api.tabs.query({ url: [`${appUrl}/*`] })
  return tabs[0]
}

interface TabBridgeProbe {
  version: number
  webPair: boolean
}

async function probeTabBridge(tabId: number): Promise<TabBridgeProbe | null> {
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              version?: number
              webPairBegin?: unknown
              proveChallenge?: unknown
            }
          }
        ).__coffreExtension
        if (!bridge) return null
        return {
          version: typeof bridge.version === 'number' ? bridge.version : 0,
          webPair:
            typeof bridge.webPairBegin === 'function' &&
            typeof bridge.proveChallenge === 'function',
        }
      },
    })
    const probe = result?.result as TabBridgeProbe | null | undefined
    return probe && typeof probe.version === 'number' ? probe : null
  } catch {
    return null
  }
}

/**
 * Preuve fraîche exigée avant chaque opération sensible du mode onglet
 * (P20) : défi aléatoire à usage unique, réponse de l’application chiffrée
 * sous la clé de session appairée à l’origine configurée. Sans appairage
 * valide, l’appelant refuse et le service worker n’envoie ni ne reçoit
 * aucun secret via l’onglet. Une clé indéchiffrable (appairage remplacé
 * côté application) est oubliée : un ré-appairage sera redemandé.
 */
async function proveTabAccess(
  tabId: number,
  method: string,
): Promise<{ error?: string }> {
  const origin = await getAppUrl()
  const entry = await loadWebBridgeEntry(origin)
  if (!entry) return { error: 'needs-pairing' }
  const challenge = bridgeRandomId() + bridgeRandomId()
  let envelope: WebProofEnvelope | null | undefined
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: (value: { challenge: string; method: string }) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              proveChallenge?: (
                challenge: string,
                method: string,
              ) => Promise<WebProofEnvelope | null>
            }
          }
        ).__coffreExtension
        return bridge?.proveChallenge
          ? bridge.proveChallenge(value.challenge, value.method)
          : null
      },
      args: [{ challenge, method }],
    })
    envelope = result?.result as WebProofEnvelope | null | undefined
  } catch {
    return { error: 'needs-pairing' }
  }
  if (
    !envelope ||
    typeof envelope.iv !== 'string' ||
    typeof envelope.data !== 'string'
  ) {
    return { error: 'needs-pairing' }
  }
  const verdict = await verifyWebProof(entry.key, envelope, challenge, method)
  if (verdict === 'ok') return {}
  if (verdict === 'undecryptable') {
    await forgetWebBridge().catch(() => undefined)
  }
  return { error: 'needs-pairing' }
}

async function readTabStatus(): Promise<AppStatus> {
  const appUrl = await getAppUrl()
  const tab = await findAppTab(appUrl)
  if (!tab?.id) return { appOpen: false, unlocked: false, appUrl, mode: 'tab', paired: false }

  const probe = await probeTabBridge(tab.id)
  if (!probe) {
    // Pas de passerelle : application fermée ou coffre verrouillé (elle
    // disparaît au verrouillage, comme avant).
    const entry = await loadWebBridgeEntry(appUrl)
    return {
      appOpen: true,
      unlocked: false,
      tabId: tab.id,
      appUrl,
      mode: 'tab',
      paired: Boolean(entry),
    }
  }
  if (probe.version !== EXTENSION_BRIDGE_VERSION || !probe.webPair) {
    // Application Web antérieure à l’appairage (v2) : refus explicite, aucun
    // repli « version > 0 » (P20).
    return {
      appOpen: true,
      unlocked: false,
      tabId: tab.id,
      appUrl,
      mode: 'tab',
      paired: false,
      webOutdated: true,
    }
  }
  const entry = await loadWebBridgeEntry(appUrl)
  if (!entry) {
    return {
      appOpen: true,
      unlocked: false,
      tabId: tab.id,
      appUrl,
      mode: 'tab',
      paired: false,
      webPairingRequired: true,
    }
  }
  // Statut prouvé (P20) : la seule présence d'une entrée appairée ne suffit
  // pas à annoncer « déverrouillé » — l'onglet doit répondre à un défi frais
  // (méthode `status`, à usage unique comme les autres, consommée par
  // proveTabAccess). Sans entrée, aucune preuve n'est tentée : la lecture
  // fréquente du statut par la popup reste légère et ne déclenche aucun
  // appairage. Entrée présente mais preuve impossible : appairé mais
  // verrouillé ; si la clé est indéchiffrable, proveTabAccess oublie
  // l'entrée et le statut suivant exigera un ré-appairage.
  const proof = await proveTabAccess(tab.id, 'status')
  return {
    appOpen: true,
    unlocked: !proof.error,
    tabId: tab.id,
    appUrl,
    mode: 'tab',
    paired: true,
  }
}

/**
 * Le pont natif est prioritaire : il ne dépend pas d’un onglet Coffre ouvert.
 * En mode « auto », l’onglet Web appairé reste utilisable lorsque le pont
 * natif ne répond pas ; sans appairage valide, aucun repli silencieux (P20).
 */
async function grantedHostOrigins(): Promise<string[]> {
  try {
    const appUrl = await getAppUrl()
    const appPatterns = new Set([
      `${appUrl}/*`,
      'http://localhost:4173/*',
      'http://127.0.0.1:4173/*',
    ])
    const all = await api.permissions.getAll()
    return (all.origins ?? []).filter(
      (origin) => /^https?:\/\//i.test(origin) && !appPatterns.has(origin),
    )
  } catch {
    return []
  }
}

async function hasHostAccess(): Promise<boolean> {
  return (await grantedHostOrigins()).length > 0
}

async function hasSiteAccess(): Promise<boolean> {
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true })
    const url = tab?.url ?? ''
    if (!/^https?:/i.test(url)) return false
    const origin = new URL(url).origin
    return await api.permissions.contains({ origins: [`${origin}/*`] })
  } catch {
    return false
  }
}

const CONTENT_SCRIPT_ID = 'coffre-inline'
const WEBAUTHN_SCRIPT_ID = 'coffre-webauthn-main'

/**
 * Le content script n’est enregistré que sur les hôtes explicitement
 * autorisés. Site par site ou tous les sites, la liste vient de
 * `permissions.getAll` : aucune permission d’hôte globale n’est supposée.
 * L’interception WebAuthn suit exactement les mêmes hôtes.
 */
async function syncContentScriptRegistration(): Promise<void> {
  let registered: Array<{ id: string }> = []
  try {
    registered = await api.scripting.getRegisteredContentScripts()
  } catch {
    // Firefox ou un navigateur sans scripting dynamique.
    return
  }
  const origins = await grantedHostOrigins()
  const existing = registered
    .filter(
      (script) =>
        script.id === CONTENT_SCRIPT_ID || script.id === WEBAUTHN_SCRIPT_ID,
    )
    .map((script) => script.id)
  if (existing.length > 0) {
    try {
      await api.scripting.unregisterContentScripts({ ids: existing })
    } catch {
      // Déjà retiré par le navigateur.
    }
  }
  if (origins.length === 0) return

  try {
    await api.scripting.registerContentScripts([
      {
        id: CONTENT_SCRIPT_ID,
        matches: origins,
        js: ['content.js'],
        runAt: 'document_idle',
        allFrames: true,
        persistAcrossSessions: true,
      },
    ])
  } catch {
    // Le remplissage au clic reste disponible depuis le popup.
  }

  try {
    await api.scripting.registerContentScripts([
      {
        id: WEBAUTHN_SCRIPT_ID,
        matches: origins,
        js: ['webauthn-main.js'],
        runAt: 'document_start',
        allFrames: true,
        persistAcrossSessions: true,
        world: 'MAIN',
      },
    ])
  } catch {
    // Pas de monde MAIN : le content script injecte le script en repli.
  }
}

void syncContentScriptRegistration()
void updateActionBadge()
// Le menu contextuel est construit au premier onglet activé : certains
// navigateurs n’aiment pas les appels à `contextMenus` avant la fin de
// l’initialisation du service worker.

/** Erreur d’un onglet présent mais non appairé ou trop ancien (P20). */
function tabLockedError(status: AppStatus): string {
  return status.mode === 'tab' &&
    (status.webPairingRequired || status.webOutdated)
    ? 'needs-pairing'
    : 'locked'
}

async function readStatus(): Promise<AppStatus> {
  const settings = await loadSettings()
  const hostAccess = await hasHostAccess()
  const siteAccess = await hasSiteAccess()
  const native = usesNativeBridge(settings.appMode)
    ? await nativeStatus()
    : null
  let status: AppStatus
  if (native) {
    status = {
      appOpen: true,
      unlocked: native.unlocked,
      paired: native.paired,
      desktopPaired: native.desktopPaired,
      extensionKey: native.extensionKey,
      storage: native.storage,
      hostAccess,
      siteAccess,
      mode: 'native',
      appUrl: '',
    }
  } else if (settings.appMode === 'desktop') {
    // Mode desktop explicite : jamais l’onglet Web, même appairé (P20).
    // Le statut reste explicite (« action requise » côté popup) plutôt que
    // de faire confiance à un onglet non appairé.
    status = {
      appOpen: false,
      unlocked: false,
      paired: false,
      hostAccess,
      siteAccess,
      mode: 'native',
      appUrl: '',
    }
  } else {
    // Mode Web explicite, ou « auto » sans pont natif : l’onglet n’est
    // rapporté déverrouillé que s’il est appairé à l’origine configurée
    // (voir readTabStatus) ; sinon le statut exige l’appairage ou la mise à
    // jour de l’application, sans jamais faire confiance à l’onglet.
    status = { ...(await readTabStatus()), hostAccess, siteAccess }
  }
  // Une proposition d’enregistrement ne survit pas au verrouillage du coffre :
  // le secret en transit n’a plus de raison d’être conservé.
  if (!status.unlocked) await clearSessionState()
  return status
}

async function recordGeneratedPassword(
  host: string,
  password: string,
): Promise<{ ok?: boolean; error?: string }> {
  if (!password || password.length > 1024) return { error: 'invalid' }
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired) return { error: 'needs-pairing' }
    if (!status.unlocked) return { error: tabLockedError(status) }
    return nativeRecordGeneratedPassword({ password, host })
  }
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'recordGeneratedPassword')
  if (proof.error) return { error: proof.error }
  try {
    await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: (value: { password: string; host: string }) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              recordGeneratedPassword?: (input: {
                password: string
                host?: string
              }) => Promise<void>
            }
          }
        ).__coffreExtension
        return bridge?.recordGeneratedPassword
          ? bridge.recordGeneratedPassword(value)
          : undefined
      },
      args: [{ password, host }],
    })
    return { ok: true }
  } catch {
    return { error: 'permission' }
  }
}

async function fillAllowedForHost(host: string): Promise<boolean> {
  if (!host) return false
  const settings = await loadSettings()
  return !isSiteExcluded(settings.neverFillSites, host)
}

async function saveAllowedForHost(host: string): Promise<boolean> {
  if (!host) return false
  const settings = await loadSettings()
  return !isSiteExcluded(settings.neverSaveSites, host)
}

async function requireNativeCredentials(
  status: AppStatus,
  itemId: string,
  host: string,
  kind: ExtensionAutofillKind = 'login',
  includeSensitive = false,
  allowMismatch = false,
): Promise<{ credentials?: ExtensionFillValues | null; error?: string }> {
  if (!status.paired) return { error: 'needs-pairing' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  if (kind === 'login' && !host) return { error: 'domain-mismatch' }
  const result = await nativeFill(
    itemId,
    host,
    kind,
    includeSensitive,
    allowMismatch,
  )
  if (result.error) return { error: result.error }
  return {
    credentials: (result.credentials as ExtensionFillValues | null) ?? null,
  }
}

/**
 * Évalue l’hôte avant un remplissage forcé ou un enregistrement. La réponse ne
 * contient que des codes de signaux et, au plus, le domaine connu imité.
 */
async function assessHost(
  query: PhishingQuery,
): Promise<PhishingAssessment | null> {
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired || !status.unlocked) return null
    const result = await nativeAssessHost(query)
    return (result.assessment as PhishingAssessment | null) ?? null
  }
  if (!status.appOpen || !status.tabId || !status.unlocked) return null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const proof = await proveTabAccess(status.tabId, 'assessHost')
    if (proof.error) return null
    try {
      const [result] = await api.scripting.executeScript({
        target: { tabId: status.tabId },
        world: 'MAIN',
        func: (value: PhishingQuery) => {
          const bridge = (
            window as unknown as {
              __coffreExtension?: {
                assessHost?: (
                  input: PhishingQuery,
                ) => Promise<PhishingAssessment | null>
              }
            }
          ).__coffreExtension
          return bridge?.assessHost ? bridge.assessHost(value) : null
        },
        args: [query],
      })
      const assessment = (result?.result as PhishingAssessment | null) ?? null
      if (assessment) return assessment
    } catch {
      // La passerelle peut être recréée pendant une mutation : nouvel essai.
    }
    await new Promise((resolve) => setTimeout(resolve, 120))
  }
  return null
}

async function recordPhishingChoice(input: {
  host: string
  signals: string[]
  choice: 'cancel' | 'continue'
}): Promise<void> {
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired || !status.unlocked) return
    await nativeRecordPhishingChoice(input).catch(() => undefined)
    return
  }
  if (!status.appOpen || !status.tabId || !status.unlocked) return
  const proof = await proveTabAccess(status.tabId, 'recordPhishingChoice')
  if (proof.error) return
  try {
    await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: (value: typeof input) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              recordPhishingChoice?: (choice: typeof value) => Promise<void>
            }
          }
        ).__coffreExtension
        return bridge?.recordPhishingChoice
          ? bridge.recordPhishingChoice(value)
          : undefined
      },
      args: [input],
    })
  } catch {
    // Le journal est accessoire : le remplissage continue.
  }
}

async function search(
  query: string,
  kind: ExtensionAutofillKind = 'login',
  touch = true,
): Promise<{ items?: ExtensionAutofillSummary[]; error?: string }> {
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired) return { error: 'needs-pairing' }
    if (!status.unlocked) return { error: tabLockedError(status) }
    const result = await nativeSearch(query, kind, touch)
    return {
      items: (result.items as ExtensionAutofillSummary[] | undefined) ?? [],
      error: result.error,
    }
  }
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'search')
  if (proof.error) return { error: proof.error }

  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (value: string, wanted: string) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              search: (query: string) => Promise<ExtensionLoginSummary[]>
              searchCards?: (query: string) => Promise<ExtensionAutofillSummary[]>
              searchIdentities?: (
                query: string,
              ) => Promise<ExtensionAutofillSummary[]>
              searchCustom?: (
                query: string,
              ) => Promise<ExtensionAutofillSummary[]>
            }
          }
        ).__coffreExtension
        if (!bridge) return []
        if (wanted === 'card' && bridge.searchCards) {
          return bridge.searchCards(value)
        }
        if (wanted === 'identity' && bridge.searchIdentities) {
          return bridge.searchIdentities(value)
        }
        if (wanted === 'custom' && bridge.searchCustom) {
          return bridge.searchCustom(value)
        }
        return bridge.search(value)
      },
      args: [query, kind],
    })
    return {
      items: (result?.result as ExtensionAutofillSummary[] | undefined) ?? [],
    }
  } catch {
    return { error: 'permission' }
  }
}

async function credentialsFromTab(
  status: AppStatus,
  itemId: string,
  host: string,
  kind: ExtensionAutofillKind = 'login',
  includeSensitive = false,
  allowMismatch = false,
): Promise<{ credentials?: ExtensionFillValues | null; error?: string }> {
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'fill')
  if (proof.error) return { error: proof.error }

  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (
        id: string,
        pageHost: string,
        wanted: string,
        sensitive: boolean,
        mismatch: boolean,
      ) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              fill: (
                itemId: string,
                host?: string,
                options?: { allowMismatch?: boolean },
              ) => Promise<ExtensionCredentials | null>
              fillItem?: (
                itemId: string,
                options?: {
                  host?: string
                  includeSensitive?: boolean
                  allowMismatch?: boolean
                },
              ) => Promise<ExtensionFillValues | null>
              searchCustom?: (query: string) => Promise<ExtensionAutofillSummary[]>
              fillCustom?: (itemId: string) => Promise<ExtensionFillValues | null>
            }
          }
        ).__coffreExtension
        if (!bridge) return null
        if (wanted === 'custom' && bridge.fillCustom) {
          return bridge.fillCustom(id)
        }
        if (bridge.fillItem) {
          return bridge.fillItem(id, {
            host: pageHost,
            includeSensitive: sensitive,
            allowMismatch: mismatch,
          })
        }
        if (wanted !== 'login') return null
        const login = await bridge.fill(id, pageHost, { allowMismatch: mismatch })
        return login ? { kind: 'login', ...login } : null
      },
      args: [itemId, host, kind, includeSensitive, allowMismatch],
    })
    return {
      credentials: (result?.result as ExtensionFillValues | null | undefined) ?? null,
    }
  } catch {
    return { error: 'permission' }
  }
}

const TOTP_CLIPBOARD_TTL_MS = 30_000

/**
 * Copie le code TOTP dans le presse-papiers puis l’efface après 30 secondes
 * seulement si le contenu n’a pas changé. `clipboardRead` est réservée à ce
 * contrôle ; si la lecture échoue, le presse-papiers n’est jamais vidé.
 */
async function copyTotpToClipboard(
  tabId: number,
  code: string,
): Promise<boolean> {
  if (!code) return false
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId },
      func: async (value: string, ttl: number) => {
        const write = async (text: string): Promise<boolean> => {
          try {
            await navigator.clipboard.writeText(text)
            return true
          } catch {
            // Repli pour les contextes sans API asynchrone.
          }
          try {
            const host = document.createElement('div')
            host.style.cssText =
              'position:fixed;left:-1000px;top:-1000px;width:1px;height:1px;opacity:0'
            const root = host.attachShadow({ mode: 'closed' })
            const area = document.createElement('textarea')
            area.value = text
            area.setAttribute('readonly', '')
            root.append(area)
            document.documentElement.append(host)
            area.select()
            const copied = document.execCommand('copy')
            host.remove()
            return copied
          } catch {
            return false
          }
        }
        const read = async (): Promise<string | null> => {
          try {
            return await navigator.clipboard.readText()
          } catch {
            return null
          }
        }
        if (!(await write(value))) return false
        window.setTimeout(() => {
          void (async () => {
            const current = await read()
            if (current === value) await write('')
          })()
        }, ttl)
        return true
      },
      args: [code, TOTP_CLIPBOARD_TTL_MS],
    })
    return result?.result === true
  } catch {
    return false
  }
}

async function maybeCopyTotp(tabId: number, code: string): Promise<void> {
  if (!code) return
  try {
    const settings = await loadSettings()
    if (!settings.copyTotpAfterFill) return
    await copyTotpToClipboard(tabId, code)
  } catch {
    // La copie ne doit jamais faire échouer le remplissage.
  }
}

async function injectCredentials(
  targetId: number,
  data: ExtensionCredentials,
  expectedService: string,
): Promise<{ ok?: boolean; filled?: number; error?: string }> {
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: targetId },
      func: (
        values: { username: string; password: string; totp: string },
        expected: string,
      ) => {
        // L’onglet peut avoir navigué pendant la récupération asynchrone des
        // identifiants : vérifier l’origine dans le document cible empêche de
        // taper le secret dans un autre site.
        let expectedUrl: URL
        let currentUrl: URL
        try {
          expectedUrl = new URL(
            /^[a-z][a-z0-9+.-]*:/i.test(expected) ? expected : `https://${expected}`,
          )
          currentUrl = new URL(location.href)
        } catch {
          return { filled: 0, error: 'host-changed' }
        }
        if (
          expectedUrl.hostname.replace(/^www\./, '').toLowerCase() !==
            currentUrl.hostname.replace(/^www\./, '').toLowerCase() ||
          (expectedUrl.port && expectedUrl.port !== currentUrl.port)
        ) {
          return { filled: 0, error: 'host-changed' }
        }

        const visible = (element: Element): boolean => {
          const rect = element.getBoundingClientRect()
          const style = getComputedStyle(element as HTMLElement)
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.visibility !== 'hidden' &&
            style.display !== 'none'
          )
        }

        const setValue = (input: HTMLInputElement, value: string) => {
          const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          )?.set
          setter?.call(input, value)
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
        }

        // Shadow roots OUVERTS uniquement (A08) : element.shadowRoot vaut
        // null pour un shadow root fermé, jamais contourné ici. Plafonds
        // alignés sur DEEP_QUERY_MAX_ROOTS / DEEP_QUERY_MAX_ELEMENTS de
        // detect.ts (256 racines, 20 000 éléments visités par recherche) :
        // au-delà, on rend les résultats déjà collectés, sans erreur.
        // Cette fonction est sérialisée par scripting.executeScript : elle
        // ne capture aucune variable externe, tout est déclaré dans son corps.
        const MAX_ROOTS = 256
        const MAX_ELEMENTS = 20000
        type SearchRoot = Document | ShadowRoot | Element
        const collectRoots = (start: SearchRoot): SearchRoot[] => {
          const roots: SearchRoot[] = []
          const seenRoots = new Set<object>()
          const queue: SearchRoot[] = [start]
          let visitedRoots = 0
          let visitedElements = 0
          let truncated = false
          while (queue.length > 0 && !truncated) {
            const root = queue.shift()!
            if (seenRoots.has(root)) continue
            if (visitedRoots >= MAX_ROOTS) break
            seenRoots.add(root)
            visitedRoots += 1
            roots.push(root)
            const hasRoomForRoot = (): boolean =>
              visitedRoots + queue.length < MAX_ROOTS
            if (
              root instanceof Element &&
              root.shadowRoot &&
              !seenRoots.has(root.shadowRoot) &&
              hasRoomForRoot()
            ) {
              queue.push(root.shadowRoot)
            }
            for (const element of Array.from(root.querySelectorAll('*'))) {
              visitedElements += 1
              if (visitedElements > MAX_ELEMENTS) {
                truncated = true
                break
              }
              if (
                element.shadowRoot &&
                !seenRoots.has(element.shadowRoot) &&
                hasRoomForRoot()
              ) {
                queue.push(element.shadowRoot)
              }
            }
          }
          return roots
        }
        const deepQueryAll = <T extends Element>(
          start: SearchRoot,
          selector: string,
        ): T[] => {
          const results: T[] = []
          for (const root of collectRoots(start)) {
            results.push(...Array.from(root.querySelectorAll<T>(selector)))
          }
          return results
        }

        const password = deepQueryAll<HTMLInputElement>(
          document,
          'input[type="password"]',
        ).find(visible)

        let username: HTMLInputElement | undefined
        if (password) {
          const rootNode = password.getRootNode()
          const form = password.closest('form')
          const scope: SearchRoot = form
            ? form
            : rootNode instanceof ShadowRoot
              ? rootNode.host
              : document
          const candidates = deepQueryAll<HTMLInputElement>(
            scope,
            'input',
          ).filter(
            (input) =>
              input !== password &&
              visible(input) &&
              ['text', 'email', 'tel', ''].includes(input.type),
          )
          username =
            candidates.find((input) =>
              /user|email|login|ident|mail/i.test(
                `${input.name} ${input.id} ${input.autocomplete}`,
              ),
            ) ?? candidates[0]
        } else {
          username = deepQueryAll<HTMLInputElement>(
            document,
            'input[type="text"], input[type="email"]',
          ).find(visible)
        }

        let filled = 0
        if (username && values.username) {
          setValue(username, values.username)
          filled += 1
        }
        if (password && values.password) {
          setValue(password, values.password)
          filled += 1
        }
        if (values.totp) {
          const otp = deepQueryAll<HTMLInputElement>(
            document,
            'input[autocomplete="one-time-code"], input[name*="otp" i], input[name*="totp" i], input[id*="otp" i]',
          ).find(visible)
          if (otp) {
            setValue(otp, values.totp)
            filled += 1
          }
        }

        if (filled > 0) {
          const focusTarget = password ?? username
          focusTarget?.focus()
        }
        return { filled }
      },
      args: [
        {
          username: data.username,
          password: data.password,
          totp: data.totp,
        },
        expectedService,
      ],
    })
    const injected = result?.result as
      | { filled?: number; error?: string }
      | undefined
    if (injected?.error) return { error: injected.error }
    const filled = Number(injected?.filled ?? 0)
    if (filled > 0) {
      await maybeCopyTotp(targetId, data.totp)
    }
    // La validation automatique n’a lieu que si l’utilisateur l’a activée.
    if (filled > 0 && (await loadSettings()).autoSubmitLogin) {
      try {
        await api.scripting.executeScript({
          target: { tabId: targetId },
          func: submitLoginForm,
        })
      } catch {
        // Le remplissage reste valide même si la validation automatique échoue.
      }
    }
    return filled > 0 ? { ok: true, filled } : { error: 'no-fields' }
  } catch {
    return { error: 'no-tab' }
  }
}

function flashActionBadge(): void {
  void api.action
    .setBadgeText({ text: '!' })
    .catch(() => undefined)
  setTimeout(() => void updateActionBadge(), 2_000)
}

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true })
  return tab
}

async function pingContentScript(
  tabId: number,
  frameId = 0,
): Promise<boolean> {
  try {
    const response = (await api.tabs.sendMessage(
      tabId,
      { type: 'COFFRE_PING' },
      { frameId },
    )) as { ok?: boolean } | undefined
    return response?.ok === true
  } catch {
    return false
  }
}

/**
 * Les raccourcis et le menu contextuel accordent `activeTab` : le content
 * script peut être injecté à la demande sur un site qui n’a pas encore reçu la
 * permission durable.
 */
async function ensureContentScript(
  tabId: number,
  frameId = 0,
): Promise<boolean> {
  if (await pingContentScript(tabId, frameId)) return true
  try {
    await api.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      files: ['content.js'],
    })
  } catch {
    return false
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 150))
    if (await pingContentScript(tabId, frameId)) return true
  }
  return false
}

async function openMenuInTab(
  tabId: number,
  kind: ExtensionAutofillKind,
  frameId = 0,
): Promise<boolean> {
  if (!(await ensureContentScript(tabId, frameId))) return false
  try {
    const response = (await api.tabs.sendMessage(
      tabId,
      { type: 'COFFRE_OPEN_MENU', kind },
      { frameId },
    )) as { ok?: boolean } | undefined
    return response?.ok === true
  } catch {
    return false
  }
}

async function commandFillLogin(): Promise<boolean> {
  const tab = await activeTab()
  if (!tab?.id) {
    flashActionBadge()
    return false
  }
  const host = tab.url ? hostFromUrl(tab.url) : ''
  if (!host || !(await fillAllowedForHost(host))) {
    flashActionBadge()
    return false
  }
  const status = await readStatus()
  if (!status.unlocked || (status.mode === 'native' && !status.paired)) {
    flashActionBadge()
    return false
  }
  const result = await search(host, 'login')
  if (result.error) {
    flashActionBadge()
    return false
  }
  const matches = matchingLoginSummaries(result.items ?? [], host)
  if (matches.length === 0) {
    flashActionBadge()
    return false
  }
  if (matches.length > 1) {
    if (await openMenuInTab(tab.id, 'login')) return true
    flashActionBadge()
    return false
  }
  const filled = await fill(matches[0].id, tab.id)
  if (filled.ok) return true
  flashActionBadge()
  return false
}

async function generateAndFillPassword(
  tabId: number,
  url: string,
  frameId = 0,
): Promise<boolean> {
  const host = url ? hostFromUrl(url) : ''
  if (!host || !(await fillAllowedForHost(host))) {
    flashActionBadge()
    return false
  }
  let password = ''
  try {
    const { generatePasswordForRules, passwordRulesForUrl } = await import(
      '../src/lib/passwordRules'
    )
    const site = url ? passwordRulesForUrl(url) : null
    password = site
      ? generatePasswordForRules(site.rules, DEFAULT_PASSWORD_OPTIONS.length)
      : generatePassword(DEFAULT_PASSWORD_OPTIONS)
  } catch {
    password = generatePassword(DEFAULT_PASSWORD_OPTIONS)
  }
  if (!(await ensureContentScript(tabId, frameId))) {
    flashActionBadge()
    return false
  }
  try {
    const response = (await api.tabs.sendMessage(
      tabId,
      { type: 'COFFRE_FILL_GENERATED', password },
      { frameId },
    )) as { ok?: boolean } | undefined
    if (response?.ok) {
      // Q3 : le mot de passe rempli reste retrouvable dans l’historique
      // chiffré du générateur si l’inscription n’est pas enregistrée.
      const host = url ? hostFromUrl(url) : ''
      void recordGeneratedPassword(host, password).catch(() => undefined)
      return true
    }
  } catch {
    // Le badge ci-dessous signale l’échec.
  }
  flashActionBadge()
  return false
}

async function commandGeneratePassword(): Promise<boolean> {
  const tab = await activeTab()
  if (!tab?.id) {
    flashActionBadge()
    return false
  }
  const host = tab.url ? hostFromUrl(tab.url) : ''
  if (!host || !(await fillAllowedForHost(host))) {
    flashActionBadge()
    return false
  }
  return generateAndFillPassword(tab.id, tab.url ?? '')
}

async function commandFillTotp(): Promise<boolean> {
  const tab = await activeTab()
  if (!tab?.id) {
    flashActionBadge()
    return false
  }
  const host = tab.url ? hostFromUrl(tab.url) : ''
  if (!host || !(await fillAllowedForHost(host))) {
    flashActionBadge()
    return false
  }
  const status = await readStatus()
  if (!status.unlocked || (status.mode === 'native' && !status.paired)) {
    flashActionBadge()
    return false
  }
  const result = await search(host, 'login')
  if (result.error) {
    flashActionBadge()
    return false
  }
  const match = totpLoginSummary(result.items ?? [], host)
  if (!match) {
    flashActionBadge()
    return false
  }
  const fetched = await fetchCredentials(
    match.id,
    serviceFor(host, tab.url),
    status,
  )
  if (fetched.error || !fetched.credentials) {
    flashActionBadge()
    return false
  }
  const credentials = fetched.credentials
  if (credentials.kind !== 'login' || !credentials.totp) {
    flashActionBadge()
    return false
  }
  if (!(await ensureContentScript(tab.id))) {
    flashActionBadge()
    return false
  }
  try {
    const response = (await api.tabs.sendMessage(tab.id, {
      type: 'COFFRE_FILL_TOTP',
      code: credentials.totp,
    })) as { ok?: boolean } | undefined
    if (response?.ok) return true
  } catch {
    // Le badge ci-dessous signale l’échec.
  }
  flashActionBadge()
  return false
}

async function handleCommand(command: string): Promise<boolean> {
  if (command === 'fill-login') return commandFillLogin()
  if (command === 'generate-password') return commandGeneratePassword()
  if (command === 'fill-totp') return commandFillTotp()
  return false
}

/**
 * Détails d’une connexion pour affichage/copie manuelle dans le popup ou le
 * menu inline. Le domaine est vérifié comme pour un remplissage : l’extension
 * ne peut pas révéler un identifiant enregistré pour un autre site.
 */
async function itemDetails(
  itemId: string,
  host: string,
  url = '',
): Promise<{ details?: ExtensionCredentials; error?: string }> {
  if (!itemId || !host) return { error: 'not-found' }
  // Sans URL complète, le refus HTTPS → HTTP et le port explicite ne peuvent
  // pas être vérifiés : on refuse plutôt que de copier un secret sur un site
  // non sécurisé.
  if (!url) return { error: 'missing-url' }

  const status = await readStatus()
  const fetched = await fetchCredentials(itemId, serviceFor(host, url), status)
  if (fetched.error) return { error: fetched.error }

  const credentials = fetched.credentials
  if (!credentials || credentials.kind !== 'login') {
    return { error: 'not-found' }
  }

  return {
    details: {
      id: credentials.id,
      title: credentials.title,
      username: credentials.username,
      password: credentials.password,
      totp: credentials.totp,
      // Non secrets (A18) : seuls les booléens et la méthode tronquée
      // traversent, déjà calculés côté pont. Aucun chemin nouveau : la
      // preuve P16 `details` reste exigée avant cette réponse (voir DETAILS).
      ...(credentials.hasPasskey ? { hasPasskey: true } : {}),
      ...(credentials.passkeyPriority ? { passkeyPriority: true } : {}),
      ...(credentials.signInMethod
        ? { signInMethod: credentials.signInMethod.slice(0, 120) }
        : {}),
    },
  }
}

async function fill(
  itemId: string,
  tabId: number | undefined,
): Promise<{ ok?: boolean; filled?: number; error?: string }> {
  let targetId = tabId
  if (!targetId) {
    const [active] = await api.tabs.query({ active: true, currentWindow: true })
    targetId = active?.id
  }
  if (!targetId) return { error: 'no-tab' }

  let host = ''
  try {
    const tab = await api.tabs.get(targetId)
    host = tab.url ? serviceFor(hostFromUrl(tab.url), tab.url) : ''
  } catch {
    host = ''
  }
  if (!(await fillAllowedForHost(host))) return { error: 'excluded' }

  const status = await readStatus()
  const fetched =
    status.mode === 'native'
      ? await requireNativeCredentials(status, itemId, host)
      : await credentialsFromTab(status, itemId, host)
  if (fetched.error) return { error: fetched.error }
  const data = fetched.credentials
  if (!data) return { error: 'not-found' }
  if (data.kind !== 'login') return { error: 'no-fields' }

  // A09 : la sonde tranche l'étape sans aucun secret. En première étape,
  // le remplissage passe par le content script avec l'identifiant seul — le
  // mot de passe n'est pas transmis à la page (ni par un message, ni par le
  // script injecté du chemin popup). Le script injecté du repli ne reçoit
  // mot de passe et TOTP que si la sonde a explicitement répondu « full » :
  // une page dont l'étape n'est pas prouvée complète ne reçoit jamais de
  // secret, même si la sonde est muette ou le content script injoignable.
  let step: 'first' | 'full' | 'none' = 'none'
  if (await ensureContentScript(targetId, 0)) {
    step = await probeLoginStep(targetId, 0, host)
    if (step === 'first' && !data.username) {
      return { error: 'no-fields' }
    }
    if (step === 'first' && data.username) {
      const fillValues: Record<string, unknown> = {
        ...(data as unknown as Record<string, unknown>),
      }
      delete fillValues.password
      delete fillValues.totp
      try {
        const response = (await api.tabs.sendMessage(
          targetId,
          { type: 'COFFRE_FILL_ITEM', host, values: fillValues },
          { frameId: 0 },
        )) as { ok?: boolean; filled?: number; error?: string } | undefined
        if (!response?.ok) {
          return { error: response?.error ?? 'no-fields' }
        }
        const plainHost = hostFromUrl(host) || host
        await recentSelectionStore.set(targetId, itemId, plainHost)
        await stashFirstStepUsername(targetId, plainHost, data.username, itemId)
        return { ok: true, filled: response.filled }
      } catch {
        return { error: 'no-tab' }
      }
    }
  }

  // Repli injecté : saisie complète seulement sur preuve explicite
  // (« full »). Sonde inconclusive (« none » : content script absent ou page
  // changée) ou injoignable : on dégrade comme en première étape, avec
  // l'identifiant seul — le repli reste utile sur une vraie page de
  // connexion complète où le content script n'a pas pu être joint, sans
  // jamais exposer le secret à une page non prouvée.
  const injected = await injectCredentials(
    targetId,
    step === 'full' ? data : { ...data, password: '', totp: '' },
    host,
  )
  if (injected.ok) {
    const plainHost = hostFromUrl(host) || host
    await recentSelectionStore.set(targetId, itemId, plainHost)
  }
  return injected
}

let badgeTimer: ReturnType<typeof setTimeout> | undefined
let badgeUpdating = false
let badgeQueued = false

async function pendingSessionUnlocked(): Promise<boolean> {
  const status = await readStatus()
  if (!status.unlocked) await clearSessionState()
  return status.unlocked
}

function scheduleBadgeRefresh(entries: StoredPendingSave[]): void {
  if (badgeTimer) clearTimeout(badgeTimer)
  badgeTimer = undefined
  if (entries.length === 0) return
  const nextExpiry = Math.min(...entries.map((entry) => entry.expiresAt))
  badgeTimer = setTimeout(
    () => void updateActionBadge(),
    Math.max(1_000, nextExpiry - Date.now() + 250),
  )
}

async function badgeLoginCount(host: string): Promise<number> {
  // Les mises à jour de badge en arrière-plan ne doivent pas maintenir le
  // coffre déverrouillé : seule une interaction réelle compte.
  const result = await search(host, 'login', false)
  return result.items?.length ?? 0
}

async function updateActionBadge(): Promise<void> {
  // `search` passe par `readStatus`, qui purge la session verrouillée et
  // rappelle cette fonction : le garde évite une récursion, et la demande
  // suivante est rejouée à la fin pour ne pas perdre un changement d’état.
  if (badgeUpdating) {
    badgeQueued = true
    return
  }
  badgeUpdating = true
  try {
    // Vérifier le verrouillage avant de lire les propositions : sinon une
    // proposition peut survivre en mémoire alors que le coffre est fermé.
    const status = await readStatus()
    const entries = status.unlocked ? await pendingSaveStore.list() : []
    scheduleBadgeRefresh(entries)
    if (entries.length > 0) {
      await api.action.setBadgeBackgroundColor({ color: '#d97706' })
      await api.action.setBadgeText({
        text: badgeText(entries.length, 0, false),
      })
      return
    }

    const settings = await loadSettings()
    const siteAccess = await hasSiteAccess()
    const unlocked = status.unlocked
    const [tab] = await api.tabs.query({ active: true, currentWindow: true })
    const host = tab?.url ? hostFromUrl(tab.url) : ''
    const allowed =
      unlocked &&
      siteAccess &&
      Boolean(host) &&
      !isSiteExcluded(settings.neverFillSites, host)
    const count = allowed ? await badgeLoginCount(host) : 0
    await api.action.setBadgeBackgroundColor({ color: '#3f3f46' })
    await api.action.setBadgeText({
      text: badgeText(0, count, allowed),
    })
  } catch {
    // Certains navigateurs ne supportent pas le badge : le popup reste usable.
  } finally {
    badgeUpdating = false
    if (badgeQueued) {
      badgeQueued = false
      void updateActionBadge()
    }
  }
}

async function clearPendingSave(key: string): Promise<void> {
  await pendingSaveStore.remove(key)
  await updateActionBadge()
}

async function latestPendingForTab(
  tabId: number,
): Promise<StoredPendingSave | null> {
  return pendingSaveStore.latestForTab(tabId)
}

async function clearSessionState(): Promise<void> {
  const pending = await pendingSaveStore.list()
  await Promise.all([
    pendingSaveStore.clear(),
    recentSelectionStore.clear(),
    clearFirstStepUsernames(),
  ])
  // Ne rafraîchir le badge que si une proposition a réellement disparu :
  // updateActionBadge relit l’état via readStatus, qui rappelle cette purge
  // quand le coffre est verrouillé — boucler là-dessus affamerait le service
  // worker (constat P20 sous le harnais Vitest, badge figé au smoke E10).
  if (pending.length > 0) await updateActionBadge()
}

function saveKey(tabId: number, frameId: number): string {
  return `${tabId}:${frameId}`
}

function validTabFrame(tabId: unknown, frameId: unknown): boolean {
  return (
    Number.isInteger(tabId) &&
    Number.isInteger(frameId) &&
    (tabId as number) >= 0 &&
    (frameId as number) >= 0
  )
}

async function fetchCredentials(
  itemId: string,
  host: string,
  status: AppStatus,
  kind: ExtensionAutofillKind = 'login',
  includeSensitive = false,
  allowMismatch = false,
): Promise<{ credentials?: ExtensionFillValues | null; error?: string }> {
  if (status.mode === 'native') {
    return requireNativeCredentials(
      status,
      itemId,
      host,
      kind,
      includeSensitive,
      allowMismatch,
    )
  }
  return credentialsFromTab(
    status,
    itemId,
    host,
    kind,
    includeSensitive,
    allowMismatch,
  )
}

async function menuSearch(
  tabId: number,
  host: string,
  query: string,
  kind: ExtensionAutofillKind = 'login',
): Promise<{
  items?: ExtensionAutofillSummary[]
  error?: string
  recentId?: string
}> {
  const result = await search(query.trim() || host, kind)
  if (result.error) return { error: result.error }
  const recent = await recentSelectionStore.get(tabId)
  const recentId =
    kind === 'login' &&
    recent &&
    recent.expiresAt > Date.now() &&
    (recent.host === host || hostMatches(recent.host, host))
      ? recent.itemId
      : undefined
  return { items: result.items ?? [], recentId }
}

/**
 * A09 : demande au content script à quelle étape de connexion la page en
 * est, sans aucun secret. 'first' = identifiant seul visible : dans ce cas
 * le mot de passe ne doit pas quitter ce service worker vers la page.
 * 'full' = champ de mot de passe visible : seul cas où le repli injecté du
 * popup peut recevoir les secrets. 'none' (page changée, content script
 * absent ou réponse inattendue) = étape non prouvée : le repli injecté est
 * alors dégradé à l'identifiant seul, comme en première étape.
 */
async function probeLoginStep(
  tabId: number,
  frameId: number,
  host: string,
): Promise<'first' | 'full' | 'none'> {
  try {
    const response = (await api.tabs.sendMessage(
      tabId,
      { type: 'COFFRE_FILL_PROBE', host },
      { frameId },
    )) as { step?: string } | undefined
    if (response?.step === 'first') return 'first'
    if (response?.step === 'full') return 'full'
    return 'none'
  } catch {
    return 'none'
  }
}

async function menuFill(
  tabId: number,
  frameId: number,
  host: string,
  pageUrl: string,
  itemId: string,
  kind: ExtensionAutofillKind = 'login',
  includeSensitive = false,
  overridePhishing = false,
): Promise<{
  ok?: boolean
  error?: string
  phishing?: PhishingAssessment
}> {
  if (!validTabFrame(tabId, frameId) || !host || !itemId) {
    return { error: 'invalid' }
  }
  if (!(await fillAllowedForHost(host))) return { error: 'excluded' }

  let url = pageUrl.slice(0, 2048)
  if (!url) {
    try {
      const tab = await api.tabs.get(tabId)
      url = tab.url ?? ''
    } catch {
      url = ''
    }
  }

  const assessment = await assessHost({
    host,
    url,
    mode: 'fill',
    itemId,
  })
  if (assessment && assessment.signals.length > 0) {
    if (!overridePhishing) {
      return { error: 'phishing-warning', phishing: assessment }
    }
    void recordPhishingChoice({
      host,
      signals: assessment.signals.map((signal) => signal.code),
      choice: 'continue',
    })
  }

  const status = await readStatus()
  const fetched = await fetchCredentials(
    itemId,
    serviceFor(host, url),
    status,
    kind,
    includeSensitive,
    Boolean(assessment && assessment.signals.length > 0 && overridePhishing),
  )
  if (fetched.error) return { error: fetched.error }
  const credentials = fetched.credentials
  if (!credentials) return { error: 'not-found' }

  const firstStep =
    kind === 'login' &&
    credentials.kind === 'login' &&
    (await probeLoginStep(tabId, frameId, host)) === 'first'
  const fillValues: Record<string, unknown> = {
    ...(credentials as unknown as Record<string, unknown>),
  }
  if (firstStep) {
    // Première étape : le mot de passe (et le TOTP) ne sont pas transmis à
    // la page, seul l'identifiant part — comme Android sans champ de mot
    // de passe, qui ne remplit que le champ identifiant du jeu de données.
    delete fillValues.password
    delete fillValues.totp
  }

  try {
    const response = (await api.tabs.sendMessage(
      tabId,
      {
        type: 'COFFRE_FILL_ITEM',
        host,
        values: fillValues,
      },
      { frameId },
    )) as { ok?: boolean; error?: string } | undefined
    if (!response?.ok) {
      return { error: response?.error ?? 'no-fields' }
    }
    if (kind === 'login') {
      // Le compte choisi est présenté en premier à la seconde étape, pour
      // le même onglet et le même site (sélection récente, deux minutes).
      await recentSelectionStore.set(tabId, itemId, host)
      if (firstStep && credentials.kind === 'login') {
        await stashFirstStepUsername(tabId, host, credentials.username, itemId)
      } else if (credentials.kind === 'login') {
        await maybeCopyTotp(tabId, credentials.totp)
      }
    }
    return { ok: true }
  } catch {
    return { error: 'no-tab' }
  }
}

const autofillAttempts = new Map<number, { url: string; at: number }>()
const AUTOFILL_ON_LOAD_INTERVAL_MS = 10_000

/**
 * Remplissage silencieux à l’ouverture d’une page de connexion.
 *
 * Le content script ne fournit aucun secret : il signale seulement que la page
 * contient un formulaire de connexion vide. Le service worker vérifie le
 * réglage, le cadre, HTTPS, les exclusions et l’absence de signal de
 * hameçonnage, puis cherche une connexion. Une seule correspondance est
 * acceptée ; le TOTP n’est jamais rempli et le formulaire n’est pas soumis.
 */
async function autofillOnLoad(
  sender: chrome.runtime.MessageSender,
  message: ExtensionMessage,
): Promise<{ ok?: boolean; filled?: number; error?: string }> {
  const tabId = sender.tab?.id
  const frameId = sender.frameId ?? 0
  const senderUrl = typeof sender.url === 'string' ? sender.url : ''
  if (
    !validTabFrame(tabId, frameId) ||
    frameId !== 0 ||
    !/^https:/i.test(senderUrl)
  ) {
    return { error: 'invalid' }
  }

  // Navigation SPA : sender.url reste celle de l’injection et ne reflète
  // pas un pushState. Le content transmet donc son URL logique, acceptée
  // seulement en HTTPS et sur la même origine que celle déclarée par le
  // navigateur ; elle sert de clé au throttle ci-dessous.
  let url = senderUrl
  const candidate = typeof message.url === 'string' ? message.url : ''
  if (candidate) {
    try {
      const parsed = new URL(candidate)
      if (
        parsed.protocol !== 'https:' ||
        parsed.origin !== new URL(senderUrl).origin ||
        candidate.length > 4096
      ) {
        return { error: 'invalid' }
      }
      url = candidate
    } catch {
      return { error: 'invalid' }
    }
  }

  const host = hostFromUrl(url)
  const settings = await loadSettings()
  const blocked = autofillOnLoadBlocked({
    enabled: settings.autofillOnLoad,
    topFrame: true,
    protocol: 'https:',
    host,
    excluded: isSiteExcluded(settings.neverFillSites, host),
  })
  if (blocked) return { error: blocked }

  const targetId = tabId as number
  const previous = autofillAttempts.get(targetId)
  if (
    previous &&
    previous.url === url &&
    Date.now() - previous.at < AUTOFILL_ON_LOAD_INTERVAL_MS
  ) {
    return { error: 'throttled' }
  }
  autofillAttempts.set(targetId, { url, at: Date.now() })

  const found = await search(host, 'login', false)
  if (found.error) return { error: found.error }
  const choice = selectAutofillLogin(found.items ?? [], host)
  if ('error' in choice) return choice

  const assessment = await assessHost({
    host,
    url,
    mode: 'fill',
    itemId: choice.itemId,
  })
  if (assessment && assessment.signals.length > 0) {
    return { error: 'phishing-warning' }
  }

  const status = await readStatus()
  const fetched = await fetchCredentials(
    choice.itemId,
    serviceFor(host, url),
    status,
    'login',
    false,
    false,
  )
  if (fetched.error) return { error: fetched.error }
  const credentials = fetched.credentials
  const firstStep = message.step === 'first'
  if (
    !credentials ||
    credentials.kind !== 'login' ||
    (firstStep ? !credentials.username : !credentials.password)
  ) {
    return { error: 'not-found' }
  }
  const fillValues: Record<string, unknown> = firstStep
    ? {
        kind: 'login',
        id: credentials.id,
        title: credentials.title,
        username: credentials.username,
      }
    : { ...credentials, totp: '' }

  try {
    const response = (await api.tabs.sendMessage(
      targetId,
      {
        type: 'COFFRE_FILL_ITEM',
        host,
        values: fillValues,
        autofill: true,
      },
      { frameId: 0 },
    )) as { ok?: boolean; filled?: number; error?: string } | undefined
    if (!response?.ok) return { error: response?.error ?? 'no-fields' }
    if (firstStep) {
      // Le compte rempli silencieusement à la première étape est celui qui
      // sera présenté en premier à la seconde, et son identifiant servira
      // à l'enregistrement.
      await recentSelectionStore.set(targetId, choice.itemId, host)
      await stashFirstStepUsername(
        targetId,
        host,
        credentials.username,
        choice.itemId,
      )
    }
    return { ok: true, filled: response.filled }
  } catch {
    return { error: 'no-tab' }
  }
}

async function setPendingSave(
  key: string,
  pending: Omit<
    StoredPendingSave,
    'id' | 'key' | 'tabId' | 'frameId' | 'createdAt' | 'expiresAt'
  >,
): Promise<StoredPendingSave> {
  const [tabId, frameId] = key.split(':').map(Number)
  const saved = await pendingSaveStore.upsert({
    ...pending,
    key,
    tabId,
    frameId,
  })
  await updateActionBadge()
  return saved
}

function pendingText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

type LoginSaveState = 'same' | 'different' | 'missing'

/**
 * Repli pour les versions de l’application antérieures à `check-login` :
 * compare via la recherche et le remplissage existants, sans redéployer le
 * desktop ni dupliquer les secrets dans le service worker au-delà du contrôle.
 */
async function compareExistingLogin(
  status: AppStatus,
  service: string,
  username: string,
  password: string,
): Promise<LoginSaveState | null> {
  const host = hostFromUrl(service) || service
  const result = await search(host, 'login')
  if (result.error) return null
  const candidates = (result.items ?? []).filter(
    (item): item is ExtensionLoginSummary =>
      'username' in item &&
      'host' in item &&
      item.username.trim().toLowerCase() === username.trim().toLowerCase() &&
      hostMatches(item.host, host),
  )
  if (candidates.length === 0) return 'missing'

  let compared = false
  for (const candidate of candidates) {
    const fetched = await fetchCredentials(candidate.id, service, status)
    if (!fetched.credentials || fetched.credentials.kind !== 'login') continue
    compared = true
    if (fetched.credentials.password === password) return 'same'
  }
  return compared ? 'different' : null
}

async function loginSaveState(
  status: AppStatus,
  /** Origine de la page si connue (voir `serviceFor`), sinon l’hôte. */
  host: string,
  username: string,
  password: string,
): Promise<LoginSaveState | null> {
  if (status.mode === 'native') {
    if (!status.paired || !status.unlocked) return null
    const result = await nativeCheckLogin({ host, username, password })
    if (result.state) return result.state
    return compareExistingLogin(status, host, username, password)
  }
  if (!status.appOpen || !status.tabId || !status.unlocked) return null
  const proof = await proveTabAccess(status.tabId, 'checkLogin')
  if (proof.error) return null

  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: (values: { host: string; username: string; password: string }) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              checkLogin?: (
                input: typeof values,
              ) => Promise<'same' | 'different' | 'missing' | null>
            }
          }
        ).__coffreExtension
        return bridge?.checkLogin ? bridge.checkLogin(values) : null
      },
      args: [{ host, username, password }],
    })
    const state = result?.result
    if (state === 'same' || state === 'different' || state === 'missing') {
      return state
    }
  } catch {
    // Ancienne version de l’application : repli ci-dessous.
  }
  return compareExistingLogin(status, host, username, password)
}

/**
 * Retrouve la connexion visée par un changement de mot de passe. Le
 * formulaire ne contient pas toujours l’identifiant : on s’appuie alors sur la
 * dernière connexion remplie dans l’onglet, ou sur l’unique connexion de
 * l’hôte. Un doute laisse la main à l’assistant de l’application.
 */
async function changePasswordTarget(
  tabId: number,
  host: string,
  username: string,
): Promise<ExtensionLoginSummary | null> {
  const result = await search(host, 'login', false)
  if (result.error) return null
  const candidates = (result.items ?? []).filter(
    (item): item is ExtensionLoginSummary =>
      'username' in item && hostMatches(item.host, host),
  )
  const recent = await recentSelectionStore.get(tabId)
  return chooseChangePasswordTarget(candidates, {
    username,
    recentItemId:
      recent && hostMatches(recent.host, host) ? recent.itemId : undefined,
  })
}

async function formSubmitted(
  sender: chrome.runtime.MessageSender,
  message: ExtensionMessage,
): Promise<{ prompt: boolean; offerId?: string; error?: string }> {
  const tabId = sender.tab?.id
  const frameId = sender.frameId
  if (!Number.isInteger(tabId) || !Number.isInteger(frameId)) {
    return { prompt: false, error: 'invalid' }
  }
  const host =
    typeof message.host === 'string'
      ? hostFromUrl(message.host) || message.host.trim().toLowerCase()
      : ''
  if (!host) return { prompt: false }
  if (!(await saveAllowedForHost(host))) return { prompt: false }
  const kind: ExtensionAutofillKind =
    message.formKind === 'card' || message.formKind === 'identity'
      ? message.formKind
      : 'login'
  const url = typeof message.url === 'string' ? message.url : ''
  const base = {
    host,
    kind,
    url,
    username: '',
    password: '',
  }

  let pending: Omit<
    StoredPendingSave,
    'id' | 'key' | 'tabId' | 'frameId' | 'createdAt' | 'expiresAt'
  >
  if (kind === 'card') {
    const card = message.card ?? {}
    const number = pendingText(card.number, 40).replace(/\s+/g, '')
    if (!number) return { prompt: false }
    const cardholder = pendingText(card.cardholder, 200)
    const expiry = pendingText(card.expiry, 20)
    const last4 = number.slice(-4)
    pending = {
      ...base,
      label: cardholder || `Carte •••• ${last4}`,
      detail: `•••• ${last4}${expiry ? ` · ${expiry}` : ''}`,
      card: {
        cardholder,
        number,
        expiry,
        cvc: pendingText(card.cvc, 8),
        pin: pendingText(card.pin, 12),
        brand: pendingText(card.brand, 40),
      },
    }
  } else if (kind === 'identity') {
    const identity = message.identity ?? {}
    const firstName = pendingText(identity.firstName, 200)
    const lastName = pendingText(identity.lastName, 200)
    const fullName = pendingText(identity.fullName, 400)
    const email = pendingText(identity.email, 500)
    const name = [firstName, lastName].filter(Boolean).join(' ').trim() || fullName
    if (!name && !email) return { prompt: false }
    pending = {
      ...base,
      label: name || email,
      detail: email,
      identity: {
        fullName,
        firstName,
        lastName,
        email,
        phone: pendingText(identity.phone, 100),
        address: pendingText(identity.address, 500),
        city: pendingText(identity.city, 200),
        postalCode: pendingText(identity.postalCode, 40),
        country: pendingText(identity.country, 200),
      },
    }
  } else {
    const username = pendingText(message.username, 500)
    const password = typeof message.password === 'string' ? message.password : ''
    if (!password) return { prompt: false }
    pending = {
      ...base,
      label: username || host,
      detail: '',
      username,
      password,
    }
  }

  const status = await readStatus()
  const canSave =
    status.mode === 'native'
      ? Boolean(status.paired && status.unlocked)
      : Boolean(status.appOpen && status.unlocked)
  if (!canSave) return { prompt: false }

  if (kind === 'login') {
    if (!pending.username) {
      // Seconde étape d'une connexion en deux étapes (A09) : l'écran du mot
      // de passe n'a pas de champ identifiant. On réunit le mot de passe
      // soumis à l'identifiant de première étape mémorisé pour cet onglet
      // et ce site, en un seul compte. Sans identifiant mémorisé et sans
      // champ identifiant du tout, aucune proposition n'est créée
      // (comportement d'origine des pages à mot de passe seul) ; un champ
      // présent mais vide garde le comportement d'origine ci-dessous.
      const stashed = await consumeFirstStepUsername(tabId as number, host)
      if (stashed) {
        pending.username = stashed
        pending.label = stashed
      } else if (message.missingUsername === true) {
        return { prompt: false }
      }
    }
    if (message.formKind === 'change-password') {
      const target = await changePasswordTarget(
        tabId as number,
        host,
        pending.username,
      )
      if (!target) return { prompt: false }
      pending.username = target.username
      pending.label = target.username || target.title || host
      pending.itemId = target.id
      pending.update = true
    }
    const state = await loginSaveState(
      status,
      serviceFor(host, url),
      pending.username,
      pending.password,
    )
    if (state === 'same') return { prompt: false }
    if (state === 'different') pending.update = true
    const assessment = await assessHost({
      host,
      url,
      username: pending.username,
      mode: 'save',
    })
    if (assessment && assessment.signals.length > 0) {
      pending.phishing = assessment
    }
  }

  const saved = await setPendingSave(
    saveKey(tabId as number, frameId as number),
    pending,
  )
  // E2 : après une redirection, la page d’arrivée a pu demander le bandeau
  // avant la fin de cette vérification. Le cadre principal le redemande ; il
  // ne l’affiche que si l’hôte correspond (GET_PENDING_BANNER).
  void api.tabs
    .sendMessage(tabId as number, { type: 'COFFRE_REFRESH_SAVE_BANNER' }, {
      frameId: 0,
    })
    .catch(() => undefined)
  return { prompt: true, offerId: saved.id }
}

async function saveCredentials(
  input: {
    host: string
    username: string
    password: string
    /** Connexion existante ciblée par un changement de mot de passe. */
    itemId?: string
    overridePhishing?: boolean
  },
): Promise<{ ok?: boolean; updated?: boolean; itemId?: string; error?: string }> {
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired) return { error: 'needs-pairing' }
    if (!status.unlocked) return { error: tabLockedError(status) }
    return nativeSaveLogin(input)
  }
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'saveLogin')
  if (proof.error) return { error: proof.error }

  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (values: {
        host: string
        username: string
        password: string
        title: string
        itemId?: string
      }) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              saveLogin?: (input: {
                host: string
                username: string
                password: string
                title?: string
                itemId?: string
                overridePhishing?: boolean
              }) => Promise<{ id: string; updated: boolean } | null>
            }
          }
        ).__coffreExtension
        if (!bridge?.saveLogin) return null
        return bridge.saveLogin(values)
      },
      args: [{ ...input, title: input.host }],
    })
    const saved = result?.result as
      | { id: string; updated: boolean }
      | null
      | undefined
    if (!saved) return { error: 'save-failed' }
    return { ok: true, updated: saved.updated, itemId: saved.id }
  } catch {
    return { error: 'permission' }
  }
}

async function saveCard(
  input: ExtensionCardSaveInput,
): Promise<{ ok?: boolean; updated?: boolean; itemId?: string; error?: string }> {
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired) return { error: 'needs-pairing' }
    if (!status.unlocked) return { error: tabLockedError(status) }
    return nativeSaveCard(input)
  }
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'saveCard')
  if (proof.error) return { error: proof.error }

  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (values: {
        title?: string
        cardholder: string
        number: string
        expiry: string
        cvc?: string
        pin?: string
        brand?: string
      }) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              saveCard?: (input: {
                title?: string
                cardholder: string
                number: string
                expiry: string
                cvc?: string
                pin?: string
                brand?: string
              }) => Promise<{ id: string; updated: boolean } | null>
            }
          }
        ).__coffreExtension
        if (!bridge?.saveCard) return null
        return bridge.saveCard(values)
      },
      args: [input],
    })
    const saved = result?.result as
      | { id: string; updated: boolean }
      | null
      | undefined
    if (!saved) return { error: 'save-failed' }
    return { ok: true, updated: saved.updated, itemId: saved.id }
  } catch {
    return { error: 'permission' }
  }
}

async function saveIdentity(
  input: ExtensionIdentitySaveInput,
): Promise<{ ok?: boolean; updated?: boolean; itemId?: string; error?: string }> {
  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired) return { error: 'needs-pairing' }
    if (!status.unlocked) return { error: tabLockedError(status) }
    return nativeSaveIdentity(input)
  }
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'saveIdentity')
  if (proof.error) return { error: proof.error }

  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (values: {
        title?: string
        fullName: string
        firstName: string
        lastName: string
        email: string
        phone: string
        address: string
        city: string
        postalCode: string
        country: string
      }) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              saveIdentity?: (input: {
                title?: string
                fullName: string
                firstName: string
                lastName: string
                email: string
                phone: string
                address: string
                city: string
                postalCode: string
                country: string
              }) => Promise<{ id: string; updated: boolean } | null>
            }
          }
        ).__coffreExtension
        if (!bridge?.saveIdentity) return null
        return bridge.saveIdentity(values)
      },
      args: [input],
    })
    const saved = result?.result as
      | { id: string; updated: boolean }
      | null
      | undefined
    if (!saved) return { error: 'save-failed' }
    return { ok: true, updated: saved.updated, itemId: saved.id }
  } catch {
    return { error: 'permission' }
  }
}

async function savePendingEntry(
  pending: StoredPendingSave,
  username = pending.username,
  overridePhishing = false,
): Promise<{
  ok?: boolean
  updated?: boolean
  error?: string
  phishing?: PhishingAssessment
}> {
  if (!(await saveAllowedForHost(pending.host))) {
    await clearPendingSave(pending.key)
    return { error: 'excluded' }
  }
  if (pending.phishing && pending.phishing.signals.length > 0) {
    if (!overridePhishing) {
      return { error: 'phishing-warning', phishing: pending.phishing }
    }
    void recordPhishingChoice({
      host: pending.host,
      signals: pending.phishing.signals.map((signal) => signal.code),
      choice: 'continue',
    })
  }
  const result =
    pending.kind === 'card' && pending.card
      ? await saveCard(pending.card)
      : pending.kind === 'identity' && pending.identity
        ? await saveIdentity(pending.identity)
        : await saveCredentials({
            host: serviceFor(pending.host, pending.url),
            username,
            password: pending.password,
            itemId: pending.itemId,
            overridePhishing,
          })
  if (result.ok) {
    await clearPendingSave(pending.key)
  }
  return result
}

async function menuSave(
  tabId: number,
  frameId: number,
  overridePhishing = false,
): Promise<{
  ok?: boolean
  updated?: boolean
  error?: string
  phishing?: PhishingAssessment
}> {
  if (!validTabFrame(tabId, frameId)) return { error: 'invalid' }
  const pending = await pendingSaveStore.get(saveKey(tabId, frameId))
  if (!pending) return { error: 'no-pending' }
  return savePendingEntry(pending, pending.username, overridePhishing)
}

type PasskeyKind = 'create' | 'get'
type PasskeyDecision = 'approve' | 'decline' | 'timeout' | 'confirmation-failed'

interface PendingPasskeyRequest {
  id: string
  kind: PasskeyKind
  tabId: number
  frameId: number
  host: string
  origin: string
  rpId: string
  userName: string
  challenge: string
  allowCredentials: string[]
  excludeCredentials: string[]
  windowId?: number
  timer?: ReturnType<typeof setTimeout>
  keepAlive?: ReturnType<typeof setInterval>
  resolve: (decision: PasskeyDecision) => void
}

const pendingPasskeys = new Map<string, PendingPasskeyRequest>()
const PASSKEY_REQUEST_PATTERN = /^[A-Za-z0-9_-]{8,64}$/
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/
const PASSKEY_TIMEOUT_MS = 120_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

async function validPasskeyRpId(
  rpId: string,
  origin: string,
): Promise<boolean> {
  try {
    return await isValidRpId(rpId, origin)
  } catch {
    return false
  }
}

function credentialIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (entry): entry is string =>
        typeof entry === 'string' &&
        entry.length > 0 &&
        entry.length <= 1024 &&
        BASE64URL_PATTERN.test(entry),
    )
    .slice(0, 50)
}

function requestOrigin(sender: chrome.runtime.MessageSender): string {
  const raw = sender.url ?? sender.tab?.url ?? ''
  try {
    return new URL(raw).origin
  } catch {
    return ''
  }
}

function isPasskeyPage(sender: chrome.runtime.MessageSender): boolean {
  const page = api.runtime.getURL('passkey.html')
  return (
    typeof sender.url === 'string' &&
    (sender.url === page || sender.url.startsWith(`${page}?`))
  )
}

function isExtensionPage(sender: chrome.runtime.MessageSender): boolean {
  return (
    typeof sender.url === 'string' &&
    sender.url.startsWith(api.runtime.getURL(''))
  )
}

function isSaveBannerPage(sender: chrome.runtime.MessageSender): boolean {
  const page = api.runtime.getURL('save-banner.html')
  return (
    typeof sender.url === 'string' &&
    (sender.url === page || sender.url.startsWith(`${page}?`))
  )
}

function isMenuPage(sender: chrome.runtime.MessageSender): boolean {
  const page = api.runtime.getURL('menu.html')
  return (
    typeof sender.url === 'string' &&
    (sender.url === page || sender.url.startsWith(`${page}?`))
  )
}

const OFFER_ID_PATTERN = /^[a-f0-9-]{8,64}$/i

function closePasskeyWindow(request: PendingPasskeyRequest): void {
  if (typeof request.windowId === 'number') {
    void api.windows.remove(request.windowId).catch(() => undefined)
  }
}

function decidePasskey(id: string, decision: PasskeyDecision): boolean {
  const request = pendingPasskeys.get(id)
  if (!request) return false
  pendingPasskeys.delete(id)
  if (request.timer) clearTimeout(request.timer)
  if (request.keepAlive) clearInterval(request.keepAlive)
  closePasskeyWindow(request)
  request.resolve(decision)
  return true
}

async function requestPasskeyApproval(
  request: PendingPasskeyRequest,
): Promise<PasskeyDecision> {
  return new Promise((resolve) => {
    request.resolve = resolve
    pendingPasskeys.set(request.id, request)
    request.timer = setTimeout(
      () => decidePasskey(request.id, 'timeout'),
      PASSKEY_TIMEOUT_MS,
    )
    // Une fenêtre de confirmation laisse le service worker inactif : ce petit
    // appel périodique évite qu’il soit suspendu avant la décision.
    request.keepAlive = setInterval(() => {
      void api.storage.local.get('coffre-passkey-keepalive').catch(() => undefined)
    }, 20_000)

    void (async () => {
      try {
        const created = await api.windows.create({
          url: `${api.runtime.getURL('passkey.html')}?id=${encodeURIComponent(
            request.id,
          )}`,
          type: 'popup',
          width: 430,
          height: 560,
          focused: true,
        })
        const entry = pendingPasskeys.get(request.id)
        if (!entry) {
          if (typeof created?.id === 'number') {
            void api.windows.remove(created.id).catch(() => undefined)
          }
          return
        }
        entry.windowId = created?.id
        if (typeof created?.id !== 'number') {
          decidePasskey(request.id, 'confirmation-failed')
        }
      } catch {
        decidePasskey(request.id, 'confirmation-failed')
      }
    })()
  })
}

async function passkeyCreateFromTab(
  status: AppStatus,
  input: ExtensionPasskeyCreateInput,
): Promise<{ result?: ExtensionPasskeyCreateResult; error?: string }> {
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'passkeyCreate')
  if (proof.error) return { error: proof.error }
  try {
    const [injected] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (values: ExtensionPasskeyCreateInput) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              passkeyCreate?: (
                input: ExtensionPasskeyCreateInput,
              ) => Promise<ExtensionPasskeyCreateResult | null>
            }
          }
        ).__coffreExtension
        if (!bridge?.passkeyCreate) return null
        return bridge.passkeyCreate(values)
      },
      args: [input],
    })
    const result = injected?.result as
      | ExtensionPasskeyCreateResult
      | null
      | undefined
    return result ? { result } : { error: 'passkey-failed' }
  } catch {
    return { error: 'permission' }
  }
}

async function passkeyGetFromTab(
  status: AppStatus,
  input: ExtensionPasskeyGetInput,
): Promise<{ result?: ExtensionPasskeyGetResult | null; error?: string }> {
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'passkeyGet')
  if (proof.error) return { error: proof.error }
  try {
    const [injected] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (values: ExtensionPasskeyGetInput) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              passkeyGet?: (
                input: ExtensionPasskeyGetInput,
              ) => Promise<ExtensionPasskeyGetResult | null>
            }
          }
        ).__coffreExtension
        if (!bridge?.passkeyGet) return null
        return bridge.passkeyGet(values)
      },
      args: [input],
    })
    const result = injected?.result as
      | ExtensionPasskeyGetResult
      | null
      | undefined
    return result === null || result === undefined
      ? { result: null }
      : { result }
  } catch {
    return { error: 'permission' }
  }
}

async function passkeyRequest(
  sender: chrome.runtime.MessageSender,
  message: ExtensionMessage,
): Promise<unknown> {
  const context = await contentContext(sender)
  if (!context) return { error: 'invalid' }
  const kind =
    message.kind === 'create' || message.kind === 'get' ? message.kind : null
  const requestId =
    typeof message.requestId === 'string' ? message.requestId : ''
  if (!kind || !PASSKEY_REQUEST_PATTERN.test(requestId)) {
    return { error: 'invalid' }
  }
  if (
    [...pendingPasskeys.values()].some(
      (entry) =>
        entry.tabId === context.tabId && entry.frameId === context.frameId,
    )
  ) {
    return { error: 'busy' }
  }

  const payload = isRecord(message.payload) ? message.payload : null
  if (!payload) return { error: 'invalid' }
  const rpId =
    typeof payload.rpId === 'string' ? payload.rpId.trim().toLowerCase() : ''
  const challenge =
    typeof payload.challenge === 'string' ? payload.challenge : ''
  if (
    !rpId ||
    rpId.length > 253 ||
    !challenge ||
    challenge.length > 2048 ||
    !BASE64URL_PATTERN.test(challenge)
  ) {
    return { error: 'invalid' }
  }

  const origin = requestOrigin(sender)
  if (!origin || !(await validPasskeyRpId(rpId, origin))) {
    return { error: 'invalid-rp' }
  }

  const status = await readStatus()
  if (status.mode === 'native') {
    if (!status.paired) return { error: 'needs-pairing' }
    if (!status.unlocked) return { error: tabLockedError(status) }
  } else {
    if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
    if (!status.unlocked) return { error: tabLockedError(status) }
  }

  const userName =
    typeof payload.userName === 'string'
      ? payload.userName.trim().slice(0, 500)
      : ''
  const userHandle =
    typeof payload.userHandle === 'string' &&
    payload.userHandle.length <= 500 &&
    BASE64URL_PATTERN.test(payload.userHandle)
      ? payload.userHandle
      : ''
  const allowCredentials = credentialIdList(payload.allowCredentials)
  const excludeCredentials = credentialIdList(payload.excludeCredentials)

  const request: PendingPasskeyRequest = {
    id: requestId,
    kind,
    tabId: context.tabId,
    frameId: context.frameId,
    host: context.host,
    origin,
    rpId,
    userName,
    challenge,
    allowCredentials,
    excludeCredentials,
    resolve: () => undefined,
  }

  const decision = await requestPasskeyApproval(request)
  if (decision === 'decline') return { fallback: true }
  if (decision === 'timeout' || decision === 'confirmation-failed') {
    return { fallback: true }
  }

  if (kind === 'create') {
    const input: ExtensionPasskeyCreateInput = {
      rpId,
      origin,
      challenge,
      userName,
      userHandle: userHandle || undefined,
      excludeCredentials,
    }
    const response =
      status.mode === 'native'
        ? await nativePasskeyCreate(input)
        : await passkeyCreateFromTab(status, input)
    if (response.error) return { error: response.error }
    if (!response.result) return { error: 'passkey-failed' }
    return { result: response.result }
  }

  const input: ExtensionPasskeyGetInput = {
    rpId,
    origin,
    challenge,
    allowCredentials,
  }
  const response =
    status.mode === 'native'
      ? await nativePasskeyGet(input)
      : await passkeyGetFromTab(status, input)
  if (response.error) return { error: response.error }
  if (response.result === null || response.result === undefined) {
    return { fallback: true }
  }
  return { result: response.result }
}

async function contentContext(
  sender: chrome.runtime.MessageSender,
): Promise<{
  tabId: number
  frameId: number
  host: string
  topHost: string
  url: string
} | null> {
  const tabId = sender.tab?.id
  const frameId = sender.frameId
  if (!Number.isInteger(tabId) || !Number.isInteger(frameId)) return null
  const url = sender.url ?? sender.tab?.url ?? ''
  const host = hostFromUrl(url)
  if (!host) return null
  return {
    tabId: tabId as number,
    frameId: frameId as number,
    host,
    topHost: sender.tab?.url ? hostFromUrl(sender.tab.url) : '',
    url: url.slice(0, 2048),
  }
}

/**
 * Appairage du mode Web (P20) : l’extension génère sa paire, l’onglet Coffre
 * déverrouillé affiche un code lié aux deux clés publiques et attend
 * l’autorisation explicite dans l’application. La clé de session dérivée est
 * stockée liée à l’origine configurée ; changer d’adresse exigera un nouvel
 * appairage. Une application v2 est refusée explicitement (`web-outdated`).
 */
async function webPair(): Promise<{
  ok?: true
  error?: string
  code?: string
  volatile?: boolean
}> {
  const appUrl = await getAppUrl()
  const tab = await findAppTab(appUrl)
  if (!tab?.id) return { error: 'app-closed' }
  const probe = await probeTabBridge(tab.id)
  if (!probe) return { error: 'locked' }
  if (probe.version !== EXTENSION_BRIDGE_VERSION || !probe.webPair) {
    return { error: 'web-outdated' }
  }

  // Déjà appairé à cette origine et preuve valide : ne pas remplacer une
  // clé qui fonctionne parce que l’utilisateur a recliqué sur « Associer ».
  if (await loadWebBridgeEntry(appUrl)) {
    const proof = await proveTabAccess(tab.id, 'search')
    if (!proof.error) return { ok: true }
  }

  const pair = await createBridgeKeyPair()
  interface WebPairBeginPageResult {
    pairId?: unknown
    publicKey?: unknown
    code?: unknown
  }
  let begin: WebPairBeginPageResult | null = null
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: async (publicKey: string) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              webPairBegin?: (input: {
                publicKey: string
              }) => Promise<{
                pairId: string
                publicKey: string
                code: string
              } | null>
            }
          }
        ).__coffreExtension
        return bridge?.webPairBegin
          ? bridge.webPairBegin({ publicKey })
          : null
      },
      args: [pair.publicKey],
    })
    begin =
      (result?.result as WebPairBeginPageResult | null | undefined) ?? null
  } catch {
    return { error: 'pair-rejected' }
  }
  if (
    !begin ||
    typeof begin.pairId !== 'string' ||
    typeof begin.publicKey !== 'string' ||
    typeof begin.code !== 'string'
  ) {
    return { error: 'pair-rejected' }
  }
  const appPublicKey = begin.publicKey
  const pairId = begin.pairId
  // Le code affiché doit être celui du transcript des deux clés reçues : une
  // clé substituée en route donne un code différent et l’appairage s’arrête.
  const expectedCode = await computeWebPairingCode(appPublicKey, pair.publicKey)
  if (begin.code !== expectedCode) return { error: 'pair-protocol' }

  const fingerprint = await bridgePublicKeyFingerprint(pair.publicKey)
  void api.runtime
    .sendMessage({
      type: 'PAIRING_CODE',
      code: begin.code,
      fingerprint,
      channel: 'web',
    })
    .catch(() => undefined)

  const deadline = Date.now() + WEB_PAIRING_TTL_MS + 5_000
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 400))
    let status: unknown
    try {
      const [result] = await api.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: async (id: string) => {
          const bridge = (
            window as unknown as {
              __coffreExtension?: {
                webPairStatus?: (pairId: string) => Promise<string>
              }
            }
          ).__coffreExtension
          return bridge?.webPairStatus ? bridge.webPairStatus(id) : 'expired'
        },
        args: [pairId],
      })
      status = result?.result
    } catch {
      return { error: 'pair-rejected' }
    }
    if (status === 'accepted') {
      const key = await deriveBridgeSessionKey(
        pair.privateKey,
        pair.publicKey,
        appPublicKey,
      )
      const persisted = await storeWebBridgeEntry(appUrl, key, appPublicKey)
      return {
        ok: true,
        code: begin.code,
        ...(persisted ? {} : { volatile: true }),
      }
    }
    if (status === 'rejected') return { error: 'pair-rejected' }
    if (status === 'expired') return { error: 'pair-expired' }
  }
  return { error: 'pair-expired' }
}
/**
 * Déverrouillage demandé depuis l’extension.
 *
 * Le mot de passe maître n’est jamais demandé ni transmis ici : l’application
 * desktop affiche sa propre fenêtre (Touch ID ou saisie), ou l’onglet Coffre
 * Web est ouvert. L’extension se contente ensuite d’interroger l’état.
 */
async function requestUnlock(): Promise<{
  ok?: boolean
  pending?: boolean
  mode?: 'native' | 'tab'
  error?: string
}> {
  const nativeEnabled = usesNativeBridge((await loadSettings()).appMode)
  const native = nativeEnabled ? await nativeStatus() : null
  if (native) {
    if (!native.paired) return { error: 'needs-pairing' }
    if (native.unlocked) return { ok: true, mode: 'native' }
    const result = await nativeUnlock()
    if (result.error === 'needs-pairing') return result
    if (!result.error) {
      return { ok: true, pending: result.pending === true, mode: 'native' }
    }
    const opened = await openApp()
    if (!opened.ok) return { error: opened.error ?? 'native-unavailable' }
    return { ok: true, pending: true, mode: 'tab' }
  }

  const tabStatus = await readTabStatus()
  if (tabStatus.appOpen && tabStatus.unlocked) {
    return { ok: true, mode: 'tab' }
  }

  // L’application desktop peut être fermée : l’hôte natif la démarre
  // uniquement sur ce clic explicite (drapeau `launch`), jamais pour une
  // simple lecture d’état. Le mode Web n’y touche jamais.
  if (nativeEnabled) {
    const launched = await nativeUnlock()
    if (launched.ok || launched.pending) {
      return { ok: true, pending: launched.pending === true, mode: 'native' }
    }
    if (launched.error === 'needs-pairing') return launched
  }

  const opened = await openApp()
  if (!opened.ok) return { error: opened.error ?? 'native-unavailable' }
  return { ok: true, pending: true, mode: 'tab' }
}

const WELCOME_NOTICE_VERSION = '0.9.0'

async function openWelcome(mode: 'install' | 'update'): Promise<void> {
  try {
    await api.tabs.create({
      url: api.runtime.getURL(`welcome.html?mode=${mode}`),
    })
  } catch {
    // L’accueil reste accessible depuis les réglages.
  }
}

async function openApp(): Promise<{ ok: boolean; error?: string }> {
  const settings = await loadSettings()
  if (usesNativeBridge(settings.appMode)) {
    const native = await nativeStatus()
    if (native) {
      await nativeFocus()
      return { ok: true }
    }
    // L’application desktop peut être fermée : l’hôte natif la démarre.
    if (await nativeOpen()) return { ok: true }
    if (settings.appMode === 'desktop') {
      // Mode desktop explicite : ne jamais ouvrir silencieusement l’application
      // Web à la place de l’application choisie.
      return { ok: false, error: 'native-unavailable' }
    }
  }
  const appUrl = await getAppUrl()
  const tab = await findAppTab(appUrl)
  if (tab?.id) {
    await api.tabs.update(tab.id, { active: true })
    if (typeof tab.windowId === 'number') {
      await api.windows.update(tab.windowId, { focused: true })
    }
    return { ok: true }
  }
  await api.tabs.create({ url: appUrl })
  return { ok: true }
}

async function aliasForHost(
  host: string,
): Promise<{ alias?: string; error?: string }> {
  const status = await readStatus()
  if (status.mode === 'native') return { error: 'unsupported' }
  if (!status.appOpen || !status.tabId) return { error: 'app-closed' }
  if (!status.unlocked) return { error: tabLockedError(status) }
  const proof = await proveTabAccess(status.tabId, 'generateAlias')
  if (proof.error) return { error: proof.error }
  try {
    const [result] = await api.scripting.executeScript({
      target: { tabId: status.tabId },
      world: 'MAIN',
      func: async (site: string) => {
        const bridge = (
          window as unknown as {
            __coffreExtension?: {
              generateAlias?: (site: string) => Promise<string | null>
            }
          }
        ).__coffreExtension
        return bridge?.generateAlias ? bridge.generateAlias(site) : null
      },
      args: [host],
    })
    const alias = result?.result as string | null | undefined
    return alias ? { alias } : { error: 'alias' }
  } catch {
    return { error: 'permission' }
  }
}

let contextMenuQueue: Promise<void> = Promise.resolve()
let lastContextMenuModel: ContextMenuEntry[] = []

function contextMenuTitle(entry: ContextMenuEntry): string {
  return entry.title || (entry.titleKey ? t(entry.titleKey) : '')
}

async function rebuildContextMenus(): Promise<void> {
  try {
    await api.contextMenus.removeAll()
  } catch {
    // Le navigateur peut ne pas exposer l’API malgré la permission.
    return
  }
  const status = await readStatus()
  const settings = await loadSettings()
  const [tab] = await api.tabs.query({ active: true, currentWindow: true })
  const host = tab?.url ? hostFromUrl(tab.url) : ''
  const fillAllowed = !isSiteExcluded(settings.neverFillSites, host)
  const available =
    status.unlocked &&
    !(status.mode === 'native' && status.paired === false)

  let logins: ExtensionAutofillSummary[] = []
  let cards: ExtensionAutofillSummary[] = []
  let identities: ExtensionAutofillSummary[] = []
  if (available) {
    if (host) {
      const result = await search(host, 'login')
      logins = result.items ?? []
    }
    const cardResult = await search('', 'card')
    cards = cardResult.items ?? []
    const identityResult = await search('', 'identity')
    identities = identityResult.items ?? []
  }

  const model = buildContextMenuModel({
    unlocked: available,
    fillAllowed,
    host,
    logins,
    cards,
    identities,
  })
  lastContextMenuModel = model
  for (const entry of model) {
    try {
      const properties = {
        id: entry.id,
        title: contextMenuTitle(entry),
        ...(entry.parentId
          ? { parentId: entry.parentId }
          : { contexts: entry.contexts ?? ['all'] }),
        enabled: entry.enabled !== false,
      } as unknown as chrome.contextMenus.CreateProperties
      api.contextMenus.create(properties)
    } catch {
      // Un identifiant en double ne doit pas interrompre tout le menu.
    }
  }
}

function scheduleContextMenus(): void {
  contextMenuQueue = contextMenuQueue
    .then(() => rebuildContextMenus())
    .catch(() => undefined)
}

const CONTEXT_ITEM_ID = /^[A-Za-z0-9_-]{1,128}$/

async function contextMenuFill(
  tab: chrome.tabs.Tab,
  frameId: number,
  pageUrl: string,
  itemId: string,
  kind: ExtensionAutofillKind,
): Promise<boolean> {
  // L’hôte est celui du cadre cliqué, pas celui de l’onglet : un remplissage
  // dans une iframe est vérifié contre l’origine de l’iframe.
  const host = pageUrl ? hostFromUrl(pageUrl) : ''
  if (!tab.id || !host || !CONTEXT_ITEM_ID.test(itemId)) {
    flashActionBadge()
    return false
  }
  if (!(await ensureContentScript(tab.id, frameId))) {
    flashActionBadge()
    return false
  }
  const response = await menuFill(tab.id, frameId, host, pageUrl, itemId, kind)
  if (response.ok) return true
  if (response.error === 'phishing-warning') {
    // Q1 : le menu dans le champ affiche l’avertissement et laisse choisir.
    if (await openMenuInTab(tab.id, kind, frameId)) return true
  }
  flashActionBadge()
  return false
}

async function insertAliasInTab(
  tab: chrome.tabs.Tab,
  frameId: number,
): Promise<boolean> {
  if (!tab.id) {
    flashActionBadge()
    return false
  }
  const host = tab.url ? hostFromUrl(tab.url) : ''
  if (!host) {
    flashActionBadge()
    return false
  }
  const result = await aliasForHost(host)
  if (!result.alias) {
    flashActionBadge()
    return false
  }
  if (!(await ensureContentScript(tab.id, frameId))) {
    flashActionBadge()
    return false
  }
  try {
    const response = (await api.tabs.sendMessage(
      tab.id,
      { type: 'COFFRE_FILL_TEXT', text: result.alias },
      { frameId },
    )) as { ok?: boolean } | undefined
    if (response?.ok) return true
  } catch {
    // Le badge ci-dessous signale l’échec.
  }
  flashActionBadge()
  return false
}

async function onContextMenuClicked(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
): Promise<void> {
  const id = String(info.menuItemId)
  const frameId = info.frameId ?? 0
  if (id === 'unlock') {
    const result = await requestUnlock()
    if (result.error) flashActionBadge()
    scheduleContextMenus()
    void updateActionBadge()
    return
  }
  if (id === 'open-app' || id === 'add-site') {
    await openApp()
    return
  }
  if (!tab) return flashActionBadge()
  const pageUrl = (info.frameUrl || info.pageUrl || tab.url || '').slice(0, 2048)

  if (id === 'fill-login-choose') {
    if (!(await openMenuInTab(tab.id ?? -1, 'login', frameId))) {
      flashActionBadge()
    }
    return
  }
  if (id === 'fill-card') {
    if (!(await openMenuInTab(tab.id ?? -1, 'card', frameId))) {
      flashActionBadge()
    }
    return
  }
  if (id === 'fill-identity') {
    if (!(await openMenuInTab(tab.id ?? -1, 'identity', frameId))) {
      flashActionBadge()
    }
    return
  }
  if (id === 'generate-password') {
    if (tab.id) {
      await generateAndFillPassword(tab.id, tab.url ?? '', frameId)
    }
    return
  }
  if (id === 'insert-alias') {
    await insertAliasInTab(tab, frameId)
    return
  }
  if (id.startsWith('fill-login:')) {
    await contextMenuFill(
      tab,
      frameId,
      pageUrl,
      id.slice('fill-login:'.length),
      'login',
    )
    return
  }
  if (id.startsWith('fill-card:')) {
    await contextMenuFill(
      tab,
      frameId,
      pageUrl,
      id.slice('fill-card:'.length),
      'card',
    )
    return
  }
  if (id.startsWith('fill-identity:')) {
    await contextMenuFill(
      tab,
      frameId,
      pageUrl,
      id.slice('fill-identity:'.length),
      'identity',
    )
  }
}

const CONTENT_SCRIPT_MESSAGES = new Set<string>([
  'AUTOFILL_ON_LOAD',
  'CONTENT_CONTEXT',
  'FIRST_STEP_USERNAME',
  'FORM_SUBMITTED',
  'GET_PENDING_BANNER',
  'MENU_PROOF_MINT',
  'MENU_PROOF_REVOKE',
  'MENU_REGISTER',
  'PASSKEY_CANCEL',
  'PASSKEY_REQUEST',
])

interface MenuTokenContext {
  tabId: number
  frameId: number
  host: string
  topHost: string
  url: string
  kind: ExtensionAutofillKind
  mode: string
  expiresAt: number
}

const MENU_TOKEN_TTL_MS = 120_000
const MENU_TOKEN_PATTERN = /^[a-f0-9]{32}$/
const menuTokens = new Map<string, MenuTokenContext>()

function pruneMenuTokens(): void {
  const now = Date.now()
  for (const [token, context] of menuTokens) {
    if (context.expiresAt < now) menuTokens.delete(token)
  }
}

/**
 * Preuves de visibilité (P16) : le content script atteste que la surface du
 * menu est visible, stable et au premier plan ; le service worker n’exécute
 * une action libérant un secret depuis cette surface (remplissage, détails
 * d’une connexion, enregistrement…) qu’avec une preuve
 * fraîche et à usage unique. Une surface ouverte dans son propre onglet
 * d’extension (parcours de test) est de confiance : aucune page ne peut s’y
 * superposer — même modèle que menuContextFor.
 */
interface MenuProof {
  surface: 'menu' | 'banner'
  purpose: string
  token: string
  offerId: string
  tabId: number
  frameId: number
  shownAt: number
  mintedAt: number
  expiresAt: number
}

const MENU_PROOF_TTL_MS = 3_000
const MENU_PROOF_MIN_DWELL_MS = 700
const MENU_PROOF_PURPOSES = new Set(['fill', 'signup', 'save', 'never', 'details'])
// Borne sur l’ancienneté de shownAt au mint : un horodatage arbitrairement
// ancien (qui satisferait d’emblée le délai minimal) ou futur est refusé.
const MENU_PROOF_MAX_SHOWN_AGE_MS = 600_000
const menuProofs = new Map<string, MenuProof>()

function pruneMenuProofs(): void {
  const now = Date.now()
  for (const [id, proof] of menuProofs) {
    if (proof.expiresAt < now) menuProofs.delete(id)
  }
}

function mintMenuProof(input: Omit<MenuProof, 'mintedAt' | 'expiresAt'>): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  const now = Date.now()
  menuProofs.set(id, { ...input, mintedAt: now, expiresAt: now + MENU_PROOF_TTL_MS })
  return id
}

function consumeMenuProof(
  proofId: unknown,
  expected: {
    surface: 'menu' | 'banner'
    purpose: string
    token?: string
    offerId?: string
    tabId?: number
    frameId?: number
  },
): { ok: true } | { error: string } {
  pruneMenuProofs()
  if (typeof proofId !== 'string' || !/^[a-f0-9]{32}$/.test(proofId)) {
    return { error: 'menu-not-visible' }
  }
  const proof = menuProofs.get(proofId)
  if (!proof) return { error: 'menu-not-visible' }
  menuProofs.delete(proofId)
  if (
    proof.surface !== expected.surface ||
    proof.purpose !== expected.purpose ||
    (expected.token !== undefined && proof.token !== expected.token) ||
    (expected.offerId !== undefined && proof.offerId !== expected.offerId) ||
    (expected.tabId !== undefined && proof.tabId !== expected.tabId) ||
    (expected.frameId !== undefined && proof.frameId !== expected.frameId)
  ) {
    return { error: 'menu-not-visible' }
  }
  if (proof.mintedAt - proof.shownAt < MENU_PROOF_MIN_DWELL_MS) {
    return { error: 'menu-not-stable' }
  }
  return { ok: true }
}

function revokeMenuProofs(surface: string, token: string, offerId: string): void {
  for (const [id, proof] of menuProofs) {
    if (proof.surface !== surface) continue
    if ((token && proof.token === token) || (offerId && proof.offerId === offerId)) {
      menuProofs.delete(id)
    }
  }
}

/** Vrai si la surface est l’onglet d’extension lui-même (surface de confiance). */
function isTopLevelSurfaceTab(
  sender: chrome.runtime.MessageSender,
  page: string,
): boolean {
  const tabUrl = sender.tab?.url ?? ''
  return tabUrl.startsWith(api.runtime.getURL(page))
}

function menuContextFor(
  sender: chrome.runtime.MessageSender,
  token: unknown,
): MenuTokenContext | null {
  if (!isMenuPage(sender) || typeof token !== 'string') return null
  if (!MENU_TOKEN_PATTERN.test(token)) return null
  const context = menuTokens.get(token)
  if (!context || context.expiresAt < Date.now()) {
    if (context) menuTokens.delete(token)
    return null
  }
  // Dans le cas normal, le menu est une iframe de l’onglet cible : son
  // `sender.tab` est celui de la page. Un menu ouvert dans son propre onglet
  // (parcours de test) est une page d’extension de confiance et peut utiliser
  // le contexte enregistré.
  const topLevelMenu =
    sender.tab?.url?.startsWith(api.runtime.getURL('menu.html')) ?? false
  if (!topLevelMenu && sender.tab?.id !== context.tabId) return null
  return context
}

async function handle(
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  // Les content scripts ne peuvent envoyer que les messages liés à leur page.
  // Tout le reste (recherche, détails, appairage, sauvegarde…) est réservé aux
  // pages de l’extension.
  if (!isExtensionPage(sender)) {
    if (!sender.tab || !CONTENT_SCRIPT_MESSAGES.has(message.type ?? '')) {
      return { error: 'forbidden' }
    }
  }
  const menuContext = menuContextFor(sender, message.token)
  if (isMenuPage(sender) && !menuContext) {
    return { error: 'forbidden' }
  }
  switch (message.type) {
    case 'GET_STATUS':
      return readStatus()
    case 'SEARCH':
      return search(message.query ?? '')
    case 'FILL':
      return fill(message.itemId ?? '', message.tabId)
    case 'DETAILS': {
      // Depuis le menu intégré à une page, la délivrance des détails
      // (mot de passe et TOTP à l’iframe d’extension) exige la même preuve
      // à usage unique que le remplissage : cohérence de l’invariant « preuve
      // avant tout secret depuis une surface intégrée ». Le secret reste dans
      // l’iframe d’origine extension, illisible par la page ; il s’agit de
      // cohérence, pas d’une exfiltration directe. Popup et surfaces dans
      // leur propre onglet d’extension restent exemptes.
      if (isMenuPage(sender) && !isTopLevelSurfaceTab(sender, 'menu.html')) {
        const detailsContext = menuContext
        if (!detailsContext) return { error: 'forbidden' }
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'menu',
          purpose: 'details',
          token: message.token,
          tabId: detailsContext.tabId,
          frameId: detailsContext.frameId,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      return itemDetails(
        message.itemId ?? '',
        menuContext?.host ?? message.host ?? '',
        menuContext?.url ?? message.url ?? '',
      )
    }
    case 'OPEN_APP':
    case 'FOCUS_APP':
      return openApp()
    case 'UNLOCK_REQUEST':
      return requestUnlock().finally(() => {
        scheduleContextMenus()
        void updateActionBadge()
      })
    case 'OPEN_SHORTCUTS': {
      // Firefox refuse d’ouvrir about:addons depuis une extension : il
      // fournit openShortcutSettings() (Firefox 137+).
      const commands = api.commands as
        | (typeof api.commands & { openShortcutSettings?: () => Promise<void> })
        | undefined
      if (commands?.openShortcutSettings) {
        try {
          await commands.openShortcutSettings()
          return { ok: true }
        } catch {
          return { error: 'shortcuts-page' }
        }
      }
      if (/Firefox/i.test(navigator.userAgent)) {
        return { error: 'shortcuts-page' }
      }
      try {
        await api.tabs.create({ url: 'chrome://extensions/shortcuts' })
        return { ok: true }
      } catch {
        return { error: 'shortcuts-page' }
      }
    }
    case 'RUN_COMMAND': {
      // Canal interne des tests de bout en bout : l’API `commands` ne permet
      // pas de déclencher une commande depuis Playwright. Il reste limité aux
      // pages d’extension et n’expose aucune opération nouvelle.
      // Seuls la popup et les pages d’extension ouvertes dans leur propre
      // onglet l’utilisent : jamais le menu ni le bandeau intégrés à un site.
      if (
        !isExtensionPage(sender) ||
        (sender.tab !== undefined &&
          !(sender.tab.url ?? '').startsWith(api.runtime.getURL('')))
      ) {
        return { error: 'forbidden' }
      }
      const command =
        typeof message.command === 'string' ? message.command : ''
      if (
        command !== 'fill-login' &&
        command !== 'generate-password' &&
        command !== 'fill-totp'
      ) {
        return { error: 'invalid' }
      }
      return { ok: await handleCommand(command) }
    }
    case 'CONTEXT_MENU_SNAPSHOT': {
      if (!isExtensionPage(sender)) return { error: 'forbidden' }
      await rebuildContextMenus()
      return { model: lastContextMenuModel }
    }
    case 'RUN_CONTEXT_MENU': {
      // Même limite que RUN_COMMAND : les menus natifs ne sont pas
      // cliquables depuis Playwright. Ce canal reste réservé aux pages
      // d’extension et appelle le gestionnaire réel.
      if (!isExtensionPage(sender)) return { error: 'forbidden' }
      const menuItemId =
        typeof message.menuItemId === 'string' ? message.menuItemId : ''
      const tabId = Number(message.tabId)
      const frameId = Number(message.frameId)
      if (!menuItemId || !Number.isInteger(tabId) || tabId < 0) {
        return { error: 'invalid' }
      }
      const tab = await api.tabs.get(tabId).catch(() => undefined)
      if (!tab) return { error: 'no-tab' }
      await onContextMenuClicked(
        {
          menuItemId,
          frameId: Number.isInteger(frameId) && frameId >= 0 ? frameId : 0,
        } as unknown as chrome.contextMenus.OnClickData,
        tab,
      )
      return { ok: true }
    }
    case 'FILL_SIGNUP': {
      const context = menuContext!
      const password =
        typeof message.password === 'string' ? message.password : ''
      if (password.length < 4 || password.length > 128) {
        return { error: 'invalid' }
      }
      const { tabId, frameId, host } = context
      const tab = await api.tabs.get(tabId).catch(() => undefined)
      if (!tab) return { error: 'no-tab' }
      if (!(await fillAllowedForHost(host))) return { error: 'excluded' }
      if (!isTopLevelSurfaceTab(sender, 'menu.html')) {
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'menu',
          purpose: 'signup',
          token: message.token,
          tabId: context.tabId,
          frameId: context.frameId,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      if (!(await ensureContentScript(tabId, frameId))) {
        return { error: 'permission' }
      }
      try {
        const response = (await api.tabs.sendMessage(
          tabId,
          { type: 'COFFRE_FILL_SIGNUP', password, host },
          { frameId },
        )) as { ok?: boolean; filled?: number; error?: string } | undefined
        if (!response?.ok) return { error: response?.error ?? 'no-fields' }
        // Q3 : l’historique chiffré du générateur vit dans le coffre, via
        // l’application ; l’extension ne conserve pas le mot de passe.
        void recordGeneratedPassword(host, password).catch(() => undefined)
        return { ok: true, filled: response.filled ?? 0 }
      } catch {
        return { error: 'no-tab' }
      }
    }
    case 'SET_SITE_EXCLUSION': {
      if (!isExtensionPage(sender)) return { error: 'forbidden' }
      // Depuis une surface intégrée à une page, l’exclusion exige la même
      // preuve de visibilité (options et popup n’en ont pas besoin).
      if (isMenuPage(sender) && !isTopLevelSurfaceTab(sender, 'menu.html')) {
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'menu',
          purpose: 'never',
          token: message.token,
          tabId: menuContext?.tabId,
          frameId: menuContext?.frameId,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      if (isSaveBannerPage(sender) && !isTopLevelSurfaceTab(sender, 'save-banner.html')) {
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'banner',
          purpose: 'never',
          offerId: typeof message.offerId === 'string' ? message.offerId : '',
          tabId: sender.tab?.id,
          frameId: 0,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      // P22 (audit) : la clé d'exclusion persistée est normalisée avec la
      // liste complète chargée — attente de la promesse du chargeur ;
      // échec de chargement = refus nommé, jamais la normalisation au repli.
      try {
        await ensurePublicSuffixListLoaded()
      } catch {
        return { error: 'public-suffix-list-unavailable' }
      }
      const host = siteKey(menuContext?.host ?? message.host ?? '')
      const kind = message.kind === 'save' ? 'save' : 'fill'
      if (!host) return { error: 'invalid' }
      const excluded = message.excluded !== false
      const settings = await loadSettings()
      const current =
        kind === 'save' ? settings.neverSaveSites : settings.neverFillSites
      const next = excluded
        ? [...new Set([...current, host])]
        : current.filter((entry) => siteKey(entry) !== host)
      await saveSettings(
        kind === 'save'
          ? { neverSaveSites: next }
          : { neverFillSites: next },
      )
      if (excluded && kind === 'save') {
        await pendingSaveStore.removeWhere((entry) =>
          isSiteExcluded([host], entry.host),
        )
        await updateActionBadge()
      }
      scheduleContextMenus()
      void updateActionBadge()
      return {
        ok: true,
        host,
        kind,
        excluded: next.includes(host),
      }
    }
    case 'PAIR':
      return nativePair()
    case 'WEB_PAIR':
      return webPair()
    case 'ENABLE_INLINE':
      await syncContentScriptRegistration()
      void updateActionBadge()
      return { ok: true, hostAccess: await hasHostAccess() }
    case 'CONTENT_CONTEXT':
      return contentContext(sender)
    case 'AUTOFILL_ON_LOAD':
      return autofillOnLoad(sender, message)
    case 'PASSKEY_REQUEST':
      return passkeyRequest(sender, message)
    case 'PASSKEY_CANCEL': {
      if (!(await contentContext(sender))) return { error: 'invalid' }
      const id =
        typeof message.requestId === 'string' ? message.requestId : ''
      if (!PASSKEY_REQUEST_PATTERN.test(id)) return { error: 'invalid' }
      decidePasskey(id, 'decline')
      return { ok: true }
    }
    case 'GET_PASSKEY_REQUEST': {
      if (!isPasskeyPage(sender)) return { error: 'forbidden' }
      const id =
        typeof message.requestId === 'string' ? message.requestId : ''
      const pending = pendingPasskeys.get(id)
      if (!pending) return { error: 'expired' }
      return {
        request: {
          kind: pending.kind,
          host: pending.host,
          rpId: pending.rpId,
          userName: pending.userName,
          credentialCount: pending.allowCredentials.length,
        },
      }
    }
    case 'PASSKEY_DECISION': {
      if (!isPasskeyPage(sender)) return { error: 'forbidden' }
      const id =
        typeof message.requestId === 'string' ? message.requestId : ''
      const decision =
        message.decision === 'approve' || message.decision === 'decline'
          ? message.decision
          : null
      if (!decision || !PASSKEY_REQUEST_PATTERN.test(id)) {
        return { error: 'invalid' }
      }
      return decidePasskey(id, decision)
        ? { ok: true }
        : { error: 'expired' }
    }
    case 'RECORD_GENERATED_PASSWORD':
      return recordGeneratedPassword(
        message.host ?? '',
        message.password ?? '',
      )
    case 'ALIAS_GENERATE':
      return aliasForHost(message.host ?? '')
    case 'MENU_PROOF_MINT': {
      // Seul le content script d’une page peut émettre une preuve, pour la
      // surface qu’il affiche réellement dans cet onglet et ce cadre.
      if (isExtensionPage(sender)) return { error: 'forbidden' }
      const proofContext = await contentContext(sender)
      if (!proofContext) return { error: 'invalid' }
      const purpose = typeof message.purpose === 'string' ? message.purpose : ''
      if (!MENU_PROOF_PURPOSES.has(purpose)) return { error: 'invalid' }
      const shownRaw = Number(message.shownAt)
      const shownNow = Date.now()
      if (
        !Number.isFinite(shownRaw) ||
        shownRaw > shownNow ||
        shownRaw < shownNow - MENU_PROOF_MAX_SHOWN_AGE_MS
      ) {
        return { error: 'menu-not-stable' }
      }
      const shownAt = shownRaw
      if (message.surface === 'banner') {
        const offerId = typeof message.offerId === 'string' ? message.offerId : ''
        if (!OFFER_ID_PATTERN.test(offerId)) return { error: 'invalid' }
        // L’offre doit appartenir à l’onglet émetteur, et le bandeau n’existe
        // que dans le cadre principal.
        const pendingOffer = await pendingSaveStore.find(offerId)
        if (
          !pendingOffer ||
          pendingOffer.tabId !== proofContext.tabId ||
          proofContext.frameId !== 0
        ) {
          return { error: 'invalid' }
        }
        pruneMenuProofs()
        return {
          proofId: mintMenuProof({
            surface: 'banner',
            purpose,
            token: '',
            offerId,
            tabId: proofContext.tabId,
            frameId: proofContext.frameId,
            shownAt,
          }),
        }
      }
      if (message.surface !== 'menu') return { error: 'invalid' }
      const proofToken = typeof message.token === 'string' ? message.token : ''
      if (!MENU_TOKEN_PATTERN.test(proofToken)) return { error: 'invalid' }
      pruneMenuTokens()
      const registered = menuTokens.get(proofToken)
      if (
        !registered ||
        registered.expiresAt < Date.now() ||
        registered.tabId !== proofContext.tabId ||
        registered.frameId !== proofContext.frameId
      ) {
        return { error: 'invalid' }
      }
      pruneMenuProofs()
      return {
        proofId: mintMenuProof({
          surface: 'menu',
          purpose,
          token: proofToken,
          offerId: '',
          tabId: proofContext.tabId,
          frameId: proofContext.frameId,
          shownAt,
        }),
      }
    }
    case 'MENU_PROOF_REVOKE': {
      if (isExtensionPage(sender)) return { error: 'forbidden' }
      revokeMenuProofs(
        message.surface === 'banner' ? 'banner' : 'menu',
        typeof message.token === 'string' ? message.token : '',
        typeof message.offerId === 'string' ? message.offerId : '',
      )
      return { ok: true }
    }
    case 'MENU_REGISTER': {
      // Le content script enregistre le menu qu’il crée ; une page de
      // l’extension peut aussi le faire pour les parcours de test. Une page
      // web ne peut pas envoyer de message runtime.
      if (
        typeof message.token !== 'string' ||
        !MENU_TOKEN_PATTERN.test(message.token)
      ) {
        return { error: 'invalid' }
      }
      const tabId = Number(message.tabId)
      const frameId = Number(message.frameId)
      const host =
        typeof message.host === 'string' ? message.host.slice(0, 253) : ''
      if (
        !Number.isInteger(tabId) ||
        tabId < 0 ||
        !Number.isInteger(frameId) ||
        frameId < 0 ||
        !host
      ) {
        return { error: 'invalid' }
      }
      const kind: ExtensionAutofillKind =
        message.kind === 'card' ||
        message.kind === 'identity' ||
        message.kind === 'custom'
          ? message.kind
          : 'login'
      pruneMenuTokens()
      menuTokens.set(message.token, {
        tabId,
        frameId,
        host,
        topHost:
          typeof message.topHost === 'string'
            ? message.topHost.slice(0, 253)
            : '',
        url:
          typeof message.url === 'string' ? message.url.slice(0, 2048) : '',
        kind,
        mode:
          typeof message.mode === 'string' ? message.mode.slice(0, 16) : 'badge',
        expiresAt: Date.now() + MENU_TOKEN_TTL_MS,
      })
      return { ok: true }
    }
    case 'MENU_SEARCH': {
      const context = menuContext!
      return menuSearch(
        context.tabId,
        context.host,
        message.query ?? '',
        context.kind,
      )
    }
    case 'MENU_FILL': {
      const context = menuContext!
      // Cartes et identités : une confirmation explicite dans la surface
      // d’extension est exigée avant tout envoi au remplissage.
      const messageKind = typeof message.kind === 'string' ? message.kind : ''
      if (
        (messageKind === 'card' ||
          messageKind === 'identity' ||
          context.kind === 'card' ||
          context.kind === 'identity') &&
        message.confirmed !== true
      ) {
        return { error: 'confirmation-required' }
      }
      if (!isTopLevelSurfaceTab(sender, 'menu.html')) {
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'menu',
          purpose: 'fill',
          token: message.token,
          tabId: context.tabId,
          frameId: context.frameId,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      return menuFill(
        context.tabId,
        context.frameId,
        context.host,
        context.url,
        message.itemId ?? '',
        context.kind,
        message.includeSensitive === true,
        message.overridePhishing === true,
      )
    }
    case 'FIRST_STEP_USERNAME': {
      const tabId = sender.tab?.id
      const frameId = sender.frameId ?? 0
      if (!validTabFrame(tabId, frameId)) return { error: 'invalid' }
      // L'hôte fait foi depuis l'URL déclarée par le navigateur pour le
      // cadre émetteur, jamais depuis le message d'une page.
      const senderHost = hostFromUrl(
        typeof sender.url === 'string' ? sender.url : '',
      )
      const username = pendingText(message.username, 500)
      if (!senderHost || !username) return { error: 'invalid' }
      await stashFirstStepUsername(tabId as number, senderHost, username)
      return { ok: true }
    }
    case 'FORM_SUBMITTED':
      return formSubmitted(sender, message)
    case 'GET_PENDING_BANNER': {
      const context = await contentContext(sender)
      if (!context || context.frameId !== 0) return { offer: null }
      if (!(await pendingSessionUnlocked())) return { offer: null }
      const pending = await latestPendingForTab(context.tabId)
      if (
        !pending ||
        !(
          pending.host === context.host ||
          hostMatches(pending.host, context.host)
        )
      ) {
        return { offer: null }
      }
      if (!(await saveAllowedForHost(pending.host))) {
        await clearPendingSave(pending.key)
        return { offer: null }
      }
      const view = saveBannerView(pending)
      return view ? { offer: { id: view.offerId } } : { offer: null }
    }
    case 'GET_SAVE_BANNER': {
      if (!isSaveBannerPage(sender)) return { error: 'forbidden' }
      if (!(await pendingSessionUnlocked())) return { error: 'locked' }
      const offerId =
        typeof message.offerId === 'string' ? message.offerId : ''
      if (!OFFER_ID_PATTERN.test(offerId)) return { error: 'invalid' }
      const pending = await pendingSaveStore.find(offerId)
      if (!pending) return { error: 'no-pending' }
      if (!(await saveAllowedForHost(pending.host))) {
        await clearPendingSave(pending.key)
        return { error: 'no-pending' }
      }
      const view = saveBannerView(pending)
      return view ? { banner: view } : { error: 'no-pending' }
    }
    case 'SAVE_BANNER_NOW': {
      if (!isSaveBannerPage(sender)) return { error: 'forbidden' }
      const offerId =
        typeof message.offerId === 'string' ? message.offerId : ''
      if (!OFFER_ID_PATTERN.test(offerId)) return { error: 'invalid' }
      const pending = await pendingSaveStore.find(offerId)
      if (!pending) return { error: 'no-pending' }
      if (!isTopLevelSurfaceTab(sender, 'save-banner.html')) {
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'banner',
          purpose: 'save',
          offerId,
          tabId: sender.tab?.id,
          frameId: 0,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      const username =
        pending.kind === 'login'
          ? pendingText(message.username, 500) || pending.username
          : pending.username
      return savePendingEntry(
        pending,
        username,
        message.overridePhishing === true,
      )
    }
    case 'SAVE_STATUS': {
      if (!(await pendingSessionUnlocked())) return { pending: null }
      const context = menuContext!
      const key = saveKey(context.tabId, context.frameId)
      const pending = await pendingSaveStore.get(key)
      if (!pending) return { pending: null }
      if (!(await saveAllowedForHost(pending.host))) {
        await clearPendingSave(pending.key)
        return { pending: null }
      }
      return {
        pending: {
          username: pending.label,
          host: pending.host,
          kind: pending.kind,
          detail: pending.detail,
          phishing: pending.phishing,
        },
      }
    }
    case 'SAVE_NOW': {
      const context = menuContext!
      if (!isTopLevelSurfaceTab(sender, 'menu.html')) {
        const consumed = consumeMenuProof(message.proofId, {
          surface: 'menu',
          purpose: 'save',
          token: message.token,
          tabId: context.tabId,
          frameId: context.frameId,
        })
        if ('error' in consumed) return { error: consumed.error }
      }
      return menuSave(
        context.tabId,
        context.frameId,
        message.overridePhishing === true,
      )
    }
    case 'GET_PENDING_SAVE': {
      if (!(await pendingSessionUnlocked())) return { pending: null }
      const tabId = Number(message.tabId)
      const pending = await latestPendingForTab(tabId)
      if (!pending) return { pending: null }
      if (!(await saveAllowedForHost(pending.host))) {
        await clearPendingSave(pending.key)
        return { pending: null }
      }
      return {
        pending: {
          id: pending.id,
          username: pending.label,
          host: pending.host,
          kind: pending.kind,
          detail: pending.detail,
          update: pending.update === true,
          tabId,
          frameId: pending.frameId,
        },
      }
    }
    case 'SAVE_PENDING_NOW': {
      const tabId = Number(message.tabId)
      const pending = await latestPendingForTab(tabId)
      if (!pending) return { error: 'no-pending' }
      return menuSave(
        pending.tabId,
        pending.frameId,
        message.overridePhishing === true,
      )
    }
    case 'PHISHING_CHOICE': {
      const host = menuContext?.host ?? message.host ?? ''
      const choice =
        message.choice === 'continue'
          ? 'continue'
          : message.choice === 'cancel'
            ? 'cancel'
            : null
      const signals = Array.isArray(message.signals)
        ? message.signals
            .filter((entry): entry is string => typeof entry === 'string')
            .map((entry) => entry.slice(0, 40))
            .slice(0, 20)
        : []
      if (!host || !choice) return { error: 'invalid' }
      await recordPhishingChoice({ host, signals, choice })
      return { ok: true }
    }
    case 'SAVE_DISMISS': {
      const context = menuContext!
      const key = saveKey(context.tabId, context.frameId)
      await clearPendingSave(key)
      return { ok: true }
    }
    case 'SAVE_DISMISS_PENDING': {
      const pending = await latestPendingForTab(Number(message.tabId))
      if (pending) await clearPendingSave(pending.key)
      return { ok: true }
    }
    case 'GET_APP_URL':
      return { appUrl: await getAppUrl() }
    case 'SET_APP_URL': {
      const value = (message.appUrl ?? '').trim().replace(/\/+$/, '')
      if (!/^https?:\/\/[^/\s]+$/i.test(value)) {
        return { error: 'invalid-url' }
      }
      const previousUrl = await getAppUrl()
      await api.storage.local.set({ [APP_URL_KEY]: value })
      if (previousUrl !== value) {
        // L’appairage Web est lié à l’origine configurée : changer
        // d’adresse efface la clé et exige un ré-appairage (P20).
        await forgetWebBridge().catch(() => undefined)
      }
      return { ok: true, appUrl: value }
    }
    default:
      return { error: 'unknown-message' }
  }
}

api.commands?.onCommand.addListener((command) => {
  void handleCommand(command).catch(() => flashActionBadge())
})

api.contextMenus?.onClicked.addListener((info, tab) => {
  void onContextMenuClicked(info, tab).catch(() => flashActionBadge())
})

api.runtime.onInstalled.addListener((details) => {
  scheduleContextMenus()
  const version = api.runtime.getManifest().version
  if (details.reason === 'install') {
    void openWelcome('install')
    return
  }
  if (
    details.reason === 'update' &&
    details.previousVersion &&
    details.previousVersion !== version &&
    version === WELCOME_NOTICE_VERSION
  ) {
    void openWelcome('update')
  }
})
api.runtime.onStartup.addListener(() => scheduleContextMenus())
api.tabs.onActivated.addListener(() => {
  scheduleContextMenus()
  void updateActionBadge()
})
// Une navigation dans l’onglet actif change le site : le menu ne doit pas
// garder les noms des connexions du site précédent, et le badge suit le site.
api.tabs.onUpdated.addListener((_tabId, change, tab) => {
  if (!tab.active) return
  if (
    change.url !== undefined ||
    change.status === 'loading' ||
    change.status === 'complete'
  ) {
    scheduleContextMenus()
    void updateActionBadge()
  }
})
api.windows.onFocusChanged.addListener(() => {
  scheduleContextMenus()
  void updateActionBadge()
})

api.windows.onRemoved.addListener((windowId) => {
  for (const request of [...pendingPasskeys.values()]) {
    if (request.windowId === windowId) decidePasskey(request.id, 'decline')
  }
})

api.tabs.onRemoved.addListener((tabId) => {
  autofillAttempts.delete(tabId)
  for (const request of [...pendingPasskeys.values()]) {
    if (request.tabId === tabId) decidePasskey(request.id, 'decline')
  }
  void Promise.all([
    pendingSaveStore.removeTab(tabId),
    recentSelectionStore.removeTab(tabId),
    removeFirstStepUsernamesForTab(tabId),
  ])
    .then(() => updateActionBadge())
    .catch(() => undefined)
})

api.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse) => {
    // Seules nos propres pages (popup, options, service worker) peuvent
    // demander des identifiants ; aucun content script n’est exposé.
    if (sender.id !== api.runtime.id) return
    void handle(message, sender)
      .then((result) => sendResponse(result))
      .catch((error: unknown) =>
        sendResponse({
          error: error instanceof Error ? error.message : 'unknown-error',
        }),
      )
    return true
  },
)
