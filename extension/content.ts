/**
 * Content script isolé : détecte les formulaires, affiche le menu dans une
 * iframe d’extension et remplit les champs après un clic utilisateur.
 *
 * Le menu vit dans une iframe d’origine `chrome-extension://` placée dans un
 * shadow root fermé. La page ne peut ni lire son contenu ni envoyer de messages
 * valides : le content script vérifie `event.source` et `event.origin`.
 */

import {
  detectAutofillFields,
  detectCardFields,
  detectIdentityFields,
  detectLoginFields,
  detectLoginFirstStepFields,
  detectSignupFields,
  fillDetectedCard,
  fillDetectedIdentity,
  fillDetectedLogin,
  fillFieldsByLabel,
  fillOtpField,
  fillPasswordField,
  fillSignupPasswords,
  canFillCard,
  isVisible,
  readCardValues,
  readIdentityValues,
  type DetectedAutofill,
} from './detect'
import { hostFromUrl, hostMatches } from '../src/lib/extensionProtocol'
import { submitLoginForm } from './loginSubmit'
import { fieldMenuEntry } from './menuKeyboard'
import { loadSettings } from './settings'
import { isSiteExcluded } from './siteExclusions'

const api = (globalThis as unknown as { browser?: typeof chrome }).browser ?? chrome
const MENU_ORIGIN = new URL(api.runtime.getURL('menu.html')).origin

/** Jeton imprévisible liant un menu à son onglet et à son cadre. */
function menuToken(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Le script du monde MAIN peut ainsi vérifier que le relais est déjà à
// l’écoute avant d’intercepter une requête WebAuthn très précoce.
document.documentElement.setAttribute('data-coffre-webauthn-ready', '')

interface ContentContext {
  tabId: number
  frameId: number
  host: string
  topHost: string
  url: string
}

type AutofillKind = 'login' | 'card' | 'identity'

interface MenuHandle {
  host: HTMLDivElement
  iframe: HTMLIFrameElement
  mode: 'badge' | 'save' | 'open'
  kind: AutofillKind
  signup: boolean
  anchor: HTMLInputElement
  width: number
  height: number
  /** Jeton de la surface, enregistré auprès du service worker. */
  token: string
  /** Panneau déployé (le mode reste celui de la création : badge/open). */
  expanded: boolean
  /** Premier affichage du panneau/bandeau déployé (0 tant qu’il est fermé). */
  shownAt: number
  /** Dernier changement de rectangle observé : base du contrôle de stabilité. */
  stableSince: number
  lastRectKey: string
  /** Des preuves ont été révoquées après une perte de visibilité. */
  revoked: boolean
}

interface SaveBannerHandle {
  host: HTMLDivElement
  iframe: HTMLIFrameElement
  offerId: string
  width: number
  height: number
  shownAt: number
  stableSince: number
  lastRectKey: string
  revoked: boolean
}

interface PasskeyRelayMessage {
  source?: string
  type?: string
  requestId?: string
  kind?: string
  payload?: unknown
  fallback?: boolean
  error?: string
  result?: unknown
}

const PASSKEY_REQUEST_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

let context: ContentContext | null = null
let menu: MenuHandle | null = null
let saveBanner: SaveBannerHandle | null = null
let lastFocusedInput: HTMLInputElement | null = null
let detectTimer: number | undefined
let dismissedUntil = 0
let inlineMenuEnabled = true
let saveBannerEnabled = true
let neverFillSites: string[] = []
let neverSaveSites: string[] = []
let autofillOnLoad = false
let autofillSentFor = ''
let lastSentFirstStepUsername = ''
let autofillRouteHref = location.href
let autofillTimer: number | undefined
const AUTOFILL_RETRY_DELAYS = [500, 1_500, 3_000]
const dismissedBanners = new Set<string>()

function send<T>(payload: Record<string, unknown>): Promise<T> {
  return api.runtime.sendMessage(payload) as Promise<T>
}

/**
 * Repli pour les navigateurs qui ne savent pas enregistrer un content script
 * dans le monde MAIN. Si le script est déjà présent, son garde-fou l’empêche
 * de s’installer deux fois.
 */
function injectMainWorldScript(): void {
  try {
    const script = document.createElement('script')
    script.src = api.runtime.getURL('webauthn-main.js')
    script.async = false
    script.dataset.coffre = 'webauthn'
    script.addEventListener('load', () => script.remove())
    script.addEventListener('error', () => script.remove())
    ;(document.head ?? document.documentElement).append(script)
  } catch {
    // La politique CSP de la page peut bloquer l’injection : la passkey reste
    // disponible depuis l’application Coffre elle-même.
  }
}

function removeMenu() {
  if (!menu) return
  menu.host.remove()
  menu = null
}

function expectedMenuRect(): {
  left: number
  top: number
  width: number
  height: number
} | null {
  if (!menu) return null
  const rect = menu.anchor.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0 || !isVisible(menu.anchor)) return null
  const width = menu.width
  const height = menu.height
  let left = rect.left + rect.width - width
  let top = rect.top + 8
  if (left < 8) left = 8
  if (left + width > window.innerWidth - 8) {
    left = Math.max(8, window.innerWidth - width - 8)
  }
  if (top + height > window.innerHeight - 8) {
    top = Math.max(8, rect.top - height - 8)
  }
  return { left, top, width, height }
}

function positionMenu() {
  const expected = expectedMenuRect()
  if (!expected) {
    removeMenu()
    return
  }
  if (!menu) return
  menu.host.style.left = `${Math.round(expected.left)}px`
  menu.host.style.top = `${Math.round(expected.top)}px`
}

function setMenuSize(width: number, height: number) {
  if (!menu) return
  const availableWidth = Math.max(40, window.innerWidth - 16)
  const availableHeight = Math.max(40, window.innerHeight - 16)
  const boundedWidth = Math.min(360, availableWidth, Math.max(40, width))
  const boundedHeight = Math.min(520, availableHeight, Math.max(40, height))
  menu.width = boundedWidth
  menu.height = boundedHeight
  menu.host.style.width = `${boundedWidth}px`
  menu.host.style.height = `${boundedHeight}px`
  positionMenu()
  // Le panneau déployé devient visible à ce premier dimensionnement.
  if (boundedWidth > 40 || boundedHeight > 40) {
    menu.expanded = true
    if (!menu.shownAt) menu.shownAt = Date.now()
    ensureSurfaceTimer()
  }
}

function isTopFrame(): boolean {
  try {
    return window.top === window
  } catch {
    return false
  }
}

