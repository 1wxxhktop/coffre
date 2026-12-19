import {
  useState,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from 'react'
import {
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Link2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { Menu } from './Menu'
import { SiteUrlsField } from './SiteUrlsField'
import { AttachmentsSection } from './ItemAttachmentsSection'
import type { AttachmentProgress } from './useItemAttachments'
import { TotpCode } from './TotpCode'
import { TotpQrImagePicker } from './TotpQrImagePicker'
import { ItemIcon } from './ItemIcon'
import { useI18n } from '../state/I18nProvider'
import { useSettings } from '../state/SettingsProvider'
import { randomId } from '../lib/crypto'
import {
  formatCardNumberInput,
  formatIbanInput,
  formatPhoneInput,
  formatSortCodeInput,
  sanitizeCardNumber,
} from '../lib/formatting'
import { cx } from '../lib/cx'
import { isTauriRuntime } from '../lib/external'
import {
  SIGN_IN_METHOD_FIELD_MAX_LENGTH,
  SIGN_IN_METHOD_SUGGESTIONS,
  signInMethodOf,
  upsertSignInMethodField,
} from '../lib/loginMethod'
import { DEFAULT_AUTOTYPE_SEQUENCE } from '../lib/autotype'
import { isTotpUri, normalizeTotpUri, totpInputValue } from '../lib/totp'
import {
  CUSTOM_FIELD_TYPE_LABELS,
  isCustomFieldValueValid,
  isMonospaceFieldType,
  isSecretFieldType,
  normalizeColorValue,
  sameVaultReferenceTarget,
  type ReferenceCandidate,
} from '../lib/customFields'
import {
  CUSTOM_FIELD_PRESET_GROUPS,
  UNIQUE_CUSTOM_FIELD_PRESETS,
  type CustomFieldPreset,
} from '../lib/customFieldPresets'
import { MAX_RECOVERY_CODES } from '../lib/recoveryCodes'
import type { LocalItemTemplate } from '../lib/itemTemplates'
import type { AutotypeSequenceIssue } from '../lib/autotypeSequence'
import {
  CUSTOM_FIELD_TYPES,
  DOCUMENT_KINDS,
  MAX_CUSTOM_FIELDS,
  WIFI_SECURITY,
  itemTypeLabel,
  type AttachmentMeta,
  type CustomField,
  type CustomFieldType,
  type DocumentKind,
  type ItemDraft,
  type ItemType,
  type VaultItem,
  type VaultSummary,
  type WifiSecurity,
} from '../lib/types'

interface ItemEditFormProps {
  current: VaultItem | undefined
  draft: ItemDraft
  patch: (partial: Record<string, unknown>) => void
  vaults: VaultSummary[]
  tagsInput: string
  setTagsInput: Dispatch<SetStateAction<string>>
  titleInputRef: RefObject<HTMLInputElement | null>
  passwordInputRef: RefObject<HTMLInputElement | null>
  autotypeInputRef: RefObject<HTMLInputElement | null>
  typePickerRef: RefObject<HTMLDivElement | null>
  titleTouchedRef: { current: boolean }
  visibleTypes: ItemType[]
  hiddenTypes: ItemType[]
  onTypesKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  switchType: (type: ItemType) => void
  factoryTemplates: readonly LocalItemTemplate[]
  userTemplates: readonly LocalItemTemplate[]
  selectedTemplateId: string
  onApplyTemplate: (id: string) => void
  toggleExpiryReminder: (enabled: boolean) => void
  showPassword: boolean
  setShowPassword: Dispatch<SetStateAction<boolean>>
  setGeneratorTarget: Dispatch<
    SetStateAction<'item' | { fieldId: string } | null>
  >
  handleLoginUrls: (urls: string[]) => void
  applyPasswordSuggestion: () => Promise<void>
  suggestedPassword: string
  showPasswordSuggestion: boolean
  showSuggestion: boolean
  setShowSuggestion: Dispatch<SetStateAction<boolean>>
  moreOptionsOpen: boolean
  setMoreOptionsOpen: Dispatch<SetStateAction<boolean>>
  totpTyped: { text: string; uri: string } | null
  setTotpTyped: Dispatch<SetStateAction<{ text: string; uri: string } | null>>
  totpQrPreview: { issuer: string; account: string } | null
  setTotpQrPreview: Dispatch<SetStateAction<{ issuer: string; account: string } | null>>
  autotypeIssue: AutotypeSequenceIssue | null
  autotypeIssueText: (issue: AutotypeSequenceIssue) => string
  importRecoveryCodes: (replace: boolean) => void
  recoveryImport: string
  setRecoveryImport: Dispatch<SetStateAction<string>>
  addCustomField: (preset?: CustomFieldPreset) => void
  updateCustomField: (id: string, partial: Partial<CustomField>) => void
  deleteCustomField: (id: string) => void
  moveCustomField: (fromId: string, toIndex: number) => void
  toggleCustomFieldExpiry: (id: string, enabled: boolean) => void
  dragFieldId: string | null
  dropFieldId: string | null
  setDragFieldId: Dispatch<SetStateAction<string | null>>
  setDropFieldId: Dispatch<SetStateAction<string | null>>
  openRelatedPicker: (mode: 'draft' | 'detail') => void
  toggleRelated: (itemId: string) => void
  items: VaultItem[]
  attachmentBusy: boolean
  attachmentError: string | null
  attachmentProgress: AttachmentProgress | null
  onCancelAttachmentUpload: () => void
  uploadAttachments: (files: FileList | null) => Promise<void>
  uploadLargeAttachment: () => Promise<void>
  previewAttachment: (attachment: AttachmentMeta) => Promise<void>
  saveAttachment: (attachmentId: string) => Promise<void>
  setAttachmentToDelete: Dispatch<SetStateAction<AttachmentMeta | null>>
  error: string | null
}

/**
 * Formulaire d’édition d’un élément (O12, tranche 2) : extraction mécanique
 * du fragment d’édition de ItemDialog, sans changement visible. L’état du
 * brouillon, la sauvegarde et l’écriture des pièces jointes restent
 * orchestrés par ItemDialog, qui passe des props explicites.
 */
export function ItemEditForm({
  current,
  draft,
  patch,
  vaults,
  tagsInput,
  setTagsInput,
  titleInputRef,
  passwordInputRef,
  autotypeInputRef,
  typePickerRef,
  titleTouchedRef,
  visibleTypes,
  hiddenTypes,
  onTypesKeyDown,
  switchType,
  factoryTemplates,
  userTemplates,
  selectedTemplateId,
  onApplyTemplate,
  toggleExpiryReminder,
  showPassword,
  setShowPassword,
  setGeneratorTarget,
  handleLoginUrls,
  applyPasswordSuggestion,
  suggestedPassword,
  showPasswordSuggestion,
  showSuggestion,
  setShowSuggestion,
  moreOptionsOpen,
  setMoreOptionsOpen,
  totpTyped,
  setTotpTyped,
  totpQrPreview,
  setTotpQrPreview,
  autotypeIssue,
  autotypeIssueText,
  importRecoveryCodes,
  recoveryImport,
  setRecoveryImport,
  addCustomField,
  updateCustomField,
  deleteCustomField,
  moveCustomField,
  toggleCustomFieldExpiry,
  dragFieldId,
  dropFieldId,
  setDragFieldId,
  setDropFieldId,
  openRelatedPicker,
  toggleRelated,
  items,
  attachmentBusy,
  attachmentError,
  attachmentProgress,
  onCancelAttachmentUpload,
  uploadAttachments,
  uploadLargeAttachment,
  previewAttachment,
  saveAttachment,
  setAttachmentToDelete,
  error,
}: ItemEditFormProps) {
  const { tt } = useI18n()
  const { settings } = useSettings()
  // C02 : candidats d’une référence — même coffre, hors corbeille, hors soi-même.
  const referenceCandidates = items.filter(
    (candidate) =>
      candidate.vaultId === draft.vaultId &&
      !candidate.deletedAt &&
      candidate.id !== draft.id,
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

  return (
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

      {!current && (
        <label className="field field--full">
          <span className="field__label">{tt('Modèle')}</span>
          <select
            className="input"
            value={selectedTemplateId}
            onChange={(event) => onApplyTemplate(event.target.value)}
            aria-label={tt('Modèle')}
          >
            <option value="">{tt('Aucun modèle')}</option>
            {factoryTemplates.length > 0 && (
              <optgroup label={tt('Modèles livrés')}>
                {factoryTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {tt(template.name)} — {itemTypeLabel(template.type)}
                  </option>
                ))}
              </optgroup>
            )}
            {userTemplates.length > 0 && (
              <optgroup label={tt('Mes modèles')}>
                {userTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} — {itemTypeLabel(template.type)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <span className="field__hint">
            {tt(
              'Le modèle pré-remplit la structure : type, étiquettes, champs et squelette de note. Aucune valeur n’est reprise.',
            )}
          </span>
        </label>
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

          <TotpQrImagePicker
            preview={totpQrPreview}
            onExtracted={(extracted) => {
              setTotpTyped(null)
              setTotpQrPreview({
                issuer: extracted.issuer,
                account: extracted.account,
              })
              patch({ totp: extracted.uri })
            }}
          >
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
          </TotpQrImagePicker>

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
                {autotypeIssueText(autotypeIssue)}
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
                  vaultId={draft.vaultId}
                  referenceItems={referenceCandidates}
                  attachments={draft.attachments ?? []}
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
        progress={attachmentProgress}
        onCancelUpload={onCancelAttachmentUpload}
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
  )
}

/** Saisie d’une valeur de champ personnalisé, adaptée à son type. */
function CustomFieldInput({
  field,
  vaultId,
  referenceItems,
  attachments,
  onChange,
  onGeneratePassword,
}: {
  field: CustomField
  /** Coffre de l’élément édité (C02 : références limitées à ce coffre). */
  vaultId: string
  referenceItems: Array<ReferenceCandidate & { title: string }>
  attachments: AttachmentMeta[]
  onChange: (value: string) => void
  onGeneratePassword?: () => void
}) {
  const { tt } = useI18n()
  const { settings } = useSettings()
  const [visible, setVisible] = useState(false)
  const [referenceSearch, setReferenceSearch] = useState('')
  const label = `${tt('Valeur de')} ${field.label || tt('champ')}`
  const referenceTarget =
    field.type === 'reference'
      ? sameVaultReferenceTarget(field.value, referenceItems, vaultId)
      : undefined
  const invalid =
    field.type === 'reference'
      ? Boolean(field.value.trim()) && !referenceTarget
      : field.type === 'file'
        ? Boolean(field.value.trim()) &&
          !attachments.some((attachment) => attachment.id === field.value.trim())
        : !isCustomFieldValueValid(field.type, field.value)
  const invalidMessage =
    field.type === 'color'
      ? tt('Couleur invalide : utilisez un code hexadécimal comme #336699.')
      : field.type === 'reference'
        ? tt('Référence invalide : choisissez un élément du même coffre.')
        : field.type === 'file'
          ? tt('Pièce jointe introuvable dans cet élément.')
          : tt('Valeur inhabituelle pour ce type de champ.')
  const filteredReferences = referenceItems.filter((candidate) =>
    candidate.title.toLowerCase().includes(referenceSearch.trim().toLowerCase()),
  )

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
  if (field.type === 'color') {
    const normalized = normalizeColorValue(field.value)
    control = (
      <span className="custom-field__color">
        <input
          type="color"
          className="input custom-field__color-picker"
          value={normalized || '#000000'}
          onChange={(event) => onChange(event.target.value)}
          aria-label={`${tt('Sélecteur de couleur')} — ${field.label || tt('champ')}`}
        />
        <input
          className="input input--mono custom-field__value"
          type="text"
          value={field.value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={7}
          placeholder="#336699"
          autoComplete="off"
          spellCheck={false}
          aria-label={label}
        />
      </span>
    )
  } else if (field.type === 'reference') {
    control = (
      <span className="custom-field__reference">
        <input
          className="input custom-field__value"
          type="search"
          value={referenceSearch}
          onChange={(event) => setReferenceSearch(event.target.value)}
          placeholder={tt('Rechercher un élément…')}
          autoComplete="off"
          aria-label={tt('Rechercher un élément du coffre')}
        />
        <select
          className="input custom-field__value"
          value={field.value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
        >
          <option value="">{tt('Aucun élément')}</option>
          {field.value && !referenceTarget && (
            <option value={field.value}>{tt('Référence introuvable')}</option>
          )}
          {filteredReferences.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.title}
            </option>
          ))}
        </select>
      </span>
    )
  } else if (field.type === 'file') {
    control = (
      <span className="custom-field__reference">
        <select
          className="input custom-field__value"
          value={field.value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={label}
        >
          <option value="">{tt('Aucune pièce jointe')}</option>
          {field.value &&
            !attachments.some((attachment) => attachment.id === field.value.trim()) && (
              <option value={field.value}>{tt('Pièce jointe introuvable')}</option>
            )}
          {attachments.map((attachment) => (
            <option key={attachment.id} value={attachment.id}>
              {attachment.name}
            </option>
          ))}
        </select>
        {attachments.length === 0 && (
          <span className="field__hint">
            {tt('Ajoutez d’abord une pièce jointe à cet élément, puis choisissez-la ici.')}
          </span>
        )}
      </span>
    )
  } else if (field.type === 'multiline') {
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
        <span className="field__hint field__hint--error">{invalidMessage}</span>
      )}
    </span>
  )
}
