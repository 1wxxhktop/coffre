import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  ChevronRight,
  Cloud,
  Download,
  EyeOff,
  FileKey2,
  FileSpreadsheet,
  Fingerprint,
  HardDrive,
  History,
  KeyRound,
  Languages,
  LayoutTemplate,
  ListChecks,
  LoaderCircle,
  Monitor,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react'
import { Modal } from './Modal'
import { SyncSettings } from './SyncSettings'
import { TemplateSettings } from './TemplateSettings'
import { ActivitySettings } from './ActivitySettings'
import { BlobStorageSettings } from './BlobStorageSettings'
import { UpdateSettings } from './UpdateSettings'
import { AndroidAutofillSettings } from './AndroidAutofillSettings'
import { AndroidPasskeysSettings } from './AndroidPasskeysSettings'
import { ExtensionSettings } from './ExtensionSettings'
import { BackupSettings } from './BackupSettings'
import { SshAgentSettings } from './SshAgentSettings'
import { SharingSettings } from './SharingSettings'
import { EmergencyAccessSettings } from './EmergencyAccessSettings'
import { ConfirmDialog } from './ConfirmDialog'
import { PasswordStrength } from './PasswordStrength'
import { RecoveryDialog } from './RecoveryDialog'
import { EmergencyKitDialog } from './EmergencyKitDialog'
import { KdbxExportDialog } from './KdbxExportDialog'
import { CxfExportDialog } from './CxfExportDialog'
import { readKdbx } from '../lib/kdbx'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { useToast } from '../state/ToastProvider'
import { estimateEntropy } from '../lib/strength'
import { keychainAvailable } from '../lib/keychain'
import { biometricAvailable } from '../lib/biometrics'
import { prfSupported } from '../lib/prf'
import { isTauriRuntime } from '../lib/external'
import {
  isAndroidRuntime,
  isDesktopRuntime,
  isMobileRuntime,
} from '../lib/platform'
import { getAutostartEnabled, setAutostartEnabled } from '../lib/systemIntegration'
import { ensureNotificationPermission } from '../lib/notifications'
import { LOCALES, type Locale } from '../lib/i18n'
import {
  IMPORT_SOURCES,
  detectImportFormat,
  importSourceLabel,
  parseImport,
  type ImportSource,
  type ParsedImport,
} from '../lib/import'
import {
  buildMigrationFinalDrafts,
  buildMigrationPreview,
  buildMigrationReport,
  clearPendingMigrationDeleteReminder,
  findMigrationDuplicateIndexes,
  migrationConfirmationSignature,
  remapMigrationAttachments,
  setPendingMigrationDeleteReminder,
  type MigrationDuplicateChoice,
  type MigrationReportGroup,
} from '../lib/migration'
import { parseCxf } from '../lib/cxf'
import { parse1pux } from '../lib/onePassword'
import {
  bitwardenEncryptedKind,
  decryptBitwardenPasswordExport,
} from '../lib/bitwarden'
import { downloadFile, formatBytes, formatDateTime, pluralize } from '../lib/settings'
import {
  buildDiagnosticsSnapshot,
  diagnosticsPlatformFromUserAgent,
} from '../lib/diagnostics'
import { exportCsv, type CsvExportFormat } from '../lib/export'
import { openOfflineShare } from '../lib/offlineShare'
import {
  getPersistentStorageStatus,
  getStorageEstimate,
  requestPersistentStorage,
  type StorageEstimate,
} from '../lib/storage'
import {
  FIRST_STEPS_VISIBILITY_EVENT,
  firstStepsHidden,
  setFirstStepsHidden,
} from '../lib/firstSteps'
import {
  itemTypeLabel,
  type DensityPreference,
  type ItemType,
  type TextSizePreference,
  type ThemePreference,
} from '../lib/types'
import type { VaultIntegrityReport } from '../lib/vault'

interface SettingsDialogProps {
  onClose: () => void
  onImported?: () => void
  initialPage?: SettingsPage
}

export type SettingsPage =
  | 'general'
  | 'sync'
  | 'security'
  | 'autofill'
  | 'templates'
  | 'activity'
  | 'backup'
  | 'storage'
  | 'updates'
  | 'danger'

const SETTINGS_PAGES: Array<{
  id: SettingsPage
  label: string
  icon: typeof SlidersHorizontal
}> = [
  { id: 'general', label: 'Général', icon: SlidersHorizontal },
  { id: 'sync', label: 'Synchronisation', icon: Cloud },
  { id: 'security', label: 'Sécurité', icon: ShieldCheck },
  { id: 'autofill', label: 'Remplissage Android', icon: Smartphone },
  { id: 'templates', label: 'Modèles', icon: LayoutTemplate },
  { id: 'activity', label: 'Journal d’activité', icon: History },
  { id: 'backup', label: 'Sauvegarde et import', icon: Archive },
  { id: 'storage', label: 'Stockage', icon: HardDrive },
  { id: 'updates', label: 'Mises à jour', icon: RefreshCw },
  { id: 'danger', label: 'Zone dangereuse', icon: Trash2 },
]

