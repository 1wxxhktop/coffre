import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  Check,
  Copy,
  Dices,
  History,
  RefreshCw,
  Wand2,
} from 'lucide-react'
import { Modal } from './Modal'
import { PasswordStrength } from './PasswordStrength'
import {
  generatePassphrase,
  generatePassword,
  generatedEntropy,
  passphraseEntropy,
  wordlistSize,
  type PassphraseOptions,
  type PasswordOptions,
} from '../lib/generator'
import {
  loadGeneratorPreferences,
  saveGeneratorPreferences,
  type GeneratorPreferences,
} from '../lib/generatorOptions'
import {
  MAX_GENERATOR_SITE_MODELS,
  normalizedSiteDomain,
  removeGeneratorSiteModel,
  resolveGeneratorSiteModel,
  upsertGeneratorSiteModel,
  type GeneratorSiteModel,
} from '../lib/siteGeneratorModels'
import { copySensitive } from '../lib/clipboard'
import { generatePasswordForRules, passwordRulesForUrl, sitePasswordEntropy } from '../lib/passwordRules'
import { hostFromUrl } from '../lib/extensionProtocol'
import { ensurePublicSuffixListLoaded } from '../lib/publicSuffixList'
import { nextTabIndex } from '../lib/rovingTabs'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { useToast } from '../state/ToastProvider'

const GeneratorHistoryDialog = lazy(() =>
  import('./GeneratorHistoryDialog').then((module) => ({
    default: module.GeneratorHistoryDialog,
  })),
)

interface GeneratorDialogProps {
  onClose: () => void
  onUse?: (value: string) => void
  /** URL ou hôte permettant d’appliquer les règles du site. */
  url?: string
  /** Enregistre un secret généré dans l’historique chiffré du coffre. */
  onRecord?: (input: { password: string; host?: string }) => Promise<void>
}

