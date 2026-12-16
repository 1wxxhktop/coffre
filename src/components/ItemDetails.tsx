import { useState, type MouseEvent as ReactMouseEvent } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Link2,
  Paperclip,
  Pencil,
  Plus,
  ShieldAlert,
  Star,
  Tag,
  Wand2,
} from 'lucide-react'
import { AttachmentsSection } from './ItemAttachmentsSection'
import type { AttachmentProgress } from './useItemAttachments'
import { MarkdownNotes } from './MarkdownNotes'
import { TotpCode } from './TotpCode'
import { ItemIcon } from './ItemIcon'
import { PasswordReadingMode } from './PasswordReadingMode'
import { PasswordStrength } from './PasswordStrength'
import { useI18n } from '../state/I18nProvider'
import { formatDateTime } from '../lib/settings'
import {
  cardExpiryDate,
  daysUntil,
  expiryBadgeLabel,
  expiryDescription,
  expiryTone,
  formatExpiryDate,
  parseDateOnly,
} from '../lib/expiry'
import {
  PASSWORD_ISSUE_CATEGORIES,
  type ItemSecurityFacts,
  type ItemSecurityIssue,
} from '../lib/security'
import { estimateEntropy, passwordStrength } from '../lib/strength'
import { cx } from '../lib/cx'
import { safeExternalUrl as safeUrl } from '../lib/url'
import { handleExternalClick, openExternal } from '../lib/external'
import { hostFromUrl } from '../lib/extensionProtocol'
import { siteSecurityForHost } from '../lib/siteSecurity'
import { isTotpUri } from '../lib/totp'
import { loginPasswordAndTotpTogether } from '../lib/totpColocation'
import {
  formatCustomDate,
  formatCustomMonth,
  isMonospaceFieldType,
  isSecretFieldType,
  normalizeColorValue,
  sameVaultReferenceTarget,
} from '../lib/customFields'
import { qrDataUrl } from '../lib/qr'
import { wifiQrPayload } from '../lib/wifi'
import { remainingRecoveryCodes } from '../lib/recoveryCodes'
import {
  itemSubtitle,
  itemTypeLabel,
  type AttachmentMeta,
  type RecoveryCode,
  type VaultItem,
} from '../lib/types'
import type { LoginPasskeyAssociation } from '../lib/loginMethod'

function mask(value: string): string {
  return '•'.repeat(Math.min(Math.max(value.length, 6), 24))
}

