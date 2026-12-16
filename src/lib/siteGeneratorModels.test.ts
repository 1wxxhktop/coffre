import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  MAX_GENERATOR_SITE_MODELS,
  normalizedSiteDomain,
  removeGeneratorSiteModel,
  resolveGeneratorSiteModel,
  sanitizeGeneratorSiteModels,
  upsertGeneratorSiteModel,
  type GeneratorSiteModel,
} from './siteGeneratorModels'
import { loadPublicSuffixList } from './publicSuffixList'
import { DEFAULT_GENERATOR_PREFERENCES, type GeneratorPreferences } from './generatorOptions'

beforeAll(async () => {
  await loadPublicSuffixList()
})

function prefs(length: number): GeneratorPreferences {
  return {
    ...DEFAULT_GENERATOR_PREFERENCES,
    password: { ...DEFAULT_GENERATOR_PREFERENCES.password, length },
  }
}

function model(domain: string, length: number): GeneratorSiteModel {
  const result = upsertGeneratorSiteModel([], domain, prefs(length))
  if (!result.ok) throw new Error('modele de test invalide')
  return result.model
}

describe('normalizedSiteDomain', () => {
  it('réduit une URL au domaine enregistré', () => {
    expect(normalizedSiteDomain('https://www.app.Exemple.COM:8443/login?x=1')).toBe('exemple.com')
    expect(normalizedSiteDomain('app.exemple.com/path')).toBe('exemple.com')
    expect(normalizedSiteDomain('foo.bar.co.uk')).toBe('bar.co.uk')
    expect(normalizedSiteDomain('exemple.com.')).toBe('exemple.com')
  })

  it('refuse les domaines invalides', () => {
    for (const value of [
      '',
      '   ',
      'pas un domaine',
      'localhost',
      '127.0.0.1',
      '1.2.3.4',
      '::1',
      'single',
      'co.uk',
      '-bad.com',
      'bad-.com',
      'exa_mple.com',
      'https://',
    ]) {
      expect(normalizedSiteDomain(value), value).toBeNull()
    }
  })
})

describe('sanitizeGeneratorSiteModels', () => {
  it('vaut aucun modèle quand le réglage est absent ou illisible', () => {
    expect(sanitizeGeneratorSiteModels(undefined)).toEqual([])
    expect(sanitizeGeneratorSiteModels(null)).toEqual([])
    expect(sanitizeGeneratorSiteModels('exemple.com')).toEqual([])
    expect(sanitizeGeneratorSiteModels([{ domain: '!!', preferences: prefs(30) }])).toEqual([])
  })

  it('borne les options et déduplique par domaine normalisé', () => {
    const models = sanitizeGeneratorSiteModels([
      { domain: 'WWW.Exemple.com', preferences: prefs(12) },
      {
        domain: 'https://app.exemple.com/login',
        preferences: {
          mode: 'passphrase',
          password: { ...prefs(999).password },
          passphrase: { words: 99, separator: '::', capitalize: false, includeNumber: false },
        },
      },
    ])
    expect(models).toHaveLength(1)
    expect(models[0].domain).toBe('exemple.com')
    expect(models[0].preferences.mode).toBe('passphrase')
    expect(models[0].preferences.password.length).toBe(64)
    expect(models[0].preferences.passphrase.words).toBe(10)
    expect(models[0].preferences.passphrase.separator).toBe('-')
  })
})

describe('résolution par domaine normalisé', () => {
  it('retrouve le modèle d’un sous-domaine ou de www.', () => {
    const models = [model('exemple.com', 32)]
    expect(resolveGeneratorSiteModel(models, 'https://app.exemple.com/login')?.preferences.password.length).toBe(32)
    expect(resolveGeneratorSiteModel(models, 'WWW.EXEMPLE.COM')?.domain).toBe('exemple.com')
  })

  it('ne résout rien pour un autre domaine ou une entrée invalide', () => {
    const models = [model('exemple.com', 32)]
    expect(resolveGeneratorSiteModel(models, 'https://autre.com')).toBeNull()
    expect(resolveGeneratorSiteModel(models, 'localhost')).toBeNull()
    expect(resolveGeneratorSiteModel([], 'https://exemple.com')).toBeNull()
  })
})

