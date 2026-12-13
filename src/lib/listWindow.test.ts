import { describe, expect, it } from 'vitest'
import {
  LIST_ENTRY_GAP,
  entryTopOffset,
  prefixOffsets,
  resolveMeasuredHeight,
  totalListHeight,
  windowForScroll,
} from './listWindow'

const ROWS = [50, 50, 50] // avec un écart de 2 : départs 0, 52, 104 ; total 154.

describe('fenêtrage de liste (U27)', () => {
  it('calcule les offsets et la hauteur totale, écart final exclu', () => {
    expect(prefixOffsets(ROWS)).toEqual([0, 52, 104, 156])
    expect(totalListHeight(ROWS)).toBe(154)
    expect(totalListHeight([])).toBe(0)
    expect(entryTopOffset(ROWS, LIST_ENTRY_GAP, 2)).toBe(104)
    expect(entryTopOffset([], LIST_ENTRY_GAP, 0)).toBe(0)
  })

  it('rend la première page et les espaceurs complémentaires', () => {
    const range = windowForScroll(ROWS, {
      scrollTop: 0,
      viewportHeight: 100,
      overscanPx: 0,
    })
    expect(range).toEqual({
      startIndex: 0,
      endIndex: 2,
      topSpacer: 0,
      bottomSpacer: 52,
      totalHeight: 154,
    })
  })

  it('suit la position pendant un défilement lent', () => {
    const range = windowForScroll(ROWS, {
      scrollTop: 52,
      viewportHeight: 50,
      overscanPx: 0,
    })
    expect(range.startIndex).toBe(1)
    expect(range.endIndex).toBe(2)
    expect(range.topSpacer).toBe(52)
    expect(range.bottomSpacer).toBe(52)
  })

  it('élargit la fenêtre par la marge de survol', () => {
    const range = windowForScroll(ROWS, {
      scrollTop: 52,
      viewportHeight: 50,
      overscanPx: 60,
    })
    expect(range.startIndex).toBe(0)
    expect(range.endIndex).toBe(3)
    expect(range.bottomSpacer).toBe(0)
  })

  it('se replie sur la dernière page après un saut rapide à la fin', () => {
    const range = windowForScroll(ROWS, {
      scrollTop: 999_999,
      viewportHeight: 60,
      overscanPx: 0,
    })
    expect(range.endIndex).toBe(3)
    expect(range.startIndex).toBe(2)
    expect(range.topSpacer + 50).toBeLessThanOrEqual(154)
  })

  it('garde des en-têtes de date à leur place entre les lignes', () => {
    // En-tête (26), deux lignes, en-tête (26), une ligne.
    const heights = [26, 56.5, 56.5, 26, 56.5]
    const total = totalListHeight(heights)
    expect(entryTopOffset(heights, 2, 3)).toBe(26 + 2 + 56.5 + 2 + 56.5 + 2)
    const range = windowForScroll(heights, {
      scrollTop: entryTopOffset(heights, 2, 3),
      viewportHeight: 60,
      overscanPx: 0,
    })
    expect(range.startIndex).toBe(3)
    expect(range.endIndex).toBe(5)
    expect(range.topSpacer + range.bottomSpacer).toBeLessThan(total)
    // La somme espaceurs + entrées rendues redonne la hauteur totale.
    const rendered =
      heights.slice(range.startIndex, range.endIndex).reduce((a, b) => a + b, 0) +
      (range.endIndex - range.startIndex - 1) * 2
    expect(range.topSpacer + rendered + range.bottomSpacer).toBe(total)
  })

  it('traite une liste vide et une entrée plus haute que l’écran', () => {
    expect(windowForScroll([], { scrollTop: 10, viewportHeight: 100 })).toEqual({
      startIndex: 0,
      endIndex: 0,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    })
    const tall = windowForScroll([500], {
      scrollTop: 200,
      viewportHeight: 100,
      overscanPx: 0,
    })
    expect(tall).toMatchObject({ startIndex: 0, endIndex: 1, totalHeight: 500 })
  })

  it('borne une fenêtre de 10 000 entrées à la zone visible', () => {
    const heights = Array.from({ length: 10_000 }, () => 56.5)
    const range = windowForScroll(heights, {
      scrollTop: totalListHeight(heights) - 600,
      viewportHeight: 600,
      overscanPx: 600,
    })
    expect(range.endIndex).toBe(10_000)
    expect(range.endIndex - range.startIndex).toBeLessThan(100)
  })

  it('invalide une hauteur mesurée quand la signature (titre) a changé', () => {
    const measured = new Map([
      ['item-1', { height: 80, signature: 'Ancien titre' }],
      ['header:today', { height: 30, signature: 'header:today' }],
    ])
    // Même titre : la hauteur réelle mesurée est conservée.
    expect(resolveMeasuredHeight(measured, 'item-1', 'Ancien titre', 56.5)).toBe(80)
    // Titre renommé : la hauteur mesurée est périmée, repli sur l’estimation.
    expect(resolveMeasuredHeight(measured, 'item-1', 'Nouveau titre', 56.5)).toBe(56.5)
    expect(
      resolveMeasuredHeight(measured, 'item-1', 'Nouveau titre très long', 56.5),
    ).toBe(56.5)
    // En-tête à signature stable et entrée jamais rendue.
    expect(resolveMeasuredHeight(measured, 'header:today', 'header:today', 26)).toBe(30)
    expect(resolveMeasuredHeight(measured, 'item-2', 'Autre', 56.5)).toBe(56.5)
  })
})
