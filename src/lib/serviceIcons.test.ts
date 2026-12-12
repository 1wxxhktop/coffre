import { describe, expect, it } from 'vitest'
import { serviceForItem, tintFor } from './serviceIcons'
import type { VaultItem } from './types'

function item(partial: Record<string, unknown>): VaultItem {
  return partial as unknown as VaultItem
}

describe('icônes de services', () => {
  it('reconnaît le domaine d’une connexion', () => {
    const login = item({
      type: 'login',
      title: 'Compte',
      urls: ['https://github.com/login'],
    })
    expect(serviceForItem(login)).toMatchObject({ id: 'github', label: 'GitHub' })
  })

  it('reconnaît le domaine d’une passkey et d’une clé API', () => {
    expect(
      serviceForItem(item({ type: 'passkey', title: 'Compte', rpId: 'accounts.google.com' })),
    ).toMatchObject({ id: 'google' })
    expect(
      serviceForItem(
        item({
          type: 'api-credential',
          title: 'Paiement',
          endpoint: 'https://api.stripe.com/v1',
        }),
      ),
    ).toMatchObject({ id: 'stripe' })
  })

  it('reconnaît le titre quand aucune URL n’est renseignée', () => {
    expect(
      serviceForItem(item({ type: 'login', title: 'Mon compte GitHub', urls: [] })),
    ).toMatchObject({ id: 'github' })
  })

  it('utilise l’initiale du titre plutôt que celle du domaine inconnu', () => {
    expect(
      serviceForItem(
        item({ type: 'login', title: 'Intranet', urls: ['https://portail.exemple.fr'] }),
      ),
    ).toMatchObject({ monogram: 'I' })
  })

  it('affiche B pour « Banque Postale » et I pour « Impots.gouv »', () => {
    expect(
      serviceForItem(
        item({ type: 'login', title: 'Banque Postale', urls: ['https://www.laposte.fr'] }),
      )?.monogram,
    ).toBe('B')
    expect(
      serviceForItem(
        item({
          type: 'login',
          title: 'Impots.gouv',
          urls: ['https://www.impots.gouv.fr'],
        }),
      )?.monogram,
    ).toBe('I')
  })

  it('affiche l’initiale accentuée du titre quand le domaine est inconnu', () => {
    expect(
      serviceForItem(
        item({ type: 'login', title: 'Üser Test', urls: ['https://banque.exemple.fr'] }),
      )?.monogram,
    ).toBe('U')
  })

  it('retombe sur le domaine quand le titre n’a ni lettre ni chiffre', () => {
    expect(
      serviceForItem(
        item({ type: 'login', title: '★★★', urls: ['https://portail.exemple.fr'] }),
      ),
    ).toMatchObject({ id: 'domain:portail.exemple.fr', monogram: 'E' })
    expect(
      serviceForItem(
        item({ type: 'login', title: '42 Rue Test', urls: ['https://portail.exemple.fr'] }),
      )?.monogram,
    ).toBe('4')
  })

  it('garde une teinte stable pour un même domaine inconnu', () => {
    const visual = serviceForItem(
      item({ type: 'login', title: 'Banque Postale', urls: ['https://www.laposte.fr'] }),
    )
    expect(visual?.tint).toBe(tintFor('laposte'))
    expect(
      serviceForItem(
        item({ type: 'login', title: 'Banque Postale', urls: ['https://www.laposte.fr'] }),
      )?.tint,
    ).toBe(visual?.tint)
  })

  it('reconnaît la marque d’une carte', () => {
    expect(
      serviceForItem(item({ type: 'card', title: 'Carte', brand: 'Visa', number: '' })),
    ).toMatchObject({ id: 'visa' })
    expect(
      serviceForItem(
        item({ type: 'card', title: 'Carte', brand: '', number: '5555 5555 5555 4444' }),
      ),
    ).toMatchObject({ id: 'mastercard' })
    expect(
      serviceForItem(
        item({
          type: 'bank-account',
          title: 'Compte courant',
          cardBrand: 'Visa',
          cardNumber: '4242 4242 4242 4242',
        }),
      ),
    ).toMatchObject({ id: 'visa' })
  })

  it('utilise l’initiale du titre quand aucun site n’est renseigné', () => {
    const visual = serviceForItem(
      item({ type: 'login', title: 'Élan Coopérative', urls: [] }),
    )
    expect(visual).toMatchObject({ id: 'title:elan cooperative', monogram: 'E' })
    expect(visual?.path).toBeUndefined()
  })

  it('attribue une teinte stable entre 1 et 6', () => {
    const first = tintFor('exemple')
    expect(first).toBe(tintFor('exemple'))
    for (const seed of ['a', 'banque', 'intranet', 'zeta', '42']) {
      expect(tintFor(seed)).toBeGreaterThanOrEqual(1)
      expect(tintFor(seed)).toBeLessThanOrEqual(6)
    }
    expect(
      serviceForItem(
        item({ type: 'login', title: 'Intranet', urls: ['https://portail.exemple.fr'] }),
      )?.tint,
    ).toBe(first)
  })

  it('laisse l’icône du type quand aucun service n’est identifiable', () => {
    expect(serviceForItem(item({ type: 'note', title: 'Courses', notes: '' }))).toBeNull()
  })
})
