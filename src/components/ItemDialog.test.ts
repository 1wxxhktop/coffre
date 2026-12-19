// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { shouldAcknowledgePendingFocus } from './ItemDialog'

describe('shouldAcknowledgePendingFocus', () => {
  it('acquitte editButton même sans bouton rendu (cas passkey)', () => {
    expect(shouldAcknowledgePendingFocus('editButton', false)).toBe(true)
  })

  it('acquitte toute cible dès qu’elle a été trouvée', () => {
    expect(shouldAcknowledgePendingFocus('editButton', true)).toBe(true)
    expect(shouldAcknowledgePendingFocus('title', true)).toBe(true)
    expect(shouldAcknowledgePendingFocus('password', true)).toBe(true)
    expect(shouldAcknowledgePendingFocus('autotype', true)).toBe(true)
  })

  it('attend le rendu pour les autres cibles absentes', () => {
    expect(shouldAcknowledgePendingFocus('title', false)).toBe(false)
    expect(shouldAcknowledgePendingFocus('password', false)).toBe(false)
    expect(shouldAcknowledgePendingFocus('autotype', false)).toBe(false)
  })
})
