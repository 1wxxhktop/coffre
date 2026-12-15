import { describe, expect, it } from 'vitest'
import { isDashlaneExport, parseDashlaneExport } from './dashlane'
import { detectImportFormat, parseImport } from './import'

const VAULT_ID = 'v_test'
const SECRET = 'SECRET_MARKER_NE_DOIT_PAS_FUITER'

describe('import Dashlane JSON (E07)', () => {
  it('convertit un credential complet avec TOTP', () => {
    const parsed = parseDashlaneExport(
      {
        AUTHENTIFIANT: [
          {
            title: 'Banque',
            domain: 'https://banque.example',
            login: 'ada',
            password: 's3cret!',
            note: 'Compte principal',
            otpSecret: 'JBSWY3DPEHPK3PXP',
            unknownFutureField: 'x',
          },
        ],
      },
      VAULT_ID,
    )
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]).toMatchObject({
      type: 'login',
      title: 'Banque',
      username: 'ada',
      password: 's3cret!',
      urls: ['https://banque.example'],
      notes: 'Compte principal',
    })
    const login = parsed.items[0]
    if (login.type !== 'login') throw new Error('login attendu')
    expect(login.totp).toContain('secret=JBSWY3DPEHPK3PXP')
    expect(parsed.warnings.join(' ')).toContain('unknownFutureField')
  })

  it('convertit les notes sécurisées (NOTE_SECUR)', () => {
    const parsed = parseDashlaneExport(
      {
        NOTE_SECUR: [
          { title: 'Code du casier', content: '1234 puis tourne à gauche' },
        ],
      },
      VAULT_ID,
    )
    expect(parsed.items).toEqual([
      expect.objectContaining({
        type: 'note',
        title: 'Code du casier',
        notes: '1234 puis tourne à gauche',
      }),
    ])
  })

  it('convertit une entrée AUTHENTIFIANT réduite à une note en note', () => {
    const parsed = parseDashlaneExport(
      {
        AUTHENTIFIANT: [
          { title: 'Idée', login: '', password: '', domain: '', note: 'Texte libre' },
        ],
      },
      VAULT_ID,
    )
    expect(parsed.items[0]).toMatchObject({
      type: 'note',
      title: 'Idée',
      notes: 'Texte libre',
    })
  })

  it('convertit les cartes de paiement (PAYMENT_CC_CLIENT)', () => {
    const parsed = parseDashlaneExport(
      {
        PAYMENT_CC_CLIENT: [
          {
            title: 'Carte perso',
            cardHolder: 'Ada Lovelace',
            cardNumber: '4111 1111 1111 1111',
            expDate: '2028-12',
            cvc: '123',
            pin: '4567',
            brand: 'Visa',
            note: 'Plafond',
          },
        ],
      },
      VAULT_ID,
    )
    expect(parsed.items[0]).toMatchObject({
      type: 'card',
      title: 'Carte perso',
      cardholder: 'Ada Lovelace',
      number: '4111 1111 1111 1111',
      expiry: '12/28',
      cvc: '123',
      pin: '4567',
      brand: 'Visa',
      notes: 'Plafond',
    })
  })

  it('accepte les alias de listes en camelCase', () => {
    const raw = {
      authentifiant: [
        { title: 'M', login: 'ada', password: 'pw', domain: '', note: '' },
      ],
      noteSecure: [{ title: 'N', content: 'texte' }],
      paymentCreditCard: [
        { title: 'C', cardNumber: '5500', expMonth: '03', expYear: '2031' },
      ],
    }
    expect(isDashlaneExport(raw)).toBe(true)
    const parsed = parseDashlaneExport(raw, VAULT_ID)
    expect(parsed.items.map((i) => i.type)).toEqual(['login', 'note', 'card'])
    const card = parsed.items[2]
    if (card.type !== 'card') throw new Error('card attendu')
    expect(card.expiry).toBe('03/31')
  })

  it('saute les entrées malformées sans fuiter leurs valeurs', () => {
    const parsed = parseDashlaneExport(
      {
        AUTHENTIFIANT: [
          SECRET,
          42,
          null,
          { title: 'Valide', login: 'ada', password: 'pw', domain: '', note: '' },
        ],
        NOTE_SECUR: 'pas un tableau',
      },
      VAULT_ID,
    )
    expect(parsed.items).toHaveLength(1)
    expect(parsed.items[0]).toMatchObject({ title: 'Valide' })
    expect(parsed.warnings.join(' ')).toContain('malformée')
    expect(parsed.warnings.join(' ')).not.toContain(SECRET)
  })

  it('détecte un export réduit aux notes via parseImport', () => {
    const text = JSON.stringify({
      NOTE_SECUR: [{ title: 'N', content: 'texte' }],
    })
    expect(detectImportFormat(text)).toBe('dashlane-json')
    const parsed = parseImport(text, VAULT_ID)
    expect(parsed.source).toBe('dashlane')
    expect(parsed.items[0]).toMatchObject({ type: 'note', title: 'N' })
  })

  it('refuse nommément un JSON sans liste Dashlane', () => {
    expect(() => parseDashlaneExport({ autre: [] }, VAULT_ID)).toThrow(
      /Dashlane/,
    )
    expect(() => parseDashlaneExport('garbage', VAULT_ID)).toThrow(/JSON/)
  })
})