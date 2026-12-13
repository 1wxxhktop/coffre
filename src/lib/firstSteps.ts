/**
 * Premiers pas de l’accueil (U18) : dérivation pure de l’état des étapes
 * d’après les états réels, et préférence locale « masquer / réafficher ».
 *
 * Aucune donnée d’usage : la préférence vit dans le stockage local du
 * navigateur, comme les autres états d’interface, jamais dans le coffre.
 */

export type FirstStepId = 'importer' | 'extension' | 'recuperation'

export interface FirstStepsInput {
  /** Éléments non supprimés présents dans le coffre. */
  activeItemCount: number
  /** Clé d’appairage du pont natif présente (`loadBridgeKey`). */
  extensionPaired: boolean
  /**
   * Copie gérée de l’extension disponible sur cet appareil
   * (`extensionInstallInfo`) ; `null` tant que la vérification n’a pas abouti.
   */
  extensionAvailable: boolean | null
  /** Runtime mobile (Android/iOS) : pas d’extension navigateur. */
  isMobile: boolean
  /** Dernière sauvegarde réussie (`settings.backupLastSuccessAt`). */
  backupLastSuccessAt: string | null
  /** Phrase de récupération configurée (`file.recovery`). */
  hasRecoveryPhrase: boolean
}

export interface FirstStepState {
  id: FirstStepId
  done: boolean
}

export interface FirstStepsState {
  steps: FirstStepState[]
  doneCount: number
  remainingCount: number
  /** Complet tant que le coffre est vide, réduit dès le premier élément. */
  mode: 'full' | 'reduced'
}

export function deriveFirstSteps(input: FirstStepsInput): FirstStepsState {
  const hasItems = input.activeItemCount > 0
  const steps: FirstStepState[] = [{ id: 'importer', done: hasItems }]
  // Web et mobile : l’étape extension n’existe pas (extension indisponible
  // ou runtime mobile). Tant que la disponibilité est inconnue (`null`),
  // l’étape reste proposée ; elle disparaît si la vérification conclut.
  if (!input.isMobile && input.extensionAvailable !== false) {
    steps.push({ id: 'extension', done: input.extensionPaired })
  }
  steps.push({
    id: 'recuperation',
    done: Boolean(input.backupLastSuccessAt) || input.hasRecoveryPhrase,
  })
  const doneCount = steps.filter((step) => step.done).length
  return {
    steps,
    doneCount,
    remainingCount: steps.length - doneCount,
    mode: hasItems ? 'reduced' : 'full',
  }
}

const HIDDEN_KEY = 'coffre:first-steps:hidden:v1'

export const FIRST_STEPS_VISIBILITY_EVENT = 'coffre:first-steps-visibility'

/** Vrai si l’utilisateur a masqué la carte des premiers pas. */
export function firstStepsHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === '1'
  } catch {
    return false
  }
}

/** Mémorise le masquage (ou le réaffichage) et prévient l’accueil ouvert. */
export function setFirstStepsHidden(hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(HIDDEN_KEY, '1')
    else localStorage.removeItem(HIDDEN_KEY)
  } catch {
    // Le stockage des préférences peut être indisponible (mode privé).
  }
  try {
    window.dispatchEvent(new Event(FIRST_STEPS_VISIBILITY_EVENT))
  } catch {
    // Hors navigateur (tests de la dérivation pure) : rien à prévenir.
  }
}
