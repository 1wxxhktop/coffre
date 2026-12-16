import { describe, expect, it } from 'vitest'
import {
  createItemTemplateFromDraft,
  draftFromItemTemplate,
  FACTORY_ITEM_TEMPLATES,
  MAX_ITEM_TEMPLATES,
  removeItemTemplate,
  resolveItemTemplate,
  sanitizeItemTemplates,
} from './itemTemplates'
import { emptyDraft } from './types'

describe('modèles d’éléments locaux (C03)', () => {
  it('migration : aucun réglage = aucun modèle', () => {
    expect(sanitizeItemTemplates(undefined)).toEqual([])
    expect(sanitizeItemTemplates(null)).toEqual([])
    expect(sanitizeItemTemplates('pas un tableau')).toEqual([])
  })

  it('un secret tenté à la sauvegarde n’apparaît jamais dans le modèle', () => {
    const draft = emptyDraft('login', 'v1')
    if (draft.type !== 'login') throw new Error('login attendu')
    draft.title = 'Serveur'
    draft.username = 'ada'
    draft.password = 'M0T-D3-PASSE-SECRET'
    draft.totp = 'otpauth://totp/Coffre:ada?secret=JBSWY3DPEHPK3PXP'
    draft.tags = ['infra']
    draft.notes = 'Squelette : vérifier les sauvegardes.'
    draft.customFields = [
      { id: 'f1', label: 'Hôte', value: 'hote.interne.example', type: 'text' },
      { id: 'f2', label: 'Clé API', value: 'CLE-API-SECRETE', type: 'password' },
      { id: 'f3', label: 'PIN', value: '987654', type: 'pin' },
    ]
    const result = createItemTemplateFromDraft([], 'Modèle serveur', draft, () => 'lt_test')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const serialized = JSON.stringify(result.templates)
    for (const secret of [
      'M0T-D3-PASSE-SECRET',
      'JBSWY3DPEHPK3PXP',
      'CLE-API-SECRETE',
      '987654',
      'hote.interne.example',
      'ada',
    ]) {
      expect(serialized).not.toContain(secret)
    }
    expect(result.template).toMatchObject({
      id: 'lt_test',
      name: 'Modèle serveur',
      type: 'login',
      tags: ['infra'],
      notesSkeleton: 'Squelette : vérifier les sauvegardes.',
    })
    expect(result.template.customFields).toEqual([
      { label: 'Hôte', type: 'text' },
      { label: 'Clé API', type: 'password' },
      { label: 'PIN', type: 'pin' },
    ])
  })

  it('le nettoyage du schéma reconstruit par liste blanche (valeurs, mots de passe et cartes écartés)', () => {
    const cleaned = sanitizeItemTemplates([
      {
        id: 'lt_x',
        name: '  Carte  ' ,
        type: 'card',
        tags: [' perso ', 'perso', ''],
        notesSkeleton: 'note squelette',
        password: 'NE-DOIT-PAS-RESTER',
        number: '4111 1111 1111 1111',
        customFields: [
          { label: 'Code', type: 'pin', value: '1357' },
          { label: '  ', type: 'text', value: 'vide' },
          { label: 'Couleur', type: 'inconnu', value: '#ffffff' },
        ],
      },
      { id: 'lt_bad', name: 'Type invalide', type: 'avion' },
      'pas un objet',
    ])
    expect(cleaned).toHaveLength(1)
    expect(cleaned[0]).toEqual({
      id: 'lt_x',
      name: 'Carte',
      type: 'card',
      tags: ['perso'],
      notesSkeleton: 'note squelette',
      customFields: [
        { label: 'Code', type: 'pin' },
        { label: 'Couleur', type: 'text' },
      ],
    })
    expect(JSON.stringify(cleaned)).not.toContain('NE-DOIT-PAS-RESTER')
    expect(JSON.stringify(cleaned)).not.toContain('4111')
    expect(JSON.stringify(cleaned)).not.toContain('1357')
  })

  it('bornes refusées nommément : nom vide et limite de modèles', () => {
    const draft = emptyDraft('note', 'v1')
    expect(createItemTemplateFromDraft([], '   ', draft)).toEqual({
      ok: false,
      reason: 'invalid-name',
    })
    const full = Array.from({ length: MAX_ITEM_TEMPLATES }, (_, i) => ({
      id: `lt_${i}`,
      name: `Modèle ${i}`,
      type: 'note' as const,
      tags: [],
      customFields: [],
      notesSkeleton: '',
    }))
    expect(createItemTemplateFromDraft(full, 'Un de plus', draft)).toEqual({
      ok: false,
      reason: 'limit',
    })
  })

  it('application : brouillon attendu, sans aucune valeur secrète', () => {
    const [factory] = FACTORY_ITEM_TEMPLATES
    const draft = draftFromItemTemplate(factory, 'v1')
    expect(draft.type).toBe(factory.type)
    expect(draft.vaultId).toBe('v1')
    expect(draft.title).toBe('')
    expect(draft.tags).toEqual(factory.tags)
    expect(draft.notes).toBe(factory.notesSkeleton)
    expect(draft.customFields.map((f) => [f.label, f.type, f.value])).toEqual(
      factory.customFields.map((f) => [f.label, f.type, ''] as const),
    )
    if (draft.type === 'login') expect(draft.password).toBe('')
  })

  it('résolution et suppression par identifiant', () => {
    const draft = emptyDraft('note', 'v1')
    const a = createItemTemplateFromDraft([], 'A', draft, () => 'lt_a')
    const b = createItemTemplateFromDraft([], 'B', draft, () => 'lt_b')
    if (!a.ok || !b.ok) throw new Error('création attendue')
    const models = [...a.templates, ...b.templates]
    expect(resolveItemTemplate(models, 'lt_b')?.name).toBe('B')
    expect(resolveItemTemplate(models, 'inconnu')).toBeNull()
    expect(removeItemTemplate(models, 'lt_a').map((m) => m.id)).toEqual(['lt_b'])
    expect(removeItemTemplate(models, 'inconnu')).toHaveLength(2)
  })

  it('les modèles livrés sont structurels : aucune valeur, types valides', () => {
    expect(FACTORY_ITEM_TEMPLATES.length).toBeGreaterThan(0)
    for (const model of FACTORY_ITEM_TEMPLATES) {
      expect(model.type).not.toBe('passkey')
      expect(model.name.trim()).not.toBe('')
      for (const field of model.customFields) expect(field.label.trim()).not.toBe('')
    }
    expect(sanitizeItemTemplates(FACTORY_ITEM_TEMPLATES)).toEqual(FACTORY_ITEM_TEMPLATES)
  })

  it('refuse un brouillon passkey comme modèle local', () => {
    const draft = emptyDraft('passkey', 'v1')
    expect(createItemTemplateFromDraft([], 'Passkey', draft, () => 'lt_pk')).toEqual({
      ok: false,
      reason: 'unsupported-type',
    })
  })
})
