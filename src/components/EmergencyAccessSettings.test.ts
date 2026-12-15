// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateSharingIdentity, publicSharingIdentity } from '../lib/sharing'

/**
 * S10 (correctif d'audit) — garde « coffre personnel seulement » des
 * préréglages familiaux : sur un fichier dont tous les coffres portent un
 * administrateur épinglé de partage (signal canonique VaultSummary.
 * adminFingerprint), les options de préréglage familial sont masquées,
 * un message clair l'explique, et le mode libre reste disponible. Sur un
 * coffre personnel, le préréglage est proposé et transmis au provider
 * avec le marqueur familyPreset.
 */

const vaultMock = vi.hoisted(() => ({
  vaults: [] as Array<{ id: string; adminFingerprint?: string }>,
  getEmergencyAccess: vi.fn(() => null),
  createEmergencyAccess: vi.fn(async () => undefined),
  createShamirEmergencyAccess: vi.fn(async () => undefined),
  removeEmergencyAccess: vi.fn(async () => undefined),
}))

vi.mock('../state/VaultProvider', () => ({
  useVault: () => vaultMock,
}))

vi.mock('../state/I18nProvider', () => ({
  useI18n: () => ({
    tt: (text: string) => text,
    t: (key: string) => key,
  }),
}))

vi.mock('../state/ToastProvider', () => ({
  useToast: () => ({ toast: () => undefined }),
}))

import { EmergencyAccessSettings } from './EmergencyAccessSettings'

let container: HTMLDivElement
let root: Root

function render() {
  act(() => {
    root.render(createElement(EmergencyAccessSettings))
  })
}

function setNativeValue(element: HTMLSelectElement | HTMLTextAreaElement, value: string) {
  // Setter natif cherché sur toute la chaîne de prototypes (jsdom ne le
  // déclare pas toujours sur le prototype direct de l’élément).
  let proto: object | null = Object.getPrototypeOf(element)
  let setter: ((v: string) => void) | undefined
  while (proto && !setter) {
    setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    proto = Object.getPrototypeOf(proto)
  }
  act(() => {
    if (setter) setter.call(element, value)
    else element.value = value
    element.dispatchEvent(
      element instanceof HTMLSelectElement
        ? new Event('change', { bubbles: true })
        : new InputEvent('input', { bubbles: true, data: value }),
    )
  })
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  vaultMock.getEmergencyAccess.mockReset().mockReturnValue(null)
  vaultMock.createEmergencyAccess.mockReset().mockResolvedValue(undefined)
  vaultMock.createShamirEmergencyAccess.mockReset().mockResolvedValue(undefined)
  vaultMock.removeEmergencyAccess.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  document.body.innerHTML = ''
})

describe('EmergencyAccessSettings — préréglages familiaux réservés au coffre personnel (S10)', () => {
  it('coffre familial partagé seul : préréglages masqués, message clair, mode libre conservé', () => {
    vaultMock.vaults = [{ id: 'v_famille', adminFingerprint: 'SHA256:admin-epingle' }]
    render()
    const text = document.body.textContent ?? ''
    expect(text).not.toContain('Famille : un parent')
    expect(text).not.toContain('Famille : deux parents')
    expect(text).toContain('Configuration libre')
    expect(text).toMatch(/personnel/)
    // Aucune option de préréglage dans le sélecteur.
    const options = [...document.querySelectorAll('option')].map((o) => o.textContent ?? '')
    expect(options.some((o) => o.includes('un parent'))).toBe(false)
  })

  it('coffre personnel : préréglage proposé et transmis avec familyPreset au provider', async () => {
    vaultMock.vaults = [{ id: 'v_perso' }]
    render()
    const text = document.body.textContent ?? ''
    expect(text).toContain('Famille : un parent')
    expect(text).toContain('Famille : deux parents')

    const parent = await generateSharingIdentity()
    const json = JSON.stringify(publicSharingIdentity(parent))

    const select = document.querySelector('select') as HTMLSelectElement
    expect(select).not.toBeNull()
    setNativeValue(select, 'one-parent')
    const textarea = document.querySelector('textarea') as HTMLTextAreaElement
    expect(textarea).not.toBeNull()
    setNativeValue(textarea, json)

    const button = [...document.querySelectorAll('button')].find((b) =>
      (b.textContent ?? '').includes('Configurer'),
    )
    expect(button).toBeDefined()
    await act(async () => {
      button?.click()
    })
    await vi.waitFor(() =>
      expect(vaultMock.createEmergencyAccess).toHaveBeenCalledWith(json, {
        familyPreset: true,
      }),
    )
  })
})
