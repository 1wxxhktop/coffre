/**
 * Méthode de connexion habituelle et passkey associée à un login (A18).
 *
 * Aucun changement de format : la méthode vit dans un champ personnalisé
 * conventionnel (« Je me connecte avec »), et l’association login ↔ passkey
 * se déduit en lecture seule des éléments déjà déchiffrés — aucun lien
 * (relatedIds) n’est créé automatiquement.
 *
 * Détection passkey, par ordre de force décroissante :
 * - R1 « linked » : lien explicite relatedIds dans un sens ou l’autre ;
 * - R2 « same-account » : même domaine enregistrable du rpId et des URLs
 *   du login, et userName de la passkey égal au username du login
 *   (comparaison normalisée, les deux non vides) ;
 * - R3 « same-domain » : même domaine enregistrable sans identifiant
 *   comparable (l’un des deux est vide). Badge neutre, sans priorité.
 *   Deux identifiants présents mais différents ne donnent aucun badge :
 *   ce serait attribuer la passkey d’un autre compte du même domaine.
 */

import { isSecretFieldType } from './customFields'
import { normalizeHostname, registrableDomain } from './domains'
import {
  MAX_CUSTOM_FIELDS,
  type CustomField,
  type LoginItem,
  type PasskeyItem,
  type VaultItem,
} from './types'

/** Libellé conventionnel créé par la rangée dédiée de l’édition. */
export const SIGN_IN_METHOD_FIELD_LABEL = 'Je me connecte avec'

/**
 * Libellés normalisés reconnus (NFD, accents retirés, minuscules, trim).
 * Comparaison exacte après normalisation — jamais en sous-chaîne — pour
 * qu’un champ libre comme « Connexion de secours » reste ordinaire.
 */
export const SIGN_IN_METHOD_LABELS: readonly string[] = [
  'je me connecte avec',
  'methode de connexion',
  'connexion',
  'sign-in',
  'login method',
  'sign-in method',
]

const SIGN_IN_LABEL_SET = new Set(SIGN_IN_METHOD_LABELS)

/** Suggestions libres proposées dans la rangée dédiée (texte libre ensuite). */
export const SIGN_IN_METHOD_SUGGESTIONS: readonly string[] = [
  'Passkey',
  'Mot de passe',
  'Continuer avec Google',
  'Continuer avec Apple',
  'Code reçu par e-mail',
]

/** Longueur utile de la méthode résumée vers l’extension. */
export const SIGN_IN_METHOD_MAX_LENGTH = 120

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function isSignInMethodLabel(label: string): boolean {
  return SIGN_IN_LABEL_SET.has(normalizeText(label))
}

type FieldSource =
  | Pick<{ customFields?: readonly CustomField[] }, 'customFields'>
  | readonly CustomField[]

function fieldsOf(source: FieldSource): readonly CustomField[] {
  if (Array.isArray(source)) return source
  return (source as { customFields?: readonly CustomField[] }).customFields ?? []
}

/** Champ concordant éligible : libellé reconnu et type non secret. */
function findSignInField(
  fields: readonly CustomField[],
  requireValue: boolean,
): CustomField | undefined {
  return fields.find(
    (field) =>
      !isSecretFieldType(field.type) &&
      isSignInMethodLabel(field.label) &&
      (!requireValue || field.value.trim() !== ''),
  )
}

/**
 * Méthode lue depuis le premier champ conventionnel concordant (dans
 * l’ordre de stockage), types secrets et valeurs vides ignorés. Tronquée
 * à 120 caractères pour les résumés.
 */
export function signInMethodOf(source: FieldSource): string {
  const field = findSignInField(fieldsOf(source), true)
  if (!field) return ''
  return field.value.trim().slice(0, SIGN_IN_METHOD_MAX_LENGTH)
}

