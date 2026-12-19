import { beforeAll, describe, expect, it } from 'vitest'
import { LOCALES, intlLocale, loadLocale, pluralKey, translate } from './i18n'
import { en } from './i18n-en'
import { es } from './i18n-es'
import { EN_TEXT } from './i18n-text-en'
import { ES_TEXT } from './i18n-text-es'

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()

describe('catalogues i18n', () => {
  beforeAll(async () => {
    await loadLocale('en')
    await loadLocale('es')
  })

  it('traduit les clés et interpolle les paramètres', () => {
    expect(translate('fr', 'auth.createTitle')).toBe('Créer votre coffre')
    expect(translate('en', 'auth.createTitle')).toBe('Create your vault')
    expect(translate('fr', 'auth.modifiedAt', { date: '8 nov. 2026' })).toBe(
      'modifié le 8 nov. 2026',
    )
    expect(translate('en', 'auth.modifiedAt', { date: 'Nov 8, 2026' })).toBe(
      'modified Nov 8, 2026',
    )
  })

  it('choisit la clé de pluriel et la locale Intl', () => {
    expect(pluralKey(1, 'auth.itemCount.one', 'auth.itemCount.other')).toBe(
      'auth.itemCount.one',
    )
    expect(pluralKey(2, 'auth.itemCount.one', 'auth.itemCount.other')).toBe(
      'auth.itemCount.other',
    )
    expect(intlLocale('fr')).toBe('fr-FR')
    expect(intlLocale('en')).toBe('en-US')
  })

  it('traduit en espagnol (U07) avec la locale Intl es-ES', () => {
    expect(translate('es', 'auth.createTitle')).toBe('Crear su bóveda')
    expect(translate('es', 'auth.modifiedAt', { date: '8 nov 2026' })).toBe('modificado el 8 nov 2026')
    expect(translate('es', 'settings.title')).toBe('Ajustes')
    expect(intlLocale('es')).toBe('es-ES')
    expect(LOCALES).toContainEqual({ id: 'es', label: 'Español' })
  })

  it('garde une parité exacte entre les catalogues fr/en/es (U07)', () => {
    expect(Object.keys(es)).toEqual(Object.keys(en))
    expect(Object.keys(ES_TEXT).sort()).toEqual(Object.keys(EN_TEXT).sort())
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(placeholders(es[key]), key).toEqual(placeholders(en[key]))
      expect(es[key].trim(), key).not.toBe('')
    }
    for (const [source, english] of Object.entries(EN_TEXT)) {
      expect(placeholders(ES_TEXT[source]), source).toEqual(placeholders(english))
      expect(ES_TEXT[source].trim(), source).not.toBe('')
    }
  })
  it('conserve les paramètres absents pour les rendre visibles', () => {
    expect(translate('fr', 'auth.modifiedAt')).toBe('modifié le {date}')
  })
})