export function GeneratorDialog({
  onClose,
  onUse,
  url,
  onRecord,
}: GeneratorDialogProps) {
  const { settings, updateSettings } = useSettings()
  const { tt } = useI18n()
  const { toast } = useToast()
  const siteModels = settings.generatorSiteModels
  const [initialSiteModel] = useState(() =>
    resolveGeneratorSiteModel(siteModels, url ?? ''),
  )
  const [initialPreferences] = useState<GeneratorPreferences>(
    () => initialSiteModel?.preferences ?? loadGeneratorPreferences(),
  )
  const [preferences, setPreferences] = useState<GeneratorPreferences>(initialPreferences)
  // Un modèle pré-rempli ne réécrit pas les préférences globales tant que
  // l’utilisateur ne change pas les options (double montage compris).
  const savedPreferencesKey = useRef(JSON.stringify(initialPreferences))
  const {
    mode,
    password: passwordOptions,
    passphrase: passphraseOptions,
  } = preferences
  const [copied, setCopied] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [siteInput, setSiteInput] = useState(() => normalizedSiteDomain(url ?? '') ?? '')
  const [siteError, setSiteError] = useState<string | null>(null)
  const enteredDomain = normalizedSiteDomain(siteInput)
  const enteredModel = enteredDomain
    ? (siteModels.find((model) => model.domain === enteredDomain) ?? null)
    : null

  useEffect(() => {
    const key = JSON.stringify(preferences)
    if (key === savedPreferencesKey.current) return
    savedPreferencesKey.current = key
    saveGeneratorPreferences(preferences)
  }, [preferences])

  const domain = hostFromUrl(url ?? '')
  const siteRules = useMemo(() => passwordRulesForUrl(url ?? ''), [url])
  const password = useMemo(
    () =>
      siteRules
        ? generatePasswordForRules(siteRules.rules, passwordOptions.length)
        : generatePassword(passwordOptions),
    [passwordOptions, siteRules],
  )
  const passphrase = useMemo(
    () => generatePassphrase(passphraseOptions),
    [passphraseOptions],
  )

  const value = mode === 'password' ? password : passphrase
  const entropy =
    mode === 'password'
      ? siteRules
        ? sitePasswordEntropy(siteRules.rules, passwordOptions.length)
        : generatedEntropy(passwordOptions)
      : passphraseEntropy(passphraseOptions)

  const updatePassword = (partial: Partial<PasswordOptions>) => {
    setPreferences((previous) => ({
      ...previous,
      password: { ...previous.password, ...partial },
    }))
    setCopied(false)
  }

  const updatePassphrase = (partial: Partial<PassphraseOptions>) => {
    setPreferences((previous) => ({
      ...previous,
      passphrase: { ...previous.passphrase, ...partial },
    }))
    setCopied(false)
  }

  const regenerate = () => {
    // De nouveaux objets d’options forcent la régénération des deux modes.
    setPreferences((previous) => ({
      ...previous,
      password: { ...previous.password },
      passphrase: { ...previous.passphrase },
    }))
    setCopied(false)
  }

  const saveAsSiteModel = async () => {
    // Jamais d’enregistrement sur le repli PSL réduit : la liste active
    // ne connaît pas les suffixes publics par joker (par ex.
    // `foo.sch.uk` passerait pour un domaine sous le repli). On attend
    // la liste complète et on refuse nommément si elle est indisponible.
    try {
      await ensurePublicSuffixListLoaded()
    } catch {
      const message = tt(
        'Liste complète des suffixes publics indisponible : modèle non enregistré',
      )
      setSiteError(message)
      toast(message, 'error')
      return
    }
    const result = upsertGeneratorSiteModel(siteModels, siteInput, preferences)
    if (!result.ok) {
      const message =
        result.reason === 'invalid-domain'
          ? tt('Domaine invalide : saisissez un domaine valide, par exemple exemple.com')
          : tt('Limite de {max} modèles atteinte : supprimez un modèle avant d’enregistrer un autre').replace('{max}', String(MAX_GENERATOR_SITE_MODELS))
      setSiteError(message)
      toast(message, 'error')
      return
    }
    setSiteError(null)
    updateSettings({ generatorSiteModels: result.models })
    setSiteInput(result.model.domain)
    toast(tt('Modèle enregistré pour {domain}').replace('{domain}', result.model.domain), 'success')
  }

  const deleteSiteModel = (domain: string) => {
    updateSettings({ generatorSiteModels: removeGeneratorSiteModel(siteModels, domain) })
    if (enteredDomain === domain) setSiteError(null)
    toast(tt('Modèle supprimé pour {domain}').replace('{domain}', domain), 'success')
  }

  const applySiteModel = (model: GeneratorSiteModel) => {
    setPreferences({
      mode: model.preferences.mode,
      password: { ...model.preferences.password },
      passphrase: { ...model.preferences.passphrase },
    })
    setSiteInput(model.domain)
    setSiteError(null)
    setCopied(false)
  }
  const record = (secret: string) => {
    if (!secret) return
    void onRecord?.({ password: secret, host: domain || undefined })
  }

  const copy = async () => {
    const success = await copySensitive(value, settings.clipboardClearSeconds, () =>
      toast(tt('Presse-papiers effacé'), 'info'),
    )
    if (!success) {
      toast(tt('Impossible de copier'), 'error')
      return
    }
    record(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
    toast(tt('Valeur copiée'), 'success')
  }

  const use = () => {
    record(value)
    onUse?.(value)
    onClose()
  }

  const onTabsKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role="tab"]:not(:disabled)',
      ),
    )
    const next = nextTabIndex(
      event.key,
      tabs.indexOf(document.activeElement as HTMLButtonElement),
      tabs.length,
    )
    if (next === null) return
    event.preventDefault()
    tabs[next].focus()
    tabs[next].click()
  }

  if (showHistory) {
    return (
      <Suspense
        fallback={
          <Modal
            title={tt('Historique du générateur')}
            size="md"
            fullscreen
            onClose={() => setShowHistory(false)}
          >
            <p>{tt('Chargement…')}</p>
          </Modal>
        }
      >
        <GeneratorHistoryDialog
          onClose={() => setShowHistory(false)}
          onCreated={() => {
            setShowHistory(false)
            onClose()
          }}
        />
      </Suspense>
    )
  }

  return (
    <Modal
      title={tt('Générateur')}
      description={tt(
        'Généré localement avec le générateur cryptographique du navigateur.',
      )}
      size="md"
      fullscreen
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button button--ghost" onClick={regenerate}>
            <RefreshCw size={16} />
            {tt('Régénérer')}
          </button>
          <div className="modal__footer-actions">
            <button type="button" className="button button--secondary" onClick={() => void copy()}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? tt('Copié') : tt('Copier')}
            </button>
            {onUse && (
              <button type="button" className="button button--primary" onClick={use}>
                <Wand2 size={16} />
                {tt('Utiliser')}
              </button>
            )}
          </div>
        </>
      }
    >
      <div className="generator">
        {siteRules && (
          <p className="settings-copy">
            {tt('Règles du site appliquées :')} <strong>{siteRules.domain}</strong>
          </p>
        )}
        <div
          className="tabs"
          role="tablist"
          aria-label={tt('Type de secret')}
          onKeyDown={onTabsKeyDown}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'password'}
            tabIndex={mode === 'password' ? 0 : -1}
            className={`tab ${mode === 'password' ? 'is-active' : ''}`}
            onClick={() => setPreferences((previous) => ({ ...previous, mode: 'password' }))}
          >
            Mot de passe
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'passphrase'}
            tabIndex={mode === 'passphrase' ? 0 : -1}
            className={`tab ${mode === 'passphrase' ? 'is-active' : ''}`}
            onClick={() => setPreferences((previous) => ({ ...previous, mode: 'passphrase' }))}
          >
            Phrase de passe
          </button>
        </div>

        <button
          type="button"
          className="link-button generator__history-button"
          onClick={() => setShowHistory(true)}
        >
          <History size={14} />
          {tt('Historique')}
        </button>

        <section className="generator__site-model" aria-label={tt('Modèle par site')}>
          <label className="field">
            <span className="field__label">{tt('Site (domaine)')}</span>
            <input
              className="input"
              value={siteInput}
              onChange={(event) => {
                setSiteInput(event.target.value)
                setSiteError(null)
              }}
              inputMode="url"
              autoComplete="off"
            />
          </label>
          {enteredDomain && enteredModel && (
            <p className="generator__site-model-status">
              {tt('Modèle enregistré pour {domain}').replace('{domain}', enteredDomain)}
            </p>
          )}
          {siteError && (
            <p className="generator__site-model-error" role="alert">{siteError}</p>
          )}
          <div className="generator__site-model-actions">
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void saveAsSiteModel()}
              disabled={!siteInput.trim()}
            >
              {enteredModel ? tt('Remplacer le modèle de ce site') : tt('Enregistrer comme modèle de ce site')}
            </button>
            {enteredDomain && enteredModel && (
              <button type="button" className="button button--ghost" onClick={() => deleteSiteModel(enteredDomain)}>
                {tt('Supprimer le modèle')}
              </button>
            )}
          </div>
          {siteModels.length > 0 && (
            <ul className="generator__site-models">
              {siteModels.map((model) => (
                <li key={model.domain}>
                  <span>{model.domain}</span>
                  <span className="generator__site-models-actions">
                    <button
                      type="button"
                      className="button button--ghost"
                      aria-label={tt('Appliquer le modèle de {domain}').replace('{domain}', model.domain)}
                      onClick={() => applySiteModel(model)}
                    >
                      {tt('Appliquer')}
                    </button>
                    <button
                      type="button"
                      className="button button--ghost"
                      aria-label={tt('Supprimer le modèle de {domain}').replace('{domain}', model.domain)}
                      onClick={() => deleteSiteModel(model.domain)}
                    >
                      {tt('Supprimer')}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <div className="generator__output">
          <code>{value}</code>
          <button
            type="button"
            className="icon-button"
            onClick={() => void copy()}
            aria-label={tt('Copier la valeur générée')}
          >
            {copied ? <Check size={18} /> : <Copy size={18} />}
          </button>
        </div>

        <PasswordStrength entropy={entropy} showEntropy />

        {mode === 'password' ? (
          <div className="generator__settings">
            <label className="field">
              <span className="field__label">
                Longueur <strong>{passwordOptions.length}</strong>
              </span>
              <input
                type="range"
                min={8}
                max={64}
                step={1}
                value={passwordOptions.length}
                onChange={(event) =>
                  updatePassword({ length: Number(event.target.value) })
                }
                className="range"
              />
            </label>

            <div className="toggle-grid">
              <Toggle
                label="Minuscules"
                checked={passwordOptions.lowercase}
                onChange={(lowercase) => updatePassword({ lowercase })}
              />
              <Toggle
                label="Majuscules"
                checked={passwordOptions.uppercase}
                onChange={(uppercase) => updatePassword({ uppercase })}
              />
              <Toggle
                label="Chiffres"
                checked={passwordOptions.digits}
                onChange={(digits) => updatePassword({ digits })}
              />
              <Toggle
                label="Symboles"
                checked={passwordOptions.symbols}
                onChange={(symbols) => updatePassword({ symbols })}
              />
            </div>

            <Toggle
              label="Éviter les caractères ambigus (O, 0, I, l, 1…)"
              checked={passwordOptions.excludeAmbiguous}
              onChange={(excludeAmbiguous) => updatePassword({ excludeAmbiguous })}
            />
          </div>
        ) : (
          <div className="generator__settings">
            <label className="field">
              <span className="field__label">
                Nombre de mots <strong>{passphraseOptions.words}</strong>
              </span>
              <input
                type="range"
                min={3}
                max={10}
                step={1}
                value={passphraseOptions.words}
                onChange={(event) =>
                  updatePassphrase({ words: Number(event.target.value) })
                }
                className="range"
              />
            </label>

            <label className="field">
              <span className="field__label">{tt('Séparateur')}</span>
              <select
                className="input"
                value={passphraseOptions.separator}
                onChange={(event) => updatePassphrase({ separator: event.target.value })}
              >
                <option value="-">{tt('Tiret ( - )')}</option>
                <option value=".">{tt('Point ( . )')}</option>
                <option value="_">{tt('Tiret bas ( _ )')}</option>
                <option value=" ">{tt('Espace')}</option>
              </select>
            </label>

            <Toggle
              label="Majuscule au début de chaque mot"
              checked={passphraseOptions.capitalize}
              onChange={(capitalize) => updatePassphrase({ capitalize })}
            />
            <Toggle
              label="Ajouter un nombre à la fin"
              checked={passphraseOptions.includeNumber}
              onChange={(includeNumber) => updatePassphrase({ includeNumber })}
            />

            <p className="generator__note">
              <Dices size={15} />
              Liste EFF de {wordlistSize().toLocaleString('fr-FR')} mots, ~12,9 bits par mot.
            </p>
          </div>
        )}
      </div>
    </Modal>
  )
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="toggle__track" aria-hidden="true">
        <span className="toggle__thumb" />
      </span>
      <span>{label}</span>
    </label>
  )
}