function removeSaveBanner(): void {
  if (!saveBanner) return
  saveBanner.host.remove()
  saveBanner = null
}

function expectedBannerRect(): {
  left: number
  top: number
  width: number
  height: number
} | null {
  if (!saveBanner) return null
  const margin = 12
  const width = Math.min(saveBanner.width, Math.max(40, window.innerWidth - margin * 2))
  return {
    left: Math.max(margin, window.innerWidth - width - margin),
    top: margin,
    width,
    height: saveBanner.height,
  }
}

function positionSaveBanner(): void {
  const expected = expectedBannerRect()
  if (!expected || !saveBanner) return
  saveBanner.host.style.width = `${expected.width}px`
  saveBanner.host.style.left = `${Math.round(expected.left)}px`
  saveBanner.host.style.top = `${Math.round(expected.top)}px`
}

function setSaveBannerSize(width: number, height: number): void {
  if (!saveBanner) return
  saveBanner.width = Math.max(40, Math.min(420, Number(width) || 380))
  saveBanner.height = Math.max(40, Math.min(480, Number(height) || 200))
  saveBanner.host.style.height = `${saveBanner.height}px`
  positionSaveBanner()
}

/**
 * Protection anti-détournement de clic (P16).
 *
 * La page contrôle le DOM autour de la surface (hôte, styles, ancêtres) : elle
 * peut la rendre transparente, la recouvrir, la déplacer ou la réduire, puis
 * placer un leurre cliquable dessus. Avant toute action qui fait sortir un
 * secret du service worker, la surface demande donc une preuve au content
 * script, qui vérifie à l’instant T que la surface est visible, à la place
 * attendue, stable, au premier plan — parents compris — et affichée depuis
 * un court délai. Le service worker n’accepte que des preuves fraîches, à
 * usage unique. Un moniteur révoque les preuves dès que la surface devient
 * illisible.
 */
const MENU_MIN_DWELL_MS = 700
const MENU_STABLE_MS = 250

type SurfaceKind = 'menu' | 'banner'

type SurfaceCheck =
  | { ok: true }
  | { ok: false; error: 'menu-not-visible' | 'menu-not-stable'; retryAfterMs?: number }

function surfaceHandle(
  surface: SurfaceKind,
): MenuHandle | SaveBannerHandle | null {
  return surface === 'menu' ? menu : saveBanner
}

function sampleSurfaceRect(surface: SurfaceKind): void {
  const handle = surfaceHandle(surface)
  if (!handle) return
  const rect = handle.host.getBoundingClientRect()
  const key = [rect.left, rect.top, rect.width, rect.height]
    .map((value) => Math.round(value))
    .join(',')
  if (handle.lastRectKey !== key) {
    handle.lastRectKey = key
    handle.stableSince = Date.now()
  }
}

function colorAlpha(color: string): number {
  const rgba = /^rgba\(([^)]+)\)$/.exec(color.trim())
  if (!rgba) return color && color !== 'transparent' ? 1 : 0
  const alpha = Number.parseFloat(rgba[1].split(',')[3] ?? '')
  return Number.isFinite(alpha) ? alpha : 1
}

// Un élément en pointer-events:none reste invisible pour elementsFromPoint
// alors qu’il peut peindre par-dessus la surface : on le détecte ici, par un
// balayage de toute la surface (pas seulement aux points échantillonnés).
//
// Balayage généralisé (P16, audit vague 1) : tous les éléments, toute
// position comprise (relative et sticky incluses, pas seulement fixed et
// absolute), dont le rectangle intersecte celui de la surface et qui peignent
// réellement — fond ou image de fond, bordures ou contour visibles, texte
// visible, backdrop-filter, box-shadow, ou contenu remplacé — y compris dans
// les shadow roots ouverts (récursion), en excluant l’hôte, ses descendants
// et ses ancêtres. Est retenu ce qui peut peindre au-dessus de la surface :
// l’élément lui-même, ou un ancêtre composé, est positionné (toute valeur
// autre que static), transformé ou porte un backdrop-filter. Le contenu en
// flux normal sans ancêtre positionné reste peint sous la surface fixe et
// n’est pas retenu. Le choix est volontairement conservateur (sens sûr) : un
// peintre positionné qui recouvre la surface fait échouer le contrôle, même
// s’il ne gagnerait pas toujours l’empilement face au z-index maximal de
// l’hôte — la page peut en effet modifier ce z-index ou son contexte
// d’empilement. Bornes de coût documentées : 20 000 éléments visités et 256
// racines shadow au plus par balayage (mêmes plafonds que la détection), et
// le moniteur (toutes les 150 ms) rejoue ce balayage complet à chaque tick.
const SURFACE_SWEEP_MAX_ELEMENTS = 20_000
const SURFACE_SWEEP_MAX_ROOTS = 256
const SURFACE_GRID_MAX_COLS = 12
const SURFACE_GRID_MAX_ROWS = 12
const SURFACE_GRID_SPACING_PX = 28

function composedParent(el: Element): Element | null {
  if (el.parentElement) return el.parentElement
  const root = el.getRootNode()
  return root instanceof ShadowRoot ? root.host : null
}

function composedAncestors(el: Element): Element[] {
  const ancestors: Element[] = []
  let node = composedParent(el)
  while (node) {
    ancestors.push(node)
    node = composedParent(node)
  }
  return ancestors
}

function backdropFilterOf(style: CSSStyleDeclaration): string {
  return style.getPropertyValue('backdrop-filter').trim()
}

function elementPaints(el: Element, style: CSSStyleDeclaration): boolean {
  if (colorAlpha(style.backgroundColor) >= 0.05) return true
  if (style.backgroundImage !== 'none') return true
  if (style.getPropertyValue('border-image-source').trim() !== 'none') return true
  for (const side of ['top', 'right', 'bottom', 'left']) {
    if (
      Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      colorAlpha(style.getPropertyValue(`border-${side}-color`)) >= 0.05
    ) {
      return true
    }
  }
  if (
    Number.parseFloat(style.outlineWidth) > 0 &&
    colorAlpha(style.outlineColor) >= 0.05
  ) {
    return true
  }
  const backdrop = backdropFilterOf(style)
  if (backdrop && backdrop !== 'none') return true
  if (style.boxShadow && style.boxShadow !== 'none') return true
  if (
    colorAlpha(style.color) >= 0.05 &&
    Number.parseFloat(style.fontSize) > 0 &&
    Array.from(el.childNodes).some(
      (node) => node.nodeType === 3 && (node.textContent ?? '').trim().length > 0,
    )
  ) {
    return true
  }
  return new Set([
    'button',
    'canvas',
    'embed',
    'iframe',
    'img',
    'input',
    'object',
    'select',
    'svg',
    'textarea',
    'video',
  ]).has(el.localName.toLowerCase())
}

