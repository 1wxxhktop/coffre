/**
 * Accès d’urgence persistant.
 *
 * La clé maîtresse est enveloppée avec HPKE pour l’identité publique d’un
 * contact. Le contact ne peut l’ouvrir qu’avec sa clé privée. Sans serveur,
 * aucun délai d’attente ne peut être imposé : l’enveloppe est immédiate.
 */

import {
  createEmergencyEnvelope,
  openEmergencyEnvelope,
  openSealed,
  parsePublicSharingIdentity,
  sealForRecipient,
  type PublicSharingIdentity,
  type SharingIdentity,
} from './sharing'
import { combineShares, splitSecret } from './shamir'
import { parseFamilyInvitePayload } from './familyInvite'
import { wipe } from './crypto'
import type {
  EmergencyAccessRecord,
  EmergencyImmediateRecord,
  EmergencyShamirRecord,
} from './types'

function shareInfo(contact: PublicSharingIdentity, index: number): string {
  return `coffre:v1:emergency-share|${contact.fingerprint}|${index}`
}

/**
 * Vérifie que chaque contact est cohérent : l’empreinte doit correspondre aux
 * deux clés publiques. Sans ce contrôle, un attaquant pourrait remplacer une
 * clé en conservant l’empreinte, puis attendre un changement de mot de passe
 * pour recevoir la nouvelle clé maîtresse.
 */
export async function assertEmergencyRecordContacts(
  record: EmergencyAccessRecord,
): Promise<void> {
  if (record.mode === 'immediate') {
    await parsePublicSharingIdentity(record.contact)
    return
  }
  for (const share of record.shares) {
    await parsePublicSharingIdentity(share.contact)
  }
}

export async function createEmergencyRecord(
  masterKey: Uint8Array,
  contact: PublicSharingIdentity,
): Promise<EmergencyImmediateRecord> {
  await parsePublicSharingIdentity(contact)
  return {
    version: 1,
    mode: 'immediate',
    contact,
    sealed: await createEmergencyEnvelope(masterKey, contact),
    createdAt: new Date().toISOString(),
  }
}

/** Crée un accès Shamir `threshold` sur `contacts.length`. */
export async function createShamirEmergencyRecord(
  masterKey: Uint8Array,
  contacts: PublicSharingIdentity[],
  threshold = 2,
): Promise<EmergencyShamirRecord> {
  if (contacts.length < threshold || contacts.length > 5) {
    throw new Error('Nombre de contacts invalide pour le partage Shamir')
  }
  for (const contact of contacts) {
    await parsePublicSharingIdentity(contact)
  }
  // Défense en profondeur (socle réutilisé, correctif d’audit S10) : la même
  // empreinte deux fois ouvrirait les deux parts avec une seule identité,
  // ce qui annulerait le seuil. Refus nommé avant tout enveloppement.
  if (new Set(contacts.map((contact) => contact.fingerprint)).size !== contacts.length) {
    throw new Error(
      'Contacts Shamir dupliqués : chaque contact doit avoir une empreinte distincte',
    )
  }
  const shares = await splitSecret(masterKey, threshold, contacts.length)
  const wrapped = []
  try {
    for (const [index, share] of shares.entries()) {
      const contact = contacts[index]
      wrapped.push({
        contact,
        sealed: await sealForRecipient(
          share,
          contact.encryptionPublicKey,
          shareInfo(contact, index + 1),
        ),
      })
    }
  } finally {
    for (const share of shares) wipe(share)
  }
  return {
    version: 1,
    mode: 'shamir',
    threshold,
    total: contacts.length,
    shares: wrapped,
    createdAt: new Date().toISOString(),
  }
}

export async function openEmergencyRecord(
  record: EmergencyImmediateRecord,
  contact: SharingIdentity,
): Promise<Uint8Array> {
  return openEmergencyEnvelope(record.sealed, contact)
}

/** Ouvre un accès Shamir avec au moins `threshold` contacts. */
export async function openShamirEmergencyRecord(
  record: EmergencyShamirRecord,
  contacts: SharingIdentity[],
): Promise<Uint8Array> {
  const byFingerprint = new Map(contacts.map((contact) => [contact.fingerprint, contact]))
  const shares: Uint8Array[] = []
  try {
    for (const [index, entry] of record.shares.entries()) {
      const contact = byFingerprint.get(entry.contact.fingerprint)
      if (!contact) continue
      shares.push(
        await openSealed(
          entry.sealed,
          contact.encryptionPrivateKey,
          shareInfo(entry.contact, index + 1),
        ),
      )
    }
    if (shares.length < record.threshold) {
      throw new Error('Pas assez de contacts pour ouvrir l’accès d’urgence')
    }
    return await combineShares(shares)
  } finally {
    for (const share of shares) wipe(share)
  }
}

export async function resealEmergencyRecord(
  record: EmergencyAccessRecord,
  nextMasterKey: Uint8Array,
): Promise<EmergencyAccessRecord> {
  await assertEmergencyRecordContacts(record)
  if (record.mode === 'immediate') {
    return {
      ...record,
      sealed: await createEmergencyEnvelope(nextMasterKey, record.contact),
    }
  }
  const next = await createShamirEmergencyRecord(
    nextMasterKey,
    record.shares.map((share) => share.contact),
    record.threshold,
  )
  return { ...next, createdAt: record.createdAt }
}