function formatCardNumber(value: string): string {
  return value.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim()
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

const TWO_FACTOR_LABELS: Record<string, string> = {
  totp: 'TOTP',
  sms: 'SMS',
  call: 'Appel',
  email: 'E-mail',
  u2f: 'Clé matérielle',
  'custom-software': 'Application',
  'custom-hardware': 'Matériel',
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
  /** C02 : éléments résolvables pour les champs référence (même coffre). */
  referenceItems?: VaultItem[]
  onAssociate?: () => void
  canAssociate?: boolean
  onGeneratePassword: () => void
  onChangePassword?: () => void
  onEditItem: () => void
  onOpenItem?: (itemId: string) => void
  attachmentBusy: boolean
  attachmentError: string | null
  attachmentProgress?: AttachmentProgress | null
  onCancelAttachmentUpload?: () => void
  onAddAttachment: (files: FileList | null) => Promise<void>
  onDownloadAttachment: (attachmentId: string) => Promise<void>
  onDeleteAttachment: (attachment: AttachmentMeta) => void
  onCopyRecoveryCode: (code: RecoveryCode) => Promise<void>
  onToggleRecoveryCode: (code: RecoveryCode) => Promise<void>
  /** Ouvre l’aperçu en mémoire d’une pièce jointe. */
  onPreviewAttachment?: (attachment: AttachmentMeta) => Promise<void>
  /** Appelé après une copie depuis la fiche. */
  onUsed?: () => void
  /** U25 : coffre verrouillé — le mode lecture se ferme immédiatement. */
  vaultLocked?: boolean
  /** U25 : délai de masquage du mode lecture fourni par le parent (réglage presse-papiers) ; absent = défaut du composant. */
  readingAutoHideMs?: number
  /** P21 : signaler mot de passe + secret TOTP dans le même élément (opt-in, défaut off). */
  passwordTotpColocationAlert?: boolean
  /** P21 : autres coffres où déplacer le seul code 2FA. */
  otherVaults?: Array<{ id: string; name: string }>
  /** P21 : déplace le secret TOTP vers le coffre cible ; lève en cas d’échec. */
  onMoveTotpToVault?: (targetVaultId: string) => Promise<void>
}

export function ItemDetails({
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
  referenceItems = [],
  onAssociate,
  canAssociate = false,
  onGeneratePassword,
  onChangePassword,
  onEditItem,
  onOpenItem,
  attachmentBusy,
  attachmentError,
  attachmentProgress,
  onCancelAttachmentUpload,
  onAddAttachment,
  onDownloadAttachment,
  onDeleteAttachment,
  onCopyRecoveryCode,
  onToggleRecoveryCode,
  onPreviewAttachment,
  onUsed,
  vaultLocked = false,
  readingAutoHideMs,
  passwordTotpColocationAlert = false,
  otherVaults = [],
  onMoveTotpToVault,
}: ItemDetailsProps) {
  const { tt, intl } = useI18n()
  const [showWifiQr, setShowWifiQr] = useState(false)
  // U25 : mode lecture ouvert (clé de révélation), au plus un à la fois.
  const [readingKey, setReadingKey] = useState<string | null>(null)
  const [readingItemId, setReadingItemId] = useState(item.id)
  if (readingItemId !== item.id) {
    setReadingItemId(item.id)
    setReadingKey(null)
  }
  const toggleReading = (key: string) =>
    setReadingKey((previous) => (previous === key ? null : key))
  // P21 : confirmation du déplacement du seul code 2FA, réinitialisée par élément.
  const [totpMoveOpen, setTotpMoveOpen] = useState(false)
  const [totpMoveTargetId, setTotpMoveTargetId] = useState('')
  const [totpMoveBusy, setTotpMoveBusy] = useState(false)
  const [totpMoveError, setTotpMoveError] = useState<string | null>(null)
  const [totpMoveItemId, setTotpMoveItemId] = useState(item.id)
  if (totpMoveItemId !== item.id) {
    setTotpMoveItemId(item.id)
    setTotpMoveOpen(false)
    setTotpMoveTargetId('')
    setTotpMoveBusy(false)
    setTotpMoveError(null)
  }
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
  const totpColocation =
    passwordTotpColocationAlert && loginPasswordAndTotpTogether(item)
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

      {totpColocation && (
        <div className="alert-banner" role="status">
          <ShieldAlert size={17} aria-hidden="true" />
          <div className="alert-banner__body">
            <strong>{tt('Mot de passe et code 2FA au même endroit')}</strong>
            <p>
              {tt(
                'Cette connexion conserve son mot de passe et le secret de son code 2FA dans le même élément : qui obtient ce coffre obtient les deux facteurs.',
              )}
            </p>
            {!readOnly &&
              !vaultReadOnly &&
              onMoveTotpToVault &&
              otherVaults.length > 0 &&
              !totpMoveOpen && (
                <button
                  type="button"
                  className="button button--secondary button--sm"
                  onClick={() => {
                    setTotpMoveTargetId(otherVaults[0].id)
                    setTotpMoveError(null)
                    setTotpMoveOpen(true)
                  }}
                >
                  {tt('Déplacer le code 2FA vers un autre coffre')}
                </button>
              )}
            {!readOnly && !vaultReadOnly && otherVaults.length === 0 && (
              <p>{tt('Créez un second coffre pour séparer le mot de passe et le code 2FA.')}</p>
            )}
            {totpMoveOpen && onMoveTotpToVault && (
              <>
                <label className="field">
                  <span className="field__label">{tt('Coffre de destination')}</span>
                  <select
                    className="input"
                    value={totpMoveTargetId}
                    disabled={totpMoveBusy}
                    onChange={(event) => setTotpMoveTargetId(event.target.value)}
                  >
                    {otherVaults.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {tt(
                    'Déplacer le code 2FA de « {source} » vers « {cible} » ? Le retrait dans la source reste réversible depuis son historique.',
                  )
                    .replace('{source}', vaultName)
                    .replace(
                      '{cible}',
                      otherVaults.find((candidate) => candidate.id === totpMoveTargetId)
                        ?.name ?? '',
                    )}
                </p>
                <div className="alert-banner__actions">
                  <button
                    type="button"
                    className="button button--primary button--sm"
                    disabled={totpMoveBusy || !totpMoveTargetId}
                    onClick={async () => {
                      setTotpMoveBusy(true)
                      setTotpMoveError(null)
                      try {
                        await onMoveTotpToVault(totpMoveTargetId)
                        setTotpMoveOpen(false)
                      } catch (caught) {
                        setTotpMoveError(
                          caught instanceof Error
                            ? caught.message
                            : tt('Déplacement impossible'),
                        )
                      } finally {
                        setTotpMoveBusy(false)
                      }
                    }}
                  >
                    {tt('Confirmer le déplacement')}
                  </button>
                  <button
                    type="button"
                    className="button button--secondary button--sm"
                    disabled={totpMoveBusy}
                    onClick={() => setTotpMoveOpen(false)}
                  >
                    {tt('Annuler')}
                  </button>
                </div>
              </>
            )}
            {totpMoveError && <p role="alert">{totpMoveError}</p>}
          </div>
        </div>
      )}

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
            onReading={() => toggleReading('password')}
            readingOpen={readingKey === 'password'}
            readingLabel={tt('Lire le mot de passe en grand')}
          />
          {readingKey === 'password' && item.password && (
            <PasswordReadingMode
              value={item.password}
              locked={vaultLocked}
              autoHideMs={readingAutoHideMs}
              onClose={() => setReadingKey(null)}
            />
          )}
          {(strength || passwordIssue) && (
            <div className="detail-health">
              {/* U17 : la faiblesse est dite une fois, par le bandeau sous le
                  mot de passe ; la jauge ne la répète pas dans ce cas. */}
              {strength && passwordIssue?.category !== 'weak' && (
                <PasswordStrength entropy={estimateEntropy(item.password)} />
              )}
              {passwordIssue && issueBanner(passwordIssue, true)}

          {/* A18 : badge passkey de la fiche détail seulement (pas la liste).
              Prioritaire (R1/R2) : boutons vers les passkeys associées.
              R3 (domaine seul) : mention neutre, sans priorité ni bouton. */}
          {passkeyAssociation?.priority && (
            <div className="detail-row">
              <span className="detail-row__label">{tt('Passkey')}</span>
              <div className="detail-row__value detail-row__links">
                <span>{tt('Passkey d’abord sur ce site')}</span>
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
              <span className="detail-row__label">{tt('Passkey')}</span>
              <div className="detail-row__value">
                <span>{tt('Passkey sur ce site')}</span>
              </div>
            </div>
          )}
          {/* A18 : signalement sans blocage — jamais un refus d’enregistrer,
              d’éditer ou de remplir. */}
          {!item.username.trim() && (
            <div className="detail-row">
              <span className="detail-row__label">{tt('Identifiant absent')}</span>
              <div className="detail-row__value">
                <span>{tt('Non renseigné')}</span>
              </div>
            </div>
          )}
          {item.urls.filter(Boolean).length === 0 && (
            <div className="detail-row">
              <span className="detail-row__label">{tt('Site absent')}</span>
              <div className="detail-row__value">
                <span>{tt('Non renseigné')}</span>
              </div>
            </div>
          )}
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
                    <>
                      <SecretRow
                        label="Mot de passe"
                        value={item.password}
                        revealed={revealed.has('bank-password')}
                        onToggle={() => toggleReveal('bank-password')}
                        onCopy={() => void copyValue(item.password ?? '', 'Mot de passe')}
                        copied={copied === 'Mot de passe'}
                        onReading={() => toggleReading('bank-password')}
                        readingOpen={readingKey === 'bank-password'}
                        readingLabel={tt('Lire le mot de passe en grand')}
                      />
                      {readingKey === 'bank-password' && item.password && (
                        <PasswordReadingMode
                          value={item.password}
                          locked={vaultLocked}
                          autoHideMs={readingAutoHideMs}
                          onClose={() => setReadingKey(null)}
                        />
                      )}
                    </>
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

            if (field.type === 'color') {
              const normalized = normalizeColorValue(field.value)
              if (!field.value) {
                return <DetailRow key={field.id} label={field.label} value="" />
              }
              if (!normalized) {
                return (
                  <DetailRow
                    key={field.id}
                    label={field.label}
                    value={field.value}
                    onCopy={() => void copyValue(field.value, field.label)}
                    copied={copied === field.label}
                    mono
                  />
                )
              }
              return (
                <div className="detail-row" key={field.id}>
                  <span className="detail-row__label">{field.label}</span>
                  <span className="detail-row__value">
                    <span
                      className="color-swatch"
                      style={{ backgroundColor: normalized }}
                      aria-hidden="true"
                    />
                    <span className="detail-row__text mono">{normalized}</span>
                    <span className="detail-row__actions">
                      <button
                        type="button"
                        className="icon-button icon-button--sm"
                        onClick={() => void copyWithToast(normalized, field.label)}
                        aria-label={`Copier ${field.label}`}
                      >
                        {copied === field.label ? <Check size={15} /> : <Copy size={15} />}
                      </button>
                    </span>
                  </span>
                </div>
              )
            }

            if (field.type === 'reference') {
              const target = sameVaultReferenceTarget(
                field.value,
                referenceItems,
                item.vaultId,
              )
              if (!field.value.trim()) {
                return <DetailRow key={field.id} label={field.label} value="" />
              }
              if (!target) {
                return (
                  <DetailRow
                    key={field.id}
                    label={field.label}
                    value={tt('Référence introuvable')}
                  />
                )
              }
              return (
                <div className="detail-row" key={field.id}>
                  <span className="detail-row__label">{field.label}</span>
                  <button
                    type="button"
                    className="related-list__item custom-reference__link"
                    onClick={() => onOpenItem?.(target.id)}
                    disabled={!onOpenItem}
                  >
                    <span className={`item-icon item-icon--${target.type}`}>
                      <ItemIcon type={target.type} item={target} size={16} />
                    </span>
                    <span className="related-list__content">
                      <span className="related-list__title">{target.title}</span>
                      <span className="related-list__subtitle">
                        {itemSubtitle(target)}
                      </span>
                    </span>
                    <ChevronRight size={15} className="related-list__chevron" />
                  </button>
                </div>
              )
            }

            if (field.type === 'file') {
              const attachment = item.attachments.find(
                (candidate) => candidate.id === field.value.trim(),
              )
              if (!field.value.trim()) {
                return <DetailRow key={field.id} label={field.label} value="" />
              }
              if (!attachment) {
                return (
                  <DetailRow
                    key={field.id}
                    label={field.label}
                    value={tt('Pièce jointe introuvable')}
                  />
                )
              }
              return (
                <div className="detail-row" key={field.id}>
                  <span className="detail-row__label">{field.label}</span>
                  <button
                    type="button"
                    className="related-list__item custom-reference__link"
                    onClick={() =>
                      onPreviewAttachment
                        ? void onPreviewAttachment(attachment)
                        : void onDownloadAttachment(attachment.id)
                    }
                  >
                    <Paperclip size={15} aria-hidden="true" />
                    <span className="related-list__content">
                      <span className="related-list__title">{attachment.name}</span>
                    </span>
                  </button>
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
        progress={attachmentProgress}
        onCancelUpload={onCancelAttachmentUpload}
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
  onReading,
  readingOpen = false,
  readingLabel,
}: {
  label: string
  value: string
  revealed: boolean
  onToggle: () => void
  onCopy: () => void
  copied?: boolean
  shortcut?: string
  mono?: boolean
  /** U25 : ouvre le mode lecture en grand (mots de passe seulement). */
  onReading?: () => void
  readingOpen?: boolean
  readingLabel?: string
}) {
  const { tt } = useI18n()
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
            {onReading && (
              <button
                type="button"
                className="icon-button icon-button--sm"
                onClick={onReading}
                aria-expanded={readingOpen}
                aria-label={readingLabel ?? tt('Lire en grand')}
                title={readingLabel ?? tt('Lire en grand')}
              >
                <BookOpen size={15} />
              </button>
            )}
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
