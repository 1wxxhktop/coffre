import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react'
import {
  AlertTriangle,
  AtSign,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  FileUp,
  FolderInput,
  History,
  Info,
  Keyboard,
  KeyRound,
  Link2,
  LoaderCircle,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  ShieldAlert,
  Star,
  Tag,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { Modal } from './Modal'
import { Menu } from './Menu'
import { ConfirmDialog } from './ConfirmDialog'
import { GeneratorDialog } from './GeneratorDialog'
import { HistoryDialog } from './HistoryDialog'
import { ShareItemDialog } from './ShareItemDialog'
import { AutoTypeDialog } from './AutoTypeDialog'
import { PasswordChangeDialog } from './PasswordChangeDialog'
import { EmailAliasDialog } from './EmailAliasDialog'
import { MarkdownNotes } from './MarkdownNotes'
import { RelatedItemPicker } from './RelatedItemPicker'
import { SiteUrlsField } from './SiteUrlsField'
import {
  validateAutotypeSequence,
  type AutotypeSequenceIssue,
} from '../lib/autotypeSequence'
import { DEFAULT_AUTOTYPE_SEQUENCE } from '../lib/autotype'
import { TotpCode } from './TotpCode'
import { ItemIcon } from './ItemIcon'
import { PasswordStrength } from './PasswordStrength'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { useToast } from '../state/ToastProvider'
import { copySensitive } from '../lib/clipboard'
import { randomId } from '../lib/crypto'
import { decryptBlob, encryptBlob, newBlobKey, removeBlob } from '../lib/blobStore'
import {
  attachmentMime,
  attachmentPreviewKind,
  TEXT_PREVIEW_MAX_BYTES,
  type AttachmentPreviewKind,
} from '../lib/attachments'
import { formatDateTime } from '../lib/settings'
import {
  formatCardNumberInput,
  formatIbanInput,
  formatPhoneInput,
  formatSortCodeInput,
  sanitizeCardNumber,
} from '../lib/formatting'
import {
  cardExpiryDate,
  daysUntil,
  defaultExpiryDate,
  expiryBadgeLabel,
  expiryDescription,
  expiryTone,
  formatExpiryDate,
  parseDateOnly,
} from '../lib/expiry'
import {
  analyzeSecurity,
  itemSecurityFacts,
  itemSecurityIssue,
  PASSWORD_ISSUE_CATEGORIES,
  type ItemSecurityFacts,
  type ItemSecurityIssue,
  type SecurityReport,
} from '../lib/security'
import { estimateEntropy, passwordStrength } from '../lib/strength'
import { cx } from '../lib/cx'
import { moveEntry } from '../lib/palette'
import { nextTabIndex } from '../lib/rovingTabs'
import { safeExternalUrl as safeUrl } from '../lib/url'
import { handleExternalClick, isTauriRuntime, openExternal } from '../lib/external'
import { hostFromUrl } from '../lib/extensionProtocol'
import {
  SIGN_IN_METHOD_FIELD_MAX_LENGTH,
  SIGN_IN_METHOD_SUGGESTIONS,
  loginPasskeyAssociation,
  signInMethodOf,
  upsertSignInMethodField,
  type LoginPasskeyAssociation,
} from '../lib/loginMethod'
import { titleFromSiteUrl } from '../lib/domains'
import { generatePassword } from '../lib/generator'
import { loadGeneratorPreferences } from '../lib/generatorOptions'
import {
  generatePasswordForRules,
  passwordRulesForUrl,
} from '../lib/passwordRules'
import { siteSecurityForHost } from '../lib/siteSecurity'
import { isTotpUri, normalizeTotpUri, totpInputValue } from '../lib/totp'
import {
  CUSTOM_FIELD_TYPE_LABELS,
  formatCustomDate,
  formatCustomMonth,
  isCustomFieldValueValid,
  isMonospaceFieldType,
  isSecretFieldType,
} from '../lib/customFields'
import {
  CUSTOM_FIELD_PRESET_GROUPS,
  customFieldPresetForLabel,
  UNIQUE_CUSTOM_FIELD_PRESETS,
  type CustomFieldPreset,
} from '../lib/customFieldPresets'
import { qrDataUrl } from '../lib/qr'
import { wifiQrPayload } from '../lib/wifi'
import {
  createRecoveryCodeEntries,
  MAX_RECOVERY_CODES,
  parseRecoveryCodes,
  remainingRecoveryCodes,
  setRecoveryCodeUsed,
} from '../lib/recoveryCodes'
import {
  CUSTOM_FIELD_TYPES,
  emptyDraft,
  itemTypeLabel,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_ATTACHMENTS_TOTAL_BYTES,
  MAX_CUSTOM_FIELDS,
  WIFI_SECURITY,
  DOCUMENT_KINDS,
  type AttachmentMeta,
  type CustomField,
  type CustomFieldType,
  type ItemDraft,
  type ItemType,
  type RecoveryCode,
  type WifiSecurity,
  type DocumentKind,
  itemSubtitle,
  type VaultItem,
  type VaultSummary,
} from '../lib/types'

const TWO_FACTOR_LABELS: Record<string, string> = {
  totp: 'TOTP',
  sms: 'SMS',
  call: 'Appel',
  email: 'E-mail',
  u2f: 'Clé matérielle',
  'custom-software': 'Application',
  'custom-hardware': 'Matériel',
}

const TYPE_PICKER_TYPES: ItemType[] = [
  'login',
  'note',
  'identity',
  'bank-account',
  'ssh-key',
  'wifi',
  'api-credential',
  'software-license',
  'document',
  'recovery-codes',
]

/** Largeur approximative d’une pastille, utilisée pour calculer l’ellipse. */
const TYPE_PICKER_ITEM_WIDTH = 150

function autotypeIssueText(
  issue: AutotypeSequenceIssue,
  tt: (text: string) => string,
): string {
  switch (issue.code) {
    case 'too-long':
      return tt('Séquence de saisie trop longue.')
    case 'unclosed-token':
      return tt('Jeton de saisie non terminé.')
    case 'delay-too-long':
      return tt('Délai supérieur à 60 secondes.')
    case 'invalid-delay':
      return tt('Délai invalide : {token}').replace('{token}', issue.token)
    case 'unknown-token':
      return tt('Jeton de saisie inconnu : {token}').replace('{token}', issue.token)
  }
}

interface ItemDialogProps {
  item?: VaultItem
  initialType?: ItemType
  vaults: VaultSummary[]
  defaultVaultId: string
  onClose: () => void
  /** Ouvre directement le formulaire d’édition. */
  initialEditing?: boolean
  /**
   * `dialog` (par défaut) affiche une modale ; `panel` intègre le contenu dans
   * la colonne de détail de la disposition desktop.
   */
  presentation?: 'dialog' | 'panel'
  /** Notifie la création ou la mise à jour d’un élément. */
  onSaved?: (item: VaultItem) => void
  /** Copie créée par « Dupliquer » : le panneau l’ouvre en modification. */
  onDuplicated?: (item: VaultItem) => void
  /** Signale une utilisation réelle (copie d’un champ, par exemple). */
  onUsed?: () => void
  /** Ouvre un autre élément, par exemple un compte qui partage le mot de passe. */
  onOpenItem?: (itemId: string) => void
  /** Analyse déjà calculée par la vue principale. */
  securityReport?: SecurityReport
}

interface DialogSurfaceProps {
  panel: boolean
  title: string
  subtitle: string
  icon?: ReactNode
  favorite?: ReactNode
  /** Panneau : action principale, sur la ligne du titre. */
  primary?: ReactNode
  /** Panneau : autres actions, sur une seule ligne sous le titre. */
  secondary?: ReactNode
  onClose: () => void
  actions: ReactNode
  footer?: ReactNode
  children: ReactNode
}

/**
 * Enveloppe commune aux deux présentations : modale (petits écrans hors
 * panneau) et colonne de détail persistante sur desktop.
 */
function DialogSurface({
  panel,
  title,
  subtitle,
  icon,
  favorite,
  onClose,
  actions,
  primary,
  secondary,
  footer,
  children,
}: DialogSurfaceProps) {
  if (panel) {
    return (
      <section className="item-panel" aria-label={title}>
        <header className="item-panel__toolbar">
          <div className="item-panel__identity">
            {icon}
            <div className="item-panel__heading">
              <span className="item-panel__eyebrow">{subtitle}</span>
              <div className="item-panel__title-row">
                <h2>{title}</h2>
                {favorite}
              </div>
            </div>
            {primary && <div className="item-panel__primary">{primary}</div>}
          </div>
          {secondary && <div className="item-panel__actions">{secondary}</div>}
        </header>
        <div className="item-panel__body">{children}</div>
      </section>
    )
  }

  return (
    <Modal
      title={title}
      description={subtitle}
      size="lg"
      fullscreen
      onClose={onClose}
      footer={footer ?? actions}
    >
      {children}
    </Modal>
  )
}

function mask(value: string): string {
  return '•'.repeat(Math.min(Math.max(value.length, 6), 24))
}

function formatCardNumber(value: string): string {
  return value.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()
}


function formatBytes(value: number): string {
  if (value < 1024) return `${value} o`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} Ko`
  return `${(value / (1024 * 1024)).toFixed(1)} Mo`
}

function ExpiryBadge({ daysLeft }: { daysLeft: number }) {
  return (
    <span
      className={`expiry-badge expiry-badge--${expiryTone(daysLeft)}`}
      title={expiryDescription(daysLeft)}
    >
      <CalendarClock size={11} aria-hidden="true" />
      {expiryBadgeLabel(daysLeft)}
    </span>
  )
}

/** Ligne de détail pour une date d’échéance AAAA-MM-JJ. */
function ExpiryDetail({ label, value }: { label: string; value: string }) {
  const date = parseDateOnly(value)
  if (!date) return null
  const daysLeft = daysUntil(date)
  return (
    <div className="detail-row">
      <span className="detail-row__label">{label}</span>
      <div className="detail-row__value">
        {formatExpiryDate(value)}
        <ExpiryBadge daysLeft={daysLeft} />
      </div>
    </div>
  )
}

/** Ligne d’expiration d’une carte (MM/AA, valable jusqu’à la fin du mois). */
function CardExpiryRow({ value }: { value: string }) {
  const { tt } = useI18n()
  const date = cardExpiryDate(value)
  const daysLeft = date ? daysUntil(date) : null
  return (
    <div className="detail-row">
      <span className="detail-row__label">{tt("Expiration")}</span>
      <div className="detail-row__value mono">
        {value || '—'}
        {daysLeft !== null && <ExpiryBadge daysLeft={daysLeft} />}
      </div>
    </div>
  )
}

/** Vrai quand un champ de « Plus d'options » (connexion) a une valeur. */
function loginMoreOptionsFilled(
  item: Extract<VaultItem, { type: 'login' }>,
): boolean {
  return Boolean(
    item.tags.length ||
      item.expiresAt ||
      item.totp?.trim() ||
      (item.customFields?.length ?? 0) > 0 ||
      item.notes?.trim() ||
      item.attachments.length ||
      item.autotypeSequence?.trim() ||
      (item.relatedIds?.length ?? 0) > 0 ||
      item.favorite,
  )
}

export function ItemDialog({
  item,
  initialType = 'login',
  vaults,
  defaultVaultId,
  onClose,
  initialEditing = false,
  presentation = 'dialog',
  onSaved,
  onDuplicated,
  onUsed,
  onOpenItem,
  securityReport,
}: ItemDialogProps) {
  const {
    items,
    addItem,
    updateItem,
    moveItem,
    trashItem,
    restoreItem,
    deleteItemPermanently,
    addAttachment,
    removeAttachment,
    downloadAttachment,
    readAttachment,
    recordGeneratedPassword,
  } = useVault()
  const { settings } = useSettings()
  const { tt } = useI18n()
  const { toast } = useToast()

  const [current, setCurrent] = useState<VaultItem | undefined>(item)
  const [editing, setEditing] = useState(!item || initialEditing)
  const [draft, setDraft] = useState<ItemDraft>(() =>
    item ? { ...item } : emptyDraft(initialType, defaultVaultId),
  )
  const autotypeIssue =
    draft.type === 'login'
      ? validateAutotypeSequence(draft.autotypeSequence ?? '')
      : null
  const [tagsInput, setTagsInput] = useState(item?.tags.join(', ') ?? '')
  const [showPassword, setShowPassword] = useState(false)
  const [showSuggestion, setShowSuggestion] = useState(false)
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  // Texte tapé dans le champ TOTP (clé ou lien), tant qu’il correspond au
  // lien actuellement dans le brouillon : évite que le curseur saute.
  const [dragFieldId, setDragFieldId] = useState<string | null>(null)
  const [dropFieldId, setDropFieldId] = useState<string | null>(null)
  const [totpTyped, setTotpTyped] = useState<{ text: string; uri: string } | null>(
    null,
  )
  const [generatorTarget, setGeneratorTarget] = useState<
    'item' | { fieldId: string } | null
  >(null)
  const [showPasswordChange, setShowPasswordChange] = useState(false)
  const [relatedPickerMode, setRelatedPickerMode] = useState<
    'draft' | 'detail' | null
  >(null)
  const [relatedDetailIds, setRelatedDetailIds] = useState<string[]>([])
  const [showDelete, setShowDelete] = useState(false)
  const [showPermanentDelete, setShowPermanentDelete] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showAutoType, setShowAutoType] = useState(false)
  const [showAlias, setShowAlias] = useState(false)
  const [preview, setPreview] = useState<{
    id: string
    name: string
    mime: string
    size: number
    kind: AttachmentPreviewKind
    url?: string
    text?: string
    truncated?: boolean
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [attachmentBusy, setAttachmentBusy] = useState(false)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [attachmentToDelete, setAttachmentToDelete] = useState<AttachmentMeta | null>(null)
  const [recoveryImport, setRecoveryImport] = useState('')
  const [pendingRecoveryCode, setPendingRecoveryCode] = useState<RecoveryCode | null>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const autotypeInputRef = useRef<HTMLInputElement>(null)
  // U16 : le titre déduit du site ne s'impose plus dès que l'utilisateur
  // a tapé lui-même dans le champ titre.
  const titleTouchedRef = useRef(Boolean(item))
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(() =>
    item?.type === 'login' ? loginMoreOptionsFilled(item) : false,
  )
  const [pendingFocus, setPendingFocus] = useState<
    'title' | 'password' | 'autotype' | 'optionsError' | null
  >(() => (initialEditing ? 'title' : null))
  const typePickerRef = useRef<HTMLDivElement>(null)
  const [typePickerWidth, setTypePickerWidth] = useState(0)

  useLayoutEffect(() => {
    const element = typePickerRef.current
    if (!element) return
    const update = () => setTypePickerWidth(element.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!pendingFocus) return
    if (pendingFocus === 'optionsError') {
      const root =
        autotypeInputRef.current?.closest('[role="dialog"]') ?? document
      const target =
        root.querySelector('[aria-invalid="true"]') ?? autotypeInputRef.current
      ;(target as HTMLElement | null)?.focus()
      setPendingFocus(null)
      return
    }
    const element =
      pendingFocus === 'title'
        ? titleInputRef.current
        : pendingFocus === 'password'
          ? passwordInputRef.current
          : autotypeInputRef.current
    if (element) {
      element.focus()
      setPendingFocus(null)
    }
  }, [pendingFocus, moreOptionsOpen, draft.type])

  const visibleTypeCount = Math.max(
    2,
    Math.floor((Math.max(0, typePickerWidth) - 48) / TYPE_PICKER_ITEM_WIDTH),
  )
  const overflowTypes = TYPE_PICKER_TYPES.length > visibleTypeCount
  const visibleTypes = overflowTypes
    ? TYPE_PICKER_TYPES.slice(0, visibleTypeCount)
    : TYPE_PICKER_TYPES
  if (overflowTypes && !visibleTypes.includes(draft.type)) {
    visibleTypes[visibleTypes.length - 1] = draft.type
  }
  const hiddenTypes = TYPE_PICKER_TYPES.filter(
    (type) => !visibleTypes.includes(type),
  )

  const vault = useMemo(
    () => vaults.find((candidate) => candidate.id === draft.vaultId),
    [vaults, draft.vaultId],
  )

  const report = useMemo(
    () => securityReport ?? analyzeSecurity(items),
    [securityReport, items],
  )
  const issue = current ? itemSecurityIssue(current, report) : null
  const facts = useMemo(
    () => (current ? itemSecurityFacts(current, report) : null),
    [current, report],
  )
  // A18 : association en lecture seule (R1 lien, R2 même compte et domaine,
  // R3 domaine seul sans identifiant comparable). `hasPasskeyForItem` suit
  // cette sémantique resserrée, et non l’ancien calcul large par domaine :
  // le bandeau « Passkey disponible » réapparaît quand la seule passkey du
  // même domaine porte un autre identifiant (autre compte, aucun badge).
  const passkeyAssociation = useMemo<LoginPasskeyAssociation | null>(() => {
    if (!current || current.type !== 'login') return null
    return loginPasskeyAssociation(items, current)
  }, [current, items])
  const hasPasskeyForItem = passkeyAssociation !== null

  /**
   * Liens directs et inverses. Un élément associé depuis l’autre fiche reste
   * donc visible ici ; l’édition ne gère que les liens stockés sur cet élément.
   */
  const relatedItems = useMemo(() => {
    if (!current) return []
    const ids = new Set(current.relatedIds ?? [])
    for (const candidate of items) {
      if (candidate.relatedIds?.includes(current.id)) ids.add(candidate.id)
    }
    const byId = new Map(items.map((entry) => [entry.id, entry]))
    return [...ids]
      .map((id) => byId.get(id))
      .filter((entry): entry is VaultItem => Boolean(entry && !entry.deletedAt))
  }, [current, items])

  const patch = (partial: Record<string, unknown>) => {
    setDraft((previous) => ({ ...previous, ...partial }) as ItemDraft)
    setError(null)
  }

  const suggestionUrl =
    (draft.type === 'login'
      ? draft.urls?.find((url) => url.trim())
      : undefined) ?? ''
  const suggestedPassword = useMemo(() => {
    const rules = passwordRulesForUrl(suggestionUrl)
    const preferences = loadGeneratorPreferences()
    return rules
      ? generatePasswordForRules(rules.rules, preferences.password.length)
      : generatePassword(preferences.password)
  }, [suggestionUrl])
  const showPasswordSuggestion =
    !current && draft.type === 'login' && draft.password === ''
  useEffect(() => {
    setShowSuggestion(false)
  }, [suggestionUrl])

  const handleLoginUrls = (urls: string[]) => {
    if (!current && !titleTouchedRef.current) {
      const first = urls.find((url) => url.trim())
      const deduced = first ? titleFromSiteUrl(first) : null
      patch(deduced ? { urls, title: deduced } : { urls })
      return
    }
    patch({ urls })
  }

  const applyPasswordSuggestion = async () => {
    // Attendre l'historique : sinon l'enregistrement de l'élément, juste
    // après, peut repartir du fichier d'avant l'ajout à l'historique.
    await recordGeneratedPassword({
      password: suggestedPassword,
      host: hostFromUrl(suggestionUrl) || undefined,
    }).catch(() => undefined)
    patch({ password: suggestedPassword })
    setPendingFocus('password')
  }

  const openRelatedPicker = (mode: 'draft' | 'detail') => {
    if (mode === 'detail') {
      if (!current) return
      setRelatedDetailIds(current.relatedIds ?? [])
    }
    setRelatedPickerMode(mode)
  }

  const toggleRelated = (itemId: string) => {
    if (relatedPickerMode === 'detail') {
      setRelatedDetailIds((previous) =>
        previous.includes(itemId)
          ? previous.filter((id) => id !== itemId)
          : [...previous, itemId],
      )
      return
    }
    const ids = draft.relatedIds ?? []
    patch({
      relatedIds: ids.includes(itemId)
        ? ids.filter((id) => id !== itemId)
        : [...ids, itemId],
    })
  }

  const closeRelatedPicker = async () => {
    const mode = relatedPickerMode
    setRelatedPickerMode(null)
    if (mode !== 'detail' || !current) return
    const previous = current.relatedIds ?? []
    const next = relatedDetailIds.filter(
      (id) =>
        id !== current.id &&
        items.some((candidate) => candidate.id === id && !candidate.deletedAt),
    )
    if (
      next.length === previous.length &&
      next.every((id) => previous.includes(id))
    ) {
      return
    }
    try {
      const updated = await updateItem({ ...current, relatedIds: next })
      setCurrent(updated)
      setDraft({ ...updated })
      onSaved?.(updated)
      toast(tt('Associations mises à jour'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Mise à jour impossible.'),
        'error',
      )
    }
  }

  const toggleReveal = (key: string) => {
    setRevealed((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const addCustomField = (preset?: CustomFieldPreset) => {
    const fields = draft.customFields ?? []
    if (fields.length >= MAX_CUSTOM_FIELDS) return
    patch({
      customFields: [
        ...fields,
        {
          id: randomId('f'),
          label: preset?.label ?? '',
          value: '',
          type: preset?.type ?? 'text',
          expiresAt: '',
        },
      ],
    })
  }

  const updateCustomField = (id: string, partial: Partial<CustomField>) => {
    const next = { ...partial }
    if (partial.label !== undefined && partial.type === undefined) {
      const preset = customFieldPresetForLabel(partial.label)
      if (preset) next.type = preset.type
    }
    patch({
      customFields: (draft.customFields ?? []).map((field) =>
        field.id === id ? { ...field, ...next } : field,
      ),
    })
  }

  const toggleExpiryReminder = (enabled: boolean) => {
    patch({ expiresAt: enabled ? defaultExpiryDate() : '' })
  }

  const toggleCustomFieldExpiry = (id: string, enabled: boolean) => {
    updateCustomField(id, {
      expiresAt: enabled ? defaultExpiryDate() : '',
    })
  }

  const moveCustomField = (fromId: string, toIndex: number) => {
    const fields = draft.customFields ?? []
    const from = fields.findIndex((field) => field.id === fromId)
    const next = moveEntry(fields, from, toIndex)
    if (next !== fields) patch({ customFields: next })
  }

  const deleteCustomField = (id: string) => {
    patch({
      customFields: (draft.customFields ?? []).filter((field) => field.id !== id),
    })
  }

  const uploadAttachments = async (files: FileList | null) => {
    if (!current || !files || files.length === 0) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    let active = current
    let added = 0

    try {
      for (const file of Array.from(files)) {
        if (file.size === 0) throw new Error(`« ${file.name} » est vide.`)
        if (file.size > MAX_ATTACHMENT_BYTES) {
          throw new Error(`« ${file.name} » dépasse la limite de 5 Mo.`)
        }
        if (active.attachments.length >= MAX_ATTACHMENTS_PER_ITEM) {
          throw new Error(
            `Un élément ne peut pas contenir plus de ${MAX_ATTACHMENTS_PER_ITEM} pièces jointes.`,
          )
        }
        const total = active.attachments.reduce(
          (sum, attachment) => sum + attachment.size,
          0,
        )
        if (total + file.size > MAX_ATTACHMENTS_TOTAL_BYTES) {
          throw new Error('Les pièces jointes de cet élément dépasseraient 25 Mo.')
        }

        active = await addAttachment(active, file)
        added += 1
        setCurrent(active)
        setDraft((previous) => ({ ...previous, attachments: active.attachments }))
      }
      toast(
        added > 1 ? 'Pièces jointes ajoutées' : 'Pièce jointe ajoutée',
        'success',
      )
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : 'Ajout de la pièce jointe impossible',
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  const deleteAttachment = async () => {
    if (!current || !attachmentToDelete) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      const updated = await removeAttachment(current, attachmentToDelete.id)
      // Le blob n’est retiré qu’après l’écriture signée réussie : un échec ne
      // doit pas laisser une métadonnée pointant vers un fichier disparu.
      if (attachmentToDelete.storage === 'blob' && attachmentToDelete.blobId) {
        await removeBlob(attachmentToDelete.blobId).catch(() => undefined)
      }
      setCurrent(updated)
      setDraft((previous) => ({ ...previous, attachments: updated.attachments }))
      setAttachmentToDelete(null)
      toast(tt('Pièce jointe supprimée'), 'info')
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : 'Suppression de la pièce jointe impossible',
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  const uploadLargeAttachment = async () => {
    if (!current) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      if (current.attachments.length >= MAX_ATTACHMENTS_PER_ITEM) {
        throw new Error(
          `Un élément ne peut pas contenir plus de ${MAX_ATTACHMENTS_PER_ITEM} pièces jointes.`,
        )
      }
      const blobId = randomId('blob')
      const blobKey = newBlobKey()
      const info = await encryptBlob({ id: blobId, key: blobKey })
      const name = info.name || 'document'
      const extension = name.split('.').pop()?.toLowerCase() ?? ''
      const mime =
        extension === 'pdf'
          ? 'application/pdf'
          : ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension)
            ? `image/${extension === 'jpg' ? 'jpeg' : extension}`
            : 'application/octet-stream'
      const updated = await updateItem({
        ...current,
        attachments: [
          ...current.attachments,
          {
            id: randomId('a'),
            name,
            mime,
            size: info.size,
            createdAt: new Date().toISOString(),
            storage: 'blob',
            blobId,
            blobKey,
            sha256: info.sha256,
          },
        ],
      })
      setCurrent(updated)
      setDraft((previous) => ({ ...previous, attachments: updated.attachments }))
      toast(tt('Document chiffré ajouté'), 'success')
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : tt('Ajout du document impossible'),
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  const previewAttachment = async (attachment: AttachmentMeta) => {
    if (!current) return
    const kind = attachmentPreviewKind(attachment)
    if (!kind) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      const { meta, bytes } = await readAttachment(current, attachment)
      try {
        const mime = attachmentMime(meta)
        if (kind === 'text') {
          const truncated = bytes.length > TEXT_PREVIEW_MAX_BYTES
          setPreview({
            id: meta.id,
            name: meta.name,
            mime,
            size: meta.size,
            kind,
            text: new TextDecoder('utf-8').decode(
              bytes.subarray(0, TEXT_PREVIEW_MAX_BYTES),
            ),
            truncated,
          })
        } else {
          setPreview({
            id: meta.id,
            name: meta.name,
            mime,
            size: meta.size,
            kind,
            url: URL.createObjectURL(
              new Blob([new Uint8Array(bytes)], { type: mime }),
            ),
          })
        }
      } finally {
        bytes.fill(0)
      }
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : tt('Aperçu impossible'),
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  useEffect(() => {
    if (!preview?.url) return
    const url = preview.url
    return () => URL.revokeObjectURL(url)
  }, [preview])

  const closePreview = () => {
    setPreview(null)
  }

  const saveAttachment = async (attachmentId: string) => {
    if (!current) return
    setAttachmentBusy(true)
    setAttachmentError(null)
    try {
      const attachment = current.attachments.find((entry) => entry.id === attachmentId)
      if (attachment?.storage === 'blob' && attachment.blobId && attachment.blobKey) {
        await decryptBlob({
          id: attachment.blobId,
          key: attachment.blobKey,
          suggestedName: attachment.name,
        })
      } else {
        await downloadAttachment(current, attachmentId)
      }
      toast(tt('Pièce jointe téléchargée'), 'success')
    } catch (caught) {
      setAttachmentError(
        caught instanceof Error ? caught.message : 'Téléchargement de la pièce jointe impossible',
      )
    } finally {
      setAttachmentBusy(false)
    }
  }

  const copyValue = async (
    value: string,
    label: string,
    options: { quiet?: boolean } = {},
  ) => {
    if (!value) return
    const success = await copySensitive(value, settings.clipboardClearSeconds, () =>
      toast(tt('Presse-papiers effacé'), 'info'),
    )
    if (!success) {
      toast(tt('Impossible de copier'), 'error')
      return
    }
    onUsed?.()
    setCopied(label)
    setTimeout(() => setCopied(null), 1500)
    const suffix =
      settings.clipboardClearSeconds > 0
        ? ` · effacement dans ${settings.clipboardClearSeconds} s`
        : ''
    // Les lignes de la fiche affichent « Copié » sur place.
    if (!options.quiet) toast(`${label} copié${suffix}`, 'success')
  }

  const importRecoveryCodes = (replace: boolean) => {
    if (draft.type !== 'recovery-codes') return
    const parsed = parseRecoveryCodes(recoveryImport)
    if (parsed.length === 0) {
      toast(tt('Aucun code détecté dans le texte.'), 'error')
      return
    }
    const existing = replace ? [] : draft.codes
    const known = new Set(existing.map((entry) => entry.code.toLowerCase()))
    const additions = parsed.filter((code) => !known.has(code.toLowerCase()))
    const codes = [
      ...existing,
      ...createRecoveryCodeEntries(additions, () => randomId('rc')),
    ].slice(0, MAX_RECOVERY_CODES)
    patch({ codes })
    setRecoveryImport('')
    toast(
      additions.length > 0
        ? `${additions.length} code${additions.length > 1 ? 's' : ''} importé${
            additions.length > 1 ? 's' : ''
          }`
        : tt('Ces codes sont déjà présents.'),
      additions.length > 0 ? 'success' : 'info',
    )
  }

  const updateRecoveryCodes = async (codes: RecoveryCode[]) => {
    if (!current || current.type !== 'recovery-codes') return
    try {
      const updated = await updateItem({
        ...current,
        codes,
      } as VaultItem)
      setCurrent(updated)
      setDraft({ ...updated })
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : tt('Mise à jour impossible'),
        'error',
      )
    }
  }

  const toggleRecoveryCode = async (code: RecoveryCode) => {
    if (!current || current.type !== 'recovery-codes') return
    await updateRecoveryCodes(
      setRecoveryCodeUsed(
        current,
        code.id,
        code.usedAt ? null : new Date().toISOString(),
      ).codes,
    )
  }

  const copyRecoveryCode = async (code: RecoveryCode) => {
    await copyValue(code.code, 'Code de secours')
    if (!code.usedAt && !trashed && vault?.role !== 'read') {
      setPendingRecoveryCode(code)
    }
  }

  const onTypesKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const types = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role="radio"]:not(:disabled)',
      ),
    )
    const next = nextTabIndex(
      event.key,
      types.indexOf(document.activeElement as HTMLButtonElement),
      types.length,
    )
    if (next === null) return
    event.preventDefault()
    types[next].focus()
    types[next].click()
  }

  const switchType = (type: ItemType) => {
    if (current) return
    setDraft((previous) => ({
      ...emptyDraft(type, previous.vaultId),
      title: previous.title,
      notes: previous.notes,
      tags: previous.tags,
      favorite: previous.favorite,
      customFields: previous.customFields,
      attachments: previous.attachments,
    }))
    setTagsInput(draft.tags.join(', '))
    setError(null)
  }

  const save = async () => {
    if (!draft.title.trim()) {
      setError('Le titre est obligatoire.')
      setPendingFocus('title')
      return
    }

    const tags = tagsInput
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)

    const nextDraft: ItemDraft = { ...draft, tags }
    // Une clé TOTP saisie devient un lien otpauth:// avec le titre et
    // l’identifiant définitifs ; un lien existant est conservé tel quel.
    if (
      nextDraft.type === 'login' &&
      draft.type === 'login' &&
      totpTyped &&
      totpTyped.uri === draft.totp
    ) {
      nextDraft.totp = normalizeTotpUri(
        totpTyped.text,
        nextDraft.title,
        nextDraft.username,
      )
    }
    nextDraft.relatedIds = (nextDraft.relatedIds ?? []).filter(
      (id) =>
        id !== nextDraft.id &&
        items.some((candidate) => candidate.id === id && !candidate.deletedAt),
    )
    if (nextDraft.type === 'login') {
      const issue = validateAutotypeSequence(nextDraft.autotypeSequence ?? '')
      if (issue) {
        setMoreOptionsOpen(true)
        setPendingFocus('autotype')
        setError(autotypeIssueText(issue, tt))
        return
      }
      nextDraft.autotypeSequence = nextDraft.autotypeSequence?.trim() || undefined
    }
    if (nextDraft.type === 'recovery-codes') {
      nextDraft.codes = nextDraft.codes
        .map((entry) => ({
          ...entry,
          code: entry.code.trim(),
          usedAt: entry.usedAt || null,
        }))
        .filter((entry) => entry.code)
        .slice(0, MAX_RECOVERY_CODES)
    }
    setBusy(true)
    setError(null)

    try {
      if (current) {
        const updated = await updateItem({
          ...current,
          ...nextDraft,
          id: current.id,
          vaultId: current.vaultId,
          createdAt: current.createdAt,
          updatedAt: current.updatedAt,
        } as VaultItem)
        setCurrent(updated)
        onSaved?.(updated)
        toast(tt('Élément enregistré'), 'success')
      } else {
        const created = await addItem(nextDraft)
        setCurrent(created)
        onSaved?.(created)
        toast(tt('Élément créé'), 'success')
      }
      setEditing(false)
    } catch (caught) {
      setMoreOptionsOpen(true)
      setPendingFocus('optionsError')
      setError(caught instanceof Error ? caught.message : 'Enregistrement impossible')
    } finally {
      setBusy(false)
    }
  }

  const toggleFavorite = async () => {
    if (!current) return
    try {
      const updated = await updateItem({ ...current, favorite: !current.favorite })
      setCurrent(updated)
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Impossible de modifier le favori'),
        'error',
      )
    }
  }

  const deleteCurrent = async () => {
    if (!current) return
    // La notification « déplacé dans la corbeille » avec son bouton
    // « Annuler » est émise par VaultProvider.trashItem.
    await trashItem(current.id)
    onClose()
  }

  const restoreCurrent = async () => {
    if (!current) return
    try {
      const restored = await restoreItem(current.id)
      setCurrent(restored)
      setDraft({ ...restored })
      setTagsInput(restored.tags.join(', '))
      toast(tt('Élément restauré'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : 'Restauration impossible',
        'error',
      )
    }
  }

  const deleteForever = async () => {
    if (!current) return
    await deleteItemPermanently(current.id)
    toast(tt('Élément supprimé définitivement'), 'info')
    onClose()
  }

  const startEditing = () => {
    if (!current) return
    setDraft({ ...current })
    // Repartir de la valeur enregistrée : la clé TOTP s’affiche normalisée.
    setTotpTyped(null)
    setTagsInput(current.tags.join(', '))
    titleTouchedRef.current = true
    setMoreOptionsOpen(
      current.type === 'login' && loginMoreOptionsFilled(current),
    )
    setPendingFocus('title')
    setEditing(true)
  }

  const applyGeneratedPassword = async (value: string) => {
    if (editing || !current) {
      patch({ password: value })
      return
    }
    if (current.type !== 'login' && current.type !== 'bank-account') return
    try {
      const updated = await updateItem({ ...current, password: value })
      setCurrent(updated)
      setDraft({ ...updated })
      toast(tt('Mot de passe remplacé'), 'success')
      onSaved?.(updated)
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : 'Remplacement impossible',
        'error',
      )
    }
  }

  const duplicateCurrent = async () => {
    if (!current) return
    try {
      const {
        id: _id,
        vaultId: _vaultId,
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        ...content
      } = current
      const created = await addItem({
        ...content,
        vaultId: current.vaultId,
        title: tt('{title} (copie)').replace('{title}', current.title),
        favorite: false,
        attachments: [],
      } as ItemDraft)
      toast(
        current.attachments.length > 0
          ? tt('Élément dupliqué, sans les pièces jointes')
          : tt('Élément dupliqué'),
        'success',
      )
      if (onDuplicated) onDuplicated(created)
      else onSaved?.(created)
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : tt('Duplication impossible'), 'error')
    }
  }

  const moveToVault = async (targetVaultId: string) => {
    if (!current || targetVaultId === current.vaultId) return
    try {
      const moved = await moveItem(current.id, targetVaultId)
      setCurrent(moved)
      setDraft({ ...moved })
      setTagsInput(moved.tags.join(', '))
      toast(
        `Élément déplacé vers ${
          vaults.find((candidate) => candidate.id === targetVaultId)?.name ?? 'le coffre'
        }`,
        'success',
      )
      onSaved?.(moved)
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : tt('Déplacement impossible'), 'error')
    }
  }

  const cancelEditing = () => {
    if (!current) {
      onClose()
      return
    }
    setDraft({ ...current })
    setTagsInput(current.tags.join(', '))
    titleTouchedRef.current = true
    setMoreOptionsOpen(
      current.type === 'login' && loginMoreOptionsFilled(current),
    )
    setPendingFocus(null)
    setEditing(false)
    setError(null)
  }

  // En mode panneau, Échap annule l’édition en cours au lieu de désélectionner
  // l’élément et de perdre les modifications. Les dialogues ouverts au-dessus
  // (confirmation, historique) gardent la priorité.
  useEffect(() => {
    if (presentation !== 'panel' || !editing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (document.querySelector('.modal-overlay')) return
      event.preventDefault()
      event.stopPropagation()
      if (current) {
        setDraft({ ...current })
        setTagsInput(current.tags.join(', '))
        setEditing(false)
        setError(null)
      } else {
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [current, editing, onClose, presentation])

  const trashed = Boolean(current?.deletedAt)
  const itemType = current?.type ?? draft.type
  const title = current ? current.title : 'Nouvel élément'
  const subtitle = `${itemTypeLabel(itemType)} · ${vault?.name ?? 'Coffre'}${
    trashed ? ' · Corbeille' : ''
  }`
  const headerIcon = (
    <span className={`item-icon item-icon--${itemType} item-icon--lg`}>
      <ItemIcon type={itemType} item={current} size={22} />
    </span>
  )

  const canDuplicate = Boolean(
    current && !editing && !trashed && current.type !== 'passkey',
  )

  // ⌘D / Ctrl+D duplique l’élément affiché dans le panneau de détail.
  useEffect(() => {
    if (presentation !== 'panel' || !canDuplicate) return
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 'd') return
      if (document.querySelector('.modal-overlay')) return
      event.preventDefault()
      void duplicateCurrent()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  const duplicateButton = canDuplicate ? (
    <button
      type="button"
      className="icon-button icon-button--sm"
      onClick={() => void duplicateCurrent()}
      aria-label={tt('Dupliquer')}
      title={tt('Dupliquer (⌘D)')}
    >
      <CopyPlus size={17} />
    </button>
  ) : null

  const favoriteButton =
    current && !editing && !trashed ? (
      <>
      {duplicateButton}
      <button
        type="button"
        className={`icon-button icon-button--sm ${current.favorite ? 'is-favorite' : ''}`}
        onClick={() => void toggleFavorite()}
        aria-label={tt(
          current.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris',
        )}
        title={tt(current.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris')}
      >
        <Star size={17} fill={current.favorite ? 'currentColor' : 'none'} />
      </button>
      </>
    ) : undefined

  const currentVaultReadOnly = current
    ? vaults.find((vault) => vault.id === current.vaultId)?.role === 'read'
    : false

  const overflowItems = current ? (
    trashed ? (
      <button
        type="button"
        role="menuitem"
        className="menu__item menu__item--danger"
        onClick={() => setShowPermanentDelete(true)}
      >
        <Trash2 size={16} />
        Supprimer définitivement
      </button>
    ) : (
      <>
        <button
          type="button"
          role="menuitem"
          className="menu__item"
          onClick={() => setShowHistory(true)}
        >
          <History size={16} />
          Historique
        </button>
        {current.type === 'login' && !currentVaultReadOnly && (
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            onClick={() => setShowPasswordChange(true)}
          >
            <KeyRound size={16} />
            {tt('Changer le mot de passe')}…
          </button>
        )}
        {vaults.length > 1 && (
          <>
            <div className="menu__label">{tt("Déplacer vers")}</div>
            {vaults
              .filter((candidate) => candidate.id !== current.vaultId)
              .map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  role="menuitem"
                  className="menu__item"
                  onClick={() => void moveToVault(candidate.id)}
                >
                  <FolderInput size={16} />
                  {candidate.name}
                </button>
              ))}
          </>
        )}
        {current?.type !== 'passkey' && (
          <>
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => setShowShare(true)}
            >
              <Share2 size={16} />
              Partager hors ligne
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu__item"
              onClick={() => void duplicateCurrent()}
            >
              <CopyPlus size={16} />
              Dupliquer
            </button>
          </>
        )}
        {current.type === 'login' && (
          <button
            type="button"
            role="menuitem"
            className="menu__item"
            onClick={() => setShowAlias(true)}
          >
            <AtSign size={16} />
            {tt('Alias e-mail')}
          </button>
        )}
        <div className="menu__separator" />
        <button
          type="button"
          role="menuitem"
          className="menu__item menu__item--danger"
          onClick={() => setShowDelete(true)}
        >
          <Trash2 size={16} />
          Supprimer…
        </button>
      </>
    )
  ) : null

  const moreMenu = (
    <Menu
      label="Plus d’actions"
      title={tt('Plus d’actions')}
      trigger={<MoreHorizontal size={18} />}
      triggerClassName="icon-button"
    >
      {overflowItems}
    </Menu>
  )

  const titleField = (
    <label className="field field--full">
      <span className="field__label">{tt("Titre")}</span>
      <input
        ref={titleInputRef}
        className="input"
        value={draft.title}
        onChange={(event) => {
          titleTouchedRef.current = true
          patch({ title: event.target.value })
        }}
        placeholder={
          draft.type === 'login'
            ? 'Ex. GitHub'
            : draft.type === 'card'
              ? 'Ex. Carte perso'
              : 'Titre de l’élément'
        }
        maxLength={200}
        data-autofocus
      />
    </label>
  )

  const vaultField = (
    <label className="field">
      <span className="field__label">{tt("Coffre")}</span>
      <select
        className="input"
        value={draft.vaultId}
        onChange={(event) => patch({ vaultId: event.target.value })}
        disabled={Boolean(current)}
      >
        {vaults.map((candidate) => (
          <option key={candidate.id} value={candidate.id}>
            {candidate.name}
          </option>
        ))}
      </select>
    </label>
  )

  const tagsField = (
    <label className="field">
      <span className="field__label">{tt("Étiquettes")}</span>
      <input
        className="input"
        value={tagsInput}
        onChange={(event) => setTagsInput(event.target.value)}
        placeholder={tt('travail, perso')}
        maxLength={200}
      />
      <span className="field__hint">{tt("Séparées par des virgules.")}</span>
    </label>
  )

  // Libellé masquable : le bouton devient une icône quand la place manque
  // (requêtes de conteneur sur le panneau), avec un nom accessible conservé.
  const label = (text: string, short?: string) =>
    short ? (
      <>
        <span className="button__label button__label--full">{text}</span>
        <span className="button__label button__label--short">{short}</span>
      </>
    ) : (
      <span className="button__label">{text}</span>
    )

  // U15 : valeur la plus utile à copier pour les autres types (numéro de
  // carte, secret d’API…) ; sans valeur utile, aucun bouton (affichage actuel).
  const primaryCopy = ((): {
    value: string
    toastLabel: string
    ariaLabel: string
  } | null => {
    if (!current || trashed) return null
    const pick = (value: string, toastLabel: string, ariaLabel: string) =>
      value.trim() ? { value, toastLabel, ariaLabel } : null
    switch (current.type) {
      case 'card':
        return pick(
          current.number.replace(/\s/g, ''),
          'Numéro de carte',
          tt('Copier le numéro de carte'),
        )
      case 'bank-account':
        return (
          pick(
            current.cardNumber.replace(/\s/g, ''),
            'Numéro de carte',
            tt('Copier le numéro de carte'),
          ) ??
          pick(current.iban, 'IBAN', tt("Copier l’IBAN")) ??
          pick(current.password ?? '', 'Mot de passe', tt('Copier le mot de passe'))
        )
      case 'identity':
        return pick(current.email, 'E-mail', tt("Copier l’e-mail"))
      case 'ssh-key':
        return pick(current.privateKey, 'Clé privée', tt('Copier la clé privée'))
      case 'wifi':
        return current.security !== 'nopass'
          ? (pick(current.password, 'Mot de passe', tt('Copier le mot de passe')) ??
              pick(current.ssid, 'SSID', tt('Copier le SSID')))
          : pick(current.ssid, 'SSID', tt('Copier le SSID'))
      case 'api-credential':
        return (
          pick(current.secret, 'Secret', tt('Copier le secret')) ??
          pick(current.keyId, 'Identifiant de clé', tt("Copier l’identifiant de clé"))
        )
      case 'software-license':
        return pick(current.licenseKey, 'Clé de licence', tt('Copier la clé de licence'))
      case 'document':
        return pick(
          current.documentNumber,
          'Numéro du document',
          tt('Copier le numéro du document'),
        )
      default:
        return null
    }
  })()

  // U15 : première adresse sûre d’une connexion, pour « Ouvrir le site ».
  const loginSiteUrl =
    current?.type === 'login'
      ? (current.urls.map((url) => safeUrl(url)).find(Boolean) ?? null)
      : null

  const primaryAction = editing ? (
    <>
      <button
        type="button"
        className="button button--ghost"
        onClick={cancelEditing}
        aria-label={tt('Annuler')}
        title={tt('Annuler')}
      >
        <X size={16} className="button__icon-compact" />
        {label(tt('Annuler'))}
      </button>
      <button
        type="button"
        className="button button--primary"
        onClick={() => void save()}
        disabled={busy || !draft.title.trim()}
        aria-label={tt('Enregistrer')}
        title={tt('Enregistrer')}
      >
        {busy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
        {label(busy ? tt('Enregistrement…') : tt('Enregistrer'))}
      </button>
    </>
  ) : trashed ? (
    <button
      type="button"
      className="button button--primary"
      onClick={() => void restoreCurrent()}
      aria-label={tt('Restaurer')}
      title={tt('Restaurer')}
    >
      <RotateCcw size={16} />
      {label(tt('Restaurer'))}
    </button>
  ) : current?.type !== 'passkey' ? (
    <button
      type="button"
      className="button button--secondary"
      onClick={startEditing}
      aria-label={tt('Modifier')}
      title={tt('Modifier')}
    >
      <Pencil size={16} />
      {label(tt('Modifier'))}
    </button>
  ) : null

  const secondaryActions = editing ? null : (
    <>
      {!trashed && current?.type === 'login' && (
        <>
          <button
            type="button"
            className="button button--primary"
            onClick={() => void copyValue(current.password, 'Mot de passe')}
            aria-label={tt('Copier le mot de passe')}
            aria-keyshortcuts="p"
            title={tt('Copier le mot de passe (p)')}
          >
            <Copy size={16} />
            {label(tt('Copier le mot de passe'), tt('Copier'))}
            <kbd className="button__shortcut" aria-hidden="true">
              p
            </kbd>
          </button>
          {loginSiteUrl && (
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void openExternal(loginSiteUrl)}
              aria-label={tt('Ouvrir le site')}
              aria-keyshortcuts="o"
              title={tt('Ouvrir le site (o)')}
            >
              <ExternalLink size={16} />
              {label(tt('Ouvrir le site'), tt('Ouvrir'))}
              <kbd className="button__shortcut" aria-hidden="true">
                o
              </kbd>
            </button>
          )}
          {isTauriRuntime() && (
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setShowAutoType(true)}
              aria-label={tt('Saisie automatique')}
              title={tt('Saisie automatique')}
            >
              <Keyboard size={16} />
              {label(tt('Saisie automatique'), tt('Saisie'))}
            </button>
          )}
        </>
      )}
      {!trashed && current?.type !== 'login' && primaryCopy && (
        <button
          type="button"
          className="button button--primary"
          onClick={() => void copyValue(primaryCopy.value, primaryCopy.toastLabel)}
          aria-label={primaryCopy.ariaLabel}
          title={primaryCopy.ariaLabel}
        >
          <Copy size={16} />
          {label(primaryCopy.ariaLabel, tt('Copier'))}
        </button>
      )}
      {moreMenu}
    </>
  )

  // Fenêtre modale (création) : toutes les actions dans le pied.
  const headerActions = (
    <>
      {primaryAction}
      {secondaryActions}
    </>
  )

  return (
    <>
      <DialogSurface
        panel={presentation === 'panel'}
        title={title}
        subtitle={subtitle}
        icon={headerIcon}
        favorite={favoriteButton}
        onClose={onClose}
        actions={headerActions}
        primary={primaryAction}
        secondary={secondaryActions}
        footer={headerActions}
      >
        <div className="item-dialog">
          {editing ? (
            <>
              {!current && (
                <div
                  ref={typePickerRef}
                  className="type-picker"
                  role="radiogroup"
                  aria-label={tt('Type d’élément')}
                  onKeyDown={onTypesKeyDown}
                >
                  {visibleTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={draft.type === type}
                      tabIndex={draft.type === type ? 0 : -1}
                      className={`type-picker__item ${draft.type === type ? 'is-active' : ''}`}
                      title={itemTypeLabel(type)}
                      onClick={() => switchType(type)}
                    >
                      <span className={`item-icon item-icon--${type}`}>
                        <ItemIcon type={type} size={17} />
                      </span>
                      <span className="type-picker__label">
                        {itemTypeLabel(type)}
                      </span>
                    </button>
                  ))}
                  {hiddenTypes.length > 0 && (
                    <Menu
                      label={tt('Plus de types d’éléments')}
                      trigger={<MoreHorizontal size={18} />}
                      triggerClassName="type-picker__item type-picker__more"
                      panelClassName="type-picker__menu"
                    >
                      {hiddenTypes.map((type) => (
                        <button
                          key={type}
                          type="button"
                          role="menuitemradio"
                          aria-checked={draft.type === type}
                          className="menu__item"
                          onClick={() => switchType(type)}
                        >
                          <span className={`item-icon item-icon--${type}`}>
                            <ItemIcon type={type} size={16} />
                          </span>
                          {itemTypeLabel(type)}
                        </button>
                      ))}
                    </Menu>
                  )}
                </div>
              )}

              {draft.type !== 'login' && (
              <div className="form-grid">
                {titleField}

                {vaultField}

                {tagsField}

                {draft.type !== 'card' && (
                  <div className="field field--full">
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.expiresAt)}
                        onChange={(event) => toggleExpiryReminder(event.target.checked)}
                      />
                      <span>{tt("Rappel d’échéance")}</span>
                    </label>
                    {draft.expiresAt && (
                      <input
                        className="input"
                        type="date"
                        value={draft.expiresAt}
                        onChange={(event) => patch({ expiresAt: event.target.value })}
                        aria-label={tt("Date du rappel d’échéance")}
                      />
                    )}
                    <span className="field__hint">
                      {tt(
                        'Optionnel. Un rappel apparaît soixante jours avant cette date.',
                      )}
                    </span>
                  </div>
                )}
              </div>
              )}

              {draft.type === 'login' && (
                <div className="form-grid">
                  <SiteUrlsField
                    urls={draft.urls ?? ['']}
                    onChange={handleLoginUrls}
                  />
                  {titleField}
                  <label className="field field--full">
                    <span className="field__label">{tt("Identifiant")}</span>
                    <input
                      className="input"
                      value={draft.username}
                      onChange={(event) => patch({ username: event.target.value })}
                      autoComplete="off"
                      placeholder={tt('email ou nom d’utilisateur')}
                      maxLength={500}
                    />
                  </label>

                  <label className="field field--full">
                    <span className="field__label">{tt("Mot de passe")}</span>
                    <span className="input-group">
                      <input
                        ref={passwordInputRef}
                        className="input input--mono"
                        type={showPassword ? 'text' : 'password'}
                        value={draft.password}
                        onChange={(event) => patch({ password: event.target.value })}
                        autoComplete="new-password"
                        placeholder={tt('Saisissez votre mot de passe')}
                      />
                      <button
                        type="button"
                        className="input-group__action"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={
                          showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                        }
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                      <button
                        type="button"
                        className="input-group__action"
                        onClick={() => setGeneratorTarget('item')}
                        aria-label={tt('Générer un mot de passe')}
                        title={tt('Générer un mot de passe')}
                      >
                        <Wand2 size={18} />
                      </button>
                    </span>
                  </label>

                  {/* A18 : rangée dédiée reliée au champ personnalisé
                      conventionnel « Je me connecte avec » (création ou mise
                      à jour de l’unique champ, jamais de doublon). */}
                  <label className="field field--full">
                    <span className="field__label">{tt('Je me connecte avec')}</span>
                    <input
                      className="input"
                      value={signInMethodOf(
                        draft.customFields ?? [],
                        SIGN_IN_METHOD_FIELD_MAX_LENGTH,
                      )}
                      list="sign-in-method-suggestions"
                      onChange={(event) =>
                        patch({
                          customFields: upsertSignInMethodField(
                            draft.customFields ?? [],
                            event.target.value,
                            () => randomId('f'),
                          ),
                        })
                      }
                      placeholder={tt('Passkey, mot de passe, Continuer avec Google…')}
                      maxLength={SIGN_IN_METHOD_FIELD_MAX_LENGTH}
                      autoComplete="off"
                    />
                    <datalist id="sign-in-method-suggestions">
                      {SIGN_IN_METHOD_SUGGESTIONS.map((suggestion) => (
                        <option key={suggestion} value={tt(suggestion)} />
                      ))}
                    </datalist>
                    <span className="field__hint">
                      {tt(
                        'Affiché dans le menu et la popup de l’extension, sans jamais bloquer la saisie.',
                      )}
                    </span>
                  </label>

                  {showPasswordSuggestion && (
                    <div className="field field--full password-suggestion">
                      <span className="field__hint">
                        {tt(
                          'Suggestion — mot de passe fort à utiliser seulement si le site vous en demande un nouveau (le champ ci-dessus reste vide) :',
                        )}
                      </span>
                      <span className="input-group">
                        <input
                          className="input input--mono"
                          type={showSuggestion ? 'text' : 'password'}
                          readOnly
                          value={suggestedPassword}
                          aria-label={tt('Mot de passe proposé')}
                        />
                        <button
                          type="button"
                          className="button button--secondary button--sm"
                          onClick={() => setShowSuggestion((value) => !value)}
                          aria-label={tt(
                            showSuggestion
                              ? 'Masquer le mot de passe'
                              : 'Afficher le mot de passe',
                          )}
                        >
                          {showSuggestion ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                        <button
                          type="button"
                          className="button button--secondary button--sm"
                          onClick={() => void applyPasswordSuggestion()}
                        >
                          {tt('Utiliser')}
                        </button>
                      </span>
                    </div>
                  )}

                  {vaults.length > 1 ? vaultField : null}

                  <button
                    type="button"
                    className="link-button item-dialog__more-toggle field--full"
                    aria-expanded={moreOptionsOpen}
                    onClick={() => setMoreOptionsOpen((value) => !value)}
                  >
                    <ChevronDown size={16} aria-hidden="true" />
                    <span>{tt('Plus d’options')}</span>
                  </button>

                  {moreOptionsOpen && vaults.length <= 1 ? vaultField : null}
                  {moreOptionsOpen ? tagsField : null}
                  {moreOptionsOpen && (
                    <>
                  <div className="field field--full">
                    <div className="expiry-reminder">
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.expiresAt)}
                          onChange={(event) =>
                            toggleExpiryReminder(event.target.checked)
                          }
                        />
                        <span>{tt("Rappel d’échéance")}</span>
                      </label>
                      {draft.expiresAt && (
                        <input
                          className="input expiry-reminder__date"
                          type="date"
                          value={draft.expiresAt}
                          onChange={(event) => patch({ expiresAt: event.target.value })}
                          aria-label={tt("Date du rappel d’échéance")}
                        />
                      )}
                    </div>
                    <span className="field__hint">
                      {tt(
                        'Cochez pour être rappelé de changer ce mot de passe. Le rappel apparaît soixante jours avant la date choisie.',
                      )}
                    </span>
                  </div>

                  <label className="field field--full">
                    <span className="field__label">{tt('Clé TOTP (2FA)')}</span>
                    <input
                      className="input input--mono"
                      value={
                        totpTyped && totpTyped.uri === draft.totp
                          ? totpTyped.text
                          : totpInputValue(draft.totp)
                      }
                      onChange={(event) => {
                        const text = event.target.value
                        const uri = normalizeTotpUri(text, draft.title, draft.username)
                        setTotpTyped({ text, uri })
                        patch({ totp: uri })
                      }}
                      placeholder="JBSW Y3DP EHPK 3PXP"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {draft.totp.trim() && !isTotpUri(draft.totp) ? (
                      <span className="field__hint field__hint--error">
                        {tt(
                          'Clé invalide : lettres A à Z et chiffres 2 à 7 (au moins 8 caractères), ou lien otpauth://.',
                        )}
                      </span>
                    ) : (
                      <span className="field__hint">
                        {tt(
                          'Saisissez la clé affichée par le site lors de l’activation de la 2FA (souvent sous le QR code). Un lien otpauth:// fonctionne aussi.',
                        )}
                      </span>
                    )}
                    {isTotpUri(draft.totp) && <TotpCode uri={draft.totp} compact />}
                  </label>

                  <label className="field field--full">
                    <span className="field__label">
                      {tt('Séquence de saisie automatique')}
                    </span>
                    <input
                      ref={autotypeInputRef}
                      className="input input--mono"
                      value={draft.autotypeSequence ?? ''}
                      onChange={(event) =>
                        patch({ autotypeSequence: event.target.value })
                      }
                      placeholder={DEFAULT_AUTOTYPE_SEQUENCE}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={4000}
                    />
                    {autotypeIssue ? (
                      <span className="field__hint field__hint--error">
                        {autotypeIssueText(autotypeIssue, tt)}
                      </span>
                    ) : (
                      <span className="field__hint">
                        {tt(
                          'Laissez vide pour utiliser la séquence par défaut. Jetons : {USERNAME}, {PASSWORD}, {TOTP}, {TAB}, {ENTER}, {SPACE}, {BACKSPACE}, {ESC}, {DELAY 500} et {{ / }} pour des accolades littérales.',
                        )}
                      </span>
                    )}
                  </label>
                    </>
                  )}
                </div>
              )}

              {draft.type === 'card' && (
                <div className="form-grid">
                  <label className="field field--full">
                    <span className="field__label">{tt("Titulaire")}</span>
                    <input
                      className="input"
                      value={draft.cardholder}
                      onChange={(event) => patch({ cardholder: event.target.value })}
                      placeholder={tt('Nom sur la carte')}
                      maxLength={200}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt("Numéro de carte")}</span>
                    <input
                      className="input input--mono"
                      value={draft.number}
                      onChange={(event) =>
                        patch({
                          number: settings.autoFormat
                            ? formatCardNumberInput(event.target.value)
                            : sanitizeCardNumber(event.target.value),
                        })
                      }
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="4242 4242 4242 4242"
                      maxLength={25}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Expiration")}</span>
                    <input
                      className="input input--mono"
                      value={draft.expiry}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
                        patch({
                          expiry:
                            digits.length > 2
                              ? `${digits.slice(0, 2)}/${digits.slice(2)}`
                              : digits,
                        })
                      }}
                      placeholder="MM/AA"
                      inputMode="numeric"
                      maxLength={5}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("CVC")}</span>
                    <input
                      className="input input--mono"
                      value={draft.cvc}
                      onChange={(event) =>
                        patch({ cvc: event.target.value.replace(/\D/g, '').slice(0, 4) })
                      }
                      placeholder="123"
                      inputMode="numeric"
                      maxLength={4}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Code PIN")}</span>
                    <input
                      className="input input--mono"
                      value={draft.pin}
                      onChange={(event) =>
                        patch({ pin: event.target.value.replace(/\D/g, '').slice(0, 6) })
                      }
                      placeholder={tt('Optionnel')}
                      inputMode="numeric"
                      maxLength={6}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Réseau / type")}</span>
                    <input
                      className="input"
                      value={draft.brand}
                      onChange={(event) => patch({ brand: event.target.value })}
                      placeholder="Visa, Mastercard…"
                      maxLength={40}
                    />
                  </label>
                </div>
              )}

              {draft.type === 'identity' && (
                <div className="form-grid">
                  <label className="field">
                    <span className="field__label">{tt("Prénom")}</span>
                    <input
                      className="input"
                      value={draft.firstName}
                      onChange={(event) => patch({ firstName: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Nom")}</span>
                    <input
                      className="input"
                      value={draft.lastName}
                      onChange={(event) => patch({ lastName: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("E-mail")}</span>
                    <input
                      className="input"
                      type="email"
                      value={draft.email}
                      onChange={(event) => patch({ email: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Téléphone")}</span>
                    <input
                      className="input"
                      value={draft.phone}
                      onChange={(event) =>
                        patch({
                          phone: settings.autoFormat
                            ? formatPhoneInput(event.target.value)
                            : event.target.value,
                        })
                      }
                      maxLength={100}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt("Adresse")}</span>
                    <input
                      className="input"
                      value={draft.address}
                      onChange={(event) => patch({ address: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Ville")}</span>
                    <input
                      className="input"
                      value={draft.city}
                      onChange={(event) => patch({ city: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Code postal")}</span>
                    <input
                      className="input"
                      value={draft.postalCode}
                      onChange={(event) => patch({ postalCode: event.target.value })}
                      maxLength={40}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Pays")}</span>
                    <input
                      className="input"
                      value={draft.country}
                      onChange={(event) => patch({ country: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Date de naissance")}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.birthDate}
                      onChange={(event) => patch({ birthDate: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Expiration du passeport")}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.passportExpiry}
                      onChange={(event) => patch({ passportExpiry: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Expiration de la carte d’identité")}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.idCardExpiry}
                      onChange={(event) => patch({ idCardExpiry: event.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt("Expiration du permis de conduire")}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.licenseExpiry}
                      onChange={(event) => patch({ licenseExpiry: event.target.value })}
                    />
                  </label>
                </div>
              )}

              {draft.type === 'bank-account' && (
                <div className="form-grid">
                  <div className="field field--full">
                    <span className="field__label">
                      {tt('Identifiants de connexion (facultatif)')}
                    </span>
                    <span className="field__hint">
                      {tt(
                        'Renseignez l’identifiant et le mot de passe du site bancaire ou du portail de la carte, ainsi que ses adresses.',
                      )}
                    </span>
                  </div>
                  <label className="field field--full">
                    <span className="field__label">{tt('Identifiant')}</span>
                    <input
                      className="input"
                      value={draft.username ?? ''}
                      onChange={(event) => patch({ username: event.target.value })}
                      autoComplete="off"
                      placeholder={tt('email ou nom d’utilisateur')}
                      maxLength={500}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt('Mot de passe')}</span>
                    <span className="input-group">
                      <input
                        className="input input--mono"
                        type={showPassword ? 'text' : 'password'}
                        value={draft.password ?? ''}
                        onChange={(event) => patch({ password: event.target.value })}
                        autoComplete="new-password"
                        placeholder={tt('Saisissez votre mot de passe')}
                      />
                      <button
                        type="button"
                        className="input-group__action"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={
                          showPassword
                            ? 'Masquer le mot de passe'
                            : 'Afficher le mot de passe'
                        }
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                      <button
                        type="button"
                        className="input-group__action"
                        onClick={() => setGeneratorTarget('item')}
                        aria-label={tt('Générer un mot de passe')}
                        title={tt('Générer un mot de passe')}
                      >
                        <Wand2 size={18} />
                      </button>
                    </span>
                  </label>
                  <SiteUrlsField
                    urls={draft.urls ?? ['']}
                    onChange={(urls) => patch({ urls })}
                  />
                  <label className="field">
                    <span className="field__label">{tt('Titulaire du compte')}</span>
                    <input
                      className="input"
                      value={draft.accountHolder}
                      onChange={(event) => patch({ accountHolder: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Banque')}</span>
                    <input
                      className="input"
                      value={draft.bankName}
                      onChange={(event) => patch({ bankName: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt('IBAN')}</span>
                    <input
                      className="input input--mono"
                      value={draft.iban}
                      onChange={(event) =>
                        patch({
                          iban: settings.autoFormat
                            ? formatIbanInput(event.target.value)
                            : event.target.value,
                        })
                      }
                      placeholder={tt('FR76 3000 6000 0112 3456 7890 189')}
                      maxLength={64}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('BIC / SWIFT')}</span>
                    <input
                      className="input input--mono"
                      value={draft.swift}
                      onChange={(event) => patch({ swift: event.target.value })}
                      placeholder={tt('AGRIFRPP')}
                      maxLength={32}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Numéro de compte')}</span>
                    <input
                      className="input input--mono"
                      value={draft.accountNumber}
                      onChange={(event) => patch({ accountNumber: event.target.value })}
                      maxLength={64}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Routing / sort code')}</span>
                    <input
                      className="input input--mono"
                      value={draft.routingNumber}
                      onChange={(event) =>
                        patch({
                          routingNumber: settings.autoFormat
                            ? formatSortCodeInput(event.target.value)
                            : event.target.value,
                        })
                      }
                      maxLength={64}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Agence')}</span>
                    <input
                      className="input"
                      value={draft.branch}
                      onChange={(event) => patch({ branch: event.target.value })}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Devise')}</span>
                    <input
                      className="input"
                      value={draft.currency}
                      onChange={(event) => patch({ currency: event.target.value })}
                      placeholder={tt('EUR')}
                      maxLength={8}
                    />
                  </label>

                  <div className="field field--full">
                    <span className="field__label">
                      {tt('Carte bancaire associée')}
                    </span>
                    <span className="field__hint">
                      {tt(
                        'Facultatif. Renseignez la carte qui accompagne ce compte.',
                      )}
                    </span>
                  </div>
                  <label className="field">
                    <span className="field__label">{tt('Titulaire de la carte')}</span>
                    <input
                      className="input"
                      value={draft.cardholder}
                      onChange={(event) => patch({ cardholder: event.target.value })}
                      placeholder={tt('Nom sur la carte')}
                      maxLength={200}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Réseau / type')}</span>
                    <input
                      className="input"
                      value={draft.cardBrand}
                      onChange={(event) => patch({ cardBrand: event.target.value })}
                      placeholder="Visa, Mastercard…"
                      maxLength={40}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt('Numéro de carte')}</span>
                    <input
                      className="input input--mono"
                      value={draft.cardNumber}
                      onChange={(event) =>
                        patch({
                          cardNumber: settings.autoFormat
                            ? formatCardNumberInput(event.target.value)
                            : sanitizeCardNumber(event.target.value),
                        })
                      }
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="4242 4242 4242 4242"
                      maxLength={25}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Expiration')}</span>
                    <input
                      className="input input--mono"
                      value={draft.cardExpiry}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
                        patch({
                          cardExpiry:
                            digits.length > 2
                              ? `${digits.slice(0, 2)}/${digits.slice(2)}`
                              : digits,
                        })
                      }}
                      placeholder="MM/AA"
                      inputMode="numeric"
                      maxLength={5}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('CVC')}</span>
                    <input
                      className="input input--mono"
                      value={draft.cardCvc}
                      onChange={(event) =>
                        patch({
                          cardCvc: event.target.value.replace(/\D/g, '').slice(0, 4),
                        })
                      }
                      placeholder="123"
                      inputMode="numeric"
                      maxLength={4}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Code PIN')}</span>
                    <input
                      className="input input--mono"
                      value={draft.cardPin}
                      onChange={(event) =>
                        patch({
                          cardPin: event.target.value.replace(/\D/g, '').slice(0, 6),
                        })
                      }
                      placeholder={tt('Optionnel')}
                      inputMode="numeric"
                      maxLength={6}
                    />
                  </label>
                </div>
              )}

              {draft.type === 'ssh-key' && (
                <div className="form-grid">
                  <label className="field field--full">
                    <span className="field__label">{tt('Clé privée')}</span>
                    <textarea
                      className="input input--mono"
                      rows={6}
                      value={draft.privateKey}
                      onChange={(event) => patch({ privateKey: event.target.value })}
                      placeholder={tt('-----BEGIN OPENSSH PRIVATE KEY-----')}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt('Clé publique')}</span>
                    <textarea
                      className="input input--mono"
                      rows={3}
                      value={draft.publicKey}
                      onChange={(event) => patch({ publicKey: event.target.value })}
                      placeholder={tt('ssh-ed25519 AAAA…')}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Empreinte')}</span>
                    <input
                      className="input input--mono"
                      value={draft.fingerprint}
                      onChange={(event) => patch({ fingerprint: event.target.value })}
                      placeholder={tt('SHA256:…')}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Commentaire')}</span>
                    <input
                      className="input"
                      value={draft.comment}
                      onChange={(event) => patch({ comment: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                </div>
              )}

              {draft.type === 'wifi' && (
                <div className="form-grid">
                  <label className="field field--full">
                    <span className="field__label">{tt('SSID')}</span>
                    <input
                      className="input"
                      value={draft.ssid}
                      onChange={(event) => patch({ ssid: event.target.value })}
                      maxLength={100}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Mot de passe')}</span>
                    <input
                      className="input"
                      type="password"
                      value={draft.password}
                      onChange={(event) => patch({ password: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Sécurité')}</span>
                    <select
                      className="input"
                      value={draft.security}
                      onChange={(event) =>
                        patch({ security: event.target.value as WifiSecurity })
                      }
                    >
                      {WIFI_SECURITY.map((security) => (
                        <option key={security} value={security}>
                          {security === 'WPA'
                            ? tt('WPA/WPA2/WPA3')
                            : security === 'WEP'
                              ? tt('WEP')
                              : tt('Sans mot de passe')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="checkbox field--full">
                    <input
                      type="checkbox"
                      checked={draft.hidden}
                      onChange={(event) => patch({ hidden: event.target.checked })}
                    />
                    <span>{tt('Réseau masqué')}</span>
                  </label>
                </div>
              )}

              {draft.type === 'api-credential' && (
                <div className="form-grid">
                  <label className="field field--full">
                    <span className="field__label">{tt('Identifiant de clé')}</span>
                    <input
                      className="input input--mono"
                      value={draft.keyId}
                      onChange={(event) => patch({ keyId: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt('Secret')}</span>
                    <input
                      className="input input--mono"
                      type="password"
                      value={draft.secret}
                      onChange={(event) => patch({ secret: event.target.value })}
                      maxLength={10_000}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Environnement')}</span>
                    <input
                      className="input"
                      value={draft.environment}
                      onChange={(event) => patch({ environment: event.target.value })}
                      maxLength={100}
                      placeholder={tt('Production')}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Point de terminaison')}</span>
                    <input
                      className="input input--mono"
                      value={draft.endpoint}
                      onChange={(event) => patch({ endpoint: event.target.value })}
                      maxLength={2_000}
                      placeholder={tt('https://api.exemple.fr')}
                    />
                  </label>
                </div>
              )}

              {draft.type === 'software-license' && (
                <div className="form-grid">
                  <label className="field field--full">
                    <span className="field__label">{tt('Clé de licence')}</span>
                    <textarea
                      className="input input--mono"
                      rows={3}
                      value={draft.licenseKey}
                      onChange={(event) => patch({ licenseKey: event.target.value })}
                      maxLength={10_000}
                      placeholder={tt('XXXX-XXXX-XXXX-XXXX')}
                      spellCheck={false}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Licencié à')}</span>
                    <input
                      className="input"
                      value={draft.licensedTo}
                      onChange={(event) => patch({ licensedTo: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Version')}</span>
                    <input
                      className="input"
                      value={draft.version}
                      onChange={(event) => patch({ version: event.target.value })}
                      maxLength={100}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Site web')}</span>
                    <input
                      className="input input--mono"
                      value={draft.website}
                      onChange={(event) => patch({ website: event.target.value })}
                      maxLength={2_000}
                      placeholder={tt('https://exemple.fr')}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Date d’achat')}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.purchaseDate}
                      onChange={(event) => patch({ purchaseDate: event.target.value })}
                    />
                  </label>
                </div>
              )}

              {draft.type === 'recovery-codes' && (
                <>
                  <div className="form-grid">
                    <label className="field field--full">
                      <span className="field__label">
                        {tt('Coller des codes de secours')}
                      </span>
                      <textarea
                        className="input textarea input--mono"
                        value={recoveryImport}
                        onChange={(event) => setRecoveryImport(event.target.value)}
                        rows={4}
                        placeholder={tt('Un code par ligne ou séparés par des espaces')}
                        maxLength={20_000}
                      />
                      <span className="field__hint">
                        {tt(
                          'Les puces, numéros de liste et doublons sont ignorés. Les codes restent chiffrés dans le coffre.',
                        )}
                      </span>
                    </label>
                  </div>
                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => importRecoveryCodes(false)}
                      disabled={!recoveryImport.trim()}
                    >
                      <Download size={16} />
                      {tt('Ajouter les codes')}
                    </button>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => importRecoveryCodes(true)}
                      disabled={!recoveryImport.trim()}
                    >
                      <RotateCcw size={16} />
                      {tt('Remplacer la liste')}
                    </button>
                  </div>

                  <div className="recovery-code-list">
                    {draft.codes.length === 0 ? (
                      <p className="settings-copy">
                        {tt('Aucun code pour le moment.')}
                      </p>
                    ) : (
                      draft.codes.map((entry) => (
                        <div key={entry.id} className="recovery-code-row">
                          <input
                            className="input input--mono"
                            value={entry.code}
                            onChange={(event) =>
                              patch({
                                codes: draft.codes.map((candidate) =>
                                  candidate.id === entry.id
                                    ? { ...candidate, code: event.target.value }
                                    : candidate,
                                ),
                              })
                            }
                            maxLength={200}
                            aria-label={tt('Code de secours')}
                          />
                          <label className="checkbox">
                            <input
                              type="checkbox"
                              checked={Boolean(entry.usedAt)}
                              onChange={(event) =>
                                patch({
                                  codes: draft.codes.map((candidate) =>
                                    candidate.id === entry.id
                                      ? {
                                          ...candidate,
                                          usedAt: event.target.checked
                                            ? new Date().toISOString()
                                            : null,
                                        }
                                      : candidate,
                                  ),
                                })
                              }
                            />
                            <span>{tt('Utilisé')}</span>
                          </label>
                          <button
                            type="button"
                            className="icon-button icon-button--sm"
                            aria-label={tt('Supprimer ce code')}
                            onClick={() =>
                              patch({
                                codes: draft.codes.filter(
                                  (candidate) => candidate.id !== entry.id,
                                ),
                              })
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  {draft.codes.length < MAX_RECOVERY_CODES && (
                    <div className="settings-actions settings-actions--start">
                      <button
                        type="button"
                        className="button button--ghost"
                        onClick={() =>
                          patch({
                            codes: [
                              ...draft.codes,
                              { id: randomId('rc'), code: '', usedAt: null },
                            ],
                          })
                        }
                      >
                        <Plus size={16} />
                        {tt('Ajouter un code')}
                      </button>
                    </div>
                  )}
                </>
              )}

              {draft.type === 'document' && (
                <div className="form-grid">
                  <label className="field">
                    <span className="field__label">{tt('Type de document')}</span>
                    <select
                      className="input"
                      value={draft.documentKind}
                      onChange={(event) =>
                        patch({ documentKind: event.target.value as DocumentKind })
                      }
                    >
                      {DOCUMENT_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {kind === 'identity'
                            ? tt('Identité')
                            : kind === 'contract'
                              ? tt('Contrat')
                              : kind === 'invoice'
                                ? tt('Facture')
                                : kind === 'certificate'
                                  ? tt('Certificat')
                                  : tt('Autre')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Émetteur')}</span>
                    <input
                      className="input"
                      value={draft.issuer}
                      onChange={(event) => patch({ issuer: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Numéro du document')}</span>
                    <input
                      className="input input--mono"
                      value={draft.documentNumber}
                      onChange={(event) => patch({ documentNumber: event.target.value })}
                      maxLength={500}
                    />
                  </label>
                  <label className="field">
                    <span className="field__label">{tt('Date d’émission')}</span>
                    <input
                      className="input"
                      type="date"
                      value={draft.issuedAt}
                      onChange={(event) => patch({ issuedAt: event.target.value })}
                    />
                  </label>
                </div>
              )}

              {(draft.type !== 'login' || moreOptionsOpen) && (
                <div className="more-options" id="item-more-options">
              <label className="field">
                <span className="field__label">{tt("Notes")}</span>
                <textarea
                  className="input textarea"
                  value={draft.notes}
                  onChange={(event) => patch({ notes: event.target.value })}
                  rows={4}
                  placeholder={tt('Informations complémentaires…')}
                  maxLength={100_000}
                />
              </label>

              <div className="custom-fields">
                <div className="custom-fields__head">
                  <span className="field__label">{tt("Champs personnalisés")}</span>
                  <div className="custom-fields__actions">
                    <select
                      className="input custom-fields__preset"
                      value=""
                      aria-label={tt('Ajouter un champ prédéfini')}
                      disabled={
                        (draft.customFields ?? []).length >= MAX_CUSTOM_FIELDS
                      }
                      onChange={(event) => {
                        const preset = UNIQUE_CUSTOM_FIELD_PRESETS.find(
                          (entry) => entry.label === event.target.value,
                        )
                        if (preset) addCustomField(preset)
                        event.target.value = ''
                      }}
                    >
                      <option value="">{tt('Champ prédéfini…')}</option>
                      {CUSTOM_FIELD_PRESET_GROUPS.map((group) => (
                        <optgroup key={group.group} label={group.group}>
                          {group.presets.map((preset) => (
                            <option key={preset.label} value={preset.label}>
                              {preset.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => addCustomField()}
                      disabled={
                        (draft.customFields ?? []).length >= MAX_CUSTOM_FIELDS
                      }
                    >
                      <Plus size={14} />
                      Ajouter un champ
                    </button>
                  </div>
                </div>
                {(draft.customFields ?? []).length === 0 ? (
                  <p className="field__hint">
                    Stockez un identifiant secondaire, une clé API ou toute autre
                    information utile.
                  </p>
                ) : (
                  <div className="custom-fields__list">
                    {(draft.customFields ?? []).map((field, fieldIndex) => (
                      <div
                        className={cx(
                          'custom-field',
                          dragFieldId === field.id && 'is-dragging',
                          dropFieldId === field.id &&
                            dragFieldId !== field.id &&
                            'is-drop-target',
                        )}
                        key={field.id}
                        onDragOver={(event) => {
                          if (!dragFieldId) return
                          event.preventDefault()
                          event.dataTransfer.dropEffect = 'move'
                          if (dropFieldId !== field.id) setDropFieldId(field.id)
                        }}
                        onDrop={(event) => {
                          if (!dragFieldId) return
                          event.preventDefault()
                          moveCustomField(dragFieldId, fieldIndex)
                          setDragFieldId(null)
                          setDropFieldId(null)
                        }}
                      >
                        <input
                          className="input"
                          value={field.label}
                          list={`custom-field-presets-${field.id}`}
                          onChange={(event) =>
                            updateCustomField(field.id, { label: event.target.value })
                          }
                          placeholder={tt('Nom du champ')}
                          maxLength={80}
                          aria-label={tt('Nom du champ personnalisé')}
                        />
                        <datalist id={`custom-field-presets-${field.id}`}>
                          {UNIQUE_CUSTOM_FIELD_PRESETS.map((preset) => (
                            <option key={preset.label} value={preset.label} />
                          ))}
                        </datalist>
                        <select
                          className="input"
                          value={field.type}
                          onChange={(event) =>
                            updateCustomField(field.id, {
                              type: event.target.value as CustomFieldType,
                            })
                          }
                          aria-label={tt('Type du champ personnalisé')}
                        >
                          {CUSTOM_FIELD_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {tt(CUSTOM_FIELD_TYPE_LABELS[type])}
                            </option>
                          ))}
                        </select>
                        <CustomFieldInput
                          field={field}
                          onChange={(value) => updateCustomField(field.id, { value })}
                          onGeneratePassword={
                            field.type === 'password'
                              ? () =>
                                  setGeneratorTarget({ fieldId: field.id })
                              : undefined
                          }
                        />
                        <div className="custom-field__tools">
                          {(draft.customFields ?? []).length > 1 && (
                            <button
                              type="button"
                              className="icon-button icon-button--sm custom-field__grip"
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = 'move'
                                event.dataTransfer.setData('text/plain', field.id)
                                const row = event.currentTarget.closest('.custom-field')
                                if (row) event.dataTransfer.setDragImage(row, 12, 12)
                                setDragFieldId(field.id)
                              }}
                              onDragEnd={() => {
                                setDragFieldId(null)
                                setDropFieldId(null)
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'ArrowUp') {
                                  event.preventDefault()
                                  moveCustomField(field.id, fieldIndex - 1)
                                } else if (event.key === 'ArrowDown') {
                                  event.preventDefault()
                                  moveCustomField(field.id, fieldIndex + 1)
                                }
                              }}
                              aria-label={`${tt('Déplacer le champ')} ${field.label || tt('sans nom')}`}
                              title={tt('Glisser pour déplacer (ou flèches haut et bas)')}
                            >
                              <GripVertical size={15} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-button icon-button--sm"
                            onClick={() => deleteCustomField(field.id)}
                            aria-label={`Supprimer le champ ${field.label || 'sans nom'}`}
                          >
                            <X size={15} />
                          </button>
                        </div>
                        <div className="custom-field__reminder">
                          <label className="checkbox">
                            <input
                              type="checkbox"
                              checked={Boolean(field.expiresAt)}
                              onChange={(event) =>
                                toggleCustomFieldExpiry(
                                  field.id,
                                  event.target.checked,
                                )
                              }
                              aria-label={`${tt('Rappel d’échéance')} — ${field.label || tt('sans nom')}`}
                            />
                            <span>{tt("Rappel d’échéance")}</span>
                          </label>
                          {field.expiresAt && (
                            <input
                              className="input expiry-reminder__date"
                              type="date"
                              value={field.expiresAt}
                              onChange={(event) =>
                                updateCustomField(field.id, {
                                  expiresAt: event.target.value,
                                })
                              }
                              aria-label={`${tt("Date du rappel d’échéance")} — ${field.label || tt('sans nom')}`}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="related-items">
                <div className="related-items__head">
                  <span className="field__label">{tt('Éléments associés')}</span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => openRelatedPicker('draft')}
                  >
                    <Link2 size={14} />
                    {tt('Associer un élément')}
                  </button>
                </div>
                <span className="field__hint">
                  {tt(
                    'Reliez un compte mail, une identité ou un autre compte utilisé avec cet élément. Les associations apparaissent sur les deux fiches.',
                  )}
                </span>
                {(draft.relatedIds ?? []).length > 0 && (
                  <div className="related-items__list">
                    {(draft.relatedIds ?? []).map((id) => {
                      const linked = items.find(
                        (candidate) => candidate.id === id && !candidate.deletedAt,
                      )
                      if (!linked) return null
                      return (
                        <span className="related-chip" key={id}>
                          <span className={`item-icon item-icon--${linked.type}`}>
                            <ItemIcon type={linked.type} item={linked} size={14} />
                          </span>
                          <span className="related-chip__title">{linked.title}</span>
                          <button
                            type="button"
                            className="icon-button icon-button--sm related-chip__remove"
                            onClick={() => toggleRelated(id)}
                            aria-label={`${tt('Retirer l’association')} — ${linked.title}`}
                            title={tt('Retirer l’association')}
                          >
                            <X size={14} />
                          </button>
                        </span>
                      )
                    })}
                  </div>
                )}
              </div>

              <AttachmentsSection
                attachments={draft.attachments}
                busy={attachmentBusy}
                error={attachmentError}
                canAdd={Boolean(current)}
                hint={
                  current
                    ? undefined
                    : 'Enregistrez d’abord l’élément pour pouvoir y ajouter une pièce jointe.'
                }
                onAdd={uploadAttachments}
                onAddLarge={isTauriRuntime() ? uploadLargeAttachment : undefined}
                onPreview={previewAttachment}
                onDownload={saveAttachment}
                onDelete={setAttachmentToDelete}
              />

              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={draft.favorite}
                  onChange={(event) => patch({ favorite: event.target.checked })}
                />
                <span>{tt("Marquer comme favori")}</span>
              </label>
                </div>
              )}

              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
            </>
          ) : current ? (
            <>
              {trashed && current.deletedAt && (
                <div className="trash-banner" role="status">
                  <Trash2 size={17} />
                  <div>
                    <strong>
                      Dans la corbeille depuis le {formatDateTime(current.deletedAt)}
                    </strong>
                    <span>
                      Cet élément reste chiffré. Vous pouvez le restaurer à tout
                      moment
                      {settings.trashRetentionDays > 0
                        ? ` ; il sera purgé automatiquement après ${settings.trashRetentionDays} jours.`
                        : '.'}
                    </span>
                  </div>
                </div>
              )}
              <ItemDetails
                item={current}
                vaultName={vault?.name ?? 'Coffre'}
                revealed={revealed}
                toggleReveal={toggleReveal}
                copyValue={copyValue}
                copied={copied}
                facts={facts}
                breachCheck={settings.breachCheck}
                onToggleFavorite={() => void toggleFavorite()}
                readOnly={trashed || vault?.role === 'read'}
                vaultReadOnly={vault?.role === 'read'}
                issue={issue}
                hasPasskeyForItem={hasPasskeyForItem}
                passkeyAssociation={passkeyAssociation}
                relatedItems={relatedItems}
                onAssociate={() => openRelatedPicker('detail')}
                canAssociate={!trashed && vault?.role !== 'read'}
                onGeneratePassword={() => setGeneratorTarget('item')}
                onChangePassword={() => setShowPasswordChange(true)}
                onEditItem={startEditing}
                onOpenItem={onOpenItem}
                attachmentBusy={attachmentBusy}
                attachmentError={attachmentError}
                onAddAttachment={uploadAttachments}
                onDownloadAttachment={saveAttachment}
                onDeleteAttachment={setAttachmentToDelete}
                onCopyRecoveryCode={copyRecoveryCode}
                onToggleRecoveryCode={toggleRecoveryCode}
                onPreviewAttachment={previewAttachment}
                onUsed={onUsed}
              />
            </>
          ) : null}
        </div>
      </DialogSurface>


      {generatorTarget && (
        <GeneratorDialog
          onClose={() => setGeneratorTarget(null)}
          onUse={(value) => {
            if (generatorTarget === 'item') {
              void applyGeneratedPassword(value)
              return
            }
            updateCustomField(generatorTarget.fieldId, { value })
          }}
          url={
            draft.type === 'login' || draft.type === 'bank-account'
              ? draft.urls?.[0]
              : undefined
          }
          onRecord={recordGeneratedPassword}
        />
      )}

      {relatedPickerMode && (
        <RelatedItemPicker
          items={items}
          selectedIds={
            relatedPickerMode === 'detail'
              ? relatedDetailIds
              : draft.relatedIds ?? []
          }
          excludeId={current?.id ?? draft.id}
          onToggle={toggleRelated}
          onClose={() => void closeRelatedPicker()}
        />
      )}

      {showPasswordChange && current?.type === 'login' && (
        <PasswordChangeDialog
          item={current}
          onClose={() => setShowPasswordChange(false)}
          onSaved={(updated) => {
            setCurrent(updated)
            setDraft({ ...updated })
            setShowPasswordChange(false)
            onSaved?.(updated)
          }}
        />
      )}

      {showDelete && current && (
        <ConfirmDialog
          title={tt('Déplacer vers la corbeille ?')}
          description={`« ${current.title} » sera déplacé dans la corbeille. Vous pourrez le restaurer à tout moment${
            settings.trashRetentionDays > 0
              ? ` pendant ${settings.trashRetentionDays} jours`
              : ''
          }.`}
          confirmLabel={tt('Mettre à la corbeille')}
          onClose={() => setShowDelete(false)}
          onConfirm={deleteCurrent}
        />
      )}

      {showPermanentDelete && current && (
        <ConfirmDialog
          title={tt('Supprimer définitivement ?')}
          description={`« ${current.title} », ses pièces jointes et son historique seront définitivement effacés. Cette action est irréversible.`}
          confirmLabel={tt('Supprimer définitivement')}
          requireText="SUPPRIMER"
          onClose={() => setShowPermanentDelete(false)}
          onConfirm={deleteForever}
        />
      )}

      {showHistory && current && (
        <HistoryDialog
          item={current}
          onClose={() => setShowHistory(false)}
          onRestored={(restored) => {
            setCurrent(restored)
            setDraft({ ...restored })
            setTagsInput(restored.tags.join(', '))
          }}
        />
      )}

      {showShare && current && (
        <ShareItemDialog item={current} onClose={() => setShowShare(false)} />
      )}
      {showAutoType && current?.type === 'login' && (
        <AutoTypeDialog item={current} onClose={() => setShowAutoType(false)} />
      )}
      {preview && (
        <Modal
          title={preview.name}
          description={`${formatBytes(preview.size)} · ${preview.mime} — ${tt(
            'Aperçu en mémoire, sans écriture en clair sur le disque.',
          )}`}
          size="xl"
          fullscreen
          onClose={closePreview}
          footer={
            <div className="modal__footer-actions">
              <button
                type="button"
                className="button button--secondary"
                onClick={() => void saveAttachment(preview.id)}
                disabled={attachmentBusy}
              >
                <Download size={16} />
                {tt('Télécharger')}
              </button>
            </div>
          }
        >
          {preview.kind === 'image' && preview.url ? (
            <img className="blob-preview" src={preview.url} alt={preview.name} />
          ) : preview.kind === 'pdf' && preview.url ? (
            <iframe className="blob-preview-frame" src={preview.url} title={preview.name} />
          ) : preview.kind === 'audio' && preview.url ? (
            <audio className="blob-preview-audio" controls src={preview.url}>
              {preview.name}
            </audio>
          ) : preview.kind === 'video' && preview.url ? (
            <video className="blob-preview-video" controls src={preview.url}>
              {preview.name}
            </video>
          ) : (
            <div className="blob-preview-text-wrapper">
              <pre className="blob-preview-text">{preview.text}</pre>
              {preview.truncated && (
                <p className="field__hint">
                  {tt('Aperçu tronqué aux 2 premiers Mo.')}
                </p>
              )}
            </div>
          )}
        </Modal>
      )}
      {showAlias && current?.type === 'login' && (
        <EmailAliasDialog
          item={current}
          onApply={(alias) => {
            void updateItem({
              ...current,
              emailAlias: alias,
              username: current.username || alias,
            })
              .then(() => toast(tt('Alias e-mail enregistré'), 'success'))
              .catch(() => toast(tt('Alias e-mail impossible'), 'error'))
          }}
          onClose={() => setShowAlias(false)}
        />
      )}

      {attachmentToDelete && (
        <ConfirmDialog
          title={tt('Supprimer cette pièce jointe ?')}
          description={`« ${attachmentToDelete.name} » sera définitivement supprimée de cet élément.`}
          confirmLabel={tt('Supprimer')}
          onClose={() => setAttachmentToDelete(null)}
          onConfirm={deleteAttachment}
        />
      )}

      {pendingRecoveryCode && current?.type === 'recovery-codes' && (
        <ConfirmDialog
          title={tt('Marquer ce code comme utilisé ?')}
          description={tt(
            'Le code copié sera daté et ne sera plus proposé. Vous pourrez le rétablir depuis la fiche.',
          )}
          confirmLabel={tt('Marquer utilisé')}
          tone="primary"
          onClose={() => setPendingRecoveryCode(null)}
          onConfirm={async () => {
            await updateRecoveryCodes(
              setRecoveryCodeUsed(
                current,
                pendingRecoveryCode.id,
                new Date().toISOString(),
              ).codes,
            )
            setPendingRecoveryCode(null)
          }}
        />
      )}
    </>
  )
}

interface ItemDetailsProps {
  item: VaultItem
  vaultName: string
  revealed: Set<string>
  toggleReveal: (key: string) => void
  copyValue: (
    value: string,
    label: string,
    options?: { quiet?: boolean },
  ) => Promise<void>
  copied: string | null
  facts: ItemSecurityFacts | null
  breachCheck: boolean
  onToggleFavorite: () => void
  /** Élément en corbeille : lecture seule, ni favori ni pièces jointes modifiables. */
  readOnly?: boolean
  vaultReadOnly?: boolean
  issue: ItemSecurityIssue | null
  hasPasskeyForItem: boolean
  passkeyAssociation: LoginPasskeyAssociation | null
  relatedItems: VaultItem[]
  onAssociate?: () => void
  canAssociate?: boolean
  onGeneratePassword: () => void
  onChangePassword?: () => void
  onEditItem: () => void
  onOpenItem?: (itemId: string) => void
  attachmentBusy: boolean
  attachmentError: string | null
  onAddAttachment: (files: FileList | null) => Promise<void>
  onDownloadAttachment: (attachmentId: string) => Promise<void>
  onDeleteAttachment: (attachment: AttachmentMeta) => void
  onCopyRecoveryCode: (code: RecoveryCode) => Promise<void>
  onToggleRecoveryCode: (code: RecoveryCode) => Promise<void>
  /** Ouvre l’aperçu en mémoire d’une pièce jointe. */
  onPreviewAttachment?: (attachment: AttachmentMeta) => Promise<void>
  /** Appelé après une copie depuis la fiche. */
  onUsed?: () => void
}

function ItemDetails({
  item,
  vaultName,
  revealed,
  toggleReveal,
  copyValue: copyWithToast,
  copied,
  facts,
  breachCheck,
  onToggleFavorite,
  readOnly = false,
  vaultReadOnly = false,
  issue,
  hasPasskeyForItem,
  passkeyAssociation,
  relatedItems,
  onAssociate,
  canAssociate = false,
  onGeneratePassword,
  onChangePassword,
  onEditItem,
  onOpenItem,
  attachmentBusy,
  attachmentError,
  onAddAttachment,
  onDownloadAttachment,
  onDeleteAttachment,
  onCopyRecoveryCode,
  onToggleRecoveryCode,
  onPreviewAttachment,
  onUsed,
}: ItemDetailsProps) {
  const { tt, intl } = useI18n()
  const [showWifiQr, setShowWifiQr] = useState(false)
  // Dans la fiche, la copie se confirme dans la ligne, sans notification.
  const copyValue = (value: string, label: string) =>
    copyWithToast(value, label, { quiet: true })
  const siteInfo =
    item.type === 'login'
      ? item.urls
          .map(hostFromUrl)
          .map((host) => (host ? siteSecurityForHost(host) : null))
          .find((info) => info !== null) ?? null
      : null
  const documentationUrl = siteInfo?.documentation
    ? safeUrl(siteInfo.documentation)
    : null
  const passkeyUrl =
    item.type === 'login'
      ? item.urls.map((url) => safeUrl(url)).find((url) => Boolean(url)) ?? null
      : null

  const passwordIssue =
    issue && PASSWORD_ISSUE_CATEGORIES.includes(issue.category) ? issue : null
  const otherIssue = issue && !passwordIssue ? issue : null
  const strength =
    item.type === 'login' && item.password
      ? passwordStrength(estimateEntropy(item.password))
      : null
  const issueBanner = (current: ItemSecurityIssue, inline: boolean) => {
    // U17 : « Sans 2FA » est une suggestion neutre, pas une alerte orange.
    const isNeutralSuggestion = current.category === 'no2fa'
    const BannerIcon = isNeutralSuggestion
      ? Info
      : current.category === 'weak'
        ? AlertTriangle
        : current.category === 'reused' || current.category === 'similar'
          ? Copy
          : ShieldAlert
    // Une seule action principale par bandeau ; l'autre reste secondaire.
    const generateIsPrimary =
      current.category === 'weak' ||
      current.category === 'reused' ||
      current.category === 'similar'
    const canChangePassword =
      item.type === 'login' &&
      Boolean(onChangePassword) &&
      !readOnly &&
      PASSWORD_ISSUE_CATEGORIES.includes(current.category)
    return (
      <div
        className={cx(
          'alert-banner',
          inline && 'alert-banner--inline',
          isNeutralSuggestion && 'alert-banner--neutral',
          (current.category === 'weak' || current.category === 'breached') &&
            'alert-banner--danger',
        )}
        role="status"
        title={inline ? current.description : undefined}
      >
        <BannerIcon size={17} aria-hidden="true" />
        <div className="alert-banner__body">
          <strong>{current.label}</strong>
          <p>
            {isNeutralSuggestion
              ? tt(
                  'Suggestion : ajoutez la double authentification sur ce site pour mieux protéger le compte.',
                )
              : current.description}
          </p>
        </div>
        <div className="alert-banner__actions">
          {generateIsPrimary ? (
            <button
              type="button"
              className="button button--primary button--sm"
              onClick={onGeneratePassword}
            >
              <Wand2 size={15} />
              Générer
            </button>
          ) : current.category === 'no2fa' || current.category === 'incomplete' ? (
            <button
              type="button"
              className="button button--secondary button--sm"
              onClick={onEditItem}
            >
              <Pencil size={15} />
              Compléter
            </button>
          ) : null}
          {canChangePassword && (
            <button
              type="button"
              className={`button button--sm ${
                generateIsPrimary ? 'button--secondary' : 'button--primary'
              }`}
              onClick={onChangePassword}
            >
              <KeyRound size={15} />
              {tt('Changer le mot de passe')}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="item-detail">
      <div className="item-detail__toolbar">
        <div className="item-detail__identity">
          <span className={`item-icon item-icon--${item.type} item-icon--lg`}>
            <ItemIcon type={item.type} item={item} size={22} />
          </span>
          <div>
            <span className="item-detail__type">{itemTypeLabel(item.type)}</span>
            <span className="item-detail__vault">
              {vaultName}
              {vaultReadOnly ? ` · ${tt('Lecture seule')}` : ''}
            </span>
          </div>
        </div>
        {!readOnly && (
          <button
            type="button"
            className={`icon-button ${item.favorite ? 'is-favorite' : ''}`}
            onClick={onToggleFavorite}
            aria-label={tt(
              item.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris',
            )}
            title={tt(item.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris')}
          >
            <Star size={19} fill={item.favorite ? 'currentColor' : 'none'} />
          </button>
        )}
      </div>

      {otherIssue && issueBanner(otherIssue, false)}

      {item.type === 'login' && (
        <div className="detail-list">
          <DetailRow
            label="Identifiant"
            value={item.username}
            shortcut="i"
            onCopy={() => void copyValue(item.username, 'Identifiant')}
            copied={copied === 'Identifiant'}
          />
          <SecretRow
            label="Mot de passe"
            value={item.password}
            shortcut="p"
            revealed={revealed.has('password')}
            onToggle={() => toggleReveal('password')}
            onCopy={() => void copyValue(item.password, 'Mot de passe')}
            copied={copied === 'Mot de passe'}
          />
          {(strength || passwordIssue) && (
            <div className="detail-health">
              {/* U17 : la faiblesse est dite une fois, par le bandeau sous le
                  mot de passe ; la jauge ne la répète pas dans ce cas. */}
              {strength && passwordIssue?.category !== 'weak' && (
                <PasswordStrength entropy={estimateEntropy(item.password)} />
              )}
              {passwordIssue && issueBanner(passwordIssue, true)}
            </div>
          )}
          {/* A18 : badge passkey de la fiche détail seulement (pas la liste).
              Prioritaire (R1/R2) : boutons vers les passkeys associées.
              R3 (domaine seul) : mention neutre, sans priorité ni bouton. */}
          {passkeyAssociation?.priority && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Passkey")}</span>
              <div className="detail-row__value detail-row__links">
                <span>{tt("Passkey d’abord sur ce site")}</span>
                {onOpenItem &&
                  passkeyAssociation.passkeys.map((passkey) => (
                    <button
                      key={passkey.id}
                      type="button"
                      className="link-button"
                      onClick={() => onOpenItem(passkey.id)}
                    >
                      {passkey.title}
                      <ExternalLink size={12} />
                    </button>
                  ))}
              </div>
            </div>
          )}
          {passkeyAssociation && !passkeyAssociation.priority && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Passkey")}</span>
              <div className="detail-row__value">
                <span>{tt("Passkey sur ce site")}</span>
              </div>
            </div>
          )}
          {/* A18 : signalement sans blocage — jamais un refus d’enregistrer,
              d’éditer ou de remplir. */}
          {!item.username.trim() && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Identifiant absent")}</span>
              <div className="detail-row__value">
                <span>{tt("Non renseigné")}</span>
              </div>
            </div>
          )}
          {item.urls.filter(Boolean).length === 0 && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Site absent")}</span>
              <div className="detail-row__value">
                <span>{tt("Non renseigné")}</span>
              </div>
            </div>
          )}
          {item.urls.filter(Boolean).length > 0 && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Adresses")}</span>
              <div className="detail-row__value detail-row__links">
                {item.urls.filter(Boolean).map((url) => {
                  const target = safeUrl(url)
                  return (
                    <span key={url} className="detail-link">
                      <Link2 size={14} />
                      {target ? (
                        <a
                          href={target}
                          target="_blank"
                          rel="noreferrer noopener"
                          onClick={(event) => handleExternalClick(event, target)}
                        >
                          {url}
                          <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span>{url}</span>
                      )}
                      <button
                        type="button"
                        className="icon-button icon-button--sm detail-link__copy"
                        onClick={() => void copyValue(url, url)}
                        aria-label={tt('Copier l’adresse web')}
                        title={tt('Copier l’adresse web')}
                        data-copied={copied === url ? 'true' : undefined}
                      >
                        {copied === url ? <Check size={13} /> : <Copy size={13} />}
                      </button>
                    </span>
                  )
                })}
              </div>
            </div>
          )}
          {item.totp.trim() && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Code 2FA")}</span>
              <div className="detail-row__value">
                <TotpCode uri={item.totp} onCopied={onUsed} />
              </div>
            </div>
          )}
          {siteInfo && siteInfo.twoFactor.length > 0 && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("2FA disponible")}</span>
              <div className="detail-row__value detail-row__links">
                <span>
                  {siteInfo.twoFactor
                    .map((method) => tt(TWO_FACTOR_LABELS[method] ?? method))
                    .join(' · ')}
                </span>
                {documentationUrl && (
                  <a
                    href={documentationUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    onClick={(event) => handleExternalClick(event, documentationUrl)}
                  >
                    {tt("Documentation")}
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            </div>
          )}
          {siteInfo?.passkeys && !hasPasskeyForItem && passkeyUrl && !readOnly && (
            <div className="detail-row">
              <span className="detail-row__label">{tt("Passkey disponible")}</span>
              <div className="detail-row__value">
                <span>{tt("Ce site accepte les passkeys.")}</span>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void openExternal(passkeyUrl)}
                >
                  {tt("Créer une passkey")}
                  <ExternalLink size={12} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {item.type === 'card' && (
        <div className="detail-list">
          <DetailRow label="Titulaire" value={item.cardholder} />
          <SecretRow
            label="Numéro"
            value={formatCardNumber(item.number)}
            revealed={revealed.has('card-number')}
            onToggle={() => toggleReveal('card-number')}
            onCopy={() => void copyValue(item.number.replace(/\s/g, ''), 'Numéro de carte')}
            copied={copied === 'Numéro de carte'}
            mono
          />
          <CardExpiryRow value={item.expiry} />
          <SecretRow
            label="CVC"
            value={item.cvc}
            revealed={revealed.has('cvc')}
            onToggle={() => toggleReveal('cvc')}
            onCopy={() => void copyValue(item.cvc, 'CVC')}
            copied={copied === 'CVC'}
            mono
          />
          {item.pin && (
            <SecretRow
              label="Code PIN"
              value={item.pin}
              revealed={revealed.has('pin')}
              onToggle={() => toggleReveal('pin')}
              onCopy={() => void copyValue(item.pin, 'Code PIN')}
              copied={copied === 'Code PIN'}
              mono
            />
          )}
          {item.brand && <DetailRow label="Réseau" value={item.brand} />}
        </div>
      )}

      {item.type === 'identity' && (
        <div className="detail-list">
          <DetailRow
            label="Nom complet"
            value={[item.firstName, item.lastName].filter(Boolean).join(' ')}
          />
          <DetailRow
            label="E-mail"
            value={item.email}
            onCopy={() => void copyValue(item.email, 'E-mail')}
            copied={copied === 'E-mail'}
          />
          <DetailRow
            label="Téléphone"
            value={item.phone}
            onCopy={() => void copyValue(item.phone, 'Téléphone')}
            copied={copied === 'Téléphone'}
          />
          <DetailRow label="Adresse" value={item.address} />
          <DetailRow
            label="Ville"
            value={[item.postalCode, item.city].filter(Boolean).join(' ')}
          />
          <DetailRow label="Pays" value={item.country} />
          <DetailRow label="Naissance" value={item.birthDate} />
          {item.passportExpiry && (
            <ExpiryDetail label="Passeport" value={item.passportExpiry} />
          )}
          {item.idCardExpiry && (
            <ExpiryDetail label="Carte d’identité" value={item.idCardExpiry} />
          )}
          {item.licenseExpiry && (
            <ExpiryDetail label="Permis" value={item.licenseExpiry} />
          )}
        </div>
      )}

      {item.type === 'bank-account' && (
        <div className="detail-list">
          {(item.username ||
            item.password ||
            (item.urls ?? []).some(Boolean)) && (
            <>
              {(item.username || item.password) && (
                <>
                  <DetailRow
                    label="Identifiant"
                    value={item.username ?? ''}
                    onCopy={() => void copyValue(item.username ?? '', 'Identifiant')}
                    copied={copied === 'Identifiant'}
                  />
                  {item.password && (
                    <SecretRow
                      label="Mot de passe"
                      value={item.password}
                      revealed={revealed.has('bank-password')}
                      onToggle={() => toggleReveal('bank-password')}
                      onCopy={() => void copyValue(item.password ?? '', 'Mot de passe')}
                      copied={copied === 'Mot de passe'}
                    />
                  )}
                </>
              )}
              {(item.urls ?? []).filter(Boolean).length > 0 && (
                <div className="detail-row">
                  <span className="detail-row__label">{tt('Adresses')}</span>
                  <div className="detail-row__value detail-row__links">
                    {(item.urls ?? []).filter(Boolean).map((url) => {
                      const target = safeUrl(url)
                      return (
                        <span key={url} className="detail-link">
                          <Link2 size={14} />
                          {target ? (
                            <a
                              href={target}
                              target="_blank"
                              rel="noreferrer noopener"
                              onClick={(event) => handleExternalClick(event, target)}
                            >
                              {url}
                              <ExternalLink size={12} />
                            </a>
                          ) : (
                            <span>{url}</span>
                          )}
                          <button
                            type="button"
                            className="icon-button icon-button--sm detail-link__copy"
                            onClick={() => void copyValue(url, url)}
                            aria-label={tt('Copier l’adresse web')}
                            title={tt('Copier l’adresse web')}
                            data-copied={copied === url ? 'true' : undefined}
                          >
                            {copied === url ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}
          {(item.accountHolder ||
            item.bankName ||
            item.iban ||
            item.swift ||
            item.accountNumber ||
            item.routingNumber ||
            item.branch ||
            item.currency) && (
            <>
              <DetailRow label="Titulaire du compte" value={item.accountHolder} />
              <DetailRow label="Banque" value={item.bankName} />
              <SecretRow
                label="IBAN"
                value={item.iban}
                revealed={revealed.has('bank-iban')}
                onToggle={() => toggleReveal('bank-iban')}
                onCopy={() => void copyValue(item.iban, 'IBAN')}
                copied={copied === 'IBAN'}
              />
              <DetailRow
                label="BIC / SWIFT"
                value={item.swift}
                onCopy={() => void copyValue(item.swift, 'BIC / SWIFT')}
                copied={copied === 'BIC / SWIFT'}
                mono
              />
              <SecretRow
                label="Numéro de compte"
                value={item.accountNumber}
                revealed={revealed.has('bank-number')}
                onToggle={() => toggleReveal('bank-number')}
                onCopy={() => void copyValue(item.accountNumber, 'Numéro de compte')}
                copied={copied === 'Numéro de compte'}
              />
              <DetailRow
                label="Routing / sort code"
                value={item.routingNumber}
                mono
              />
              <DetailRow label="Agence" value={item.branch} />
              <DetailRow label="Devise" value={item.currency} />
            </>
          )}
          {(item.cardNumber ||
            item.cardholder ||
            item.cardExpiry ||
            item.cardCvc ||
            item.cardPin ||
            item.cardBrand) && (
            <>
              <DetailRow
                label="Carte associée"
                value={item.cardBrand || (item.cardNumber ? 'Carte bancaire' : '')}
              />
              {item.cardholder && (
                <DetailRow label="Titulaire de la carte" value={item.cardholder} />
              )}
              {item.cardNumber && (
                <SecretRow
                  label="Numéro de carte"
                  value={formatCardNumber(item.cardNumber)}
                  revealed={revealed.has('bank-card-number')}
                  onToggle={() => toggleReveal('bank-card-number')}
                  onCopy={() =>
                    void copyValue(
                      item.cardNumber.replace(/\s/g, ''),
                      'Numéro de carte',
                    )
                  }
                  copied={copied === 'Numéro de carte'}
                  mono
                />
              )}
              {item.cardExpiry && <CardExpiryRow value={item.cardExpiry} />}
              {item.cardCvc && (
                <SecretRow
                  label="CVC"
                  value={item.cardCvc}
                  revealed={revealed.has('bank-card-cvc')}
                  onToggle={() => toggleReveal('bank-card-cvc')}
                  onCopy={() => void copyValue(item.cardCvc, 'CVC')}
                  copied={copied === 'CVC'}
                  mono
                />
              )}
              {item.cardPin && (
                <SecretRow
                  label="Code PIN"
                  value={item.cardPin}
                  revealed={revealed.has('bank-card-pin')}
                  onToggle={() => toggleReveal('bank-card-pin')}
                  onCopy={() => void copyValue(item.cardPin, 'Code PIN')}
                  copied={copied === 'Code PIN'}
                  mono
                />
              )}
            </>
          )}
        </div>
      )}

      {item.type === 'passkey' && (
        <div className="detail-list">
          <DetailRow label="Site (RP ID)" value={item.rpId} />
          <DetailRow label="Compte" value={item.userName} />
          <div className="detail-row">
            <span className="detail-row__label">{tt("Type")}</span>
            <div className="detail-row__value">
              Passkey WebAuthn · clé privée conservée dans le coffre
            </div>
          </div>
        </div>
      )}

      {item.type === 'ssh-key' && (
        <div className="detail-list">
          <SecretRow
            label="Clé privée"
            value={item.privateKey}
            revealed={revealed.has('ssh-private')}
            onToggle={() => toggleReveal('ssh-private')}
            onCopy={() => void copyValue(item.privateKey, 'Clé privée')}
            copied={copied === 'Clé privée'}
          />
          <DetailRow
            label="Clé publique"
            value={item.publicKey}
            onCopy={() => void copyValue(item.publicKey, 'Clé publique')}
            copied={copied === 'Clé publique'}
          />
          <DetailRow
            label="Empreinte"
            value={item.fingerprint}
            onCopy={() => void copyValue(item.fingerprint, 'Empreinte')}
            copied={copied === 'Empreinte'}
          />
          <DetailRow label="Commentaire" value={item.comment} />
        </div>
      )}

      {item.type === 'wifi' && (
        <>
          <div className="detail-list">
            <DetailRow
              label="SSID"
              value={item.ssid}
              onCopy={() => void copyValue(item.ssid, 'SSID')}
              copied={copied === 'SSID'}
            />
            <SecretRow
              label="Mot de passe"
              value={item.password}
              revealed={revealed.has('wifi-password')}
              onToggle={() => toggleReveal('wifi-password')}
              onCopy={() => void copyValue(item.password, 'Mot de passe')}
              copied={copied === 'Mot de passe'}
            />
            <DetailRow
              label="Sécurité"
              value={item.security === 'nopass' ? tt('Sans mot de passe') : item.security}
            />
            <DetailRow label="Réseau masqué" value={item.hidden ? tt('Oui') : tt('Non')} />
          </div>
          <div className="detail-list detail-list--custom">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setShowWifiQr((visible) => !visible)}
            >
              {showWifiQr
                ? tt('Masquer le QR code Wi-Fi')
                : tt('Afficher le QR code Wi-Fi')}
            </button>
            {showWifiQr && (
              <div className="offline-share__qr">
                <img src={qrDataUrl(wifiQrPayload(item))} alt={tt('QR code Wi-Fi')} />
                <span>{tt('Scannez ce code pour rejoindre le réseau.')}</span>
              </div>
            )}
          </div>
        </>
      )}

      {item.type === 'api-credential' && (
        <div className="detail-list">
          <DetailRow
            label="Identifiant de clé"
            value={item.keyId}
            onCopy={() => void copyValue(item.keyId, 'Identifiant de clé')}
            copied={copied === 'Identifiant de clé'}
            mono
          />
          <SecretRow
            label="Secret"
            value={item.secret}
            revealed={revealed.has('api-secret')}
            onToggle={() => toggleReveal('api-secret')}
            onCopy={() => void copyValue(item.secret, 'Secret')}
            copied={copied === 'Secret'}
          />
          <DetailRow label="Environnement" value={item.environment} />
          <DetailRow
            label="Point de terminaison"
            value={item.endpoint}
            onCopy={() => void copyValue(item.endpoint, 'Point de terminaison')}
            copied={copied === 'Point de terminaison'}
            mono
          />
        </div>
      )}

      {item.type === 'software-license' && (
        <div className="detail-list">
          <SecretRow
            label="Clé de licence"
            value={item.licenseKey}
            revealed={revealed.has('license-key')}
            onToggle={() => toggleReveal('license-key')}
            onCopy={() => void copyValue(item.licenseKey, 'Clé de licence')}
            copied={copied === 'Clé de licence'}
          />
          <DetailRow label="Licencié à" value={item.licensedTo} />
          <DetailRow label="Version" value={item.version} />
          <DetailRow
            label="Site web"
            value={item.website}
            onCopy={() => void copyValue(item.website, 'Site web')}
            copied={copied === 'Site web'}
          />
          <DetailRow label="Date d’achat" value={item.purchaseDate} />
        </div>
      )}

      {item.type === 'recovery-codes' && (
        <div className="detail-list">
          <DetailRow
            label="Codes restants"
            value={`${remainingRecoveryCodes(item)} / ${item.codes.length}`}
          />
          {item.codes.length === 0 ? (
            <p className="settings-copy">{tt('Aucun code enregistré.')}</p>
          ) : (
            <div className="recovery-code-list">
              {item.codes.map((entry) => (
                <div
                  key={entry.id}
                  className={`recovery-code-row ${entry.usedAt ? 'is-used' : ''}`}
                >
                  <code className="recovery-code-row__value">{entry.code}</code>
                  <span className="recovery-code-row__status">
                    {entry.usedAt
                      ? `${tt('Utilisé le')} ${formatDateTime(entry.usedAt)}`
                      : tt('Disponible')}
                  </span>
                  <button
                    type="button"
                    className="icon-button icon-button--sm"
                    aria-label={tt('Copier ce code')}
                    title={tt('Copier ce code')}
                    onClick={() => void onCopyRecoveryCode(entry)}
                  >
                    <Copy size={15} />
                  </button>
                  <button
                    type="button"
                    className="button button--ghost button--sm"
                    onClick={() => void onToggleRecoveryCode(entry)}
                    disabled={readOnly}
                  >
                    {entry.usedAt ? tt('Rétablir') : tt('Marquer utilisé')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {item.type === 'document' && (
        <div className="detail-list">
          <DetailRow
            label="Type de document"
            value={
              item.documentKind === 'identity'
                ? tt('Identité')
                : item.documentKind === 'contract'
                  ? tt('Contrat')
                  : item.documentKind === 'invoice'
                    ? tt('Facture')
                    : item.documentKind === 'certificate'
                      ? tt('Certificat')
                      : tt('Autre')
            }
          />
          <DetailRow label="Émetteur" value={item.issuer} />
          <DetailRow
            label="Numéro du document"
            value={item.documentNumber}
            onCopy={() => void copyValue(item.documentNumber, 'Numéro du document')}
            copied={copied === 'Numéro du document'}
            mono
          />
          <DetailRow label="Date d’émission" value={item.issuedAt} />
          <DetailRow
            label="Pièce jointe principale"
            value={item.attachments[0]?.name ?? ''}
          />
        </div>
      )}

      {item.expiresAt && (
        <div className="detail-list detail-list--custom">
          <ExpiryDetail
            label={item.type === 'login' ? 'Mot de passe à changer' : 'Échéance'}
            value={item.expiresAt}
          />
        </div>
      )}

      {item.customFields.length > 0 && (
        <div className="detail-list detail-list--custom">
          {item.customFields.map((field) => {
            if (field.type === 'totp') {
              return (
                <div className="detail-row" key={field.id}>
                  <span className="detail-row__label">{field.label}</span>
                  <div className="detail-row__value">
                    {isTotpUri(field.value) ? (
                      <TotpCode uri={field.value} onCopied={onUsed} />
                    ) : (
                      <span className="is-empty">{tt('Clé TOTP invalide')}</span>
                    )}
                  </div>
                </div>
              )
            }

            if (field.type === 'checkbox') {
              return (
                <DetailRow
                  key={field.id}
                  label={field.label}
                  value={field.value === 'true' ? tt('Oui') : tt('Non')}
                />
              )
            }

            if (field.type === 'date' || field.type === 'month') {
              return (
                <DetailRow
                  key={field.id}
                  label={field.label}
                  value={
                    field.type === 'date'
                      ? formatCustomDate(field.value, intl)
                      : formatCustomMonth(field.value, intl)
                  }
                  onCopy={() => void copyValue(field.value, field.label)}
                  copied={copied === field.label}
                />
              )
            }

            if (isSecretFieldType(field.type)) {
              return (
                <SecretRow
                  key={field.id}
                  label={field.label}
                  value={field.value}
                  revealed={revealed.has(`custom:${field.id}`)}
                  onToggle={() => toggleReveal(`custom:${field.id}`)}
                  onCopy={() => void copyValue(field.value, field.label)}
                  copied={copied === field.label}
                  mono={isMonospaceFieldType(field.type)}
                />
              )
            }

            if (field.type === 'url') {
              const target = safeUrl(field.value)
              return (
                <div className="detail-row" key={field.id}>
                  <span className="detail-row__label">{field.label}</span>
                  <span className="detail-row__value detail-row__links">
                    {field.value ? (
                      target ? (
                        <span className="detail-link">
                          <Link2 size={14} />
                          <a
                          href={target}
                          target="_blank"
                          rel="noreferrer noopener"
                          onClick={(event) => handleExternalClick(event, target)}
                        >
                          {field.value}
                          <ExternalLink size={12} />
                        </a>
                        </span>
                      ) : (
                        <span>{field.value}</span>
                      )
                    ) : (
                      <span className="is-empty">—</span>
                    )}
                  </span>
                  {field.value && (
                    <span className="detail-row__actions">
                      <button
                        type="button"
                        className="icon-button icon-button--sm"
                        onClick={() => void copyWithToast(field.value, field.label)}
                        aria-label={`Copier ${field.label}`}
                      >
                        {copied === field.label ? <Check size={15} /> : <Copy size={15} />}
                      </button>
                    </span>
                  )}
                </div>
              )
            }

            if (field.type === 'multiline') {
              return (
                <div className="detail-row detail-row--multiline" key={field.id}>
                  <span className="detail-row__label">{field.label}</span>
                  <p className="detail-row__value detail-notes">{field.value || '—'}</p>
                </div>
              )
            }

            return (
              <DetailRow
                key={field.id}
                label={field.label}
                value={field.value}
                onCopy={() => void copyValue(field.value, field.label)}
                copied={copied === field.label}
                mono={isMonospaceFieldType(field.type)}
              />
            )
          })}
          {item.customFields
            .filter((field) => field.expiresAt)
            .map((field) => (
              <ExpiryDetail
                key={`expiry-${field.id}`}
                label={`${field.label} · ${tt('Rappel d’échéance')}`}
                value={field.expiresAt ?? ''}
              />
            ))}
        </div>
      )}

      {item.tags.length > 0 && (
        <div className="tag-list">
          {item.tags.map((tag) => (
            <span key={tag} className="tag">
              <Tag size={12} />
              {tag}
            </span>
          ))}
        </div>
      )}

      {(relatedItems.length > 0 || canAssociate) && (
        <div className="detail-section">
          <div className="related-items__head">
            <span className="detail-row__label">{tt('Éléments associés')}</span>
            {canAssociate && (
              <button
                type="button"
                className="link-button"
                onClick={onAssociate}
              >
                <Plus size={14} />
                {tt('Associer')}
              </button>
            )}
          </div>
          {relatedItems.length === 0 ? (
            <p className="field__hint">{tt('Aucun élément associé.')}</p>
          ) : (
            <div className="related-list">
              {relatedItems.map((related) => (
                <button
                  key={related.id}
                  type="button"
                  className="related-list__item"
                  onClick={() => onOpenItem?.(related.id)}
                  disabled={!onOpenItem}
                >
                  <span className={`item-icon item-icon--${related.type}`}>
                    <ItemIcon type={related.type} item={related} size={16} />
                  </span>
                  <span className="related-list__content">
                    <span className="related-list__title">{related.title}</span>
                    <span className="related-list__subtitle">
                      {itemSubtitle(related)}
                    </span>
                  </span>
                  <ChevronRight size={15} className="related-list__chevron" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {item.notes.trim() && (
        <div className="detail-section">
          <span className="detail-row__label">{tt("Notes")}</span>
          <div className="detail-notes">
            <MarkdownNotes text={item.notes} />
          </div>
        </div>
      )}

      <AttachmentsSection
        attachments={item.attachments}
        busy={attachmentBusy}
        error={attachmentError}
        canAdd={!readOnly}
        canDelete={!readOnly}
        onAdd={onAddAttachment}
        onPreview={onPreviewAttachment}
        onDownload={onDownloadAttachment}
        onDelete={onDeleteAttachment}
      />

      {item.type === 'login' && facts && (
        <SecurityFacts
          facts={facts}
          breachCheck={breachCheck}
          hasTotp={Boolean(item.totp.trim())}
          twoFactorAvailable={Boolean(siteInfo && siteInfo.twoFactor.length > 0)}
          onOpenItem={onOpenItem}
        />
      )}

      <div className="detail-meta">
        <Clock size={14} />
        Créé le {formatDateTime(item.createdAt)} · modifié le {formatDateTime(item.updatedAt)}
      </div>
    </div>
  )
}

function DetailRow({
  label,
  value,
  onCopy,
  copied,
  shortcut,
  mono = false,
}: {
  label: string
  value: string
  onCopy?: () => void
  copied?: boolean
  shortcut?: string
  mono?: boolean
}) {
  const copyable = Boolean(value && onCopy)
  return (
    <div
      className={cx('detail-row', copyable && 'detail-row--copyable', copied && 'is-copied')}
      onClick={copyable ? (event) => copyFromRow(event, onCopy) : undefined}
    >
      <span className="detail-row__label">{label}</span>
      <span className={`detail-row__value ${mono ? 'mono' : ''} ${value ? '' : 'is-empty'}`}>
        <span className="detail-row__text">{value || '—'}</span>
        {value && onCopy && (
          <span className="detail-row__actions">
            <CopiedHint copied={copied} />
            <button
              type="button"
              className="icon-button icon-button--sm"
              onClick={onCopy}
              aria-label={`Copier ${label}`}
              aria-keyshortcuts={shortcut}
              title={shortcut ? `Copier ${label} (${shortcut})` : undefined}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </span>
        )}
      </span>
    </div>
  )
}

/** Copie au clic sur la ligne, sauf sur un bouton, un lien ou une sélection. */
function copyFromRow(event: ReactMouseEvent<HTMLElement>, onCopy?: () => void) {
  if (!onCopy) return
  const target = event.target as HTMLElement
  if (target.closest('button, a, input, select, textarea')) return
  if (window.getSelection()?.toString()) return
  onCopy()
}

function CopiedHint({ copied }: { copied?: boolean }) {
  const { tt } = useI18n()
  return (
    <span className="detail-row__copied" role="status">
      {copied ? tt('Copié') : ''}
    </span>
  )
}

function SecretRow({
  label,
  value,
  revealed,
  onToggle,
  onCopy,
  copied,
  shortcut,
  mono = false,
}: {
  label: string
  value: string
  revealed: boolean
  onToggle: () => void
  onCopy: () => void
  copied?: boolean
  shortcut?: string
  mono?: boolean
}) {
  return (
    <div
      className={cx('detail-row', value && 'detail-row--copyable', copied && 'is-copied')}
      onClick={value ? (event) => copyFromRow(event, onCopy) : undefined}
    >
      <span className="detail-row__label">{label}</span>
      <span className={`detail-row__value ${mono || !revealed ? 'mono' : ''}`}>
        <span className="detail-row__text">
          {value ? (revealed ? value : mask(value)) : '—'}
        </span>
        {value && (
          <span className="detail-row__actions">
            <CopiedHint copied={copied} />
            <button
              type="button"
              className="icon-button icon-button--sm"
              onClick={onToggle}
              aria-label={revealed ? `Masquer ${label}` : `Afficher ${label}`}
            >
              {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button
              type="button"
              className="icon-button icon-button--sm"
              onClick={onCopy}
              aria-label={`Copier ${label}`}
              aria-keyshortcuts={shortcut}
              title={shortcut ? `Copier ${label} (${shortcut})` : undefined}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </span>
        )}
      </span>
    </div>
  )
}

type FactTone = 'ok' | 'warn' | 'danger' | 'neutral'

function SecurityFacts({
  facts,
  breachCheck,
  hasTotp,
  twoFactorAvailable,
  onOpenItem,
}: {
  facts: ItemSecurityFacts
  breachCheck: boolean
  hasTotp: boolean
  twoFactorAvailable: boolean
  onOpenItem?: (itemId: string) => void
}) {
  const { tt } = useI18n()
  const age =
    facts.ageDays === null
      ? tt('Inconnue')
      : facts.ageDays === 0
        ? tt('Aujourd’hui')
        : facts.ageDays === 1
          ? tt('Hier')
          : facts.ageDays < 60
            ? tt('Il y a {count} jours').replace('{count}', String(facts.ageDays))
            : facts.ageDays < 365
              ? tt('Il y a {count} mois').replace(
                  '{count}',
                  String(Math.floor(facts.ageDays / 30)),
                )
              : tt('Il y a plus d’un an')
  // U17 : pas de ligne « Robustesse » ici — la jauge sous le mot de passe
  // (ou le bandeau, si le mot de passe est faible) dit déjà la robustesse.
  // Ce bloc garde les informations non répétées : ancienneté, réutilisation,
  // fuites connues et double authentification.
  const rows: { label: string; value: string; tone: FactTone }[] = [
    {
      label: tt('Dernière modification'),
      value: age,
      tone: facts.old ? 'warn' : 'neutral',
    },
    {
      label: tt('Réutilisation'),
      value:
        facts.reusedWith === 0
          ? facts.similar
            ? tt('Proche d’un autre mot de passe')
            : tt('Mot de passe unique')
          : facts.reusedWith === 1
            ? tt('Utilisé par 1 autre compte')
            : tt('Utilisé par {count} autres comptes').replace(
                '{count}',
                String(facts.reusedWith),
              ),
      tone: facts.reusedWith > 0 ? 'danger' : facts.similar ? 'warn' : 'ok',
    },
    {
      label: tt('Fuites connues'),
      value: !breachCheck
        ? tt('Vérification désactivée')
        : facts.breached
          ? tt('Présent dans une fuite')
          : tt('Aucune fuite connue'),
      tone: !breachCheck ? 'neutral' : facts.breached ? 'danger' : 'ok',
    },
    {
      label: tt('Double authentification'),
      value: hasTotp
        ? tt('Configurée')
        : twoFactorAvailable
          ? tt('Disponible, non configurée')
          : tt('Non renseignée'),
      // U17 : sans 2FA disponible, suggestion neutre — pas d'alerte orange.
      tone: hasTotp ? 'ok' : 'neutral',
    },
  ]

  return (
    <section className="detail-section security-facts" aria-label={tt('Sécurité')}>
      <span className="detail-row__label">{tt('Sécurité')}</span>
      <ul className="security-facts__list">
        {rows.map((row) => (
          <li key={row.label} className={`security-fact security-fact--${row.tone}`}>
            <span className="security-fact__dot" aria-hidden="true" />
            <span className="security-fact__label">{row.label}</span>
            <span className="security-fact__value">{row.value}</span>
          </li>
        ))}
      </ul>
      {facts.reusedWithItems.length > 0 && (
        <div className="security-reuse">
          <span className="security-reuse__title">
            {tt('Comptes qui partagent ce mot de passe')}
          </span>
          <ul className="security-reuse__list">
            {facts.reusedWithItems.map((other) => {
              const host =
                other.urls
                  .map((url) => hostFromUrl(url))
                  .find((value) => Boolean(value)) ?? ''
              const meta = [other.username.trim(), host].filter(Boolean).join(' · ')
              const label =
                other.title.trim() || other.username.trim() || tt('Sans titre')
              const content = (
                <>
                  <span
                    className={`item-icon item-icon--${other.type} security-reuse__icon`}
                  >
                    <ItemIcon type={other.type} item={other} size={15} />
                  </span>
                  <span className="security-reuse__identity">
                    <span className="security-reuse__name">{label}</span>
                    {meta && <span className="security-reuse__meta">{meta}</span>}
                  </span>
                  {onOpenItem && (
                    <ChevronRight
                      size={16}
                      className="security-reuse__chevron"
                      aria-hidden="true"
                    />
                  )}
                </>
              )
              return (
                <li key={other.id}>
                  {onOpenItem ? (
                    <button
                      type="button"
                      className="security-reuse__item"
                      onClick={() => onOpenItem(other.id)}
                      aria-label={tt('Ouvrir {title}').replace('{title}', label)}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="security-reuse__item">{content}</div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}

interface AttachmentsSectionProps {
  attachments: AttachmentMeta[]
  busy: boolean
  error: string | null
  canAdd: boolean
  canDelete?: boolean
  hint?: string
  onAdd: (files: FileList | null) => Promise<void>
  onAddLarge?: () => Promise<void>
  onPreview?: (attachment: AttachmentMeta) => Promise<void>
  onDownload: (attachmentId: string) => Promise<void>
  onDelete: (attachment: AttachmentMeta) => void
}

function AttachmentsSection({
  attachments,
  busy,
  error,
  canAdd,
  canDelete = true,
  hint,
  onAdd,
  onAddLarge,
  onPreview,
  onDownload,
  onDelete,
}: AttachmentsSectionProps) {
  const { tt } = useI18n()
  const canPreview = (attachment: AttachmentMeta) =>
    attachmentPreviewKind(attachment) !== null &&
    (attachment.storage !== 'blob' ||
      Boolean(attachment.blobId && attachment.blobKey))
  return (
    <div className="attachments">
      <div className="custom-fields__head">
        <span className="field__label">
          Pièces jointes
          {attachments.length > 0 && (
            <span className="attachments__count">{attachments.length}</span>
          )}
        </span>
        {canAdd && onAddLarge && (
          <button
            type="button"
            className="button button--ghost button--sm"
            onClick={() => void onAddLarge()}
            disabled={busy}
          >
            <FileUp size={14} />
            {tt('Document volumineux')}
          </button>
        )}
        {canAdd && (
          <label className={`button button--ghost button--sm ${busy ? 'is-disabled' : ''}`}>
            {busy ? (
              <LoaderCircle size={14} className="spin" />
            ) : (
              <FileUp size={14} />
            )}
            Ajouter
            <input
              className="file-input-hidden"
              type="file"
              multiple
              onChange={(event) => {
                void onAdd(event.target.files)
                event.target.value = ''
              }}
              disabled={busy}
            />
          </label>
        )}
      </div>

      {hint && <p className="field__hint">{hint}</p>}

      {attachments.length > 0 ? (
        <ul className="attachment-list">
          {attachments.map((attachment) => (
            <li className="attachment" key={attachment.id}>
              <span className="attachment__icon">
                <Paperclip size={16} />
              </span>
              <span className="attachment__body">
                <span className="attachment__name">{attachment.name}</span>
                <span className="attachment__meta">
                  {formatBytes(attachment.size)} · {attachment.mime}
                </span>
              </span>
              {onPreview &&
                canPreview(attachment) && (
                  <button
                    type="button"
                    className="icon-button icon-button--sm"
                    onClick={() => void onPreview(attachment)}
                    disabled={busy}
                    aria-label={`Aperçu de ${attachment.name}`}
                    title={tt('Aperçu')}
                  >
                    <Eye size={15} />
                  </button>
                )}
              <button
                type="button"
                className="icon-button icon-button--sm"
                onClick={() => void onDownload(attachment.id)}
                disabled={busy}
                aria-label={`Télécharger ${attachment.name}`}
                title={tt('Télécharger')}
              >
                <Download size={15} />
              </button>
              {canDelete && (
                <button
                  type="button"
                  className="icon-button icon-button--sm icon-button--danger"
                  onClick={() => onDelete(attachment)}
                  disabled={busy}
                  aria-label={`Supprimer ${attachment.name}`}
                  title={tt('Supprimer')}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="field__hint">
          Aucune pièce jointe. Les fichiers sont chiffrés avec la clé de l’élément.
        </p>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/** Saisie d’une valeur de champ personnalisé, adaptée à son type. */
function CustomFieldInput({
  field,
  onChange,
  onGeneratePassword,
}: {
  field: CustomField
  onChange: (value: string) => void
  onGeneratePassword?: () => void
}) {
  const { tt } = useI18n()
  const { settings } = useSettings()
  const [visible, setVisible] = useState(false)
  const label = `${tt('Valeur de')} ${field.label || tt('champ')}`
  const invalid = !isCustomFieldValueValid(field.type, field.value)

  const formatValue = (value: string): string => {
    if (field.type === 'iban') {
      return settings.autoFormat ? formatIbanInput(value) : value
    }
    if (field.type === 'card') {
      return settings.autoFormat
        ? formatCardNumberInput(value)
        : sanitizeCardNumber(value)
    }
    if (field.type === 'phone') {
      return settings.autoFormat ? formatPhoneInput(value) : value
    }
    if (field.type === 'bic' || field.type === 'currency') {
      return settings.autoFormat ? value.toUpperCase() : value
    }
    return value
  }

  let control: ReactNode
  if (field.type === 'multiline') {
    control = (
      <textarea
        className="input textarea custom-field__value"
        value={field.value}
        onChange={(event) => onChange(event.target.value)}
        rows={2}
        maxLength={10_000}
        placeholder={tt('Valeur')}
        aria-label={label}
      />
    )
  } else if (field.type === 'checkbox') {
    control = (
      <label className="checkbox custom-field__value">
        <input
          type="checkbox"
          checked={field.value === 'true'}
          onChange={(event) => onChange(event.target.checked ? 'true' : 'false')}
          aria-label={label}
        />
        <span>{tt('Oui')}</span>
      </label>
    )
  } else if (isSecretFieldType(field.type) && field.type !== 'totp') {
    control = (
      <span className="custom-field__secret">
        <input
          className="input input--mono custom-field__value"
          type={visible ? 'text' : 'password'}
          value={field.value}
          onChange={(event) => onChange(formatValue(event.target.value))}
          maxLength={
            field.type === 'pin' ? 12 : field.type === 'card' ? 25 : 10_000
          }
          inputMode={
            field.type === 'pin' || field.type === 'card' ? 'numeric' : undefined
          }
          placeholder={tt('Valeur')}
          autoComplete="off"
          aria-label={label}
        />
        {field.type === 'password' && onGeneratePassword && (
          <button
            type="button"
            className="icon-button icon-button--sm"
            onClick={onGeneratePassword}
            aria-label={tt('Générer un mot de passe')}
            title={tt('Générer un mot de passe')}
          >
            <Wand2 size={15} />
          </button>
        )}
        <button
          type="button"
          className="icon-button icon-button--sm"
          onClick={() => setVisible((value) => !value)}
          aria-label={tt(visible ? 'Masquer' : 'Afficher')}
        >
          {visible ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </span>
    )
  } else {
    const inputType =
      field.type === 'url'
        ? 'url'
        : field.type === 'email'
          ? 'email'
          : field.type === 'phone'
            ? 'tel'
            : field.type === 'date'
              ? 'date'
              : field.type === 'month'
                ? 'month'
                : 'text'
    control = (
      <input
        className={`input custom-field__value ${
          isMonospaceFieldType(field.type) || field.type === 'totp'
            ? 'input--mono'
            : ''
        }`}
        type={inputType}
        value={field.type === 'totp' ? totpInputValue(field.value) : field.value}
        onChange={(event) => onChange(formatValue(event.target.value))}
        maxLength={
          field.type === 'iban'
            ? 64
            : field.type === 'bic'
              ? 32
              : field.type === 'currency'
                ? 8
                : 10_000
        }
        inputMode={field.type === 'number' ? 'decimal' : undefined}
        placeholder={
          field.type === 'totp'
            ? 'JBSW Y3DP EHPK 3PXP'
            : field.type === 'email'
              ? 'nom@exemple.fr'
              : field.type === 'iban'
                ? 'FR76 3000 6000 0112 3456 7890 189'
                : field.type === 'bic'
                  ? 'AGRIFRPP'
                  : field.type === 'currency'
                    ? 'EUR'
                    : tt('Valeur')
        }
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
      />
    )
  }

  return (
    <span className="custom-field__input">
      {control}
      {invalid && (
        <span className="field__hint field__hint--error">
          {tt('Valeur inhabituelle pour ce type de champ.')}
        </span>
      )}
    </span>
  )
}