function couldPaintAbove(
  el: Element,
  elStyle: CSSStyleDeclaration,
  hostAncestors: Set<Element>,
): boolean {
  let node: Element | null = el
  let first = true
  while (node) {
    if (hostAncestors.has(node)) return false
    const style = first ? elStyle : getComputedStyle(node)
    first = false
    if (Number.parseFloat(style.opacity) < 0.05) return false
    const backdrop = backdropFilterOf(style)
    if (backdrop && backdrop !== 'none') return true
    if (style.position !== 'static' || style.transform !== 'none') return true
    node = composedParent(node)
  }
  return false
}

function sweepFindsPainter(
  host: HTMLElement,
  surface: { left: number; top: number; width: number; height: number },
): boolean {
  const hostAncestors = new Set(composedAncestors(host))
  const budget = { visited: 0, roots: 0 }
  const visitRoot = (root: ParentNode): boolean => {
    budget.roots += 1
    if (budget.roots > SURFACE_SWEEP_MAX_ROOTS) return false
    for (const el of Array.from(root.querySelectorAll('*'))) {
      budget.visited += 1
      if (budget.visited > SURFACE_SWEEP_MAX_ELEMENTS) return false
      if (el.shadowRoot && visitRoot(el.shadowRoot)) return true
      if (el === host || host.contains(el) || hostAncestors.has(el)) continue
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      if (
        rect.right <= surface.left + 1 ||
        rect.left >= surface.left + surface.width - 1 ||
        rect.bottom <= surface.top + 1 ||
        rect.top >= surface.top + surface.height - 1
      ) {
        continue
      }
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility !== 'visible') continue
      if (Number.parseFloat(style.opacity) < 0.05) continue
      if (!elementPaints(el, style)) continue
      if (!couldPaintAbove(el, style, hostAncestors)) continue
      return true
    }
    return false
  }
  return visitRoot(document)
}

// Grille dense sur le rectangle de la surface (P16, audit vague 1) : pas
// d’environ 28 px, plafond documenté de 12 × 12 = 144 points. Un leurre
// limité au seul bouton visé, entre les anciens points d’échantillonnage,
// est ainsi atteint par la grille ; le balayage ci-dessus le rattrape en
// outre quelle que soit sa taille, dès qu’il peint. Les centres des zones
// interactives de la surface sont inaccessibles depuis la page (iframe
// d’extension en cross-origin, shadow root fermé) : la grille tient lieu de
// couverture de ces zones.
function surfaceGridPoints(rect: {
  left: number
  top: number
  width: number
  height: number
}): Array<[number, number]> {
  const cols = Math.min(
    SURFACE_GRID_MAX_COLS,
    Math.max(2, Math.ceil(rect.width / SURFACE_GRID_SPACING_PX)),
  )
  const rows = Math.min(
    SURFACE_GRID_MAX_ROWS,
    Math.max(2, Math.ceil(rect.height / SURFACE_GRID_SPACING_PX)),
  )
  const points: Array<[number, number]> = []
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      points.push([
        rect.left + ((col + 0.5) / cols) * rect.width,
        rect.top + ((row + 0.5) / rows) * rect.height,
      ])
    }
  }
  return points
}

function checkSurface(surface: SurfaceKind): SurfaceCheck {
  const handle = surfaceHandle(surface)
  if (!handle || !handle.host.isConnected) {
    return { ok: false, error: 'menu-not-visible' }
  }
  if (surface === 'menu' && (!menu || !menu.expanded)) {
    return { ok: false, error: 'menu-not-visible' }
  }
  const expected = surface === 'menu' ? expectedMenuRect() : expectedBannerRect()
  if (!expected) return { ok: false, error: 'menu-not-visible' }
  const rect = handle.host.getBoundingClientRect()
  // Déplacée ou réduite par la page : le rectangle réel doit rester celui
  // que le content script a posé.
  if (
    Math.abs(rect.left - expected.left) > 2 ||
    Math.abs(rect.top - expected.top) > 2 ||
    Math.abs(rect.width - expected.width) > 2 ||
    Math.abs(rect.height - expected.height) > 2 ||
    rect.width < 40 ||
    rect.height < 40 ||
    rect.left < -1 ||
    rect.top < -1 ||
    rect.right > window.innerWidth + 1 ||
    rect.bottom > window.innerHeight + 1
  ) {
    return { ok: false, error: 'menu-not-visible' }
  }
  // Hôte et tous ses parents : un ancêtre masqué rend la surface illisible.
  for (let el: HTMLElement | null = handle.host; el; el = el.parentElement) {
    const style = getComputedStyle(el)
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse' ||
      Number.parseFloat(style.opacity) < 0.95 ||
      style.filter !== 'none' ||
      style.clipPath !== 'none' ||
      (el === handle.host && style.pointerEvents === 'none')
    ) {
      return { ok: false, error: 'menu-not-visible' }
    }
  }
  // Contrôle profond systématique (grille + balayage des peintres) : le
  // moniteur périodique et la demande de preuve utilisent le même chemin.
  for (const [x, y] of surfaceGridPoints(rect)) {
    if (document.elementsFromPoint(x, y)[0] !== handle.host) {
      return { ok: false, error: 'menu-not-visible' }
    }
  }
  if (sweepFindsPainter(handle.host, rect)) {
    return { ok: false, error: 'menu-not-visible' }
  }
  sampleSurfaceRect(surface)
  const now = Date.now()
  if (!handle.shownAt) handle.shownAt = now
  const retryAfterMs = Math.max(
    MENU_MIN_DWELL_MS - (now - handle.shownAt),
    MENU_STABLE_MS - (now - handle.stableSince),
    0,
  )
  if (retryAfterMs > 0) {
    return { ok: false, error: 'menu-not-stable', retryAfterMs }
  }
  return { ok: true }
}

let surfaceTimer: number | undefined

function ensureSurfaceTimer(): void {
  if (surfaceTimer !== undefined) return
  surfaceTimer = window.setInterval(sampleSurfaces, 150)
}

