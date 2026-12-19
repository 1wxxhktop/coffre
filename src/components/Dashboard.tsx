import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  ChevronRight,
  CircleHelp,
  Copy,
  Fingerprint,
  Folder,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wand2,
} from 'lucide-react'
import { ItemIcon } from './ItemIcon'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { useVault } from '../state/VaultProvider'
import {
  extensionInstallInfo,
  hasExtensionPairing,
} from '../lib/extensionInstall'
import {
  deriveFirstSteps,
  FIRST_STEPS_VISIBILITY_EVENT,
  firstStepsHidden,
  setFirstStepsHidden,
  type FirstStepId,
} from '../lib/firstSteps'
import { isDesktopRuntime, isMobileRuntime } from '../lib/platform'
import { formatDateTime } from '../lib/settings'
import type { SecurityCategory, SecurityReport } from '../lib/security'
import type { ItemFilter } from '../lib/filters'
import { usageTimestamp, type UsageMap } from '../lib/usage'
import { BACKUP_ALERT_TEXTS, type BackupAlert } from '../lib/backup'
import { lowRecoveryCodeItems } from '../lib/recoveryCodes'
import {
  MIGRATION_REMINDER_EVENT,
  clearPendingMigrationDeleteReminder,
  hasPendingMigrationDeleteReminder,
} from '../lib/migration'
import { pendingConflictItems } from '../lib/syncConflicts'
import {
  itemSubtitle,
  itemTypeLabel,
  type VaultItem,
} from '../lib/types'

interface DashboardProps {
  items: VaultItem[]
  usage: UsageMap
  securityReport: SecurityReport | null
  backupAlert: BackupAlert | null
  readOnly: boolean
  syncPending: boolean
  lastSavedAt: string | null
  newItemShortcut?: string
  onNewItem: () => void
  onGeneratePassword: () => void
  onOpenSecurity: () => void
  onOpenItem: (itemId: string) => void
  onOpenCategory: (category: SecurityCategory) => void
  onOpenFilter: (filter: ItemFilter) => void
  onOpenSettings: (page?: 'sync' | 'backup' | 'security') => void
}

interface WatchCategory {
  category: SecurityCategory
  label: string
  hint: string
  count: number
  icon: typeof ShieldAlert
  tone: 'danger' | 'warning' | 'neutral'
}

