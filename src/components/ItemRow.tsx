import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  Paperclip,
  Pin,
  PinOff,
  ShieldAlert,
  Star,
} from 'lucide-react'
import { ItemIcon } from './ItemIcon'
import { useI18n } from '../state/I18nProvider'
import { pluralKey, type MessageKey } from '../lib/i18n'
import { formatDate } from '../lib/settings'
import {
  EXPIRY_HORIZON_DAYS,
  expiryBadgeLabel,
  expiryDescription,
  expiryTone,
  nextExpiry,
} from '../lib/expiry'
import { isTotpUri } from '../lib/totp'
import type { ItemSecurityIssue } from '../lib/security'
import { itemSubtitle, type VaultItem } from '../lib/types'
import { isPinned } from '../lib/pinned'

const ISSUE_KEYS: Record<ItemSecurityIssue['category'], MessageKey> = {
  breached: 'security.issue.breached',
  weak: 'security.issue.weak',
  reused: 'security.issue.reused',
  similar: 'security.issue.similar',
  no2fa: 'security.issue.no2fa',
  passkey: 'security.issue.passkey',
  noHttps: 'security.issue.noHttps',
  old: 'security.issue.old',
  incomplete: 'security.issue.incomplete',
  duplicates: 'security.issue.duplicates',
  phishing: 'security.issue.phishing',
}

/**
 * U17 — alertes calmes dans la liste : badge seulement pour un mot de passe
 * compromis, faible ou réutilisé. Les autres catégories restent dans la
 * fiche, le bilan de sécurité et les listes filtrées ouvertes depuis ce bilan.
 *
 * Le niveau ne repose pas sur la seule couleur : chaque catégorie a sa
 * propre icône, son libellé court traduit et sa forme de bordure
 * (breached : pleine forte et texte en capitales ; weak : pleine ;
 * reused : tirets). `severity` distingue breached (critique) des deux autres.
 */
export const LIST_BADGE_CATEGORIES = ['breached', 'weak', 'reused'] as const

export type ListBadgeCategory = (typeof LIST_BADGE_CATEGORIES)[number]

export interface ListBadgeDescriptor {
  category: ListBadgeCategory
  severity: 'critical' | 'warning'
  icon: 'shield-alert' | 'triangle-alert' | 'copy'
  /** Libellé court visible, texte source traduit via i18n-text. */
  shortLabel: string
  labelKey: MessageKey
}

const LIST_BADGE_ICONS = {
  'shield-alert': ShieldAlert,
  'triangle-alert': AlertTriangle,
  copy: Copy,
} as const

const LIST_BADGE_DESCRIPTORS: Record<
  ListBadgeCategory,
  Omit<ListBadgeDescriptor, 'category'>
> = {
  breached: {
    severity: 'critical',
    icon: 'shield-alert',
    shortLabel: 'Compromis',
    labelKey: ISSUE_KEYS.breached,
  },
  weak: {
    severity: 'warning',
    icon: 'triangle-alert',
    shortLabel: 'Faible',
    labelKey: ISSUE_KEYS.weak,
  },
  reused: {
    severity: 'warning',
    icon: 'copy',
    shortLabel: 'Réutilisé',
    labelKey: ISSUE_KEYS.reused,
  },
}

/** Badge de liste pour un problème, ou `null` s'il ne doit pas s'afficher. */
export function listBadgeForIssue(
  issue: ItemSecurityIssue | null | undefined,
): ListBadgeDescriptor | null {
  if (!issue) return null
  if (!(LIST_BADGE_CATEGORIES as readonly string[]).includes(issue.category)) {
    return null
  }
  const category = issue.category as ListBadgeCategory
  return { category, ...LIST_BADGE_DESCRIPTORS[category] }
}

