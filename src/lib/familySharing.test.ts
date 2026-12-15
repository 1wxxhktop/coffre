import { describe, expect, it } from 'vitest'
import {
  FAMILY_REVOCATION_LIMITS,
  familyCategoryRole,
  familyRemovalGuidance,
  isFamilyCategory,
  parseFamilyLinks,
  type FamilyLink,
} from './familySharing'

const admin = 'SHA256:administrateur'
const child = 'SHA256:enfant'
const createdAt = '2026-12-15T10:00:00.000Z'

const link: FamilyLink = {
  parentFingerprint: admin,
  childFingerprint: child,
  category: 'enfant',
  createdAt,
}

describe('liens familiaux déclaratifs (S06)', () => {
  it('parse un lien valide tel quel', () => {
    expect(parseFamilyLinks([link])).toEqual([link])
  })

  it('ignore les entrées invalides sans jeter', () => {
    expect(parseFamilyLinks(undefined)).toEqual([])
    expect(parseFamilyLinks('pas un tableau')).toEqual([])
    expect(
      parseFamilyLinks([
        { ...link, category: 'bebe' },
        { ...link, createdAt: 'pas une date' },
        { ...link, childFingerprint: '' },
        { ...link, parentFingerprint: 42 },
        null,
        'texte',
        link,
      ]),
    ).toEqual([link])
  })

  it('dédoublonne par parent et enfant, premier lien conservé', () => {
    expect(
      parseFamilyLinks([link, { ...link, category: 'adolescent' }]),
    ).toEqual([link])
  })

  it('reconnaît les trois catégories déclaratives', () => {
    expect(isFamilyCategory('enfant')).toBe(true)
    expect(isFamilyCategory('adolescent')).toBe(true)
    expect(isFamilyCategory('adulte')).toBe(true)
    expect(isFamilyCategory('read')).toBe(false)
    expect(isFamilyCategory(undefined)).toBe(false)
  })

  it('mappe les catégories sur les rôles signés existants', () => {
    expect(familyCategoryRole('enfant')).toBe('read')
    expect(familyCategoryRole('adolescent')).toBe('write')
    expect(familyCategoryRole('adulte')).toBe('write')
  })
})

describe('guidages de retrait familial (S09)', () => {
  it('expose les cinq limites du retrait, textes de la note §2.8', () => {
    expect(FAMILY_REVOCATION_LIMITS).toHaveLength(5)
    expect(FAMILY_REVOCATION_LIMITS).toEqual([
      'Les contenus déjà reçus restent lisibles par l’ancien membre : il a l’ancienne clé du coffre et ses copies des éléments, pièces jointes et versions reçus avant la rotation. La rotation protège les écritures futures seulement (`docs/SECURITY.md:2012-2015`).',
      'Ce qui a été lu, copié, photographié ou exporté en clair ne revient pas. Aucune révocation ne les efface sur l’appareil de l’ancien membre.',
      'Les bundles déjà déposés dans le dossier de sync restent importables par les membres restants tant qu’ils y sont ; retirer le fichier du dossier est un geste manuel hors Coffre.',
      'Les métadonnées de famille (`familyLinks`) déjà lues par l’ancien membre (catégories, empreintes) restent connues de lui.',
      'L’identité de partage de l’ancien membre n’est pas « désactivée » chez elle : son fichier personnel continue de s’ouvrir ; seule la clé du coffre familial a changé. Si l’on révoque pour compromission, il faut aussi considérer les secrets familiaux déjà lus comme exposés.',
    ])
  })

  it('distingue « appareil perdu » (rotation + ré-invitation) de « retirer un membre »', () => {
    const lost = familyRemovalGuidance('lost-device')
    const remove = familyRemovalGuidance('remove-member')
    expect(lost.kind).toBe('lost-device')
    expect(remove.kind).toBe('remove-member')
    expect(lost.title).toBe('Appareil perdu')
    expect(remove.title).toBe('Retirer un membre')
    expect(lost.title).not.toBe(remove.title)
    // Même chemin technique : rotation de clé dans les deux guidages (Q5).
    expect(lost.rotateKey).toBe(true)
    expect(remove.rotateKey).toBe(true)
    // La distinction est l’intention affichée et le pas de ré-invitation.
    expect(lost.reinviteMember).toBe(true)
    expect(remove.reinviteMember).toBe(false)
    expect(lost.confirmLabel).not.toBe(remove.confirmLabel)
    expect(lost.intro).not.toBe(remove.intro)
  })
})
