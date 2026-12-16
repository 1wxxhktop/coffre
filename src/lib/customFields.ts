/**
 * Règles des champs personnalisés : secrets, validation douce et
 * normalisation à l’enregistrement. Le contenu reste une chaîne, chiffrée
 * avec l’élément ; le type ne change que la saisie et l’affichage.
 */

import { isTotpUri, normalizeTotpUri } from './totp'
import type { CustomFieldType } from './types'

/** Libellés source (traduits par `tt`) des types de champs. */
export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Texte',
  multiline: 'Texte long',
  hidden: 'Texte masqué',
  password: 'Mot de passe',
  pin: 'Code PIN',
  totp: 'Code 2FA (TOTP)',
  url: 'Adresse web',
  email: 'E-mail',
  phone: 'Téléphone',
  number: 'Nombre',
  date: 'Date',
  month: 'Mois et année',
  iban: 'IBAN',
  bic: 'BIC / SWIFT',
  card: 'Numéro de carte',
  currency: 'Devise',
  checkbox: 'Oui / non',
  color: 'Couleur',
  reference: 'Référence',
  file: 'Fichier',
}

/**
 * Types dont la valeur est un secret : masquée en fiche, protégée à
 * l’export KDBX et hors recherche. Les types 'reference' et 'file'
 * n’en font pas partie : leurs identifiants ne sont jamais affichés
 * (diff d’historique et dialogue de conflit par présence seulement,
 * hors recherche, placeholder neutre à l’export KDBX), mais la fiche
 * les rend comme un lien ou une action de pièce jointe.
 */
export function isSecretFieldType(type: CustomFieldType): boolean {
  return (
    type === 'hidden' ||
    type === 'password' ||
    type === 'pin' ||
    type === 'totp' ||
    type === 'card'
  )
}

/** Vrai pour les champs qui s’affichent en chasse fixe. */
export function isMonospaceFieldType(type: CustomFieldType): boolean {
  return (
    type === 'iban' ||
    type === 'bic' ||
    type === 'card' ||
    type === 'currency' ||
    type === 'number' ||
    type === 'phone'
  )
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^\+?[\d\s().-]{3,30}$/
const NUMBER = /^-?\d+(?:[.,]\d+)?$/
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const PIN = /^\d{2,12}$/
const IBAN = /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/
const BIC = /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/
const CARD = /^\d{12,19}$/
const CURRENCY = /^[A-Z]{3}$/

/**
 * Vrai si la valeur convient au type. La validation reste indicative : une
 * valeur non conforme est signalée mais jamais refusée ni modifiée.
 */
export function isCustomFieldValueValid(type: CustomFieldType, value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  switch (type) {
    case 'email':
      return EMAIL.test(trimmed)
    case 'phone':
      return PHONE.test(trimmed)
    case 'number':
      return NUMBER.test(trimmed)
    case 'date':
      return DATE.test(trimmed)
    case 'month':
      return MONTH.test(trimmed)
    case 'pin':
      return PIN.test(trimmed)
    case 'iban':
      return IBAN.test(trimmed.replace(/\s+/g, '').toUpperCase())
    case 'bic':
      return BIC.test(trimmed.replace(/\s+/g, '').toUpperCase())
    case 'card':
      return CARD.test(trimmed.replace(/[\s-]+/g, ''))
    case 'currency':
      return CURRENCY.test(trimmed.toUpperCase())
    case 'checkbox':
      return trimmed === 'true' || trimmed === 'false'
    case 'totp':
      return isTotpUri(normalizeTotpUri(trimmed, 'Coffre'))
    case 'color':
      return normalizeColorValue(trimmed) !== ''
    case 'reference':
    case 'file':
      return /^\S{1,80}$/.test(trimmed)
    case 'url':
      return /^https?:\/\/\S+$/i.test(trimmed) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(trimmed)
    default:
      return true
  }
}

/**
 * Couleur hexadécimale normalisée `#rrggbb` (minuscules), ou chaîne vide
 * si la valeur n’est pas un hex valide (3 ou 6 chiffres, `#` optionnel).
 * Une couleur invalide ne survit jamais : elle devient vide.
 */
export function normalizeColorValue(value: string): string {
  const trimmed = (value ?? '').trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${[...trimmed].map((digit) => digit + digit).join('').toLowerCase()}`
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toLowerCase()}`
  return ''
}

/** Forme minimale d’un élément pour résoudre une référence (C02). */
export interface ReferenceCandidate {
  id: string
  vaultId: string
  deletedAt?: string | null
}

/**
 * Cible d’une référence si elle existe dans le même coffre et hors
 * corbeille ; sinon `undefined` (référence brisée, inter-coffres ou
 * soi-même quand 'excludeId' est l’élément courant — une auto-référence
 * importée s’affiche alors « Référence introuvable »).
 * L’identifiant brut ne doit jamais être affiché à sa place.
 */
export function sameVaultReferenceTarget<T extends ReferenceCandidate>(
  value: string,
  items: readonly T[],
  vaultId: string,
  excludeId?: string,
): T | undefined {
  const id = (value ?? '').trim()
  if (!id || (excludeId !== undefined && id === excludeId)) return undefined
  return items.find(
    (candidate) => candidate.id === id && candidate.vaultId === vaultId && !candidate.deletedAt,
  )
}
/**
 * Valeur enregistrée : une clé TOTP devient un lien otpauth://, une case à
 * cocher vaut `true` ou `false`. Les autres valeurs sont conservées telles
 * quelles (au plus 10 000 caractères).
 */
export function normalizeCustomFieldValue(
  type: CustomFieldType,
  value: string,
  itemTitle: string,
  fieldLabel: string,
): string {
  const raw = (value ?? '').slice(0, 10_000)
  if (type === 'checkbox') return raw.trim() === 'true' ? 'true' : 'false'
  if (type === 'totp' && raw.trim()) {
    return normalizeTotpUri(raw, itemTitle, fieldLabel).slice(0, 10_000)
  }
  if (type === 'iban') return raw.replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 64)
  if (type === 'bic') return raw.replace(/\s+/g, '').toUpperCase().slice(0, 32)
  if (type === 'card') {
    return raw
      .replace(/\D/g, '')
      .slice(0, 19)
      .replace(/(.{4})/g, '$1 ')
      .trim()
  }
  if (type === 'currency') return raw.trim().toUpperCase().slice(0, 8)
  if (type === 'color') return normalizeColorValue(raw)
  if (type === 'reference' || type === 'file') return raw.trim().slice(0, 80)
  return raw
}

/** Date `AAAA-MM-JJ` lue dans le fuseau local (pas de décalage UTC). */
export function formatCustomDate(value: string, locale: string): string {
  const match = DATE.exec(value.trim())
  if (!match) return value
  const [year, month, day] = value.trim().split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Mois `AAAA-MM` affiché « mars 2027 ». */
export function formatCustomMonth(value: string, locale: string): string {
  if (!MONTH.test(value.trim())) return value
  const [year, month] = value.trim().split('-').map(Number)
  return new Date(year, month - 1, 1).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  })
}