const TYPE_KEYS: Record<VaultItem['type'], MessageKey> = {
  login: 'itemType.login',
  note: 'itemType.note',
  card: 'itemType.card',
  identity: 'itemType.identity',
  'bank-account': 'itemType.bankAccount',
  passkey: 'itemType.passkey',
  'ssh-key': 'itemType.sshKey',
  wifi: 'itemType.wifi',
  'api-credential': 'itemType.apiCredential',
  'software-license': 'itemType.softwareLicense',
  document: 'itemType.document',
  'recovery-codes': 'itemType.recoveryCodes',
}

/** Action de copie proposée par le menu contextuel d'une ligne (A10). */
export type ItemCopyAction = 'password' | 'totp'

/**
 * A10 — actions du menu contextuel de la liste : « Mot de passe » seulement
 * si l'élément porte un mot de passe non vide, « Code 2FA » seulement si un
 * secret TOTP lisible est présent. Aucune valeur n'est affichée pour
 * décider : la présence d'un mot de passe et la validité syntaxique du
 * TOTP suffisent ; les valeurs ne sont copiées qu’à la validation.
 */
export function itemContextCopyActions(item: VaultItem): ItemCopyAction[] {
  const actions: ItemCopyAction[] = []
  if ('password' in item && item.password) actions.push('password')
  if ('totp' in item && isTotpUri(item.totp)) actions.push('totp')
  return actions
}

const CONTEXT_MENU_ITEM =
  '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'

interface ItemRowProps {
  item: VaultItem
  vaultName: string
  showVault: boolean
  selected: boolean
  selectable?: boolean
  issue?: ItemSecurityIssue | null
  checked?: boolean
  onSelect: () => void
  onLongPress?: () => void
  onCopyPassword?: () => void
  onCopyTotpCode?: () => void
  onTogglePin?: () => void
}