describe('ajout, remplacement, suppression et borne', () => {
  it('refuse nommément un domaine invalide', () => {
    const result = upsertGeneratorSiteModel([], 'pas un domaine', prefs(20))
    expect(result).toEqual({ ok: false, reason: 'invalid-domain' })
  })

  it('remplace le modèle du même domaine normalisé', () => {
    const first = model('exemple.com', 20)
    const result = upsertGeneratorSiteModel([first], 'https://www.exemple.com', prefs(40))
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.models).toHaveLength(1)
      expect(result.model.preferences.password.length).toBe(40)
    }
  })

  it('refuse au-delà du nombre maximal sans perdre les modèles', () => {
    let models: GeneratorSiteModel[] = []
    for (let i = 0; i < MAX_GENERATOR_SITE_MODELS; i++) {
      const added = upsertGeneratorSiteModel(models, 'site' + i + '.com', prefs(20))
      expect(added.ok).toBe(true)
      if (added.ok) models = added.models
    }
    const refused = upsertGeneratorSiteModel(models, 'nouveau.com', prefs(20))
    expect(refused).toEqual({ ok: false, reason: 'limit' })
    // Remplacer un domaine existant reste possible à la limite.
    const replaced = upsertGeneratorSiteModel(models, 'site0.com', prefs(24))
    expect(replaced.ok).toBe(true)
  })

  it('supprime par domaine normalisé et ignore l’inconnu', () => {
    const models = [model('exemple.com', 20), model('autre.com', 22)]
    expect(removeGeneratorSiteModel(models, 'WWW.EXEMPLE.COM').map((m) => m.domain)).toEqual(['autre.com'])
    expect(removeGeneratorSiteModel(models, 'inconnu.com')).toHaveLength(2)
    expect(removeGeneratorSiteModel(models, '!!')).toHaveLength(2)
  })
})

describe('fenêtre de repli PSL (audit C12)', () => {
  it('conserve un modèle sch.uk légitime à la sanitisation sous repli et écarte les domaines syntaxiquement invalides', async () => {
    // État du module comme dans publicSuffix.test.ts : repli réduit
    // synchrone, liste complète pas encore chargée (démarrage
    // fire-and-forget de main.tsx).
    vi.resetModules()
    const fresh = await import('./siteGeneratorModels')
    const { isPublicSuffixListLoaded } = await import('./publicSuffix')
    expect(isPublicSuffixListLoaded()).toBe(false)
    const models = fresh.sanitizeGeneratorSiteModels([
      { domain: 'sch.uk', preferences: prefs(28) },
      { domain: '-bad.com', preferences: prefs(20) },
      { domain: 'pas un domaine', preferences: prefs(20) },
      { domain: '127.0.0.1', preferences: prefs(20) },
      { domain: 'localhost', preferences: prefs(20) },
    ])
    expect(models.map((model) => model.domain)).toEqual(['sch.uk'])
    expect(models[0]?.preferences.password.length).toBe(28)
    // Inerte sous repli : tant que la liste complète ne résout pas le
    // domaine, le modèle conservé ne s’applique à rien.
    expect(fresh.resolveGeneratorSiteModel(models, 'https://www.sch.uk')).toBeNull()
    const loader = await import('./publicSuffixList')
    await loader.loadPublicSuffixList()
    expect(isPublicSuffixListLoaded()).toBe(true)
    // Après chargement complet, le modèle conservé reste légitime et se
    // résout normalement.
    expect(fresh.sanitizeGeneratorSiteModels(models).map((model) => model.domain)).toEqual(['sch.uk'])
    expect(fresh.resolveGeneratorSiteModel(models, 'sch.uk')?.domain).toBe('sch.uk')
  })

  it('après chargement complet, foo.sch.uk est refusé à l’enregistrement et sch.uk accepté', async () => {
    vi.resetModules()
    const fresh = await import('./siteGeneratorModels')
    const loader = await import('./publicSuffixList')
    await loader.ensurePublicSuffixListLoaded()
    expect(fresh.upsertGeneratorSiteModel([], 'foo.sch.uk', prefs(20))).toEqual({
      ok: false,
      reason: 'invalid-domain',
    })
    const legit = fresh.upsertGeneratorSiteModel([], 'sch.uk', prefs(24))
    expect(legit.ok).toBe(true)
    if (legit.ok) expect(legit.model.domain).toBe('sch.uk')
  })
})
