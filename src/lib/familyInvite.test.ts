/**
 * Invitations familiales S08 : payload QR d’identité publique et nom de
 * fichier .coffre-invite. Le payload ne contient que des clés publiques ;
 * l’empreinte est recalculée à la lecture et toute incohérence est refusée.
 */
import { describe, expect, it } from 'vitest'
import {
  createFamilyInvitePayload,
  FAMILY_INVITE_PREFIX,
  familyInviteFilename,
  parseFamilyInvitePayload,
} from './familyInvite'
import {
  generateSharingIdentity,
  publicSharingIdentity,
  sharingFingerprint,
} from './sharing'

function encodePayload(value: unknown): string {
  const json = JSON.stringify(value)
  const bytes = new TextEncoder().encode(json)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const base64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return FAMILY_INVITE_PREFIX + base64
}

describe('payload d’invitation familial (S08)', () => {
  it('aller-retour : le payload d’une identité publique se relit à l’identique', async () => {
    const child = await generateSharingIdentity()
    const pub = publicSharingIdentity(child)
    const payload = await createFamilyInvitePayload(pub)
    expect(payload.startsWith(FAMILY_INVITE_PREFIX)).toBe(true)
    const parsed = await parseFamilyInvitePayload(payload)
    expect(parsed).toEqual(pub)
  })

  it('aucun secret dans le payload', async () => {
    const child = await generateSharingIdentity()
    const payload = await createFamilyInvitePayload(
      publicSharingIdentity(child),
    )
    expect(payload).not.toContain(child.encryptionPrivateKey)
    expect(payload).not.toContain(child.signingPrivateKey)
    expect(payload).not.toContain('PrivateKey')
  })

  it('empreinte falsifiée refusée (recalculée depuis les clés publiques)', async () => {
    const child = await generateSharingIdentity()
    const pub = publicSharingIdentity(child)
    const forged = encodePayload({ ...pub, fingerprint: 'SHA256:' + 'A'.repeat(43) + '=' })
    await expect(parseFamilyInvitePayload(forged)).rejects.toThrow(/incohérente/)
    // Clé publique remplacée, empreinte d’origine conservée : refusée aussi.
    const other = await generateSharingIdentity()
    const swapped = encodePayload({
      ...pub,
      encryptionPublicKey: other.encryptionPublicKey,
    })
    await expect(parseFamilyInvitePayload(swapped)).rejects.toThrow(/incohérente/)
  })

  it('payload malformé ou tronqué refusé', async () => {
    await expect(parseFamilyInvitePayload('')).rejects.toThrow()
    await expect(parseFamilyInvitePayload('bonjour')).rejects.toThrow()
    await expect(
      parseFamilyInvitePayload(FAMILY_INVITE_PREFIX + '@@@'),
    ).rejects.toThrow()
    await expect(
      parseFamilyInvitePayload(encodePayload('{pas du json')),
    ).rejects.toThrow()
    await expect(
      parseFamilyInvitePayload(encodePayload(['pas', 'un', 'objet'])),
    ).rejects.toThrow()
    await expect(
      parseFamilyInvitePayload(encodePayload({ fingerprint: 'SHA256:x' })),
    ).rejects.toThrow()
  })

  it('version inconnue refusée', async () => {
    const child = await generateSharingIdentity()
    const payload = await createFamilyInvitePayload(
      publicSharingIdentity(child),
    )
    const v2 = payload.replace(':v1:', ':v2:')
    await expect(parseFamilyInvitePayload(v2)).rejects.toThrow(/version/)
  })

  it('champ secret présent dans le payload refusé', async () => {
    const child = await generateSharingIdentity()
    const pub = publicSharingIdentity(child)
    const withSecret = encodePayload({
      ...pub,
      encryptionPrivateKey: child.encryptionPrivateKey,
    })
    await expect(parseFamilyInvitePayload(withSecret)).rejects.toThrow()
  })

  it('clés publiques arbitraires refusées malgré une empreinte cohérente', async () => {
    const fakeFingerprint = await sharingFingerprint('A', 'B')
    const forged = encodePayload({
      encryptionPublicKey: 'A',
      signingPublicKey: 'B',
      fingerprint: fakeFingerprint,
    })
    await expect(parseFamilyInvitePayload(forged)).rejects.toThrow(/clé publique/)
  })

  it('la création refuse une identité publique incohérente', async () => {
    const child = await generateSharingIdentity()
    const pub = publicSharingIdentity(child)
    await expect(
      createFamilyInvitePayload({ ...pub, fingerprint: 'SHA256:faux' }),
    ).rejects.toThrow(/incohérente/)
    // sharingFingerprint de référence pour le test d’aller-retour croisé.
    expect(await sharingFingerprint(pub.encryptionPublicKey, pub.signingPublicKey))
      .toBe(pub.fingerprint)
  })
})

describe('fichier .coffre-invite (S08)', () => {
  it('nom de fichier suffixé sans séparateur de chemin', () => {
    const name = familyInviteFilename('vault_ABC-123')
    expect(name.endsWith('.coffre-invite')).toBe(true)
    expect(name).not.toContain('/')
    expect(name).not.toContain('\\')
  })
})
