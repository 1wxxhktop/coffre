import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../state/I18nProvider'
import { cx } from '../lib/cx'

/**
 * U25 : délai de masquage automatique du mode lecture.
 *
 * Constat : la révélation existante (œil de la fiche, dans ItemDialog)
 * n’a aucun timer de masquage — le secret reste affiché jusqu’à fermeture.
 * Le délai est fourni par le parent depuis le réglage d’effacement du
 * presse-papiers quand il est différent de 0 ; à défaut, ce délai par
 * défaut de 30 s s’applique, sans nouveau réglage.
 */
export const READING_MODE_AUTO_HIDE_MS = 30_000

export type ReadingCharKind = 'letter' | 'digit' | 'symbol'

/** Classe un caractère du mot de passe pour l’affichage en lecture. */
export function classifyReadingChar(char: string): ReadingCharKind {
  const first = [...char][0] ?? ''
  if (/^\p{L}$/u.test(first)) return 'letter'
  if (/^\p{Nd}$/u.test(first)) return 'digit'
  return 'symbol'
}

/**
 * Découpe la valeur en lecture : une tuile par grapheme (lettre combinée,
 * emoji composé…), jamais par point de code isolé ; repli sur l’itération
 * par points de code si Intl.Segmenter est indisponible.
 */
export function splitReadingChars(value: string): string[] {
  type SegmenterCtor = new (
    locale?: string,
    options?: { granularity: string },
  ) => { segment: (input: string) => Iterable<{ segment: string }> }
  const Segmenter = (
    Intl as unknown as { Segmenter?: SegmenterCtor }
  ).Segmenter
  if (typeof Segmenter === 'function') {
    return [
      ...new Segmenter(undefined, { granularity: 'grapheme' }).segment(value),
    ].map((part) => part.segment)
  }
  return [...value]
}

/**
 * Signe non chromatique associé à chaque classe, affiché sous le caractère :
 * lettre = aucun signe ajouté, chiffre = point « • » (et soulignement),
 * symbole = marqueur « ▢ » (et encadrement). La distinction ne repose
 * donc jamais sur la couleur seule.
 */
export function readingCharSign(kind: ReadingCharKind): string {
  if (kind === 'digit') return '•'
  if (kind === 'symbol') return '▢'
  return ''
}

interface PasswordReadingModeProps {
  value: string
  onClose: () => void
  /** Délai avant masquage automatique ; 0 ou négatif = pas de délai. */
  autoHideMs?: number
  /** Vrai quand le coffre est verrouillé : fermeture immédiate. */
  locked?: boolean
}

/**
 * Mode lecture d’un mot de passe, pour recopier sans erreur sur un autre
 * appareil : chaque caractère (grapheme) est affiché une fois, en grand et numéroté.
 *
 * Accessibilité : les tuiles sont en aria-hidden — un lecteur d’écran qui
 * épellerait caractère par caractère serait pénible et risquerait de
 * confondre la numérotation avec le secret. Le conteneur porte un libellé
 * de synthèse (nombre de caractères et de chaque classe, sans jamais le
 * mot de passe lui-même), le bouton de fermeture prend le focus à
 * l’ouverture et Échap ferme. La lecture du secret par un lecteur d’écran
 * reste possible par la révélation ordinaire et la copie, inchangées.
 *
 * Aucun fragment du secret ne subsiste dans le DOM quand le composant
 * n’est pas rendu : le parent le démonte à la fermeture.
 */
export function PasswordReadingMode({
  value,
  onClose,
  autoHideMs = READING_MODE_AUTO_HIDE_MS,
  locked = false,
}: PasswordReadingModeProps) {
  const { tt } = useI18n()
  const closeRef = useRef(onClose)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  // Masquage automatique au délai demandé.
  useEffect(() => {
    if (!value || autoHideMs <= 0) return
    const timer = window.setTimeout(() => closeRef.current(), autoHideMs)
    return () => window.clearTimeout(timer)
  }, [value, autoHideMs])

  // Verrouillage du coffre : fermeture immédiate, sans attendre le délai.
  useEffect(() => {
    if (locked) closeRef.current()
  }, [locked])

  // Échap ferme la lecture seule (capture : avant la modale parente).
  useEffect(() => {
    if (!value) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Une modale ouverte par-dessus la fiche (Réglages, générateur…)
      // garde son Échap : seule la lecture au premier plan se ferme ici.
      const dialogs = document.querySelectorAll('[role="dialog"]')
      const topDialog = dialogs[dialogs.length - 1]
      if (
        topDialog &&
        sectionRef.current &&
        !topDialog.contains(sectionRef.current)
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      closeRef.current()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [value])

  // Focus à l’ouverture sur le bouton de fermeture ; retour au déclencheur
  // à la fermeture, quand il est encore focalisable.
  useEffect(() => {
    if (!value) return
    returnFocusRef.current = document.activeElement as HTMLElement | null
    closeButtonRef.current?.focus({ preventScroll: true })
    return () => {
      const target = returnFocusRef.current
      if (target && document.contains(target) && !target.hasAttribute('disabled')) {
        target.focus({ preventScroll: true })
      }
    }
  }, [value])

  if (!value) return null

  const chars = splitReadingChars(value)
  const counts: Record<ReadingCharKind, number> = {
    letter: 0,
    digit: 0,
    symbol: 0,
  }
  for (const char of chars) counts[classifyReadingChar(char)] += 1

  const summary = tt(
    'Mode lecture du mot de passe : {count} caractères, {letters} lettres, {digits} chiffres, {symbols} symboles.',
  )
    .replace('{count}', String(chars.length))
    .replace('{letters}', String(counts.letter))
    .replace('{digits}', String(counts.digit))
    .replace('{symbols}', String(counts.symbol))
  const autoHideSeconds = Math.round(autoHideMs / 1000)
  const autoHideHint =
    autoHideSeconds > 0
      ? ' ' +
        tt('Masquage automatique dans {seconds} s.').replace(
          '{seconds}',
          String(autoHideSeconds),
        )
      : ''

  return (
    <section ref={sectionRef} className="pw-reading" aria-label={summary}>
      <div className="pw-reading__head">
        <p className="pw-reading__title">
          {tt('Lire le mot de passe en grand, caractère par caractère')}
        </p>
        <button
          ref={closeButtonRef}
          type="button"
          className="button button--secondary button--sm"
          onClick={() => closeRef.current()}
          aria-label={tt('Fermer la lecture du mot de passe')}
        >
          <X size={15} aria-hidden="true" />
          {tt('Fermer la lecture')}
        </button>
      </div>
      <div className="pw-reading__tiles" aria-hidden="true">
        {chars.map((char, index) => {
          const kind = classifyReadingChar(char)
          return (
            <span
              key={index}
              className={cx('pw-reading__tile', 'pw-reading__tile--' + kind)}
              data-char={char}
              data-char-kind={kind}
            >
              <span className="pw-reading__index">{index + 1}</span>
              <span className="pw-reading__char">
                {char === ' ' ? '␣' : char}
              </span>
              <span className="pw-reading__sign">{readingCharSign(kind)}</span>
            </span>
          )
        })}
      </div>
      <p className="pw-reading__legend">
        {tt(
          'Lettres en clair ; chiffres soulignés, avec un point en dessous ; symboles encadrés.',
        )}
        {autoHideHint}
      </p>
    </section>
  )
}