function sampleSurfaces(): void {
  if (!menu && !saveBanner) {
    if (surfaceTimer !== undefined) window.clearInterval(surfaceTimer)
    surfaceTimer = undefined
    return
  }
  for (const surface of ['menu', 'banner'] as const) {
    const handle = surfaceHandle(surface)
    if (!handle) continue
    if (surface === 'menu' && menu && !menu.expanded) continue
    if (!checkSurface(surface).ok) {
      if (!handle.revoked) {
        handle.revoked = true
        void send({
          type: 'MENU_PROOF_REVOKE',
          surface,
          token: surface === 'menu' ? menu?.token : undefined,
          offerId: surface === 'banner' ? saveBanner?.offerId : undefined,
        }).catch(() => undefined)
      }
    } else {
      handle.revoked = false
    }
  }
}

const PROOF_PURPOSES = new Set(['fill', 'signup', 'save', 'never', 'details'])

async function answerProofRequest(
  surface: SurfaceKind,
  requestId: string,
  purpose: string,
): Promise<void> {
  const target =
    surface === 'menu' ? menu?.iframe.contentWindow : saveBanner?.iframe.contentWindow
  if (!target) return
  const reply = (payload: Record<string, unknown>) => {
    target.postMessage({ type: 'coffre-proof-result', requestId, ...payload }, MENU_ORIGIN)
  }
  const check = checkSurface(surface)
  if (!check.ok) {
    reply({ error: check.error, retryAfterMs: check.retryAfterMs ?? 0 })
    return
  }
  const handle = surfaceHandle(surface)
  if (!handle) return
  try {
    const response = await send<{ proofId?: string; error?: string }>({
      type: 'MENU_PROOF_MINT',
      surface,
      purpose,
      token: surface === 'menu' ? menu?.token : undefined,
      offerId: surface === 'banner' ? saveBanner?.offerId : undefined,
      shownAt: handle.shownAt,
    })
    if (response?.proofId) reply({ proofId: response.proofId })
    else reply({ error: response?.error ?? 'menu-not-visible' })
  } catch {
    reply({ error: 'menu-not-visible' })
  }
}
/**
 * Bandeau d’enregistrement dans une iframe d’origine extension, placée dans un
 * shadow root fermé. La page ne reçoit que l’identifiant opaque de l’offre.
 */
function showSaveBanner(offerId: string): void {
  if (
    !context ||
    !isTopFrame() ||
    !saveBannerEnabled ||
    saveBlocked() ||
    dismissedBanners.has(offerId)
  ) {
    return
  }
  if (saveBanner?.offerId === offerId) return
  removeSaveBanner()

  const host = document.createElement('div')
  host.setAttribute('data-coffre-save-banner', '')
  host.style.cssText = [
    'all: initial',
    'position: fixed',
    'z-index: 2147483647',
    'width: 380px',
    'height: 210px',
    'border: 0',
    'padding: 0',
    'margin: 0',
    'background: transparent',
    'color-scheme: light dark',
    'pointer-events: auto',
  ].join(';')

  const shadow = host.attachShadow({ mode: 'closed' })
  const iframe = document.createElement('iframe')
  iframe.title = 'Coffre'
  iframe.setAttribute('allowtransparency', 'true')
  iframe.referrerPolicy = 'no-referrer'
  iframe.style.cssText =
    'width:100%;height:100%;border:0;padding:0;margin:0;background:transparent;color-scheme:light dark;'
  const url = new URL(api.runtime.getURL('save-banner.html'))
  url.searchParams.set('offer', offerId)
  iframe.src = url.toString()
  iframe.addEventListener('error', removeSaveBanner)
  shadow.append(iframe)
  document.documentElement.append(host)

  saveBanner = {
    host,
    iframe,
    offerId,
    width: 380,
    height: 210,
    shownAt: Date.now(),
    stableSince: Date.now(),
    lastRectKey: '',
    revoked: false,
  }
  positionSaveBanner()
  ensureSurfaceTimer()
}

async function refreshSaveBanner(): Promise<void> {
  if (!context || !isTopFrame() || !saveBannerEnabled || saveBlocked()) {
    removeSaveBanner()
    return
  }
  try {
    const response = await send<{ offer?: { id?: string } | null }>({
      type: 'GET_PENDING_BANNER',
    })
    const offerId =
      typeof response?.offer?.id === 'string' ? response.offer.id : ''
    if (offerId) showSaveBanner(offerId)
    else removeSaveBanner()
  } catch {
    // Le service worker peut être indisponible pendant une navigation.
  }
}

function commandKind(value: unknown): AutofillKind {
  return value === 'card' || value === 'identity' ? value : 'login'
}

function fillActiveText(value: string): number {
  if (!value) return 0
  const active = document.activeElement
  const target =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLElement && active.isContentEditable)
      ? active
      : lastFocusedInput
  if (!target) return 0

  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    const prototype =
      target instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : HTMLTextAreaElement.prototype
    const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
    setter?.call(target, value)
    target.dispatchEvent(new Event('input', { bubbles: true }))
    target.dispatchEvent(new Event('change', { bubbles: true }))
    target.focus()
    return 1
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    target.textContent = value
    target.dispatchEvent(new Event('input', { bubbles: true }))
    target.focus()
    return 1
  }
  return 0
}

function openMenuAtActiveField(kind: AutofillKind): boolean {
  if (!context || fillBlocked()) return false
  const detected = detectAutofillFields(document)
  const anchor =
    lastFocusedInput && isVisible(lastFocusedInput)
      ? lastFocusedInput
      : detected?.anchor
  if (!anchor) return false
  const detectedKind =
    detected?.kind === 'card' || detected?.kind === 'identity'
      ? detected.kind
      : 'login'
  showMenu(anchor, kind || detectedKind, 'open', detected?.kind === 'signup')
  return true
}