/**
 * Préréglages familiaux guidés (S10) pour le coffre personnel de l’enfant.
 * Ils réutilisent strictement les modes d’enveloppe existants : « Un parent »
 * est l’enveloppe immédiate vers un contact, « Deux parents » est Shamir
 * avec un seuil de 2 sur exactement deux contacts. Aucun nouveau mode.
 */
export type FamilyEmergencyPreset = 'one-parent' | 'two-parents'

export interface FamilyEmergencyPresetSpec {
  mode: 'immediate' | 'shamir'
  contacts: number
  threshold: number
}

export function familyEmergencyPresetSpec(
  preset: FamilyEmergencyPreset,
): FamilyEmergencyPresetSpec {
  return preset === 'one-parent'
    ? { mode: 'immediate', contacts: 1, threshold: 1 }
    : { mode: 'shamir', contacts: 2, threshold: 2 }
}

/**
 * Lit l’identité publique d’un contact d’urgence depuis un texte existant :
 * identité publique JSON collée, ou payload QR de l’identité publique S08
 * (`coffre-invite-id:v1:…`, empreinte recalculée et champ secret refusé par
 * `parseFamilyInvitePayload`). Aucun autre format n’est accepté.
 */
const PUBLIC_IDENTITY_FIELDS = [
  'encryptionPublicKey',
  'signingPublicKey',
  'fingerprint',
] as const
const SECRET_IDENTITY_FIELDS = ['encryptionPrivateKey', 'signingPrivateKey'] as const

export async function parseEmergencyContactIdentity(
  text: string,
): Promise<PublicSharingIdentity> {
  const trimmed = text.trim()
  if (trimmed.startsWith('coffre-invite-id:')) {
    return parseFamilyInvitePayload(trimmed)
  }
  // Le parseur générique ignore les champs supplémentaires : le parse
  // familial exige les trois champs publics exacts seulement (même
  // allowlist que le QR S08) avant délégation — tout champ supplémentaire,
  // notamment un champ secret, est refusé nommément.
  let data: unknown
  try {
    data = JSON.parse(trimmed)
  } catch {
    return parsePublicSharingIdentity(trimmed)
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const record = data as Record<string, unknown>
    for (const field of SECRET_IDENTITY_FIELDS) {
      if (field in record) {
        throw new Error('Identité de contact invalide : champ secret refusé')
      }
    }
    for (const key of Object.keys(record)) {
      if (!(PUBLIC_IDENTITY_FIELDS as readonly string[]).includes(key)) {
        throw new Error('Identité de contact invalide : champ inattendu refusé')
      }
    }
  }
  return parsePublicSharingIdentity(data)
}

/**
 * Valide les textes d’un préréglage familial : exactement le nombre de
 * parents attendu, des identités valides et distinctes (le même parent
 * deux fois ne doit pas ouvrir un accès Shamir à lui seul).
 */
export async function parseFamilyEmergencyContacts(
  preset: FamilyEmergencyPreset,
  texts: readonly string[],
): Promise<PublicSharingIdentity[]> {
  const spec = familyEmergencyPresetSpec(preset)
  // Nombre brut d’entrées d’abord : un texte vide ne doit pas être filtré
  // avant le contrôle, sinon [p1, p2, ''] passerait pour deux parents.
  const cleaned = texts.map((text) => text.trim())
  if (texts.length !== spec.contacts || cleaned.some((text) => !text)) {
    throw new Error(
      preset === 'one-parent'
        ? 'Le préréglage familial « Un parent » exige exactement une identité de parent'
        : 'Le préréglage familial « Deux parents » exige exactement deux identités de parents',
    )
  }
  const contacts: PublicSharingIdentity[] = []
  for (const text of cleaned) {
    contacts.push(await parseEmergencyContactIdentity(text))
  }
  if (new Set(contacts.map((contact) => contact.fingerprint)).size !== contacts.length) {
    throw new Error('Les parents du préréglage familial doivent être des contacts distincts')
  }
  return contacts
}

/**
 * Vrai si au moins un coffre ouvert est personnel. Signal canonique du
 * partage : `adminFingerprint` sur le `VaultSummary`, posé depuis les
 * métadonnées scellées du coffre à l’ouverture (même signal que
 * l’interface de partage) — un coffre familial importé ou partagé le porte
 * toujours, un coffre personnel jamais. L’enveloppe d’urgence scelle la clé
 * maîtresse du fichier : les préréglages familiaux sont donc refusés quand
 * le fichier ouvert ne contient aucun coffre personnel (garde S10).
 */
export function hasPersonalVault(
  vaults: readonly { adminFingerprint?: string }[],
): boolean {
  return vaults.some((vault) => !vault.adminFingerprint)
}

/** Crée l’enveloppe d’un préréglage familial via les fonctions existantes. */
export async function createFamilyEmergencyRecord(
  masterKey: Uint8Array,
  preset: FamilyEmergencyPreset,
  texts: readonly string[],
): Promise<EmergencyAccessRecord> {
  const contacts = await parseFamilyEmergencyContacts(preset, texts)
  if (preset === 'one-parent') {
    return createEmergencyRecord(masterKey, contacts[0])
  }
  return createShamirEmergencyRecord(masterKey, contacts, 2)
}

