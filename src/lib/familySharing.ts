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

/**
 * Retrait familial guidé (S09, docs/S16-PARTAGE-FAMILIAL.md §2.6, §2.8
 * et §4). Deux intentions distinctes empruntent le même chemin technique
 * existant (révocation par l’administrateur épinglé + rotation de clé du
 * coffre familial, §1.4 de la note) : « appareil perdu » (compromis
 * possible, rotation systématique — arbitrage Q5 validé — puis
 * ré-invitation de la nouvelle identité par les flux QR/fichier S08) et
 * « retirer un membre » (même révocation et rotation, sans ré-invitation).
 * La distinction est l’intention affichée et le pas de ré-invitation ;
 * aucun nouveau protocole. L’administrateur seul exécute le retrait
 * (garde du provider), jamais sur lui-même.
 */
export type FamilyRemovalKind = 'lost-device' | 'remove-member'

/**
 * Les cinq limites de ce que le retrait ne peut pas reprendre (note §2.8,
 * textes repris tels quels, hors formatage Markdown). L’écran de retrait
 * les affiche avant toute confirmation explicite.
 */
export const FAMILY_REVOCATION_LIMITS: readonly string[] = [
  'Les contenus déjà reçus restent lisibles par l’ancien membre : il a l’ancienne clé du coffre et ses copies des éléments, pièces jointes et versions reçus avant la rotation. La rotation protège les écritures futures seulement (`docs/SECURITY.md:2012-2015`).',
  'Ce qui a été lu, copié, photographié ou exporté en clair ne revient pas. Aucune révocation ne les efface sur l’appareil de l’ancien membre.',
  'Les bundles déjà déposés dans le dossier de sync restent importables par les membres restants tant qu’ils y sont ; retirer le fichier du dossier est un geste manuel hors Coffre.',
  'Les métadonnées de famille (`familyLinks`) déjà lues par l’ancien membre (catégories, empreintes) restent connues de lui.',
  'L’identité de partage de l’ancien membre n’est pas « désactivée » chez elle : son fichier personnel continue de s’ouvrir ; seule la clé du coffre familial a changé. Si l’on révoque pour compromission, il faut aussi considérer les secrets familiaux déjà lus comme exposés.',
]

export interface FamilyRemovalGuidance {
  kind: FamilyRemovalKind
  title: string
  intro: string
  confirmLabel: string
  /** Les deux guidages tournent la clé du coffre familial (Q5). */
  rotateKey: boolean
  /** Seul « appareil perdu » propose la ré-invitation du membre (S08). */
  reinviteMember: boolean
}

const FAMILY_REMOVAL_GUIDANCES: Record<FamilyRemovalKind, FamilyRemovalGuidance> = {
  'lost-device': {
    kind: 'lost-device',
    title: 'Appareil perdu',
    intro:
      'L’appareil de ce membre est perdu ou volé. Révoquez son ancienne identité et tournez la clé du coffre familial, puis ré-invitez le membre depuis son nouvel appareil.',
    confirmLabel: 'Révoquer, tourner la clé et préparer la ré-invitation',
    rotateKey: true,
    reinviteMember: true,
  },
  'remove-member': {
    kind: 'remove-member',
    title: 'Retirer un membre',
    intro:
      'Ce membre doit quitter le coffre familial. Révoquez son identité et tournez la clé du coffre familial, sans ré-invitation.',
    confirmLabel: 'Révoquer et tourner la clé',
    rotateKey: true,
    reinviteMember: false,
  },
}

/** Guidage affiché pour un retrait familial (titres traduits par l’UI). */
export function familyRemovalGuidance(
  kind: FamilyRemovalKind,
): FamilyRemovalGuidance {
  return FAMILY_REMOVAL_GUIDANCES[kind]
}
