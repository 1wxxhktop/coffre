import { useEffect, useId, useRef, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  FileText,
  Fingerprint,
  ListChecks,
  KeySquare,
  Wifi,
  Code2,
  BadgeCheck,
  FileCheck2,
  History,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  UserRound,
  Wand2,
  X,
  ChevronDown,
  ChevronUp,
  type LucideIcon,
} from 'lucide-react'
import { Brand } from './Brand'
import { ItemIcon } from './ItemIcon'
import { pinnedItems } from '../lib/pinned'
import { Menu } from './Menu'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useI18n } from '../state/I18nProvider'
import { pluralKey, type MessageKey } from '../lib/i18n'
import type { ItemFilter } from '../lib/filters'
import type { VaultItem, VaultSummary } from '../lib/types'
import type { UsageMap } from '../lib/usage'
import { useSettings } from '../state/SettingsProvider'
import { securityTone, type SecurityReport } from '../lib/security'
import { collectExpiries } from '../lib/expiry'
import { pendingConflictItems } from '../lib/syncConflicts'

interface SidebarProps {
  vaults: VaultSummary[]
  items: VaultItem[]
  usage: UsageMap
  filter: ItemFilter
  vaultFilter: 'all' | string
  open: boolean
  collapsed: boolean
  dashboardActive: boolean
  onOpenDashboard: () => void
  onFilterChange: (filter: ItemFilter) => void
  onVaultChange: (vaultId: 'all' | string) => void
  onAddVault: () => void
  onRenameVault: (vault: VaultSummary) => void
  onDeleteVault: (vault: VaultSummary) => void
  onOpenSettings: (page?: 'sync') => void
  onOpenSecurity: () => void
  onOpenGenerator: () => void
  securityReport: SecurityReport | null
  syncPending: boolean
  onLock: () => void
  onClose: () => void
  onOpenItem?: (itemId: string) => void
  onReorderPinned?: (itemId: string, direction: -1 | 1) => void
  /** Faux = coffre de l’épingle en lecture seule : aucun bouton Monter/Descendre. */
  canReorderPinnedItem?: (item: VaultItem) => boolean
}

const FILTER_KEYS: Record<ItemFilter, MessageKey> = {
  all: 'filter.all',
  recent: 'filter.recent',
  expiring: 'filter.expiring',
  favorites: 'filter.favorites',
  login: 'filter.login',
  card: 'filter.card',
  note: 'filter.note',
  identity: 'filter.identity',
  'bank-account': 'filter.bankAccount',
  passkey: 'filter.passkey',
  'ssh-key': 'filter.sshKey',
  wifi: 'filter.wifi',
  'api-credential': 'filter.apiCredential',
  'software-license': 'filter.softwareLicense',
  document: 'filter.document',
  'recovery-codes': 'filter.recoveryCodes',
  trash: 'filter.trash',
}

// Types d’éléments regroupés sous « Autres types » quand ils sont vides
// (U19) : les vues (tous, récents, expirés, favoris) et la corbeille
// restent toujours directes.
const TYPE_FILTERS: ItemFilter[] = [
  'login',
  'note',
  'identity',
  'bank-account',
  'passkey',
  'ssh-key',
  'wifi',
  'api-credential',
  'software-license',
  'document',
  'recovery-codes',
]

// Préférence locale d’appareil, comme le thème ou les premiers pas :
// aucun contenu du coffre, jamais synchronisée.
const OTHER_TYPES_KEY = 'coffre:sidebar-other-types:expanded:v1'

function otherTypesExpandedStored(): boolean {
  try {
    return localStorage.getItem(OTHER_TYPES_KEY) === '1'
  } catch {
    return false
  }
}

const FILTERS: Array<{ id: ItemFilter; icon: LucideIcon }> = [
  { id: 'all', icon: KeyRound },
  { id: 'recent', icon: History },
  { id: 'expiring', icon: CalendarClock },
  { id: 'favorites', icon: Star },
  { id: 'login', icon: KeyRound },
  { id: 'note', icon: FileText },
  { id: 'identity', icon: UserRound },
  { id: 'bank-account', icon: Landmark },
  { id: 'passkey', icon: Fingerprint },
  { id: 'ssh-key', icon: KeySquare },
  { id: 'wifi', icon: Wifi },
  { id: 'api-credential', icon: Code2 },
  { id: 'software-license', icon: BadgeCheck },
  { id: 'document', icon: FileCheck2 },
  { id: 'recovery-codes', icon: ListChecks },
  { id: 'trash', icon: Trash2 },
]

