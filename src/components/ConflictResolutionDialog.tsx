import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { Modal } from './Modal'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { formatDateTime } from '../lib/settings'
import { isSecretFieldType } from '../lib/customFields'
import type { CustomFieldType, VaultItem } from '../lib/types'
import {
  applyConflictFieldChoices,
  conflictFieldRows,
  type ConflictFieldChoice,
  type ItemVersion,
} from '../lib/vault'

interface ConflictResolutionDialogProps {
  item: VaultItem
  onClose: () => void
  onResolved?: (item: VaultItem) => void
}

const FIELD_LABELS: Record<string, string> = {
  title: 'Titre',
  favorite: 'Favori',
  notes: 'Notes',
  tags: 'Étiquettes',
  customFields: 'Champs personnalisés',
  templateId: 'Modèle',
  attachments: 'Pièces jointes',
  relatedIds: 'Éléments liés',
  expiresAt: 'Échéance',
  username: "Nom d'utilisateur",
  password: 'Mot de passe',
  urls: 'Adresses (sites)',
  totp: 'Code TOTP',
  autotypeSequence: 'Séquence de saisie automatique',
  emailAlias: 'Alias e-mail',
  cardholder: 'Titulaire de la carte',
  number: 'Numéro de carte',
  expiry: 'Expiration',
  cvc: 'CVC',
  pin: 'Code PIN',
  brand: 'Marque',
  firstName: 'Prénom',
  lastName: 'Nom',
  email: 'E-mail',
  phone: 'Téléphone',
  address: 'Adresse',
  city: 'Ville',
  postalCode: 'Code postal',
  country: 'Pays',
  birthDate: 'Date de naissance',
  passportExpiry: 'Expiration du passeport',
  idCardExpiry: "Expiration de la carte d'identité",
  licenseExpiry: 'Expiration du permis',
  accountHolder: 'Titulaire du compte',
  bankName: 'Banque',
  iban: 'IBAN',
  swift: 'SWIFT/BIC',
  accountNumber: 'Numéro de compte',
  routingNumber: "Numéro d'acheminement",
  branch: 'Agence',
  currency: 'Devise',
  cardNumber: 'Numéro de carte',
  cardExpiry: 'Expiration de la carte',
  cardCvc: 'CVC de la carte',
  cardPin: 'PIN de la carte',
  cardBrand: 'Marque de la carte',
  rpId: 'Domaine (RP)',
  userHandle: 'Identifiant utilisateur',
  userName: "Nom d'utilisateur",
  credentialId: 'Identifiant de credential',
  privateKey: 'Clé privée',
  publicKeyCose: 'Clé publique',
  signCount: 'Compteur de signature',
  publicKey: 'Clé publique',
  fingerprint: 'Empreinte',
  comment: 'Commentaire',
  ssid: 'SSID',
  security: 'Sécurité',
  hidden: 'Réseau masqué',
  keyId: 'Identifiant de clé',
  secret: 'Secret',
  environment: 'Environnement',
  endpoint: 'Point de terminaison',
  licenseKey: 'Clé de licence',
  licensedTo: 'Licencié à',
  version: 'Version',
  website: 'Site web',
  purchaseDate: "Date d'achat",
  documentKind: 'Type de document',
  issuer: 'Émetteur',
  documentNumber: 'Numéro de document',
  issuedAt: 'Date de délivrance',
  codes: 'Codes de secours',
}

const MASK = '••••••••'

// Clés dont la valeur est un secret : mot de passe, PIN/CVC, TOTP, IBAN,
// numéro (carte, compte, document…), code (secours, postal…), clé privée
// et ses variantes (private_key, api_key, licenseKey…), jeton, secret, et
// les adresses (une URL peut porter un mot de passe en clair).
const SENSITIVE_KEY =
  /password|passwd|secret|pin|cvc|cvv|private[_-]?key|credential|totp|iban|number|code|licen[cs]e|api[_-]?key|key|token|urls?/i

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key)
}

const URL_CREDENTIALS = /:\/\/([^/\s:@]+):[^/\s@]*@/g
const URL_HAS_CREDENTIALS = /:\/\/[^/\s:@]+:[^/\s@]*@/

