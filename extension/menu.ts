import type {
  ExtensionAutofillKind,
  ExtensionAutofillSummary,
} from '../src/lib/extensionProtocol'
import type { PhishingAssessment } from '../src/lib/phishing'
import {
  DEFAULT_PASSWORD_OPTIONS,
  generatePassword,
} from '../src/lib/password'
import {
  detailsNotice,
  loginLinks,
  renderLoginDetails,
  type LoginDetails,
} from './details'
import { localizeDocument, t } from './i18n'
import { mountLogos } from './logo'
import { nextMenuIndex } from './menuKeyboard'
import { loginSubtitle, orderMenuEntries, type LoginSummaryLabels } from './popupModel'
import { loadTheme } from './theme'

const api = (globalThis as unknown as { browser?: typeof chrome }).browser ?? chrome

localizeDocument()
mountLogos()

interface MenuQuery {
  tabId: number
  frameId: number
  host: string
  topHost: string
  url: string
  kind: ExtensionAutofillKind
  mode: 'badge' | 'save' | 'open'
  signup: boolean
}

interface SearchResponse {
  items?: ExtensionAutofillSummary[]
  error?: string
  recentId?: string
}

interface FillResponse {
  ok?: boolean
  error?: string
  phishing?: PhishingAssessment
}

interface DetailsResponse {
  details?: LoginDetails
  error?: string
}

interface SaveStatus {
  pending?: {
    username: string
    host: string
    kind?: ExtensionAutofillKind
    detail?: string
    phishing?: PhishingAssessment
  }
  error?: string
}