export function Sidebar({
  vaults,
  items,
  usage,
  filter,
  vaultFilter,
  open,
  collapsed,
  dashboardActive,
  onOpenDashboard,
  onFilterChange,
  onVaultChange,
  onAddVault,
  onRenameVault,
  onDeleteVault,
  onOpenSettings,
  onOpenSecurity,
  onOpenGenerator,
  securityReport,
  syncPending,
  onLock,
  onClose,
  onOpenItem,
  onReorderPinned,
  canReorderPinnedItem,
}: SidebarProps) {
  const { settings } = useSettings()
  const { t, tt } = useI18n()
  const compact = useMediaQuery('(max-width: 767px)')
  const asideRef = useRef<HTMLElement>(null)
  const tone = securityReport
    ? securityTone(securityReport.score)
    : 'neutral'
  // Rapport absent = résultat inconnu (analyse en cours ou en échec) : un
  // indicateur de chargement, jamais le pictogramme « tout va bien ».
  const SecurityIcon =
    !securityReport
      ? LoaderCircle
      : securityReport.affected > 0
        ? ShieldAlert
        : ShieldCheck
  const scopedItems = vaultFilter === 'all' ? items : items.filter((item) => item.vaultId === vaultFilter)
  const pinned = onOpenItem ? pinnedItems(scopedItems) : []
  const expiringCount = collectExpiries(scopedItems).length
  const pendingConflicts = pendingConflictItems(scopedItems)
  const conflictLabel = pendingConflicts.length
    ? tt('Conflits à examiner') + ' — ' + pendingConflicts.length + ' ' + tt('élément(s) avec un conflit de synchronisation')
    : ''
  const activeVault =
    vaultFilter === 'all'
      ? null
      : vaults.find((vault) => vault.id === vaultFilter) ?? null
  const activeVaultName = activeVault?.name ?? t('sidebar.allVaults')
  const totalItems = items.filter((item) => !item.deletedAt).length

  const countFor = (id: ItemFilter): number => {
    if (id === 'trash') return scopedItems.filter((item) => item.deletedAt).length
    const active = scopedItems.filter((item) => !item.deletedAt)
    if (id === 'all') return active.length
    if (id === 'favorites') return active.filter((item) => item.favorite).length
    if (id === 'recent') return active.filter((item) => Boolean(usage[item.id])).length
    if (id === 'expiring') return expiringCount
    if (id === 'bank-account') {
      return active.filter(
        (item) => item.type === 'bank-account' || item.type === 'card',
      ).length
    }
    return active.filter((item) => item.type === id).length
  }

  const [otherExpanded, setOtherExpanded] = useState<boolean>(() =>
    otherTypesExpandedStored(),
  )

  // Correctif U19 (focus) : l’activation clavier d’un type groupé extrait
  // son bouton du groupe « Autres types » vers la liste directe ; le
  // changement de parent React perd le focus (retour au body). Mémoriser le
  // filtre activé au clavier (clic clavier = detail 0) et refocaliser son
  // bouton après le rendu qui l’a déplacé.
  const focusAfterFilterRef = useRef<ItemFilter | null>(null)
  useEffect(() => {
    const target = focusAfterFilterRef.current
    if (!target) return
    focusAfterFilterRef.current = null
    asideRef.current
      ?.querySelector<HTMLElement>(`[data-filter-id="${target}"]`)
      ?.focus({ preventScroll: true })
  })
  // C11 (focus) : après un réordonnancement au clavier, le bouton de
  // déplacement peut devenir désactivé (entrée arrivée à une extrémité) et
  // perdre le focus. Le rendre alors à l’entrée déplacée. La persistance
  // étant asynchrone, la référence survit aux rendus intermédiaires : elle
  // ne se résorbe que lorsque l’ordre a changé ou le bouton désactivé.
  const focusAfterPinRef = useRef<{ id: string; move: 'up' | 'down'; index: number } | null>(null)
  useEffect(() => {
    const target = focusAfterPinRef.current
    if (!target || !asideRef.current) return
    const entries = Array.from(
      asideRef.current.querySelectorAll<HTMLElement>('[data-pinned-id]'),
    )
    const indexNow = entries.findIndex(
      (entry) => entry.getAttribute('data-pinned-id') === target.id,
    )
    if (indexNow === -1) {
      focusAfterPinRef.current = null
      return
    }
    const button = asideRef.current.querySelector<HTMLButtonElement>(
      `[data-pin-move="${target.move}"][data-pin-id="${target.id}"]`,
    )
    if (button?.disabled) {
      asideRef.current
        .querySelector<HTMLElement>(`[data-pinned-open="${target.id}"]`)
        ?.focus({ preventScroll: true })
      focusAfterPinRef.current = null
      return
    }
    if (indexNow !== target.index) focusAfterPinRef.current = null
  })

  const otherGroupId = useId()

  const toggleOtherTypes = () => {
    setOtherExpanded((previous) => {
      const next = !previous
      try {
        if (next) localStorage.setItem(OTHER_TYPES_KEY, '1')
        else localStorage.removeItem(OTHER_TYPES_KEY)
      } catch {
        // Le stockage des préférences peut être indisponible (mode privé).
      }
      return next
    })
  }

  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  // Mémorisé au moment de l’ouverture : les rendus suivants du parent ne
  // doivent pas remplacer le déclencheur par un élément interne au menu.
  const returnFocusRef = useRef<HTMLElement | null>(null)

  // Menu mobile : piège à focus, Échap et restitution du focus à la fermeture.
  useEffect(() => {
    if (!compact || !open) return
    const aside = asideRef.current
    if (!aside) return
    returnFocusRef.current = document.activeElement as HTMLElement | null
    const focusable = () =>
      Array.from(
        aside.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null)

    const first = focusable()[0]
    first?.focus({ preventScroll: true })

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) return
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      const active = document.activeElement
      if (event.shiftKey && (active === firstItem || !aside.contains(active))) {
        event.preventDefault()
        lastItem.focus()
      } else if (!event.shiftKey && (active === lastItem || !aside.contains(active))) {
        event.preventDefault()
        firstItem.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      const target = returnFocusRef.current
      returnFocusRef.current = null
      if (target && document.contains(target)) {
        target.focus({ preventScroll: true })
      }
    }
  }, [compact, open])

  // U19 : un type sans élément entre dans « Autres types » ; dès son
  // premier élément il en sort. Le type affiché est extrait du groupe le
  // temps de son affichage, sans modifier la préférence mémorisée.
  const isOtherEntry = (entry: { id: ItemFilter }, count: number) =>
    TYPE_FILTERS.includes(entry.id) &&
    count === 0 &&
    (dashboardActive || filter !== entry.id)
  const entriesWithCount = FILTERS.map((entry) => ({
    entry,
    count: countFor(entry.id),
  }))
  const otherEntries = entriesWithCount.filter(({ entry, count }) =>
    isOtherEntry(entry, count),
  )
  const directEntries = entriesWithCount.filter(
    ({ entry, count }) => !isOtherEntry(entry, count),
  )
  const trashEntry = directEntries.find(({ entry }) => entry.id === 'trash')
  const directBeforeTrash = directEntries.filter(
    ({ entry }) => entry.id !== 'trash',
  )

  const renderFilterItem = ({
    entry,
    count,
  }: {
    entry: (typeof FILTERS)[number]
    count: number
  }) => {
    const Icon = entry.icon
    return (
      <button
        key={entry.id}
        type="button"
        className={`sidebar__item ${
          !dashboardActive && filter === entry.id ? 'is-active' : ''
        } ${entry.id === 'trash' ? 'sidebar__item--trash' : ''}`}
        aria-current={
          !dashboardActive && filter === entry.id ? 'page' : undefined
        }
        aria-label={t(FILTER_KEYS[entry.id])}
        title={t(FILTER_KEYS[entry.id])}
        data-filter-id={entry.id}
        onClick={(event) => {
          if (event.detail === 0) focusAfterFilterRef.current = entry.id
          onFilterChange(entry.id)
          onClose()
        }}
      >
        <Icon size={17} />
        <span>{t(FILTER_KEYS[entry.id])}</span>
        {count > 0 && <span className="sidebar__count">{count}</span>}
      </button>
    )
  }

  return (
    <>
      <div
        className={`sidebar-backdrop ${open ? 'is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={asideRef}
        className={`sidebar ${open ? 'is-open' : ''} ${collapsed ? 'is-collapsed' : ''}`}
        aria-label={t('sidebar.navigation')}
        role={compact && open ? 'dialog' : undefined}
        aria-modal={compact && open ? true : undefined}
        inert={compact && !open ? true : undefined}
      >
        <div className="sidebar__head" data-tauri-drag-region>
          <Brand compact={collapsed && !compact} subtitle={t('sidebar.localFirst')} />
          <div className="sidebar__head-actions">
            <button
              type="button"
              className="icon-button sidebar__close"
              onClick={onClose}
              aria-label={t('sidebar.close')}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="sidebar__vault-switch">
          <Menu
            label={t('sidebar.vaultSelector')}
            align="left"
            triggerClassName="sidebar__vault-trigger"
            panelClassName="sidebar__vault-menu"
            trigger={
              <>
                <span className="sidebar__vault-dot" aria-hidden="true" />
                <span className="sidebar__vault-name">{activeVaultName}</span>
                <ChevronDown
                  size={15}
                  className="sidebar__vault-chevron"
                  aria-hidden="true"
                />
              </>
            }
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={vaultFilter === 'all'}
              className="menu__item"
              onClick={() => {
                onVaultChange('all')
                onClose()
              }}
            >
              <ShieldCheck size={15} />
              <span>{t('sidebar.allVaults')}</span>
              <span className="menu__item-count">{totalItems}</span>
            </button>

            {vaults.map((vault) => (
              <div className="menu__vault-row" key={vault.id}>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={vaultFilter === vault.id}
                  className="menu__item"
                  onClick={() => {
                    onVaultChange(vault.id)
                    onClose()
                  }}
                >
                  <span className="sidebar__vault-dot" aria-hidden="true" />
                  <span>{vault.name}</span>
                  <span className="menu__item-count">{vault.itemCount}</span>
                </button>
                <span className="menu__vault-actions">
                  <button
                    type="button"
                    role="menuitem"
                    className="icon-button icon-button--sm"
                    onClick={() => {
                      onClose()
                      onRenameVault(vault)
                    }}
                    aria-label={t('sidebar.renameVault', { name: vault.name })}
                    title={t('sidebar.rename')}
                  >
                    <Pencil size={13} />
                  </button>
                  {vaults.length > 1 && (
                    <button
                      type="button"
                      role="menuitem"
                      className="icon-button icon-button--sm icon-button--danger"
                      onClick={() => {
                        onClose()
                        onDeleteVault(vault)
                      }}
                      aria-label={t('sidebar.deleteVault', { name: vault.name })}
                      title={t('sidebar.delete')}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </span>
              </div>
            ))}

            <div className="menu__separator" role="separator" />

            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                onClose()
                onAddVault()
              }}
            >
              <Plus size={15} />
              <span>{t('sidebar.createVault')}</span>
            </button>
          </Menu>
        </div>

        <div className="sidebar__scroll">
          <div className="sidebar__home">
            <span className="sidebar__section-label">{t('sidebar.home')}</span>
            <button
              type="button"
              className={`sidebar__item ${dashboardActive ? 'is-active' : ''}`}
              aria-current={dashboardActive ? 'page' : undefined}
              aria-label={t('sidebar.dashboard')}
              title={t('sidebar.dashboard')}
              onClick={onOpenDashboard}
            >
              <LayoutDashboard size={17} />
              <span>{t('sidebar.dashboard')}</span>
            </button>
          </div>

          <nav className="sidebar__nav" aria-label={t('sidebar.filters')}>
            <span className="sidebar__section-label">{t('sidebar.library')}</span>
            {directBeforeTrash.map(renderFilterItem)}
            {otherEntries.length > 0 && (
              <>
                <button
                  type="button"
                  className="sidebar__item sidebar__other-toggle"
                  data-other-types-toggle
                  aria-expanded={otherExpanded}
                  aria-controls={otherGroupId}
                  aria-label={t('sidebar.otherTypes')}
                  title={t('sidebar.otherTypes')}
                  onClick={toggleOtherTypes}
                >
                  <ChevronDown size={17} className="sidebar__other-chevron" aria-hidden="true" />
                  <span>{t('sidebar.otherTypes')}</span>
                </button>
                <div
                  id={otherGroupId}
                  className="sidebar__other-types"
                  data-other-types-group
                  hidden={!otherExpanded}
                >
                  {otherEntries.map(renderFilterItem)}
                </div>
              </>
            )}
            {trashEntry && renderFilterItem(trashEntry)}
          </nav>

          {pinned.length > 0 && onOpenItem && (
            <div className="sidebar__pinned" data-pinned-section>
              <span className="sidebar__section-label">{t('sidebar.pinned')}</span>
              {pinned.map((item, index) => (
                <div
                  key={item.id}
                  className="sidebar__pinned-entry"
                  data-pinned-id={item.id}
                  data-pin-title={item.title}
                >
                  <button
                    type="button"
                    className="sidebar__item sidebar__pinned-open"
                    data-pinned-open={item.id}
                    title={item.title}
                    aria-label={item.title}
                    onClick={() => {
                      onOpenItem(item.id)
                      onClose()
                    }}
                  >
                    <ItemIcon type={item.type} item={item} size={17} />
                    <span>{item.title}</span>
                  </button>
                  {onReorderPinned &&
                    (!canReorderPinnedItem || canReorderPinnedItem(item)) && (
                    <span className="sidebar__pinned-moves">
                      <button
                        type="button"
                        className="icon-button icon-button--sm"
                        data-pin-move="up"
                        data-pin-id={item.id}
                        disabled={index === 0}
                        aria-label={t('sidebar.pinUp', { title: item.title })}
                        title={t('sidebar.pinUp', { title: item.title })}
                        onClick={() => {
                          focusAfterPinRef.current = { id: item.id, move: 'up', index }
                          onReorderPinned(item.id, -1)
                        }}
                      >
                        <ChevronUp size={13} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-button icon-button--sm"
                        data-pin-move="down"
                        data-pin-id={item.id}
                        disabled={index === pinned.length - 1}
                        aria-label={t('sidebar.pinDown', { title: item.title })}
                        title={t('sidebar.pinDown', { title: item.title })}
                        onClick={() => {
                          focusAfterPinRef.current = { id: item.id, move: 'down', index }
                          onReorderPinned(item.id, 1)
                        }}
                      >
                        <ChevronDown size={13} aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sidebar__footer">
          {pendingConflicts.length > 0 && (
            <button
              type="button"
              className="sidebar__security sidebar__security--warning"
              aria-label={conflictLabel}
              title={conflictLabel}
              onClick={() => {
                onOpenSettings('sync')
                onClose()
              }}
            >
              <AlertTriangle size={16} />
              <span>{tt('Conflits à examiner')}</span>
              <span className="sidebar__count">{pendingConflicts.length}</span>
            </button>
          )}
          {syncPending && (
            <button
              type="button"
              className="sidebar__security sidebar__security--warning"
              aria-label={t('sidebar.sync')}
              onClick={() => {
                onOpenSettings('sync')
                onClose()
              }}
            >
              <RefreshCw size={16} />
              <span>
                {t('sidebar.sync')}
                <small>{t('sidebar.sync.copy')}</small>
              </span>
            </button>
          )}
          <button
            type="button"
            className={`sidebar__security sidebar__security--${tone}`}
            aria-label={
              securityReport
                ? `${t('sidebar.security.label')} — ${securityReport.score}/100`
                : t('sidebar.security.label')
            }
            onClick={() => {
              onOpenSecurity()
              onClose()
            }}
            title={
              settings.autoLockMinutes > 0
                ? t('sidebar.autoLock.after', { count: settings.autoLockMinutes })
                : t('sidebar.autoLock.off')
            }
          >
            <SecurityIcon
              size={16}
              className={!securityReport ? 'spin' : undefined}
            />
            <span>
              {t('sidebar.security')}
              <small>
                {!securityReport
                  ? ''
                  : securityReport.total === 0
                    ? t('sidebar.security.ok')
                  : `${securityReport.score}/100 · ${
                      securityReport.affected > 0
                        ? t(
                            pluralKey(
                              securityReport.affected,
                              'sidebar.security.issues.one',
                              'sidebar.security.issues.other',
                            ),
                            { count: securityReport.affected },
                          )
                        : t('sidebar.security.noIssue')
                    }`}
              </small>
            </span>
          </button>
          <div className="sidebar__footer-actions">
            <button
              type="button"
              className="sidebar__action sidebar__action--generator"
              onClick={() => {
                onOpenGenerator()
                onClose()
              }}
              aria-label={t('sidebar.generator')}
              title={t('sidebar.generator')}
            >
              <Wand2 size={17} />
              <span>{t('sidebar.generator')}</span>
            </button>
            <button
              type="button"
              className="sidebar__action sidebar__action--settings"
              onClick={() => {
                onOpenSettings()
                onClose()
              }}
              aria-label={t('sidebar.settings')}
              title={t('sidebar.settings')}
            >
              <Settings size={17} />
              <span>{t('sidebar.settings')}</span>
            </button>
            <button
              type="button"
              className="sidebar__action sidebar__action--lock"
              onClick={() => {
                onLock()
                onClose()
              }}
              aria-label={t('sidebar.lock')}
              title={t('sidebar.lock')}
            >
              <LockKeyhole size={17} />
              <span>{t('sidebar.lock')}</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
