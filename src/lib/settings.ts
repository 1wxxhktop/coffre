import { BACKUP_ERROR_CODES } from './backupErrors'
import { DEFAULT_SETTINGS, type AppSettings } from './types'
import { sanitizeGeneratorSiteModels } from './siteGeneratorModels'
import { sanitizeItemTemplates } from './itemTemplates'

const SETTINGS_KEY = 'coffre:settings:v1'
const AUTO_LOCK_VALUES = [0, 1, 5, 15, 30, 60]
const CLIPBOARD_VALUES = [0, 15, 30, 60, 120]
const TRASH_RETENTION_VALUES = [0, 7, 30, 90, 365]
const GENERATOR_RETENTION_VALUES = [0, 1, 7, 30]
const BACKUP_FREQUENCIES = ['off', 'daily', 'weekly'] as const

function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback
}

function optionalDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null
  return Number.isFinite(Date.parse(value)) ? value.slice(0, 40) : null
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS, generatorSiteModels: [], itemTemplates: [] }
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    const autoLockMinutes = Number(parsed.autoLockMinutes)
    const clipboardClearSeconds = Number(parsed.clipboardClearSeconds)
    const trashRetentionDays = Number(parsed.trashRetentionDays)
    const generatorHistoryRetentionDays = Number(
      parsed.generatorHistoryRetentionDays,
    )

    return {
      language:
        parsed.language === 'en' ||
        parsed.language === 'es' ||
        parsed.language === 'fr'
          ? parsed.language
          : DEFAULT_SETTINGS.language,
      theme:
        parsed.theme === 'light' || parsed.theme === 'system' || parsed.theme === 'dark'
          ? parsed.theme
          : DEFAULT_SETTINGS.theme,
      density: parsed.density === 'compact' ? 'compact' : DEFAULT_SETTINGS.density,
      textSize:
        parsed.textSize === 'large' || parsed.textSize === 'xlarge'
          ? parsed.textSize
          : DEFAULT_SETTINGS.textSize,
      autoFormat:
        typeof parsed.autoFormat === 'boolean'
          ? parsed.autoFormat
          : DEFAULT_SETTINGS.autoFormat,
      autoLockMinutes: AUTO_LOCK_VALUES.includes(autoLockMinutes)
        ? autoLockMinutes
        : DEFAULT_SETTINGS.autoLockMinutes,
      clipboardClearSeconds: CLIPBOARD_VALUES.includes(clipboardClearSeconds)
        ? clipboardClearSeconds
        : DEFAULT_SETTINGS.clipboardClearSeconds,
      lockOnHide:
        typeof parsed.lockOnHide === 'boolean'
          ? parsed.lockOnHide
          : DEFAULT_SETTINGS.lockOnHide,
      lockOnFocusLoss:
        typeof parsed.lockOnFocusLoss === 'boolean'
          ? parsed.lockOnFocusLoss
          : DEFAULT_SETTINGS.lockOnFocusLoss,
      lockOnSystemLock:
        typeof parsed.lockOnSystemLock === 'boolean'
          ? parsed.lockOnSystemLock
          : DEFAULT_SETTINGS.lockOnSystemLock,
      lockOnSleep:
        typeof parsed.lockOnSleep === 'boolean'
          ? parsed.lockOnSleep
          : DEFAULT_SETTINGS.lockOnSleep,
      trayKeepOnClose:
        typeof parsed.trayKeepOnClose === 'boolean'
          ? parsed.trayKeepOnClose
          : DEFAULT_SETTINGS.trayKeepOnClose,
      quickSearchMode:
        parsed.quickSearchMode === 'classic' || parsed.quickSearchMode === 'mini'
          ? parsed.quickSearchMode
          : DEFAULT_SETTINGS.quickSearchMode,
      launchAtLogin:
        typeof parsed.launchAtLogin === 'boolean'
          ? parsed.launchAtLogin
          : DEFAULT_SETTINGS.launchAtLogin,
      trashRetentionDays: TRASH_RETENTION_VALUES.includes(trashRetentionDays)
        ? trashRetentionDays
        : DEFAULT_SETTINGS.trashRetentionDays,
      generatorHistoryRetentionDays: GENERATOR_RETENTION_VALUES.includes(
        generatorHistoryRetentionDays,
      )
        ? generatorHistoryRetentionDays
        : DEFAULT_SETTINGS.generatorHistoryRetentionDays,
      generatorSiteModels: sanitizeGeneratorSiteModels(parsed.generatorSiteModels),
      itemTemplates: sanitizeItemTemplates(parsed.itemTemplates),
      keychainUnlock:
        typeof parsed.keychainUnlock === 'boolean'
          ? parsed.keychainUnlock
          : DEFAULT_SETTINGS.keychainUnlock,
      biometricUnlock:
        typeof parsed.biometricUnlock === 'boolean'
          ? parsed.biometricUnlock
          : DEFAULT_SETTINGS.biometricUnlock,
      androidAutofill:
        typeof parsed.androidAutofill === 'boolean'
          ? parsed.androidAutofill
          : DEFAULT_SETTINGS.androidAutofill,
      androidPasskeys:
        typeof parsed.androidPasskeys === 'boolean'
          ? parsed.androidPasskeys
          : DEFAULT_SETTINGS.androidPasskeys,
      androidSecureScreen:
        typeof parsed.androidSecureScreen === 'boolean'
          ? parsed.androidSecureScreen
          : DEFAULT_SETTINGS.androidSecureScreen,
      expiryNotifications:
        typeof parsed.expiryNotifications === 'boolean'
          ? parsed.expiryNotifications
          : DEFAULT_SETTINGS.expiryNotifications,
      breachCheck:
        typeof parsed.breachCheck === 'boolean'
          ? parsed.breachCheck
          : DEFAULT_SETTINGS.breachCheck,
      passwordTotpColocationAlert:
        typeof parsed.passwordTotpColocationAlert === 'boolean'
          ? parsed.passwordTotpColocationAlert
          : DEFAULT_SETTINGS.passwordTotpColocationAlert,
      diagnosticsEnabled:
        typeof parsed.diagnosticsEnabled === 'boolean'
          ? parsed.diagnosticsEnabled
          : DEFAULT_SETTINGS.diagnosticsEnabled,
      backupFrequency: BACKUP_FREQUENCIES.includes(
        parsed.backupFrequency as (typeof BACKUP_FREQUENCIES)[number],
      )
        ? (parsed.backupFrequency as (typeof BACKUP_FREQUENCIES)[number])
        : DEFAULT_SETTINGS.backupFrequency,
      backupFolder:
        typeof parsed.backupFolder === 'string'
          ? parsed.backupFolder.slice(0, 4096)
          : DEFAULT_SETTINGS.backupFolder,
      backupRetentionDaily: boundedInteger(
        parsed.backupRetentionDaily,
        DEFAULT_SETTINGS.backupRetentionDaily,
        1,
        30,
      ),
      backupRetentionWeekly: boundedInteger(
        parsed.backupRetentionWeekly,
        DEFAULT_SETTINGS.backupRetentionWeekly,
        1,
        12,
      ),
      backupRetentionMonthly: boundedInteger(
        parsed.backupRetentionMonthly,
        DEFAULT_SETTINGS.backupRetentionMonthly,
        1,
        24,
      ),
      backupLastRunAt: optionalDate(parsed.backupLastRunAt),
      backupLastSuccessAt: optionalDate(parsed.backupLastSuccessAt),
      backupLastError:
        typeof parsed.backupLastError === 'string' &&
        BACKUP_ERROR_CODES.has(parsed.backupLastError)
          ? parsed.backupLastError
          : DEFAULT_SETTINGS.backupLastError,
      updateCheck:
        parsed.updateCheck === 'off' ||
        parsed.updateCheck === 'launch' ||
        parsed.updateCheck === 'daily' ||
        parsed.updateCheck === 'weekly' ||
        parsed.updateCheck === 'continuous'
          ? parsed.updateCheck
          : DEFAULT_SETTINGS.updateCheck,
      updateChannel:
        parsed.updateChannel === 'beta' ? 'beta' : DEFAULT_SETTINGS.updateChannel,
      updateAutoDownload:
        typeof parsed.updateAutoDownload === 'boolean'
          ? parsed.updateAutoDownload
          : DEFAULT_SETTINGS.updateAutoDownload,
      updateNotify:
        typeof parsed.updateNotify === 'boolean'
          ? parsed.updateNotify
          : DEFAULT_SETTINGS.updateNotify,
      updateInstallMode:
        parsed.updateInstallMode === 'on-quit'
          ? 'on-quit'
          : DEFAULT_SETTINGS.updateInstallMode,
      updateSkippedVersion:
        typeof parsed.updateSkippedVersion === 'string' &&
        /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(parsed.updateSkippedVersion)
          ? parsed.updateSkippedVersion
          : DEFAULT_SETTINGS.updateSkippedVersion,
      updateLastCheckAt: optionalDate(parsed.updateLastCheckAt),
    }
  } catch {
    return { ...DEFAULT_SETTINGS, generatorSiteModels: [], itemTemplates: [] }
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    // La sauvegarde reconstruit aussi les modèles par liste blanche :
    // aucune valeur lue hors du schéma ne peut y survivre (C03).
    const clean = {
      ...settings,
      itemTemplates: sanitizeItemTemplates(settings.itemTemplates),
    }
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean))
  } catch {
    // Le stockage des préférences peut être indisponible (mode privé).
  }
}

export function formatDate(iso: string, locale = 'fr-FR'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function formatDateTime(iso: string, locale = 'fr-FR'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/** Libellé de mois pour les groupes de dates anciennes. */
export function formatMonthYear(iso: string, locale = 'fr-FR'): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const label = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(date)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o'
  const units = ['o', 'Ko', 'Mio', 'Gio']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  const precision = exponent === 0 || value >= 10 ? 0 : 1
  return `${value.toFixed(precision).replace('.', ',')} ${units[exponent]}`
}

export function downloadFile(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  downloadBlob(blob, filename)
}

export function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const blob = new Blob([new Uint8Array(bytes)], {
    type: mime || 'application/octet-stream',
  })
  downloadBlob(blob, filename)
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