function showMenu(
  anchor: HTMLInputElement,
  kind: AutofillKind,
  mode: 'badge' | 'save' | 'open' = 'badge',
  signup = false,
): void {
  if (!context || fillBlocked()) return
  removeMenu()

  const host = document.createElement('div')
  host.setAttribute('data-coffre-menu', '')
  host.style.cssText = [
    'all: initial',
    'position: fixed',
    'z-index: 2147483647',
    'width: 40px',
    'height: 40px',
    'border: 0',
    'padding: 0',
    'margin: 0',
    'background: transparent',
    'color-scheme: light dark',
  ].join(';')

  const shadow = host.attachShadow({ mode: 'closed' })
  const iframe = document.createElement('iframe')
  iframe.title = 'Coffre'
  iframe.setAttribute('allowtransparency', 'true')
  iframe.referrerPolicy = 'no-referrer'
  iframe.style.cssText =
    'width:100%;height:100%;border:0;padding:0;margin:0;background:transparent;color-scheme:light dark;'
  const url = new URL(api.runtime.getURL('menu.html'))
  url.searchParams.set('tab', String(context.tabId))
  url.searchParams.set('frame', String(context.frameId))
  url.searchParams.set('host', context.host)
  url.searchParams.set('top', context.topHost)
  url.searchParams.set('url', location.href.slice(0, 2048))
  url.searchParams.set('kind', kind)
  url.searchParams.set('mode', mode)
  if (signup) url.searchParams.set('signup', '1')
  const token = menuToken()
  url.searchParams.set('token', token)
  // Le menu ne peut agir que si son jeton est enregistré pour cet onglet.
  // On attend l’enregistrement avant de charger l’iframe pour éviter que le
  // menu n’envoie sa première requête avant que le jeton soit connu.
  void api.runtime
    .sendMessage({
      type: 'MENU_REGISTER',
      token,
      tabId: context.tabId,
      frameId: context.frameId,
      host: context.host,
      topHost: context.topHost,
      url: location.href.slice(0, 2048),
      kind,
      mode,
    })
    .catch(() => undefined)
    .finally(() => {
      if (iframe.isConnected) iframe.src = url.toString()
    })
  shadow.append(iframe)
  const initialWidth =
    mode === 'badge' ? 40 : Math.min(340, Math.max(40, window.innerWidth - 16))
  const initialHeight =
    mode === 'badge' ? 40 : Math.min(430, Math.max(40, window.innerHeight - 16))
  host.style.width = `${initialWidth}px`
  host.style.height = `${initialHeight}px`
  document.documentElement.append(host)

  menu = {
    host,
    iframe,
    mode,
    kind,
    signup,
    anchor,
    width: initialWidth,
    height: initialHeight,
    token,
    expanded: mode !== 'badge',
    shownAt: mode === 'badge' ? 0 : Date.now(),
    stableSince: Date.now(),
    lastRectKey: '',
    revoked: false,
  }
  positionMenu()
  if (mode !== 'badge') ensureSurfaceTimer()
}

function refreshDetection(): void {
  const detected = detectAutofillFields(document)
  // A09 : si l'utilisateur a saisi lui-même l'identifiant de la première
  // étape (sans remplissage Coffre), on le mémorise pour l'enregistrement.
  if (
    detected?.kind === 'login' &&
    detected.login.firstStep &&
    detected.login.username?.value.trim()
  ) {
    rememberFirstStepUsername(detected.login.username.value)
  }
  if (!inlineMenuEnabled || fillBlocked() || Date.now() < dismissedUntil) {
    if (fillBlocked()) removeMenu()
    return
  }
  if (!detected) {
    removeMenu()
    return
  }
  const kind = detected.kind === 'signup' ? 'login' : detected.kind
  const signup = detected.kind === 'signup'
  if (menu && menu.mode === 'badge') {
    if (menu.kind !== kind || menu.signup !== signup) {
      removeMenu()
      showMenu(detected.anchor, kind, 'badge', signup)
      return
    }
    menu.anchor = detected.anchor
    positionMenu()
  } else if (!menu) {
    showMenu(detected.anchor, kind, 'badge', signup)
  }
}

function scheduleDetection() {
  window.clearTimeout(detectTimer)
  detectTimer = window.setTimeout(refreshDetection, 250)
}

function currentHost(): string {
  return context?.host ?? hostFromUrl(location.href)
}

function fillBlocked(): boolean {
  return isSiteExcluded(neverFillSites, currentHost())
}

function saveBlocked(): boolean {
  return isSiteExcluded(neverSaveSites, currentHost())
}

/**
 * A09 : transmet l'identifiant d'une première étape au service worker, qui
 * le conserve en session (quelques minutes, même onglet et même site) pour
 * le réunir au mot de passe saisi à la seconde étape lors de
 * l'enregistrement. Aucun mot de passe n'existe encore à ce stade.
 */
function rememberFirstStepUsername(usernameValue: string, force = false): void {
  const username = usernameValue.trim()
  if (!username || saveBlocked() || fillBlocked()) return
  const key = currentHost() + '\n' + username
  if (!force && key === lastSentFirstStepUsername) return
  lastSentFirstStepUsername = key
  void send<{ ok?: boolean; error?: string }>({
    type: 'FIRST_STEP_USERNAME',
    host: currentHost(),
    username,
  }).catch(() => {
    if (lastSentFirstStepUsername === key) lastSentFirstStepUsername = ''
  })
}

/**
 * Remplissage silencieux à l’ouverture d’une page de connexion.
 *
 * Le content script ne lit aucun secret : il vérifie seulement qu’un
 * formulaire de connexion vide est présent, puis délègue au service worker.
 * Le second essai couvre les formulaires rendus par JavaScript.
 */
function maybeAutofillOnLoad(): boolean {
  if (!autofillOnLoad || fillBlocked()) return true
  if (window !== window.top) return true
  if (location.protocol !== 'https:') return true
  if (document.visibilityState === 'hidden') return false

  const detected = detectAutofillFields(document)
  if (!detected) return false
  if (detected.kind !== 'login') return true
  const { username, password } = detected.login
  if (!username) return true
  if (username.value || password?.value) return true
  if (autofillSentFor === location.href) return true

  autofillSentFor = location.href
  void send<{ ok?: boolean; error?: string }>({
    type: 'AUTOFILL_ON_LOAD',
    // A09 : première étape = identifiant seul, le service worker ne doit
    // alors jamais transmettre le mot de passe à cette page.
    step: password ? 'full' : 'first',
    // URL logique de la vue courante : le service worker s’en sert comme clé
    // de déduplication après une navigation SPA (sender.url ne suit pas
    // pushState) et la valide sur la même origine avant tout usage.
    url: location.href,
  })
    .then((response) => {
      // Un refus de throttle ne doit pas consommer l’unique tentative de
      // cette URL : un déclencheur ultérieur (visibilité, route) réessaiera.
      if (
        response?.error === 'throttled' &&
        autofillSentFor === location.href
      ) {
        autofillSentFor = ''
      }
    })
    .catch(() => {
      if (autofillSentFor === location.href) autofillSentFor = ''
    })
  return true
}

