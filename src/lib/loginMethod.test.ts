import { describe, expect, it } from 'vitest'
import {
  SIGN_IN_METHOD_FIELD_MAX_LENGTH,
  SIGN_IN_METHOD_MAX_LENGTH,
  loginHasPriorityPasskey,
  loginPasskeyAssociation,
  signInMethodOf,
  upsertSignInMethodField,
} from './loginMethod'
import {
  MAX_CUSTOM_FIELDS,
  type CustomField,
  type LoginItem,
  type PasskeyItem,
} from './types'

function field(
  id: string,
  label: string,
  value: string,
  type: CustomField['type'] = 'text',
): CustomField {
  return { id, label, value, type, expiresAt: '' }
}

function login(extra: Partial<LoginItem> = {}): LoginItem {
  return {
    id: 'login-1',
    vaultId: 'v1',
    type: 'login',
    title: 'GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    relatedIds: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    username: 'Ada@Example.com',
    password: 'secret',
    urls: ['https://github.com/login'],
    totp: '',
    ...extra,
  } as LoginItem
}

function passkey(extra: Partial<PasskeyItem> = {}): PasskeyItem {
  return {
    id: 'pk-1',
    vaultId: 'v1',
    type: 'passkey',
    title: 'Passkey · github.com',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    relatedIds: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rpId: 'github.com',
    userHandle: 'handle',
    userName: 'ada@example.com',
    credentialId: 'cred',
    privateKey: 'cle-privee-ne-doits-jamais-sortir',
    publicKeyCose: 'pub',
    signCount: 0,
    ...extra,
  } as PasskeyItem
}

describe('méthode de connexion (champ conventionnel)', () => {
  it('lit le premier champ concordant, accents et casse ignorés', () => {
    const loginItem = login({
      customFields: [
        field('a', 'Autre champ', 'rien'),
        field('b', '  JE ME CONNECTE AVEC ', ' Passkey '),
        field('c', 'Connexion', 'Mot de passe'),
      ],
    })
    expect(signInMethodOf(loginItem.customFields)).toBe('Passkey')
    expect(signInMethodOf(loginItem)).toBe('Passkey')
  })

  it('reconnaît les libellés fermés, jamais en sous-chaîne', () => {
    for (const label of [
      'Je me connecte avec',
      'Méthode de connexion',
      'connexion',
      'Sign-in',
      'Login method',
      'SIGN-IN METHOD',
    ]) {
      expect(
        signInMethodOf([field('x', label, 'Continuer avec Google')]),
      ).toBe('Continuer avec Google')
    }
    expect(signInMethodOf([field('x', 'Connexion de secours', 'SMS')])).toBe('')
    expect(signInMethodOf([field('x', 'Je me connecte avec autre chose', 'SMS')])).toBe('')
  })

  it('ignore les types secrets et les valeurs vides, puis tronque à 120', () => {
    expect(
      signInMethodOf([
        field('a', 'Je me connecte avec', 'Secret', 'password'),
        field('b', 'Je me connecte avec', '   '),
        field('c', 'Connexion', 'Passkey'),
      ]),
    ).toBe('Passkey')
    expect(
      signInMethodOf([
        field('a', 'Je me connecte avec', 'x'.repeat(200), 'hidden'),
      ]),
    ).toBe('')
    expect(
      signInMethodOf([field('a', 'Connexion', 'y'.repeat(200))]),
    ).toHaveLength(120)
  })

  it('crée l’unique champ, met à jour sans doublon et vide en retirant', () => {
    let created = upsertSignInMethodField([], 'Passkey', () => 'f-new')
    expect(created).toEqual([
      { id: 'f-new', label: 'Je me connecte avec', value: 'Passkey', type: 'text', expiresAt: '' },
    ])
    created = upsertSignInMethodField(created, 'Continuer avec Google', () => 'f-autre')
    expect(created).toHaveLength(1)
    expect(created[0].id).toBe('f-new')
    expect(created[0].value).toBe('Continuer avec Google')
    // Un champ secret de même libellé n’est jamais promu ni réécrit.
    const secret = [field('s', 'Connexion', 'mot-secret', 'password')]
    const afterSecret = upsertSignInMethodField(secret, 'Passkey', () => 'f-new')
    expect(afterSecret).toHaveLength(2)
    expect(afterSecret[0]).toEqual(secret[0])
    expect(afterSecret[1].label).toBe('Je me connecte avec')
    // Vider retire le champ source ; sans champ, la liste reste telle quelle.
    expect(upsertSignInMethodField(created, '  ', () => 'f-x')).toEqual([])
    expect(upsertSignInMethodField([], '', () => 'f-x')).toEqual([])
  })

  it('garantit un champ unique avec deux champs concordants préexistants', () => {
    const fields = [
      field('a', 'Je me connecte avec', 'Passkey'),
      field('b', 'Je me connecte avec', 'Mot de passe'),
      field('c', 'Autre champ', 'inchangé'),
    ]
    // Mise à jour : un seul champ concordant subsiste, à la place du premier.
    const updated = upsertSignInMethodField(
      fields,
      'Code reçu par e-mail',
      () => 'f-x',
    )
    expect(updated.map((entry) => entry.id)).toEqual(['a', 'c'])
    expect(updated[0].value).toBe('Code reçu par e-mail')
    expect(signInMethodOf(updated)).toBe('Code reçu par e-mail')
    // Effacement : aucun champ concordant ne ressurgit.
    const cleared = upsertSignInMethodField(fields, '  ', () => 'f-x')
    expect(cleared.map((entry) => entry.id)).toEqual(['c'])
    expect(signInMethodOf(cleared)).toBe('')
  })

  it('ignore un type inconnu forgé au libellé conventionnel', () => {
    const bogus = field(
      'x',
      'Je me connecte avec',
      'Valeur forgée',
      'bogus-secret' as CustomField['type'],
    )
    expect(signInMethodOf([bogus])).toBe('')
    expect(
      signInMethodOf([bogus, field('y', 'Connexion', 'Passkey')]),
    ).toBe('Passkey')
    // Jamais promu ni réécrit : l’upsert crée un champ text à côté.
    const after = upsertSignInMethodField([bogus], 'Passkey', () => 'f-new')
    expect(after[0]).toEqual(bogus)
    expect(after).toHaveLength(2)
    expect(signInMethodOf(after)).toBe('Passkey')
    expect(
      signInMethodOf(upsertSignInMethodField(after, '', () => 'f-x')),
    ).toBe('')
  })

  it('conserve intégralement une méthode longue dans la lecture d’édition', () => {
    const long = `Passkey — ${'y'.repeat(400)} — fin distinctive`
    const fields = [field('a', 'Je me connecte avec', long)]
    // Lecture d’édition : aucune troncature destructrice.
    expect(signInMethodOf(fields, SIGN_IN_METHOD_FIELD_MAX_LENGTH)).toBe(long)
    // Résumé par défaut (extension) : toujours borné.
    expect(signInMethodOf(fields)).toHaveLength(SIGN_IN_METHOD_MAX_LENGTH)
    // Aller-retour : une frappe de plus conserve la queue entière.
    const edited = upsertSignInMethodField(fields, `${long} !`, () => 'f-x')
    expect(signInMethodOf(edited, SIGN_IN_METHOD_FIELD_MAX_LENGTH)).toBe(
      `${long} !`,
    )
  })

  it('respecte le plafond de champs à la création', () => {
    const full = Array.from({ length: MAX_CUSTOM_FIELDS }, (_, i) =>
      field(`f${i}`, `Champ ${i}`, 'v'),
    )
    expect(upsertSignInMethodField(full, 'Passkey', () => 'f-new')).toEqual(full)
  })
})