/** Ligne compacte de la liste, dans l’esprit de la barre latérale 1Password. */
export function ItemRow({
  item,
  vaultName,
  showVault,
  selected,
  selectable = false,
  issue = null,
  checked = false,
  onSelect,
  onLongPress,
  onCopyPassword,
  onCopyTotpCode,
  onTogglePin,
}: ItemRowProps) {
  const { t, tt, intl } = useI18n()
  const badge = listBadgeForIssue(issue)
  const BadgeIcon = badge ? LIST_BADGE_ICONS[badge.icon] : null
  const expiry = item.deletedAt ? null : nextExpiry(item)
  const showExpiry = Boolean(expiry && expiry.daysLeft <= EXPIRY_HORIZON_DAYS)
  const timerRef = useRef<number | null>(null)
  const longPressRef = useRef(false)
  const rowRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const openedAtRef = useRef(0)
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(
    null,
  )
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 })
  const visibleCopyActions = itemContextCopyActions(item).filter((action) =>
    action === 'password' ? Boolean(onCopyPassword) : Boolean(onCopyTotpCode),
  )
  const showPinAction = Boolean(onTogglePin) && !item.deletedAt
  const hasMenuActions = visibleCopyActions.length > 0 || showPinAction
  const menuOpen = menuAnchor !== null && hasMenuActions

  const openMenu = useCallback(
    (x: number, y: number) => {
      if (!hasMenuActions) return
      openedAtRef.current = performance.now()
      setMenuAnchor({ x, y })
    },
    [hasMenuActions, setMenuAnchor],
  )

  const closeMenu = useCallback(
    (returnFocus = false) => {
      setMenuAnchor(null)
      if (returnFocus) rowRef.current?.focus({ preventScroll: true })
    },
    [setMenuAnchor],
  )

  useLayoutEffect(() => {
    if (!menuOpen || !menuAnchor) return
    const panel = panelRef.current
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    const margin = 8
    const left = Math.max(
      margin,
      Math.min(menuAnchor.x, window.innerWidth - rect.width - margin),
    )
    const top = Math.max(
      margin,
      Math.min(menuAnchor.y, window.innerHeight - rect.height - margin),
    )
    setMenuPosition({ top, left })
  }, [menuAnchor, menuOpen])

  useEffect(() => {
    if (!menuOpen) return
    const panel = panelRef.current
    const first = panel?.querySelector<HTMLElement>(CONTEXT_MENU_ITEM)
    ;(first ?? panel)?.focus({ preventScroll: true })
  }, [menuOpen])

  // Même discipline que Menu.tsx : clic extérieur, Échap (capture, pour ne
  // pas désélectionner la ligne dans VaultApp), Tab, flèches/Home/End,
  // fermeture au défilement ou au redimensionnement.
  useEffect(() => {
    if (!menuOpen) return

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (
        target &&
        !panelRef.current?.contains(target) &&
        !rowRef.current?.contains(target)
      ) {
        setMenuAnchor(null)
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closeMenu(true)
        return
      }
      if (event.key === 'Tab') {
        setMenuAnchor(null)
        return
      }
      const entries = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(CONTEXT_MENU_ITEM) ?? [],
      )
      if (entries.length === 0) return
      const active = document.activeElement as HTMLElement | null
      const index = active ? entries.indexOf(active) : -1
      // stopPropagation en capture : le panneau est portalé mais reste un
      // descendant React du conteneur de liste ; sans ceci, les flèches
      // remonteraient jusqu'à onListKeyDown (VaultApp) qui rendrait le
      // focus à la ligne suivante au lieu de naviguer dans le menu.
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        event.stopPropagation()
        entries[(index + 1 + entries.length) % entries.length]?.focus()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        entries[(index - 1 + entries.length) % entries.length]?.focus()
      } else if (event.key === 'Home') {
        event.preventDefault()
        event.stopPropagation()
        entries[0]?.focus()
      } else if (event.key === 'End') {
        event.preventDefault()
        event.stopPropagation()
        entries[entries.length - 1]?.focus()
      }
    }

    const onViewportChange = () => {
      if (performance.now() - openedAtRef.current < 200) return
      setMenuAnchor(null)
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [closeMenu, menuOpen])

  const clearLongPress = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const startLongPress = (pointerType: string) => {
    if (!onLongPress || pointerType === 'mouse') return
    clearLongPress()
    longPressRef.current = false
    timerRef.current = window.setTimeout(() => {
      longPressRef.current = true
      onLongPress()
    }, 500)
  }

  return (
    <>
    <button
      ref={rowRef}
      type="button"
      data-item-id={item.id}
      className={`item-row item-row--${item.type} ${
        item.deletedAt ? 'item-row--trash' : ''
      } ${selected ? 'is-selected' : ''}`}
      onClick={(event) => {
        if (longPressRef.current) {
          longPressRef.current = false
          return
        }
        setMenuAnchor(null)
        onSelect()
        // WebKit/Safari ne focalise pas un bouton au clic : sans ceci, les
        // flèches de la liste restent muets après un clic sur une ligne.
        event.currentTarget.focus({ preventScroll: true })
      }}
      onPointerDown={(event) => startLongPress(event.pointerType)}
      onPointerUp={clearLongPress}
      onPointerLeave={clearLongPress}
      onPointerMove={clearLongPress}
      onContextMenu={(event) => {
        // Appui long tactile déjà consommé par la sélection multiple :
        // le menu natif reste supprimé, comme avant A10.
        if (longPressRef.current) {
          event.preventDefault()
          clearLongPress()
          longPressRef.current = false
          return
        }
        event.preventDefault()
        if (event.clientX === 0 && event.clientY === 0) {
          const rect = event.currentTarget.getBoundingClientRect()
          openMenu(rect.left + 8, rect.bottom)
          return
        }
        openMenu(event.clientX, event.clientY)
      }}
      onKeyDown={(event) => {
        // Ouverture au clavier du menu contextuel (sans souris, U29) :
        // touche Menu ou Maj+F10 sur la ligne focalisée.
        if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          openMenu(rect.left + 8, rect.bottom)
        }
      }}
      aria-current={!selectable && selected ? 'true' : undefined}
      aria-pressed={selectable ? checked : undefined}
      title={`${item.title} — ${t(TYPE_KEYS[item.type])}`}
    >
      {selectable && (
        <span className={`item-row__check ${checked ? 'is-checked' : ''}`} aria-hidden="true">
          {checked && <Check size={13} />}
        </span>
      )}
      <span className={`item-icon item-icon--${item.type}`}>
        <ItemIcon type={item.type} item={item} size={18} />
      </span>

      <span className="item-row__content">
        <span className="item-row__title">
          <span className="item-row__title-text">{item.title}</span>
          {item.favorite && (
            <Star
              size={12}
              className="item-row__favorite"
              fill="currentColor"
              aria-label={t('vault.favorite')}
            />
          )}
          {isPinned(item) && (
            <Pin
              size={12}
              className="item-row__pinned"
              fill="currentColor"
              aria-label={t('vault.pinned')}
            />
          )}
        </span>
        <span className="item-row__subtitle">
          {item.deletedAt
            ? t('vault.deletedOn', { date: formatDate(item.deletedAt, intl) })
            : itemSubtitle(item) || t(TYPE_KEYS[item.type])}
        </span>
      </span>

      <span className="item-row__meta">
        {showExpiry && expiry && (
          <span
            className={`expiry-badge expiry-badge--${expiryTone(expiry.daysLeft)}`}
            title={`${expiry.label} — ${expiryDescription(expiry.daysLeft)}`}
          >
            <CalendarClock size={11} aria-hidden="true" />
            {expiryBadgeLabel(expiry.daysLeft)}
          </span>
        )}
        {badge && BadgeIcon && (
          <span
            className={`item-row__issue item-row__issue--${badge.category}`}
            title={t(badge.labelKey)}
            data-severity={badge.severity}
          >
            <BadgeIcon size={11} aria-hidden="true" />
            <span className="item-row__issue-label" aria-hidden="true">
              {tt(badge.shortLabel)}
            </span>
            <span className="sr-only">{t(badge.labelKey)}</span>
          </span>
        )}
        {showVault && <span className="item-row__vault">{vaultName}</span>}
        {item.attachments.length > 0 && (
          <span
            className="item-row__attachment"
            title={t(
              pluralKey(
                item.attachments.length,
                'vault.attachments.one',
                'vault.attachments.other',
              ),
              { count: item.attachments.length },
            )}
          >
            <Paperclip size={12} />
            {item.attachments.length}
          </span>
        )}
      </span>
    </button>
    {menuOpen &&
      createPortal(
        <div
          ref={panelRef}
          className="menu__panel menu__panel--fixed"
          style={{ top: menuPosition.top, left: menuPosition.left }}
          role="menu"
          aria-label={tt('Actions de l’élément')}
          tabIndex={-1}
          onClick={(event) => {
            const target = event.target as HTMLElement
            if (target.closest(CONTEXT_MENU_ITEM)) setMenuAnchor(null)
          }}
        >
          {visibleCopyActions.includes('password') && onCopyPassword && (
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                onCopyPassword()
                rowRef.current?.focus({ preventScroll: true })
              }}
            >
              <Copy size={16} />
              {tt('Copier le mot de passe')}
            </button>
          )}
          {visibleCopyActions.includes('totp') && onCopyTotpCode && (
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                onCopyTotpCode()
                rowRef.current?.focus({ preventScroll: true })
              }}
            >
              <Copy size={16} />
              {tt('Copier le code 2FA')}
            </button>
          )}
          {showPinAction && onTogglePin && (
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => {
                onTogglePin()
                rowRef.current?.focus({ preventScroll: true })
              }}
            >
              {isPinned(item) ? <PinOff size={16} /> : <Pin size={16} />}
              {tt(isPinned(item) ? 'Désépingler' : 'Épingler')}
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  )
}