function scheduleAutofillOnLoad(): void {
  if (!autofillOnLoad) return
  window.clearTimeout(autofillTimer)
  let attempt = 0
  const run = () => {
    if (maybeAutofillOnLoad()) return
    attempt += 1
    if (attempt < AUTOFILL_RETRY_DELAYS.length) {
      const delay =
        AUTOFILL_RETRY_DELAYS[attempt] - AUTOFILL_RETRY_DELAYS[attempt - 1]
      autofillTimer = window.setTimeout(run, delay)
    }
  }
  autofillTimer = window.setTimeout(run, AUTOFILL_RETRY_DELAYS[0])
}

/**
 * Navigation interne (SPA) : quand location.href change sans
 * rechargement, la déduplication par URL est réarmée pour la nouvelle URL
 * et la planification existante est relancée une fois. pushState ne
 * déclenche ni popstate ni hashchange ; le MutationObserver couvre
 * ce cas dès que la nouvelle vue est rendue. Toutes les gardes de
 * maybeAutofillOnLoad et du service worker restent inchangées.
 */
function handleAutofillRouteChange(): void {
  if (location.href === autofillRouteHref) return
  autofillRouteHref = location.href
  autofillSentFor = ''
  scheduleAutofillOnLoad()
}

async function loadContentSettings(): Promise<void> {
  const wasAutofillOnLoad = autofillOnLoad
  const settings = await loadSettings()
  inlineMenuEnabled = settings.inlineMenu
  saveBannerEnabled = settings.saveBanner
  neverFillSites = settings.neverFillSites
  neverSaveSites = settings.neverSaveSites
  autofillOnLoad = settings.autofillOnLoad
  if (!inlineMenuEnabled || fillBlocked()) removeMenu()
  else scheduleDetection()
  if (!saveBannerEnabled || saveBlocked()) removeSaveBanner()
  else void refreshSaveBanner()
  if (!autofillOnLoad) {
    window.clearTimeout(autofillTimer)
  } else if (!wasAutofillOnLoad) {
    autofillSentFor = ''
    autofillRouteHref = location.href
    scheduleAutofillOnLoad()
  }
}

function handleFieldMenuKeydown(event: KeyboardEvent): void {
  if (!menu || menu.mode === 'save') return
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  if (
    !fieldMenuEntry(event, target === menu.anchor, inlineMenuEnabled, fillBlocked())
  ) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  menu.iframe.contentWindow?.postMessage(
    { type: 'coffre-menu-keyboard-enter', token: menu.token },
    MENU_ORIGIN,
  )
  menu.iframe.focus()
}

function handleFocus(event: FocusEvent) {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return
  if (
    ![
      'password',
      'text',
      'email',
      'tel',
      'number',
      'search',
      '',
    ].includes(target.type)
  ) {
    return
  }
  lastFocusedInput = target
  scheduleDetection()
}

function fieldsForSave(): DetectedAutofill | null {
  return detectAutofillFields(document)
}

function isCrossOriginFrame(): boolean {
  try {
    return window.top !== null && window.top.location.origin !== location.origin
  } catch {
    return true
  }
}

function cardFillAllowed(): boolean {
  return canFillCard(location.protocol, isCrossOriginFrame(), location.hostname)
}

function handleSubmit() {
  if (saveBlocked()) return
  const detected = fieldsForSave()
  if (!detected || !context) return
  const url = location.href
  const host = context.host
  if (detected.kind === 'signup') {
    const fields = detected.signup
    if (!fields.password.value) return
    void send<{ prompt?: boolean; offerId?: string }>({
      type: 'FORM_SUBMITTED',
      formKind: fields.change ? 'change-password' : undefined,
      host,
      username: fields.username?.value ?? '',
      password: fields.password.value,
      url,
    })
      .then((response) => {
        if (response?.prompt && response.offerId) {
          showSaveBanner(response.offerId)
        }
      })
      .catch(() => undefined)
    return
  }
  if (detected.kind === 'login') {
    const fields = detected.login
    if (fields.firstStep || !fields.password) {
      // Première étape (A09) : rien à enregistrer encore. L'identifiant
      // saisi est transmis au service worker pour être réuni au mot de
      // passe de la seconde étape dans un seul compte.
      const username = fields.username?.value.trim() ?? ''
      if (username) rememberFirstStepUsername(username, true)
      return
    }
    if (!fields.password.value) return
    void send<{ prompt?: boolean; offerId?: string }>({
      type: 'FORM_SUBMITTED',
      host,
      // Seconde étape : le champ identifiant peut être absent (affiché en
      // texte). Le service worker retrouvera alors l'identifiant de la
      // première étape mémorisé pour cet onglet.
      username: fields.username?.value ?? '',
      missingUsername: !fields.username || undefined,
      password: fields.password.value,
      url,
    })
      .then((response) => {
        if (response?.prompt && response.offerId) {
          showSaveBanner(response.offerId)
        }
      })
      .catch(() => undefined)
    return
  }
  if (detected.kind === 'card') {
    const values = readCardValues(detected.card)
    if (!values.number) return
    void send<{ prompt?: boolean; offerId?: string }>({
      type: 'FORM_SUBMITTED',
      formKind: 'card',
      host,
      card: values,
      url,
    })
      .then((response) => {
        if (response?.prompt && response.offerId) {
          showSaveBanner(response.offerId)
        }
      })
      .catch(() => undefined)
    return
  }
  const values = readIdentityValues(detected.identity)
  if (!values.email && !values.firstName && !values.lastName && !values.fullName) {
    return
  }
  void send<{ prompt?: boolean; offerId?: string }>({
    type: 'FORM_SUBMITTED',
    formKind: 'identity',
    host,
    identity: values,
    url,
  })
    .then((response) => {
      if (response?.prompt && response.offerId) {
        showSaveBanner(response.offerId)
      }
    })
    .catch(() => undefined)
}