export function SettingsDialog({ onClose, onImported, initialPage }: SettingsDialogProps) {
  const { settings, updateSettings } = useSettings()
  const { tt } = useI18n()
  const {
    file,
    vaults,
    items,
    changePassword,
    exportVault,
    importVault,
    importItems,
    verify,
    reset,
    resetBiometricKey,
    enrollPrf,
    removePrf,
    emptyTrash,
    recordActivity,
    confirmMasterPassword,
    generatorHistory,
    purgeGeneratorHistory,
    clearGeneratorHistory,
  } = useVault()
  const { toast } = useToast()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordDone, setPasswordDone] = useState(false)
  const [prfBusy, setPrfBusy] = useState(false)

  const [importFile, setImportFile] = useState<File | null>(null)
  const [importPassword, setImportPassword] = useState('')
  const [importAcknowledged, setImportAcknowledged] = useState(false)
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)

  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [sourceText, setSourceText] = useState('')
  const [sourceBytes, setSourceBytes] = useState<Uint8Array | null>(null)
  const [sourceItems, setSourceItems] = useState<ParsedImport | null>(null)
  const [sourceVaultId, setSourceVaultId] = useState(vaults[0]?.id ?? '')
  const [sourceBusy, setSourceBusy] = useState(false)
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [migrationStep, setMigrationStep] = useState(1)
  const [migrationManager, setMigrationManager] = useState<ImportSource | 'unknown' | null>(null)
  const [duplicateChoices, setDuplicateChoices] = useState<Record<number, MigrationDuplicateChoice>>({})
  const [confirmedSignature, setConfirmedSignature] = useState<string | null>(null)
  const [abandonConfirm, setAbandonConfirm] = useState(false)
  const [abandonClosesAfterReset, setAbandonClosesAfterReset] = useState(false)
  const [migrationReport, setMigrationReport] = useState<{
    imported: number
    groups: MigrationReportGroup[]
  } | null>(null)
  const [sourceBwPassword, setSourceBwPassword] = useState('')
  const [sourceNeedsBwPassword, setSourceNeedsBwPassword] = useState(false)
  const [sourceDecryptBusy, setSourceDecryptBusy] = useState(false)
  const [shareText, setShareText] = useState('')
  const [shareKey, setShareKey] = useState('')
  const [shareVaultId, setShareVaultId] = useState(vaults[0]?.id ?? '')
  const [shareBusy, setShareBusy] = useState(false)
  const [shareError, setShareError] = useState<string | null>(null)
  const [shareReport, setShareReport] = useState<string | null>(null)

  const [kdbxFile, setKdbxFile] = useState<File | null>(null)
  const [kdbxKeyFile, setKdbxKeyFile] = useState<File | null>(null)
  const [kdbxPassword, setKdbxPassword] = useState('')
  const [kdbxVaultId, setKdbxVaultId] = useState(vaults[0]?.id ?? '')
  const [kdbxBusy, setKdbxBusy] = useState(false)
  const [kdbxError, setKdbxError] = useState<string | null>(null)
  const [kdbxReport, setKdbxReport] = useState<string | null>(null)

  const [showReset, setShowReset] = useState(false)
  const [showEmptyTrash, setShowEmptyTrash] = useState(false)
  const [showRecovery, setShowRecovery] = useState(false)
  const [showEmergencyKit, setShowEmergencyKit] = useState(false)
  const [showKdbxExport, setShowKdbxExport] = useState(false)
  const [showCxfExport, setShowCxfExport] = useState(false)
  const [page, setPage] = useState<SettingsPage>(initialPage ?? 'general')
  const [mobilePageOpen, setMobilePageOpen] = useState(false)
  const [stepsHiddenInSettings, setStepsHiddenInSettings] = useState(() =>
    firstStepsHidden(),
  )

  useEffect(() => {
    const onVisibility = () => setStepsHiddenInSettings(firstStepsHidden())
    window.addEventListener(FIRST_STEPS_VISIBILITY_EVENT, onVisibility)
    return () =>
      window.removeEventListener(FIRST_STEPS_VISIBILITY_EVENT, onVisibility)
  }, [])
  const contentRef = useRef<HTMLDivElement>(null)

  const [biometricsReady, setBiometricsReady] = useState(false)
  const [biometricBusy, setBiometricBusy] = useState(false)
  const [autostartBusy, setAutostartBusy] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [persistBusy, setPersistBusy] = useState(false)
  const [storageEstimate, setStorageEstimate] = useState<StorageEstimate | null>(null)
  const [csvFormat, setCsvFormat] = useState<CsvExportFormat>('apple')
  const [csvPassword, setCsvPassword] = useState('')
  const [csvBusy, setCsvBusy] = useState(false)

  const [verifyBusy, setVerifyBusy] = useState(false)
  const [verifyError, setVerifyError] = useState<string | null>(null)
  const [verifyReport, setVerifyReport] = useState<VaultIntegrityReport | null>(null)

  const entropy = useMemo(() => estimateEntropy(newPassword), [newPassword])
  const newPasswordValid = newPassword.length >= 12 && entropy >= 50
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword

  const activeSourceVaultId = vaults.some((vault) => vault.id === sourceVaultId)
    ? sourceVaultId
    : (vaults[0]?.id ?? '')
  const sourceVault = vaults.find((vault) => vault.id === activeSourceVaultId)
  const migrationPreview = useMemo(
    () => (sourceItems ? buildMigrationPreview(sourceItems) : null),
    [sourceItems],
  )
  const migrationDuplicateIndexes = useMemo(
    () =>
      sourceItems
        ? findMigrationDuplicateIndexes(
            sourceItems.items,
            items.filter((item) => item.vaultId === activeSourceVaultId),
          )
        : new Set<number>(),
    [sourceItems, items, activeSourceVaultId],
  )
  const migrationFinal = useMemo(
    () =>
      sourceItems
        ? buildMigrationFinalDrafts(
            sourceItems.items,
            migrationDuplicateIndexes,
            duplicateChoices,
            tt(' (copie)'),
          )
        : null,
    [sourceItems, migrationDuplicateIndexes, duplicateChoices, tt],
  )
  const migrationRemap = useMemo(
    () =>
      sourceItems && migrationFinal
        ? remapMigrationAttachments(
            sourceItems.attachments,
            migrationFinal.sourceIndexes,
            sourceItems.items.map((draft) => draft.title),
          )
        : { attachments: [], dropped: [] },
    [sourceItems, migrationFinal],
  )
  const migrationSignature = migrationFinal
    ? migrationConfirmationSignature(activeSourceVaultId, migrationFinal)
    : null
  const migrationConfirmed =
    migrationSignature !== null && confirmedSignature === migrationSignature
  const hasMigrationFile = Boolean(
    sourceFile || sourceText || sourceBytes || sourceItems || sourceNeedsBwPassword,
  )
  const resetMigrationWizard = () => {
    setMigrationStep(1)
    setMigrationManager(null)
    setDuplicateChoices({})
    setConfirmedSignature(null)
    setAbandonConfirm(false)
    setAbandonClosesAfterReset(false)
    setMigrationReport(null)
    setSourceFile(null)
    setSourceText('')
    setSourceBytes(null)
    setSourceItems(null)
    setSourceError(null)
    setSourceBwPassword('')
    setSourceNeedsBwPassword(false)
    setSourceDecryptBusy(false)
    setSourceBusy(false)
    setSourceVaultId(vaults[0]?.id ?? '')
  }
  const requestMigrationAbandon = () => {
    setAbandonClosesAfterReset(false)
    if (hasMigrationFile) setAbandonConfirm(true)
    else resetMigrationWizard()
  }
  // Abandon explicite ou fermeture confirmée : même remise à zéro, sans
  // aucune écriture. La fermeture referme ensuite le dialogue.
  const confirmMigrationAbandon = () => {
    const closes = abandonClosesAfterReset
    resetMigrationWizard()
    if (closes) onClose()
  }
  const handleSettingsClose = () => {
    if (sourceBusy) return
    if (hasMigrationFile && migrationStep < 6) {
      setAbandonClosesAfterReset(true)
      setPage('backup')
      setMobilePageOpen(true)
      setAbandonConfirm(true)
      return
    }
    onClose()
  }
  const migrationStepTitles = [
    tt('Choisir votre ancien gestionnaire'),
    tt('Voir comment exporter'),
    tt('Aperçu avant écriture'),
    tt('Doublons'),
    tt('Import après confirmation'),
    tt('Ce qui n’a pas été repris'),
    tt('Supprimer le fichier exporté'),
  ]
  const migrationManagerHints: Record<ImportSource, string> = {
    bitwarden: tt('JSON — export protégé par mot de passe dédié recommandé'),
    protonpass: tt('JSON'),
    enpass: tt('JSON / CSV'),
    '1password': tt('.1pux (pièces jointes) / CSV'),
    lastpass: tt('CSV'),
    chromium: tt('CSV'),
    firefox: tt('CSV'),
    safari: tt('CSV'),
    dashlane: tt('JSON / CSV'),
    keepass: tt('XML — la base KDBX suit le flux séparé, plus bas'),
    nordpass: tt('CSV'),
    keeper: tt('CSV'),
    roboform: tt('CSV'),
    safeincloud: tt('CSV'),
    cxf: tt('JSON CXF — passkeys, flux dédié'),
    generic: tt('CSV — colonnes détectées'),
  }
  const migrationTypeLabels: Record<ItemType, string> = {
    login: tt('Connexion'),
    note: tt('Note'),
    card: tt('Carte'),
    identity: tt('Identité'),
    'bank-account': tt('Compte et carte'),
    passkey: tt('Passkey'),
    'ssh-key': tt('Clé SSH'),
    wifi: tt('Wi-Fi'),
    'api-credential': tt('Identifiant d’API'),
    'software-license': tt('Licence logicielle'),
    document: tt('Document'),
    'recovery-codes': tt('Codes de secours'),
  }
  const migrationInstruction = (): string => {
    switch (migrationManager) {
      case 'bitwarden':
        return tt('Dans Bitwarden, ouvrez les réglages du coffre, puis « Exporter ». Choisissez ensuite le fichier ci-dessous.')
      case 'protonpass':
        return tt('Dans Proton Pass, ouvrez les réglages, puis « Exporter » pour obtenir un fichier JSON.')
      case 'enpass':
        return tt('Dans Enpass, exportez vos données en JSON (ou en CSV) depuis les réglages.')
      case '1password':
        return tt('Dans 1Password, exportez votre coffre au format .1pux : les pièces jointes sont incluses et seront listées dans l’aperçu.')
      case 'lastpass':
        return tt('Dans LastPass, ouvrez le tableau de bord, puis « Exporter » pour obtenir un fichier CSV.')
      case 'chromium':
        return tt('Dans Chrome, Edge ou Brave, ouvrez le gestionnaire de mots de passe, puis exportez les mots de passe en CSV.')
      case 'firefox':
        return tt('Dans Firefox, ouvrez « Identifiants et mots de passe », puis le menu pour exporter en CSV.')
      case 'safari':
        return tt('Dans Safari, exportez vos mots de passe depuis les réglages Safari, dans un fichier CSV.')
      case 'dashlane':
        return tt('Dans Dashlane, exportez vos données en JSON (ou en CSV) depuis les réglages.')
      case 'keepass':
        return tt('Exportez la base en XML depuis KeePass ou KeePassXC. La base KDBX s’importe avec le flux séparé, plus bas dans cette page.')
      case 'nordpass':
        return tt('Dans NordPass, ouvrez les réglages, puis exportez vos éléments en CSV.')
      case 'keeper':
        return tt('Dans Keeper, exportez vos éléments en CSV depuis le coffre.')
      case 'roboform':
        return tt('Dans RoboForm, exportez vos éléments en CSV depuis les options.')
      case 'safeincloud':
        return tt('Dans SafeInCloud, exportez vos éléments en CSV depuis les réglages.')
      case 'cxf':
        return tt('Exportez un fichier CXF (passkeys) depuis l’autre gestionnaire, puis choisissez-le ci-dessous.')
      case 'generic':
        return tt('Choisissez le fichier CSV exporté : les colonnes courantes sont détectées automatiquement.')
      default:
        return tt('Choisissez le fichier exporté (JSON, CSV, XML, CXF ou .1pux) : Coffre détectera son format à la lecture.')
    }
  }
  const migrationFormatLabel = (format: ParsedImport['format']): string => {
    switch (format) {
      case 'csv':
        return tt('CSV')
      case '1pux':
        return '1PUX'
      case 'keepass-xml':
        return tt('XML KeePass')
      case 'cxf':
        return 'CXF'
      default:
        return 'JSON'
    }
  }
  const activeShareVaultId = vaults.some((vault) => vault.id === shareVaultId)
    ? shareVaultId
    : vaults[0]?.id ?? ''
  const activeKdbxVaultId = vaults.some((vault) => vault.id === kdbxVaultId)
    ? kdbxVaultId
    : vaults[0]?.id ?? ''

  useEffect(() => {
    let cancelled = false
    void biometricAvailable().then((available) => {
      if (!cancelled) setBiometricsReady(available)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!isDesktopRuntime()) return
    let cancelled = false
    void getAutostartEnabled()
      .then((enabled) => {
        if (!cancelled && enabled !== settings.launchAtLogin) {
          updateSettings({ launchAtLogin: enabled })
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [settings.launchAtLogin, updateSettings])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [status, estimate] = await Promise.all([
        getPersistentStorageStatus(),
        getStorageEstimate(),
      ])
      if (cancelled) return
      setPersisted(status)
      setStorageEstimate(estimate)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const enablePersistence = async () => {
    setPersistBusy(true)
    try {
      const granted = await requestPersistentStorage()
      setPersisted(granted)
      toast(
        tt(
          granted
            ? 'Stockage persistant activé : le navigateur ne doit plus effacer le coffre.'
            : 'Le navigateur a refusé le stockage persistant.',
        ),
        granted ? 'success' : 'error',
      )
    } finally {
      setPersistBusy(false)
    }
  }

  const toggleExpiryNotifications = async (enabled: boolean) => {
    if (!enabled) {
      updateSettings({ expiryNotifications: false })
      return
    }
    const granted = await ensureNotificationPermission()
    updateSettings({ expiryNotifications: granted })
    if (!granted) {
      toast(
        tt(
          'Notifications refusées ou indisponibles dans cet environnement. Le rappel reste visible dans la vue « Bientôt expirés ».',
        ),
        'error',
      )
    }
  }

  // O03 : collecte mince aux seuls compteurs autorisés, génération à la
  // demande et téléchargement local. Aucun envoi réseau, aucun journal
  // d’erreurs à alimenter (aucune source bornée n’existe dans le code).
  const generateDiagnosticsSnapshot = () => {
    let attachmentCount = 0
    let attachmentTotalBytes = 0
    for (const item of items) {
      for (const attachment of item.attachments) {
        attachmentCount += 1
        if (Number.isFinite(attachment.size) && attachment.size > 0) {
          attachmentTotalBytes += attachment.size
        }
      }
    }
    const snapshot = buildDiagnosticsSnapshot({
      diagnosticsEnabled: settings.diagnosticsEnabled,
      appVersion: __APP_VERSION__,
      platform: diagnosticsPlatformFromUserAgent(
        typeof navigator === 'undefined' ? '' : navigator.userAgent,
        isTauriRuntime(),
      ),
      generatedAt: new Date().toISOString(),
      formatVersion: file?.version ?? null,
      counts: {
        vaults: vaults.length,
        items: items.length,
        trashedItems: items.filter((item) => item.deletedAt).length,
        attachments: attachmentCount,
        attachmentTotalBytes,
      },
      features: {
        recoveryEnvelope: Boolean(file?.recovery),
        prfEnrolled: Boolean(file?.prf),
        integrityPresent: Boolean(file?.integrity),
      },
      recentErrors: [],
    })
    downloadFile(
      JSON.stringify(snapshot, null, 2),
      'coffre-diagnostics-' + new Date().toISOString().slice(0, 10) + '.json',
      'application/json',
    )
    toast(tt('Instantané de diagnostic téléchargé'), 'success')
  }
  const toggleAutostart = async (enabled: boolean) => {
    setAutostartBusy(true)
    try {
      await setAutostartEnabled(enabled)
      updateSettings({ launchAtLogin: enabled })
      toast(
        tt(
          enabled
            ? 'Démarrage à l’ouverture de session activé'
            : 'Démarrage à l’ouverture de session désactivé',
        ),
        'success',
      )
    } catch {
      toast(tt('Impossible de modifier le démarrage à l’ouverture de session'), 'error')
    } finally {
      setAutostartBusy(false)
    }
  }

  const exportCsvFile = async () => {
    if (!csvPassword) return
    setCsvBusy(true)
    try {
      // Un export en clair de tout le coffre exige de ressaisir le mot de
      // passe maître : une session laissée ouverte ne suffit pas.
      if (!(await confirmMasterPassword(csvPassword))) {
        toast(tt('Mot de passe maître incorrect'), 'error')
        return
      }
      setCsvPassword('')
      const result = exportCsv(items, vaults, csvFormat)
      downloadFile(result.content, result.filename, 'text/csv;charset=utf-8')
      const label =
        result.exported === 1 ? '1 élément exporté' : `${result.exported} éléments exportés`
      void recordActivity('export', `CSV : ${label}`)
      toast(
        `${label} en CSV.${result.warnings.length > 0 ? ` ${result.warnings.join(' ')}` : ''}`,
        result.warnings.length > 0 ? 'info' : 'success',
      )
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : tt('Export CSV impossible'), 'error')
    } finally {
      setCsvBusy(false)
    }
  }

  const runVerify = async () => {
    setVerifyBusy(true)
    setVerifyError(null)
    setVerifyReport(null)
    try {
      const report = await verify()
      setVerifyReport(report)
      toast(tt('Intégrité du coffre vérifiée'), 'success')
    } catch (caught) {
      setVerifyError(
        caught instanceof Error ? caught.message : 'Vérification impossible',
      )
    } finally {
      setVerifyBusy(false)
    }
  }

  const change = async () => {
    setPasswordError(null)
    setPasswordDone(false)
    if (!currentPassword) {
      setPasswordError('Saisissez votre mot de passe actuel.')
      return
    }
    if (!newPasswordValid) {
      setPasswordError('Le nouveau mot de passe doit faire au moins 12 caractères et être solide.')
      return
    }
    if (!passwordsMatch) {
      setPasswordError('Les nouveaux mots de passe ne correspondent pas.')
      return
    }

    setPasswordBusy(true)
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordDone(true)
      void recordActivity('password-change', 'Mot de passe maître modifié')
      toast(tt('Mot de passe maître modifié'), 'success')
    } catch (caught) {
      setPasswordError(caught instanceof Error ? caught.message : 'Modification impossible')
    } finally {
      setPasswordBusy(false)
    }
  }

  const importVaultFile = async () => {
    if (!importFile || !importPassword || !importAcknowledged) return
    if (importFile.size > 100_000_000) {
      setImportError('Fichier trop volumineux (100 Mo maximum).')
      return
    }
    setImportBusy(true)
    setImportError(null)
    try {
      const text = await importFile.text()
      await importVault(text, importPassword)
      toast(tt('Coffre importé et déverrouillé'), 'success')
      onImported?.()
      onClose()
    } catch (caught) {
      setImportError(caught instanceof Error ? caught.message : 'Import impossible')
      setImportBusy(false)
    }
  }

  const selectSourceFile = async (selected: File | null) => {
    setSourceFile(selected)
    setSourceText('')
    setSourceBytes(null)
    setSourceItems(null)
    setSourceError(null)
    setMigrationReport(null)
    setDuplicateChoices({})
    setConfirmedSignature(null)
    setAbandonConfirm(false)
    setSourceBwPassword('')
    setSourceNeedsBwPassword(false)
    setSourceDecryptBusy(false)
    if (!selected) return

    const isP1ux = selected.name.toLowerCase().endsWith('.1pux')
    const limit = isP1ux ? 50_000_000 : 20_000_000
    if (selected.size > limit) {
      setSourceError(
        `Fichier trop volumineux (${isP1ux ? '50' : '20'} Mo maximum pour un import).`,
      )
      return
    }

    const target = sourceVaultId || vaults[0]?.id || ''
    if (!target) {
      setSourceError('Aucun coffre de destination disponible.')
      return
    }

    try {
      if (isP1ux) {
        const bytes = new Uint8Array(await selected.arrayBuffer())
        const parsed = await parse1pux(bytes, target)
        setSourceBytes(bytes)
        setSourceItems(parsed)
      } else {
        const text = await selected.text()
        const encryptedKind = bitwardenEncryptedKind(text)
        if (encryptedKind === 'password-protected') {
          // Le déchiffrement attend le mot de passe dédié de l’export,
          // saisi dans le flux ci-dessous ; rien n’est dérivé avant.
          setSourceText(text)
          setSourceNeedsBwPassword(true)
        } else if (encryptedKind === 'account-restricted') {
          setSourceText(text)
          setSourceError(
            tt(
              'Export Bitwarden lié au compte : Coffre ne peut pas le lire. Dans Bitwarden, choisissez plutôt l’export JSON protégé par un mot de passe dédié.',
            ),
          )
        } else {
          const parsed =
            detectImportFormat(text) === 'cxf'
              ? await parseCxf(text, target)
              : parseImport(text, target)
          setSourceText(text)
          setSourceItems(parsed)
        }
      }
      setSourceVaultId(target)
    } catch (caught) {
      setSourceError(
        caught instanceof Error ? caught.message : 'Lecture du fichier impossible',
      )
    }
  }

  const changeSourceVault = async (vaultId: string) => {
    setSourceVaultId(vaultId)
    setDuplicateChoices({})
    setConfirmedSignature(null)
    if (!sourceText && !sourceBytes) return
    if (sourceNeedsBwPassword) return
    try {
      const parsed =
        sourceBytes !== null
          ? await parse1pux(sourceBytes, vaultId)
          : detectImportFormat(sourceText) === 'cxf'
            ? await parseCxf(sourceText, vaultId)
            : parseImport(sourceText, vaultId)
      setSourceItems(parsed)
      setSourceError(null)
    } catch (caught) {
      setSourceItems(null)
      setSourceError(
        caught instanceof Error ? caught.message : 'Lecture du fichier impossible',
      )
    }
  }

  const decryptSourceExport = async () => {
    const target = sourceVaultId || vaults[0]?.id || ''
    if (!sourceText || !sourceBwPassword || !target) return
    setSourceDecryptBusy(true)
    setSourceError(null)
    try {
      const clear = await decryptBitwardenPasswordExport(sourceText, sourceBwPassword)
      const parsed = parseImport(clear, target)
      setSourceText(clear)
      setSourceItems(parsed)
      setSourceNeedsBwPassword(false)
      setSourceBwPassword('')
      setDuplicateChoices({})
      setConfirmedSignature(null)
    } catch (caught) {
      setSourceError(
        caught instanceof Error
          ? caught.message
          : tt('Lecture de l’export Bitwarden impossible'),
      )
    } finally {
      setSourceDecryptBusy(false)
    }
  }

  const runMigrationImport = async () => {
    // Garde d'écriture : l'étape 5, la confirmation de l'ensemble final
    // courant et l'absence d'import en cours sont revérifiées ici, en plus
    // du bouton désactivé.
    if (migrationStep !== 5 || sourceBusy) return
    if (!migrationSignature || confirmedSignature !== migrationSignature) return
    if (!sourceItems || !migrationFinal || migrationFinal.drafts.length === 0) return
    setSourceBusy(true)
    setSourceError(null)
    try {
      const report = await importItems(
        migrationFinal.drafts,
        migrationRemap.attachments,
      )
      const skippedEntries = migrationFinal.skippedDuplicateIndexes
        .map((index) => migrationPreview?.entries[index])
        .filter((entry) => entry !== undefined)
      setMigrationReport({
        imported: report.imported,
        groups: buildMigrationReport({
          skippedDuplicates: skippedEntries,
          droppedAttachments: migrationRemap.dropped,
          warnings: [...sourceItems.warnings, ...report.warnings],
        }),
      })
      setPendingMigrationDeleteReminder()
      setSourceFile(null)
      setSourceText('')
      setSourceBytes(null)
      setSourceItems(null)
      setSourceBwPassword('')
      setSourceNeedsBwPassword(false)
      setDuplicateChoices({})
      setConfirmedSignature(null)
      setMigrationStep(6)
      toast(
        report.imported > 0
          ? `${report.imported} élément${report.imported > 1 ? 's' : ''} importé${report.imported > 1 ? 's' : ''}`
          : tt('Aucun élément importé'),
        report.imported > 0 ? 'success' : 'error',
      )
      if (report.imported > 0) onImported?.()
    } catch (caught) {
      setSourceError(caught instanceof Error ? caught.message : tt('Import impossible'))
    } finally {
      setSourceBusy(false)
    }
  }
  const importOfflineShare = async () => {
    if (!shareText.trim() || !shareKey.trim() || !activeShareVaultId) return
    setShareBusy(true)
    setShareError(null)
    setShareReport(null)
    try {
      const opened = await openOfflineShare(shareText, shareKey)
      const report = await importItems([
        { ...opened.content, vaultId: activeShareVaultId },
      ])
      setShareReport(
        `${report.imported} élément${report.imported > 1 ? 's' : ''} importé${
          report.imported > 1 ? 's' : ''
        }${report.warnings.length > 0 ? ` · ${report.warnings.join(' ')}` : ''}`,
      )
      toast(tt('Partage importé'), 'success')
      setShareText('')
      setShareKey('')
      onImported?.()
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : tt('Import du partage impossible'))
    } finally {
      setShareBusy(false)
    }
  }

  const importKdbx = async () => {
    if (!kdbxFile || !kdbxPassword || !activeKdbxVaultId) return
    setKdbxBusy(true)
    setKdbxError(null)
    setKdbxReport(null)
    try {
      const bytes = new Uint8Array(await kdbxFile.arrayBuffer())
      const keyFile = kdbxKeyFile
        ? new Uint8Array(await kdbxKeyFile.arrayBuffer())
        : undefined
      const result = await readKdbx(
        bytes,
        kdbxPassword,
        activeKdbxVaultId,
        keyFile,
      )
      const report = await importItems(result.items)
      setKdbxReport(
        `${report.imported} élément${report.imported > 1 ? 's' : ''} importé${
          report.imported > 1 ? 's' : ''
        }${result.warnings.length > 0 ? ` · ${result.warnings.join(' ')}` : ''}`,
      )
      toast(tt('Base KDBX importée'), 'success')
      setKdbxFile(null)
      setKdbxKeyFile(null)
      setKdbxPassword('')
      onImported?.()
    } catch (caught) {
      setKdbxError(
        caught instanceof Error ? caught.message : tt('Import KDBX impossible'),
      )
    } finally {
      setKdbxBusy(false)
    }
  }

  const setupPrf = async () => {
    setPrfBusy(true)
    try {
      await enrollPrf()
      toast(tt('Clé de sécurité configurée'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Configuration de la clé de sécurité impossible'),
        'error',
      )
    } finally {
      setPrfBusy(false)
    }
  }

  const revokePrf = async () => {
    setPrfBusy(true)
    try {
      await removePrf()
      toast(tt('Clé de sécurité révoquée'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Révocation de la clé de sécurité impossible'),
        'error',
      )
    } finally {
      setPrfBusy(false)
    }
  }

  const resetBiometric = async () => {
    setBiometricBusy(true)
    try {
      await resetBiometricKey()
      toast(tt('Clé biométrique réinitialisée'), 'success')
    } catch (caught) {
      toast(
        caught instanceof Error
          ? caught.message
          : tt('Réinitialisation biométrique impossible'),
        'error',
      )
    } finally {
      setBiometricBusy(false)
    }
  }

  const resetVault = async () => {
    await reset()
    setShowReset(false)
  }

  const activeItems = items.filter((item) => !item.deletedAt)
  const trashedItems = items.filter((item) => item.deletedAt)
  const counts = {
    login: activeItems.filter((item) => item.type === 'login').length,
    'bank-account': activeItems.filter(
      (item) => item.type === 'bank-account' || item.type === 'card',
    ).length,
    note: activeItems.filter((item) => item.type === 'note').length,
    identity: activeItems.filter((item) => item.type === 'identity').length,
    passkey: activeItems.filter((item) => item.type === 'passkey').length,
    'ssh-key': activeItems.filter((item) => item.type === 'ssh-key').length,
    wifi: activeItems.filter((item) => item.type === 'wifi').length,
    'api-credential': activeItems.filter((item) => item.type === 'api-credential').length,
    'software-license': activeItems.filter((item) => item.type === 'software-license').length,
    document: activeItems.filter((item) => item.type === 'document').length,
  }

  // Sur mobile, le dossier synchronisé desktop n’a pas de sens ; les mises à
  // jour Android restent disponibles.
  const pages = SETTINGS_PAGES.filter((entry) => {
    if (entry.id === 'sync') return !isMobileRuntime()
    if (entry.id === 'autofill') return isAndroidRuntime()
    return true
  })

  const goToPage = (next: SettingsPage) => {
    setPage(next)
    setMobilePageOpen(true)
  }

  // Chaque section est une nouvelle page : conserver le défilement de la
  // précédente donnerait l’impression d’arriver au milieu du contenu.
  useEffect(() => {
    const content = contentRef.current
    if (!content) return
    content.scrollTop = 0
    const body = content.closest('.modal__body')
    if (body instanceof HTMLElement) body.scrollTop = 0
  }, [page])

  return (
    <>
      <Modal
        title={tt('Réglages')}
        description={tt('Préférences locales, sécurité, sauvegardes et stockage.')}
        size="xl"
        fullscreen
        onClose={handleSettingsClose}
      >
        <div className={`settings ${mobilePageOpen ? 'settings--page-open' : ''}`}>
          <nav className="settings__nav" aria-label={tt('Sections des réglages')}>
            {pages.map((entry) => {
              const Icon = entry.icon
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`settings__nav-item ${
                    page === entry.id ? 'is-active' : ''
                  } ${entry.id === 'danger' ? 'settings__nav-item--danger' : ''}`}
                  aria-current={page === entry.id ? 'page' : undefined}
                  onClick={() => goToPage(entry.id)}
                >
                  <Icon size={16} />
                  <span className="settings__nav-label">{entry.label}</span>
                  <ChevronRight size={16} className="settings__nav-chevron" />
                </button>
              )
            })}
          </nav>

          <div className="settings__content" ref={contentRef}>
            <button
              type="button"
              className="link-button settings__back"
              onClick={() => setMobilePageOpen(false)}
            >
              <ArrowLeft size={15} />
              Toutes les sections
            </button>

            {page === 'templates' && <TemplateSettings />}

            {page === 'autofill' && <AndroidAutofillSettings />}

            {page === 'activity' && <ActivitySettings />}

            {page === 'general' && (
              <section className="settings__page" aria-labelledby="settings-general">
                <div className="settings__page-head">
                  <div>
                    <h3 id="settings-general">{tt("Général")}</h3>
                    <p>{tt("Ces préférences restent dans ce navigateur.")}</p>
                  </div>
                </div>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <SlidersHorizontal size={18} />
                    </span>
                    <div>
                      <h3>{tt("Verrouillage et presse-papiers")}</h3>
                      <p>{tt("Quand le coffre se ferme et comment les copies sont effacées.")}</p>
                    </div>
                  </div>

                  <div className="form-grid">
                    <label className="field">
                      <span className="field__label">{tt("Verrouillage automatique")}</span>
                      <select
                        className="input"
                        value={settings.autoLockMinutes}
                        onChange={(event) =>
                          updateSettings({ autoLockMinutes: Number(event.target.value) })
                        }
                      >
                        <option value={0}>{tt("Jamais")}</option>
                        <option value={1}>{tt("Après 1 minute")}</option>
                        <option value={5}>{tt("Après 5 minutes")}</option>
                        <option value={15}>{tt("Après 15 minutes")}</option>
                        <option value={30}>{tt("Après 30 minutes")}</option>
                        <option value={60}>{tt("Après 1 heure")}</option>
                      </select>
                    </label>

                    <label className="field">
                      <span className="field__label">{tt("Effacement du presse-papiers")}</span>
                      <select
                        className="input"
                        value={settings.clipboardClearSeconds}
                        onChange={(event) =>
                          updateSettings({
                            clipboardClearSeconds: Number(event.target.value),
                          })
                        }
                      >
                        <option value={0}>{tt("Jamais")}</option>
                        <option value={15}>{tt("Après 15 secondes")}</option>
                        <option value={30}>{tt("Après 30 secondes")}</option>
                        <option value={60}>{tt("Après 1 minute")}</option>
                        <option value={120}>{tt("Après 2 minutes")}</option>
                      </select>
                    </label>

                    <label className="field field--full">
                      <span className="field__label">{tt("Conservation de la corbeille")}</span>
                      <select
                        className="input"
                        value={settings.trashRetentionDays}
                        onChange={(event) =>
                          updateSettings({
                            trashRetentionDays: Number(event.target.value),
                          })
                        }
                      >
                        <option value={0}>{tt("Jamais purger automatiquement")}</option>
                        <option value={7}>{tt("Après 7 jours")}</option>
                        <option value={30}>{tt("Après 30 jours")}</option>
                        <option value={90}>{tt("Après 90 jours")}</option>
                        <option value={365}>{tt("Après 1 an")}</option>
                      </select>
                      <span className="field__hint">
                        La purge s’applique à l’ouverture du coffre et après un import.
                      </span>
                    </label>
                  </div>

                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.lockOnHide}
                      onChange={(event) =>
                        updateSettings({ lockOnHide: event.target.checked })
                      }
                    />
                    <span>{tt("Verrouiller lorsque l’onglet passe en arrière-plan")}</span>
                  </label>
                  <details className="settings-help">
                    <summary>{tt("En savoir plus")}</summary>
                    <p>
                      Recommandé : dès que Coffre n’est plus visible, les clés sont effacées
                      de la mémoire. Ce verrouillage s’applique même si le délai
                      d’inactivité est désactivé.
                    </p>
                  </details>

                  {isDesktopRuntime() && (
                    <>
                      <label className="checkbox">
                        <input
                          type="checkbox"
                          checked={settings.lockOnFocusLoss}
                          onChange={(event) =>
                            updateSettings({ lockOnFocusLoss: event.target.checked })
                          }
                        />
                        <span>{tt("Verrouiller lorsque la fenêtre perd le focus")}</span>
                      </label>
                      <details className="settings-help">
                        <summary>{tt("En savoir plus")}</summary>
                        <p>
                          Utile sur desktop : cliquer dans une autre application verrouille
                          le coffre. Laissez désactivé si vous utilisez souvent des dialogues
                          système.
                        </p>
                      </details>
                    </>
                  )}

                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.expiryNotifications}
                      onChange={(event) =>
                        void toggleExpiryNotifications(event.target.checked)
                      }
                    />
                    <span>{tt("Recevoir un rappel pour les échéances proches")}</span>
                  </label>
                </section>

                {isDesktopRuntime() && (
                  <section className="settings-section">
                    <div className="settings-section__head">
                      <span className="settings-section__icon">
                        <Monitor size={18} />
                      </span>
                      <div>
                        <h3>{tt("Intégration au système")}</h3>
                        <p>
                          {tt(
                            "Verrouillage avec la session, barre de menus et démarrage à l’ouverture de session.",
                          )}
                        </p>
                      </div>
                    </div>

                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={settings.lockOnSystemLock}
                        onChange={(event) =>
                          updateSettings({ lockOnSystemLock: event.target.checked })
                        }
                      />
                      <span>{tt("Verrouiller avec la session")}</span>
                    </label>

                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={settings.lockOnSleep}
                        onChange={(event) =>
                          updateSettings({ lockOnSleep: event.target.checked })
                        }
                      />
                      <span>{tt("Verrouiller à la mise en veille")}</span>
                    </label>

                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={settings.trayKeepOnClose}
                        onChange={(event) =>
                          updateSettings({ trayKeepOnClose: event.target.checked })
                        }
                      />
                      <span>
                        {tt(
                          "Garder Coffre dans la barre de menus à la fermeture de la fenêtre",
                        )}
                      </span>
                    </label>

                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={settings.launchAtLogin}
                        disabled={autostartBusy}
                        onChange={(event) => void toggleAutostart(event.target.checked)}
                      />
                      <span>{tt("Démarrer à l’ouverture de session")}</span>
                    </label>
                    <p className="field__hint">
                      {tt(
                        "Coffre démarre verrouillé et masqué ; ouvrez-le depuis la barre de menus.",
                      )}
                    </p>

                    <label className="field field--full">
                      <span className="field__label">
                        {tt("Recherche rapide (raccourci global)")}
                      </span>
                      <select
                        className="input"
                        value={settings.quickSearchMode}
                        onChange={(event) =>
                          updateSettings({
                            quickSearchMode: event.target.value as 'mini' | 'classic',
                          })
                        }
                      >
                        <option value="mini">{tt("Mini-fenêtre")}</option>
                        <option value="classic">
                          {tt("Fenêtre principale (ancien comportement)")}
                        </option>
                      </select>
                      <span className="field__hint">
                        {tt(
                          "La mini-fenêtre cherche et copie sans quitter votre application actuelle ; après une copie, elle reste ouverte pour une seconde copie.",
                        )}
                      </span>
                    </label>
                  </section>
                )}

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <Languages size={18} />
                    </span>
                    <div>
                      <h3>{tt("Langue")}</h3>
                      <p>{tt("Langue de l’interface et des dates.")}</p>
                    </div>
                  </div>
                  <label className="field field--full">
                    <span className="field__label">{tt("Langue")}</span>
                    <select
                      className="input"
                      value={settings.language}
                      onChange={(event) =>
                        updateSettings({ language: event.target.value as Locale })
                      }
                    >
                      {LOCALES.map((locale) => (
                        <option key={locale.id} value={locale.id}>
                          {locale.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <Wand2 size={18} />
                    </span>
                    <div>
                      <h3>{tt("Formatage automatique")}</h3>
                      <p>
                        {tt(
                          "Ajoute les séparateurs pendant la saisie des numéros.",
                        )}
                      </p>
                    </div>
                  </div>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.autoFormat}
                      onChange={(event) =>
                        updateSettings({ autoFormat: event.target.checked })
                      }
                    />
                    <span>{tt("Formater automatiquement les numéros")}</span>
                  </label>
                  <p className="field__hint">
                    {tt(
                      "IBAN par groupes de quatre, cartes bancaires, téléphones français et codes de routage. Les valeurs enregistrées restent nettoyées de la même façon.",
                    )}
                  </p>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <ListChecks size={18} />
                    </span>
                    <div>
                      <h3>{tt("Premiers pas")}</h3>
                      <p>
                        {tt(
                          "La carte « Premiers pas » de l’accueil vous aide à importer vos mots de passe, installer l’extension et prévoir la récupération.",
                        )}
                      </p>
                    </div>
                  </div>
                  {stepsHiddenInSettings ? (
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => {
                        setFirstStepsHidden(false)
                        setStepsHiddenInSettings(false)
                      }}
                    >
                      {tt("Réafficher les premiers pas")}
                    </button>
                  ) : (
                    <p className="field__hint">
                      {tt("La carte « Premiers pas » est affichée sur l’accueil.")}
                    </p>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <SlidersHorizontal size={18} />
                    </span>
                    <div>
                      <h3>{tt("Apparence")}</h3>
                      <p>{tt("Thème, densité de la liste et taille du texte.")}</p>
                    </div>
                  </div>
                  <label className="field field--full">
                    <span className="field__label">{tt("Apparence")}</span>
                    <select
                      className="input"
                      value={settings.theme}
                      onChange={(event) =>
                        updateSettings({ theme: event.target.value as ThemePreference })
                      }
                    >
                      <option value="dark">{tt("Sombre")}</option>
                      <option value="light">{tt("Clair")}</option>
                      <option value="system">{tt("Suivre le système")}</option>
                    </select>
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt("Densité")}</span>
                    <select
                      className="input"
                      value={settings.density}
                      onChange={(event) =>
                        updateSettings({
                          density: event.target.value as DensityPreference,
                        })
                      }
                    >
                      <option value="comfortable">{tt("Confortable")}</option>
                      <option value="compact">{tt("Compacte")}</option>
                    </select>
                  </label>
                  <label className="field field--full">
                    <span className="field__label">{tt("Taille du texte")}</span>
                    <select
                      className="input"
                      value={settings.textSize}
                      onChange={(event) =>
                        updateSettings({
                          textSize: event.target.value as TextSizePreference,
                        })
                      }
                    >
                      <option value="standard">{tt("Standard")}</option>
                      <option value="large">{tt("Grande")}</option>
                      <option value="xlarge">{tt("Très grande")}</option>
                    </select>
                  </label>
                </section>

                <p className="settings__about">
                  Coffre v{__APP_VERSION__} · GPL-3.0 · format de coffre v{file?.version ?? '—'}.
                  Aucune donnée n’est transmise. Le modèle de sécurité est décrit dans{' '}
                  <code>docs/SECURITY.md</code>.
                </p>
              </section>
            )}

            {page === 'sync' && <SyncSettings />}

            {page === 'security' && (
              <section className="settings__page" aria-labelledby="settings-security">
                <div className="settings__page-head">
                  <div>
                    <h3 id="settings-security">{tt("Sécurité")}</h3>
                    <p>{tt("Mot de passe maître, récupération et trousseau du système.")}</p>
                  </div>
                </div>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <KeyRound size={18} />
                    </span>
                    <div>
                      <h3>{tt("Mot de passe maître")}</h3>
                      <p>
                        Le changer ré-enveloppe les clés de coffre, sans réchiffrer les
                        éléments.
                      </p>
                    </div>
                  </div>

                  <div className="form-grid">
                    <label className="field field--full">
                      <span className="field__label">{tt("Mot de passe actuel")}</span>
                      <input
                        className="input"
                        type="password"
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        autoComplete="current-password"
                      />
                    </label>
                    <label className="field">
                      <span className="field__label">{tt("Nouveau mot de passe")}</span>
                      <input
                        className="input"
                        type="password"
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        autoComplete="new-password"
                        placeholder={tt('12 caractères minimum')}
                      />
                      {newPassword && <PasswordStrength entropy={entropy} showEntropy />}
                    </label>
                    <label className="field">
                      <span className="field__label">{tt("Confirmer")}</span>
                      <input
                        className="input"
                        type="password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        autoComplete="new-password"
                      />
                      {confirmPassword && !passwordsMatch && (
                        <span className="field__hint field__hint--error">
                          Les mots de passe ne correspondent pas.
                        </span>
                      )}
                    </label>
                  </div>

                  {passwordError && (
                    <p className="form-error" role="alert">
                      <AlertTriangle size={16} />
                      {passwordError}
                    </p>
                  )}
                  {passwordDone && (
                    <p className="form-success" role="status">
                      <Check size={16} />
                      Mot de passe modifié. Il sera demandé au prochain déverrouillage.
                    </p>
                  )}

                  <div className="settings-actions">
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => void change()}
                      disabled={passwordBusy}
                    >
                      {passwordBusy ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <KeyRound size={16} />
                      )}
                      {passwordBusy ? 'Modification…' : 'Modifier le mot de passe'}
                    </button>
                  </div>

                  {file && (
                    <div className="kdf-info">
                      <span>
                        <strong>Argon2id</strong> ·{' '}
                        {Math.round(file.kdf.memoryKiB / 1024)} Mio · {file.kdf.iterations}{' '}
                        itérations · {file.kdf.parallelism} threads
                      </span>
                      <small>{tt("Sel unique par coffre, clé AES de 256 bits.")}</small>
                    </div>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <KeyRound size={18} />
                    </span>
                    <div>
                      <h3>{tt("Phrase de récupération")}</h3>
                      <p>{tt("Une seconde clé optionnelle, jamais stockée en clair.")}</p>
                    </div>
                  </div>

                  {file?.recovery ? (
                    <p className="settings-copy">
                      <ShieldCheck size={15} /> Phrase configurée le{' '}
                      <strong>{formatDateTime(file.recovery.createdAt)}</strong>. Elle permet
                      de choisir un nouveau mot de passe maître en cas d’oubli.
                    </p>
                  ) : (
                    <p className="settings-copy">
                      Aucune phrase n’est configurée. Sans elle, perdre le mot de passe
                      maître revient à perdre les données.
                    </p>
                  )}

                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setShowRecovery(true)}
                    >
                      <KeyRound size={16} />
                      {file?.recovery ? 'Gérer la phrase' : 'Configurer une phrase'}
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <FileKey2 size={18} />
                    </span>
                    <div>
                      <h3>{tt("Kit d’urgence")}</h3>
                      <p>{tt("Parts imprimables de la clé de récupération, avec QR codes.")}</p>
                    </div>
                  </div>

                  <p className="settings-copy">
                    Document papier avec des parts Shamir de la clé de récupération.
                  </p>
                  <details className="settings-help">
                    <summary>{tt("En savoir plus")}</summary>
                    <p>
                      Par exemple, trois parts sur cinq sont nécessaires : confiez-les à des
                      personnes différentes. Chaque part seule ne révèle rien, et les parts
                      ne remplacent pas une sauvegarde du fichier <code>.coffre</code>.
                    </p>
                  </details>

                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setShowEmergencyKit(true)}
                      disabled={!file?.recovery}
                    >
                      <FileKey2 size={16} />
                      Créer le kit d’urgence
                    </button>
                  </div>
                  {!file?.recovery && (
                    <p className="field__hint">
                      Configurez d’abord une phrase de récupération.
                    </p>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <History size={18} />
                    </span>
                    <div>
                      <h3>{tt("Historique du générateur")}</h3>
                      <p>
                        {tt(
                          "Les mots de passe générés restent chiffrés dans le coffre.",
                        )}
                      </p>
                    </div>
                  </div>

                  <label className="field">
                    <span className="field__label">{tt("Conservation")}</span>
                    <select
                      className="input"
                      value={settings.generatorHistoryRetentionDays}
                      onChange={(event) => {
                        const days = Number(event.target.value)
                        updateSettings({ generatorHistoryRetentionDays: days })
                        void purgeGeneratorHistory(days)
                          .then(() =>
                            toast(
                              days === 0
                                ? tt('Historique du générateur effacé')
                                : tt('Historique du générateur purgé'),
                              'success',
                            ),
                          )
                          .catch(() => undefined)
                      }}
                    >
                      <option value={0}>{tt("Désactivé")}</option>
                      <option value={1}>{tt("1 jour")}</option>
                      <option value={7}>{tt("7 jours")}</option>
                      <option value={30}>{tt("30 jours")}</option>
                    </select>
                  </label>
                  <p className="settings-copy">
                    {generatorHistory.filter((entry) => entry.state === 'available').length}{' '}
                    {tt("entrée(s) disponible(s) dans l’historique.")}
                  </p>

                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => {
                        void clearGeneratorHistory()
                          .then(() =>
                            toast(tt('Historique du générateur effacé'), 'success'),
                          )
                          .catch(() => undefined)
                      }}
                      disabled={
                        !generatorHistory.some(
                          (entry) => entry.state === 'available',
                        )
                      }
                    >
                      <Trash2 size={16} />
                      {tt("Tout effacer")}
                    </button>
                  </div>
                </section>

                {keychainAvailable() && (
                  <section className="settings-section">
                    <div className="settings-section__head">
                      <span className="settings-section__icon">
                        <Fingerprint size={18} />
                      </span>
                      <div>
                        <h3>
                          {isMobileRuntime()
                            ? tt('Déverrouillage rapide')
                            : tt('Trousseau du système')}
                        </h3>
                        <p>
                          {isMobileRuntime()
                            ? tt('Empreinte digitale ou biométrie de l’appareil.')
                            : tt(
                                'Déverrouillage rapide par le trousseau de l’appareil.',
                              )}
                        </p>
                      </div>
                    </div>

                    {biometricsReady && (
                      <>
                        <label className="checkbox">
                          <input
                            type="checkbox"
                            checked={settings.biometricUnlock}
                            onChange={(event) => {
                              const enabled = event.target.checked
                              updateSettings({
                                biometricUnlock: enabled,
                                ...(enabled ? { keychainUnlock: false } : {}),
                              })
                            }}
                          />
                          <span>
                            {isMobileRuntime()
                              ? tt('Déverrouiller avec l’empreinte digitale')
                              : tt(
                                  'Déverrouiller avec la biométrie (Touch ID / Windows Hello)',
                                )}
                          </span>
                        </label>
                        <details className="settings-help">
                          <summary>{tt("En savoir plus")}</summary>
                          <p>
                            {isMobileRuntime()
                              ? tt(
                                  'La clé maîtresse est chiffrée par Android Keystore et n’est déchiffrée qu’après une authentification biométrique réussie.',
                                )
                              : tt(
                                  'La clé maîtresse est rangée dans un trousseau biométrique séparé et n’est libérée qu’après une authentification réussie. La clé reste en place pendant le verrouillage pour permettre le déverrouillage rapide, puis elle est supprimée si l’option est désactivée ou le coffre réinitialisé.',
                                )}
                          </p>
                        </details>
                        {settings.biometricUnlock && (
                          <div className="settings-actions settings-actions--start">
                            <button
                              type="button"
                              className="button button--secondary"
                              onClick={() => void resetBiometric()}
                              disabled={biometricBusy}
                            >
                              {biometricBusy ? (
                                <LoaderCircle size={16} className="spin" />
                              ) : (
                                <Fingerprint size={16} />
                              )}
                              {biometricBusy
                                ? 'Réinitialisation…'
                                : 'Réinitialiser le déverrouillage biométrique'}
                            </button>
                          </div>
                        )}
                        <div className="settings-divider" />
                      </>
                    )}

                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={settings.keychainUnlock}
                        disabled={settings.biometricUnlock}
                        onChange={(event) =>
                          updateSettings({ keychainUnlock: event.target.checked })
                        }
                      />
                      <span>
                        Mémoriser la clé maîtresse dans le trousseau du système
                        {settings.biometricUnlock
                          ? ` ${tt('(remplacé par la biométrie)')}`
                          : ''}
                      </span>
                    </label>
                    <details className="settings-help">
                      <summary>{tt("En savoir plus")}</summary>
                      <p>
                        La clé est conservée hors du coffre, protégée par votre session
                        système, puis supprimée dès que le coffre est verrouillé. Le
                        déverrouillage rapide s’applique donc après un rechargement ou un
                        redémarrage de l’application.
                      </p>
                    </details>
                  </section>
                )}

                {isAndroidRuntime() && <AndroidPasskeysSettings />}

                {isAndroidRuntime() && (
                  <section className="settings-section">
                    <div className="settings-section__head">
                      <span className="settings-section__icon">
                        <EyeOff size={18} />
                      </span>
                      <div>
                        <h3>{tt('Captures d’écran')}</h3>
                        <p>
                          {tt(
                            'Masque le coffre dans les captures, les enregistrements et l’aperçu des applications récentes.',
                          )}
                        </p>
                      </div>
                    </div>

                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={settings.androidSecureScreen}
                        onChange={(event) =>
                          updateSettings({
                            androidSecureScreen: event.target.checked,
                          })
                        }
                      />
                      <span>
                        {tt('Bloquer les captures d’écran et l’enregistrement')}
                      </span>
                    </label>
                    <p className="field__hint">
                      {tt(
                        'Actif par défaut. Le réglage est appliqué dès le démarrage de l’application.',
                      )}
                    </p>
                    <details className="settings-help">
                      <summary>{tt('En savoir plus')}</summary>
                      <p>
                        {tt(
                          'Le blocage utilise FLAG_SECURE d’Android. Désactivez-le si vous devez capturer ou partager l’écran de Coffre ; un appareil rooté ou un outil de capture privilégié peut contourner cette protection.',
                        )}
                      </p>
                    </details>
                  </section>
                )}

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <KeyRound size={18} />
                    </span>
                    <div>
                      <h3>{tt('Clé de sécurité FIDO2')}</h3>
                      <p>{tt('Déverrouillage par FIDO2/PRF, sans mot de passe.')}</p>
                    </div>
                  </div>

                  {file?.prf ? (
                    <p className="settings-copy">
                      Clé configurée le{' '}
                      <strong>{formatDateTime(file.prf.createdAt)}</strong>. Le
                      mot de passe maître reste requis après tout changement de
                      clé ou de fichier.
                    </p>
                  ) : (
                    <p className="settings-copy">
                      Configurez une clé compatible PRF (YubiKey 5, clé de
                      plateforme récente) pour déverrouiller ce coffre sans
                      saisir le mot de passe.
                    </p>
                  )}

                  <div className="settings-actions settings-actions--start">
                    {file?.prf ? (
                      <button
                        type="button"
                        className="button button--secondary"
                        onClick={() => void revokePrf()}
                        disabled={prfBusy}
                      >
                        {prfBusy ? (
                          <LoaderCircle size={16} className="spin" />
                        ) : (
                          <Trash2 size={16} />
                        )}
                        {prfBusy ? tt('Révocation…') : tt('Révoquer la clé')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button button--secondary"
                        onClick={() => void setupPrf()}
                        disabled={prfBusy || !prfSupported()}
                      >
                        {prfBusy ? (
                          <LoaderCircle size={16} className="spin" />
                        ) : (
                          <KeyRound size={16} />
                        )}
                        {prfBusy ? tt('Configuration…') : tt('Configurer une clé')}
                      </button>
                    )}
                  </div>
                  <details className="settings-help">
                    <summary>{tt('En savoir plus')}</summary>
                    <p>
                      {tt(
                        'La sortie PRF de la clé dérive une KEK qui scelle la clé maîtresse dans le fichier. Le mot de passe maître reste le secret racine ; l’enveloppe est révocable et supprimée lors d’un changement de mot de passe ou d’une récupération.',
                      )}
                    </p>
                  </details>
                </section>

                <SshAgentSettings />

                <SharingSettings />

                <EmergencyAccessSettings />

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <ShieldAlert size={18} />
                    </span>
                    <div>
                      <h3>{tt("Fuites connues")}</h3>
                      <p>{tt("Surveillance optionnelle en k-anonymat.")}</p>
                    </div>
                  </div>

                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.breachCheck}
                      onChange={(event) =>
                        updateSettings({ breachCheck: event.target.checked })
                      }
                    />
                    <span>
                      {tt(
                        "Vérifier mes mots de passe dans les fuites connues (Have I Been Pwned)",
                      )}
                    </span>
                  </label>
                  <details className="settings-help">
                    <summary>{tt("En savoir plus")}</summary>
                    <p>
                      Le mot de passe est haché localement en SHA-1 ; seuls les 5
                      premiers caractères hexadécimaux sont envoyés à
                      api.pwnedpasswords.com avec l’en-tête <code>Add-Padding</code>.
                      Le hash complet et le mot de passe ne quittent jamais
                      l’appareil. Aucun résultat n’est persisté : ils disparaissent au
                      rechargement.
                      Sur desktop, la requête passe par une commande Rust ; sur le
                      Web, cet hôte est le seul ajouté à la CSP.
                    </p>
                  </details>
                  <p className="field__hint">
                    Désactivé par défaut. La vérification ne démarre que lorsque
                    vous la lancez depuis le tableau de bord Sécurité.
                  </p>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <ShieldAlert size={18} />
                    </span>
                    <div>
                      <h3>{tt('Code 2FA et mot de passe au même endroit')}</h3>
                      <p>
                        {tt(
                          'Signaler les connexions qui portent les deux facteurs dans le même élément.',
                        )}
                      </p>
                    </div>
                  </div>

                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.passwordTotpColocationAlert}
                      onChange={(event) =>
                        updateSettings({
                          passwordTotpColocationAlert: event.target.checked,
                        })
                      }
                    />
                    <span>
                      {tt(
                        'M’avertir quand un mot de passe et son code 2FA sont dans le même élément',
                      )}
                    </span>
                  </label>
                  <details className="settings-help">
                    <summary>{tt('En savoir plus')}</summary>
                    <p>
                      {tt(
                        'Quand cette option est activée, la fiche d’une connexion portant à la fois un mot de passe et un secret TOTP affiche un avertissement explicite et propose de déplacer le seul code 2FA vers un autre coffre du même fichier. Le déplacement est confirmé avant exécution, ne montre jamais le secret, et le retrait reste réversible depuis l’historique de l’élément source. Le calcul du score de sécurité ne change pas.',
                      )}
                    </p>
                  </details>
                  <p className="field__hint">
                    {tt(
                      'Désactivé par défaut. Aucun signalement n’est affiché tant que l’option est éteinte.',
                    )}
                  </p>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <Activity size={18} />
                    </span>
                    <div>
                      <h3>{tt('Diagnostics locaux')}</h3>
                      <p>
                        {tt(
                          'Instantané local à la demande, sans aucun envoi.',
                        )}
                      </p>
                    </div>
                  </div>

                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={settings.diagnosticsEnabled}
                      onChange={(event) =>
                        updateSettings({ diagnosticsEnabled: event.target.checked })
                      }
                    />
                    <span>{tt('Activer les diagnostics locaux')}</span>
                  </label>
                  <details className="settings-help">
                    <summary>{tt('En savoir plus')}</summary>
                    <p>
                      {tt(
                        'Quand cette option est activée, le bouton ci-dessous génère un fichier JSON téléchargé localement sur votre appareil. Il ne contient qu’une liste fixe de champs non sensibles : version de l’application, plateforme, version du format du coffre ouvert, nombre de coffres, d’éléments, d’éléments en corbeille et de pièces jointes avec leur taille totale, et la seule présence de la phrase de récupération, de la clé de sécurité et de l’intégrité du fichier. Jamais de titres, d’identifiants, d’URL, de noms de fichiers, de chemins, de mots de passe ni de messages d’erreur. Aucun journal d’erreurs n’est joint : l’application n’en conserve pas en mémoire. Rien n’est envoyé sur le réseau, dans aucun cas.',
                      )}
                    </p>
                  </details>
                  {settings.diagnosticsEnabled && (
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={generateDiagnosticsSnapshot}
                    >
                      {tt('Générer l’instantané')}
                    </button>
                  )}
                  <p className="field__hint">
                    {tt(
                      'Désactivé par défaut. L’instantané n’est généré que lorsque vous cliquez sur le bouton, et il n’est jamais envoyé.',
                    )}
                  </p>
                </section>
              </section>
            )}

            {page === 'backup' && (
              <section className="settings__page" aria-labelledby="settings-backup">
                <div className="settings__page-head">
                  <div>
                    <h3 id="settings-backup">{tt("Sauvegarde et import")}</h3>
                    <p>{tt("Exports chiffrés, exports CSV et imports depuis d’autres outils.")}</p>
                  </div>
                </div>

                <section
                  className="settings-section"
                  data-migration-wizard
                  data-migration-step={migrationStep}
                >
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <FileSpreadsheet size={18} />
                    </span>
                    <div>
                      <h3>{tt('Assistant de migration')}</h3>
                      <p>
                        {tt(
                          'De l’ancien gestionnaire au coffre, sans rien écrire avant votre confirmation explicite.',
                        )}
                      </p>
                    </div>
                  </div>

                  <ol className="onboarding-steps migration-steps" aria-label={tt('Étapes')}>
                    {migrationStepTitles.map((title, index) => (
                      <li
                        key={title}
                        className={`onboarding-step${index + 1 < migrationStep ? ' is-done' : ''}${index + 1 === migrationStep ? ' is-active' : ''}`}
                        aria-current={index + 1 === migrationStep ? 'step' : undefined}
                      >
                        <span className="onboarding-step__number" aria-hidden="true">
                          {migrationStep > index + 1 ? '✓' : index + 1}
                        </span>
                        <h3>{title}</h3>
                      </li>
                    ))}
                  </ol>

                  {abandonConfirm && (
                    <div className="import-report" role="alertdialog" aria-label={tt('Abandonner l’import ?')}>
                      <p>
                        <strong>{tt('Abandonner l’import ?')}</strong>{' '}
                        {tt(
                          'Le fichier lu et le mot de passe d’export ne sont pas conservés : rien n’est écrit dans le coffre.',
                        )}
                      </p>
                      <div className="settings-actions settings-actions--start">
                        <button
                          type="button"
                          className="button button--primary"
                          onClick={() => {
                            setAbandonConfirm(false)
                            setAbandonClosesAfterReset(false)
                          }}
                        >
                          {tt('Continuer l’import')}
                        </button>
                        <button
                          type="button"
                          className="button button--danger"
                          onClick={confirmMigrationAbandon}
                        >
                          {tt('Abandonner')}
                        </button>
                      </div>
                    </div>
                  )}

                  {migrationStep === 1 && (
                    <>
                      <p className="settings-copy">
                        {tt(
                          'Choisissez d’où vient votre fichier. Si vous ne savez pas, choisissez « Je ne sais pas / autre CSV » : le format sera détecté à la lecture.',
                        )}
                      </p>
                      <div className="migration-managers">
                        {IMPORT_SOURCES.map((source) => (
                          <label key={source} className="checkbox">
                            <input
                              type="radio"
                              name="migration-manager"
                              checked={migrationManager === source}
                              onChange={() => setMigrationManager(source)}
                            />
                            <span>
                              <strong>{importSourceLabel(source)}</strong>
                              {' — '}
                              {migrationManagerHints[source]}
                            </span>
                          </label>
                        ))}
                        <label className="checkbox">
                          <input
                            type="radio"
                            name="migration-manager"
                            checked={migrationManager === 'unknown'}
                            onChange={() => setMigrationManager('unknown')}
                          />
                          <span>
                            <strong>{tt('Je ne sais pas / autre CSV')}</strong>
                            {' — '}
                            {tt('le format sera détecté après lecture du fichier')}
                          </span>
                        </label>
                      </div>
                    </>
                  )}

                  {migrationStep === 2 && (
                    <>
                      <p className="settings-copy">{migrationInstruction()}</p>
                      {migrationManager === 'bitwarden' && (
                        <div className="migration-protected">
                          <strong>{tt('Préférer l’export protégé')}</strong>
                          <p>
                            {tt(
                              'Exportez le JSON protégé par un mot de passe dédié : Coffre le déchiffre ici, en mémoire seulement, avec ce mot de passe seul. Évitez l’export lié au compte Bitwarden, que Coffre ne peut pas lire.',
                            )}
                          </p>
                        </div>
                      )}
                      {(migrationManager === 'unknown' ||
                        migrationManager === 'generic' ||
                        migrationManager === 'lastpass' ||
                        migrationManager === 'chromium' ||
                        migrationManager === 'firefox' ||
                        migrationManager === 'safari' ||
                        migrationManager === 'nordpass' ||
                        migrationManager === 'keeper' ||
                        migrationManager === 'roboform' ||
                        migrationManager === 'safeincloud') && (
                        <p className="settings-copy">
                          {tt(
                            'Un export CSV est en clair : gardez le fichier le moins longtemps possible et supprimez-le à la fin (étape 7).',
                          )}
                        </p>
                      )}

                      <label className="file-drop">
                        <input
                          type="file"
                          accept=".json,.csv,.xml,.1pux,.cxf,application/json,text/csv,application/xml,text/xml"
                          onChange={(event) => {
                            void selectSourceFile(event.target.files?.[0] ?? null)
                            event.target.value = ''
                          }}
                          disabled={sourceBusy}
                        />
                        <Upload size={20} />
                        <span>
                          {sourceFile
                            ? sourceFile.name
                            : tt('Choisir le fichier exporté')}
                        </span>
                        <small>
                          {tt(
                            'Le fichier est lu ici, en mémoire seulement : ni conservé, ni envoyé.',
                          )}
                        </small>
                      </label>

                      <label className="field">
                        <span className="field__label">{tt('Coffre de destination')}</span>
                        <select
                          className="input"
                          value={activeSourceVaultId}
                          onChange={(event) => void changeSourceVault(event.target.value)}
                          disabled={sourceBusy || sourceDecryptBusy}
                        >
                          {vaults.map((vault) => (
                            <option key={vault.id} value={vault.id}>
                              {vault.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {sourceNeedsBwPassword && (
                        <div className="form-grid">
                          <label className="field field--full">
                            <span className="field__label">
                              {tt('Mot de passe de l’export Bitwarden')}
                            </span>
                            <input
                              className="input"
                              type="password"
                              value={sourceBwPassword}
                              onChange={(event) => setSourceBwPassword(event.target.value)}
                              autoComplete="off"
                              disabled={sourceDecryptBusy}
                            />
                            <span className="field__hint">
                              {tt(
                                'Mot de passe dédié choisi lors de l’export dans Bitwarden, distinct du mot de passe maître de ce coffre. Le fichier est déchiffré ici, en mémoire seulement.',
                              )}
                            </span>
                          </label>
                          <div className="settings-actions">
                            <button
                              type="button"
                              className="button button--primary"
                              onClick={() => void decryptSourceExport()}
                              disabled={sourceDecryptBusy || !sourceBwPassword}
                            >
                              {sourceDecryptBusy ? (
                                <LoaderCircle size={16} className="spin" />
                              ) : (
                                <Upload size={16} />
                              )}
                              {sourceDecryptBusy
                                ? tt('Déchiffrement…')
                                : tt('Lire l’export protégé')}
                            </button>
                          </div>
                        </div>
                      )}

                      {sourceError && (
                        <p className="form-error" role="alert">
                          <AlertTriangle size={16} />
                          {sourceError}
                        </p>
                      )}

                      {sourceItems && migrationPreview && (
                        <div className="import-summary">
                          <strong>{migrationPreview.total}</strong>
                          <span>
                            {tt('{count} éléments détectés · {format} {source}')
                              .replace('{count}', String(migrationPreview.total))
                              .replace('{format}', migrationFormatLabel(migrationPreview.format))
                              .replace('{source}', importSourceLabel(migrationPreview.source))}
                          </span>
                        </div>
                      )}
                    </>
                  )}

                  {migrationStep === 3 && (
                    <>
                      {migrationPreview ? (
                        <>
                          <div className="import-summary">
                            <strong>{migrationPreview.total}</strong>
                            <span>
                              {tt('{count} éléments détectés · {format} {source}')
                                .replace('{count}', String(migrationPreview.total))
                                .replace('{format}', migrationFormatLabel(migrationPreview.format))
                                .replace('{source}', importSourceLabel(migrationPreview.source))}
                              {migrationDuplicateIndexes.size === 1
                                ? tt(' · 1 doublon')
                                : migrationDuplicateIndexes.size > 1
                                  ? tt(' · {count} doublons').replace(
                                      '{count}',
                                      String(migrationDuplicateIndexes.size),
                                    )
                                  : ''}
                            </span>
                          </div>
                          <div className="migration-bytype">
                            {migrationPreview.byType.map((entry) => (
                              <span key={entry.type}>
                                {migrationTypeLabels[entry.type]} : {entry.count}
                              </span>
                            ))}
                            {migrationPreview.attachmentCount > 0 && (
                              <span>
                                {tt('{count} pièces jointes détectées').replace(
                                  '{count}',
                                  String(migrationPreview.attachmentCount),
                                )}
                              </span>
                            )}
                          </div>
                          <ul className="migration-preview-list">
                            {migrationPreview.entries.map((entry) => (
                              <li key={entry.index} data-import-preview-item={entry.index}>
                                <strong>{entry.title || tt('(sans titre)')}</strong>
                                {entry.identifier && <span>{entry.identifier}</span>}
                                <span>{migrationTypeLabels[entry.type]}</span>
                                {entry.attachments.length > 0 && (
                                  <span>
                                    {tt('Pièces jointes : {list}').replace(
                                      '{list}',
                                      entry.attachments
                                        .map((a) => `${a.name} (${formatBytes(a.size)})`)
                                        .join(' · '),
                                    )}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                          {migrationPreview.warnings.length > 0 && (
                            <ul className="import-warnings">
                              {migrationPreview.warnings.map((warning, index) => (
                                <li key={index}>{warning}</li>
                              ))}
                            </ul>
                          )}
                          <p className="settings-copy">
                            <strong>
                              {tt('Rien n’est écrit dans le coffre à ce stade.')}
                            </strong>{' '}
                            {tt(
                              'Vous pourrez abandonner avant la confirmation (étapes 1 à 5).',
                            )}
                          </p>
                        </>
                      ) : (
                        <p className="settings-copy">
                          {tt('Choisissez d’abord un fichier à l’étape 2.')}
                        </p>
                      )}
                    </>
                  )}

                  {migrationStep === 4 && (
                    <>
                      {migrationPreview && sourceItems ? (
                        migrationDuplicateIndexes.size === 0 ? (
                          <>
                            <p className="settings-copy">
                              {tt('Aucun doublon détecté dans le coffre de destination.')}
                            </p>
                            <p className="settings-copy">
                              {tt('{count} éléments seront importés.').replace(
                                '{count}',
                                String(sourceItems.items.length),
                              )}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="settings-copy">
                              {tt(
                                'Ces éléments existent déjà dans le coffre de destination. Le choix par défaut est « Ignorer ».',
                              )}
                            </p>
                            {[...migrationDuplicateIndexes]
                              .sort((a, b) => a - b)
                              .map((index) => {
                                const entry = migrationPreview.entries[index]
                                const choice = duplicateChoices[index] ?? 'skip'
                                return (
                                  <div
                                    key={index}
                                    className="migration-duplicate"
                                    data-migration-duplicate={index}
                                  >
                                    <strong>{entry.title || tt('(sans titre)')}</strong>
                                    {entry.identifier && <span>{entry.identifier}</span>}
                                    <label className="checkbox">
                                      <input
                                        type="radio"
                                        name={`migration-duplicate-${index}`}
                                        checked={choice === 'skip'}
                                        onChange={() =>
                                          setDuplicateChoices((prev) => ({
                                            ...prev,
                                            [index]: 'skip',
                                          }))
                                        }
                                      />
                                      <span>
                                        <strong>{tt('Ignorer')}</strong> {tt('(défaut)')}
                                      </span>
                                    </label>
                                    <label className="checkbox">
                                      <input
                                        type="radio"
                                        name={`migration-duplicate-${index}`}
                                        checked={choice === 'copy'}
                                        onChange={() =>
                                          setDuplicateChoices((prev) => ({
                                            ...prev,
                                            [index]: 'copy',
                                          }))
                                        }
                                      />
                                      <span>{tt('Importer une copie')}</span>
                                    </label>
                                    {choice === 'copy' && (
                                      <p className="field__hint">
                                        {tt('Nom dans le coffre : {title}').replace(
                                          '{title}',
                                          (entry.title || '') + tt(' (copie)'),
                                        )}
                                      </p>
                                    )}
                                  </div>
                                )
                              })}
                            <p className="field__hint">
                              {tt(
                                'Aucun élément n’est remplacé : « Importer une copie » crée un élément distinct, avec le nom suffixé ci-dessus.',
                              )}
                            </p>
                          </>
                        )
                      ) : (
                        <p className="settings-copy">
                          {tt('Lisez d’abord un fichier à l’étape 2.')}
                        </p>
                      )}
                    </>
                  )}

                  {migrationStep === 5 && (
                    <>
                      {migrationFinal && sourceVault ? (
                        <>
                          <div className="import-summary">
                            <strong>{migrationFinal.drafts.length}</strong>
                            <span>
                              {tt('éléments seront ajoutés à {vault}').replace(
                                '{vault}',
                                sourceVault.name,
                              )}
                              {migrationFinal.skippedDuplicateIndexes.length === 1
                                ? tt(' · 1 doublon ignoré')
                                : migrationFinal.skippedDuplicateIndexes.length > 1
                                  ? tt(' · {count} doublons ignorés').replace(
                                      '{count}',
                                      String(migrationFinal.skippedDuplicateIndexes.length),
                                    )
                                  : ''}
                              {migrationFinal.copiedDuplicateIndexes.length === 1
                                ? tt(' · 1 copie importée')
                                : migrationFinal.copiedDuplicateIndexes.length > 1
                                  ? tt(' · {count} copies importées').replace(
                                      '{count}',
                                      String(migrationFinal.copiedDuplicateIndexes.length),
                                    )
                                  : ''}
                              {migrationRemap.attachments.length > 0
                                ? tt(' · {count} pièces jointes avec leurs éléments').replace(
                                    '{count}',
                                    String(migrationRemap.attachments.length),
                                  )
                                : ''}
                            </span>
                          </div>
                          <p className="settings-copy">
                            {tt('Coffre de destination')} :{' '}
                            <strong>{sourceVault.name}</strong>
                          </p>
                          {migrationFinal.drafts.length === 0 && (
                            <p className="field__hint">
                              {tt(
                                'Tous les éléments de ce fichier sont déjà présents et ignorés. Revenez à l’étape précédente pour importer une copie, ou abandonnez.',
                              )}
                            </p>
                          )}
                          <label className="checkbox">
                            <input
                              type="checkbox"
                              checked={migrationConfirmed}
                              onChange={(event) =>
                                setConfirmedSignature(
                                  event.target.checked ? migrationSignature : null,
                                )
                              }
                              disabled={sourceBusy}
                            />
                            <span>
                              <strong>{tt('Je confirme')}</strong>{' '}
                              {tt(
                                'importer ces éléments dans ce coffre. Cette confirmation explicite est l’étape d’écriture : avant elle, tout abandon ne change rien.',
                              )}
                            </span>
                          </label>
                        </>
                      ) : (
                        <p className="settings-copy">
                          {tt('Lisez d’abord un fichier à l’étape 2.')}
                        </p>
                      )}
                    </>
                  )}

                  {migrationStep === 6 && (
                    <>
                      {migrationReport ? (
                        <>
                          <div className="import-report" role="status">
                            <p>
                              <Check size={16} />
                              {migrationReport.imported === 1
                                ? tt('1 élément ajouté au coffre.')
                                : tt('{count} éléments ajoutés au coffre.').replace(
                                    '{count}',
                                    String(migrationReport.imported),
                                  )}
                            </p>
                          </div>
                          {migrationReport.groups.length === 0 ? (
                            <p className="settings-copy">
                              {tt(
                                'Tout a été repris : aucun élément, champ ni pièce jointe n’a été ignoré.',
                              )}
                            </p>
                          ) : (
                            migrationReport.groups.map((group) => (
                              <div key={group.reason}>
                                <h4 className="settings-subtitle">
                                  {group.reason === 'duplicate'
                                    ? tt('Doublons ignorés')
                                    : group.reason === 'attachment'
                                      ? tt('Pièces jointes non reprises')
                                      : tt('Avertissements généraux du fichier')}
                                </h4>
                                <ul className="import-warnings">
                                  {group.entries.map((entry, index) => (
                                    <li key={index} data-non-repris>
                                      <strong>
                                        {group.reason === 'duplicate'
                                          ? tt('Doublon ignoré')
                                          : group.reason === 'attachment'
                                            ? tt('Pièce jointe non reprise')
                                            : tt('Avertissement')}
                                      </strong>
                                      {entry.title && <> — {entry.title}</>}
                                      {entry.identifier && <> ({entry.identifier})</>}
                                      {entry.detail && (
                                        <>
                                          {' : '}
                                          {entry.detail}
                                          {entry.size !== undefined &&
                                            ` (${formatBytes(entry.size)})`}
                                        </>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))
                          )}
                        </>
                      ) : (
                        <p className="settings-copy">
                          {tt('Aucun import terminé pour le moment.')}
                        </p>
                      )}
                    </>
                  )}

                  {migrationStep === 7 && (
                    <>
                      <div className="import-report" role="status">
                        <p>
                          <AlertTriangle size={16} />
                          <strong>{tt('Supprimez le fichier exporté.')}</strong>
                        </p>
                      </div>
                      <p className="settings-copy">
                        {tt(
                          'C’est un fichier qui contient vos secrets en clair (ou protégé par un mot de passe dédié) : supprimez-le de vos Téléchargements, du Bureau et de la Corbeille.',
                        )}
                      </p>
                      <ul className="import-warnings">
                        <li>
                          {tt('Ne le laissez pas dans un dossier synchronisé.')}
                        </li>
                        <li>
                          {tt(
                            'Si vous fermez cet assistant avant de l’avoir supprimé, ce rappel réapparaîtra sur l’accueil jusqu’à ce que vous l’acquittiez.',
                          )}
                        </li>
                      </ul>
                    </>
                  )}

                  <div className="settings-actions">
                    {migrationStep <= 5 && (
                      <button
                        type="button"
                        className="button button--ghost"
                        onClick={requestMigrationAbandon}
                        disabled={sourceBusy}
                      >
                        {tt('Abandonner — rien n’est écrit')}
                      </button>
                    )}
                    {(migrationStep === 2 || migrationStep === 3 || migrationStep === 4 || migrationStep === 5) && (
                      <button
                        type="button"
                        className="button button--secondary"
                        onClick={() => setMigrationStep((step) => step - 1)}
                        disabled={sourceBusy}
                      >
                        {tt('Retour')}
                      </button>
                    )}
                    {migrationStep === 1 && (
                      <button
                        type="button"
                        className="button button--primary"
                        onClick={() => setMigrationStep(2)}
                        disabled={!migrationManager}
                      >
                        {tt('Continuer')}
                      </button>
                    )}
                    {migrationStep === 2 && (
                      <button
                        type="button"
                        className="button button--primary"
                        onClick={() => setMigrationStep(3)}
                        disabled={!sourceItems || sourceBusy}
                      >
                        {tt('Voir l’aperçu')}
                      </button>
                    )}
                    {migrationStep === 3 && (
                      <button
                        type="button"
                        className="button button--primary"
                        onClick={() => setMigrationStep(4)}
                        disabled={!sourceItems}
                      >
                        {tt('Voir les doublons')}
                      </button>
                    )}
                    {migrationStep === 4 && (
                      <button
                        type="button"
                        className="button button--primary"
                        onClick={() => setMigrationStep(5)}
                        disabled={!sourceItems}
                      >
                        {tt('Continuer')}
                      </button>
                    )}
                    {migrationStep === 5 && (
                      <button
                        type="button"
                        className="button button--primary"
                        onClick={() => void runMigrationImport()}
                        disabled={
                          sourceBusy ||
                          !migrationConfirmed ||
                          !migrationFinal ||
                          migrationFinal.drafts.length === 0
                        }
                      >
                        {sourceBusy ? (
                          <LoaderCircle size={16} className="spin" />
                        ) : (
                          <Upload size={16} />
                        )}
                        {sourceBusy
                          ? tt('Importation…')
                          : tt('Importer définitivement')}
                      </button>
                    )}
                    {migrationStep === 6 && (
                      <button
                        type="button"
                        className="button button--primary"
                        onClick={() => setMigrationStep(7)}
                      >
                        {tt('Continuer')}
                      </button>
                    )}
                    {migrationStep === 7 && (
                      <>
                        <button
                          type="button"
                          className="button button--secondary"
                          onClick={() => {
                            resetMigrationWizard()
                            onClose()
                          }}
                        >
                          {tt('Fermer plus tard')}
                        </button>
                        <button
                          type="button"
                          className="button button--primary"
                          onClick={() => {
                            clearPendingMigrationDeleteReminder()
                            resetMigrationWizard()
                          }}
                        >
                          {tt('J’ai supprimé le fichier exporté')}
                        </button>
                      </>
                    )}
                  </div>
                </section>

                <BackupSettings />

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <FileKey2 size={18} />
                    </span>
                    <div>
                      <h3>{tt("Exporter le coffre")}</h3>
                      <p>{tt("Le fichier .coffre est chiffré avec votre mot de passe maître.")}</p>
                    </div>
                  </div>

                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => {
                        try {
                          exportVault()
                          const now = new Date().toISOString()
                          updateSettings({
                            backupLastRunAt: now,
                            backupLastSuccessAt: now,
                            backupLastError: null,
                          })
                          void recordActivity('export', 'Fichier .coffre')
                          toast(tt('Coffre exporté'), 'success')
                        } catch (caught) {
                          toast(
                            caught instanceof Error
                              ? caught.message
                              : tt('Export impossible'),
                            'error',
                          )
                        }
                      }}
                    >
                      <Download size={16} />
                      {tt("Exporter le coffre")}
                    </button>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setShowKdbxExport(true)}
                    >
                      <FileKey2 size={16} />
                      {tt('Exporter en KDBX')}
                    </button>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => setShowCxfExport(true)}
                    >
                      <FileKey2 size={16} />
                      {tt('Exporter en CXF')}
                    </button>
                  </div>

                  <div className="settings-divider" />

                  <h4 className="settings-subtitle">{tt("Exporter en CSV")}</h4>
                  <p className="settings-copy">
                    Le CSV est un fichier <strong>{tt("en clair")}</strong> : importez-le
                    immédiatement, puis supprimez-le.
                  </p>

                  <label className="field field--full">
                    <span className="field__label">{tt("Format CSV")}</span>
                    <select
                      className="input"
                      value={csvFormat}
                      onChange={(event) =>
                        setCsvFormat(event.target.value as CsvExportFormat)
                      }
                    >
                      <option value="apple">{tt("Mots de passe (Apple) — connexions")}</option>
                      <option value="coffre">{tt("Coffre complet — tous les éléments")}</option>
                    </select>
                  </label>

                  <label className="field field--full">
                    <span className="field__label">{tt("Mot de passe maître")}</span>
                    <input
                      className="input"
                      type="password"
                      autoComplete="current-password"
                      value={csvPassword}
                      onChange={(event) => setCsvPassword(event.target.value)}
                      aria-label={tt("Mot de passe maître pour l’export CSV")}
                    />
                  </label>

                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => void exportCsvFile()}
                      disabled={!csvPassword || csvBusy}
                    >
                      {csvBusy ? <LoaderCircle size={16} className="spin" /> : <Download size={16} />}
                      {tt("Exporter en CSV")}
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <Upload size={18} />
                    </span>
                    <div>
                      <h3>{tt("Importer un coffre")}</h3>
                      <p>{tt("Le fichier importé remplace le coffre stocké dans ce navigateur.")}</p>
                    </div>
                  </div>

                  <div className="form-grid">
                    <label className="file-drop field--full">
                      <input
                        type="file"
                        accept=".coffre,.json,application/json"
                        onChange={(event) =>
                          setImportFile(event.target.files?.[0] ?? null)
                        }
                      />
                      <Upload size={20} />
                      <span>
                        {importFile ? importFile.name : 'Choisir un fichier .coffre'}
                      </span>
                      <small>
                        {importFile
                          ? `${Math.ceil(importFile.size / 1024)} Ko`
                          : 'Le fichier reste sur cet appareil'}
                      </small>
                    </label>

                    <label className="field field--full">
                      <span className="field__label">{tt("Mot de passe du fichier")}</span>
                      <input
                        className="input"
                        type="password"
                        value={importPassword}
                        onChange={(event) => setImportPassword(event.target.value)}
                        autoComplete="off"
                      />
                    </label>
                  </div>

                  <label className="checkbox checkbox--warning">
                    <input
                      type="checkbox"
                      checked={importAcknowledged}
                      onChange={(event) => setImportAcknowledged(event.target.checked)}
                    />
                    <span>{tt("Je comprends que le coffre local actuel sera remplacé.")}</span>
                  </label>

                  {importError && (
                    <p className="form-error" role="alert">
                      <AlertTriangle size={16} />
                      {importError}
                    </p>
                  )}

                  <div className="settings-actions">
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => void importVaultFile()}
                      disabled={
                        !importFile || !importPassword || !importAcknowledged || importBusy
                      }
                    >
                      {importBusy ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Upload size={16} />
                      )}
                      {importBusy ? 'Importation…' : 'Remplacer par ce coffre'}
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <FileKey2 size={18} />
                    </span>
                    <div>
                      <h3>{tt('Importer une base KeePass (KDBX 4)')}</h3>
                      <p>{tt('Fichier .kdbx, mot de passe et éventuel fichier de clé.')}</p>
                    </div>
                  </div>

                  <div className="form-grid">
                    <label className="field field--full">
                      <span className="field__label">{tt('Fichier KDBX')}</span>
                      <input
                        className="input"
                        type="file"
                        accept=".kdbx,application/octet-stream"
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null
                          if (file && file.size > 100 * 1024 * 1024) {
                            setKdbxError(
                              tt('Fichier trop volumineux (100 Mo maximum)'),
                            )
                            return
                          }
                          setKdbxError(null)
                          setKdbxFile(file)
                        }}
                        disabled={kdbxBusy}
                      />
                    </label>

                    <label className="field field--full">
                      <span className="field__label">{tt('Mot de passe KDBX')}</span>
                      <input
                        className="input"
                        type="password"
                        value={kdbxPassword}
                        onChange={(event) => setKdbxPassword(event.target.value)}
                        autoComplete="off"
                        disabled={kdbxBusy}
                      />
                    </label>

                    <label className="field field--full">
                      <span className="field__label">{tt('Fichier de clé (optionnel)')}</span>
                      <input
                        className="input"
                        type="file"
                        accept=".keyx,.key,application/octet-stream"
                        onChange={(event) =>
                          setKdbxKeyFile(event.target.files?.[0] ?? null)
                        }
                        disabled={kdbxBusy}
                      />
                    </label>

                    <label className="field">
                      <span className="field__label">{tt('Coffre de destination')}</span>
                      <select
                        className="input"
                        value={activeKdbxVaultId}
                        onChange={(event) => setKdbxVaultId(event.target.value)}
                        disabled={kdbxBusy}
                      >
                        {vaults.map((vault) => (
                          <option key={vault.id} value={vault.id}>
                            {vault.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {kdbxError && (
                    <p className="form-error" role="alert">
                      <AlertTriangle size={16} />
                      {kdbxError}
                    </p>
                  )}
                  {kdbxReport && (
                    <div className="import-report" role="status">
                      <p>
                        <Check size={16} />
                        {kdbxReport}
                      </p>
                    </div>
                  )}

                  <div className="settings-actions">
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => void importKdbx()}
                      disabled={
                        kdbxBusy ||
                        !kdbxFile ||
                        !kdbxPassword ||
                        !activeKdbxVaultId
                      }
                    >
                      {kdbxBusy ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Upload size={16} />
                      )}
                      {kdbxBusy
                        ? tt('Import KDBX en cours…')
                        : tt('Importer la base KDBX')}
                    </button>
                  </div>
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <Share2 size={18} />
                    </span>
                    <div>
                      <h3>{tt("Importer un partage hors ligne")}</h3>
                      <p>{tt("Fichier")} <code>.coffre-share</code> {tt("et clé transmis séparément.")}</p>
                    </div>
                  </div>

                  <p className="settings-copy">
                    Le fichier et la clé sont nécessaires ; les pièces jointes ne sont pas
                    incluses.
                  </p>
                  <details className="settings-help">
                    <summary>{tt("En savoir plus")}</summary>
                    <p>
                      Saisissez la clé en mots ou le contenu du QR code fourni par
                      l’expéditeur. Un partage expiré est refusé.
                    </p>
                  </details>

                  <div className="form-grid">
                    <label className="field field--full">
                      <span className="field__label">{tt("Fichier de partage")}</span>
                      <input
                        className="input"
                        type="file"
                        accept=".coffre-share,application/json"
                        onChange={(event) => {
                          const file = event.target.files?.[0]
                          if (!file) return
                          if (file.size > 10 * 1024 * 1024) {
                            setShareError('Fichier trop volumineux (10 Mo maximum)')
                            return
                          }
                          setShareError(null)
                          void file.text().then(setShareText)
                        }}
                        disabled={shareBusy}
                      />
                    </label>

                    <label className="field field--full">
                      <span className="field__label">{tt("Clé de partage")}</span>
                      <textarea
                        className="input input--mono"
                        rows={3}
                        value={shareKey}
                        onChange={(event) => setShareKey(event.target.value)}
                        placeholder={tt('Mots de la clé, ou contenu du QR code')}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={shareBusy}
                      />
                    </label>

                    <label className="field">
                      <span className="field__label">{tt("Coffre de destination")}</span>
                      <select
                        className="input"
                        value={activeShareVaultId}
                        onChange={(event) => setShareVaultId(event.target.value)}
                        disabled={shareBusy}
                      >
                        {vaults.map((vault) => (
                          <option key={vault.id} value={vault.id}>
                            {vault.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {shareError && (
                    <p className="form-error" role="alert">
                      <AlertTriangle size={16} />
                      {shareError}
                    </p>
                  )}
                  {shareReport && (
                    <div className="import-report" role="status">
                      <p>
                        <Check size={16} />
                        {shareReport}
                      </p>
                    </div>
                  )}

                  <div className="settings-actions">
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => void importOfflineShare()}
                      disabled={
                        shareBusy || !shareText.trim() || !shareKey.trim() || !activeShareVaultId
                      }
                    >
                      {shareBusy ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <Upload size={16} />
                      )}
                      Importer le partage
                    </button>
                  </div>
                </section>
              </section>
            )}

            {page === 'storage' && (
              <section className="settings__page" aria-labelledby="settings-storage">
                <div className="settings__page-head">
                  <div>
                    <h3 id="settings-storage">{tt("Stockage")}</h3>
                    <p>{tt("Persistance, intégrité et sauvegardes locales.")}</p>
                  </div>
                </div>

                <BlobStorageSettings />

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <HardDrive size={18} />
                    </span>
                    <div>
                      <h3>
                        {isTauriRuntime()
                          ? 'Stockage natif'
                          : 'Stockage du navigateur'}
                      </h3>
                      <p>
                        {isTauriRuntime()
                          ? 'Trois sauvegardes tournantes et écritures atomiques.'
                          : 'Le navigateur peut conserver ou effacer les données locales.'}
                      </p>
                    </div>
                  </div>

                  {isTauriRuntime() ? (
                    <>
                      <p className="settings-copy">
                        Coffre chiffré dans le dossier de données de l’application.
                      </p>
                      <details className="settings-help">
                        <summary>{tt("En savoir plus")}</summary>
                        <p>
                          Trois sauvegardes tournantes, des écritures atomiques et des
                          permissions réservées à votre compte. Aucune donnée n’est envoyée
                          sur Internet.
                        </p>
                      </details>
                    </>
                  ) : (
                    <>
                      <p className="settings-copy">
                        {persisted === true
                          ? 'Stockage persistant activé : le navigateur s’engage à conserver le coffre.'
                          : persisted === false
                            ? 'Stockage non persistant : le navigateur peut effacer le coffre en cas de manque d’espace.'
                            : 'Ce navigateur ne permet pas de connaître le statut du stockage persistant.'}
                        {storageEstimate && storageEstimate.quota > 0
                          ? ` Espace utilisé : ${formatBytes(storageEstimate.usage)} sur ${formatBytes(storageEstimate.quota)}.`
                          : ''}
                      </p>

                      <div className="settings-actions settings-actions--start">
                        <button
                          type="button"
                          className="button button--secondary"
                          onClick={() => void enablePersistence()}
                          disabled={persistBusy || persisted === true}
                        >
                          {persistBusy ? (
                            <LoaderCircle size={16} className="spin" />
                          ) : (
                            <HardDrive size={16} />
                          )}
                          {persisted === true
                            ? 'Stockage persistant activé'
                            : persistBusy
                              ? 'Demande en cours…'
                              : 'Rendre le stockage persistant'}
                        </button>
                      </div>
                      <details className="settings-help">
                        <summary>{tt("En savoir plus")}</summary>
                        <p>
                          Exportez régulièrement une sauvegarde : un nettoyage du
                          navigateur peut supprimer les données locales, même persistantes.
                        </p>
                      </details>
                    </>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <ShieldCheck size={18} />
                    </span>
                    <div>
                      <h3>{tt("Intégrité du coffre")}</h3>
                      <p>{tt("Déchiffre et vérifie chaque coffre, élément et pièce jointe.")}</p>
                    </div>
                  </div>

                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => void runVerify()}
                      disabled={verifyBusy}
                    >
                      {verifyBusy ? (
                        <LoaderCircle size={16} className="spin" />
                      ) : (
                        <ShieldCheck size={16} />
                      )}
                      {verifyBusy ? 'Vérification…' : 'Vérifier le coffre'}
                    </button>
                  </div>

                  {verifyError && (
                    <p className="form-error" role="alert">
                      <AlertTriangle size={16} />
                      {verifyError}
                    </p>
                  )}
                  {verifyReport && (
                    <p className="form-success" role="status">
                      <Check size={16} />
                      Intégrité confirmée : {pluralize(verifyReport.vaults, 'coffre')} ·{' '}
                      {pluralize(verifyReport.items, 'élément')} ·{' '}
                      {pluralize(verifyReport.attachments, 'pièce jointe', 'pièces jointes')}{' '}
                      · {pluralize(verifyReport.versions, 'version')}.
                      {verifyReport.attachments > 0
                        ? ` ${formatBytes(verifyReport.attachmentBytes)} de pièces jointes déchiffrées.`
                        : ''}
                      {verifyReport.signedRecords > 0
                        ? ' MAC global du format 4 vérifié.'
                        : ' Fichier antérieur au format 4 : il sera signé à la prochaine écriture.'}
                    </p>
                  )}
                </section>

                <section className="settings-section">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <HardDrive size={18} />
                    </span>
                    <div>
                      <h3>{tt("Contenu du coffre")}</h3>
                      <p>
                        {vaults.length} coffre{vaults.length > 1 ? 's' : ''} ·{' '}
                        {activeItems.length} élément{activeItems.length > 1 ? 's' : ''} actif
                        {activeItems.length > 1 ? 's' : ''}
                        {trashedItems.length > 0
                          ? ` · ${trashedItems.length} dans la corbeille`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <div className="stat-grid">
                    {(['login', 'bank-account', 'note', 'identity', 'passkey', 'ssh-key', 'wifi', 'api-credential', 'software-license', 'document'] as const).map(
                      (type) => (
                        <div key={type} className="stat">
                          <strong>{counts[type]}</strong>
                          <span>{itemTypeLabel(type)}</span>
                        </div>
                      ),
                    )}
                  </div>

                  {trashedItems.length > 0 && (
                    <div className="settings-actions settings-actions--start">
                      <button
                        type="button"
                        className="button button--danger"
                        onClick={() => setShowEmptyTrash(true)}
                      >
                        <Trash2 size={16} />
                        Vider la corbeille ({trashedItems.length})
                      </button>
                    </div>
                  )}

                  {file && (
                    <p className="settings-copy">
                      Dernière écriture locale : {formatDateTime(file.updatedAt)}. Trois
                      sauvegardes locales tournantes sont conservées.
                    </p>
                  )}
                </section>
              </section>
            )}

            {page === 'updates' && (
              <section className="settings__page" aria-labelledby="settings-updates">
                <UpdateSettings />
                {!isMobileRuntime() && <ExtensionSettings />}
              </section>
            )}

            {page === 'danger' && (
              <section className="settings__page" aria-labelledby="settings-danger">
                <div className="settings__page-head">
                  <div>
                    <h3 id="settings-danger">{tt("Zone dangereuse")}</h3>
                    <p>{tt("Actions irréversibles sur le coffre local.")}</p>
                  </div>
                </div>

                <section className="settings-section settings-section--danger">
                  <div className="settings-section__head">
                    <span className="settings-section__icon">
                      <Trash2 size={18} />
                    </span>
                    <div>
                      <h3>{tt("Effacer le coffre local")}</h3>
                      <p>
                        Supprime définitivement le coffre et sa sauvegarde de ce navigateur.
                      </p>
                    </div>
                  </div>
                  <div className="settings-actions settings-actions--start">
                    <button
                      type="button"
                      className="button button--danger"
                      onClick={() => setShowReset(true)}
                    >
                      <Trash2 size={16} />
                      Effacer le coffre local…
                    </button>
                  </div>
                </section>
              </section>
            )}
          </div>
        </div>
      </Modal>

      {showReset && (
        <ConfirmDialog
          title={tt('Effacer tout le coffre ?')}
          description={tt(
            'Tous les coffres et éléments stockés dans ce navigateur seront supprimés. Cette action est définitive.',
          )}
          confirmLabel={tt('Effacer définitivement')}
          requireText="EFFACER"
          onClose={() => setShowReset(false)}
          onConfirm={resetVault}
        />
      )}

      {showEmptyTrash && (
        <ConfirmDialog
          title={tt('Vider la corbeille ?')}
          description={`${trashedItems.length} élément${
            trashedItems.length > 1 ? 's' : ''
          }, leurs pièces jointes et leur historique seront définitivement supprimés. Cette action est irréversible.`}
          confirmLabel={tt('Vider définitivement')}
          requireText="SUPPRIMER"
          onClose={() => setShowEmptyTrash(false)}
          onConfirm={async () => {
            const removed = await emptyTrash()
            setShowEmptyTrash(false)
            toast(
              `${removed} élément${removed > 1 ? 's' : ''} supprimé${
                removed > 1 ? 's' : ''
              } définitivement`,
              'info',
            )
          }}
        />
      )}

      {showRecovery && <RecoveryDialog onClose={() => setShowRecovery(false)} />}
      {showEmergencyKit && (
        <EmergencyKitDialog onClose={() => setShowEmergencyKit(false)} />
      )}
      {showKdbxExport && (
        <KdbxExportDialog
          items={items}
          vaults={vaults}
          onClose={() => setShowKdbxExport(false)}
        />
      )}
      {showCxfExport && (
        <CxfExportDialog items={items} onClose={() => setShowCxfExport(false)} />
      )}
    </>
  )
}
