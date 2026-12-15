import { describe, expect, it } from 'vitest'
import {
  createFamilyEmergencyRecord,
  familyEmergencyPresetSpec,
  hasPersonalVault,
  openEmergencyRecord,
  openShamirEmergencyRecord,
  parseEmergencyContactIdentity,
  parseFamilyEmergencyContacts,
} from './emergencyVault'
import { generateSharingIdentity, publicSharingIdentity } from './sharing'
import { createFamilyInvitePayload } from './familyInvite'
import { randomBytes } from './crypto'
import type { EmergencyImmediateRecord } from './types'

// S10 : préréglages familiaux du coffre personnel de l’enfant, réutilisant
// strictement les modes d’enveloppe existants (immédiat et Shamir).
// « Un parent » = enveloppe immédiate au parent contact ;
// « Deux parents » = Shamir seuil 2 sur exactement deux identités
// parentales distinctes (les deux requises).

const fastKdf = { memoryKiB: 8_192, iterations: 1, parallelism: 1 }
const password = 'phrase de passe de test solide'

async function childVault() {
  const { createVaultFile, signVaultFile } = await import('./vault')
  const opened = await createVaultFile(password, 'Personnel enfant', fastKdf)
  return { opened, signVaultFile }
}

describe('préréglages familiaux d’accès d’urgence (S10)', () => {
  it('le préréglage un parent réutilise le mode immédiat existant', () => {
    expect(familyEmergencyPresetSpec('one-parent')).toEqual({
      mode: 'immediate',
      contacts: 1,
      threshold: 1,
    })
  })

  it('le préréglage deux parents réutilise Shamir avec un seuil de 2', () => {
    expect(familyEmergencyPresetSpec('two-parents')).toEqual({
      mode: 'shamir',
      contacts: 2,
      threshold: 2,
    })
  })

  it('accepte une identité JSON existante et un payload QR S08', async () => {
    const parent = await generateSharingIdentity()
    const pub = publicSharingIdentity(parent)
    const fromJson = await parseEmergencyContactIdentity(JSON.stringify(pub))
    expect(fromJson.fingerprint).toBe(pub.fingerprint)
    const payload = await createFamilyInvitePayload(pub)
    const fromQr = await parseEmergencyContactIdentity(payload)
    expect(fromQr.fingerprint).toBe(pub.fingerprint)
  })

  it('refuse une identité invalide ou incohérente', async () => {
    await expect(parseEmergencyContactIdentity('bonjour')).rejects.toThrow()
    await expect(
      parseEmergencyContactIdentity('coffre-invite-id:v2:abc'),
    ).rejects.toThrow(/version inconnue/)
    const parent = await generateSharingIdentity()
    const other = await generateSharingIdentity()
    const forged = {
      ...publicSharingIdentity(parent),
      fingerprint: publicSharingIdentity(other).fingerprint,
    }
    await expect(
      parseEmergencyContactIdentity(JSON.stringify(forged)),
    ).rejects.toThrow(/incohérente/)
  })

  it('un parent contact ouvre le coffre personnel de l’enfant en restauration simulée (QR)', async () => {
    const { opened, signVaultFile } = await childVault()
    const { openVaultFileWithMasterKey } = await import('./vault')
    const parent = await generateSharingIdentity()
    const payload = await createFamilyInvitePayload(publicSharingIdentity(parent))
    const record = await createFamilyEmergencyRecord(
      opened.session.masterKey,
      'one-parent',
      [payload],
    )
    if (record.mode !== 'immediate') throw new Error('mode immédiat attendu')
    const immediateRecord: EmergencyImmediateRecord = record
    const signed = await signVaultFile(
      { ...opened.file, emergency: record },
      opened.session,
      opened.file,
    )
    if (!signed.emergency || signed.emergency.mode !== 'immediate') {
      throw new Error('enveloppe immédiate attendue')
    }
    const signedEmergency = signed.emergency
    const recovered = await openEmergencyRecord(signedEmergency, parent)
    const reopened = await openVaultFileWithMasterKey(signed, recovered)
    expect(reopened.file.id).toBe(opened.file.id)
    if (record.mode !== 'immediate') throw new Error('mode immédiat attendu')
    const stranger = await generateSharingIdentity()
    await expect(openEmergencyRecord(immediateRecord, stranger)).rejects.toThrow()
    reopened.session.lock()
    opened.session.lock()
  })

  it('deux parents : 2 parts Shamir restaurent, 1 part seule est refusée', async () => {
    const { opened, signVaultFile } = await childVault()
    const { openVaultFileWithMasterKey } = await import('./vault')
    const parent1 = await generateSharingIdentity()
    const parent2 = await generateSharingIdentity()
    const payload1 = await createFamilyInvitePayload(publicSharingIdentity(parent1))
    const record = await createFamilyEmergencyRecord(
      opened.session.masterKey,
      'two-parents',
      [payload1, JSON.stringify(publicSharingIdentity(parent2))],
    )
    if (record.mode !== 'shamir') throw new Error('mode Shamir attendu')
    expect(record.threshold).toBe(2)
    expect(record.total).toBe(2)
    expect(record.shares).toHaveLength(2)
    const signed = await signVaultFile(
      { ...opened.file, emergency: record },
      opened.session,
      opened.file,
    )
    if (!signed.emergency || signed.emergency.mode !== 'shamir') {
      throw new Error('enveloppe Shamir attendue')
    }
    const recovered = await openShamirEmergencyRecord(signed.emergency, [parent1, parent2])
    const reopened = await openVaultFileWithMasterKey(signed, recovered)
    expect(reopened.file.id).toBe(opened.file.id)
    await expect(openShamirEmergencyRecord(record, [parent1])).rejects.toThrow(/Pas assez de contacts/)
    await expect(openShamirEmergencyRecord(record, [parent2])).rejects.toThrow(/Pas assez de contacts/)
    reopened.session.lock()
    opened.session.lock()
  })

  it('exige exactement le nombre de parents du préréglage, distincts', async () => {
    const parent1 = await generateSharingIdentity()
    const parent2 = await generateSharingIdentity()
    const parent3 = await generateSharingIdentity()
    const texts = [parent1, parent2, parent3].map((p) => JSON.stringify(publicSharingIdentity(p)))
    await expect(parseFamilyEmergencyContacts('one-parent', [])).rejects.toThrow(/exactement une identité/)
    await expect(parseFamilyEmergencyContacts('one-parent', texts.slice(0, 2))).rejects.toThrow(/exactement une identité/)
    await expect(parseFamilyEmergencyContacts('two-parents', texts.slice(0, 1))).rejects.toThrow(/exactement deux identités/)
    await expect(parseFamilyEmergencyContacts('two-parents', texts)).rejects.toThrow(/exactement deux identités/)
    await expect(parseFamilyEmergencyContacts('two-parents', [texts[0], texts[0]])).rejects.toThrow(/distincts/)
    const contacts = await parseFamilyEmergencyContacts('two-parents', [texts[0], texts[1]])
    expect(contacts.map((c) => c.fingerprint)).toEqual([
      publicSharingIdentity(parent1).fingerprint,
      publicSharingIdentity(parent2).fingerprint,
    ])
  })

  it('refuse une identité JSON portant un champ supplémentaire ou secret (clés exactes)', async () => {
    const parent = await generateSharingIdentity()
    const pub = publicSharingIdentity(parent)
    // Le parseur générique ignore les champs supplémentaires : le parse
    // familial exige les trois champs publics exacts seulement (même
    // allowlist que le QR S08), avant délégation.
    await expect(
      parseEmergencyContactIdentity(
        JSON.stringify({ ...pub, encryptionPrivateKey: parent.encryptionPrivateKey }),
      ),
    ).rejects.toThrow(/secret/)
    await expect(
      parseEmergencyContactIdentity(JSON.stringify({ ...pub, champEnPlus: 'x' })),
    ).rejects.toThrow(/invalide/)
    // L'identité publique exacte reste acceptée.
    const ok = await parseEmergencyContactIdentity(JSON.stringify(pub))
    expect(ok.fingerprint).toBe(pub.fingerprint)
  })

  it('compte les entrées brutes avant tout filtrage des textes vides', async () => {
    const parent1 = await generateSharingIdentity()
    const parent2 = await generateSharingIdentity()
    const texts = [parent1, parent2].map((p) => JSON.stringify(publicSharingIdentity(p)))
    // [p1, p2, ''] ne doit pas passer pour deux parents après filtrage.
    await expect(parseFamilyEmergencyContacts('two-parents', [...texts, ''])).rejects.toThrow(
      /exactement deux identités/,
    )
    await expect(parseFamilyEmergencyContacts('two-parents', [texts[0], ''])).rejects.toThrow(
      /exactement deux identités/,
    )
    await expect(parseFamilyEmergencyContacts('one-parent', [''])).rejects.toThrow(
      /exactement une identité/,
    )
  })

  it('garde des préréglages : un coffre personnel est requis (signal adminFingerprint)', () => {
    // Coffre personnel seul : autorisé. Coffre familial partagé seul
    // (tous les coffres portent un administrateur épinglé) : refusé.
    expect(hasPersonalVault([{}])).toBe(true)
    expect(hasPersonalVault([{ adminFingerprint: 'SHA256:admin' }])).toBe(false)
    // Personnel + familial dans le même fichier (enfant, Q9) : le coffre
    // personnel existe, le préréglage reste possible pour ce fichier.
    expect(
      hasPersonalVault([{}, { adminFingerprint: 'SHA256:admin' }]),
    ).toBe(true)
    expect(hasPersonalVault([])).toBe(false)
  })

  it('une identité de contact invalide est refusée par les deux préréglages', async () => {
    const masterKey = randomBytes(32)
    await expect(createFamilyEmergencyRecord(masterKey, 'one-parent', ['{pas json}'])).rejects.toThrow()
    const parent = await generateSharingIdentity()
    await expect(
      createFamilyEmergencyRecord(masterKey, 'two-parents', [
        JSON.stringify(publicSharingIdentity(parent)),
        'coffre-invite-id:v1:@@@',
      ]),
    ).rejects.toThrow()
  })
})
