/**
 * Fenêtrage manuel de la liste des éléments (U27).
 *
 * Seules les entrées autour de la zone visible sont rendues dans le DOM ;
 * deux espaceurs remplacent les entrées hors fenêtre pour conserver la
 * hauteur totale et la position de défilement. Les hauteurs sont estimées
 * (56,5 px mesurés pour une ligne sur une ligne, 26 px pour un en-tête) et
 * remplacées par la hauteur réelle de chaque entrée dès qu’elle a été
 * rendue une fois : la fenêtre se recalcule alors sur des valeurs mesurées.
 * Aucune dépendance externe.
 */

/** Écart vertical entre deux entrées (gap flex de la liste). */
export const LIST_ENTRY_GAP = 2
/** Ligne sur une ligne, mesurée dans Chromium (icône 34 px + remplissage). */
export const LIST_ROW_HEIGHT_ESTIMATE = 56.5
/** En-tête de date : remplissage et une ligne de texte. */
export const LIST_HEADER_HEIGHT_ESTIMATE = 26
/** Marge rendue au-dessus et au-dessous de la zone visible, en pixels. */
export const LIST_OVERSCAN_PX = 600

/**
 * Hauteur mesurée d’une entrée rendue, avec la signature de son contenu
 * au moment de la mesure (titre courant pour une ligne). Si la signature
 * a changé depuis (titre renommé, passé sur deux lignes…), la hauteur
 * mesurée est périmée et l’estimation prend le relais jusqu’à une
 * nouvelle mesure.
 */
export interface MeasuredEntryHeight {
  height: number
  signature: string
}

export function resolveMeasuredHeight(
  measured: ReadonlyMap<string, MeasuredEntryHeight>,
  key: string,
  signature: string,
  estimate: number,
): number {
  const known = measured.get(key)
  return known && known.signature === signature ? known.height : estimate
}

export interface ListWindowRange {
  /** Indice de la première entrée rendue (inclus). */
  startIndex: number
  /** Indice après la dernière entrée rendue (exclu). */
  endIndex: number
  /** Hauteur de l’espaceur avant la fenêtre. */
  topSpacer: number
  /** Hauteur de l’espaceur après la fenêtre. */
  bottomSpacer: number
  /** Hauteur totale de la liste complète. */
  totalHeight: number
}

/**
 * Offsets des entrées : offsets[i] est la distance du haut de l’entrée i
 * au haut de la liste. Le dernier élément vaut la hauteur totale plus un
 * écart (celui qui suivrait la dernière entrée).
 */
export function prefixOffsets(
  heights: readonly number[],
  gap: number = LIST_ENTRY_GAP,
): number[] {
  const offsets = new Array<number>(heights.length + 1)
  offsets[0] = 0
  for (let i = 0; i < heights.length; i += 1) {
    offsets[i + 1] = offsets[i] + heights[i] + gap
  }
  return offsets
}

/** Hauteur totale, écart final exclu. */
export function totalListHeight(
  heights: readonly number[],
  gap: number = LIST_ENTRY_GAP,
): number {
  if (heights.length === 0) return 0
  const offsets = prefixOffsets(heights, gap)
  return offsets[heights.length] - gap
}

/** Distance du haut de l’entrée index au haut de la liste. */
export function entryTopOffset(
  heights: readonly number[],
  gap: number,
  index: number,
): number {
  if (heights.length === 0) return 0
  const clamped = Math.max(0, Math.min(index, heights.length - 1))
  return prefixOffsets(heights.slice(0, clamped + 1), gap)[clamped]
}

export interface ListWindowQuery {
  /** Position de défilement relative au haut de la liste, en pixels. */
  scrollTop: number
  viewportHeight: number
  overscanPx?: number
  gap?: number
}

/**
 * Entrées à rendre pour une position de défilement donnée. Le calcul reste
 * cohérent pendant un défilement rapide : scrollTop peut dépasser la
 * hauteur totale (retour sur une liste raccourcie), la fenêtre se replie
 * alors sur la dernière page au lieu de rendre une zone vide.
 */
export function windowForScroll(
  heights: readonly number[],
  query: ListWindowQuery,
): ListWindowRange {
  const gap = query.gap ?? LIST_ENTRY_GAP
  const overscan = query.overscanPx ?? LIST_OVERSCAN_PX
  const count = heights.length
  if (count === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    }
  }
  const offsets = prefixOffsets(heights, gap)
  const totalHeight = offsets[count] - gap
  const viewport = Math.max(0, query.viewportHeight)
  const top = Math.min(
    Math.max(0, query.scrollTop),
    Math.max(0, totalHeight - 1),
  )
  const low = top - overscan
  const high = top + viewport + overscan

  let startIndex = count - 1
  for (let i = 0; i < count; i += 1) {
    if (offsets[i] + heights[i] > low) {
      startIndex = i
      break
    }
  }
  let endIndex = count
  for (let i = startIndex; i < count; i += 1) {
    if (offsets[i] >= high) {
      endIndex = i
      break
    }
  }

  const topSpacer = offsets[startIndex]
  const lastBottom = offsets[endIndex - 1] + heights[endIndex - 1]
  return {
    startIndex,
    endIndex,
    topSpacer,
    bottomSpacer: totalHeight - lastBottom,
    totalHeight,
  }
}
