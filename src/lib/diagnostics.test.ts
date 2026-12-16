
import { describe, expect, it } from 'vitest'
import {
  buildDiagnosticsSnapshot,
  diagnosticsPlatformFromUserAgent,
  type DiagnosticsInput,
} from './diagnostics'

const TRAPS = {
  title: 'TitrePiégéRevealme',
  password: 'MotDePassePiégéRevealme',
  url: 'https://piege.exemple.com/compte?secret=1',
  username: 'utilisateur.piege',
  filename: 'document-piege.pdf',
  path: '/Users/alice.sensible/Coffres/personnel',
  message: 'erreur brute avec le mot de passe piege',
}

function baseInput(): DiagnosticsInput {
  return {
    appVersion: '0.18.0',
    diagnosticsEnabled: true,
    platform: 'web',
    generatedAt: '2026-12-16T10:00:00.000Z',
    formatVersion: 4,
    counts: {
      vaults: 2,
      items: 3,
      trashedItems: 1,
      attachments: 4,
      attachmentTotalBytes: 12345,
    },
    features: {
      recoveryEnvelope: true,
      prfEnrolled: false,
      integrityPresent: true,
    },
  }
}

describe('instantané de diagnostic (O03) — allowlist stricte', () => {
  it('ne contient que les champs autorisés, par construction', () => {
    const snapshot = buildDiagnosticsSnapshot(baseInput())
    expect(Object.keys(snapshot).sort()).toEqual([
      'appVersion',
      'counts',
      'diagnosticsEnabled',
      'features',
      'formatVersion',
      'generatedAt',
      'platform',
      'recentErrors',
    ])
    expect(snapshot).toEqual({
      appVersion: '0.18.0',
      diagnosticsEnabled: true,
      platform: 'web',
      generatedAt: '2026-12-16T10:00:00.000Z',
      formatVersion: 4,
      counts: {
        vaults: 2,
        items: 3,
        trashedItems: 1,
        attachments: 4,
        attachmentTotalBytes: 12345,
      },
      features: {
        recoveryEnvelope: true,
        prfEnrolled: false,
        integrityPresent: true,
      },
      recentErrors: [],
    })
  })

  it('ne laisse fuiter aucun secret présent en surplus dans les entrées', () => {
    const trapped = {
      ...baseInput(),
      ...TRAPS,
      counts: { ...baseInput().counts, ...TRAPS },
      features: { ...baseInput().features, vaultName: 'CoffrePiegeRevealme' },
      recentErrors: [
        {
          code: 'missing-folder',
          at: '2026-12-16T09:00:00.000Z',
          ...TRAPS,
        },
      ],
    } as unknown as DiagnosticsInput
    const json = JSON.stringify(buildDiagnosticsSnapshot(trapped))
    for (const trap of [...Object.values(TRAPS), 'CoffrePiegeRevealme']) {
      expect(json).not.toContain(trap)
    }
    expect(json).toContain('"code":"missing-folder"')
    expect(json).not.toContain('message')
  })

  it('borne les compteurs et refuse les valeurs incohérentes', () => {
    const snapshot = buildDiagnosticsSnapshot({
      ...baseInput(),
      appVersion: TRAPS.password,
      platform: TRAPS.url as unknown as DiagnosticsInput['platform'],
      formatVersion: 99,
      counts: {
        vaults: -1,
        items: Number.NaN,
        trashedItems: 1.5,
        attachments: Number.POSITIVE_INFINITY,
        attachmentTotalBytes: -42,
      },
      features: {
        recoveryEnvelope: 'oui',
        prfEnrolled: 1,
        integrityPresent: undefined,
      } as unknown as DiagnosticsInput['features'],
    })
    expect(snapshot.appVersion).toBe('unknown')
    expect(snapshot.platform).toBe('unknown')
    expect(snapshot.formatVersion).toBeNull()
    expect(snapshot.counts).toEqual({
      vaults: 0,
      items: 0,
      trashedItems: 0,
      attachments: 0,
      attachmentTotalBytes: 0,
    })
    expect(snapshot.features).toEqual({
      recoveryEnvelope: false,
      prfEnrolled: false,
      integrityPresent: false,
    })
    expect(JSON.stringify(snapshot)).not.toContain(TRAPS.password)
  })

  it('borne le journal d’erreurs : seuls code stable et date, 20 entrées max', () => {
    const recentErrors = Array.from({ length: 30 }, (_, index) => ({
      code: 'error-' + index,
      at: '2026-12-16T09:00:00.000Z',
    }))
    recentErrors.push({ code: TRAPS.password, at: '2026-12-16T09:00:00.000Z' })
    recentErrors.push({ code: 'ok-code', at: 'pas une date' })
    const snapshot = buildDiagnosticsSnapshot({ ...baseInput(), recentErrors })
    expect(snapshot.recentErrors).toHaveLength(20)
    expect(snapshot.recentErrors[0]).toEqual({
      code: 'error-0',
      at: '2026-12-16T09:00:00.000Z',
    })
    expect(JSON.stringify(snapshot)).not.toContain(TRAPS.password)
  })

  it('retombe sur generatedAt null pour une date invalide', () => {
    const snapshot = buildDiagnosticsSnapshot({ ...baseInput(), generatedAt: 'hier' })
    expect(snapshot.generatedAt).toBeNull()
  })
})

describe('plateforme de diagnostic', () => {
  it('classe les agents utilisateurs sans en conserver le texte', () => {
    expect(
      diagnosticsPlatformFromUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X)', true),
    ).toBe('desktop')
    expect(diagnosticsPlatformFromUserAgent('Mozilla/5.0 (X11; Linux x86_64)', false)).toBe(
      'web',
    )
    expect(
      diagnosticsPlatformFromUserAgent('Mozilla/5.0 (Linux; Android 14)', true),
    ).toBe('android')
    expect(
      diagnosticsPlatformFromUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS)', true),
    ).toBe('ios')
    expect(diagnosticsPlatformFromUserAgent('', true)).toBe('unknown')
  })
})