export function Dashboard({
  items,
  usage,
  securityReport,
  backupAlert,
  readOnly,
  syncPending,
  lastSavedAt,
  newItemShortcut,
  onNewItem,
  onGeneratePassword,
  onOpenSecurity,
  onOpenItem,
  onOpenCategory,
  onOpenFilter,
  onOpenSettings,
}: DashboardProps) {
  const { tt } = useI18n()
  const { settings } = useSettings()
  const { file } = useVault()
  const [extensionPaired, setExtensionPaired] = useState(false)
  // Hors desktop Tauri (web, mobile), l'étape extension n'existe pas :
  // disponibilité fausse dès le premier rendu, sans flash transitoire.
  const [extensionAvailable, setExtensionAvailable] = useState<boolean | null>(() =>
    isDesktopRuntime() ? null : false,
  )
  const [stepsHidden, setStepsHidden] = useState(() => firstStepsHidden())
  const [migrationDeletePending, setMigrationDeletePending] = useState(() =>
    hasPendingMigrationDeleteReminder(),
  )
  const mobileRuntime = isMobileRuntime()

  // Rappel de suppression du fichier exporté (U01, étape 7) : réaffiché
  // ici tant qu'il n'est pas acquitté, même si l'assistant a été fermé.
  useEffect(() => {
    const onReminder = () =>
      setMigrationDeletePending(hasPendingMigrationDeleteReminder())
    window.addEventListener(MIGRATION_REMINDER_EVENT, onReminder)
    window.addEventListener('storage', onReminder)
    return () => {
      window.removeEventListener(MIGRATION_REMINDER_EVENT, onReminder)
      window.removeEventListener('storage', onReminder)
    }
  }, [])

  // État réel de l’extension : même sources qu’ExtensionOnboarding
  // (copie gérée disponible + appairage existant). Sur le web et sur mobile,
  // la disponibilité retombe à faux et l’étape disparaît.
  useEffect(() => {
    if (mobileRuntime) return
    let cancelled = false
    const refresh = () =>
      Promise.all([extensionInstallInfo(), hasExtensionPairing()])
        .then(([info, paired]) => {
          if (cancelled) return
          setExtensionAvailable(info.available)
          setExtensionPaired(paired)
        })
        .catch(() => undefined)
    void refresh()
    const onPaired = () => {
      void hasExtensionPairing()
        .then((paired) => {
          if (!cancelled) setExtensionPaired(paired)
        })
        .catch(() => undefined)
    }
    const onVisibility = () => setStepsHidden(firstStepsHidden())
    window.addEventListener('coffre:bridge-paired', onPaired)
    window.addEventListener(FIRST_STEPS_VISIBILITY_EVENT, onVisibility)
    return () => {
      cancelled = true
      window.removeEventListener('coffre:bridge-paired', onPaired)
      window.removeEventListener(FIRST_STEPS_VISIBILITY_EVENT, onVisibility)
    }
  }, [mobileRuntime])

  const activeItems = items.filter((item) => !item.deletedAt)
  const lowRecovery = lowRecoveryCodeItems(activeItems)
  const pendingConflicts = pendingConflictItems(items)
  const reusedCount =
    securityReport?.reused.reduce(
      (total, group) => total + group.items.length,
      0,
    ) ?? 0
  const similarCount =
    securityReport?.similar.reduce(
      (total, group) => total + group.items.length,
      0,
    ) ?? 0
  const duplicateCount =
    securityReport?.duplicates.reduce(
      (total, group) => total + group.items.length,
      0,
    ) ?? 0

  const watchlist: WatchCategory[] = [
    {
      category: 'weak',
      label: 'Mots de passe faibles',
      hint: 'Courts ou faciles à deviner',
      count: securityReport?.weak.length ?? 0,
      icon: ShieldAlert,
      tone: 'danger',
    },
    {
      category: 'phishing',
      label: tt('Sites trompeurs'),
      hint: tt('Adresse qui imite un site connu'),
      count: securityReport?.phishing.length ?? 0,
      icon: ShieldAlert,
      tone: 'danger',
    },
    {
      category: 'reused',
      label: 'Mots de passe réutilisés',
      hint: 'Un même secret pour plusieurs comptes',
      count: reusedCount,
      icon: Copy,
      tone: 'warning',
    },
    {
      category: 'no2fa',
      label: tt('Sans double authentification'),
      hint: tt('Le compte dépend du seul mot de passe'),
      count: securityReport?.no2fa.length ?? 0,
      icon: KeyRound,
      tone: 'warning',
    },
    {
      category: 'passkey',
      label: tt('Passkey disponible'),
      hint: tt('Connexion sans mot de passe possible'),
      count: securityReport?.passkeyAvailable.length ?? 0,
      icon: Fingerprint,
      tone: 'neutral',
    },
    {
      category: 'noHttps',
      label: tt('Sites sans HTTPS'),
      hint: tt('URL servie en clair sur le réseau'),
      count: securityReport?.noHttps.length ?? 0,
      icon: ShieldAlert,
      tone: 'danger',
    },
    {
      category: 'old',
      label: 'Non modifiés depuis un an',
      hint: 'À vérifier même sans fuite connue',
      count: securityReport?.old.length ?? 0,
      icon: CalendarClock,
      tone: 'neutral',
    },
    {
      category: 'incomplete',
      label: 'Connexions incomplètes',
      hint: 'Identifiant, mot de passe ou URL manquant',
      count: securityReport?.incomplete.length ?? 0,
      icon: CircleHelp,
      tone: 'neutral',
    },
    {
      category: 'duplicates',
      label: 'Sites en doublon',
      hint: 'Plusieurs éléments pour le même site',
      count: duplicateCount,
      icon: Link2,
      tone: 'neutral',
    },
    {
      category: 'similar',
      label: 'Variantes proches',
      hint: 'Des secrets qui se ressemblent trop',
      count: similarCount,
      icon: Copy,
      tone: 'neutral',
    },
  ]

  // U19 : trois premières catégories non vides des points d’attention,
  // dans leur ordre actuel. Le calcul du score ne change pas.
  const securityActions = watchlist.filter((entry) => entry.count > 0).slice(0, 3)

  const recentItems = [...activeItems]
    .sort(
      (a, b) =>
        usageTimestamp(usage, b.id) - usageTimestamp(usage, a.id) ||
        b.updatedAt.localeCompare(a.updatedAt),
    )
    .slice(0, 5)

  const isEmpty = activeItems.length === 0
  const firstSteps = deriveFirstSteps({
    activeItemCount: activeItems.length,
    extensionPaired,
    extensionAvailable,
    isMobile: mobileRuntime,
    backupLastSuccessAt: settings.backupLastSuccessAt,
    hasRecoveryPhrase: Boolean(file?.recovery),
  })
  const stepsReduced = firstSteps.mode === 'reduced'
  const firstStepsSubtitle = stepsReduced
    ? firstSteps.remainingCount === 0
      ? tt('Toutes les étapes sont faites.')
      : firstSteps.remainingCount === 1
        ? tt('Plus qu’une étape pour être prêt.')
        : tt('Plus que {count} étapes pour être prêt.').replace(
            '{count}',
            String(firstSteps.remainingCount),
          )
    : `${tt('Pour bien démarrer.')} ${tt('{done} sur {total} étapes faites.')
        .replace('{done}', String(firstSteps.doneCount))
        .replace('{total}', String(firstSteps.steps.length))}`
  const stepTexts: Record<FirstStepId, { title: string; hint: string }> = {
    importer: {
      title: tt('Importer vos mots de passe'),
      hint: tt('ou ajoutez le premier à la main'),
    },
    extension: {
      title: tt('Installer l’extension'),
      hint: tt('pour remplir vos connexions dans le navigateur'),
    },
    recuperation: {
      title: tt('Prévoir la récupération'),
      hint: tt('sauvegarde .coffre ou phrase de récupération'),
    },
  }
  const primaryActionClass = stepsReduced
    ? 'link-button dashboard-steps__action'
    : 'button button--primary button--sm'
  const secondaryActionClass = stepsReduced
    ? 'link-button dashboard-steps__action'
    : 'button button--secondary button--sm'

  // Alertes qui demandent une action : sur un coffre vide elles gardent
  // leur place d’avant les premiers pas ; sur un coffre rempli elles
  // ferment l’accueil (bloc d’actions, après les actions de sécurité).
  const actionAlerts = (
    <>
      {pendingConflicts.length > 0 && (
        <div className="dashboard-backup-alert" role="status">
          <AlertTriangle size={18} />
          <div className="dashboard-backup-alert__body">
            <strong>{tt('Conflits à examiner')}</strong>
            <p>
              {pendingConflicts.length === 1
                ? tt('Un élément présente un conflit de synchronisation à examiner dans vos coffres.')
                : tt('{count} éléments présentent un conflit de synchronisation à examiner dans vos coffres.').replace(
                    '{count}',
                    String(pendingConflicts.length),
                  )}
            </p>
          </div>
          <button
            type="button"
            className="button button--secondary button--sm"
            onClick={() => onOpenSettings('sync')}
          >
            {tt('Examiner')}
          </button>
        </div>
      )}

      {backupAlert && (
        <div
          className={`dashboard-backup-alert dashboard-backup-alert--${backupAlert.level}`}
          role="status"
        >
          <AlertTriangle size={18} />
          <div className="dashboard-backup-alert__body">
            <strong>{tt('Sauvegarde planifiée')}</strong>
            <p>{tt(BACKUP_ALERT_TEXTS[backupAlert.code])}</p>
          </div>
          <button
            type="button"
            className="button button--secondary button--sm"
            onClick={() => onOpenSettings()}
          >
            {tt('Réglages')}
          </button>
        </div>
      )}

      {lowRecovery.length > 0 && (
        <div className="dashboard-recovery-alert" role="status">
          <ShieldAlert size={18} />
          <div className="dashboard-recovery-alert__body">
            <strong>{tt('Codes de secours à renouveler')}</strong>
            <p>
              {lowRecovery.length === 1
                ? tt('Un élément ne contient plus que deux codes de secours ou moins.')
                : tt(
                    '{count} éléments ne contiennent plus que deux codes de secours ou moins.',
                  ).replace('{count}', String(lowRecovery.length))}
            </p>
          </div>
          <button
            type="button"
            className="button button--secondary button--sm"
            onClick={() => onOpenItem(lowRecovery[0].id)}
          >
            {tt('Ouvrir')}
          </button>
        </div>
      )}
    </>
  )

  return (
    <div className="dashboard">
      {migrationDeletePending && (
        <div
          className="dashboard-backup-alert"
          role="status"
          data-migration-delete-reminder
        >
          <AlertTriangle size={18} />
          <div className="dashboard-backup-alert__body">
            <strong>{tt('Supprimer le fichier exporté')}</strong>
            <p>
              {tt(
                'Après votre import, supprimez le fichier exporté de vos Téléchargements, du Bureau et de la Corbeille : il contient vos secrets.',
              )}
            </p>
          </div>
          <button
            type="button"
            className="button button--secondary button--sm"
            onClick={() => clearPendingMigrationDeleteReminder()}
          >
            {tt('J’ai supprimé le fichier exporté')}
          </button>
        </div>
      )}

      {isEmpty && (
        <section className="dashboard__hero dashboard__hero--single">
          <div className="dashboard__hero-copy">
            <span className="eyebrow">{tt('Vue d’ensemble')}</span>
            <h2>{tt('Bienvenue dans votre coffre.')}</h2>
            <p>
              {tt(
                'Ajoutez votre première connexion pour voir apparaître votre santé de sécurité, vos échéances et vos éléments récents.',
              )}
            </p>
            <div className="dashboard__quick-actions">
              <button
                type="button"
                className="button button--primary"
                onClick={onNewItem}
                disabled={readOnly}
              >
                <Plus size={17} />
                Nouvel élément
                {newItemShortcut && (
                  <kbd className="button__shortcut" aria-hidden="true">
                    {newItemShortcut}
                  </kbd>
                )}
              </button>
              <button
                type="button"
                className="button button--secondary"
                onClick={onGeneratePassword}
              >
                <Wand2 size={17} />
                Générer un mot de passe
              </button>
              <button type="button" className="button button--ghost" onClick={onOpenSecurity}>
                <ShieldCheck size={17} />
                Voir la sécurité
              </button>
            </div>
          </div>
        </section>
      )}

      {isEmpty && actionAlerts}

      {/* Coffre vide : comportement U18 inchangé. Sur un coffre rempli,
          la carte réduite est masquée (U19). */}
      {isEmpty && !stepsHidden && (
        <section
          className="dashboard-card dashboard-steps"
          data-first-steps
          aria-label={tt('Premiers pas')}
        >
          <header className="dashboard-card__head">
            <div>
              <h3>{tt('Premiers pas')}</h3>
              <p>{firstStepsSubtitle}</p>
            </div>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setFirstStepsHidden(true)
                setStepsHidden(true)
              }}
            >
              {tt('Masquer')}
            </button>
          </header>
          <div className="dashboard-steps__list">
            {firstSteps.steps.map((step, index) => (
              <div
                key={step.id}
                className={`dashboard-steps__row${step.done ? ' is-done' : ''}`}
                data-first-step={step.id}
                data-state={step.done ? 'fait' : 'a-faire'}
              >
                <span className="dashboard-steps__icon" aria-hidden="true">
                  {step.done ? '✓' : index + 1}
                </span>
                <span className="dashboard-steps__body">
                  <strong>{stepTexts[step.id].title}</strong>
                  <small className="dashboard-steps__hint">{stepTexts[step.id].hint}</small>
                </span>
                <span className="dashboard-steps__state">
                  {step.done ? tt('Fait') : tt('À faire')}
                </span>
                {!step.done && step.id === 'importer' && (
                  <span className="dashboard-steps__actions">
                    <button
                      type="button"
                      className={primaryActionClass}
                      onClick={() => onOpenSettings('backup')}
                    >
                      {tt('Importer')}
                    </button>
                    <button
                      type="button"
                      className={secondaryActionClass}
                      onClick={onNewItem}
                      disabled={readOnly}
                    >
                      {tt('Ajouter à la main')}
                    </button>
                  </span>
                )}
                {!step.done && step.id === 'extension' && (
                  <span className="dashboard-steps__actions">
                    <button
                      type="button"
                      className={secondaryActionClass + ' dashboard-steps__action--extension'}
                      onClick={() =>
                        window.dispatchEvent(new Event('coffre:extension-onboarding'))
                      }
                    >
                      {tt('Installer l’extension')}
                    </button>
                  </span>
                )}
                {!step.done && step.id === 'recuperation' && (
                  <span className="dashboard-steps__actions">
                    <button
                      type="button"
                      className={secondaryActionClass}
                      onClick={() => onOpenSettings('security')}
                    >
                      {tt('Prévoir la récupération')}
                    </button>
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="dashboard-storage-note">
            {tt(
              'Chaque étape se coche dès qu’elle est vraiment faite. Vous pourrez masquer ces étapes et les retrouver dans les réglages.',
            )}
          </p>
        </section>
      )}

      {!isEmpty && (
        <>
          <section className="dashboard-card" data-dashboard-recents>
            <header className="dashboard-card__head">
              <div>
                <h2>{tt('Récents')}</h2>
                <p>{tt('Vos derniers éléments utilisés.')}</p>
              </div>
              <button type="button" className="link-button" onClick={() => onOpenFilter('recent')}>
                Tout voir
                <ChevronRight size={14} />
              </button>
            </header>
            {recentItems.length > 0 ? (
              <div className="dashboard-items">
                {recentItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="dashboard-item dashboard-item--compact"
                    onClick={() => onOpenItem(item.id)}
                  >
                    <span className={`item-icon item-icon--${item.type}`}>
                      <ItemIcon type={item.type} item={item} size={15} />
                    </span>
                    <span className="dashboard-item__body">
                      <strong>{item.title}</strong>
                      <small>{itemSubtitle(item) || itemTypeLabel(item.type)}</small>
                    </span>
                    <ChevronRight size={14} className="dashboard-item__chevron" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="dashboard-empty">
                <Folder size={20} />
                <p>{tt('Vos éléments récemment ouverts apparaîtront ici.')}</p>
              </div>
            )}
          </section>

          {securityActions.length > 0 && (
            <section className="dashboard-card" data-security-actions>
              <header className="dashboard-card__head">
                <div>
                  <h2>{tt('Actions de sécurité')}</h2>
                  <p>{tt('Les signaux qui demandent votre attention, par priorité.')}</p>
                </div>
                <button type="button" className="link-button" onClick={onOpenSecurity}>
                  {tt('Voir le bilan de sécurité')}
                  <ChevronRight size={14} />
                </button>
              </header>
              <div className="dashboard-watch">
                {securityActions.map((entry) => {
                  const Icon = entry.icon
                  return (
                    <button
                      key={entry.category}
                      type="button"
                      className="dashboard-watch__row"
                      onClick={() => onOpenCategory(entry.category)}
                    >
                      <span
                        className={`dashboard-watch__icon dashboard-watch__icon--${entry.tone}`}
                      >
                        <Icon size={16} />
                      </span>
                      <span className="dashboard-watch__body">
                        <strong>{entry.label}</strong>
                        <small>{entry.hint}</small>
                      </span>
                      <span className="dashboard-watch__count">{entry.count}</span>
                      <ChevronRight size={15} className="dashboard-watch__chevron" />
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {actionAlerts}

          {syncPending && (
            <section className="dashboard-card">
              <header className="dashboard-card__head">
                <div>
                  <h3>{tt('Stockage')}</h3>
                  <p>{tt('Chiffré localement, sans serveur.')}</p>
                </div>
              </header>
              <div className="dashboard-status">
                <span className="dashboard-status__icon is-warning">
                  <RefreshCw size={17} />
                </span>
                <span className="dashboard-status__body">
                  <strong>{tt('Synchronisation en attente')}</strong>
                  <small>
                    {lastSavedAt
                      ? `${tt('Dernière écriture :')} ${formatDateTime(lastSavedAt)}`
                      : tt('Aucune écriture locale')}
                  </small>
                </span>
                <button
                  type="button"
                  className="button button--secondary button--sm"
                  onClick={() => onOpenSettings()}
                >
                  {tt('Réglages')}
                </button>
              </div>
              <p className="dashboard-storage-note">
                {tt('3 sauvegardes locales tournantes · AES-256-GCM')}
              </p>
            </section>
          )}
        </>
      )}
    </div>
  )
}
