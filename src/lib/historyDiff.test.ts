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
      key: 'attachment-modify-0',
      label: 'Pièces jointes',
      kind: 'modified',
      secret: false,
      before: 'doc.pdf (1 Ko)',
      after: 'doc.pdf (2 Ko)',
    })
    expect(diff).toContainEqual({
      key: 'attachment-add-1',
      label: 'Pièces jointes',
      kind: 'added',
      secret: false,
      after: 'photo.png (3 o)',
    })
    // Clés stables par index : aucun id de pièce jointe sérialisé.
    const serialized = JSON.stringify(diff)
    expect(serialized).not.toContain('att-1')
    expect(serialized).not.toContain('att-2')

    const removed = diffItemVersions(login({ attachments: [attachment()] }), login())
    expect(removed).toContainEqual({
      key: 'attachment-remove-0',
      label: 'Pièces jointes',
      kind: 'removed',
      secret: false,
      before: 'doc.pdf (1 Ko)',
    })
    expect(JSON.stringify(removed)).not.toContain('att-1')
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

  it('C02 : la couleur se compare et s’affiche en hex dans le diff', () => {
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'Teinte', value: '#12ab34', type: 'color' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'Teinte', value: '#ff8800', type: 'color' }] }),
    )
    expect(diff).toContainEqual({
      key: 'custom:cf-1',
      label: 'Teinte',
      kind: 'modified',
      secret: false,
      before: '#12ab34',
      after: '#ff8800',
    })
  })

  it('C02 : une référence se compare par présence, jamais d’uuid dans le diff', () => {
    const cibleA = '11111111-2222-3333-4444-555555555555'
    const cibleB = '66666666-7777-8888-9999-000000000000'
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'Compte lié', value: cibleA, type: 'reference' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'Compte lié', value: cibleB, type: 'reference' }] }),
    )
    expect(diff).toContainEqual({ key: 'custom:cf-1', label: 'Compte lié', kind: 'modified', secret: true })
    const serialized = JSON.stringify(diff)
    expect(serialized).not.toContain(cibleA)
    expect(serialized).not.toContain(cibleB)
    const added = diffItemVersions(
      login({ customFields: [] }),
      login({ customFields: [{ id: 'cf-2', label: 'Compte lié', value: cibleA, type: 'reference' }] }),
    )
    expect(added).toContainEqual({ key: 'custom:cf-2', label: 'Compte lié', kind: 'added', secret: true })
    expect(JSON.stringify(added)).not.toContain(cibleA)
  })

  it('C02 : un fichier se compare par présence, jamais d’id de pièce jointe dans le diff', () => {
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'Justificatif', value: 'att_avant', type: 'file' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'Justificatif', value: 'att_apres', type: 'file' }] }),
    )
    expect(diff).toContainEqual({ key: 'custom:cf-1', label: 'Justificatif', kind: 'modified', secret: true })
    const serialized = JSON.stringify(diff)
    expect(serialized).not.toContain('att_avant')
    expect(serialized).not.toContain('att_apres')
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
      key: 'tag-remove-0',
      label: 'Étiquettes',
      kind: 'removed',
      secret: false,
      before: 'travail',
    })
    expect(diff).toContainEqual({
      key: 'tag-add-1',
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

  it('champ personnalisé texte au libellé sensible : valeur masquée (token, API key, accessKey, recoveryCode)', () => {
    for (const label of ['token', 'API key', 'accessKey', 'recoveryCode']) {
      const diff = diffItemVersions(
        login({ customFields: [{ id: 'cf-1', label, value: 'avant-secret-val', type: 'text' }] }),
        login({ customFields: [{ id: 'cf-1', label, value: 'apres-secret-val', type: 'text' }] }),
      )
      expect(diff).toContainEqual({ key: 'custom:cf-1', label, kind: 'modified', secret: true })
      expect(JSON.stringify(diff)).not.toContain('avant-secret-val')
      expect(JSON.stringify(diff)).not.toContain('apres-secret-val')
    }
    const added = diffItemVersions(
      login({ customFields: [] }),
      login({ customFields: [{ id: 'cf-9', label: 'token', value: 'ajoute-secret', type: 'text' }] }),
    )
    expect(added).toContainEqual({ key: 'custom:cf-9', label: 'token', kind: 'added', secret: true })
    const removed = diffItemVersions(
      login({ customFields: [{ id: 'cf-9', label: 'recoveryCode', value: 'retire-secret', type: 'text' }] }),
      login({ customFields: [] }),
    )
    expect(removed).toContainEqual({ key: 'custom:cf-9', label: 'recoveryCode', kind: 'removed', secret: true })
    expect(JSON.stringify([...added, ...removed])).not.toContain('ajoute-secret')
    expect(JSON.stringify([...added, ...removed])).not.toContain('retire-secret')
  })

  it('champs inconnus : nom sensible masqué, non scalaire jamais sérialisé, scalaire non sensible affiché', () => {
    const sensitive = diffItemVersions(
      login({ accessKey: 'avant-access', recoveryCode: 'avant-recovery' }),
      login({ accessKey: 'apres-access', recoveryCode: 'apres-recovery' }),
    )
    expect(sensitive).toContainEqual({ key: 'accessKey', label: 'accessKey', kind: 'modified', secret: true })
    expect(sensitive).toContainEqual({ key: 'recoveryCode', label: 'recoveryCode', kind: 'modified', secret: true })
    expect(JSON.stringify(sensitive)).not.toContain('avant-access')
    expect(JSON.stringify(sensitive)).not.toContain('apres-access')
    expect(JSON.stringify(sensitive)).not.toContain('avant-recovery')
    expect(JSON.stringify(sensitive)).not.toContain('apres-recovery')

    const nested = diffItemVersions(
      login({ data: { inner: 'SECRET-DATA-1' } }),
      login({ data: { inner: 'SECRET-DATA-2' } }),
    )
    expect(nested).toContainEqual({ key: 'data', label: 'data', kind: 'modified', secret: true })
    expect(JSON.stringify(nested)).not.toContain('SECRET-DATA-1')
    expect(JSON.stringify(nested)).not.toContain('SECRET-DATA-2')
    expect(JSON.stringify(nested)).not.toContain('inner')

    const arrayValued = diffItemVersions(
      login({ data: ['SECRET-ARRAY'] }),
      login({ data: ['SECRET-ARRAY-2'] }),
    )
    expect(JSON.stringify(arrayValued)).not.toContain('SECRET-ARRAY')
    expect(arrayValued).toContainEqual({ key: 'data', label: 'data', kind: 'modified', secret: true })

    const visible = diffItemVersions(login({ resumeInterne: 'avant' }), login({ resumeInterne: 'apres' }))
    expect(visible).toContainEqual({ key: 'resumeInterne', label: 'resumeInterne', kind: 'modified', secret: false, before: 'avant', after: 'apres' })
  })

  it('URL : paramètres de query sensibles masqués, noms et paramètres publics conservés', () => {
    const diff = diffItemVersions(
      login({ urls: ['https://exemple.com/?token=SECRETQ&lang=fr&api_key=KEYSECRET&access_token=ATSECRET&password=PWDSECRET&secret=SECSECRET'] }),
      login({ urls: ['https://exemple.com/autre'] }),
    )
    const serialized = JSON.stringify(diff)
    expect(serialized).not.toContain('SECRETQ')
    expect(serialized).not.toContain('KEYSECRET')
    expect(serialized).not.toContain('ATSECRET')
    expect(serialized).not.toContain('PWDSECRET')
    expect(serialized).not.toContain('SECSECRET')
    expect(serialized).toContain('?token=••••')
    expect(serialized).toContain('api_key=••••')
    expect(serialized).toContain('access_token=••••')
    expect(serialized).toContain('lang=fr')
  })

  it('étiquettes : clé par index stable sans la valeur, URL à identifiants masquée', () => {
    const diff = diffItemVersions(
      login({ tags: ['https://user:TAGSECRET@exemple.com'] }),
      login({ tags: ['autre'] }),
    )
    expect(diff).toContainEqual({ key: 'tag-remove-0', label: 'Étiquettes', kind: 'removed', secret: false, before: 'https://user:••••@exemple.com' })
    expect(diff).toContainEqual({ key: 'tag-add-0', label: 'Étiquettes', kind: 'added', secret: false, after: 'autre' })
    expect(JSON.stringify(diff)).not.toContain('TAGSECRET')
    expect(diff.find((e) => e.kind === 'removed')?.key).not.toContain('TAGSECRET')
  })

  it('libellés : identifiants d’URL masqués dans le libellé de champ personnalisé et le nom inconnu', () => {
    const custom = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'https://user:LABELSECRET@exemple.com', value: 'avant', type: 'text' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'https://user:LABELSECRET@exemple.com', value: 'apres', type: 'text' }] }),
    )
    expect(JSON.stringify(custom)).not.toContain('LABELSECRET')
    expect(custom[0]?.label).toBe('https://user:••••@exemple.com')

    const unknown = diffItemVersions(
      login({ 'https://user:UNSECRET@exemple.com': 'avant' }),
      login({ 'https://user:UNSECRET@exemple.com': 'apres' }),
    )
    expect(JSON.stringify(unknown)).not.toContain('UNSECRET')
    expect(unknown[0]?.label).toBe('https://user:••••@exemple.com')
  })

  it('renommage seul d’un champ personnalisé : entrée libellé, aucune entrée de valeur', () => {
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'Projet', value: 'meme', type: 'text' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'Travail', value: 'meme', type: 'text' }] }),
    )
    expect(diff.length).toBeGreaterThan(0)
    expect(diff).toContainEqual({ key: 'custom:cf-1:label', label: 'Travail — libellé du champ', kind: 'modified', secret: false, before: 'Projet', after: 'Travail' })
    expect(diff.some((e) => e.key === 'custom:cf-1')).toBe(false)
  })

  it('type seul modifié (text → password, valeur égale) : entrée type, valeur absente du diff', () => {
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'Accès', value: 'valeur-inchangee-xyz', type: 'text' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'Accès', value: 'valeur-inchangee-xyz', type: 'password' }] }),
    )
    expect(diff.length).toBeGreaterThan(0)
    expect(diff).toContainEqual({ key: 'custom:cf-1:type', label: 'Accès — type du champ', kind: 'modified', secret: false, before: 'Texte', after: 'Mot de passe' })
    expect(JSON.stringify(diff)).not.toContain('valeur-inchangee-xyz')
  })

  it('renommage vers un libellé sensible : la valeur modifiée est aussi masquée', () => {
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'Projet', value: 'avant-secret-val', type: 'text' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'token', value: 'apres-secret-val', type: 'text' }] }),
    )
    expect(diff).toContainEqual({ key: 'custom:cf-1', label: 'token', kind: 'modified', secret: true })
    expect(diff).toContainEqual({ key: 'custom:cf-1:label', label: 'token — libellé du champ', kind: 'modified', secret: false, before: 'Projet', after: 'token' })
    expect(JSON.stringify(diff)).not.toContain('avant-secret-val')
    expect(JSON.stringify(diff)).not.toContain('apres-secret-val')
  })

  it('échéance d’un champ secret : même drapeau secret, dates absentes', () => {
    const diff = diffItemVersions(
      login({ customFields: [{ id: 'cf-1', label: 'PIN', value: '1111', type: 'pin', expiresAt: '2030-01-01' }] }),
      login({ customFields: [{ id: 'cf-1', label: 'PIN', value: '1111', type: 'pin', expiresAt: '2031-01-01' }] }),
    )
    expect(diff).toContainEqual({ key: 'custom:cf-1:expiresAt', label: 'PIN — échéance', kind: 'modified', secret: true })
    expect(JSON.stringify(diff)).not.toContain('2030-01-01')
    expect(JSON.stringify(diff)).not.toContain('2031-01-01')
  })

  it('multiensembles : doublon retiré visible, réordonnancement sans effet (étiquettes et URL)', () => {
    const dupTags = diffItemVersions(login({ tags: ['a', 'a'] }), login({ tags: ['a'] }))
    expect(dupTags).toContainEqual({ key: 'tag-remove-1', label: 'Étiquettes', kind: 'removed', secret: false, before: 'a' })
    expect(diffItemVersions(login({ tags: ['a', 'b'] }), login({ tags: ['b', 'a'] }))).toEqual([])

    const dupUrls = diffItemVersions(
      login({ urls: ['https://exemple.com', 'https://exemple.com'] }),
      login({ urls: ['https://exemple.com'] }),
    )
    expect(dupUrls).toContainEqual({ key: 'url-removed-1', label: 'Adresses (sites)', kind: 'removed', secret: false, before: 'https://exemple.com' })
    expect(diffItemVersions(login({ urls: ['https://a.example', 'https://b.example'] }), login({ urls: ['https://b.example', 'https://a.example'] }))).toEqual([])
  })

  it('métadonnées techniques exclues : syncConflict, pinnedAt, deletedAt ne produisent aucun diff', () => {
    const diff = diffItemVersions(
      login({ syncConflict: { rev: '1' }, pinnedAt: '2026-01-01T00:00:00.000Z', deletedAt: '2026-01-02T00:00:00.000Z' }),
      login({ syncConflict: { rev: '2' }, pinnedAt: '2026-02-01T00:00:00.000Z', deletedAt: null }),
    )
    expect(diff).toEqual([])
  })
})
