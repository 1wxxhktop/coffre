/**
 * Liens familiaux déclaratifs (S06, tranche 1 de l’option A de
 * docs/S16-PARTAGE-FAMILIAL.md §4).
 *
 * Un lien relie l’administrateur épinglé d’un coffre familial à l’empreinte
 * de partage d’un enfant déclaré, avec une catégorie manuelle. Aucune date
 * de naissance, aucune transition automatique, aucun droit nouveau : la
 * catégorie ne sert qu’à l’affichage et au guidage. Les permissions restent
 * le rôle `read`/`write` signé dans le paquet de partage v1 — la déclaration
 * exige la correspondance catégorie/rôle (enfant ⇒ lecture seule,
 * adolescent/adulte ⇒ écriture, voir `familyCategoryRole`), revérifiée par
 * la couche de déclaration. Réserve du client honnête : un membre en
 * écriture doté d’un client modifié peut resceller de faux liens sous la
 * clé du coffre — affichage seulement, jamais les permissions.
 */
import type { ShareRole } from './sharing'

export type FamilyCategory = 'enfant' | 'adolescent' | 'adulte'

export interface FamilyLink {
  /** Administrateur épinglé qui déclare le lien (unique en v1). */
  parentFingerprint: string
  /** Empreinte de partage de l’enfant déclaré. */
  childFingerprint: string
  category: FamilyCategory
  /** Date ISO de la déclaration par l’administrateur. */
  createdAt: string
}

const FAMILY_CATEGORIES: readonly FamilyCategory[] = [
  'enfant',
  'adolescent',
  'adulte',
]

export function isFamilyCategory(value: unknown): value is FamilyCategory {
  return (
    typeof value === 'string' &&
    (FAMILY_CATEGORIES as readonly string[]).includes(value)
  )
}

/** Rôle signé correspondant à une catégorie déclarative. */
export function familyCategoryRole(category: FamilyCategory): ShareRole {
  return category === 'enfant' ? 'read' : 'write'
}

/**
 * Valide la forme d’une liste de liens lue dans les métadonnées scellées du
 * coffre. Les entrées invalides sont ignorées (même discipline que la liste
 * des membres) ; un doublon parent/enfant garde la première entrée.
 */
export function parseFamilyLinks(value: unknown): FamilyLink[] {
  if (!Array.isArray(value)) return []
  const links: FamilyLink[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const { parentFingerprint, childFingerprint, category, createdAt } = record
    if (
      typeof parentFingerprint !== 'string' ||
      parentFingerprint.length === 0 ||
      typeof childFingerprint !== 'string' ||
      childFingerprint.length === 0 ||
      !isFamilyCategory(category) ||
      typeof createdAt !== 'string' ||
      Number.isNaN(Date.parse(createdAt))
    ) {
      continue
    }
    const key = `${parentFingerprint}|${childFingerprint}`
    if (seen.has(key)) continue
    seen.add(key)
    links.push({ parentFingerprint, childFingerprint, category, createdAt })
  }
  return links
}