api.runtime.onMessage.addListener(
  (
    message: {
      type?: string
      host?: string
      kind?: string
      password?: string
      code?: string
      text?: string
      autofill?: boolean
      values?: {
        kind?: string
        username?: string
        password?: string
        totp?: string
        cardholder?: string
        number?: string
        expiry?: string
        cvc?: string
        pin?: string
        brand?: string
        fullName?: string
        firstName?: string
        lastName?: string
        email?: string
        phone?: string
        address?: string
        city?: string
        postalCode?: string
        country?: string
      }
    },
    _sender,
    sendResponse,
  ) => {
    if (message?.type === 'COFFRE_PING') {
      sendResponse({ ok: true })
      return
    }
    if (message?.type === 'COFFRE_REFRESH_SAVE_BANNER') {
      // Envoyé quand une proposition vient d’être créée : la page d’arrivée
      // d’une redirection a pu demander le bandeau avant qu’elle existe.
      void refreshSaveBanner()
      sendResponse({ ok: true })
      return
    }
    if (message?.type === 'COFFRE_OPEN_MENU') {
      if (fillBlocked()) {
        sendResponse({ ok: false, error: 'excluded' })
        return
      }
      const opened = openMenuAtActiveField(commandKind(message.kind))
      sendResponse(opened ? { ok: true } : { ok: false, error: 'no-fields' })
      return
    }
    if (message?.type === 'COFFRE_FILL_GENERATED') {
      if (fillBlocked()) {
        sendResponse({ ok: false, error: 'excluded' })
        return
      }
      const filled = fillPasswordField(
        document,
        typeof message.password === 'string' ? message.password : '',
      )
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }
    if (message?.type === 'COFFRE_FILL_TOTP') {
      if (fillBlocked()) {
        sendResponse({ ok: false, error: 'excluded' })
        return
      }
      const filled = fillOtpField(
        document,
        typeof message.code === 'string' ? message.code : '',
      )
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }
    if (message?.type === 'COFFRE_FILL_TEXT') {
      if (fillBlocked()) {
        sendResponse({ ok: false, error: 'excluded' })
        return
      }
      const filled = fillActiveText(
        typeof message.text === 'string' ? message.text : '',
      )
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }
    if (message?.type === 'COFFRE_FILL_SIGNUP') {
      if (fillBlocked()) {
        sendResponse({ ok: false, error: 'excluded' })
        return
      }
      const pageHost = hostFromUrl(location.href)
      const expected = hostFromUrl(message.host ?? '') || message.host || ''
      if (
        !pageHost ||
        !expected ||
        !(pageHost === expected || hostMatches(pageHost, expected))
      ) {
        sendResponse({ ok: false, error: 'domain-mismatch' })
        return
      }
      const fields = detectSignupFields(document)
      if (!fields) {
        sendResponse({ ok: false, error: 'no-fields' })
        return
      }
      const filled = fillSignupPasswords(
        fields,
        typeof message.password === 'string' ? message.password : '',
      )
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }
    if (message?.type === 'COFFRE_FILL_PROBE') {
      // A09 : sonde sans secret. Le service worker demande à quelle étape de
      // connexion la page en est, pour ne jamais envoyer le mot de passe à
      // une première étape. Aucune valeur n'est lue ni écrite ici.
      const pageHost = hostFromUrl(location.href)
      const expected = hostFromUrl(message.host ?? '') || message.host || ''
      if (
        !pageHost ||
        !expected ||
        !(pageHost === expected || hostMatches(pageHost, expected))
      ) {
        sendResponse({ step: 'none', error: 'domain-mismatch' })
        return
      }
      if (fillBlocked()) {
        sendResponse({ step: 'none', error: 'excluded' })
        return
      }
      if (detectLoginFields(document).password) {
        sendResponse({ step: 'full' })
        return
      }
      sendResponse({
        step: detectLoginFirstStepFields(document) ? 'first' : 'none',
      })
      return
    }
    if (message?.type !== 'COFFRE_FILL_ITEM') return
    const pageHost = hostFromUrl(location.href)
    const expected = hostFromUrl(message.host ?? '') || message.host || ''
    if (
      !pageHost ||
      !expected ||
      !(pageHost === expected || hostMatches(pageHost, expected))
    ) {
      sendResponse({ ok: false, error: 'domain-mismatch' })
      return
    }
    if (fillBlocked()) {
      sendResponse({ ok: false, error: 'excluded' })
      return
    }
    const values = message.values
    if (!values) {
      sendResponse({ ok: false, error: 'credentials' })
      return
    }

    if (values.kind === 'custom') {
      const entries = Array.isArray((values as { values?: unknown }).values)
        ? ((values as { values: Array<{ label?: unknown; value?: unknown }> }).values)
        : []
      const filled = fillFieldsByLabel(
        entries
          .map((entry) => ({
            label: typeof entry.label === 'string' ? entry.label : '',
            value: typeof entry.value === 'string' ? entry.value : '',
          }))
          .filter((entry) => entry.label && entry.value),
      )
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }

    if (values.kind === 'card') {
      if (!cardFillAllowed()) {
        sendResponse({ ok: false, error: 'insecure-context' })
        return
      }
      const fields = detectCardFields(document)
      if (!fields) {
        sendResponse({ ok: false, error: 'no-fields' })
        return
      }
      const filled = fillDetectedCard(
        fields,
        {
          cardholder: values.cardholder ?? '',
          number: values.number ?? '',
          expiry: values.expiry ?? '',
          cvc: values.cvc ?? '',
          pin: values.pin ?? '',
          brand: values.brand ?? '',
        },
        Boolean(values.cvc || values.pin),
      )
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }

    if (values.kind === 'identity') {
      const fields = detectIdentityFields(document)
      if (!fields) {
        sendResponse({ ok: false, error: 'no-fields' })
        return
      }
      const filled = fillDetectedIdentity(fields, {
        fullName: values.fullName ?? '',
        firstName: values.firstName ?? '',
        lastName: values.lastName ?? '',
        email: values.email ?? '',
        phone: values.phone ?? '',
        address: values.address ?? '',
        city: values.city ?? '',
        postalCode: values.postalCode ?? '',
        country: values.country ?? '',
      })
      sendResponse(
        filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' },
      )
      return
    }

    const fields = detectLoginFields(document)
    if (!fields.password) {
      // Première étape (A09) : seul l'identifiant est rempli. Même si un
      // mot de passe accompagnait le message (course entre la sonde et ce
      // remplissage), il n'est jamais écrit dans cette page.
      const firstStep = detectLoginFirstStepFields(document)
      if (!firstStep?.username) {
        sendResponse({ ok: false, error: 'no-password' })
        return
      }
      if (!values.username) {
        sendResponse({ ok: false, error: 'credentials' })
        return
      }
      const filledFirstStep = fillDetectedLogin(
        firstStep,
        { username: values.username, password: '' },
        message.autofill !== true,
      )
      if (filledFirstStep > 0) {
        rememberFirstStepUsername(values.username)
      }
      sendResponse(
        filledFirstStep > 0
          ? { ok: true, filled: filledFirstStep }
          : { ok: false, error: 'no-fields' },
      )
      return
    }
    if (!values.password) {
      sendResponse({ ok: false, error: 'credentials' })
      return
    }
    const filled = fillDetectedLogin(
      fields,
      {
        username: values.username ?? '',
        password: values.password,
        totp: message.autofill ? '' : (values.totp ?? ''),
      },
      message.autofill !== true,
    )
    // La validation automatique n’a lieu que si l’utilisateur l’a activée et
    // jamais après un remplissage au chargement.
    if (filled > 0 && !message.autofill) {
      void loadSettings().then((settings) => {
        if (settings.autoSubmitLogin) submitLoginForm()
      })
    }
    sendResponse(filled > 0 ? { ok: true, filled } : { ok: false, error: 'no-fields' })
  },
)