/**
 * Crée ou met à jour l’unique champ conventionnel de la rangée dédiée.
 * La valeur est stockée telle que tapée (trim seulement pour tester le
 * vide) afin de ne pas avaler l’espace pendant la saisie. Une valeur vide
 * retire le champ source. Au plafond de champs, rien n’est créé et la
 * liste est renvoyée inchangée.
 */
export function upsertSignInMethodField(
  fields: readonly CustomField[],
  value: string,
  makeId: () => string,
): CustomField[] {
  const target =
    findSignInField(fields, true) ?? findSignInField(fields, false)
  if (!value.trim()) {
    return target
      ? fields.filter((field) => field.id !== target.id)
      : [...fields]
  }
  if (target) {
    return fields.map((field) =>
      field.id === target.id
        ? { ...field, value: value.slice(0, 10_000) }
        : field,
    )
  }
  if (fields.length >= MAX_CUSTOM_FIELDS) return [...fields]
  return [
    ...fields,
    {
      id: makeId(),
      label: SIGN_IN_METHOD_FIELD_LABEL,
      value: value.slice(0, 10_000),
      type: 'text',
      expiresAt: '',
    },
  ]
}

export type PasskeyAssociationLevel = 'linked' | 'same-account' | 'same-domain'

export interface LoginPasskeyAssociation {
  level: PasskeyAssociationLevel
  /** Vrai pour R1/R2 : préséance douce dans les listes, badge « d’abord ». */
  priority: boolean
  /** Passkeys actives du meilleur niveau atteint. */
  passkeys: PasskeyItem[]
}

function hostOf(value: string): string {
  const raw = value.trim()
  if (!raw) return ''
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
  try {
    return new URL(candidate).hostname
  } catch {
    return ''
  }
}

type LoginRef = Pick<LoginItem, 'id' | 'username' | 'urls' | 'relatedIds'>

/**
 * Association passkey ↔ login en lecture seule (R1/R2/R3). Les éléments en
 * corbeille sont ignorés des deux côtés. Aucune donnée de clé n’est exposée :
 * seuls le niveau et les éléments passkey déjà déchiffrés sont renvoyés.
 */
export function loginPasskeyAssociation(
  items: readonly VaultItem[],
  login: LoginRef,
): LoginPasskeyAssociation | null {
  const passkeys = items.filter(
    (item): item is PasskeyItem =>
      item.type === 'passkey' && !item.deletedAt,
  )
  if (passkeys.length === 0) return null

  const linked = passkeys.filter(
    (passkey) =>
      (login.relatedIds ?? []).includes(passkey.id) ||
      (passkey.relatedIds ?? []).includes(login.id),
  )
  if (linked.length > 0) {
    return { level: 'linked', priority: true, passkeys: linked }
  }

  const loginDomains = new Set(
    login.urls
      .map(hostOf)
      .filter(Boolean)
      .map((host) => registrableDomain(normalizeHostname(host))),
  )
  const sameDomain = passkeys.filter((passkey) => {
    const domain = registrableDomain(normalizeHostname(passkey.rpId))
    return domain !== '' && loginDomains.has(domain)
  })
  if (sameDomain.length === 0) return null

  const loginName = normalizeText(login.username)
  const sameAccount = sameDomain.filter(
    (passkey) =>
      loginName !== '' && normalizeText(passkey.userName) === loginName,
  )
  if (sameAccount.length > 0) {
    return { level: 'same-account', priority: true, passkeys: sameAccount }
  }

  // R3 seulement sans identifiant comparable : deux identifiants présents
  // mais différents désignent un autre compte du même domaine.
  const comparable = sameDomain.some(
    (passkey) =>
      loginName !== '' && normalizeText(passkey.userName) !== '',
  )
  if (comparable) return null
  return { level: 'same-domain', priority: false, passkeys: sameDomain }
}

/** Vrai si le login a une passkey prioritaire (R1 ou R2). */
export function loginHasPriorityPasskey(
  items: readonly VaultItem[],
  login: LoginRef,
): boolean {
  return loginPasskeyAssociation(items, login)?.priority ?? false
}