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

/**
 * Transitions de catégorie déclarées manuellement par l'administrateur
 * épinglé (S07, docs/S16-PARTAGE-FAMILIAL.md §2.5). Aucune transition
 * automatique : chaque passage produit un nouveau paquet signé.
 * enfant → adolescent (promotion, lecture → écriture),
 * adolescent → enfant (rétrogradation, écriture → lecture),
 * adolescent → adulte (déclaration, rôle inchangé),
 * adulte → enfant (rétrogradation, écriture → lecture).
 */
const FAMILY_CATEGORY_TRANSITIONS: Record<FamilyCategory, readonly FamilyCategory[]> = {
  enfant: ['adolescent'],
  adolescent: ['enfant', 'adulte'],
  adulte: ['enfant'],
}

export function canTransitionFamilyCategory(
  from: FamilyCategory,
  to: FamilyCategory,
): boolean {
  return FAMILY_CATEGORY_TRANSITIONS[from].includes(to)
}

/**
 * Applique un changement de catégorie déclaré à un lien existant et rend
 * la nouvelle liste. Lève une erreur si le lien est absent, si le parent
 * déclaré n'est pas l'administrateur épinglé passé en paramètre, si la
 * catégorie est inchangée ou si la transition n'est pas prévue ci-dessus.
 * La cohérence catégorie/rôle signé est revérifiée par la couche coffre
 * à l'écriture des métadonnées et au rescellement des membres.
 */
export function applyFamilyCategoryChange(
  links: FamilyLink[],
  adminFingerprint: string,
  childFingerprint: string,
  category: FamilyCategory,
  createdAt: string,
): FamilyLink[] {
  const index = links.findIndex(
    (link) => link.childFingerprint === childFingerprint,
  )
  if (index < 0) throw new Error('Aucun lien familial pour ce membre.')
  const current = links[index]!
  if (current.parentFingerprint !== adminFingerprint) {
    throw new Error(
      'Seul l’administrateur épinglé peut changer la catégorie familiale.',
    )
  }
  if (current.category === category) {
    throw new Error('Ce membre est déjà déclaré dans cette catégorie.')
  }
  if (!canTransitionFamilyCategory(current.category, category)) {
    throw new Error(
      'Transition familiale impossible : passez d’abord par la catégorie adolescente.',
    )
  }
  return links.map((link, position) =>
    position === index
      ? {
          parentFingerprint: adminFingerprint,
          childFingerprint,
          category,
          createdAt,
        }
      : link,
  )
}
