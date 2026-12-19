// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({
    locale: 'fr',
    intl: 'fr-FR',
    tt: (text: string) => text,
    t: (key: string) => key,
  }),
}))

import {
  PasswordReadingMode,
  READING_MODE_AUTO_HIDE_MS,
  classifyReadingChar,
  readingCharSign,
  splitReadingChars,
} from './PasswordReadingMode'

describe('U25 — classification des caractères du mode lecture', () => {
  it('classe lettres, chiffres et symboles', () => {
    expect(classifyReadingChar('a')).toBe('letter')
    expect(classifyReadingChar('Z')).toBe('letter')
    expect(classifyReadingChar('É')).toBe('letter')
    expect(classifyReadingChar('5')).toBe('digit')
    expect(classifyReadingChar('0')).toBe('digit')
    expect(classifyReadingChar('!')).toBe('symbol')
    expect(classifyReadingChar('-')).toBe('symbol')
    expect(classifyReadingChar(' ')).toBe('symbol')
    // Un grapheme combiné se classe par sa base.
    expect(classifyReadingChar('e\u0301')).toBe('letter')
    expect(classifyReadingChar('1\u0302')).toBe('digit')
  })

  it('donne à chaque classe un signe distinct, jamais la couleur seule', () => {
    const signs = [
      readingCharSign('letter'),
      readingCharSign('digit'),
      readingCharSign('symbol'),
    ]
    expect(new Set(signs).size).toBe(3)
    // Lettre : aucun signe ajouté ; chiffre : point ; symbole : cadre/marqueur.
    expect(readingCharSign('letter')).toBe('')
    expect(readingCharSign('digit')).toBe('•')
    expect(readingCharSign('symbol')).toBe('▢')
  })

  it('découpe en graphèmes, pas en points de code isolés', () => {
    expect(splitReadingChars('éx1!')).toHaveLength(4)
    expect(splitReadingChars('👨‍👩‍👧a')).toEqual(['👨‍👩‍👧', 'a'])
    expect(splitReadingChars('')).toEqual([])
  })
})

describe('U25 — PasswordReadingMode', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      true
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })

  afterEach(() => {
    vi.useRealTimers()
    act(() => root.unmount())
    container.remove()
    document.body.innerHTML = ''
  })

  function render(
    value: string,
    onClose: () => void,
    extra: { autoHideMs?: number; locked?: boolean } = {},
  ) {
    act(() => {
      root.render(
        createElement(PasswordReadingMode, {
          value,
          onClose,
          autoHideMs: extra.autoHideMs ?? 5_000,
          locked: extra.locked ?? false,
        }),
      )
    })
    return container
  }

  it('affiche chaque caractère une fois, numéroté, avec sa classe', () => {
    const value = 'aB3! x'
    render(value, () => {})
    const tiles = [...container.querySelectorAll('.pw-reading__tile')]
    expect(tiles).toHaveLength([...value].length)
    // Chaque caractère visible une fois, dans l’ordre, via data-char.
    expect(tiles.map((tile) => tile.getAttribute('data-char'))).toEqual([...value])
    // Numérotation 1..n.
    expect(
      tiles.map((tile) => tile.querySelector('.pw-reading__index')?.textContent),
    ).toEqual(['1', '2', '3', '4', '5', '6'])
    // Classes : a,B lettres ; 3 chiffre ; ! et espace symboles ; x lettre.
    expect(tiles.map((tile) => tile.getAttribute('data-char-kind'))).toEqual([
      'letter',
      'letter',
      'digit',
      'symbol',
      'symbol',
      'letter',
    ])
    // Le signe non chromatique est dans la tuile.
    expect(tiles[2].querySelector('.pw-reading__sign')?.textContent).toBe('•')
    expect(tiles[3].querySelector('.pw-reading__sign')?.textContent).toBe('▢')
    expect(tiles[0].querySelector('.pw-reading__sign')?.textContent).toBe('')
  })

  it('affiche un grapheme combiné en une seule tuile numérotée', () => {
    render('e\u03011!', () => {})
    const tiles = [...container.querySelectorAll('.pw-reading__tile')]
    expect(tiles.map((tile) => tile.getAttribute('data-char'))).toEqual(['e\u0301', '1', '!'])
    expect(tiles.map((tile) => tile.getAttribute('data-char-kind'))).toEqual(['letter', 'digit', 'symbol'])
  })

  it('ne met pas le mot de passe dans le libellé accessible et masque les tuiles aux lecteurs d’écran', () => {
    render('aB3!', () => {})
    const region = container.querySelector('.pw-reading')
    expect(region?.getAttribute('aria-label')).toContain('4')
    expect(region?.getAttribute('aria-label')).not.toContain('aB3!')
    const tilesWrap = container.querySelector('.pw-reading__tiles')
    expect(tilesWrap?.getAttribute('aria-hidden')).toBe('true')
  })

  it('se masque automatiquement au délai demandé (timers simulés)', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    render('aB3!', onClose, { autoHideMs: 5_000 })
    act(() => {
      vi.advanceTimersByTime(4_999)
    })
    expect(onClose).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('définit un délai par défaut cohérent avec l’effacement du presse-papiers (30 s)', () => {
    expect(READING_MODE_AUTO_HIDE_MS).toBe(30_000)
  })

  it('se ferme immédiatement au verrouillage du coffre', () => {
    const onClose = vi.fn()
    render('aB3!', onClose)
    expect(onClose).not.toHaveBeenCalled()
    render('aB3!', onClose, { locked: true })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('se ferme par Échap', () => {
    const onClose = vi.fn()
    render('aB3!', onClose)
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('laisse Échap à une modale ouverte par-dessus la lecture', () => {
    const onClose = vi.fn()
    act(() => {
      root.render(
        createElement(
          'div',
          null,
          createElement(PasswordReadingMode, {
            value: 'aB3!',
            onClose,
            autoHideMs: 5_000,
            locked: false,
          }),
          createElement('div', { role: 'dialog' }),
        ),
      )
    })
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ne laisse aucun fragment du secret dans le DOM une fois fermé', () => {
    render('aB3!', () => {})
    expect(container.querySelectorAll('.pw-reading__tile')).toHaveLength(4)
    act(() => root.unmount())
    expect(container.querySelectorAll('.pw-reading__tile')).toHaveLength(0)
    expect(container.textContent).not.toContain('aB3!')
  })
})
