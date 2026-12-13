// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  deriveFirstSteps,
  firstStepsHidden,
  setFirstStepsHidden,
  type FirstStepsInput,
} from './firstSteps'

function input(overrides: Partial<FirstStepsInput> = {}): FirstStepsInput {
  return {
    activeItemCount: 0,
    extensionPaired: false,
    extensionAvailable: true,
    isMobile: false,
    backupLastSuccessAt: null,
    hasRecoveryPhrase: false,
    ...overrides,
  }
}

beforeEach(() => {
  localStorage.clear()
})

describe('deriveFirstSteps — états réels', () => {
  it('coffre vide sur desktop : trois étapes à faire, format complet', () => {
    const state = deriveFirstSteps(input())
    expect(state.mode).toBe('full')
    expect(state.steps).toEqual([
      { id: 'importer', done: false },
      { id: 'extension', done: false },
      { id: 'recuperation', done: false },
    ])
    expect(state.doneCount).toBe(0)
    expect(state.remainingCount).toBe(3)
  })

  it('premier élément présent : étape import cochée, format réduit', () => {
    const state = deriveFirstSteps(input({ activeItemCount: 1 }))
    expect(state.mode).toBe('reduced')
    expect(state.steps).toEqual([
      { id: 'importer', done: true },
      { id: 'extension', done: false },
      { id: 'recuperation', done: false },
    ])
  })

  it('extension associée : étape extension cochée d’après la clé d’appairage', () => {
    const state = deriveFirstSteps(input({ extensionPaired: true }))
    expect(state.steps.find((step) => step.id === 'extension')?.done).toBe(true)
  })

  it('récupération : sauvegarde réussie OU phrase configurée suffisent', () => {
    const byBackup = deriveFirstSteps(
      input({ backupLastSuccessAt: '2026-12-01T10:00:00.000Z' }),
    )
    const byPhrase = deriveFirstSteps(input({ hasRecoveryPhrase: true }))
    expect(byBackup.steps.find((step) => step.id === 'recuperation')?.done).toBe(true)
    expect(byPhrase.steps.find((step) => step.id === 'recuperation')?.done).toBe(true)
  })

  it('tout est fait quand les trois états réels sont présents', () => {
    const state = deriveFirstSteps(
      input({
        activeItemCount: 2,
        extensionPaired: true,
        backupLastSuccessAt: '2026-12-01T10:00:00.000Z',
      }),
    )
    expect(state.doneCount).toBe(3)
    expect(state.remainingCount).toBe(0)
    expect(state.steps.every((step) => step.done)).toBe(true)
  })
})

describe('deriveFirstSteps — plateformes', () => {
  it('web (extension indisponible) : deux étapes, pas d’extension', () => {
    const state = deriveFirstSteps(input({ extensionAvailable: false }))
    expect(state.steps.map((step) => step.id)).toEqual(['importer', 'recuperation'])
  })

  it('mobile : étape extension masquée même si l’extension serait disponible', () => {
    const state = deriveFirstSteps(
      input({ isMobile: true, extensionAvailable: true, extensionPaired: true }),
    )
    expect(state.steps.map((step) => step.id)).toEqual(['importer', 'recuperation'])
  })

  it('disponibilité pas encore vérifiée : l’étape reste proposée sur desktop', () => {
    const state = deriveFirstSteps(input({ extensionAvailable: null }))
    expect(state.steps.map((step) => step.id)).toEqual([
      'importer',
      'extension',
      'recuperation',
    ])
  })
})

describe('préférence locale masquer / réafficher', () => {
  it('visible par défaut, masquée puis réaffichée', () => {
    expect(firstStepsHidden()).toBe(false)
    setFirstStepsHidden(true)
    expect(firstStepsHidden()).toBe(true)
    setFirstStepsHidden(false)
    expect(firstStepsHidden()).toBe(false)
  })
})
