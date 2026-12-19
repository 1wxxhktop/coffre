import { describe, expect, it } from 'vitest'
import {
  CUSTOM_FIELD_TYPE_LABELS,
  formatCustomDate,
  formatCustomMonth,
  isCustomFieldValueValid,
  isSecretFieldType,
  normalizeColorValue,
  normalizeCustomFieldValue,
  sameVaultReferenceTarget,
} from './customFields'
import { isTotpUri, normalizeTotpUri, totpInputValue } from './totp'
import { CUSTOM_FIELD_TYPES } from './types'

describe('types de champs personnalisés', () => {
  it('a un libellé pour chaque type', () => {
    for (const type of CUSTOM_FIELD_TYPES) {
      expect(CUSTOM_FIELD_TYPE_LABELS[type]).toBeTruthy()
    }
  })

  it('traite comme secrets le masqué, le mot de passe, le PIN, le TOTP et la carte', () => {
    expect(CUSTOM_FIELD_TYPES.filter(isSecretFieldType)).toEqual([
      'hidden',
      'password',
      'pin',
      'totp',
      'card',
    ])
  })

  it('valide sans bloquer les valeurs selon le type', () => {
    expect(isCustomFieldValueValid('email', 'ada@example.com')).toBe(true)
    expect(isCustomFieldValueValid('email', 'ada@')).toBe(false)
    expect(isCustomFieldValueValid('phone', '+33 6 12 34 56 78')).toBe(true)
    expect(isCustomFieldValueValid('number', '-12,5')).toBe(true)
    expect(isCustomFieldValueValid('number', 'douze')).toBe(false)
    expect(isCustomFieldValueValid('date', '2027-02-28')).toBe(true)
    expect(isCustomFieldValueValid('date', '2027-13-01')).toBe(false)
    expect(isCustomFieldValueValid('month', '2027-03')).toBe(true)
    expect(isCustomFieldValueValid('pin', '1234')).toBe(true)
    expect(isCustomFieldValueValid('pin', '12a4')).toBe(false)
    expect(isCustomFieldValueValid('totp', 'jbsw y3dp ehpk 3pxp')).toBe(true)
    expect(isCustomFieldValueValid('totp', 'pas une clé')).toBe(false)
    expect(isCustomFieldValueValid('url', 'example.com/login')).toBe(true)
    expect(isCustomFieldValueValid('iban', 'FR76 3000 6000 0112 3456 7890 189')).toBe(
      true,
    )
    expect(isCustomFieldValueValid('iban', 'FR76')).toBe(false)
    expect(isCustomFieldValueValid('bic', 'agrifrpp')).toBe(true)
    expect(isCustomFieldValueValid('bic', 'AGRIFRPPXXX')).toBe(true)
    expect(isCustomFieldValueValid('card', '4242 4242 4242 4242')).toBe(true)
    expect(isCustomFieldValueValid('card', '4242')).toBe(false)
    expect(isCustomFieldValueValid('currency', 'eur')).toBe(true)
    expect(isCustomFieldValueValid('currency', 'EURO')).toBe(false)
    // Une valeur vide est toujours acceptée.
    expect(isCustomFieldValueValid('email', '  ')).toBe(true)
  })

  it('normalise la case à cocher et la clé TOTP à l’enregistrement', () => {
    expect(normalizeCustomFieldValue('checkbox', 'true', 'Site', 'Actif')).toBe('true')
    expect(normalizeCustomFieldValue('checkbox', 'oui', 'Site', 'Actif')).toBe('false')
    const uri = normalizeCustomFieldValue('totp', 'jbsw y3dp ehpk 3pxp', 'GitHub', '2FA')
    expect(uri).toBe('otpauth://totp/GitHub:2FA?secret=JBSWY3DPEHPK3PXP&issuer=GitHub')
    expect(isTotpUri(uri)).toBe(true)
    expect(normalizeCustomFieldValue('text', ' garde les espaces ', 'Site', 'Note')).toBe(
      ' garde les espaces ',
    )
    expect(
      normalizeCustomFieldValue(
        'iban',
        ' fr76 3000 6000 0112 3456 7890 189 ',
        'Banque',
        'IBAN',
      ),
    ).toBe('FR76 3000 6000 0112 3456 7890 189')
    expect(
      normalizeCustomFieldValue('bic', ' agri frpp ', 'Banque', 'BIC'),
    ).toBe('AGRIFRPP')
    expect(
      normalizeCustomFieldValue('card', '4242-4242 4242 4242', 'Banque', 'Carte'),
    ).toBe('4242 4242 4242 4242')
    expect(normalizeCustomFieldValue('currency', ' eur ', 'Banque', 'Devise')).toBe(
      'EUR',
    )
  })

  it('C02 : normalise et valide les couleurs hexadécimales', () => {
    expect(normalizeColorValue('#12AB34')).toBe('#12ab34')
    expect(normalizeColorValue('12ab34')).toBe('#12ab34')
    expect(normalizeColorValue('#abc')).toBe('#aabbcc')
    expect(normalizeColorValue(' #ABC ')).toBe('#aabbcc')
    expect(normalizeColorValue('rouge')).toBe('')
    expect(normalizeColorValue('#12345')).toBe('')
    expect(normalizeColorValue('#gggggg')).toBe('')
    expect(normalizeColorValue('')).toBe('')
    expect(isCustomFieldValueValid('color', '#12ab34')).toBe(true)
    expect(isCustomFieldValueValid('color', 'abc')).toBe(true)
    expect(isCustomFieldValueValid('color', 'rouge')).toBe(false)
    expect(isCustomFieldValueValid('color', '')).toBe(true)
    expect(normalizeCustomFieldValue('color', '12AB34', 'Site', 'Teinte')).toBe('#12ab34')
    expect(normalizeCustomFieldValue('color', 'bleu', 'Site', 'Teinte')).toBe('')
    expect(CUSTOM_FIELD_TYPE_LABELS.color).toBeTruthy()
  })

  it('C02 : référence et fichier se normalisent en identifiants sobres', () => {
    expect(normalizeCustomFieldValue('reference', ' item_abc ', 'Site', 'Compte')).toBe('item_abc')
    expect(normalizeCustomFieldValue('file', ' att_xyz ', 'Site', 'Justificatif')).toBe('att_xyz')
    expect(isCustomFieldValueValid('reference', '')).toBe(true)
    expect(isCustomFieldValueValid('file', 'att_xyz')).toBe(true)
    expect(CUSTOM_FIELD_TYPE_LABELS.reference).toBeTruthy()
    expect(CUSTOM_FIELD_TYPE_LABELS.file).toBeTruthy()
    expect(isSecretFieldType('color')).toBe(false)
    expect(isSecretFieldType('reference')).toBe(false)
    expect(isSecretFieldType('file')).toBe(false)
  })

  it('C02 : une référence ne se résout que dans le même coffre, hors corbeille', () => {
    const items = [
      { id: 'item_a', vaultId: 'v1', deletedAt: null, title: 'Alpha' },
      { id: 'item_b', vaultId: 'v2', deletedAt: null, title: 'Autre coffre' },
      { id: 'item_c', vaultId: 'v1', deletedAt: '2026-01-01T00:00:00.000Z', title: 'Corbeille' },
    ]
    expect(sameVaultReferenceTarget('item_a', items, 'v1')?.id).toBe('item_a')
    expect(sameVaultReferenceTarget('item_b', items, 'v1')).toBeUndefined()
    expect(sameVaultReferenceTarget('item_c', items, 'v1')).toBeUndefined()
    expect(sameVaultReferenceTarget('item_inconnu', items, 'v1')).toBeUndefined()
    expect(sameVaultReferenceTarget('', items, 'v1')).toBeUndefined()
  })

  it('C02 : une auto-référence ne se résout pas côté fiche (soi-même = introuvable)', () => {
    const items = [
      { id: 'item_self', vaultId: 'v1', deletedAt: null, title: 'Soi-même' },
      { id: 'item_autre', vaultId: 'v1', deletedAt: null, title: 'Autre' },
    ]
    expect(sameVaultReferenceTarget('item_self', items, 'v1', 'item_self')).toBeUndefined()
    expect(sameVaultReferenceTarget('item_self', items, 'v1', 'item_autre')?.id).toBe('item_self')
    expect(sameVaultReferenceTarget('item_self', items, 'v1')?.id).toBe('item_self')
  })

  it('affiche les dates et les mois dans la langue choisie, sans décalage', () => {
    expect(formatCustomDate('2027-01-01', 'fr-FR')).toBe('1 janvier 2027')
    expect(formatCustomMonth('2027-03', 'fr-FR')).toBe('mars 2027')
    expect(formatCustomDate('bientôt', 'fr-FR')).toBe('bientôt')
  })
})

describe('saisie de la clé TOTP', () => {
  it('construit un lien avec le site et l’identifiant', () => {
    expect(normalizeTotpUri('JBSW Y3DP EHPK 3PXP', 'GitHub', 'ada@example.com')).toBe(
      'otpauth://totp/GitHub:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
    )
    expect(normalizeTotpUri('jbswy3dpehpk3pxp', 'GitHub')).toBe(
      'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
    )
  })

  it('conserve un lien otpauth:// tel quel', () => {
    const uri = 'otpauth://totp/Site:ada?secret=JBSWY3DPEHPK3PXP&digits=8'
    expect(normalizeTotpUri(uri, 'Autre', 'autre')).toBe(uri)
  })

  it('affiche la clé seule pour un lien standard, le lien sinon', () => {
    expect(
      totpInputValue('otpauth://totp/GitHub:ada?secret=JBSWY3DPEHPK3PXP&issuer=GitHub'),
    ).toBe('JBSW Y3DP EHPK 3PXP')
    const custom = 'otpauth://totp/Site?secret=JBSWY3DPEHPK3PXP&algorithm=SHA256'
    expect(totpInputValue(custom)).toBe(custom)
    expect(totpInputValue('JBSW')).toBe('JBSW')
  })
})