describe('détection de passkey associée (R1/R2/R3)', () => {
  it('R1 : lien relatedIds dans les deux sens, prioritaire', () => {
    const byLogin = login({ relatedIds: ['pk-1'] })
    expect(loginPasskeyAssociation([byLogin, passkey()], byLogin)).toMatchObject({
      level: 'linked',
      priority: true,
    })
    const byPasskey = login()
    const pk = passkey({ relatedIds: ['login-1'] })
    expect(loginPasskeyAssociation([byPasskey, pk], byPasskey)?.level).toBe('linked')
    expect(loginHasPriorityPasskey([byPasskey, pk], byPasskey)).toBe(true)
  })

  it('R2 : même domaine enregistrable et même identifiant, prioritaire', () => {
    const loginItem = login()
    const pk = passkey({ rpId: 'login.github.com', userName: ' ADA@example.com ' })
    const assoc = loginPasskeyAssociation([loginItem, pk], loginItem)
    expect(assoc).toMatchObject({ level: 'same-account', priority: true })
    expect(assoc?.passkeys.map((entry) => entry.id)).toEqual(['pk-1'])
  })

  it('R3 : même domaine sans identifiant comparable, neutre sans priorité', () => {
    const noName = login({ username: '' })
    expect(loginPasskeyAssociation([noName, passkey()], noName)).toMatchObject({
      level: 'same-domain',
      priority: false,
    })
    const pkNoName = passkey({ userName: '' })
    expect(loginPasskeyAssociation([login(), pkNoName], login())).toMatchObject({
      level: 'same-domain',
      priority: false,
    })
  })

  it('aucun badge pour un autre identifiant du même domaine ni hors domaine', () => {
    const other = passkey({ userName: 'quelquun-dautre@example.com' })
    expect(loginPasskeyAssociation([login(), other], login())).toBeNull()
    const elsewhere = passkey({ rpId: 'example.org' })
    expect(loginPasskeyAssociation([login(), elsewhere], login())).toBeNull()
  })

  it('ignore les passkeys et logins en corbeille', () => {
    const trashedPk = passkey({ deletedAt: '2026-02-01T00:00:00.000Z' })
    expect(loginPasskeyAssociation([login(), trashedPk], login())).toBeNull()
    const linkedTrashed = passkey({
      deletedAt: '2026-02-01T00:00:00.000Z',
      relatedIds: ['login-1'],
    })
    expect(loginPasskeyAssociation([login(), linkedTrashed], login())).toBeNull()
    // Un login en corbeille n’a aucune association, même liée en R1.
    const trashedLogin = login({
      deletedAt: '2026-02-01T00:00:00.000Z',
      relatedIds: ['pk-1'],
    })
    expect(
      loginPasskeyAssociation([trashedLogin, passkey()], trashedLogin),
    ).toBeNull()
    expect(loginHasPriorityPasskey([trashedLogin, passkey()], trashedLogin)).toBe(
      false,
    )
  })
})