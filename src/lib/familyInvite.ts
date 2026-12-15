/**
 * Invitation familiale S08 : payload QR de l’identité publique et fichier
 * .coffre-invite (docs/S16-PARTAGE-FAMILIAL.md §4).
 *
 * Le payload QR ne contient que des clés **publiques** et l’empreinte : une
 * identité publique n’est pas un secret, mais l’empreinte reste à
 * confronter hors bande — le payload ne prouve pas à lui seul que
 * l’appareil scanné est celui de l’enfant. À la lecture, l’empreinte est
 * recalculée depuis les deux clés publiques (même discipline que
 * parsePublicSharingIdentity) et toute incohérence, tout payload malformé
 * ou de version inconnue est refusé. Aucun champ secret n’est accepté.
 *
 * Le fichier « .coffre-invite » n’est pas un nouveau format : c’est le
 * paquet v1 existant (ou le bundle complet) renommé pour l’usage familial,
 * relu par le même parseur de paquet v1. Aucun appel réseau.
 */
import { fromBase64, toBase64, utf8 } from './crypto'
import {
  parsePublicSharingIdentity,
  type PublicSharingIdentity,
} from './sharing'

export const FAMILY_INVITE_PREFIX = 'coffre-invite-id:v1:'

const SECRET_FIELDS = ['encryptionPrivateKey', 'signingPrivateKey'] as const
const IDENTITY_FIELDS = [
  'encryptionPublicKey',
  'signingPublicKey',
  'fingerprint',
] as const

function toBase64Url(text: string): string {
  return toBase64(utf8(text))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function fromBase64Url(value: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new Error('Payload d’invitation invalide')
  }
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  let bytes: Uint8Array
  try {
    bytes = fromBase64(padded)
  } catch {
    throw new Error('Payload d’invitation invalide')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Payload d’invitation invalide')
  }
}

/**
 * Encode une identité publique en payload QR patient (v1). L’identité est
 * d’abord revérifiée (empreinte recalculée) : un payload incohérent n’est
 * jamais émis.
 */
export async function createFamilyInvitePayload(
  identity: PublicSharingIdentity,
): Promise<string> {
  const valid = await parsePublicSharingIdentity(identity)
  const json = JSON.stringify({
    encryptionPublicKey: valid.encryptionPublicKey,
    signingPublicKey: valid.signingPublicKey,
    fingerprint: valid.fingerprint,
  })
  return FAMILY_INVITE_PREFIX + toBase64Url(json)
}

/**
 * Lit un payload QR d’identité publique. Refuse : préfixe absent, version
 * inconnue, base64 ou JSON invalide, forme non conforme (tout champ hors
 * les trois champs publics — notamment un champ secret — est refusé) et
 * empreinte incohérente avec les clés publiques.
 */
export async function parseFamilyInvitePayload(
  text: string,
): Promise<PublicSharingIdentity> {
  const trimmed = text.trim()
  if (trimmed.startsWith('coffre-invite-id:') && !trimmed.startsWith(FAMILY_INVITE_PREFIX)) {
    throw new Error('Payload d’invitation de version inconnue')
  }
  if (!trimmed.startsWith(FAMILY_INVITE_PREFIX)) {
    throw new Error('Payload d’invitation invalide')
  }
  const json = fromBase64Url(trimmed.slice(FAMILY_INVITE_PREFIX.length))
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('Payload d’invitation invalide')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Payload d’invitation invalide')
  }
  const record = data as Record<string, unknown>
  for (const field of SECRET_FIELDS) {
    if (field in record) {
      throw new Error('Payload d’invitation invalide : champ secret refusé')
    }
  }
  for (const key of Object.keys(record)) {
    if (!(IDENTITY_FIELDS as readonly string[]).includes(key)) {
      throw new Error('Payload d’invitation invalide')
    }
  }
  // Recalcule l’empreinte depuis les clés publiques et exige l’égalité.
  return parsePublicSharingIdentity(record)
}

/**
 * Nom du fichier d’invitation familiale pour un coffre : le contenu est le
 * paquet v1 (ou le bundle complet) existant, seul le suffixe change.
 */
export function familyInviteFilename(vaultId: string): string {
  const safe = vaultId.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 24) || 'coffre'
  return `invitation-${safe}.coffre-invite`
}

export function isFamilyInviteFilename(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*\.coffre-invite$/.test(name)
}