const $ = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Élément ${id} absent`)
  return element as T
}

const badge = $<HTMLDivElement>('badge')
const badgeButton = $<HTMLButtonElement>('badge-button')
const panel = $<HTMLDivElement>('panel')
const closeButton = $<HTMLButtonElement>('close')
const hostLabel = $<HTMLElement>('host')
const message = $<HTMLParagraphElement>('message')
const phishing = $<HTMLDivElement>('phishing')
const phishingText = $<HTMLParagraphElement>('phishing-text')
const phishingCancel = $<HTMLButtonElement>('phishing-cancel')
const phishingContinue = $<HTMLButtonElement>('phishing-continue')
const tabs = $<HTMLDivElement>('tabs')
const tabLogin = $<HTMLButtonElement>('tab-login')
const tabCard = $<HTMLButtonElement>('tab-card')
const tabIdentity = $<HTMLButtonElement>('tab-identity')
const tabCustom = $<HTMLButtonElement>('tab-custom')
const searchWrap = $<HTMLDivElement>('search-wrap')
const searchInput = $<HTMLInputElement>('search')
const aliasWrap = $<HTMLDivElement>('alias-wrap')
const aliasButton = $<HTMLButtonElement>('alias-button')
const sensitiveWrap = $<HTMLLabelElement>('sensitive-wrap')
const includeSensitive = $<HTMLInputElement>('include-sensitive')
const results = $<HTMLUListElement>('results')
const empty = $<HTMLParagraphElement>('empty')
const actions = $<HTMLDivElement>('actions')
const saveButton = $<HTMLButtonElement>('save')
const ignoreButton = $<HTMLButtonElement>('ignore')
const signup = $<HTMLElement>('signup')
const signupPreview = $<HTMLOutputElement>('signup-preview')
const signupUseButton = $<HTMLButtonElement>('signup-use')
const signupRegenerateButton = $<HTMLButtonElement>('signup-regenerate')
const excludeSiteButton = $<HTMLButtonElement>('exclude-site')

const params = new URLSearchParams(window.location.search)
let searchTimer: number | undefined
let pendingPhishing:
  | { assessment: PhishingAssessment; action: 'fill' | 'save'; itemId?: string }
  | null = null
let strongPassword = ''
let resultEntries: ExtensionAutofillSummary[] = []
let activeIndex = -1
let keyboardEntryPending = false
let kind: ExtensionAutofillKind =
  params.get('kind') === 'card' ||
  params.get('kind') === 'identity' ||
  params.get('kind') === 'custom'
    ? (params.get('kind') as ExtensionAutofillKind)
    : 'login'
const query: MenuQuery = {
  tabId: Number(params.get('tab') ?? ''),
  frameId: Number(params.get('frame') ?? ''),
  host: params.get('host') ?? '',
  topHost: params.get('top') ?? '',
  url: (params.get('url') ?? '').slice(0, 2048),
  kind,
  mode:
    params.get('mode') === 'save'
      ? 'save'
      : params.get('mode') === 'open'
        ? 'open'
        : 'badge',
  signup: params.get('signup') === '1',
}

const ERROR_KEYS: Record<string, string> = {
  'app-closed': 'menu_errorAppClosed',
  locked: 'menu_errorLocked',
  'needs-pairing': 'menu_errorPairing',
  'domain-mismatch': 'menu_errorDomain',
  'no-password': 'menu_errorNoPassword',
  'no-fields': 'menu_errorNoFields',
  'not-found': 'menu_errorNotFound',
  permission: 'menu_errorPermission',
  'insecure-context': 'menu_errorInsecure',
  'cross-origin-frame': 'menu_errorFrame',
  cancelled: 'menu_errorCancelled',
  excluded: 'menu_errorExcluded',
  'menu-not-visible': 'menu_errorNotVisible',
  'menu-not-stable': 'menu_errorNotStable',
  'confirmation-required': 'menu_errorConfirmation',
}

const MENU_TOKEN = new URLSearchParams(window.location.search).get('token') ?? ''

function send<T>(payload: Record<string, unknown>): Promise<T> {
  return api.runtime.sendMessage({ ...payload, token: MENU_TOKEN }) as Promise<T>
}

function errorText(code: string | undefined): string {
  return t((code && ERROR_KEYS[code]) || 'menu_errorGeneric')
}

interface ProofResult {
  proofId?: string
  error?: string
  exempt?: boolean
}

/**
 * Preuve de visibilité (P16) : la surface intégrée à une page demande au
 * content script de prouver qu’elle est visible, stable et au premier plan
 * avant toute action libérant un secret. Ouvert dans son propre onglet
 * d’extension, le menu est une surface de confiance (exempt).
 */
function requestProof(
  purpose: 'fill' | 'signup' | 'save' | 'never' | 'details',
): Promise<ProofResult> {
  if (window.parent === window) return Promise.resolve({ exempt: true })
  return new Promise((resolve) => {
    const requestId = 'p' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36)
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      resolve({ error: 'menu-not-visible' })
    }, 2000)
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return
      const data = event.data as { type?: string; requestId?: string; proofId?: string; error?: string }
      if (data?.type !== 'coffre-proof-result' || data.requestId !== requestId) return
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve({ proofId: data.proofId, error: data.error })
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage({ type: 'coffre-proof-request', requestId, purpose }, '*')
  })
}

let confirmBox: HTMLDivElement | null = null

function hideConfirmFill(): void {
  if (!confirmBox) return
  confirmBox.remove()
  confirmBox = null
  if (query.mode !== 'save') results.hidden = false
}

/** Cartes et identités : confirmation explicite dans la surface d’extension. */
function showConfirmFill(entry: ExtensionAutofillSummary): void {
  hideConfirmFill()
  const box = document.createElement('div')
  box.className = 'phishing'
  box.setAttribute('role', 'alert')
  const text = document.createElement('p')
  text.textContent =
    t('menu_confirmFill') +
    ' « ' +
    entry.title +
    ' » — ' +
    summaryText(entry) +
    ' · ' +
    (query.host || t('menu_unknownSite'))
  const row = document.createElement('div')
  row.className = 'phishing__actions'
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.className = 'button button--secondary'
  cancel.textContent = t('phishing_cancel')
  cancel.addEventListener('click', hideConfirmFill)
  const confirm = document.createElement('button')
  confirm.type = 'button'
  confirm.className = 'button button--primary'
  confirm.id = 'confirm-fill'
  confirm.textContent = t('menu_confirmFill')
  confirm.addEventListener('click', () => void fill(entry, false, true))
  row.append(cancel, confirm)
  box.append(text, row)
  panel.insertBefore(box, results)
  confirmBox = box
  results.hidden = true
  confirm.focus()
}

function showMessage(text: string, tone: 'info' | 'error' | 'success' = 'info') {
  message.hidden = false
  message.textContent = text
  message.className = tone === 'info' ? 'message' : `message message--${tone}`
}

function phishingTextFor(assessment: PhishingAssessment): string {
  const signal = assessment.signals[0]
  if (!signal) return t('phishing_generic')
  if (signal.knownDomain) return t('phishing_imitates', signal.knownDomain)
  if (signal.code === 'unknown-domain') return t('phishing_unknownUsername')
  if (signal.code === 'ip') return t('phishing_ip')
  if (signal.code === 'http') return t('phishing_http')
  if (signal.code === 'port') return t('phishing_port')
  return t('phishing_generic')
}

function showPhishing(
  assessment: PhishingAssessment,
  action: 'fill' | 'save',
  itemId?: string,
) {
  hideConfirmFill()
  pendingPhishing = { assessment, action, itemId }
  phishingText.textContent = phishingTextFor(assessment)
  phishing.hidden = false
  // Un remplissage sur un hôte qui n’est pas celui de l’élément est refusé
  // sans échappatoire : le bouton « Continuer » ne concerne que
  // l’enregistrement d’un mot de passe, qui n’expose aucun secret.
  phishingContinue.hidden = action === 'fill'
  actions.hidden = true
  if (action === 'save') results.hidden = true
  // A19 : action sûre (Annuler) primaire et focalisée par défaut.
  phishingCancel.focus()
}

function hidePhishing() {
  phishing.hidden = true
  pendingPhishing = null
  if (query.mode !== 'save') results.hidden = false
}

async function cancelPhishing() {
  const pending = pendingPhishing
  hidePhishing()
  if (pending) {
    await send({
      type: 'PHISHING_CHOICE',
      host: query.host,
      signals: pending.assessment.signals.map((signal) => signal.code),
      choice: 'cancel',
    }).catch(() => undefined)
  }
  if (pending?.action === 'save') {
    close()
  } else if (pending?.action === 'fill') {
    showMessage(t('phishing_cancelled'), 'info')
  }
}

function continuePhishing() {
  const pending = pendingPhishing
  if (!pending) return
  const { action } = pending
  hidePhishing()
  if (action === 'save') {
    void save(true)
  }
}

function resize(width: number, height: number) {
  window.parent.postMessage({ type: 'coffre-menu-resize', width, height }, '*')
}

function close(returnFocus = false) {
  window.parent.postMessage(
    {
      type: 'coffre-menu-close',
      ...(returnFocus ? { returnFocus: true } : {}),
    },
    '*',
  )
}

function expand() {
  badge.hidden = true
  panel.hidden = false
  resize(340, 460)
}

function updateTabs() {
  for (const [button, value] of [
    [tabLogin, 'login'],
    [tabCard, 'card'],
    [tabIdentity, 'identity'],
    [tabCustom, 'custom'],
  ] as Array<[HTMLButtonElement, ExtensionAutofillKind]>) {
    button.classList.toggle('tab--active', value === kind)
    button.setAttribute('aria-selected', String(value === kind))
  }
  sensitiveWrap.hidden = kind !== 'card'
  signup.hidden = !query.signup || kind !== 'login'
}

function renderStrongPassword(): void {
  if (!strongPassword) {
    signupPreview.textContent = ''
    return
  }
  signupPreview.textContent = `${strongPassword.slice(0, 3)}…${strongPassword.slice(-2)}`
}

async function prepareStrongPassword(): Promise<void> {
  try {
    const { generatePasswordForRules, passwordRulesForUrl } = await import(
      '../src/lib/passwordRules'
    )
    const site = passwordRulesForUrl(query.host)
    strongPassword = site
      ? generatePasswordForRules(site.rules, DEFAULT_PASSWORD_OPTIONS.length)
      : generatePassword(DEFAULT_PASSWORD_OPTIONS)
  } catch {
    strongPassword = generatePassword(DEFAULT_PASSWORD_OPTIONS)
  }
  // Q3 : l’historique du générateur pourra être alimenté ici lorsque le lot
  // sera livré. Le mot de passe complet n’est jamais affiché ni persisté.
  renderStrongPassword()
}

async function excludeSite(): Promise<void> {
  excludeSiteButton.disabled = true
  try {
    const proof = await requestProof('never')
    if (proof.error) {
      showMessage(errorText(proof.error), 'error')
      return
    }
    const response = await send<{ ok?: boolean; error?: string }>({
      type: 'SET_SITE_EXCLUSION',
      host: query.host,
      kind: 'fill',
      excluded: true,
      proofId: proof.proofId,
    })
    if (!response?.ok) {
      showMessage(errorText(response?.error), 'error')
      return
    }
    showMessage(t('menu_excluded'), 'success')
    window.setTimeout(close, 700)
  } catch {
    showMessage(t('menu_errorGeneric'), 'error')
  } finally {
    excludeSiteButton.disabled = false
  }
}

async function useStrongPassword(): Promise<void> {
  if (!strongPassword) await prepareStrongPassword()
  if (!strongPassword) return
  const proof = await requestProof('signup')
  if (proof.error) {
    showMessage(errorText(proof.error), 'error')
    return
  }
  signupUseButton.disabled = true
  try {
    const response = await send<{ ok?: boolean; error?: string }>({
      type: 'FILL_SIGNUP',
      tabId: query.tabId,
      frameId: query.frameId,
      host: query.host,
      password: strongPassword,
      proofId: proof.proofId,
    })
    if (!response?.ok) {
      showMessage(errorText(response?.error), 'error')
      return
    }
    strongPassword = ''
    showMessage(t('menu_signupFilled'), 'success')
    window.setTimeout(close, 700)
  } catch {
    showMessage(t('menu_errorGeneric'), 'error')
  } finally {
    signupUseButton.disabled = false
  }
}

function setKind(next: ExtensionAutofillKind) {
  if (kind === next) return
  kind = next
  updateTabs()
  void load(searchInput.value.trim())
}

function summaryText(entry: ExtensionAutofillSummary): string {
  if ('kind' in entry && entry.kind === 'card') {
    return [entry.brand, `•••• ${entry.last4}`, entry.expiry]
      .filter(Boolean)
      .join(' · ')
  }
  if ('kind' in entry && entry.kind === 'identity') {
    return entry.fullName || entry.email || t('menu_identityFallback')
  }
  if ('kind' in entry && entry.kind === 'custom') {
    return `${entry.fieldCount} ${t('menu_fieldCount')}`
  }
  return loginSubtitle(entry, summaryLabels())
}

function summaryLabels(): LoginSummaryLabels {
  return {
    noUsername: t('menu_noLogin'),
    withoutUsername: t('menu_withoutUsername'),
    passkeyFirst: t('menu_passkeyFirst'),
    passkeyOnSite: t('menu_passkeyOnSite'),
  }
}

async function toggleDetails(
  entry: ExtensionAutofillSummary,
  row: HTMLLIElement,
  panel: HTMLDivElement,
  toggle: HTMLButtonElement,
): Promise<void> {
  const expanded = row.dataset.expanded === 'true'
  if (expanded) {
    row.dataset.expanded = 'false'
    toggle.setAttribute('aria-expanded', 'false')
    panel.hidden = true
    return
  }

  row.dataset.expanded = 'true'
  toggle.setAttribute('aria-expanded', 'true')
  panel.hidden = false
  panel.replaceChildren()

  const links = loginLinks('urls' in entry ? entry.urls : undefined)
  if (links) panel.append(links)

  const content = document.createElement('div')
  content.className = 'details__content'
  content.append(detailsNotice(t('details_loading')))
  panel.append(content)

  if (!query.host) {
    content.replaceChildren(detailsNotice(t('details_error')))
    return
  }

  // La délivrance des détails depuis le menu intégré exige une preuve à
  // usage unique, comme le remplissage : aucun secret n’est envoyé avant
  // que le content script ait prouvé la surface visible au premier plan.
  const proof = await requestProof('details')
  if (proof.error) {
    content.replaceChildren(detailsNotice(errorText(proof.error)))
    return
  }
  try {
    const response = await send<DetailsResponse>({
      type: 'DETAILS',
      itemId: entry.id,
      host: query.host,
      url: query.url,
      proofId: proof.proofId,
    })
    if (panel.hidden) return
    if (response.error || !response.details) {
      content.replaceChildren(detailsNotice(t('details_error')))
      return
    }
    renderLoginDetails(content, response.details, () => {
      void fill(entry)
    })
  } catch {
    if (!panel.hidden) content.replaceChildren(detailsNotice(t('details_error')))
  }
}

function optionElements(): HTMLElement[] {
  return Array.from(results.querySelectorAll<HTMLElement>('[role="option"]'))
}

/** Même motif que le popup : option focusable, sélection annoncée, focus suit. */
function setActive(index: number, focus = false): void {
  const options = optionElements()
  activeIndex = index >= 0 && index < options.length ? index : -1
  options.forEach((element, position) => {
    const active = position === activeIndex
    element.tabIndex = active ? 0 : -1
    element.setAttribute('aria-selected', String(active))
    element.classList.toggle('result--active', active)
  })
  const current = options[activeIndex]
  if (current) {
    current.scrollIntoView?.({ block: 'nearest' })
    if (focus) current.focus({ preventScroll: true })
  }
}

function renderResults(items: ExtensionAutofillSummary[], recentId?: string) {
  hideConfirmFill()
  results.replaceChildren()
  empty.hidden = items.length > 0
  empty.textContent = items.length
    ? ''
    : kind === 'card'
      ? t('menu_emptyCards')
      : kind === 'identity'
        ? t('menu_emptyIdentities')
        : kind === 'custom'
          ? t('menu_emptyCustom')
          : t('menu_emptyLogins')

  // A18 : préséance douce hors recherche saisie (voir orderMenuEntries).
  // Le premier focusable suit cet ordre : Entrée remplit donc l’entrée
  // passkey quand elle passe en tête, par le même chemin prouvé qu’un clic.
  const ordered = orderMenuEntries(
    items,
    recentId,
    searchInput.value.trim() !== '',
  )

  resultEntries = ordered
  activeIndex = -1

  for (const [index, entry] of ordered.entries()) {
    const item = document.createElement('li')
    item.className = 'result'
    item.dataset.expanded = 'false'
    item.setAttribute('role', 'option')
    item.setAttribute('aria-selected', 'false')
    item.setAttribute('tabindex', '-1')
    item.setAttribute(
      'aria-label',
      `${entry.title} — ${summaryText(entry)}`,
    )
    item.addEventListener('focusin', () => setActive(index))

    const head = document.createElement('div')
    head.className = 'result__head'

    const icon = document.createElement('span')
    icon.className = 'result__icon'
    icon.textContent = (entry.title.trim()[0] ?? '?').toUpperCase()

    const text = document.createElement('div')
    text.className = 'result__text'
    const title = document.createElement('div')
    title.className = 'result__title'
    title.textContent = entry.title
    title.title = entry.title
    const sub = document.createElement('div')
    sub.className = 'result__sub'
    sub.textContent = summaryText(entry)
    sub.title = sub.textContent
    text.append(title, sub)

    const expandable = kind === 'login'
    let details: HTMLDivElement | null = null

    if (expandable) {
      const toggle = document.createElement('button')
      toggle.type = 'button'
      toggle.className = 'result__toggle'
      toggle.setAttribute('aria-expanded', 'false')
      toggle.title = t('details_expand')
      toggle.setAttribute('aria-label', `${t('details_expand')} — ${entry.title}`)

      const chevron = document.createElement('span')
      chevron.className = 'result__chevron'
      chevron.setAttribute('aria-hidden', 'true')
      chevron.textContent = '›'

      toggle.append(icon, text, chevron)
      head.append(toggle)

      details = document.createElement('div')
      details.className = 'result__details'
      details.hidden = true
      details.setAttribute('aria-live', 'polite')
      toggle.addEventListener('click', () => {
        if (details) void toggleDetails(entry, item, details, toggle)
      })
    } else {
      const main = document.createElement('div')
      main.className = 'result__main'
      main.append(icon, text)
      head.append(main)
    }

    const fillButton = document.createElement('button')
    fillButton.type = 'button'
    fillButton.className = 'button button--primary result__fill'
    fillButton.tabIndex = -1
    fillButton.textContent = t('menu_fill')
    fillButton.title = `${t('menu_fill')} — ${entry.title}`
    fillButton.setAttribute('aria-label', `${t('menu_fill')} — ${entry.title}`)
    fillButton.addEventListener('click', () => void fill(entry))

    head.append(fillButton)
    item.append(head)
    if (details) item.append(details)
    results.append(item)
  }

  if (resultEntries.length > 0) {
    setActive(-1)
    const first = optionElements()[0]
    if (first) first.tabIndex = 0
    if (keyboardEntryPending) {
      keyboardEntryPending = false
      setActive(0, true)
    }
  } else {
    keyboardEntryPending = false
  }
}

async function load(queryText: string): Promise<void> {
  const response = await send<SearchResponse>({
    type: 'MENU_SEARCH',
    tabId: query.tabId,
    frameId: query.frameId,
    host: query.host,
    query: queryText,
    kind,
  })
  if (response.error) {
    showMessage(errorText(response.error), 'error')
    renderResults([])
    return
  }
  renderResults(response.items ?? [], response.recentId)
}

async function fill(
  entry: ExtensionAutofillSummary,
  overridePhishing = false,
  confirmed = false,
) {
  const itemId = entry.id
  if (!confirmed && (kind === 'card' || kind === 'identity')) {
    showConfirmFill(entry)
    return
  }
  hideConfirmFill()
  const proof = await requestProof('fill')
  if (proof.error) {
    showMessage(errorText(proof.error), 'error')
    return
  }
  try {
    const response = await send<FillResponse>({
      type: 'MENU_FILL',
      tabId: query.tabId,
      frameId: query.frameId,
      host: query.host,
      url: query.url,
      itemId,
      kind,
      includeSensitive: kind === 'card' && includeSensitive.checked,
      overridePhishing,
      proofId: proof.proofId,
      confirmed: confirmed || undefined,
    })
    if (response.error === 'phishing-warning' && response.phishing) {
      showPhishing(response.phishing, 'fill', itemId)
      return
    }
    if (!response.ok) {
      showMessage(errorText(response.error), 'error')
      return
    }
    showMessage(
      kind === 'card'
        ? t('menu_filledCard')
        : kind === 'identity'
          ? t('menu_filledIdentity')
          : t('menu_filledLogin'),
      'success',
    )
    window.setTimeout(close, 600)
  } catch {
    showMessage(t('menu_errorGeneric'), 'error')
  }
}

async function loadSaveStatus() {
  expand()
  excludeSiteButton.hidden = true
  tabs.hidden = true
  searchWrap.hidden = true
  sensitiveWrap.hidden = true
  const response = await send<SaveStatus>({
    type: 'SAVE_STATUS',
    tabId: query.tabId,
    frameId: query.frameId,
  })
  if (!response.pending) {
    showMessage(t('menu_noPending'), 'info')
    actions.hidden = true
    return
  }
  const label = response.pending.username
  const detail = response.pending.detail ? ` (${response.pending.detail})` : ''
  showMessage(
    `${t('menu_savePrompt')} « ${label} »${detail} ${t('menu_saveFor')} ${response.pending.host} ?`,
    'info',
  )
  if (response.pending.phishing) {
    showPhishing(response.pending.phishing, 'save')
  } else {
    actions.hidden = false
  }
}

async function save(overridePhishing = false) {
  saveButton.disabled = true
  try {
    const proof = await requestProof('save')
    if (proof.error) {
      showMessage(errorText(proof.error), 'error')
      return
    }
    const response = await send<{
      ok?: boolean
      updated?: boolean
      error?: string
      phishing?: PhishingAssessment
    }>({
      type: 'SAVE_NOW',
      tabId: query.tabId,
      frameId: query.frameId,
      overridePhishing,
      proofId: proof.proofId,
    })
    if (response.error === 'phishing-warning' && response.phishing) {
      showPhishing(response.phishing, 'save')
      return
    }
    if (!response.ok) {
      showMessage(errorText(response.error), 'error')
      return
    }
    showMessage(
      response.updated ? t('menu_updated') : t('menu_saved'),
      'success',
    )
    window.setTimeout(close, 600)
  } finally {
    saveButton.disabled = false
  }
}

async function ignore() {
  const assessment = pendingPhishing?.assessment
  if (assessment) {
    await send({
      type: 'PHISHING_CHOICE',
      host: query.host,
      signals: assessment.signals.map((signal) => signal.code),
      choice: 'cancel',
    }).catch(() => undefined)
  }
  hidePhishing()
  await send({
    type: 'SAVE_DISMISS',
    tabId: query.tabId,
    frameId: query.frameId,
  }).catch(() => undefined)
  close()
}

function openPanel(): void {
  expand()
  tabs.hidden = false
  searchWrap.hidden = false
  aliasWrap.hidden = false
  excludeSiteButton.hidden = false
  updateTabs()
  if (query.signup) {
    void prepareStrongPassword()
    signupUseButton.focus()
  } else {
    searchInput.focus()
  }
  void load('')
}

function handleMenuKeydown(event: KeyboardEvent): void {
  if (panel.hidden) return
  // Composition IME (saisie en japonais, chinois, coréen…) : le menu
  // n'intercepte rien — ni flèches, ni Entrée, ni Échap — la composition
  // appartient au champ qui la reçoit.
  if (event.isComposing) return
  // Entrée maintenue (répétition automatique) : empêchée, sans remplissage.
  // Elle ne peut ni réémettre fill() sur une option ni activer par
  // répétition le bouton de confirmation focalisé d'une carte/identité ;
  // seul un appui Entrée distinct confirme. Les flèches répétées restent
  // autorisées plus bas pour la navigation.
  if (event.key === 'Enter' && event.repeat) {
    event.preventDefault()
    return
  }
  const target = event.target
  const inSearch = target === searchInput
  const inResults =
    target instanceof HTMLElement &&
    Boolean(target.closest('[role="option"]'))

  if (event.key === 'Escape') {
    if (confirmBox) {
      event.preventDefault()
      hideConfirmFill()
      const options = optionElements()
      if (activeIndex >= 0 && options[activeIndex]) {
        options[activeIndex].focus({ preventScroll: true })
      } else {
        searchInput.focus()
      }
      return
    }
    if (!phishing.hidden) {
      event.preventDefault()
      void cancelPhishing()
      return
    }
    event.preventDefault()
    close(true)
    return
  }

  if (event.ctrlKey || event.metaKey || event.altKey) return

  if (
    (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
    (inSearch || inResults) &&
    !(event.shiftKey && inSearch)
  ) {
    const options = optionElements()
    if (options.length === 0) return
    event.preventDefault()
    const next = nextMenuIndex(event.key, activeIndex, options.length)
    if (next !== null) setActive(next, true)
    return
  }

  if (inResults && (event.key === 'Home' || event.key === 'End')) {
    const options = optionElements()
    if (options.length === 0) return
    event.preventDefault()
    const next = nextMenuIndex(event.key, activeIndex, options.length)
    if (next !== null) setActive(next, true)
    return
  }

  if (event.key === 'Enter' && (inResults || (inSearch && activeIndex >= 0))) {
    // Entrée sur un contrôle interactif descendant de l'option (bouton
    // d'expansion, bouton « Remplir », lien des détails…) : le comportement
    // natif de ce contrôle prime — ni remplissage par l'option, ni
    // preventDefault. Entrée sur l'option elle-même (ou la recherche avec
    // une sélection) remplit comme un clic.
    const option =
      target instanceof HTMLElement
        ? target.closest('[role="option"]')
        : null
    if (option && target instanceof HTMLElement) {
      const interactive = target.closest('button, a')
      if (
        target !== option &&
        interactive &&
        option.contains(interactive)
      ) {
        return
      }
    }
    const entry = resultEntries[activeIndex]
    if (entry) {
      event.preventDefault()
      void fill(entry)
    }
  }
}

function init() {
  document.addEventListener('keydown', handleMenuKeydown)
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || query.mode === 'save') return
    const data = event.data as { type?: string; token?: string }
    if (data?.type !== 'coffre-menu-keyboard-enter') return
    // La source seule est forgeable par un script de la page parente.
    // La protection est l'égalité du jeton imprévisible joint au message
    // ciblé : jeton de cette surface (posé dans l'URL du menu, enregistré
    // pour cet onglet), illisible par la page — iframe d'origine extension
    // en shadow DOM fermé, origine croisée. Tout message sans ce jeton
    // exact est ignoré.
    if (!MENU_TOKEN || data.token !== MENU_TOKEN) return
    if (panel.hidden) {
      keyboardEntryPending = true
      openPanel()
      return
    }
    const options = optionElements()
    if (options.length > 0) {
      setActive(activeIndex >= 0 ? activeIndex : 0, true)
    } else {
      keyboardEntryPending = true
      searchInput.focus()
    }
  })
  hostLabel.textContent = query.topHost && query.topHost !== query.host
    ? `${query.host} · ${query.topHost}`
    : query.host || t('menu_unknownSite')

  if (query.mode === 'save') {
    void loadSaveStatus()
  } else {
    badge.hidden = query.mode === 'open'
    badgeButton.addEventListener('click', openPanel)
    searchInput.addEventListener('input', () => {
      window.clearTimeout(searchTimer)
      searchTimer = window.setTimeout(() => {
        void load(searchInput.value.trim())
      }, 150)
    })
    aliasButton.addEventListener('click', async () => {
      const response = await send<{ alias?: string; error?: string }>({
        type: 'ALIAS_GENERATE',
        host: query.host,
      })
      if (response.alias) {
        await navigator.clipboard.writeText(response.alias).catch(() => undefined)
        showMessage(`${t('menu_aliasCopied')} ${response.alias}`, 'success')
      } else {
        showMessage(errorText(response.error), 'error')
      }
    })
    tabLogin.addEventListener('click', () => setKind('login'))
    tabCard.addEventListener('click', () => setKind('card'))
    tabIdentity.addEventListener('click', () => setKind('identity'))
    tabCustom.addEventListener('click', () => setKind('custom'))
    if (query.mode === 'open') openPanel()
  }

  closeButton.addEventListener('click', () => close())
  saveButton.addEventListener('click', () => void save())
  ignoreButton.addEventListener('click', () => void ignore())
  phishingCancel.addEventListener('click', () => void cancelPhishing())
  phishingContinue.addEventListener('click', continuePhishing)
  signupUseButton.addEventListener('click', () => void useStrongPassword())
  signupRegenerateButton.addEventListener('click', () => {
    void prepareStrongPassword()
  })
  excludeSiteButton.addEventListener('click', () => void excludeSite())
}

void loadTheme()
init()
