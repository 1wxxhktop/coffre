/**
 * Modèles d’éléments locaux réutilisables (C03).
 *
 * Un modèle décrit la **structure** d’un nouvel élément : type, étiquettes,
 * définitions de champs personnalisés (libellé + type) et squelette textuel
 * de note. Il ne contient **aucune valeur** : ni mot de passe, ni TOTP, ni
 * numéro de carte, ni valeur de champ (secrète ou non). Cette garantie est
 * par construction : la création depuis un brouillon et le nettoyage du
 * schéma reconstruisent l’objet par liste blanche, champ par champ, sans
 * jamais recopier de valeur lue ailleurs.
 *
 * Les modèles vivent dans les réglages applicatifs locaux de l’appareil
 * (settings.ts, comme les modèles par site C12), jamais dans le format
 * .coffre : ils n’y sont ni écrits ni synchronisés. L’élément créé depuis
 * un modèle est un élément normal du coffre courant (y compris partagé en
 * écriture). Ce module est pur : il ne lit ni n’écrit aucun stockage.
 */

import { randomId } from './crypto'
import {
  emptyDraft,
  isCustomFieldType,
  isItemType,
  MAX_CUSTOM_FIELDS,
  type CustomFieldType,
  type ItemDraft,
  type ItemType,
} from './types'

/** Nombre maximal de modèles d’utilisateur conservés localement. */
export const MAX_ITEM_TEMPLATES = 100
export const MAX_ITEM_TEMPLATE_NAME_LENGTH = 80
export const MAX_ITEM_TEMPLATE_TAGS = 20
export const MAX_ITEM_TEMPLATE_TAG_LENGTH = 40
export const MAX_ITEM_TEMPLATE_NOTES_LENGTH = 4000

/** Définition d’un champ personnalisé d’un modèle : libellé et type, sans valeur. */
export interface LocalItemTemplateField {
  label: string
  type: CustomFieldType
}

/** Modèle local d’élément : structure seule, aucune valeur. */
export interface LocalItemTemplate {
  id: string
  name: string
  type: ItemType
  tags: string[]
  customFields: LocalItemTemplateField[]
  notesSkeleton: string
}

export type CreateItemTemplateResult =
  | { ok: true; template: LocalItemTemplate; templates: LocalItemTemplate[] }
  | { ok: false; reason: 'invalid-name' | 'limit' | 'unsupported-type' }

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const tag = entry.trim().slice(0, MAX_ITEM_TEMPLATE_TAG_LENGTH)
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    tags.push(tag)
    if (tags.length >= MAX_ITEM_TEMPLATE_TAGS) break
  }
  return tags
}

function cleanFields(value: unknown): LocalItemTemplateField[] {
  if (!Array.isArray(value)) return []
  const fields: LocalItemTemplateField[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const source = entry as { label?: unknown; type?: unknown }
    if (typeof source.label !== 'string') continue
    const label = source.label.trim().slice(0, 80)
    if (!label) continue
    fields.push({
      label,
      type: isCustomFieldType(source.type) ? source.type : 'text',
    })
    if (fields.length >= MAX_CUSTOM_FIELDS) break
  }
  return fields
}

function cleanNotes(value: unknown): string {
  return typeof value === 'string'
    ? value.slice(0, MAX_ITEM_TEMPLATE_NOTES_LENGTH)
    : ''
}

export function sanitizeItemTemplate(value: unknown): LocalItemTemplate | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string' || !source.id.trim() || source.id.length > 80) {
    return null
  }
  if (typeof source.name !== 'string') return null
  const name = source.name.trim().slice(0, MAX_ITEM_TEMPLATE_NAME_LENGTH)
  if (!name || !isItemType(source.type)) return null
  return {
    id: source.id,
    name,
    type: source.type,
    tags: cleanTags(source.tags),
    customFields: cleanFields(source.customFields),
    notesSkeleton: cleanNotes(source.notesSkeleton),
  }
}

/**
 * Relit la liste des modèles : absent ou illisible = aucun modèle
 * (migration), entrées invalides écartées, déduplication par identifiant
 * (la dernière entrée gagne), bornée au maximum conservé.
 */
