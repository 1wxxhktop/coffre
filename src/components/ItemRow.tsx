import { useRef } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Copy,
  Paperclip,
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
import type { ItemSecurityIssue } from '../lib/security'
import { itemSubtitle, type VaultItem } from '../lib/types'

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
}: ItemRowProps) {
  const { t, tt, intl } = useI18n()
  const badge = listBadgeForIssue(issue)
  const BadgeIcon = badge ? LIST_BADGE_ICONS[badge.icon] : null
  const expiry = item.deletedAt ? null : nextExpiry(item)
  const showExpiry = Boolean(expiry && expiry.daysLeft <= EXPIRY_HORIZON_DAYS)
  const timerRef = useRef<number | null>(null)
  const longPressRef = useRef(false)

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
    <button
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
        if (!longPressRef.current) return
        event.preventDefault()
        clearLongPress()
        longPressRef.current = false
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
  )
}