function hasUrlCredentials(value: string): boolean {
  return URL_HAS_CREDENTIALS.test(value)
}

/** Mot de passe d'une URL (://utilisateur:motdepasse@…) masqué, hôte conservé. */
function maskUrlCredentials(value: string): string {
  return value
    .replace(URL_CREDENTIALS, '://$1:••••••••@')
    .replace(/([?&]secret=)[^&\s]+/gi, '$1••••••••')
}

function isSensitiveCustomField(field: {
  type?: unknown
  value?: unknown
  label?: unknown
}): boolean {
  const type = field.type as CustomFieldType | undefined
  if (type && isSecretFieldType(type)) return true
  // Libellé sensible (même motif que le diff d’historique).
  if (typeof field.label === 'string' && SENSITIVE_KEY.test(field.label)) return true
  // L'IBAN est masqué comme le champ iban d'un compte bancaire, même s'il
  // n'est pas dans isSecretFieldType ; une URL à identifiants non plus.
  if (type === 'iban') return true
  if (type === 'reference' || type === 'file') return true
  return typeof field.value === 'string' && hasUrlCredentials(field.value)
}

/**
 * Masquage symétrique, même règle que le diff d’historique : pour un
 * même champ personnalisé (par id), si un côté est sensible (type ou
 * libellé), l’autre l’est aussi — en particulier un changement de
 * type text vers reference/file ne laisse pas le côté texte en clair.
 */
function sensitiveCustomFieldIds(current: unknown, losing: unknown): Set<string> {
  const ids = new Set<string>()
  for (const fields of [current, losing]) {
    if (!Array.isArray(fields)) continue
    for (const field of fields) {
      if (field === null || typeof field !== 'object') continue
      const record = field as { id?: unknown; type?: unknown; value?: unknown; label?: unknown }
      if (typeof record.id === 'string' && isSensitiveCustomField(record)) {
        ids.add(record.id)
      }
    }
  }
  return ids
}

function rowSensitive(key: string, current: unknown, losing: unknown): boolean {
  if (isSensitiveKey(key)) return true
  if (key !== 'customFields') return false
  for (const value of [current, losing]) {
    if (!Array.isArray(value)) continue
    if (
      value.some(
        (field) =>
          field !== null &&
          typeof field === 'object' &&
          isSensitiveCustomField(field as { type?: unknown; value?: unknown }),
      )
    ) {
      return true
    }
  }
  return false
}

/**
 * Copie profonde sûre pour le repli JSON : toute valeur sous une clé
 * sensible (ou un champ personnalisé secret) est remplacée par le masque,
 * et le mot de passe d'une URL est masqué dans les chaînes restantes.
 */
function sanitizeForDisplay(value: unknown, keyHint = '', depth = 0): unknown {
  if (depth > 6) return MASK
  if (typeof value === 'string') {
    return isSensitiveKey(keyHint) ? MASK : maskUrlCredentials(value)
  }
  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeForDisplay(entry, keyHint, depth + 1))
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const customSensitive = isSensitiveCustomField(record)
    return Object.fromEntries(
      Object.entries(record).map(([entryKey, entryValue]) => {
        if (isSensitiveKey(entryKey)) return [entryKey, MASK]
        if (entryKey === 'value' && customSensitive) return [entryKey, MASK]
        return [entryKey, sanitizeForDisplay(entryValue, entryKey, depth + 1)]
      }),
    )
  }
  return value
}

