/**
 * U25 : découpe d’une valeur à afficher caractère par caractère.
 * Une tuile par grapheme (lettre combinée, emoji composé…), jamais par
 * point de code isolé ; repli sur l’itération par points de code si
 * Intl.Segmenter est indisponible.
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
