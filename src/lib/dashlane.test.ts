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

  it('ne détourne pas un JSON quelconque à clé générique unique', () => {
    expect(isDashlaneExport({ cards: [{ title: 'X' }] })).toBe(false)
    expect(isDashlaneExport({ credentials: 'notarray' })).toBe(false)
    expect(isDashlaneExport({ logins: [{ title: 'X' }] })).toBe(false)
    expect(() => parseDashlaneExport({ cards: [{ title: 'X' }] }, VAULT_ID)).toThrow(/Dashlane/)
    expect(detectImportFormat(JSON.stringify({ cards: [{ title: 'X' }] }))).not.toBe('dashlane-json')
    expect(detectImportFormat(JSON.stringify({ credentials: 'notarray' }))).not.toBe('dashlane-json')
    expect(detectImportFormat(JSON.stringify({ logins: [{ title: 'X' }] }))).not.toBe('dashlane-json')
  })

  it('détecte le marqueur AUTHENTIFIANT, deux listes ou une liste caractéristique', () => {
    expect(isDashlaneExport({ AUTHENTIFIANT: [{ title: 'X' }] })).toBe(true)
    expect(isDashlaneExport({ cards: [{ title: 'X' }], logins: [{ title: 'Y' }] })).toBe(true)
    expect(isDashlaneExport({ logins: [{ title: 'X', login: 'ada', password: 'pw', domain: 'example.com' }] })).toBe(true)
    expect(isDashlaneExport({ cards: [{ title: 'C', cardNumber: '4111' }] })).toBe(true)
  })

  it('nomme les listes racine inconnues et les champs inconnus objet/tableau, sans valeurs', () => {
    const parsed = parseDashlaneExport(
      {
        AUTHENTIFIANT: [
          { title: 'Valide', login: 'ada', password: 'pw', domain: '', note: '', nested: { hidden: SECRET }, tags: [SECRET] },
        ],
        items: [{ whatever: SECRET }],
        folders: [{ title: SECRET }],
      },
      VAULT_ID,
    )
    const warnings = parsed.warnings.join(' ')
    expect(warnings).toContain('items')
    expect(warnings).toContain('folders')
    expect(warnings).toContain('nested')
    expect(warnings).toContain('tags')
    expect(warnings).not.toContain(SECRET)
  })

  it('borne le scan des entrées examinées toutes listes confondues', () => {
    const empties = Array.from({ length: 6000 }, () => ({}))
    const parsed = parseDashlaneExport(
      { AUTHENTIFIANT: [...empties, { title: 'Tardif', login: 'ada', password: 'pw' }] },
      VAULT_ID,
    )
    expect(parsed.items).toHaveLength(0)
    expect(parsed.warnings.join(' ')).toContain('Seuls les 5000 premiers')
    expect(parsed.warnings.join(' ')).toContain('5000 entrées vides')
  })

  it('tronque les titres à 200 caractères', () => {
    const long = 'a'.repeat(5000)
    const parsed = parseDashlaneExport(
      {
        AUTHENTIFIANT: [{ title: long, login: 'ada', password: 'pw' }],
        NOTE_SECUR: [{ title: long, content: 'texte' }],
        PAYMENT_CC_CLIENT: [{ title: long, cardNumber: '4111' }],
      },
      VAULT_ID,
    )
    expect(parsed.items).toHaveLength(3)
    for (const item of parsed.items) expect(item.title).toHaveLength(200)
  })

  it('gère expDate AA/MM et n’émet pas d’expiration sans mois', () => {
    const parsed = parseDashlaneExport(
      {
        PAYMENT_CC_CLIENT: [
          { title: 'C1', cardNumber: '4111', expDate: '28/12' },
          { title: 'C2', cardNumber: '4222', expYear: '2031' },
        ],
      },
      VAULT_ID,
    )
    expect(parsed.items).toHaveLength(2)
    const c1 = parsed.items[0]
    const c2 = parsed.items[1]
    if (c1.type !== 'card' || c2.type !== 'card') throw new Error('cartes attendues')
    expect(c1.expiry).toBe('12/28')
    expect(c2.expiry).toBe('')
  })

  it('retombe la marque de carte sur le champ type', () => {
    const parsed = parseDashlaneExport(
      { PAYMENT_CC_CLIENT: [{ title: 'C', cardNumber: '4111', type: 'Visa' }] },
      VAULT_ID,
    )
    const card = parsed.items[0]
    if (card.type !== 'card') throw new Error('carte attendue')
    expect(card.brand).toBe('Visa')
  })

  it('omet un TOTP présent mais invalide, sans stocker sa valeur brute', () => {
    const parsed = parseDashlaneExport(
      {
        AUTHENTIFIANT: [
          { title: 'A', login: 'ada', password: 'pw', otpSecret: 'otpauth://totp/Banque?issuer=Banque' },
          { title: 'B', login: 'bob', password: 'pw', otpSecret: 'notasecret' },
        ],
      },
      VAULT_ID,
    )
    expect(parsed.items).toHaveLength(2)
    for (const item of parsed.items) {
      if (item.type !== 'login') throw new Error('login attendu')
      expect(item.totp).toBe('')
    }
    const warnings = parsed.warnings.join(' ')
    expect(warnings).toContain('TOTP')
    expect(warnings).toContain('invalide')
    expect(warnings).not.toContain('otpauth://totp/Banque')
    expect(warnings).not.toContain('notasecret')
    expect(warnings).not.toContain('NOTASECRET')
  })

})