function truncate(text: string): string {
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

/**
 * Compare côte à côte la version actuelle d'un élément et la version
 * perdante d'un conflit de synchronisation, secrets masqués par défaut
 * (même patron que la fiche : révélation champ par champ, explicite).
 * Champs personnalisés secrets (isSecretFieldType, IBAN), clés de licence,
 * URL à identifiants et repli JSON sont masqués ou assainis de la même façon.
 * La résolution passe par updateItem : garder l'actuelle efface seulement
 * le marqueur ; tout autre choix crée une version dans l'historique.
 */
export function ConflictResolutionDialog({
  item,
  onClose,
  onResolved,
}: ConflictResolutionDialogProps) {
  const { getItemVersions, updateItem } = useVault()
  const { tt } = useI18n()
  const { toast } = useToast()

  const [losing, setLosing] = useState<ItemVersion | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [choices, setChoices] = useState<Record<string, ConflictFieldChoice>>({})
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)

  const marker = item.syncConflict

  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!marker) {
        setLoading(false)
        return
      }
      try {
        const versions = await getItemVersions(item.id)
        if (cancelled) return
        setLosing(versions.find((version) => version.id === marker.versionId) ?? null)
      } catch (caught) {
        if (!cancelled) {
          setLoadError(
            caught instanceof Error ? caught.message : tt('Version perdante indisponible'),
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // Le marqueur et l’élément sont figés à l’ouverture du dialogue.
  }, [getItemVersions, item.id, marker, tt])

  const differentTypes = losing !== null && losing.content.type !== item.type
  const rows = useMemo(
    () =>
      losing && !differentTypes ? conflictFieldRows(item, losing.content) : [],
    [differentTypes, item, losing],
  )

  const formatValue = (
    key: string,
    value: unknown,
    showSecret: boolean,
    peerValue?: unknown,
  ): string => {
    if (value === undefined || value === null || value === '') return tt('(vide)')
    if (isSensitiveKey(key) && !showSecret) return MASK
    if (typeof value === 'boolean') return value ? tt('Oui') : tt('Non')
    if (typeof value === 'number') return String(value)
    if (typeof value === 'string') {
      return truncate(showSecret ? value : maskUrlCredentials(value))
    }
    if (Array.isArray(value)) {
      if (value.length === 0) return tt('(vide)')
      if (key === 'customFields') {
        const symmetricSensitiveIds = sensitiveCustomFieldIds(value, peerValue)
        return truncate(
          value
            .map((field) => {
              const record = field as { id?: string; label?: string; value?: string; type?: string }
              const rawValue = record.value ?? ''
              const fieldValue =
                !showSecret &&
                (isSensitiveCustomField(record) ||
                  (typeof record.id === 'string' && symmetricSensitiveIds.has(record.id)))
                  ? MASK
                  : showSecret
                    ? rawValue
                    : maskUrlCredentials(rawValue)
              return `${record.label ?? ''} : ${fieldValue}`
            })
            .join(' · '),
        )
      }
      if (key === 'attachments') {
        return truncate(
          value
            .map((entry) => (entry as { name?: string }).name ?? '')
            .filter(Boolean)
            .join(', '),
        )
      }
      if (key === 'codes' && showSecret) {
        return truncate(
          value.map((entry) => (entry as { code?: string }).code ?? '').join(', '),
        )
      }
      return truncate(
        value
          .map((entry) =>
            typeof entry === 'string' || typeof entry === 'number'
              ? showSecret
                ? String(entry)
                : typeof entry === 'string'
                  ? maskUrlCredentials(entry)
                  : String(entry)
              : JSON.stringify(
                  showSecret ? entry : sanitizeForDisplay(entry, key),
                ),
          )
          .join(', '),
      )
    }
    return truncate(
      JSON.stringify(showSecret ? value : sanitizeForDisplay(value, key)),
    )
  }

  const resolve = async (merged: VaultItem) => {
    if (busy) return
    setBusy(true)
    setApplyError(null)
    try {
      const updated = await updateItem(merged)
      toast(tt('Conflit résolu'), 'success')
      onResolved?.(updated)
      onClose()
    } catch (caught) {
      setApplyError(
        caught instanceof Error ? caught.message : tt('Résolution impossible'),
      )
      setBusy(false)
    }
  }

  const keepCurrent = () => {
    const kept = { ...item } as VaultItem
    delete kept.syncConflict
    void resolve(kept)
  }

  const restoreLosing = () => {
    if (!losing) return
    const allLosing: Record<string, ConflictFieldChoice> = {}
    for (const row of rows) allLosing[row.key] = 'losing'
    void resolve(applyConflictFieldChoices(item, losing.content, allLosing))
  }

  const applySelection = () => {
    if (!losing) return
    void resolve(applyConflictFieldChoices(item, losing.content, choices))
  }

  return (
    <Modal
      title={tt('Conflit de synchronisation')}
      description={tt(
        'Un autre appareil a modifié cet élément en même temps. Comparez les deux versions, puis choisissez.',
      )}
      size="lg"
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <button type="button" className="button button--ghost" onClick={onClose} disabled={busy}>
            {tt('Fermer')}
          </button>
          <button type="button" className="button button--ghost" onClick={keepCurrent} disabled={busy}>
            {tt('Garder la version actuelle')}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={restoreLosing}
            disabled={busy || !losing}
          >
            {tt('Restaurer la version perdante')}
          </button>
          {!differentTypes && (
            <button
              type="button"
              className="button button--primary"
              onClick={applySelection}
              disabled={busy || !losing}
            >
              {busy ? <LoaderCircle size={16} className="spin" /> : null}
              {tt('Appliquer la sélection')}
            </button>
          )}
        </>
      }
    >
      <div className="stack">
        {marker && (
          <p className="field__hint">
            {tt('Version perdante :')} {tt('révision')} {marker.rev}
            {marker.at ? ` · ${formatDateTime(marker.at)}` : ''}
            {marker.writer ? ` · ${marker.writer}` : ''}
          </p>
        )}

        {applyError && (
          <p className="form-error" role="alert">
            <AlertTriangle size={16} /> {applyError}
          </p>
        )}

        {loading ? (
          <div className="history-empty" role="status">
            <LoaderCircle size={22} className="spin" />
            <p>{tt('Déchiffrement de la version perdante…')}</p>
          </div>
        ) : loadError ? (
          <p className="form-error" role="alert">
            <AlertTriangle size={16} /> {loadError}
          </p>
        ) : !losing ? (
          <p className="field__hint">
            {tt(
              'La version perdante associée est introuvable dans l’historique. Vous pouvez garder la version actuelle pour effacer le marqueur.',
            )}
          </p>
        ) : (
          <>
            {differentTypes && (
              <p className="field__hint">
                {tt(
                  'Le type de l’élément a changé entre les deux versions : seul le choix par version entière est proposé.',
                )}
              </p>
            )}
            {!differentTypes && rows.length === 0 && (
              <p className="field__hint">
                {tt('Aucun champ ne diffère entre les deux versions.')}
              </p>
            )}
            <ul className="history-list">
              {rows.map((row) => {
                const choice = choices[row.key] ?? 'current'
                const showSecret = Boolean(revealed[row.key])
                const sensitive = rowSensitive(row.key, row.current, row.losing)
                return (
                  <li className="history-item" key={row.key}>
                    <span className="history-item__body">
                      <span className="history-item__title">
                        {tt(FIELD_LABELS[row.key] ?? row.key)}
                        {sensitive && (
                          <button
                            type="button"
                            className="button button--ghost button--sm"
                            aria-label={showSecret ? tt('Masquer') : tt('Afficher')}
                            title={showSecret ? tt('Masquer') : tt('Afficher')}
                            onClick={() =>
                              setRevealed((previous) => ({
                                ...previous,
                                [row.key]: !previous[row.key],
                              }))
                            }
                          >
                            {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        )}
                      </span>
                      <span className="history-item__meta">
                        {tt('Version actuelle')}
                      </span>
                      <span className="history-item__preview">
                        {formatValue(row.key, row.current, showSecret, row.losing)}
                      </span>
                      <span className="history-item__meta">
                        {tt('Version perdante')}
                      </span>
                      <span className="history-item__preview">
                        {formatValue(row.key, row.losing, showSecret, row.current)}
                      </span>
                    </span>
                    <span className="stack">
                      <button
                        type="button"
                        className={
                          choice === 'current'
                            ? 'button button--primary button--sm'
                            : 'button button--secondary button--sm'
                        }
                        aria-pressed={choice === 'current'}
                        onClick={() =>
                          setChoices((previous) => ({ ...previous, [row.key]: 'current' }))
                        }
                      >
                        {tt('Garder actuelle')}
                      </button>
                      <button
                        type="button"
                        className={
                          choice === 'losing'
                            ? 'button button--primary button--sm'
                            : 'button button--secondary button--sm'
                        }
                        aria-pressed={choice === 'losing'}
                        onClick={() =>
                          setChoices((previous) => ({ ...previous, [row.key]: 'losing' }))
                        }
                      >
                        {tt('Choisir perdante')}
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}