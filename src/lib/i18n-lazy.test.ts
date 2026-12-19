import { describe, expect, it } from 'vitest'
import { isLocaleLoaded, loadLocale, translate } from './i18n'
import { translateText } from './i18n-text'

describe('catalogue espagnol chargé à la demande (U07)', () => {
  it('retombe sur le français tant que le catalogue espagnol est absent', () => {
    expect(isLocaleLoaded('es')).toBe(false)
    expect(translate('es', 'auth.createTitle')).toBe('Créer votre coffre')
    expect(translateText('es', 'Réglages')).toBe('Réglages')
  })

  it('traduit en espagnol après loadLocale, sans réseau', async () => {
    await loadLocale('es')
    expect(isLocaleLoaded('es')).toBe(true)
    expect(translate('es', 'auth.createTitle')).toBe('Crear su bóveda')
    expect(translateText('es', 'Réglages')).toBe('Ajustes')
    expect(translate('fr', 'auth.createTitle')).toBe('Créer votre coffre')
  })
})
describe('catalogue anglais chargé à la demande (U26)', () => {
  it('retombe sur le français tant que le catalogue anglais est absent', () => {
    expect(isLocaleLoaded('en')).toBe(false)
    expect(translate('en', 'auth.createTitle')).toBe('Créer votre coffre')
    expect(translateText('en', 'Réglages')).toBe('Réglages')
  })

  it('traduit en anglais après loadLocale, sans réseau', async () => {
    await loadLocale('en')
    expect(isLocaleLoaded('en')).toBe(true)
    expect(translate('en', 'auth.createTitle')).toBe('Create your vault')
    expect(translateText('en', 'Réglages')).toBe('Settings')
    await loadLocale('en')
    expect(translate('fr', 'auth.createTitle')).toBe('Créer votre coffre')
  })
})
