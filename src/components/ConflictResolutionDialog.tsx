import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { Modal } from './Modal'
import { useVault } from '../state/VaultProvider'
import { useI18n } from '../state/I18nProvider'
import { useToast } from '../state/ToastProvider'
import { formatDateTime } from '../lib/settings'
import type { VaultItem } from '../lib/types'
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

const SENSITIVE_KEY = /password|secret|pin|cvc|privatekey|credential|totp|iban|number|code/i

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key)
}

function truncate(text: string): string {
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

/**
 * Compare côte à côte la version actuelle d'un élément et la version
 * perdante d'un conflit de synchronisation, secrets masqués par défaut
 * (même patron que la fiche : révélation champ par champ, explicite).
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

  const formatValue = (key: string, value: unknown, showSecret: boolean): string => {
    if (value === undefined || value === null || value === '') return tt('(vide)')
    if (isSensitiveKey(key) && !showSecret) return '••••••••'
    if (typeof value === 'boolean') return value ? tt('Oui') : tt('Non')
    if (typeof value === 'number') return String(value)
    if (typeof value === 'string') return truncate(value)
    if (Array.isArray(value)) {
      if (value.length === 0) return tt('(vide)')
      if (key === 'customFields') {
        return truncate(
          value
            .map((field) => {
              const record = field as { label?: string; value?: string; type?: string }
              const fieldValue =
                record.type === 'password' && !showSecret
                  ? '••••••••'
                  : (record.value ?? '')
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
              ? String(entry)
              : JSON.stringify(entry),
          )
          .join(', '),
      )
    }
    return truncate(JSON.stringify(value))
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
                const sensitive = isSensitiveKey(row.key)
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
                        {formatValue(row.key, row.current, showSecret)}
                      </span>
                      <span className="history-item__meta">
                        {tt('Version perdante')}
                      </span>
                      <span className="history-item__preview">
                        {formatValue(row.key, row.losing, showSecret)}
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