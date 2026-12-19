import { UpdateStatus } from './UpdateStatus'
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { listen } from '@tauri-apps/api/event'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  BadgeCheck,
  CalendarClock,
  Check,
  Code2,
  FileCheck2,
  FileText,
  Fingerprint,
  FolderOpen,
  History,
  Keyboard,
  KeyRound,
  KeySquare,
  Landmark,
  LayoutDashboard,
  ListChecks,
  LockKeyhole,
  Menu as MenuIcon,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  UserRound,
  Wand2,
  Wifi,
  X,
} from 'lucide-react'
import { Sidebar } from './Sidebar'
import { Dashboard } from './Dashboard'
import { ColumnResizer } from './ColumnResizer'
import { Menu } from './Menu'
import {
  FILTER_MESSAGE_KEYS,
  countTrashedByVault,
  itemTypeMatchesFilter,
  SORT_MESSAGE_KEYS,
  type ItemFilter,
  type ItemSort,
} from '../lib/filters'
import { ItemRow } from './ItemRow'
import { ItemIcon } from './ItemIcon'
import { CommandPalette, type PaletteCommand } from './CommandPalette'
import { QUICK_ACCESS_LIMIT, quickAccessItems } from '../lib/palette'
import {
  canApplyPinSwap,
  isPinned,
  nextPinAt,
  pinnedItems,
  pinSwapAssignments,
} from '../lib/pinned'
import { AutoTypePicker } from './AutoTypePicker'
import { SshAgentBridge } from './SshAgentBridge'
import { VaultFormDialog } from './VaultFormDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { Modal } from './Modal'
import { DialogLoading, PanelLoading } from './DialogFallback'
import { ExtensionBridge } from './ExtensionBridge'
import { useVault } from '../state/VaultProvider'
import { useSettings } from '../state/SettingsProvider'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { pluralKey, type MessageKey } from '../lib/i18n'
import { useAutoLock } from '../hooks/useAutoLock'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { isMacPlatform } from '../lib/platform'
import { LAYOUT_LIMITS, useLayoutPreferences } from '../hooks/useLayoutPreferences'
import {
  loadUsage,
  recordItemUsage,
  usageTimestamp,
  type UsageMap,
} from '../lib/usage'
import { dateGroupInfo, groupItemsByDate, type DateGroup } from '../lib/dateGroups'
import {
  LIST_HEADER_HEIGHT_ESTIMATE,
  LIST_ROW_HEIGHT_ESTIMATE,
  prefixOffsets,
  resolveMeasuredHeight,
  windowForScroll,
  type MeasuredEntryHeight,
} from '../lib/listWindow'
import { formatMonthYear } from '../lib/settings'
import {
  analyzeSecurityAsync,
  itemSecurityIssue,
  securityCategoryItems,
  SECURITY_CATEGORY_LABELS,
  type SecurityCategory,
  type SecurityReport,
} from '../lib/security'
import { collectExpiries } from '../lib/expiry'
import { loadSiteSecurity, siteSecurityForHost } from '../lib/siteSecurity'
import { scanBreaches } from '../lib/breach'
import { notifyExpiringItems } from '../lib/notifications'
import {
  itemTypeLabel,
  type ItemType,
  type VaultItem,
  type VaultSummary,
} from '../lib/types'
import {
  buildSearchIndex,
  closeSearchScore,
  normalizeSearchText,
  searchQueryWords,
  shouldSearchCloseMatches,
} from '../lib/vaultSearch'
import { isTauriRuntime, openExternal } from '../lib/external'
import { copySensitive } from '../lib/clipboard'
import { safeExternalUrl } from '../lib/url'
import { generateTotp, parseTotpUri } from '../lib/totp'
import { backupAlert } from '../lib/backup'
import { getTravelMode } from '../lib/travelMode'
import { TRAY_GENERATOR_EVENT, TRAY_LOCK_EVENT } from '../lib/systemIntegration'
import type { StateUpdate } from '../lib/stateUpdate'

// Les dialogues lourds sont chargés à l’ouverture : le premier écran ne paie
// ni les importeurs de coffres tiers, ni l’éditeur d’élément complet.
const ItemDialog = lazy(() =>
  import('./ItemDialog').then((module) => ({ default: module.ItemDialog })),
)
import type { SettingsPage } from './SettingsDialog'

const SettingsDialog = lazy(() =>
  import('./SettingsDialog').then((module) => ({ default: module.SettingsDialog })),
)
const SecurityDialog = lazy(() =>
  import('./SecurityDialog').then((module) => ({ default: module.SecurityDialog })),
)
const GeneratorDialog = lazy(() =>
  import('./GeneratorDialog').then((module) => ({ default: module.GeneratorDialog })),
)

function createTypeForFilter(filter: ItemFilter): ItemType {
  return filter === 'all' ||
    filter === 'favorites' ||
    filter === 'recent' ||
    filter === 'expiring' ||
    filter === 'trash'
    ? 'login'
    : filter === 'card'
      ? 'bank-account'
      : filter
}

const GROUP_BY_DATE_KEY = 'coffre:ui:group-by-date'
const EMPTY_BREACHES: ReadonlySet<string> = new Set()
const EMPTY_SELECTION: Set<string> = new Set()
/** Table stable : les vues qui n’utilisent pas l’historique ne le lisent pas. */
const EMPTY_USAGE: UsageMap = {}

function loadGroupByDate(): boolean {
  try {
    return localStorage.getItem(GROUP_BY_DATE_KEY) !== '0'
  } catch {
    return true
  }
}

const TYPE_ORDER: ItemType[] = ['login', 'card', 'note', 'identity', 'bank-account', 'passkey', 'ssh-key', 'wifi', 'api-credential', 'software-license', 'document', 'recovery-codes']

const SECURITY_CATEGORY_KEYS: Record<SecurityCategory, MessageKey> = {
  breached: 'security.category.breached',
  weak: 'security.category.weak',
  reused: 'security.category.reused',
  similar: 'security.category.similar',
  no2fa: 'security.category.no2fa',
  passkey: 'security.category.passkey',
  noHttps: 'security.category.noHttps',
  old: 'security.category.old',
  incomplete: 'security.category.incomplete',
  duplicates: 'security.category.duplicates',
  phishing: 'security.category.phishing',
}