export function sanitizeItemTemplates(value: unknown): LocalItemTemplate[] {
  if (!Array.isArray(value)) return []
  const byId = new Map<string, LocalItemTemplate>()
  for (const entry of value) {
    const model = sanitizeItemTemplate(entry)
    if (model) byId.set(model.id, model)
  }
  return [...byId.values()].slice(0, MAX_ITEM_TEMPLATES)
}

/**
 * Enregistre la structure du brouillon courant comme modèle. Seuls le type,
 * les étiquettes, les définitions de champs (libellé + type) et le texte de
 * note sont lus ; aucune autre propriété du brouillon n’est recopiée.
 * Refus nommés : nom vide ou invalide, limite de modèles atteinte.
 */
export function createItemTemplateFromDraft(
  models: readonly LocalItemTemplate[],
  name: string,
  draft: ItemDraft,
  makeId: () => string = () => randomId('lt'),
): CreateItemTemplateResult {
  const cleanName = name.trim().slice(0, MAX_ITEM_TEMPLATE_NAME_LENGTH)
  if (!cleanName) return { ok: false, reason: 'invalid-name' }
  if (draft.type === 'passkey') return { ok: false, reason: 'unsupported-type' }
  const current = sanitizeItemTemplates(models)
  if (current.length >= MAX_ITEM_TEMPLATES) return { ok: false, reason: 'limit' }
  const template: LocalItemTemplate = {
    id: makeId(),
    name: cleanName,
    type: draft.type,
    tags: cleanTags(draft.tags),
    customFields: cleanFields(draft.customFields),
    notesSkeleton: cleanNotes(draft.notes),
  }
  return { ok: true, template, templates: [...current, template] }
}

/** Modèle applicable par identifiant, s’il existe. */
export function resolveItemTemplate(
  models: readonly LocalItemTemplate[],
  id: string,
): LocalItemTemplate | null {
  return models.find((model) => model.id === id) ?? null
}

/** Retire le modèle d’identifiant donné ; inconnu = inchangé. */
export function removeItemTemplate(
  models: readonly LocalItemTemplate[],
  id: string,
): LocalItemTemplate[] {
  return sanitizeItemTemplates(models).filter((model) => model.id !== id)
}

/**
 * Brouillon pré-rempli depuis un modèle : structure seule, toutes les
 * valeurs vides (identifiants de champs neufs), titre vide à saisir.
 */
export function draftFromItemTemplate(
  template: LocalItemTemplate,
  vaultId: string,
): ItemDraft {
  const clean =
    sanitizeItemTemplate(template) ??
    ({
      id: template.id,
      name: 'Modèle',
      type: isItemType(template.type) ? template.type : 'login',
      tags: [],
      customFields: [],
      notesSkeleton: '',
    } satisfies LocalItemTemplate)
  return {
    ...emptyDraft(clean.type, vaultId),
    tags: [...clean.tags],
    notes: clean.notesSkeleton,
    customFields: clean.customFields.map((field) => ({
      id: randomId('f'),
      label: field.label,
      value: '',
      type: field.type,
      expiresAt: '',
    })),
  }
}

/**
 * Modèles livrés avec l’application. Aucune valeur : uniquement des
 * structures sobres, proposées dans le dialogue de création (paresseux),
 * jamais sur le premier écran.
 */
export const FACTORY_ITEM_TEMPLATES: readonly LocalItemTemplate[] = [
  {
    id: 'factory-note-reunion',
    name: 'Note de réunion',
    type: 'note',
    tags: ['réunion'],
    customFields: [
      { label: 'Participants', type: 'text' },
      { label: 'Date', type: 'date' },
    ],
    notesSkeleton: 'Participants :\nOrdre du jour :\nDécisions :\nSuivis :',
  },
  {
    id: 'factory-compte-developpement',
    name: 'Compte de développement',
    type: 'login',
    tags: ['développement'],
    customFields: [{ label: 'Environnement', type: 'text' }],
    notesSkeleton: '',
  },
  {
    id: 'factory-abonnement-logiciel',
    name: 'Abonnement logiciel',
    type: 'software-license',
    tags: ['abonnement'],
    customFields: [
      { label: 'Période', type: 'text' },
      { label: 'Prochain renouvellement', type: 'date' },
    ],
    notesSkeleton: 'Période :\nRenouvellement :',
  },
]
