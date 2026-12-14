import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react'
import {
  AtSign,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  FolderInput,
  History,
  Keyboard,
  KeyRound,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  Trash2,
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
import { RelatedItemPicker } from './RelatedItemPicker'
import { ItemDetails } from './ItemDetails'
import { ItemEditForm } from './ItemEditForm'
import { ItemEditActions } from './ItemEditActions'
import { formatBytes } from '../lib/formatBytes'
import {
  validateAutotypeSequence,
  type AutotypeSequenceIssue,
} from '../lib/autotypeSequence'
import { ItemIcon } from './ItemIcon'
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
  defaultExpiryDate,
} from '../lib/expiry'
import {
  analyzeSecurity,
  itemSecurityFacts,
  itemSecurityIssue,
  type SecurityReport,
} from '../lib/security'
import { moveEntry } from '../lib/palette'
import { nextTabIndex } from '../lib/rovingTabs'
import { safeExternalUrl as safeUrl } from '../lib/url'
import { isTauriRuntime, openExternal } from '../lib/external'
import { hostFromUrl } from '../lib/extensionProtocol'
import {
  loginPasskeyAssociation,
  type LoginPasskeyAssociation,
} from '../lib/loginMethod'
import { titleFromSiteUrl } from '../lib/domains'
import { generatePassword } from '../lib/generator'
import { loadGeneratorPreferences } from '../lib/generatorOptions'
import {
  generatePasswordForRules,
  passwordRulesForUrl,
} from '../lib/passwordRules'
import { normalizeTotpUri } from '../lib/totp'
import {
  customFieldPresetForLabel,
  type CustomFieldPreset,
} from '../lib/customFieldPresets'
import {
  createRecoveryCodeEntries,
  MAX_RECOVERY_CODES,
  parseRecoveryCodes,
  setRecoveryCodeUsed,
} from '../lib/recoveryCodes'
import {
  emptyDraft,
  itemTypeLabel,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_ATTACHMENTS_TOTAL_BYTES,
  MAX_CUSTOM_FIELDS,
  type AttachmentMeta,
  type CustomField,
  type ItemDraft,
  type ItemType,
  type RecoveryCode,
  type VaultItem,
  type VaultSummary,
} from '../lib/types'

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

/**
 * Faut-il acquitter un `pendingFocus` après l’effet qui le consomme ?
 * Oui dès que la cible a reçu le focus. Cas particulier du bouton
 * « Modifier » (`editButton`) : il n’est pas rendu pour les fiches passkey,
 * donc un `pendingFocus` resté en attente ressusciterait plus tard, quand
 * un bouton réapparaîtrait ; on l’acquitte alors même sans cible. Les autres
 * cibles (`title`, `password`, `autotype`) peuvent dépendre d’un rendu
 * différé (options dépliées) : tant qu’elles sont absentes, on attend.
 */
export function shouldAcknowledgePendingFocus(
  pendingFocus: 'title' | 'password' | 'autotype' | 'editButton',
  targetFound: boolean,
): boolean {
  return targetFound || pendingFocus === 'editButton'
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
  // Aperçu (émetteur/compte) du dernier QR lu depuis une image : jamais
  // persisté, seulement affiché jusqu’à la prochaine saisie manuelle.
  const [totpQrPreview, setTotpQrPreview] = useState<{
    issuer: string
    account: string
  } | null>(null)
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
  const editButtonRef = useRef<HTMLButtonElement>(null)
  // U16 : le titre déduit du site ne s'impose plus dès que l'utilisateur
  // a tapé lui-même dans le champ titre.
  const titleTouchedRef = useRef(Boolean(item))
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(() =>
    item?.type === 'login' ? loginMoreOptionsFilled(item) : false,
  )
  const [pendingFocus, setPendingFocus] = useState<
    'title' | 'password' | 'autotype' | 'optionsError' | 'editButton' | null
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
          : pendingFocus === 'editButton'
            ? editButtonRef.current
            : autotypeInputRef.current
    if (element) element.focus()
    // `editButton` absent (fiche passkey : pas de bouton « Modifier ») :
    // acquitter quand même pour ne pas ressusciter le focus plus tard.
    if (shouldAcknowledgePendingFocus(pendingFocus, element !== null)) {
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
      // U29 : après l'enregistrement d'une fiche existante, le focus revient
      // au bouton « Modifier » au lieu de tomber sur <body> (le bouton
      // « Enregistrer » disparaît avec le formulaire).
      if (current) setPendingFocus('editButton')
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
    setTotpQrPreview(null)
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
    setTotpQrPreview(null)
    setTagsInput(current.tags.join(', '))
    titleTouchedRef.current = true
    setMoreOptionsOpen(
      current.type === 'login' && loginMoreOptionsFilled(current),
    )
    setPendingFocus('editButton')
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
        setTotpQrPreview(null)
        setTagsInput(current.tags.join(', '))
        setPendingFocus('editButton')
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
    <ItemEditActions
      busy={busy}
      saveDisabled={busy || !draft.title.trim()}
      onCancel={cancelEditing}
      onSave={() => void save()}
      label={label}
    />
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
      ref={editButtonRef}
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
            <ItemEditForm
              current={current}
              draft={draft}
              patch={patch}
              vaults={vaults}
              tagsInput={tagsInput}
              setTagsInput={setTagsInput}
              titleInputRef={titleInputRef}
              passwordInputRef={passwordInputRef}
              autotypeInputRef={autotypeInputRef}
              typePickerRef={typePickerRef}
              titleTouchedRef={titleTouchedRef}
              visibleTypes={visibleTypes}
              hiddenTypes={hiddenTypes}
              onTypesKeyDown={onTypesKeyDown}
              switchType={switchType}
              toggleExpiryReminder={toggleExpiryReminder}
              showPassword={showPassword}
              setShowPassword={setShowPassword}
              setGeneratorTarget={setGeneratorTarget}
              handleLoginUrls={handleLoginUrls}
              applyPasswordSuggestion={applyPasswordSuggestion}
              suggestedPassword={suggestedPassword}
              showPasswordSuggestion={showPasswordSuggestion}
              showSuggestion={showSuggestion}
              setShowSuggestion={setShowSuggestion}
              moreOptionsOpen={moreOptionsOpen}
              setMoreOptionsOpen={setMoreOptionsOpen}
              totpTyped={totpTyped}
              setTotpTyped={setTotpTyped}
                totpQrPreview={totpQrPreview}
                setTotpQrPreview={setTotpQrPreview}
              autotypeIssue={autotypeIssue}
              autotypeIssueText={(issue) => autotypeIssueText(issue, tt)}
              importRecoveryCodes={importRecoveryCodes}
              recoveryImport={recoveryImport}
              setRecoveryImport={setRecoveryImport}
              addCustomField={addCustomField}
              updateCustomField={updateCustomField}
              deleteCustomField={deleteCustomField}
              moveCustomField={moveCustomField}
              toggleCustomFieldExpiry={toggleCustomFieldExpiry}
              dragFieldId={dragFieldId}
              dropFieldId={dropFieldId}
              setDragFieldId={setDragFieldId}
              setDropFieldId={setDropFieldId}
              openRelatedPicker={openRelatedPicker}
              toggleRelated={toggleRelated}
              items={items}
              attachmentBusy={attachmentBusy}
              attachmentError={attachmentError}
              uploadAttachments={uploadAttachments}
              uploadLargeAttachment={uploadLargeAttachment}
              previewAttachment={previewAttachment}
              saveAttachment={saveAttachment}
              setAttachmentToDelete={setAttachmentToDelete}
              error={error}
            />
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