export function VaultApp() {
  const {
    vaults,
    items,
    warnings,
    dismissWarnings,
    readOnly,
    file,
    syncPending,
    lock,
    deleteVault,
    emptyTrash,
    trashItems,
    favoriteItems,
    recordGeneratedPassword,
    session,
    updateItem,
  } = useVault()
  const { settings } = useSettings()
  const { t, tt, intl } = useI18n()
  const { toast } = useToast()
  const layout = useLayoutPreferences()
  const macPlatform = isMacPlatform()
  const shortcutPrefix = macPlatform ? '⌘' : 'Ctrl+'
  const searchShortcut = `${shortcutPrefix}K`
  const newItemShortcut = `${shortcutPrefix}N`
  const duplicateShortcut = `${shortcutPrefix}D`
  const settingsShortcut = `${shortcutPrefix},`
  // Les poignées de colonnes et le suivi de largeur commencent à 1024 px.
  // Entre 768 et 1140 px, la barre latérale reste un rail d’icônes ; sous
  // 768 px, elle devient un tiroir et un seul panneau reste affiché.
  const desktopLayout = useMediaQuery('(min-width: 1024px)')
  const compactSidebar = useMediaQuery('(max-width: 1140px)')
  const drawerSidebar = useMediaQuery('(max-width: 767px)')
  // La barre se replie automatiquement en rail : aucun bouton dans l’en-tête
  // ne doit empiéter sur les commandes de fenêtre.
  const sidebarCollapsed = !drawerSidebar && compactSidebar

  const splitRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLElement>(null)
  const listPaneRef = useRef<HTMLElement>(null)
  const detailPaneRef = useRef<HTMLElement>(null)
  const [splitWidth, setSplitWidth] = useState(0)
  const listMax = desktopLayout
    ? Math.max(
        LAYOUT_LIMITS.listMin,
        Math.min(LAYOUT_LIMITS.listMax, Math.floor(splitWidth - 360)),
      )
    : LAYOUT_LIMITS.listMax
  const shellStyle = {
    '--sidebar-width': `${layout.sidebarWidth}px`,
    '--list-width': `${layout.listWidth}px`,
  } as unknown as CSSProperties

  const [view, setView] = useState<'vault' | 'dashboard'>('dashboard')
  const [filter, setFilter] = useState<ItemFilter>('all')
  const [vaultFilter, setVaultFilter] = useState<'all' | string>('all')
  const [search, setSearch] = useState('')
  // La saisie reste immédiate ; le filtrage et le tri d’un très gros coffre
  // sont différés et peuvent être interrompus par la frappe suivante.
  const deferredSearch = useDeferredValue(search)
  const searching = search !== deferredSearch
  const [sort, setSort] = useState<ItemSort>('name-asc')
  const [groupByDate, setGroupByDate] = useState(loadGroupByDate)
  const [usage, setUsage] = useState<UsageMap>(() => loadUsage())
  const [selectionState, setSelectionState] = useState<{
    scope: string
    mode: boolean
    ids: Set<string>
  }>({ scope: '', mode: false, ids: EMPTY_SELECTION })
  // Fenêtrage de la liste (U27) : position relative au haut de la liste,
  // hauteurs mesurées des entrées déjà rendues, position à restaurer au
  // retour sur la liste et focus clavier en attente d’une ligne rendue.
  const [listScroll, setListScroll] = useState({ scope: '', top: 0, viewport: 0 })
  const [measuredHeights, setMeasuredHeights] = useState<
    ReadonlyMap<string, MeasuredEntryHeight>
  >(new Map())
  const measuredHeightsRef = useRef<ReadonlyMap<string, MeasuredEntryHeight>>(
    measuredHeights,
  )
  const savedScrollRef = useRef({ scope: '', top: 0 })
  const pendingFocusRef = useRef<string | null>(null)
  const pendingFoundCountRef = useRef(0)
  // Dernière ligne focalisée (id + index dans la liste filtrée) et
  // horodatage du dernier défilement manuel (molette/tactile) : si la
  // ligne focalisée sort de la fenêtre pendant ce défilement, le focus
  // suit la fenêtre au lieu d’être perdu avec le démontage de la ligne.
  // Un horodatage (et non un booléen) survit aux rendus intermédiaires
  // de l’animation de défilement, où la ligne est encore focalisée.
  const lastFocusedRowRef = useRef<{ id: string; index: number } | null>(null)
  const manualScrollRef = useRef(0)
  const scrollRafRef = useRef<number | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Élément à ouvrir directement en modification (copie d’un « Dupliquer »).
  const [editOnOpenId, setEditOnOpenId] = useState<string | null>(null)
  const [createType, setCreateType] = useState<ItemType | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialPage, setSettingsInitialPage] = useState<SettingsPage>('general')
  const [securityOpen, setSecurityOpen] = useState(false)
  const [securityCategory, setSecurityCategory] = useState<SecurityCategory | null>(null)
  // Un filtre de coffre supprimé retombe sur « tous les coffres » sans effet
  // de synchronisation.
  const activeVaultFilter =
    vaultFilter === 'all' || vaults.some((vault) => vault.id === vaultFilter)
      ? vaultFilter
      : 'all'
  const selectionScope = `${filter}\u0000${activeVaultFilter}\u0000${deferredSearch}\u0000${securityCategory ?? ''}`
  const listScope = `${selectionScope}\u0000${sort}`
  const activeSelection =
    selectionState.scope === selectionScope ? selectionState : null
  const selectionMode = activeSelection?.mode ?? false
  const rawSelectedIds = activeSelection?.ids ?? EMPTY_SELECTION
  const selectedIds = useMemo(() => {
    if (rawSelectedIds.size === 0) return rawSelectedIds
    // Élagage en O(n + m) : un seul passage sur les éléments construit
    // l’ensemble des identifiants existants, au lieu d’un items.some
    // par identifiant sélectionné (coût quadratique sur un gros coffre).
    const existingIds = new Set<string>()
    for (const item of items) {
      if (!item.deletedAt) existingIds.add(item.id)
    }
    const next = new Set(
      [...rawSelectedIds].filter((id) => existingIds.has(id)),
    )
    return next.size === rawSelectedIds.size ? rawSelectedIds : next
  }, [items, rawSelectedIds])
  const listScopeRef = useRef(listScope)
  listScopeRef.current = listScope
  // Distance du haut de la liste au haut du contenu défilant du panneau
  // (barre d’outils et remplissage compris), indépendante de scrollTop.
  const listBaseOffset = () => {
    const pane = listPaneRef.current
    const list = pane?.querySelector<HTMLElement>('.item-list')
    if (!pane || !list) return 0
    return (
      list.getBoundingClientRect().top -
      pane.getBoundingClientRect().top +
      pane.scrollTop
    )
  }
  const syncListScroll = () => {
    const pane = listPaneRef.current
    if (!pane) return
    const scope = listScopeRef.current
    const top = Math.max(0, pane.scrollTop - listBaseOffset())
    savedScrollRef.current = { scope, top: pane.scrollTop }
    // Saut clavier en attente : la position réelle du panneau peut être
    // clampée avant l expansion des hauteurs mesurées (WebKit) ; ne pas
    // écraser la cible du saut avec cette position transitoire. Un geste
    // manuel annule le saut (onManualListScroll), le garde-fou tombe.
    if (pendingFocusRef.current) return
    const viewport = pane.clientHeight
    setListScroll((previous) =>
      previous.scope === scope && previous.top === top && previous.viewport === viewport
        ? previous
        : { scope, top, viewport },
    )
  }
  const onListPaneScroll = () => {
    const pane = listPaneRef.current
    if (!pane) return
    savedScrollRef.current = { scope: listScopeRef.current, top: pane.scrollTop }
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null
      syncListScroll()
    })
  }
  // Défilement manuel (molette ou tactile) : un saut clavier estimé qui
  // n’a pas encore rendu sa ligne cible ne doit pas voler le focus plus
  // tard ; le focus perdu par démontage suit alors la fenêtre (effet
  // plus bas). Un saut clavier passe par scrollTop, jamais par ces
  // événements, donc pendingFocusRef y survit.
  const onManualListScroll = () => {
    pendingFocusRef.current = null
    manualScrollRef.current = Date.now()
  }
  const [sidebarOpen, setSidebarOpen] = useState(false)
  useEffect(() => {
    if (!drawerSidebar) setSidebarOpen(false)
  }, [drawerSidebar])

  // Changer de filtre ou de recherche repart du haut de la liste :
  // sans cela, on peut atterrir sur une zone vide d’une liste plus courte.
  useEffect(() => {
    savedScrollRef.current = { scope: listScope, top: 0 }
    pendingFocusRef.current = null
    lastFocusedRowRef.current = null
    manualScrollRef.current = 0
    if (listPaneRef.current) listPaneRef.current.scrollTop = 0
    setListScroll((previous) =>
      previous.scope === listScope && previous.top === 0
        ? previous
        : { scope: listScope, top: 0, viewport: previous.viewport },
    )
  }, [activeVaultFilter, deferredSearch, filter, securityCategory, listScope])

  // Retour sur la liste (tableau de bord fermé) : retrouver la position de
  // défilement mémorisée pour la même liste, au lieu de repartir du haut.
  useEffect(() => {
    if (view !== 'vault') return
    const pane = listPaneRef.current
    if (!pane) return
    const saved = savedScrollRef.current
    if (saved.scope === listScope && saved.top > 0) {
      pane.scrollTop = saved.top
    }
    syncListScroll()
    // La portée lue par syncListScroll vient de listScopeRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0
  }, [view])

  useEffect(() => {
    if (detailPaneRef.current) detailPaneRef.current.scrollTop = 0
  }, [selectedId])
  const [vaultForm, setVaultForm] = useState<
    { mode: 'create' } | { mode: 'rename'; vault: VaultSummary } | null
  >(null)
  const [vaultToDelete, setVaultToDelete] = useState<VaultSummary | null>(null)
  const [showEmptyTrash, setShowEmptyTrash] = useState(false)
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [paletteItemId, setPaletteItemId] = useState<string | null>(null)
  const breachRevision = useMemo(
    () =>
      items
        .filter((item) => item.type === 'login' && !item.deletedAt)
        .map((item) => `${item.id}:${item.updatedAt}`)
        .join('|'),
    [items],
  )
  // L’état de vérification est lié à la révision des éléments : un changement
  // de coffre ou de réglage invalide implicitement les résultats précédents.
  const [breachState, setBreachState] = useState<{
    scope: string
    ids: ReadonlySet<string>
    status: 'idle' | 'checking' | 'done' | 'error'
  }>({ scope: '', ids: EMPTY_BREACHES, status: 'idle' })
  const breachScope = settings.breachCheck ? breachRevision : ''
  const breachedIds = breachState.scope === breachScope ? breachState.ids : EMPTY_BREACHES
  const breachStatus = breachState.scope === breachScope ? breachState.status : 'idle'
  const breachScopeRef = useRef(breachScope)
  useEffect(() => {
    breachScopeRef.current = breachScope
  }, [breachScope])

  const [siteSecurityRevision, setSiteSecurityRevision] = useState(0)
  useEffect(() => {
    let active = true
    void loadSiteSecurity().then(() => {
      if (active) setSiteSecurityRevision((value) => value + 1)
    })
    return () => {
      active = false
    }
  }, [])
  const siteSecurityLookup = useCallback(
    (host: string) => {
      void siteSecurityRevision
      return siteSecurityForHost(host)
    },
    [siteSecurityRevision],
  )
  const [securityReport, setSecurityReport] = useState<SecurityReport | null>(
    null,
  )
  const [securityAnalysisError, setSecurityAnalysisError] = useState(false)
  // Ajustement pendant le rendu (pattern React) : si les entrées de l’analyse
  // ont changé depuis le rendu précédent, le rapport et l’erreur périmés sont
  // effacés avant que quoi que ce soit soit rendu — un consommateur ne peut
  // donc jamais recevoir l’ancien rapport avec les nouveaux éléments.
  const [previousSecurityScope, setPreviousSecurityScope] = useState<{
    items: typeof items
    breachedIds: typeof breachedIds
    lookup: typeof siteSecurityLookup
  } | null>(null)
  if (
    previousSecurityScope === null ||
    previousSecurityScope.items !== items ||
    previousSecurityScope.breachedIds !== breachedIds ||
    previousSecurityScope.lookup !== siteSecurityLookup
  ) {
    setPreviousSecurityScope({ items, breachedIds, lookup: siteSecurityLookup })
    setSecurityReport(null)
    setSecurityAnalysisError(false)
  }
  useEffect(() => {
    // Analyse découpée en tranches (U28) : tant qu’elle n’est pas terminée,
    // aucun rapport n’est publié. Le nettoyage annule l’analyse en cours
    // (verrouillage : la vue est démontée ; ou nouvel état du coffre).
    setSecurityAnalysisError(false)
    const controller = new AbortController()
    analyzeSecurityAsync(
      items,
      undefined,
      breachedIds,
      siteSecurityLookup,
      controller.signal,
    )
      .then((report) => {
        if (!controller.signal.aborted) setSecurityReport(report)
      })
      .catch((error: unknown) => {
        // Une annulation est attendue (verrouillage ou nouvel état) : rien à
        // publier. Toute autre erreur est signalée par un état booléen — le
        // message affiché reste générique, aucun secret n’y transite.
        if (
          error &&
          typeof error === 'object' &&
          (error as { name?: unknown }).name === 'AbortError'
        ) {
          return
        }
        if (!controller.signal.aborted) setSecurityAnalysisError(true)
      })
    return () => controller.abort()
  }, [items, breachedIds, siteSecurityLookup])

  const checkBreaches = useCallback(async () => {
    if (!settings.breachCheck || breachStatus === 'checking') return
    const scope = breachScope
    setBreachState({ scope, ids: breachedIds, status: 'checking' })
    try {
      const result = await scanBreaches(items)
      if (scope !== breachScopeRef.current) return
      setBreachState({ scope, ids: new Set(result.breachedItemIds), status: 'done' })
    } catch {
      if (scope !== breachScopeRef.current) return
      setBreachState({ scope, ids: breachedIds, status: 'error' })
    }
  }, [breachScope, breachStatus, breachedIds, items, settings.breachCheck])
  const securityIssueById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof itemSecurityIssue>>()
    if (!securityReport) return map
    for (const item of items) {
      const issue = itemSecurityIssue(item, securityReport)
      if (issue) map.set(item.id, issue)
    }
    return map
  }, [items, securityReport])
  const dashboardBackupAlert = useMemo(
    () =>
      backupAlert(
        settings,
        isTauriRuntime() ? 'desktop' : 'web',
        { travel: file ? getTravelMode(file.id)?.enabled === true : false },
      ),
    [settings, file],
  )
  const expiryEvents = useMemo(() => collectExpiries(items), [items])
  const expiryByItem = useMemo(() => {
    const map = new Map<string, (typeof expiryEvents)[number]>()
    for (const event of expiryEvents) {
      if (!map.has(event.item.id)) map.set(event.item.id, event)
    }
    return map
  }, [expiryEvents])
  const setSelectedIds = useCallback(
    (update: StateUpdate<Set<string>>) => {
      setSelectionState((previous) => {
        const base =
          previous.scope === selectionScope
            ? previous
            : { scope: selectionScope, mode: false, ids: EMPTY_SELECTION }
        return {
          ...base,
          ids: typeof update === 'function' ? update(base.ids) : update,
        }
      })
    },
    [selectionScope],
  )
  const setSelectionMode = useCallback(
    (update: StateUpdate<boolean>) => {
      setSelectionState((previous) => {
        const base =
          previous.scope === selectionScope
            ? previous
            : { scope: selectionScope, mode: false, ids: EMPTY_SELECTION }
        return {
          ...base,
          mode: typeof update === 'function' ? update(base.mode) : update,
        }
      })
    },
    [selectionScope],
  )
  const [bulkBusy, setBulkBusy] = useState(false)
  const [showBulkTrash, setShowBulkTrash] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const element = splitRef.current
    if (!element || !desktopLayout) return
    const observer = new ResizeObserver(([entry]) => {
      setSplitWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [desktopLayout, view])

  useEffect(() => {
    if (!desktopLayout || splitWidth === 0) return
    if (layout.listWidth > listMax) layout.setListWidth(listMax)
  }, [desktopLayout, layout, listMax, splitWidth])

  useAutoLock(
    settings.autoLockMinutes,
    settings.lockOnHide,
    settings.lockOnFocusLoss,
    lock,
  )

  const expiryEventsRef = useRef(expiryEvents)
  useEffect(() => {
    expiryEventsRef.current = expiryEvents
  }, [expiryEvents])

  // Rappels à l’ouverture ou après une modification : une seule notification
  // par échéance et par jour, sans requête réseau.
  useEffect(() => {
    if (!settings.expiryNotifications || expiryEvents.length === 0) return
    const due = notifyExpiringItems(expiryEvents)
    if (due.length > 0) {
      toast(
        t(
          pluralKey(due.length, 'vault.expiryToast.one', 'vault.expiryToast.other'),
          { count: due.length },
        ),
        'info',
      )
    }
  }, [settings.expiryNotifications, expiryEvents, t, toast])

  // Vérification périodique tant que l’application reste ouverte.
  useEffect(() => {
    if (!settings.expiryNotifications) return
    const timer = window.setInterval(() => {
      const due = notifyExpiringItems(expiryEventsRef.current)
      if (due.length > 0) {
        toast(
          t(
            pluralKey(due.length, 'vault.expiryToast.one', 'vault.expiryToast.other'),
            { count: due.length },
          ),
          'info',
        )
      }
    }, 60 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [settings.expiryNotifications, t, toast])

  /** Enregistre l’ouverture ou la copie d’un élément : c’est cet horodatage
   * qui alimente le tri « Dernière utilisation » et la vue « Récents ». */
  const markUsed = useCallback((itemId: string) => {
    setUsage(recordItemUsage(itemId))
  }, [])

  // A10 : copie depuis la ligne (menu contextuel) — même circuit que les
  // raccourcis i/p/t de l'effet ci-dessous : copySensitive (effacement
  // selon le réglage, verrouillage compris), toast, marquage d'usage.
  // La lecture seule n'y change rien, comme pour les raccourcis existants
  // (seule la création y est refusée) ; le coffre verrouillé ne monte pas
  // la liste, donc aucun menu n'y est disponible.
  const copyItemValue = useCallback(
    async (item: VaultItem, value: string, label: string) => {
      if (!value) return
      const success = await copySensitive(
        value,
        settings.clipboardClearSeconds,
        () => toast(tt('Presse-papiers effacé'), 'info'),
      )
      if (!success) {
        toast(tt('Impossible de copier'), 'error')
        return
      }
      markUsed(item.id)
      const suffix =
        settings.clipboardClearSeconds > 0
          ? ` · effacement dans ${settings.clipboardClearSeconds} s`
          : ''
      toast(`${label} copié${suffix}`, 'success')
    },
    [markUsed, settings.clipboardClearSeconds, toast, tt],
  )

  const copyItemTotpCode = useCallback(
    async (item: VaultItem) => {
      if (!('totp' in item) || !item.totp.trim()) return
      try {
        const code = await generateTotp(parseTotpUri(item.totp))
        await copyItemValue(item, code, 'Code TOTP')
      } catch {
        // Clé 2FA illisible : aucun effet de bord (comme le raccourci t).
      }
    },
    [copyItemValue],
  )

  // U23 : une copie depuis la mini-fenêtre enregistre l’usage côté pont de
  // la fenêtre principale ; l’état local des récents suit sans rechargement.
  useEffect(() => {
    const reload = () => setUsage(loadUsage())
    window.addEventListener('coffre:quick-usage-recorded', reload)
    return () => window.removeEventListener('coffre:quick-usage-recorded', reload)
  }, [])

  useEffect(() => {
    if (!isTauriRuntime()) return
    let unlisten: (() => void) | undefined
    void listen('coffre:quick-search', () => {
      searchRef.current?.focus()
      searchRef.current?.select()
    }).then((cleanup) => {
      unlisten = cleanup
    })
    return () => unlisten?.()
  }, [])

  useEffect(() => {
    if (!isTauriRuntime()) return
    let disposed = false
    const cleanups: Array<() => void> = []
    const register = <T,>(event: string, handler: () => void) => {
      void listen<T>(event, handler)
        .then((cleanup) => {
          if (disposed) cleanup()
          else cleanups.push(cleanup)
        })
        .catch(() => undefined)
    }
    register(TRAY_GENERATOR_EVENT, () => setGeneratorOpen(true))
    register(TRAY_LOCK_EVENT, () => lock())
    return () => {
      disposed = true
      for (const cleanup of cleanups) cleanup()
    }
  }, [lock])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const dialogOpen = Boolean(document.querySelector('.modal-overlay'))
      const target = event.target as HTMLElement | null
      const typing =
        (typeof target?.matches === 'function' &&
          target.matches('input, textarea, select, [contenteditable]'))

      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'n' &&
        !dialogOpen &&
        !readOnly
      ) {
        event.preventDefault()
        setView('vault')
        setSecurityCategory(null)
        setCreateType('login')
        return
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !dialogOpen) {
        event.preventDefault()
        setPaletteOpen(true)
        return
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        (event.key === ',' || event.code === 'Comma') &&
        !dialogOpen
      ) {
        event.preventDefault()
        setSettingsOpen(true)
        return
      }

      if (event.key === 'Escape' && !dialogOpen && !typing) {
        if (createType) {
          setCreateType(null)
          return
        }
        setSelectedId(null)
        setSidebarOpen(false)
        return
      }

      // U21 : copier / ouvrir l’élément sélectionné, et aide (?).
      // Aucun raccourci pendant une saisie, une sélection de texte, un menu
      // ouvert ou le mode de sélection multiple ; la fiche en édition (champs
      // présents dans le panneau) est aussi épargnée.
      if (!dialogOpen && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const textSelection = window.getSelection()
        const hasTextSelection = Boolean(
          textSelection && !textSelection.isCollapsed && textSelection.toString(),
        )
        const menuOpen = Boolean(document.querySelector('.menu__panel'))

        if (event.repeat) return

        if (event.key === '?' && !hasTextSelection && !menuOpen && !selectionMode) {
          event.preventDefault()
          setShortcutsOpen(true)
          return
        }

        if (!event.shiftKey && !hasTextSelection && !menuOpen) {
          const key = event.key.toLowerCase()
          if (key === 'i' || key === 'p' || key === 't' || key === 'o') {
            if (selectionMode) return
            if (
              Array.from(
                document.querySelectorAll(
                  '.item-panel input, .item-panel textarea, .item-panel select',
                ),
              ).some(
                (field) =>
                  (field as HTMLInputElement).type !== 'file' &&
                  (field as HTMLInputElement).type !== 'hidden' &&
                  field.getClientRects().length > 0,
              )
            ) {
              return
            }
            const focusedRow = target?.closest<HTMLElement>('.item-row')
            const candidateId = focusedRow?.dataset.itemId ?? selectedId
            const item = candidateId
              ? items.find((entry) => entry.id === candidateId)
              : undefined
            if (!item || item.type !== 'login') return
            event.preventDefault()

            if (key === 'i') {
              void copyItemValue(item, item.username, 'Identifiant')
            } else if (key === 'p') {
              void copyItemValue(item, item.password, 'Mot de passe')
            } else if (key === 't') {
              void copyItemTotpCode(item)
            } else {
              const url = item.urls.map((entry) => safeExternalUrl(entry)).find(Boolean)
              if (url) void openExternal(url)
            }
            return
          }
        }
      }

      if (!dialogOpen && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (
          event.key.toLowerCase() === 'n' &&
          filter !== 'trash' &&
          filter !== 'passkey'
        ) {
          event.preventDefault()
          setView('vault')
          setCreateType(createTypeForFilter(filter))
        }
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [
    createType,
    filter,
    readOnly,
    items,
    selectedId,
    selectionMode,
    copyItemValue,
    copyItemTotpCode,
  ])

  const activeVault = vaults.find((vault) => vault.id === activeVaultFilter)
  const scopedItems = useMemo(() => {
    const base = securityCategory
      ? securityReport
        ? securityCategoryItems(securityReport, securityCategory)
        : []
      : items
    return activeVaultFilter === 'all'
      ? base
      : base.filter((item) => item.vaultId === activeVaultFilter)
  }, [items, securityCategory, securityReport, activeVaultFilter])

  /** Index de recherche pré-calculé : les chaînes ne sont normalisées qu’une
   * fois par élément, jamais à chaque frappe. */
  const searchIndex = useMemo(() => buildSearchIndex(items), [items])

  const groupingActive =
    groupByDate && !securityCategory && filter !== 'expiring'
  // Seules les vues « Récents » et « Dernière utilisation » dépendent de
  // l’historique. Ailleurs, garder une table stable évite de recalculer tout
  // le filtrage et le tri à chaque ouverture d’élément.
  const listUsesUsage = filter === 'recent' || sort === 'last-used'
  const listUsage = listUsesUsage ? usage : EMPTY_USAGE
  const groupDateOf = useCallback(
    (item: VaultItem): string | number | null => {
      if (filter === 'trash') return item.deletedAt
      if (filter === 'recent' || sort === 'last-used') {
        return listUsage[item.id]?.lastUsedAt ?? null
      }
      if (sort === 'created') return item.createdAt
      return item.updatedAt
    },
    [filter, sort, listUsage],
  )

  const filteredItems = useMemo(() => {
    const query = normalizeSearchText(deferredSearch.trim())
    // Candidats selon les autres filtres (vue, type, favoris…), sans la requête.
    const pool = scopedItems.filter((item) => {
      if (securityCategory) {
        if (item.deletedAt) return false
        return true
      }
      if (filter === 'trash') {
        if (!item.deletedAt) return false
      } else {
        if (item.deletedAt) return false
        if (filter === 'favorites' && !item.favorite) return false
        if (filter === 'recent' && !listUsage[item.id]) return false
        if (filter === 'expiring' && !expiryByItem.has(item.id)) return false
        if (
          filter !== 'all' &&
          filter !== 'favorites' &&
          filter !== 'recent' &&
          filter !== 'expiring' &&
          !itemTypeMatchesFilter(item.type, filter)
        ) {
          return false
        }
      }
      return true
    })

    // Exacts : comportement historique (phrase incluse dans l’index).
    // Proches (U22) : seulement s’il y a peu d’exacts, et toujours après eux
    // (tier 1 ci-dessous), pour ne pas changer l’ordre des exacts.
    const exactIds = new Set<string>()
    const closeIds = new Set<string>()
    if (query) {
      for (const item of pool) {
        if ((searchIndex.get(item.id) ?? '').includes(query)) exactIds.add(item.id)
      }
      if (shouldSearchCloseMatches(exactIds.size)) {
        const words = searchQueryWords(query)
        for (const item of pool) {
          if (exactIds.has(item.id)) continue
          const closeScore = closeSearchScore(searchIndex.get(item.id) ?? '', words)
          if (closeScore !== null && closeScore > 0) {
            closeIds.add(item.id)
          }
        }
      }
    }
    const entries = pool
      .filter((item) => !query || exactIds.has(item.id) || closeIds.has(item.id))
      .map((item) => ({
        item,
        rank: groupingActive ? dateGroupInfo(groupDateOf(item)).rank : 0,
        tier: closeIds.has(item.id) ? 1 : 0,
      }))

    entries.sort((left, right) => {
      if (left.tier !== right.tier) return left.tier - right.tier
      const a = left.item
      const b = right.item
      if (groupingActive && left.rank !== right.rank) return left.rank - right.rank
      if (filter === 'trash' && !securityCategory) {
        return (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '')
      }
      // La vue « Bientôt expirés » suit l’échéance la plus proche.
      if (filter === 'expiring' && !securityCategory) {
        const aDate = expiryByItem.get(a.id)?.date ?? '9999-12-31'
        const bDate = expiryByItem.get(b.id)?.date ?? '9999-12-31'
        if (aDate !== bDate) return aDate.localeCompare(bDate)
        return a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
      }
      // Les vues « Récents » et le tri « Dernière utilisation » suivent
      // l’horodatage de la dernière utilisation.
      if (listUsesUsage && !securityCategory) {
        const delta = usageTimestamp(listUsage, b.id) - usageTimestamp(listUsage, a.id)
        if (delta !== 0) return delta
        return b.updatedAt.localeCompare(a.updatedAt)
      }
      // Les favoris restent en tête, puis le tri choisi s’applique.
      if (a.favorite !== b.favorite) return a.favorite ? -1 : 1
      switch (sort) {
        case 'name-desc':
          return b.title.localeCompare(a.title, 'fr', { sensitivity: 'base' })
        case 'updated':
          return b.updatedAt.localeCompare(a.updatedAt)
        case 'created':
          return b.createdAt.localeCompare(a.createdAt)
        case 'type': {
          const delta = TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)
          return delta !== 0
            ? delta
            : a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
        }
        default:
          return a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' })
      }
    })
    return entries.map((entry) => entry.item)
  }, [
    scopedItems,
    filter,
    deferredSearch,
    sort,
    listUsesUsage,
    listUsage,
    searchIndex,
    expiryByItem,
    securityCategory,
    groupingActive,
    groupDateOf,
  ])

  useEffect(() => {
    try {
      localStorage.setItem(GROUP_BY_DATE_KEY, groupByDate ? '1' : '0')
    } catch {
      // Le stockage local peut être indisponible : la préférence reste en mémoire.
    }
  }, [groupByDate])

  const dateGroups = useMemo(
    () => (groupingActive ? groupItemsByDate(filteredItems, groupDateOf) : null),
    [groupingActive, filteredItems, groupDateOf],
  )

  // Liste aplatie pour le fenêtrage : en-têtes de date et lignes dans
  // l’ordre d’affichage, avec pour chaque ligne son indice dans la liste
  // filtrée complète (flèches et Début/Fin traversent toute la liste).
  type ListEntry =
    | { kind: 'header'; key: string; group: DateGroup<VaultItem> }
    | {
        kind: 'row'
        key: string
        item: VaultItem
        itemIndex: number
        /** En-tête du groupe de la ligne ('' sans regroupement) : sert
         * de clé stable au segment de lignes d’un début de fenêtre. */
        groupKey: string
      }
  const listEntries = useMemo(() => {
    const indexById = new Map(
      filteredItems.map((item, index) => [item.id, index] as const),
    )
    const entryIndexById = new Map<string, number>()
    const entries: ListEntry[] = []
    let currentGroupKey = ''
    const pushRow = (item: VaultItem) => {
      entryIndexById.set(item.id, entries.length)
      entries.push({
        kind: 'row',
        key: item.id,
        item,
        itemIndex: indexById.get(item.id) ?? -1,
        groupKey: currentGroupKey,
      })
    }
    if (dateGroups) {
      for (const group of dateGroups) {
        currentGroupKey = 'header:' + group.key
        entries.push({ kind: 'header', key: currentGroupKey, group })
        for (const item of group.items) pushRow(item)
      }
    } else {
      for (const item of filteredItems) pushRow(item)
    }
    return { entries, indexById, entryIndexById }
  }, [dateGroups, filteredItems])

  const entryHeights = useMemo(
    () =>
      listEntries.entries.map((entry) =>
        // La signature d’une ligne est son titre courant : après un
        // renommage, la hauteur mesurée de l’ancien titre est périmée
        // et l’estimation reprend jusqu’à la prochaine mesure.
        resolveMeasuredHeight(
          measuredHeights,
          entry.key,
          entry.kind === 'header' ? entry.key : entry.item.title,
          entry.kind === 'header'
            ? LIST_HEADER_HEIGHT_ESTIMATE
            : LIST_ROW_HEIGHT_ESTIMATE,
        ),
      ),
    [listEntries, measuredHeights],
  )
  const listOffsets = useMemo(() => prefixOffsets(entryHeights), [entryHeights])
  const activeScroll =
    listScroll.scope === listScope ? listScroll : { top: 0, viewport: 0 }
  const listWindow = useMemo(
    () =>
      windowForScroll(entryHeights, {
        scrollTop: activeScroll.top,
        viewportHeight: activeScroll.viewport || 600,
      }),
    [entryHeights, activeScroll.top, activeScroll.viewport],
  )

  // Regroupe la fenêtre en segments rendus : un en-tête ouvre son segment,
  // les lignes qui suivent (et celles d’un début de fenêtre sans en-tête)
  // restent dans le segment courant.
  const listSegments = useMemo(() => {
    const segments: {
      key: string
      header: Extract<ListEntry, { kind: 'header' }> | null
      headerIndex: number
      rows: Extract<ListEntry, { kind: 'row' }>[]
    }[] = []
    for (
      let index = listWindow.startIndex;
      index < listWindow.endIndex;
      index += 1
    ) {
      const entry = listEntries.entries[index]
      if (!entry) continue
      if (entry.kind === 'header') {
        segments.push({ key: entry.key, header: entry, headerIndex: index, rows: [] })
      } else if (segments.length > 0) {
        segments[segments.length - 1].rows.push(entry)
      } else {
        // Clé par groupe (stable pendant le défilement) plutôt que par
        // première ligne rendue : sinon chaque décalage de fenêtre
        // remonte les lignes du segment et tue le focus d’une ligne
        // pourtant toujours rendue.
        segments.push({
          key: 'rows:' + entry.groupKey,
          header: null,
          headerIndex: -1,
          rows: [entry],
        })
      }
    }
    return segments
  }, [listEntries, listWindow])

  // Hauteur réelle des entrées rendues : elle remplace l’estimation pour
  // les fenêtres suivantes, ce qui garde la hauteur totale cohérente
  // pendant les défilements rapides comme lents.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const next = new Map(measuredHeightsRef.current)
    let changed = false
    list.querySelectorAll<HTMLElement>('.item-row').forEach((el) => {
      const key = el.dataset.itemId
      if (!key) return
      const height = el.getBoundingClientRect().height
      // Signature = titre courant de la ligne : une mesure prise sous
      // un ancien titre ne vaut pas pour le nouveau.
      const entryIndex = listEntries.entryIndexById.get(key)
      const entry = entryIndex === undefined ? undefined : listEntries.entries[entryIndex]
      const signature = entry?.kind === 'row' ? entry.item.title : key
      const known = next.get(key)
      const knownHeight =
        known && known.signature === signature
          ? known.height
          : LIST_ROW_HEIGHT_ESTIMATE
      if (height > 0 && Math.abs(knownHeight - height) > 0.5) {
        next.set(key, { height, signature })
        changed = true
      }
    })
    list.querySelectorAll<HTMLElement>('[data-list-header]').forEach((el) => {
      const key = el.dataset.listHeader
      if (!key) return
      const height = el.getBoundingClientRect().height
      const known = next.get(key)
      const knownHeight =
        known && known.signature === key ? known.height : LIST_HEADER_HEIGHT_ESTIMATE
      if (height > 0 && Math.abs(knownHeight - height) > 0.5) {
        next.set(key, { height, signature: key })
        changed = true
      }
    })
    if (changed) {
      measuredHeightsRef.current = next
      setMeasuredHeights(next)
    }
  })

  // Focus clavier différé : la ligne cible entre dans la fenêtre après le
  // saut de défilement, ce passage la rend et reçoit le focus.
  useEffect(() => {
    const id = pendingFocusRef.current
    if (!id || !listRef.current) return
    const selector =
      '[data-item-id="' + CSS.escape(id) + '"]'
    const el = listRef.current.querySelector<HTMLElement>(selector)
    if (el) {
      el.focus({ preventScroll: true })
      // La mesure des hauteurs qui suit peut encore exclure la ligne
      // (offsets recalculés) : ne solder le saut qu'après deux passages
      // consécutifs avec la ligne rendue, sinon l'effet la recherchera.
      pendingFoundCountRef.current += 1
      if (pendingFoundCountRef.current >= 2) {
        pendingFocusRef.current = null
        pendingFoundCountRef.current = 0
      }
      return
    }
    pendingFoundCountRef.current = 0
    const entryIndex = listEntries.entryIndexById.get(id)
    const pane = listPaneRef.current
    if (entryIndex === undefined || !pane) return
    const wanted = Math.max(0, listOffsets[entryIndex] - 8)
    pane.scrollTop = wanted + listBaseOffset()
    setListScroll((previous) =>
      previous.scope === listScopeRef.current &&
      previous.top === wanted &&
      previous.viewport === pane.clientHeight
        ? previous
        : { scope: listScopeRef.current, top: wanted, viewport: pane.clientHeight },
    )
  })

  // Focus perdu au démontage : pendant un défilement manuel (molette ou
  // tactile), la ligne focalisée peut sortir de la fenêtre et être
  // démontée ; le navigateur rend alors le focus au corps du document.
  // On le repose sur la ligne rendue la plus proche de l’ancienne dans
  // la liste filtrée complète (ou sur le conteneur si aucune ligne n’est
  // rendue), pour que les flèches restent utilisables sans re-tabuler.
  // Si le focus est ailleurs (tabulation, clic), on n’y touche pas.
  useEffect(() => {
    const last = lastFocusedRowRef.current
    const manualAt = manualScrollRef.current
    if (!last || manualAt === 0 || !listRef.current) return
    // Fenêtre de fraîcheur du défilement manuel : les événements de
    // molette/tactile la renouvellent pendant le geste ; passé ce délai
    // sans nouveau geste, le repère expire au rendu suivant.
    if (Date.now() - manualAt > 2_000) {
      manualScrollRef.current = 0
      return
    }
    const active = document.activeElement
    // Une ligne est encore focalisée (rendus intermédiaires de
    // l’animation, ou restauration déjà faite) : ne rien effacer, la
    // ligne peut encore sortir de la fenêtre si le geste continue.
    if (active instanceof HTMLElement && active.dataset.itemId) return
    if (active && active !== document.body) {
      manualScrollRef.current = 0
      return
    }
    const rows = Array.from(
      listRef.current.querySelectorAll<HTMLElement>('.item-row[data-item-id]'),
    )
    // La ligne focalisée est toujours rendue : le focus parti au corps
    // du document vient d’ailleurs (clic dans le panneau…), pas d’un
    // démontage — ne pas le voler.
    if (rows.some((row) => row.dataset.itemId === last.id)) {
      manualScrollRef.current = 0
      return
    }
    if (rows.length === 0) {
      listRef.current.focus({ preventScroll: true })
      return
    }
    const currentIndex = listEntries.indexById.get(last.id) ?? last.index
    let best = rows[0]
    let bestDistance = Number.POSITIVE_INFINITY
    for (const row of rows) {
      const rowId = row.dataset.itemId
      if (!rowId) continue
      const rowIndex = listEntries.indexById.get(rowId)
      if (rowIndex === undefined) continue
      const distance = Math.abs(rowIndex - currentIndex)
      if (distance < bestDistance) {
        bestDistance = distance
        best = row
      }
    }
    best.focus({ preventScroll: true })
  })

  // La hauteur visible du panneau pilote la fenêtre (redimensionnement,
  // passage en vue liste, colonne redimensionnée).
  useEffect(() => {
    const pane = listPaneRef.current
    if (!pane) return
    syncListScroll()
    const observer = new ResizeObserver(() => syncListScroll())
    observer.observe(pane)
    return () => observer.disconnect()
    // syncListScroll lit la portée courante via listScopeRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current)
      }
    },
    [],
  )

  const trashCounts = countTrashedByVault(
    items,
    vaults.map((vault) => vault.id),
  )
  // Le vidage exclut les coffres partagés en lecture seule
  // (VaultProvider) : le compteur de sa confirmation suit le même
  // périmètre, pour « tous les coffres » comme pour un coffre filtré.
  const emptyTrashCounts = countTrashedByVault(
    items,
    vaults.map((vault) => vault.id),
    {
      excludedVaultIds: vaults
        .filter((vault) => vault.role === 'read')
        .map((vault) => vault.id),
    },
  )
  const emptyTrashCount =
    activeVaultFilter === 'all'
      ? emptyTrashCounts.total
      : (emptyTrashCounts.byVault[activeVaultFilter] ?? 0)
  const selectedItems = items.filter(
    (item) => selectedIds.has(item.id) && !item.deletedAt,
  )
  // « Tout sélectionner » vaut pour la liste filtrée complète : le
  // fenêtrage ne borne plus la sélection aux lignes déjà rendues.
  const allListedSelected =
    filteredItems.length > 0 &&
    filteredItems.every((item) => selectedIds.has(item.id))
  const allSelectedFavorite =
    selectedItems.length > 0 && selectedItems.every((item) => item.favorite)

  const toggleSelected = (itemId: string) => {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      return next
    })
  }

  const toggleSelectAllVisible = () => {
    setSelectedIds((previous) => {
      const next = new Set(previous)
      if (allListedSelected) {
        for (const item of filteredItems) next.delete(item.id)
      } else {
        for (const item of filteredItems) next.add(item.id)
      }
      return next
    })
  }

  const toggleSelectedFavorite = async () => {
    if (bulkBusy || selectedItems.length === 0) return
    setBulkBusy(true)
    try {
      const count = await favoriteItems(
        selectedItems.map((item) => item.id),
        !allSelectedFavorite,
      )
      toast(
        count > 0
          ? t(
              pluralKey(
                count,
                allSelectedFavorite
                  ? 'vault.favorite.removed.one'
                  : 'vault.favorite.added.one',
                allSelectedFavorite
                  ? 'vault.favorite.removed.other'
                  : 'vault.favorite.added.other',
              ),
              { count },
            )
          : t('vault.favorite.none'),
        'info',
      )
      setSelectedIds(new Set())
    } finally {
      setBulkBusy(false)
    }
  }

  const trashSelected = async () => {
    if (bulkBusy || selectedIds.size === 0) return
    setBulkBusy(true)
    try {
      const count = await trashItems([...selectedIds])
      setShowBulkTrash(false)
      setSelectedIds(new Set())
      setSelectionMode(false)
      // Quand count > 0, VaultProvider émet la notification avec « Annuler ».
      if (count === 0) toast(t('vault.trash.none'), 'info')
    } finally {
      setBulkBusy(false)
    }
  }

  // Un élément retiré de la liste filtrée n’est plus affiché comme sélectionné.
  const selectedItem =
    selectedId && filteredItems.some((entry) => entry.id === selectedId)
      ? items.find((item) => item.id === selectedId)
      : undefined
  const paletteItem = paletteItemId
    ? items.find((item) => item.id === paletteItemId && !item.deletedAt)
    : undefined
  const activeItems = items.filter((item) => !item.deletedAt)
  const singleEmpty =
    activeItems.length === 0 &&
    filter === 'all' &&
    activeVaultFilter === 'all' &&
    !search.trim() &&
    !securityCategory
  const dashboardActive = view === 'dashboard'
  const detailActive = !dashboardActive && Boolean(selectedItem)
  const defaultVaultId = activeVault?.id ?? vaults[0]?.id ?? ''
  const canCreateInDefault =
    Boolean(defaultVaultId) &&
    vaults.find((vault) => vault.id === defaultVaultId)?.role !== 'read'
  const mobileTab = dashboardActive
    ? 'home'
    : filter === 'favorites'
      ? 'favorites'
      : filter === 'recent'
        ? 'recent'
        : 'vault'
  const canCreateFromNav = !readOnly && canCreateInDefault
  const mobileSecurityTone =
    !securityReport || securityReport.total === 0
      ? 'neutral'
      : securityReport.score < 50
        ? 'danger'
        : securityReport.score < 80
          ? 'warning'
          : 'good'
  const closeMobileOverlays = () => {
    setSecurityOpen(false)
    setSettingsOpen(false)
    setCreateType(null)
    setGeneratorOpen(false)
    setPaletteItemId(null)
    setPaletteOpen(false)
  }

  // Bouton retour Android : fermer la couche la plus haute avant de quitter.
  // Le pont natif (MainActivity) appelle cette fonction et ne termine
  // l’activité que si elle renvoie false.
  useEffect(() => {
    const handleBack = () => {
      if (paletteOpen) {
        setPaletteOpen(false)
        return true
      }
      const overlay = document.querySelector('.modal-overlay')
      const menu = document.querySelector('[role="menu"], .menu')
      if (overlay || menu) {
        // Les menus écoutent en capture sur document et bloquent la
        // propagation : une modale parente ne se ferme pas en même temps.
        document.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
        )
        return true
      }
      if (sidebarOpen) {
        setSidebarOpen(false)
        return true
      }
      if (selectedId) {
        setSelectedId(null)
        return true
      }
      if (search) {
        setSearch('')
        return true
      }
      if (securityCategory) {
        setSecurityCategory(null)
        return true
      }
      if (filter !== 'all') {
        setFilter('all')
        return true
      }
      if (view === 'vault') {
        setView('dashboard')
        return true
      }
      return false
    }

    window.__coffreHandleBack = handleBack
    return () => {
      if (window.__coffreHandleBack === handleBack) {
        delete window.__coffreHandleBack
      }
    }
  }, [
    filter,
    paletteOpen,
    search,
    securityCategory,
    selectedId,
    sidebarOpen,
    view,
  ])

  const filterLabel = t(FILTER_MESSAGE_KEYS[filter])
  const securityLabel = securityCategory ? t(SECURITY_CATEGORY_KEYS[securityCategory]) : null
  const heading = dashboardActive
    ? t('vault.dashboardTitle')
    : securityCategory
      ? securityLabel
      : activeVault
        ? filter === 'all'
          ? activeVault.name
          : `${activeVault.name} · ${filterLabel}`
        : filterLabel
  const countLabel = (count: number) =>
    count === 0
      ? t('vault.itemCount.none')
      : t(pluralKey(count, 'vault.itemCount.one', 'vault.itemCount.other'), { count })
  const subheading = dashboardActive
    ? t('vault.dashboardSub')
    : securityCategory
      ? t('vault.categoryCount', { count: filteredItems.length })
    : filter === 'trash'
      ? `${countLabel(filteredItems.length)} · ${t('filter.trash')}`
      : filter === 'expiring'
        ? t('vault.expiringCount', { count: filteredItems.length })
        : filteredItems.length === 0
          ? `${countLabel(0)}${
              activeVault
                ? ''
                : ` · ${t(
                    pluralKey(vaults.length, 'auth.vaultCount.one', 'auth.vaultCount.other'),
                    { count: vaults.length },
                  )}`
            }`
          : `${countLabel(filteredItems.length)}${
              activeVault
                ? ''
                : ` · ${t(
                    pluralKey(vaults.length, 'auth.vaultCount.one', 'auth.vaultCount.other'),
                    { count: vaults.length },
                  )}`
            }`
  const originLabel = securityCategory ? securityLabel ?? '' : filterLabel

  const openCreate = () => {
    if (filter === 'trash' || filter === 'passkey' || readOnly) return
    setView('vault')
    setSecurityCategory(null)
    setCreateType(createTypeForFilter(filter))
  }

  const openCreateFromDashboard = () => {
    if (readOnly) return
    setSecurityCategory(null)
    setCreateType('login')
  }

  const openCreateFromNav = () => {
    if (!canCreateFromNav) return
    closeMobileOverlays()
    setSelectedId(null)
    if (dashboardActive) openCreateFromDashboard()
    else openCreate()
  }

  const openDashboardItem = (itemId: string) => {
    setView('vault')
    setSecurityCategory(null)
    setFilter('all')
    setVaultFilter('all')
    setSearch('')
    setCreateType(null)
    setSelectedId(itemId)
    markUsed(itemId)
  }

  /** Résultat de la palette : la fiche s’ouvre dans une modale, sans changer
   * la vue ni la sélection courante de la bibliothèque. */
  const openPaletteItem = (itemId: string) => {
    setCreateType(null)
    setPaletteItemId(itemId)
    markUsed(itemId)
  }

  /** Ouvre un compte lié sans perdre le filtre courant s’il y figure déjà. */
  const openRelatedItem = (itemId: string) => {
    if (itemId === selectedId) return
    if (!filteredItems.some((entry) => entry.id === itemId)) {
      setView('vault')
      setSecurityCategory(null)
      setFilter('all')
      setVaultFilter('all')
      setSearch('')
    }
    setCreateType(null)
    setSelectedId(itemId)
    markUsed(itemId)
  }

  const openDashboardFilter = (next: ItemFilter) => {
    setView('vault')
    setSecurityCategory(null)
    setSearch('')
    setFilter(next)
  }

  // U21 : source unique de l’aide (?), alignée sur les gestionnaires réels
  // (VaultApp, liste, palette, menus, modales et fiche détail pour ⌘D).
  const shortcutSections: { title: string; rows: { keys: string[]; label: string }[] }[] = [
    {
      title: tt('Élément sélectionné'),
      rows: [
        { keys: ['i'], label: tt('Copier l’identifiant') },
        { keys: ['p'], label: tt('Copier le mot de passe') },
        { keys: ['t'], label: tt('Copier le code 2FA') },
        { keys: ['o'], label: tt('Ouvrir le site') },
        {
          keys: [duplicateShortcut],
          label: tt('Dupliquer l’élément affiché dans le détail'),
        },
      ],
    },
    {
      title: tt('Dans l’application'),
      rows: [
        { keys: [searchShortcut], label: tt('Ouvrir la palette de commandes') },
        { keys: [newItemShortcut, 'n'], label: tt('Nouvel élément') },
        { keys: [settingsShortcut], label: tt('Ouvrir les réglages') },
        { keys: ['?'], label: tt('Afficher cette aide') },
      ],
    },
    {
      title: tt('Liste'),
      rows: [
        { keys: ['↑', '↓'], label: tt('Parcourir la liste') },
        { keys: ['Home', 'End'], label: tt('Aller au premier ou au dernier élément') },
        { keys: ['Entrée'], label: tt('Ouvrir l’élément') },
        { keys: ['←', '→'], label: tt('Redimensionner la colonne latérale au séparateur focalisé') },
      ],
    },
    {
      title: tt('Palettes, menus et dialogues'),
      rows: [
        { keys: ['↑', '↓'], label: tt('Choisir dans la palette ou un menu') },
        { keys: ['Entrée'], label: tt('Valider dans la palette') },
        { keys: ['Home', 'End'], label: tt('Première ou dernière entrée du menu') },
        { keys: ['Tab', '⇧+Tab'], label: tt('Déplacer le focus dans le dialogue (la palette piège Tab sur place)') },
        { keys: ['Échap'], label: tt('Fermer le dialogue, le menu ou désélectionner') },
      ],
    },
  ]

  const paletteCommands: PaletteCommand[] = [
    ...(readOnly
      ? []
      : [
          {
            id: 'new',
            label: t('vault.newItem'),
            keywords: 'creer ajouter nouveau new add',
            shortcut: 'N',
            icon: <Plus size={16} />,
            run: () => {
              setView('vault')
              setSecurityCategory(null)
              setCreateType('login')
            },
          },
        ]),
    {
      id: 'generator',
      label: tt('Générer un mot de passe'),
      keywords: 'generateur password aleatoire',
      icon: <Wand2 size={16} />,
      run: () => setGeneratorOpen(true),
    },
    {
      id: 'dashboard',
      label: tt('Tableau de bord'),
      keywords: 'accueil dashboard home',
      icon: <LayoutDashboard size={16} />,
      run: () => setView('dashboard'),
    },
    {
      id: 'all',
      label: tt('Tous les éléments'),
      keywords: 'liste all items',
      icon: <KeyRound size={16} />,
      run: () => openDashboardFilter('all'),
    },
    {
      id: 'favorites',
      label: tt('Favoris'),
      keywords: 'favorites etoile',
      icon: <Star size={16} />,
      run: () => openDashboardFilter('favorites'),
    },
    {
      id: 'recent',
      label: tt('Récents'),
      keywords: 'recent historique',
      icon: <History size={16} />,
      run: () => openDashboardFilter('recent'),
    },
    // U19 : chaque type est accessible au clavier via la palette,
    // y compris les types vides regroupés dans « Autres types ».
    ...(
      [
        { filter: 'login', icon: <KeyRound size={16} /> },
        { filter: 'note', icon: <FileText size={16} /> },
        { filter: 'identity', icon: <UserRound size={16} /> },
        { filter: 'bank-account', icon: <Landmark size={16} /> },
        { filter: 'passkey', icon: <Fingerprint size={16} /> },
        { filter: 'ssh-key', icon: <KeySquare size={16} /> },
        { filter: 'wifi', icon: <Wifi size={16} /> },
        { filter: 'api-credential', icon: <Code2 size={16} /> },
        { filter: 'software-license', icon: <BadgeCheck size={16} /> },
        { filter: 'document', icon: <FileCheck2 size={16} /> },
        { filter: 'recovery-codes', icon: <ListChecks size={16} /> },
      ] as const
    ).map((entry) => {
      const label = t(FILTER_MESSAGE_KEYS[entry.filter])
      return {
        id: 'filter-' + entry.filter,
        label,
        // Correctif U19 : ne jamais exposer l’identifiant interne du filtre
        // (« bank-account ») à la recherche palette — un fragment de nom
        // d’élément (« banq ») matcherait l’action de type au lieu du seul
        // élément. Seuls les mots du libellé localisé sont cherchables.
        keywords: 'type filtre liste ' + label,
        icon: entry.icon,
        run: () => openDashboardFilter(entry.filter),
      }
    }),
    {
      id: 'trash',
      label: tt('Corbeille'),
      keywords: 'trash supprimes',
      icon: <Trash2 size={16} />,
      run: () => openDashboardFilter('trash'),
    },
    {
      id: 'security',
      label: tt('Bilan de sécurité'),
      keywords: 'security audit faibles fuites',
      icon: <ShieldCheck size={16} />,
      run: () => setSecurityOpen(true),
    },
    {
      id: 'select',
      label: tt('Sélectionner plusieurs éléments'),
      keywords: 'selection multiple bulk',
      icon: <ListChecks size={16} />,
      run: () => {
        setView('vault')
        setSelectionMode(true)
      },
    },
    {
      id: 'settings',
      label: tt('Réglages'),
      keywords: 'settings preferences options',
      icon: <Settings size={16} />,
      run: () => setSettingsOpen(true),
    },
    {
      id: 'shortcuts',
      label: tt('Raccourcis clavier'),
      keywords: 'raccourcis clavier aide ? shortcuts keyboard',
      shortcut: '?',
      icon: <Keyboard size={16} />,
      run: () => setShortcutsOpen(true),
    },
    {
      id: 'lock',
      label: tt('Verrouiller le coffre'),
      keywords: 'lock fermer',
      icon: <LockKeyhole size={16} />,
      run: () => lock(),
    },
  ]

  const closeDetail = () => {
    if (createType) {
      setCreateType(null)
      return
    }
    setSelectedId(null)
  }

  const clearFilters = () => {
    setFilter('all')
    setVaultFilter('all')
    setSearch('')
    setSecurityCategory(null)
  }

  const openSecurityCategory = (category: SecurityCategory) => {
    setSecurityOpen(false)
    setView('vault')
    setSecurityCategory(category)
    setFilter('all')
    setVaultFilter('all')
    setSearch('')
    setSelectedId(null)
    setCreateType(null)
  }

  const removeVault = async () => {
    if (!vaultToDelete) return
    await deleteVault(vaultToDelete.id)
    if (vaultFilter === vaultToDelete.id) setVaultFilter('all')
    toast(t('vault.vaultDeleted'), 'info')
    setVaultToDelete(null)
  }

  // Suivi de la dernière ligne focalisée (focusin propagé depuis les
  // lignes) : sert de repère si cette ligne est démontée pendant un
  // défilement manuel, et de base aux flèches depuis le conteneur.
  const onListFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    const id = (event.target as HTMLElement).dataset.itemId
    if (!id) return
    const index = listEntries.indexById.get(id)
    if (index !== undefined) {
      lastFocusedRowRef.current = { id, index }
    }
  }

  // Flèches dans la liste : parcours rapide au clavier.
  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (filteredItems.length === 0) return
    const active = document.activeElement as HTMLElement | null
    const activeId = active?.dataset.itemId
    // Depuis le conteneur (repli quand aucune ligne n’est rendue), les
    // flèches repartent de la dernière ligne focalisée plutôt que du
    // début de la liste.
    const fallbackIndex =
      !activeId && lastFocusedRowRef.current
        ? (listEntries.indexById.get(lastFocusedRowRef.current.id) ?? -1)
        : -1
    const index = activeId
      ? (listEntries.indexById.get(activeId) ?? -1)
      : fallbackIndex
    let next = index
    if (event.key === 'ArrowDown')
      next = Math.min(filteredItems.length - 1, index + 1)
    if (event.key === 'ArrowUp') next = Math.max(0, index - 1)
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = filteredItems.length - 1
    event.preventDefault()
    const target = filteredItems[next]
    if (!target) return
    const row = listRef.current?.querySelector<HTMLElement>(
      '[data-item-id="' + CSS.escape(target.id) + '"]',
    )
    if (row) {
      row.focus()
      return
    }
    // Ligne hors fenêtre : sauter à son entrée, puis la focaliser dès
    // que le rendu l’a incluse (effet sur pendingFocusRef).
    pendingFocusRef.current = target.id
    pendingFoundCountRef.current = 0
    const entryIndex = listEntries.entryIndexById.get(target.id)
    const pane = listPaneRef.current
    if (pane && entryIndex !== undefined) {
      const top = Math.max(0, listOffsets[entryIndex] - 8)
      pane.scrollTop = top + listBaseOffset()
      savedScrollRef.current = { scope: listScopeRef.current, top: pane.scrollTop }
      setListScroll({
        scope: listScopeRef.current,
        top,
        viewport: pane.clientHeight,
      })
    }
  }

  const onListTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches[0]
    touchStartRef.current = { x: touch.clientX, y: touch.clientY }
  }

  const onListTouchEnd = (event: React.TouchEvent) => {
    const start = touchStartRef.current
    touchStartRef.current = null
    if (!start || !detailActive) return
    const touch = event.changedTouches[0]
    const deltaX = touch.clientX - start.x
    const deltaY = touch.clientY - start.y
    if (deltaX > 70 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
      closeDetail()
    }
  }

  const dateGroupLabel = (group: DateGroup<VaultItem>): string => {
    if (group.kind === 'month-year' && group.date) {
      return formatMonthYear(group.date.toISOString(), intl)
    }
    switch (group.kind) {
      case 'today':
        return t('vault.dateGroup.today')
      case 'yesterday':
        return t('vault.dateGroup.yesterday')
      case 'week':
        return t('vault.dateGroup.week')
      case 'month':
        return t('vault.dateGroup.month')
      default:
        return t('vault.dateGroup.unknown')
    }
  }

  // Rangée « Accès rapide » : seulement sur la liste complète, sans recherche.
  const quickAccess =
    filter === 'all' && !search.trim() && !securityCategory && !selectionMode
      ? quickAccessItems(filteredItems, usage, QUICK_ACCESS_LIMIT)
      : []

  // C11 : épinglage depuis le menu de ligne. Une seule source de vérité,
  // le champ pinnedAt du contenu chiffré ; l’écriture passe par updateItem.
  // Garde par coffre (session.vaultRole) : fermée si session absente ou
  // verrouillée — jamais d’action proposée sans rôle vérifiable.
  const isVaultWritable = (vaultId: string): boolean => {
    if (readOnly || !session || session.locked) return false
    try {
      return session.vaultRole(vaultId) !== 'read'
    } catch {
      return false
    }
  }
  const canPinItem = (item: VaultItem) => isVaultWritable(item.vaultId)

  const togglePinItem = async (item: VaultItem) => {
    const next = { ...item }
    if (isPinned(item)) {
      delete next.pinnedAt
    } else {
      next.pinnedAt = nextPinAt(items)
    }
    try {
      await updateItem(next)
    } catch {
      toast(tt('Impossible de modifier l’épinglage'), 'error')
    }
  }

  const reorderPinnedItem = async (
    itemId: string,
    direction: -1 | 1,
  ) => {
    const scoped =
      activeVaultFilter === 'all'
        ? items
        : items.filter((candidate) => candidate.vaultId === activeVaultFilter)
    const ordered = pinnedItems(scoped)
    const index = ordered.findIndex((candidate) => candidate.id === itemId)
    const assignments = pinSwapAssignments(ordered, index, direction)
    if (assignments.length === 0) return
    // Prévalidation avant toute écriture (correctif d’audit C11) : si un
    // coffre touché par l’échange est en lecture seule, refus net sans
    // écrire — pas de demi-échange où la première écriture persisterait
    // et la seconde heurterait le refus du coffre.
    if (!canApplyPinSwap(assignments, items, isVaultWritable)) {
      toast(tt('Impossible de modifier l’épinglage'), 'error')
      return
    }
    try {
      for (const assignment of assignments) {
        const target = items.find((candidate) => candidate.id === assignment.id)
        if (target) {
          await updateItem({ ...target, pinnedAt: assignment.pinnedAt })
        }
      }
    } catch {
      toast(tt('Impossible de modifier l’épinglage'), 'error')
    }
  }

  const renderItemRow = (item: VaultItem) => (
    <ItemRow
      key={item.id}
      item={item}
      vaultName={vaults.find((vault) => vault.id === item.vaultId)?.name ?? 'Coffre'}
      showVault={activeVaultFilter === 'all' && vaults.length > 1}
      selected={selectedId === item.id}
      selectable={selectionMode}
      issue={securityIssueById.get(item.id) ?? null}
      checked={selectedIds.has(item.id)}
      onSelect={() => {
        if (selectionMode) {
          toggleSelected(item.id)
          return
        }
        setCreateType(null)
        setSelectedId(item.id)
        markUsed(item.id)
      }}
      onLongPress={() => {
        setSelectionMode(true)
        toggleSelected(item.id)
      }}
      onCopyPassword={() =>
        void copyItemValue(
          item,
          'password' in item ? (item.password ?? '') : '',
          'Mot de passe',
        )
      }
      onCopyTotpCode={() => void copyItemTotpCode(item)}
      onTogglePin={
        canPinItem(item) ? () => void togglePinItem(item) : undefined
      }
    />
  )

  return (
    <div className="app-shell" style={shellStyle}>
      <a className="skip-link" href="#main-content">
        Aller au contenu
      </a>
      <ExtensionBridge />
      <Sidebar
        vaults={vaults}
        items={items}
        usage={usage}
        filter={filter}
        vaultFilter={activeVaultFilter}
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        dashboardActive={dashboardActive}
        onOpenDashboard={() => {
          setView('dashboard')
          setSelectedId(null)
          setCreateType(null)
          setSecurityCategory(null)
          setSidebarOpen(false)
        }}
        onFilterChange={(next) => {
          setView('vault')
          setSecurityCategory(null)
          setCreateType(null)
          setFilter(next)
        }}
        onVaultChange={(next) => {
          setView('vault')
          setCreateType(null)
          setVaultFilter(next)
        }}
        onAddVault={() => setVaultForm({ mode: 'create' })}
        onRenameVault={(vault) => setVaultForm({ mode: 'rename', vault })}
        onDeleteVault={setVaultToDelete}
        onOpenSettings={(page) => {
                setSettingsInitialPage(page ?? 'general')
                setSettingsOpen(true)
              }}
        onOpenSecurity={() => setSecurityOpen(true)}
        onOpenGenerator={() => setGeneratorOpen(true)}
        securityReport={securityReport}
        syncPending={syncPending}
        onLock={lock}
        onClose={() => setSidebarOpen(false)}
        onOpenItem={openDashboardItem}
        onReorderPinned={
          readOnly ? undefined : (itemId, direction) => void reorderPinnedItem(itemId, direction)
        }
        canReorderPinnedItem={(item) => canPinItem(item)}
      />

      {!sidebarCollapsed && !drawerSidebar && (
        <ColumnResizer
          className="column-resizer--sidebar"
          label={t('layout.resizeSidebar')}
          value={layout.sidebarWidth}
          min={LAYOUT_LIMITS.sidebarMin}
          max={LAYOUT_LIMITS.sidebarMax}
          onChange={layout.setSidebarWidth}
          onReset={layout.resetSidebarWidth}
          style={{ left: layout.sidebarWidth }}
        />
      )}

      <div className={`app-main ${detailActive ? 'app-main--detail' : ''}`}>
        <header className={`topbar ${detailActive ? 'topbar--detail' : ''}`} data-tauri-drag-region>
          <button
            type="button"
            className="icon-button topbar__menu"
            onClick={() => setSidebarOpen(true)}
            aria-label={t('vault.openMenu')}
          >
            <MenuIcon size={20} />
          </button>

          <div className="topbar__library">
            <div className="topbar__heading">
              <span className="eyebrow">{t('vault.appEyebrow')}</span>
              <h1>
                {heading}
                {!dashboardActive &&
                  !securityCategory &&
                  filter !== 'all' &&
                  filter !== 'favorites' &&
                  filter !== 'recent' &&
                  filter !== 'expiring' &&
                  filter !== 'trash' && (
                    <span className="topbar__filter">· {itemTypeLabel(filter)}</span>
                  )}
              </h1>
              <span className="topbar__sub">{subheading}</span>
            </div>

            <div className="topbar__actions">
              <label className="search">
                <Search size={17} />
                <input
                  ref={searchRef}
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    // U19 : sur l’accueil, la frappe bascule vers la liste
                    // filtrée avec le même état partagé.
                    if (dashboardActive) setView('vault')
                  }}
                  placeholder={t('vault.search')}
                  aria-label={t('vault.searchLabel')}
                  data-focus-fallback=""
                />
                <span className="search__hint" aria-hidden="true">
                  {searchShortcut}
                </span>
              </label>
              {!dashboardActive && (
                <Menu
                  label={t('vault.listOptions')}
                  title={t('vault.listOptions')}
                  trigger={<ArrowUpDown size={17} />}
                  triggerClassName="icon-button topbar__sort"
                >
                  {filter !== 'trash' && filteredItems.length > 0 && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={selectionMode}
                      className="menu__item"
                      onClick={() => {
                        if (selectionMode) setSelectedIds(new Set())
                        setSelectionMode((value) => !value)
                      }}
                    >
                      {t('vault.selectionMode')}
                      {selectionMode && <Check size={14} className="menu__check" />}
                    </button>
                  )}
                  {!securityCategory && filter !== 'expiring' && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={groupByDate}
                      className="menu__item"
                      onClick={() => setGroupByDate((value) => !value)}
                    >
                      {t('vault.groupByDate')}
                      {groupByDate && <Check size={14} className="menu__check" />}
                    </button>
                  )}
                  <div className="menu__label">{t('vault.sortBy')}</div>
                  {(Object.keys(SORT_MESSAGE_KEYS) as ItemSort[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={sort === value}
                      className="menu__item"
                      onClick={() => setSort(value)}
                    >
                      {t(SORT_MESSAGE_KEYS[value])}
                      {sort === value && <Check size={14} className="menu__check" />}
                    </button>
                  ))}
                </Menu>
              )}
              {(dashboardActive || (filter !== 'trash' && filter !== 'passkey')) && (
                <button
                  type="button"
                  className="button button--primary"
                  onClick={dashboardActive ? openCreateFromDashboard : openCreate}
                  aria-label={t('vault.newItem')}
                  aria-keyshortcuts={macPlatform ? 'Meta+N' : 'Control+N'}
                  disabled={readOnly || !canCreateInDefault}
                  title={readOnly ? t('vault.readOnlyTooltip') : undefined}
                >
                  <Plus size={18} />
                  <span className="button__label">{t('vault.newItem')}</span>
                  <kbd className="button__shortcut" aria-hidden="true">
                    {newItemShortcut}
                  </kbd>
                </button>
              )}
            </div>
          </div>

          {detailActive && (
            <div className="topbar__detail">
              <button
                type="button"
                className="icon-button topbar__back topbar__back--labelled"
                onClick={closeDetail}
                aria-label={t('vault.backToList', { list: originLabel })}
              >
                <ArrowLeft size={19} />
                <span>{originLabel}</span>
              </button>
            </div>
          )}

          <div className="mobile-top-actions">
            <button
              type="button"
              className="icon-button"
              onClick={() => setGeneratorOpen(true)}
              aria-label={t('sidebar.generator')}
              title={t('sidebar.generator')}
            >
              <Wand2 size={19} />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t('settings.title')}
              title={t('settings.title')}
            >
              <Settings size={19} />
            </button>
            <button
              type="button"
              className={`icon-button mobile-security-badge mobile-security-badge--${mobileSecurityTone} ${
                securityOpen || securityCategory ? 'is-active' : ''
              }`}
              onClick={() => setSecurityOpen(true)}
              aria-label={t('sidebar.security.label')}
              title={t('sidebar.security.label')}
            >
              <ShieldCheck size={19} />
              {securityReport && securityReport.total > 0 && (
                <span className="mobile-security-badge__score">
                  {securityReport.score}
                </span>
              )}
            </button>
          </div>
        </header>

        {readOnly && (
          <div className="banner banner--warning" role="alert">
            <LockKeyhole size={18} />
            <div className="banner__body">
              <strong>{t('vault.readOnlyTitle')}</strong>
              <span>{t('vault.integrityWarning')}</span>
            </div>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="banner banner--warning" role="status">
            <AlertTriangle size={18} />
            <div className="banner__body">
              <strong>
                {t(
                  pluralKey(
                    warnings.length,
                    'vault.warnings.one',
                    'vault.warnings.other',
                  ),
                  { count: warnings.length },
                )}
              </strong>
              <details>
                <summary>{t('vault.warnings.details')}</summary>
                <ul>
                  {warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              </details>
            </div>
            <button
              type="button"
              className="icon-button icon-button--sm"
              onClick={dismissWarnings}
              aria-label={t('vault.warnings.dismiss')}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {dashboardActive ? (
          <main
            ref={contentRef}
            id="main-content"
            tabIndex={-1}
            className="content content--dashboard"
          >
            <Dashboard
              items={items}
              usage={usage}
              securityReport={securityReport}
              backupAlert={dashboardBackupAlert}
              readOnly={readOnly}
              newItemShortcut={newItemShortcut}
              onNewItem={openCreateFromDashboard}
              onGeneratePassword={() => setGeneratorOpen(true)}
              onOpenSecurity={() => setSecurityOpen(true)}
              onOpenItem={openDashboardItem}
              onOpenCategory={openSecurityCategory}
              onOpenFilter={openDashboardFilter}
              syncPending={syncPending}
              lastSavedAt={file?.updatedAt ?? null}
              onOpenSettings={(page) => {
                setSettingsInitialPage(page ?? 'general')
                setSettingsOpen(true)
              }}
            />
          </main>
        ) : (
        <main
          ref={splitRef}
          id="main-content"
          tabIndex={-1}
          className={`content content--split ${singleEmpty ? 'is-empty' : ''}`}
        >
          {!singleEmpty && (
            <section
              ref={listPaneRef}
              className="list-pane"
              aria-label={t('vault.listLabel')}
              onScroll={onListPaneScroll}
              onWheel={onManualListScroll}
              onTouchMove={onManualListScroll}
            >
              <div className="mobile-list-tools">
                <div className="content__bar">
                  <span
                    className="content__local"
                    title={t('vault.encryptedTooltip')}
                  >
                    <ShieldCheck size={15} aria-hidden="true" />
                    <span className="sr-only">{t('vault.encryptedLocally')}</span>
                  </span>
                </div>
              </div>

              {securityCategory && (
                <div className="security-filter-bar">
                  <ShieldAlert size={15} aria-hidden="true" />
                  <span>
                    <strong>{SECURITY_CATEGORY_LABELS[securityCategory]}</strong> ·{' '}
                    {countLabel(filteredItems.length)}
                  </span>
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => setSecurityCategory(null)}
                  >
                    {t('vault.showAll')}
                  </button>
                </div>
              )}

              {selectionMode && (
                <div
                  className="bulk-bar"
                  role="toolbar"
                  aria-label={t('vault.selectionActions')}
                >
                  <span>
                    {t(
                      pluralKey(
                        selectedIds.size,
                        'vault.selected.one',
                        'vault.selected.other',
                      ),
                      { count: selectedIds.size },
                    )}
                  </span>
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={toggleSelectAllVisible}
                  >
                    {allListedSelected ? t('vault.deselectAll') : t('vault.selectAll')}
                  </button>
                  <button
                    type="button"
                    className="button button--secondary button--sm"
                    onClick={() => void toggleSelectedFavorite()}
                    disabled={bulkBusy || selectedItems.length === 0}
                  >
                    {allSelectedFavorite ? t('vault.removeFavorite') : t('vault.addFavorite')}
                  </button>
                  <button
                    type="button"
                    className="button button--danger button--sm"
                    onClick={() => setShowBulkTrash(true)}
                    disabled={bulkBusy || selectedIds.size === 0}
                  >
                    {t('vault.trash')}
                  </button>
                </div>
              )}

              {filter === 'trash' &&
                !securityCategory &&
                (filteredItems.length > 0 || trashCounts.total > 0) && (
                  <div className="trash-toolbar">
                    <span>
                      <Trash2 size={16} />
                      {t('vault.trashNotice')}
                    </span>
                    {vaults.length > 1 && (
                      <label className="trash-toolbar__field">
                        <span>{t('vault.trashVaultFilter')}</span>
                        <select
                          className="input"
                          value={activeVaultFilter}
                          onChange={(event) => setVaultFilter(event.target.value)}
                        >
                          <option value="all">
                            {t('sidebar.allVaults')} ({trashCounts.total})
                          </option>
                          {vaults.map((vault) => (
                            <option key={vault.id} value={vault.id}>
                              {vault.name} ({trashCounts.byVault[vault.id] ?? 0})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button
                      type="button"
                      className="button button--danger button--sm"
                      onClick={() => setShowEmptyTrash(true)}
                      disabled={emptyTrashCount === 0}
                    >
                      {t('vault.emptyTrash')}
                    </button>
                  </div>
                )}

              {quickAccess.length >= 2 && (
                <div className="quick-access" role="group" aria-label={tt('Accès rapide')}>
                  <span className="quick-access__title">{tt('Accès rapide')}</span>
                  <div className="quick-access__items">
                    {quickAccess.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`quick-access__item ${selectedId === item.id ? 'is-active' : ''}`}
                        title={item.title}
                        onClick={() => {
                          setCreateType(null)
                          setSelectedId(item.id)
                          markUsed(item.id)
                        }}
                      >
                        <span className={`item-icon item-icon--${item.type}`}>
                          <ItemIcon type={item.type} item={item} size={14} />
                        </span>
                        <span className="quick-access__name">{item.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {filteredItems.length > 0 ? (
                <div
                  className="item-list"
                  ref={listRef}
                  tabIndex={-1}
                  onKeyDown={onListKeyDown}
                  onFocus={onListFocus}
                  aria-busy={searching || undefined}
                >
                  <div
                    className="list-spacer"
                    style={{ height: listWindow.topSpacer }}
                    aria-hidden="true"
                  />
                  {listSegments.map((segment) => (
                    <div
                      key={segment.key}
                      className={dateGroups ? 'item-group' : 'item-list__flat'}
                    >
                      {segment.header && (
                        <h2
                          className={
                            'item-group__title' +
                            (segment.headerIndex > 0
                              ? ' item-group__title--separated'
                              : '')
                          }
                          data-list-header={segment.header.key}
                        >
                          {dateGroupLabel(segment.header.group)}
                        </h2>
                      )}
                      {/* Une liste par segment, hors de l’en-tête de
                        date : sous « list », axe n’autorise que des
                        « listitem » (aria-required-children) et exige
                        « list » comme parent des listitem
                        (aria-required-parent). Style en ligne pour la
                        colonne et l’écart de 2 px entre lignes (même
                        modèle que le fenêtrage), sans nouvelle classe :
                        les specs comptent .item-group par segment. */}
                      <div
                        role="list"
                        style={{ display: 'flex', flexDirection: 'column', gap: 2 }}
                      >
                        {segment.rows.map((entry) => (
                          // Ligne rendue = listitem de cette liste :
                          // aria-posinset/aria-setsize y sont valides et
                          // exposent la taille de la liste filtrée
                          // complète, pas seulement la fenêtre rendue.
                          // Le bouton reste l’élément focusable.
                          <div
                            key={entry.item.id}
                            role="listitem"
                            aria-setsize={filteredItems.length}
                            aria-posinset={entry.itemIndex + 1}
                          >
                            {renderItemRow(entry.item)}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div
                    className="list-spacer"
                    style={{ height: listWindow.bottomSpacer }}
                    aria-hidden="true"
                  />
                </div>
              ) : securityCategory ? (
                <div className="empty">
                  <span className="empty__icon">
                    <ShieldCheck size={28} />
                  </span>
                  <h2>{t('vault.emptyCategory.title')}</h2>
                  <p>{t('vault.emptyCategory.copy')}</p>
                  <div className="empty__actions">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setSecurityCategory(null)}
                    >
                      {t('vault.showAll')}
                    </button>
                  </div>
                </div>
              ) : filter === 'trash' &&
                activeVaultFilter !== 'all' &&
                trashCounts.total > 0 ? (
                <div className="empty">
                  <span className="empty__icon">
                    <Trash2 size={28} />
                  </span>
                  <h2>{t('vault.trashEmptyForVault.title')}</h2>
                  <p>{t('vault.trashEmptyForVault.copy')}</p>
                  <div className="empty__actions">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setVaultFilter('all')}
                    >
                      {t('vault.trashShowAllVaults')}
                    </button>
                  </div>
                </div>
              ) : filter === 'trash' ? (
                <div className="empty">
                  <span className="empty__icon">
                    <Trash2 size={28} />
                  </span>
                  <h2>{t('vault.emptyTrash.title')}</h2>
                  <p>{t('vault.emptyTrash.copy')}</p>
                  <div className="empty__actions">
                    <button type="button" className="button button--secondary" onClick={clearFilters}>
                      {t('vault.backToLibrary')}
                    </button>
                  </div>
                </div>
              ) : filter === 'expiring' ? (
                <div className="empty">
                  <span className="empty__icon">
                    <CalendarClock size={28} />
                  </span>
                  <h2>{t('vault.emptyExpiring.title')}</h2>
                  <p>{t('vault.emptyExpiring.copy')}</p>
                  <div className="empty__actions">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setFilter('all')}
                    >
                      {t('vault.viewAll')}
                    </button>
                  </div>
                </div>
              ) : activeItems.length === 0 ? (
                <div className="empty">
                  <span className="empty__icon">
                    <LockKeyhole size={30} />
                  </span>
                  <h2>{t('vault.emptyVault.title')}</h2>
                  <p>{t('vault.emptyVault.copy')}</p>
                  <div className="empty__actions">
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={openCreate}
                      disabled={readOnly}
                    >
                      <Plus size={17} />
                      {t('vault.addItem')}
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={() => setVaultForm({ mode: 'create' })}
                      disabled={readOnly}
                    >
                      <FolderOpen size={17} />
                      {t('vault.createVault')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="empty">
                  <span className="empty__icon">
                    <Search size={28} />
                  </span>
                  <h2>{t('vault.noResult.title')}</h2>
                  <p>{t('vault.noResult.copy')}</p>
                  <div className="empty__actions">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={clearFilters}
                    >
                      {t('vault.resetFilters')}
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      onClick={openCreate}
                      disabled={readOnly || !canCreateInDefault}
                    >
                      <Plus size={17} />
                      {t('vault.newItem')}
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {!singleEmpty && (
            <ColumnResizer
              className="column-resizer--list"
              label={t('layout.resizeList')}
              value={layout.listWidth}
              min={LAYOUT_LIMITS.listMin}
              max={listMax}
              onChange={layout.setListWidth}
              onReset={layout.resetListWidth}
              style={{ left: layout.listWidth }}
            />
          )}

          <aside
            ref={detailPaneRef}
            className={`detail-pane ${detailActive ? 'detail-pane--active' : ''}`}
            aria-label={detailActive ? t('vault.detailTitle') : undefined}
            onTouchStart={onListTouchStart}
            onTouchEnd={onListTouchEnd}
          >
            {selectedItem ? (
              <Suspense fallback={<PanelLoading />}>
                <ItemDialog
                  key={selectedItem.id}
                  item={selectedItem}
                  presentation="panel"
                  vaults={vaults}
                  defaultVaultId={selectedItem.vaultId}
                  securityReport={securityReport ?? undefined}
                  onClose={() => setSelectedId(null)}
                  initialEditing={editOnOpenId === selectedItem.id}
                  onSaved={(item) => {
                    setEditOnOpenId(null)
                    setSelectedId(item.id)
                  }}
                  onDuplicated={(item) => {
                    setEditOnOpenId(item.id)
                    setSelectedId(item.id)
                  }}
                  onUsed={() => markUsed(selectedItem.id)}
                  onOpenItem={openRelatedItem}
                />
              </Suspense>
            ) : singleEmpty ? (
              <div className="empty">
                <span className="empty__icon">
                  <LockKeyhole size={30} />
                </span>
                <h2>{t('vault.emptyVault.title')}</h2>
                <p>{t('vault.emptyVault.copy')}</p>
                <div className="empty__actions">
                  <button
                    type="button"
                    className="button button--primary"
                    onClick={openCreate}
                    disabled={readOnly}
                  >
                    <Plus size={17} />
                    {t('vault.addItem')}
                  </button>
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => setVaultForm({ mode: 'create' })}
                    disabled={readOnly}
                  >
                    <FolderOpen size={17} />
                    {t('vault.createVault')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="detail-empty">
                <span className="detail-empty__icon">
                  <ShieldCheck size={26} />
                </span>
                <h2>{t('vault.noSelection.title')}</h2>
                <p>{t('vault.noSelection.copy')}</p>
              </div>
            )}
          </aside>
        </main>
        )}

        {createPortal(
          <nav
            className={`mobile-tabs ${canCreateFromNav ? 'mobile-tabs--with-create' : ''}`}
            aria-label={t('vault.mainNavigation')}
          >
          <button
            type="button"
            className={`mobile-tabs__item ${mobileTab === 'home' ? 'is-active' : ''}`}
            aria-current={mobileTab === 'home' ? 'page' : undefined}
            onClick={() => {
              closeMobileOverlays()
              setView('dashboard')
              setSecurityCategory(null)
              setSelectedId(null)
              setSearch('')
            }}
          >
            <LayoutDashboard size={22} />
            {t('vault.home')}
          </button>
          <button
            type="button"
            className={`mobile-tabs__item ${mobileTab === 'vault' ? 'is-active' : ''}`}
            aria-current={mobileTab === 'vault' ? 'page' : undefined}
            onClick={() => {
              closeMobileOverlays()
              setView('vault')
              setSecurityCategory(null)
              setSelectedId(null)
              setFilter('all')
              setSearch('')
            }}
          >
            <KeyRound size={22} />
            {t('vault.vaultTab')}
          </button>
          {canCreateFromNav && (
            <button
              type="button"
              className="mobile-tabs__item mobile-tab-create"
              onClick={openCreateFromNav}
              aria-label={t('vault.newItem')}
              title={t('vault.newItem')}
            >
              <Plus size={24} />
            </button>
          )}
          <button
            type="button"
            className={`mobile-tabs__item ${mobileTab === 'favorites' ? 'is-active' : ''}`}
            aria-current={mobileTab === 'favorites' ? 'page' : undefined}
            onClick={() => {
              closeMobileOverlays()
              setView('vault')
              setSecurityCategory(null)
              setSelectedId(null)
              setFilter('favorites')
              setSearch('')
            }}
          >
            <Star size={22} />
            {t('filter.favorites')}
          </button>
          <button
            type="button"
            className={`mobile-tabs__item ${mobileTab === 'recent' ? 'is-active' : ''}`}
            aria-current={mobileTab === 'recent' ? 'page' : undefined}
            onClick={() => {
              closeMobileOverlays()
              setView('vault')
              setSecurityCategory(null)
              setSelectedId(null)
              setFilter('recent')
              setSearch('')
            }}
          >
            <History size={22} />
            {t('filter.recent')}
          </button>
          </nav>,
          document.body,
        )}

        <footer className="app-footer">
          <span>{t('vault.footer.storage')}</span>
          <span className="app-footer__dot" />
          <span>{t('vault.footer.offline')}</span>
          <span className="app-footer__spacer" />
          <UpdateStatus />
        </footer>
      </div>

      {securityOpen && (
        <Suspense fallback={<DialogLoading fullscreen onClose={() => setSecurityOpen(false)} />}>
          <SecurityDialog
            report={securityReport}
            analysisError={securityAnalysisError}
            breachCheck={settings.breachCheck}
            breachStatus={breachStatus}
            onCheckBreaches={() => void checkBreaches()}
            onOpenSettings={() => {
              setSecurityOpen(false)
              setSettingsInitialPage('general')
              setSettingsOpen(true)
            }}
            onClose={() => setSecurityOpen(false)}
            onOpenCategory={openSecurityCategory}
          />
        </Suspense>
      )}

      <AutoTypePicker />

      {settingsOpen && (
        <Suspense fallback={<DialogLoading fullscreen onClose={() => {
              setSettingsOpen(false)
              setSettingsInitialPage('general')
            }} />}>
          <SettingsDialog
            initialPage={settingsInitialPage}
            onClose={() => {
              setSettingsOpen(false)
              setSettingsInitialPage('general')
            }}
            onImported={() => {
              setView('vault')
              setFilter('all')
              setVaultFilter('all')
              setSearch('')
              setSecurityCategory(null)
              setSelectedId(null)
            }}
          />
        </Suspense>
      )}

      {vaultForm && (
        <VaultFormDialog
          mode={vaultForm.mode}
          vault={vaultForm.mode === 'rename' ? vaultForm.vault : undefined}
          onClose={() => setVaultForm(null)}
        />
      )}

      {vaultToDelete && (
        <ConfirmDialog
          title={t('vault.deleteVault.title', { name: vaultToDelete.name })}
          description={t(
            pluralKey(
              vaultToDelete.itemCount,
              'vault.deleteVault.description.one',
              'vault.deleteVault.description.other',
            ),
            { count: vaultToDelete.itemCount },
          )}
          confirmLabel={t('vault.deleteVault.confirm')}
          requireText={vaultToDelete.name}
          onClose={() => setVaultToDelete(null)}
          onConfirm={removeVault}
        />
      )}

      {showEmptyTrash && (
        <ConfirmDialog
          title={t('vault.emptyTrash.titleConfirm')}
          description={t(
            pluralKey(
              emptyTrashCount,
              'vault.emptyTrash.description.one',
              'vault.emptyTrash.description.other',
            ),
            { count: emptyTrashCount },
          )}
          confirmLabel={t('vault.emptyTrash.confirm')}
          requireText={t('vault.emptyTrash.require')}
          onClose={() => setShowEmptyTrash(false)}
          onConfirm={async () => {
            const removed = await emptyTrash(
              activeVaultFilter === 'all' ? undefined : activeVaultFilter,
            )
            setShowEmptyTrash(false)
            setSelectedId(null)
            toast(
              removed > 0
                ? t(
                    pluralKey(
                      removed,
                      'vault.emptyTrash.done.one',
                      'vault.emptyTrash.done.other',
                    ),
                    { count: removed },
                  )
                : t('vault.emptyTrash.alreadyEmpty'),
              'info',
            )
          }}
        />
      )}

      {createType && (
        <Suspense fallback={<DialogLoading fullscreen onClose={() => setCreateType(null)} />}>
          <ItemDialog
            key={`new-${createType}`}
            initialType={createType}
            vaults={vaults}
            defaultVaultId={defaultVaultId}
            presentation="dialog"
            securityReport={securityReport ?? undefined}
            onClose={() => setCreateType(null)}
            onSaved={(item) => {
              setCreateType(null)
              setView('vault')
              setSelectedId(item.id)
              markUsed(item.id)
            }}
          />
        </Suspense>
      )}

      {paletteOpen && (
        <CommandPalette
          items={activeItems}
          usage={usage}
          commands={paletteCommands}
          onOpenItem={openPaletteItem}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {paletteItem && (
        <Suspense fallback={<DialogLoading fullscreen onClose={() => setPaletteItemId(null)} />}>
          <ItemDialog
            key={paletteItem.id}
            item={paletteItem}
            vaults={vaults}
            defaultVaultId={paletteItem.vaultId}
            presentation="dialog"
            securityReport={securityReport ?? undefined}
            onClose={() => setPaletteItemId(null)}
            onSaved={(item) => setPaletteItemId(item.id)}
            onDuplicated={(item) => setPaletteItemId(item.id)}
            onUsed={() => markUsed(paletteItem.id)}
            onOpenItem={(itemId) => {
              setPaletteItemId(itemId)
              markUsed(itemId)
            }}
          />
        </Suspense>
      )}

      {generatorOpen && (
        <Suspense fallback={<DialogLoading onClose={() => setGeneratorOpen(false)} />}>
          <GeneratorDialog
            onClose={() => setGeneratorOpen(false)}
            onRecord={recordGeneratedPassword}
          />
        </Suspense>
      )}

      {showBulkTrash && (
        <ConfirmDialog
          title={t(
            pluralKey(
              selectedIds.size,
              'vault.trash.bulkTitle.one',
              'vault.trash.bulkTitle.other',
            ),
            { count: selectedIds.size },
          )}
          description={t('vault.trash.bulkDescription')}
          confirmLabel={t('vault.trash.bulkConfirm')}
          onClose={() => setShowBulkTrash(false)}
          onConfirm={trashSelected}
        />
      )}

      {shortcutsOpen && (
        <Modal
          title={tt('Raccourcis clavier')}
          description={tt(
            'Ils s’appliquent dans l’application, hors saisie de texte et hors sélection de texte.',
          )}
          onClose={() => setShortcutsOpen(false)}
        >
          <div className="shortcuts-help">
            {shortcutSections.map((section) => (
              <div key={section.title} className="shortcuts-help__section">
                <h3 className="shortcuts-help__title">{section.title}</h3>
                {section.rows.map((row) => (
                  <div key={row.label} className="shortcuts-help__row">
                    <span>{row.label}</span>
                    <span className="shortcuts-help__keys">
                      {row.keys.map((key) => (
                        <kbd key={key} className="shortcuts-help__kbd">
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Modal>
      )}

      <SshAgentBridge />
    </div>
  )
}