window.addEventListener('message', (event) => {
  if (!menu || event.source !== menu.iframe.contentWindow) return
  if (event.origin !== MENU_ORIGIN) return
  const data = event.data as {
    type?: string
    width?: number
    height?: number
    returnFocus?: boolean
  }
  if (data?.type === 'coffre-menu-resize') {
    setMenuSize(Number(data.width), Number(data.height))
  }
  if (data?.type === 'coffre-menu-close') {
    const anchor = menu.anchor
    const returnFocus = data.returnFocus === true
    dismissedUntil = Date.now() + 5_000
    removeMenu()
    if (returnFocus && anchor.isConnected) {
      anchor.focus({ preventScroll: true })
    }
  }
})

window.addEventListener('message', (event) => {
  const fromMenu = Boolean(menu && event.source === (menu as MenuHandle).iframe.contentWindow)
  const fromBanner = Boolean(
    saveBanner && event.source === (saveBanner as SaveBannerHandle).iframe.contentWindow,
  )
  if ((!fromMenu && !fromBanner) || event.origin !== MENU_ORIGIN) return
  const data = event.data as { type?: string; requestId?: string; purpose?: string }
  if (data?.type !== 'coffre-proof-request') return
  const requestId = typeof data.requestId === 'string' ? data.requestId : ''
  const purpose = typeof data.purpose === 'string' ? data.purpose : ''
  if (!requestId || requestId.length > 64 || !PROOF_PURPOSES.has(purpose)) return
  void answerProofRequest(fromMenu ? 'menu' : 'banner', requestId, purpose)
})

window.addEventListener('message', (event) => {
  if (!saveBanner || event.source !== saveBanner.iframe.contentWindow) return
  if (event.origin !== MENU_ORIGIN) return
  const data = event.data as {
    type?: string
    width?: number
    height?: number
  }
  if (data?.type === 'coffre-save-banner-resize') {
    setSaveBannerSize(Number(data.width), Number(data.height))
  }
  if (data?.type === 'coffre-save-banner-close') {
    dismissedBanners.add(saveBanner.offerId)
    removeSaveBanner()
  }
  if (data?.type === 'coffre-save-banner-saved') {
    removeSaveBanner()
  }
})

function passkeyPayload(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  const strings = (input: unknown, max: number): string[] =>
    Array.isArray(input)
      ? input
          .filter((entry): entry is string => typeof entry === 'string')
          .map((entry) => entry.slice(0, max))
          .slice(0, 50)
      : []
  return {
    rpId: typeof source.rpId === 'string' ? source.rpId.slice(0, 253) : '',
    challenge:
      typeof source.challenge === 'string' ? source.challenge.slice(0, 2048) : '',
    userName:
      typeof source.userName === 'string' ? source.userName.slice(0, 500) : '',
    userHandle:
      typeof source.userHandle === 'string' ? source.userHandle.slice(0, 500) : '',
    allowCredentials: strings(source.allowCredentials, 1024),
    excludeCredentials: strings(source.excludeCredentials, 1024),
  }
}

function answerPasskey(
  requestId: string,
  response: { error?: string; result?: unknown; fallback?: boolean },
): void {
  window.postMessage(
    {
      source: 'coffre-webauthn',
      type: 'response',
      requestId,
      ...response,
    },
    location.origin,
  )
}

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== location.origin) return
  const data = event.data as PasskeyRelayMessage
  if (!data || data.source !== 'coffre-webauthn') return
  const requestId =
    typeof data.requestId === 'string' ? data.requestId : ''
  if (!PASSKEY_REQUEST_PATTERN.test(requestId)) return

  if (data.type === 'cancel') {
    void send({ type: 'PASSKEY_CANCEL', requestId }).catch(() => undefined)
    return
  }
  if (data.type !== 'request') return
  const kind =
    data.kind === 'create' || data.kind === 'get' ? data.kind : null
  const payload = passkeyPayload(data.payload)
  if (!kind || !payload) return

  void send<{ error?: string; result?: unknown; fallback?: boolean }>({
    type: 'PASSKEY_REQUEST',
    kind,
    requestId,
    payload,
  })
    .then((response) => {
      answerPasskey(requestId, {
        error: response?.error,
        result: response?.result,
        fallback: response?.fallback,
      })
    })
    .catch(() => {
      answerPasskey(requestId, { error: 'passkey-failed' })
    })
})

document.addEventListener('focusin', handleFocus, true)
document.addEventListener('keydown', handleFieldMenuKeydown, true)
document.addEventListener('submit', handleSubmit, true)
window.addEventListener('scroll', positionMenu, true)
window.addEventListener('resize', positionMenu)
window.addEventListener('resize', positionSaveBanner)
window.addEventListener('focus', () => void refreshSaveBanner())
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return
  autofillSentFor = ''
  autofillRouteHref = location.href
  scheduleAutofillOnLoad()
})
window.addEventListener('popstate', handleAutofillRouteChange)
window.addEventListener('hashchange', handleAutofillRouteChange)
document.addEventListener('visibilitychange', () => {
  if (
    document.visibilityState === 'visible' &&
    autofillOnLoad &&
    autofillSentFor !== location.href
  ) {
    scheduleAutofillOnLoad()
  }
})
void loadContentSettings()
api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  if (
    changes.inlineMenu ||
    changes.saveBanner ||
    changes.autofillOnLoad ||
    changes.neverFillSites ||
    changes.neverSaveSites
  ) {
    void loadContentSettings()
  }
})

const observer = new MutationObserver(() => {
  handleAutofillRouteChange()
  scheduleDetection()
})
observer.observe(document.documentElement, { childList: true, subtree: true })

injectMainWorldScript()

void send<ContentContext | null>({ type: 'CONTENT_CONTEXT' })
  .then((value) => {
    if (!value || !Number.isInteger(value.tabId) || !value.host) return
    context = value
    scheduleDetection()
    void refreshSaveBanner()
  })
  .catch(() => undefined)

window.addEventListener('pagehide', () => {
  observer.disconnect()
  removeMenu()
  removeSaveBanner()
})
