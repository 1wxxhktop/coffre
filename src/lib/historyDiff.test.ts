import { describe, expect, it } from 'vitest'
import { diffItemVersions } from './historyDiff'
import { emptyDraft, type AttachmentMeta, type ItemContent } from './types'

function login(overrides: Record<string, unknown> = {}): ItemContent {
  return {
    ...emptyDraft('login', 'vault-1'),
    title: 'GitHub',
    username: 'studio26',
    password: 's3cret!',
    urls: [],
    totp: '',
    ...overrides,
  } as ItemContent
}

function attachment(overrides: Partial<AttachmentMeta> = {}): AttachmentMeta {
  return {
    id: 'att-1',
    name: 'doc.pdf',
    mime: 'application/pdf',
    size: 1024,
    createdAt: '2026-01-01T00:00:00.000Z',
    storage: 'inline',
    ...overrides,
  }
}

describe('diffItemVersions (C10)', () => {
  it('modifié : valeur non secrète avant/après', () => {
    const diff = diffItemVersions(login({ username: 'ancien-login' }), login({ username: 'nouveau-login' }))
    expect(diff).toContainEqual({
      key: 'username',
      label: 'Identifiant',
      kind: 'modified',
      secret: false,
      before: 'ancien-login',
      after: 'nouveau-login',
    })
  })

  it('ajouté : champ vide dans la version, rempli dans l’élément actuel', () => {
    const diff = diffItemVersions(login({ username: '' }), login({ username: 'rempli' }))
    expect(diff).toContainEqual({
      key: 'username',
      label: 'Identifiant',
      kind: 'added',
      secret: false,
      after: 'rempli',
    })
  })

  it('retiré : champ rempli dans la version, vide dans l’élément actuel', () => {
    const diff = diffItemVersions(login({ notes: 'ancienne note' }), login({ notes: '' }))
    expect(diff).toContainEqual({
      key: 'notes',
      label: 'Notes',
      kind: 'removed',
      secret: false,
      before: 'ancienne note',
    })
  })

  it('secret masqué des deux côtés : mot de passe et TOTP jamais en clair', () => {
    const diff = diffItemVersions(
      login({ password: 'ancien-secret', totp: 'JBSWY3DPEHPK3PXP' }),
      login({ password: 'nouveau-secret', totp: 'JBSWY3DPEHPK3PXQ' }),
    )
    expect(diff).toContainEqual({
      key: 'password',
      label: 'Mot de passe',
      kind: 'modified',
      secret: true,
    })
    expect(diff).toContainEqual({
      key: 'totp',
      label: 'Code TOTP',
      kind: 'modified',
      secret: true,
    })
    const serialized = JSON.stringify(diff)
    expect(serialized).not.toContain('ancien-secret')
    expect(serialized).not.toContain('nouveau-secret')
    expect(serialized).not.toContain('JBSWY3DPEHPK3PXP')
    expect(serialized).not.toContain('JBSWY3DPEHPK3PXQ')
  })

  it('secret ajouté ou retiré : seul l’état compte, aucune valeur', () => {
    const added = diffItemVersions(login({ password: '' }), login({ password: 'neuf' }))
    expect(added).toContainEqual({
      key: 'password',
      label: 'Mot de passe',
      kind: 'added',
      secret: true,
    })
    const removed = diffItemVersions(login({ password: 'ancien' }), login({ password: '' }))
    expect(removed).toContainEqual({
      key: 'password',
      label: 'Mot de passe',
      kind: 'removed',
      secret: true,
    })
    expect(JSON.stringify([...added, ...removed])).not.toContain('neuf')
    expect(JSON.stringify([...added, ...removed])).not.toContain('ancien')
  })

  it('aucune différence = liste vide', () => {
    const item = login({ tags: ['a'], customFields: [] })
    expect(diffItemVersions(item, structuredClone(item))).toEqual([])
  })

  it('pièces jointes comparées par nom et taille, sans contenu', () => {
    const diff = diffItemVersions(
      login({ attachments: [attachment()] }),
      login({
        attachments: [
          attachment({ size: 2048 }),
          attachment({ id: 'att-2', name: 'photo.png', mime: 'image/png', size: 3 }),
        ],
      }),
    )
    expect(diff).toContainEqual({
      key: 'attachment:att-1',
      label: 'Pièces jointes',
      kind: 'modified',
      secret: false,
      before: 'doc.pdf (1 Ko)',
      after: 'doc.pdf (2 Ko)',
    })
    expect(diff).toContainEqual({
      key: 'attachment:att-2',
      label: 'Pièces jointes',
      kind: 'added',
      secret: false,
      after: 'photo.png (3 o)',
    })

    const removed = diffItemVersions(login({ attachments: [attachment()] }), login())
    expect(removed).toContainEqual({
      key: 'attachment:att-1',
      label: 'Pièces jointes',
      kind: 'removed',
      secret: false,
      before: 'doc.pdf (1 Ko)',
    })
  })

  it('champs personnalisés : texte visible, type secret masqué, ajout', () => {
    const previous = login({
      customFields: [
        { id: 'cf-1', label: 'Projet', value: 'avant', type: 'text' },
        { id: 'cf-2', label: 'PIN', value: '1111', type: 'pin' },
      ],
    })
    const current = login({
      customFields: [
        { id: 'cf-1', label: 'Projet', value: 'après', type: 'text' },
        { id: 'cf-2', label: 'PIN', value: '2222', type: 'pin' },
        { id: 'cf-3', label: 'Ville', value: 'Lyon', type: 'text' },
      ],
    })
    const diff = diffItemVersions(previous, current)
    expect(diff).toContainEqual({
      key: 'custom:cf-1',
      label: 'Projet',
      kind: 'modified',
      secret: false,
      before: 'avant',
      after: 'après',
    })
    expect(diff).toContainEqual({
      key: 'custom:cf-2',
      label: 'PIN',
      kind: 'modified',
      secret: true,
    })
    expect(diff).toContainEqual({
      key: 'custom:cf-3',
      label: 'Ville',
      kind: 'added',
      secret: false,
      after: 'Lyon',
    })
    expect(JSON.stringify(diff)).not.toContain('1111')
    expect(JSON.stringify(diff)).not.toContain('2222')
  })

  it('favori modifié : Oui/Non', () => {
    const diff = diffItemVersions(login({ favorite: false }), login({ favorite: true }))
    expect(diff).toContainEqual({
      key: 'favorite',
      label: 'Favori',
      kind: 'modified',
      secret: false,
      before: 'Non',
      after: 'Oui',
      boolean: true,
    })
  })

  it('étiquettes ajoutées et retirées valeur par valeur', () => {
    const diff = diffItemVersions(login({ tags: ['travail', 'perso'] }), login({ tags: ['perso', 'urgent'] }))
    expect(diff).toContainEqual({
      key: 'tag:travail',
      label: 'Étiquettes',
      kind: 'removed',
      secret: false,
      before: 'travail',
    })
    expect(diff).toContainEqual({
      key: 'tag:urgent',
      label: 'Étiquettes',
      kind: 'added',
      secret: false,
      after: 'urgent',
    })
  })

  it('URL : le mot de passe éventuel est masqué, l’hôte reste visible', () => {
    const diff = diffItemVersions(
      login({ urls: ['https://user:motdepasse@exemple.com'] }),
      login({ urls: ['https://exemple.com'] }),
    )
    expect(JSON.stringify(diff)).not.toContain('motdepasse')
    expect(JSON.stringify(diff)).toContain('https://user:••••@exemple.com')
  })
})
