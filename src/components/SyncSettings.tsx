import { useEffect, useState } from 'react'
import { open } from '@tauri-apps/plugin-dialog'
import {
  AlertTriangle,
  Check,
  Cloud,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  Server,
} from 'lucide-react'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { isTauriRuntime } from '../lib/external'
import { formatDateTime } from '../lib/settings'
import { pendingConflictItems } from '../lib/syncConflicts'
import {
  getSyncConfig,
  syncDeviceFileName,
} from '../lib/syncConfig'
import { SyncEpochRequiredError } from '../lib/syncService'
import { describeNextcloudError } from '../lib/nextcloudSync'
import {
  pickWebSyncDirectory,
  webSyncAvailable,
} from '../lib/syncWebStorage'
import { ConfirmDialog } from './ConfirmDialog'
import { ConflictResolutionDialog } from './ConflictResolutionDialog'
import type { VaultItem } from '../lib/types'
import { LanSyncSettings } from './LanSyncSettings'
import { TravelModeSettings } from './TravelModeSettings'

export function SyncSettings() {
  const {
    file,
    items,
    syncPending,
    configureSync,
    configureWebSync,
    configureWebDavSync,
    testWebDavSync,
    configureNextcloudSync,
    testNextcloudSync,
    loadWebDavCredentials,
    disableSync,
    syncNow,
  } = useVault()
  const pendingConflicts = pendingConflictItems(items)
  const { tt } = useI18n()
  const { toast } = useToast()
  // La configuration est relue à chaque rendu ; `syncRevision` provoque le
  // rendu après chaque changement de synchronisation.
  const config = file ? getSyncConfig(file.id) : null
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsPassword, setNeedsPassword] = useState(false)
  const [password, setPassword] = useState('')
  const [showDisable, setShowDisable] = useState(false)
  const [davUrl, setDavUrl] = useState('')
  const [davUsername, setDavUsername] = useState('')
  const [davPassword, setDavPassword] = useState('')
  const [davBusy, setDavBusy] = useState(false)
  const [davError, setDavError] = useState<string | null>(null)
  const [davCreds, setDavCreds] = useState<Awaited<ReturnType<typeof loadWebDavCredentials>>>(null)
  const [ncUrl, setNcUrl] = useState('')
  const [ncUsername, setNcUsername] = useState('')
  const [ncAppPassword, setNcAppPassword] = useState('')
  const [ncBusy, setNcBusy] = useState(false)
  const [ncError, setNcError] = useState<string | null>(null)

  const davActive = config?.target === 'dav'
  const ncActive = davActive && config?.provider === 'nextcloud'

  useEffect(() => {
    let alive = true
    if (file && davActive) {
      void loadWebDavCredentials().then((creds) => {
        if (alive) setDavCreds(creds)
      })
    } else {
      setDavCreds(null)
    }
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file?.id, davActive])

  const testDav = async () => {
    if (davBusy) return
    setDavBusy(true)
    setDavError(null)
    try {
      await testWebDavSync({ url: davUrl, username: davUsername, password: davPassword })
      toast(tt('Connexion WebDAV réussie.'), 'success')
    } catch (caught) {
      setDavError(caught instanceof Error ? caught.message : 'Connexion WebDAV impossible.')
    } finally {
      setDavBusy(false)
    }
  }

  const saveDav = async () => {
    if (davBusy) return
    setDavBusy(true)
    setDavError(null)
    try {
      await configureWebDavSync({ url: davUrl, username: davUsername, password: davPassword })
      setDavPassword('')
      toast(tt('Synchronisation WebDAV configurée.'), 'success')
    } catch (caught) {
      setDavError(caught instanceof Error ? caught.message : 'Configuration WebDAV impossible.')
    } finally {
      setDavBusy(false)
    }
  }
  const testNc = async () => {
    if (ncBusy) return
    setNcBusy(true)
    setNcError(null)
    try {
      await testNextcloudSync({ serverUrl: ncUrl, username: ncUsername, appPassword: ncAppPassword })
      toast(tt('Connexion Nextcloud réussie.'), 'success')
    } catch (caught) {
      setNcError(describeNextcloudError(caught))
    } finally {
      setNcBusy(false)
    }
  }

  const saveNc = async () => {
    if (ncBusy) return
    setNcBusy(true)
    setNcError(null)
    try {
      await configureNextcloudSync({ serverUrl: ncUrl, username: ncUsername, appPassword: ncAppPassword })
      setNcAppPassword('')
      toast(tt('Synchronisation Nextcloud configurée.'), 'success')
    } catch (caught) {
      setNcError(describeNextcloudError(caught))
    } finally {
      setNcBusy(false)
    }
  }
  const [conflictItem, setConflictItem] = useState<VaultItem | null>(null)

  const chooseFolder = async () => {
    if (!file || busy) return
    setBusy(true)
    setError(null)
    try {
      if (isTauriRuntime()) {
        const selected = await open({
          directory: true,
          multiple: false,
          title: 'Choisir un dossier de synchronisation',
        })
        if (typeof selected !== 'string') return
        await configureSync(selected)
      } else if (webSyncAvailable()) {
        const handle = await pickWebSyncDirectory()
        await configureWebSync(handle)
      } else {
        throw new Error(
          'Ce navigateur ne permet pas de choisir un dossier. Utilisez l’export et l’import manuels.',
        )
      }
      toast(tt('Dossier de synchronisation configuré.'), 'success')
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Impossible de configurer la synchronisation.',
      )
    } finally {
      setBusy(false)
    }
  }

  const runSync = async (newPassword?: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await syncNow(newPassword)
      setNeedsPassword(false)
      setPassword('')
      if (result.conflicts > 0) {
        toast(
          `Synchronisation terminée avec ${result.conflicts} conflit${
            result.conflicts > 1 ? 's' : ''
          } archivé${result.conflicts > 1 ? 's' : ''}.`,
          'info',
        )
      } else {
        toast(tt('Synchronisation terminée.'), 'success')
      }
      if (result.warnings.length > 0) {
        toast(result.warnings.slice(0, 3).join(' '), 'info')
      }
    } catch (caught) {
      if (caught instanceof SyncEpochRequiredError) {
        setNeedsPassword(true)
        setError(caught.message)
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : 'La synchronisation a échoué.',
        )
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setShowDisable(false)
    setBusy(true)
    try {
      await disableSync()
      setNeedsPassword(false)
      setError(null)
      toast(tt('Synchronisation désactivée pour ce coffre.'), 'info')
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Désactivation impossible.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings__page" aria-labelledby="settings-sync">
      <div className="settings__page-head">
        <div>
          <h3 id="settings-sync">{tt('Synchronisation')}</h3>
          <p>
            Un dossier que vous contrôlez déjà (iCloud Drive, Dropbox, Syncthing,
            clé USB). Aucun serveur Coffre n’intervient.
          </p>
        </div>
      </div>

      <TravelModeSettings />

      <LanSyncSettings />

      {pendingConflicts.length > 0 && (
        <section className="settings-section">
          <div className="settings-section__head">
            <span className="settings-section__icon">
              <AlertTriangle size={18} />
            </span>
            <div>
              <h3>{tt('Conflits à examiner')}</h3>
              <p>
                {pendingConflicts.length} {tt('élément(s) avec un conflit de synchronisation')}
              </p>
            </div>
          </div>
          <ul className="history-list">
            {pendingConflicts.map((item) => (
              <li className="history-item" key={item.id}>
                <span className="history-item__body">
                  <span className="history-item__title">{item.title}</span>
                  <span className="history-item__meta">
                    {tt('Conflit du')}{' '}
                    {item.syncConflict?.at ? formatDateTime(item.syncConflict.at) : ''}
                  </span>
                </span>
                <button
                  type="button"
                  className="button button--secondary button--sm"
                  onClick={() => setConflictItem(item)}
                >
                  {tt('Examiner')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="settings-section">
        <div className="settings-section__head">
          <span className="settings-section__icon">
            <Cloud size={18} />
          </span>
          <div>
            <h3>{tt('Dossier partagé')}</h3>
            <p>
              Chaque appareil écrit un fichier chiffré distinct et lit les autres
              pour les fusionner.
            </p>
          </div>
        </div>

        {!isTauriRuntime() && !webSyncAvailable() ? (
          <p className="field__hint">
            Ce navigateur ne propose pas de sélection de dossier local. Utilisez
            l’export et l’import manuels, ou ouvrez Coffre dans l’application
            desktop.
          </p>
        ) : !config ? (
          <>
            <p className="field__hint">
              Choisissez un dossier déjà synchronisé entre vos appareils. Coffre y
              créera un sous-dossier <span className="mono">Coffre/&lt;id&gt;/</span>.
              {!isTauriRuntime() &&
                ' Le navigateur demandera l’autorisation de lire et écrire ce dossier.'}
            </p>
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--primary"
                onClick={() => void chooseFolder()}
                disabled={busy}
              >
                {busy ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <FolderOpen size={16} />
                )}
                Choisir un dossier
              </button>
            </div>
          </>
        ) : (
          <>
            <dl className="field__hint" style={{ display: 'grid', gap: '6px' }}>
              <div>
                <strong>{tt('Dossier :')}</strong>{' '}
                <span className="mono">{config.dir}</span>
              </div>
              <div>
                <strong>{tt('Fichier de cet appareil :')}</strong>{' '}
                <span className="mono">{syncDeviceFileName(config)}</span>
              </div>
              <div>
                <strong>{tt('Dernière synchronisation :')}</strong>{' '}
                {config.lastSyncAt ? formatDateTime(config.lastSyncAt) : 'jamais'}
              </div>
              {typeof config.lastConflicts === 'number' && config.lastConflicts > 0 && (
                <div>
                  <strong>{tt('Conflits archivés :')}</strong>{' '}
                  {config.lastConflicts}
                </div>
              )}
            </dl>

            {syncPending && (
              <p className="form-success" role="status">
                <RefreshCw size={16} />
                Des fichiers ont changé dans le dossier. Synchronisez pour les
                fusionner.
              </p>
            )}
            {config.lastWarning && (
              <p className="field__hint field__hint--error">
                <AlertTriangle size={14} /> {config.lastWarning}
              </p>
            )}
            {error && <p className="form-error">{error}</p>}

            {needsPassword && (
              <div className="form-grid">
                <label className="field field--full">
                  <span className="field__label">
                    Nouveau mot de passe maître (changé sur un autre appareil)
                  </span>
                  <input
                    className="input"
                    type="password"
                    autoComplete="off"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && password) {
                        void runSync(password)
                      }
                    }}
                  />
                </label>
                <div className="settings-actions settings-actions--start">
                  <button
                    type="button"
                    className="button button--primary"
                    onClick={() => void runSync(password)}
                    disabled={busy || !password}
                  >
                    {busy ? (
                      <LoaderCircle size={16} className="spin" />
                    ) : (
                      <Check size={16} />
                    )}
                    Synchroniser avec ce mot de passe
                  </button>
                </div>
              </div>
            )}

            {!needsPassword && (
              <div className="settings-actions settings-actions--start">
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => void runSync()}
                  disabled={busy}
                >
                  {busy ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : (
                    <RefreshCw size={16} />
                  )}
                  Synchroniser maintenant
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => void chooseFolder()}
                  disabled={busy}
                >
                  <FolderOpen size={16} />
                  Changer de dossier
                </button>
                <button
                  type="button"
                  className="button button--danger"
                  onClick={() => setShowDisable(true)}
                  disabled={busy}
                >
                  Désactiver
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="settings-section">
        <div className="settings-section__head">
          <span className="settings-section__icon">
            <Server size={18} />
          </span>
          <div>
            <h3>{tt('Serveur WebDAV (votre stockage)')}</h3>
            <p>
              {tt('Synchronisez via votre propre serveur WebDAV. Coffre y écrit un sous-dossier Coffre/<identifiant>/ ; aucun serveur Coffre n’intervient et le fichier envoyé reste chiffré.')}
            </p>
          </div>
        </div>

        {!isTauriRuntime() ? (
          <p className="field__hint">
            {tt('La synchronisation WebDAV est disponible dans l’application desktop.')}
          </p>
        ) : ncActive ? (
          <p className="field__hint">
            {tt('Une synchronisation Nextcloud est déjà configurée pour ce coffre (voir la section Nextcloud ci-dessous).')}
          </p>
        ) : davActive ? (
          <>
            <dl className="field__hint" style={{ display: 'grid', gap: '6px' }}>
              <div>
                <strong>{tt('URL :')}</strong>{' '}
                <span className="mono">{davCreds?.url ?? '…'}</span>
              </div>
              <div>
                <strong>{tt('Identifiant :')}</strong>{' '}
                <span className="mono">{davCreds?.username ?? '…'}</span>
              </div>
              <div>
                <strong>{tt('Dernière synchronisation :')}</strong>{' '}
                {config?.lastSyncAt ? formatDateTime(config.lastSyncAt) : 'jamais'}
              </div>
            </dl>
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--primary"
                onClick={() => void runSync()}
                disabled={busy || davBusy}
              >
                {busy ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />}
                {tt('Synchroniser maintenant')}
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => setShowDisable(true)}
                disabled={busy || davBusy}
              >
                {tt('Désactiver')}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="field__hint">
              {tt('Saisissez l’URL de base de votre serveur WebDAV (HTTPS requis, HTTP uniquement en local pour les tests). Vos identifiants sont chiffrés dans le coffre et ne sont jamais envoyés ailleurs qu’à ce serveur.')}
            </p>
            <div className="form-grid">
              <label className="field field--full">
                <span className="field__label">{tt('URL du serveur')}</span>
                <input
                  className="input"
                  type="url"
                  autoComplete="off"
                  placeholder={tt('https://dav.example.com/')}
                  value={davUrl}
                  onChange={(event) => setDavUrl(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">{tt('Identifiant')}</span>
                <input
                  className="input"
                  type="text"
                  autoComplete="username"
                  value={davUsername}
                  onChange={(event) => setDavUsername(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">{tt('Mot de passe du serveur')}</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={davPassword}
                  onChange={(event) => setDavPassword(event.target.value)}
                />
              </label>
            </div>
            {davError && <p className="form-error">{davError}</p>}
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--ghost"
                onClick={() => void testDav()}
                disabled={davBusy || !davUrl || !davUsername || !davPassword}
              >
                {davBusy ? <LoaderCircle size={16} className="spin" /> : <Server size={16} />}
                {tt('Tester la connexion')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void saveDav()}
                disabled={davBusy || !davUrl || !davUsername || !davPassword}
              >
                {davBusy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                {tt('Activer la synchronisation WebDAV')}
              </button>
            </div>
          </>
        )}
      </section>
      <section className="settings-section">
        <div className="settings-section__head">
          <span className="settings-section__icon">
            <Server size={18} />
          </span>
          <div>
            <h3>{tt('Serveur Nextcloud (votre stockage)')}</h3>
            <p>
              {tt('Synchronisez via votre instance Nextcloud en WebDAV : Coffre y écrit le même sous-dossier Coffre/<identifiant>/, avec le même moteur que le WebDAV ci-dessus. Le fichier envoyé reste chiffré.')}
            </p>
          </div>
        </div>

        {!isTauriRuntime() ? (
          <p className="field__hint">
            {tt('La synchronisation Nextcloud est disponible dans l’application desktop.')}
          </p>
        ) : ncActive ? (
          <>
            <dl className="field__hint" style={{ display: 'grid', gap: '6px' }}>
              <div>
                <strong>{tt('URL :')}</strong>{' '}
                <span className="mono">{davCreds?.url ?? '…'}</span>
              </div>
              <div>
                <strong>{tt('Identifiant :')}</strong>{' '}
                <span className="mono">{davCreds?.username ?? '…'}</span>
              </div>
              <div>
                <strong>{tt('Dernière synchronisation :')}</strong>{' '}
                {config?.lastSyncAt ? formatDateTime(config.lastSyncAt) : 'jamais'}
              </div>
            </dl>
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--primary"
                onClick={() => void runSync()}
                disabled={busy || ncBusy}
              >
                {busy ? <LoaderCircle size={16} className="spin" /> : <RefreshCw size={16} />}
                {tt('Synchroniser maintenant')}
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => setShowDisable(true)}
                disabled={busy || ncBusy}
              >
                {tt('Désactiver')}
              </button>
            </div>
          </>
        ) : davActive ? (
          <p className="field__hint">
            {tt('Une synchronisation WebDAV est déjà configurée pour ce coffre. Désactivez-la pour configurer Nextcloud à la place.')}
          </p>
        ) : (
          <>
            <p className="field__hint">
              {tt('Créez un mot de passe d’application dans les réglages de sécurité de votre Nextcloud, puis saisissez l’URL du serveur. Coffre utilise /remote.php/dav/files/<identifiant>/ ; vos identifiants sont chiffrés dans le coffre, comme pour le WebDAV, et rien n’est envoyé tant que vous ne testez pas ou n’activez pas la synchronisation.')}
            </p>
            <div className="form-grid">
              <label className="field field--full">
                <span className="field__label">{tt('URL du serveur Nextcloud')}</span>
                <input
                  className="input"
                  type="url"
                  autoComplete="off"
                  placeholder={tt('https://cloud.example.com/')}
                  value={ncUrl}
                  onChange={(event) => setNcUrl(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">{tt('Identifiant Nextcloud')}</span>
                <input
                  className="input"
                  type="text"
                  autoComplete="username"
                  value={ncUsername}
                  onChange={(event) => setNcUsername(event.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">{tt('Mot de passe d’application Nextcloud')}</span>
                <input
                  className="input"
                  type="password"
                  autoComplete="off"
                  value={ncAppPassword}
                  onChange={(event) => setNcAppPassword(event.target.value)}
                />
              </label>
            </div>
            {ncError && <p className="form-error">{ncError}</p>}
            <div className="settings-actions settings-actions--start">
              <button
                type="button"
                className="button button--ghost"
                onClick={() => void testNc()}
                disabled={ncBusy || !ncUrl || !ncUsername || !ncAppPassword}
              >
                {ncBusy ? <LoaderCircle size={16} className="spin" /> : <Server size={16} />}
                {tt('Tester la connexion')}
              </button>
              <button
                type="button"
                className="button button--primary"
                onClick={() => void saveNc()}
                disabled={ncBusy || !ncUrl || !ncUsername || !ncAppPassword}
              >
                {ncBusy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
                {tt('Activer la synchronisation Nextcloud')}
              </button>
            </div>
          </>
        )}
      </section>
      {conflictItem && (
        <ConflictResolutionDialog
          item={conflictItem}
          onClose={() => setConflictItem(null)}
          onResolved={() => setConflictItem(null)}
        />
      )}

      {showDisable && (
        <ConfirmDialog
          title={tt('Désactiver la synchronisation ?')}
          description={tt(
            'Le fichier de cet appareil reste dans le dossier, mais Coffre ne le lira ni ne l’écrira plus.',
          )}
          confirmLabel={tt('Désactiver')}
          onClose={() => setShowDisable(false)}
          onConfirm={() => void remove()}
        />
      )}
    </section>
  )
}
