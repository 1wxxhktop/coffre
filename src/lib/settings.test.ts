import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadSettings } from './settings'

function stubSettings(value: unknown): void {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify(value),
    setItem: () => undefined,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('préférences de saisie', () => {
  it('active le formatage automatique par défaut', () => {
    stubSettings({})
    expect(loadSettings().autoFormat).toBe(true)
  })

  it('respecte la désactivation du formatage automatique', () => {
    stubSettings({ autoFormat: false })
    expect(loadSettings().autoFormat).toBe(false)
  })
})

describe('remplissage Android', () => {
  it('est désactivé par défaut', () => {
    stubSettings({})
    expect(loadSettings().androidAutofill).toBe(false)
  })

  it('reprend une activation explicite', () => {
    stubSettings({ androidAutofill: true })
    expect(loadSettings().androidAutofill).toBe(true)
  })
})

describe('passkeys Android', () => {
  it('sont désactivées par défaut', () => {
    stubSettings({})
    expect(loadSettings().androidPasskeys).toBe(false)
  })

  it('reprennent une activation explicite', () => {
    stubSettings({ androidPasskeys: true })
    expect(loadSettings().androidPasskeys).toBe(true)
  })
})

describe('captures d’écran Android', () => {
  it('sont bloquées par défaut', () => {
    stubSettings({})
    expect(loadSettings().androidSecureScreen).toBe(true)
  })

  it('respecte une désactivation explicite', () => {
    stubSettings({ androidSecureScreen: false })
    expect(loadSettings().androidSecureScreen).toBe(false)
  })
})

describe('préférences de sauvegarde', () => {
  it('reprend une configuration valide', () => {
    stubSettings({
      backupFrequency: 'weekly',
      backupFolder: '/Volumes/Sauvegardes',
      backupRetentionDaily: 10,
      backupRetentionWeekly: 5,
      backupRetentionMonthly: 24,
      backupLastRunAt: '2026-11-09T10:00:00.000Z',
      backupLastSuccessAt: '2026-11-09T10:00:00.000Z',
      backupLastError: 'missing-folder',
    })
    const settings = loadSettings()
    expect(settings.backupFrequency).toBe('weekly')
    expect(settings.backupFolder).toBe('/Volumes/Sauvegardes')
    expect(settings.backupRetentionDaily).toBe(10)
    expect(settings.backupRetentionWeekly).toBe(5)
    expect(settings.backupRetentionMonthly).toBe(24)
    expect(settings.backupLastSuccessAt).toBe('2026-11-09T10:00:00.000Z')
    expect(settings.backupLastError).toBe('missing-folder')
  })

  it('borne les valeurs incohérentes et refuse les erreurs non stables', () => {
    stubSettings({
      backupFrequency: 'hourly',
      backupFolder: 42,
      backupRetentionDaily: 999,
      backupRetentionWeekly: 0,
      backupRetentionMonthly: -3,
      backupLastRunAt: 'pas une date',
      backupLastSuccessAt: '',
      backupLastError: '/Users/alice/Disque secret/erreur',
    })
    const settings = loadSettings()
    expect(settings.backupFrequency).toBe('off')
    expect(settings.backupFolder).toBe('')
    expect(settings.backupRetentionDaily).toBe(7)
    expect(settings.backupRetentionWeekly).toBe(4)
    expect(settings.backupRetentionMonthly).toBe(12)
    expect(settings.backupLastRunAt).toBeNull()
    expect(settings.backupLastSuccessAt).toBeNull()
    expect(settings.backupLastError).toBeNull()
  })
})

describe('recherche rapide (U23)', () => {
  it('vaut mini par défaut', () => {
    stubSettings({})
    expect(loadSettings().quickSearchMode).toBe('mini')
  })

  it('retombe sur mini pour une valeur inconnue', () => {
    stubSettings({ quickSearchMode: 'fenetre' })
    expect(loadSettings().quickSearchMode).toBe('mini')
    stubSettings({ quickSearchMode: 42 })
    expect(loadSettings().quickSearchMode).toBe('mini')
  })

  it('persiste classic et mini explicites', () => {
    stubSettings({ quickSearchMode: 'classic' })
    expect(loadSettings().quickSearchMode).toBe('classic')
    stubSettings({ quickSearchMode: 'mini' })
    expect(loadSettings().quickSearchMode).toBe('mini')
  })
})

describe('préférences de mise à jour', () => {
  it('désactive la recherche par défaut, comme toute fonction réseau', () => {
    stubSettings({})
    const settings = loadSettings()
    expect(settings.updateCheck).toBe('off')
    expect(settings.updateChannel).toBe('stable')
    expect(settings.updateAutoDownload).toBe(false)
    expect(settings.updateNotify).toBe(false)
    expect(settings.updateInstallMode).toBe('ask')
    expect(settings.updateSkippedVersion).toBeNull()
    expect(settings.updateLastCheckAt).toBeNull()
  })

  it('reprend une configuration valide', () => {
    stubSettings({
      updateCheck: 'weekly',
      updateChannel: 'beta',
      updateAutoDownload: true,
      updateNotify: true,
      updateInstallMode: 'on-quit',
      updateSkippedVersion: '1.2.0-beta.1',
      updateLastCheckAt: '2026-11-09T10:00:00.000Z',
    })
    const settings = loadSettings()
    expect(settings.updateCheck).toBe('weekly')
    expect(settings.updateChannel).toBe('beta')
    expect(settings.updateAutoDownload).toBe(true)
    expect(settings.updateNotify).toBe(true)
    expect(settings.updateInstallMode).toBe('on-quit')
    expect(settings.updateSkippedVersion).toBe('1.2.0-beta.1')
    expect(settings.updateLastCheckAt).toBe('2026-11-09T10:00:00.000Z')
  })

  it('accepte la recherche continue du canal bêta', () => {
    stubSettings({ updateCheck: 'continuous' })
    expect(loadSettings().updateCheck).toBe('continuous')
  })

  it('refuse les valeurs inconnues', () => {
    stubSettings({
      updateCheck: 'hourly',
      updateChannel: 'nightly',
      updateAutoDownload: 'oui',
      updateInstallMode: 'now',
      updateSkippedVersion: '<script>',
      updateLastCheckAt: 'hier',
    })
    const settings = loadSettings()
    expect(settings.updateCheck).toBe('off')
    expect(settings.updateChannel).toBe('stable')
    expect(settings.updateAutoDownload).toBe(false)
    expect(settings.updateInstallMode).toBe('ask')
    expect(settings.updateSkippedVersion).toBeNull()
    expect(settings.updateLastCheckAt).toBeNull()
  })
})

describe('alerte mot de passe + 2FA au même endroit (P21)', () => {
  it('est désactivée par défaut (ancien réglage absent)', () => {
    stubSettings({})
    expect(loadSettings().passwordTotpColocationAlert).toBe(false)
  })

  it('reprend une activation explicite', () => {
    stubSettings({ passwordTotpColocationAlert: true })
    expect(loadSettings().passwordTotpColocationAlert).toBe(true)
  })

  it('retombe sur désactivé pour une valeur non booléenne', () => {
    stubSettings({ passwordTotpColocationAlert: 'oui' })
    expect(loadSettings().passwordTotpColocationAlert).toBe(false)
  })
})

describe('modèles de générateur par site (C12)', () => {
  it('vaut aucun modèle quand le réglage est absent (migration)', () => {
    stubSettings({})
    expect(loadSettings().generatorSiteModels).toEqual([])
  })

  it('reprend un modèle valide et borne ses options', () => {
    stubSettings({
      generatorSiteModels: [
        {
          domain: 'app.Exemple.com',
          preferences: {
            mode: 'password',
            password: {
              length: 999,
              lowercase: true,
              uppercase: true,
              digits: true,
              symbols: false,
              excludeAmbiguous: true,
            },
            passphrase: { words: 5, separator: '-', capitalize: true, includeNumber: true },
          },
        },
        { domain: 'pas un domaine', preferences: {} },
      ],
    })
    const models = loadSettings().generatorSiteModels
    expect(models).toHaveLength(1)
    expect(models[0].domain).toBe('exemple.com')
    expect(models[0].preferences.password.length).toBe(64)
  })

  it('retombe sur aucun modèle pour une valeur non tableau', () => {
    stubSettings({ generatorSiteModels: 'exemple.com' })
    expect(loadSettings().generatorSiteModels).toEqual([])
  })
})

describe('densité et taille du texte (U12)', () => {
  it('vaut confortable et standard par défaut (absent = affichage actuel)', () => {
    stubSettings({})
    const settings = loadSettings()
    expect(settings.density).toBe('comfortable')
    expect(settings.textSize).toBe('standard')
  })

  it('reprend des valeurs valides explicites', () => {
    stubSettings({ density: 'compact', textSize: 'xlarge' })
    const settings = loadSettings()
    expect(settings.density).toBe('compact')
    expect(settings.textSize).toBe('xlarge')
    stubSettings({ density: 'comfortable', textSize: 'large' })
    expect(loadSettings().textSize).toBe('large')
  })

  it('retombe sur les défauts pour des valeurs hors bornes', () => {
    stubSettings({ density: 'serree', textSize: 'geante' })
    const settings = loadSettings()
    expect(settings.density).toBe('comfortable')
    expect(settings.textSize).toBe('standard')
    stubSettings({ density: 42, textSize: null })
    expect(loadSettings().density).toBe('comfortable')
    expect(loadSettings().textSize).toBe('standard')
  })
})

describe('modèles de générateur par site sous repli PSL (audit C12)', () => {
  it('conserve sch.uk légitime relu avant chargement de la liste complète', async () => {
    vi.resetModules()
    stubSettings({
      generatorSiteModels: [
        { domain: 'sch.uk', preferences: {} },
        { domain: '-bad.com', preferences: {} },
      ],
    })
    const fresh = await import('./settings')
    const { isPublicSuffixListLoaded } = await import('./publicSuffix')
    expect(isPublicSuffixListLoaded()).toBe(false)
    expect(
      fresh.loadSettings().generatorSiteModels.map((model) => model.domain),
    ).toEqual(['sch.uk'])
  })
})


describe('modèles d’éléments locaux (C03)', () => {
  it('migration : absent = aucun modèle', () => {
    stubSettings({})
    expect(loadSettings().itemTemplates).toEqual([])
  })

  it('un modèle stocké avec des valeurs secrètes est reconstruit sans elles', () => {
    stubSettings({
      itemTemplates: [
        {
          id: 'lt_1',
          name: 'Serveur',
          type: 'login',
          tags: ['infra'],
          notesSkeleton: 'squelette',
          password: 'NE-DOIT-PAS-RESTER',
          customFields: [{ label: 'Clé', type: 'password', value: 'CLE-SECRETE' }],
        },
      ],
    })
    const stored = JSON.stringify(loadSettings().itemTemplates)
    expect(stored).not.toContain('NE-DOIT-PAS-RESTER')
    expect(stored).not.toContain('CLE-SECRETE')
    expect(loadSettings().itemTemplates[0]).toMatchObject({ name: 'Serveur', type: 'login' })
  })
})

describe('diagnostics locaux (O03)', () => {
  it('sont désactivés par défaut (ancien réglage absent)', () => {
    stubSettings({})
    expect(loadSettings().diagnosticsEnabled).toBe(false)
  })

  it('reprennent une activation explicite', () => {
    stubSettings({ diagnosticsEnabled: true })
    expect(loadSettings().diagnosticsEnabled).toBe(true)
  })

  it('retombent sur désactivé pour une valeur non booléenne', () => {
    stubSettings({ diagnosticsEnabled: 'oui' })
    expect(loadSettings().diagnosticsEnabled).toBe(false)
  })
})
