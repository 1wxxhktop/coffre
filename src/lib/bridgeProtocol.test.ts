import { describe, expect, it } from 'vitest'
import {
  BRIDGE_PAIRING_ATTEMPT_WINDOW_MS,
  BridgeCryptoError,
  BridgePairingAttemptLimiter,
  bridgePublicKeyFingerprint,
  computeNativeBridgePairingCode,
  createBridgeKeyPair,
  decryptBridgePayload,
  deriveBridgeSessionKey,
  deriveBridgeSessionKeyV3,
  encryptBridgePayload,
  validateBridgePairBeginForm,
} from './bridgeProtocol'

describe('protocole du pont natif', () => {
  it('dérive la même clé de session des deux côtés', async () => {
    const app = await createBridgeKeyPair()
    const extension = await createBridgeKeyPair()

    const appKey = await deriveBridgeSessionKey(
      app.privateKey,
      app.publicKey,
      extension.publicKey,
    )
    const extensionKey = await deriveBridgeSessionKey(
      extension.privateKey,
      extension.publicKey,
      app.publicKey,
    )
    expect(appKey).toBe(extensionKey)
    expect(atob(appKey)).toHaveLength(32)
  })

  it('chiffre et déchiffre une requête dans les deux sens', async () => {
    const app = await createBridgeKeyPair()
    const extension = await createBridgeKeyPair()
    const key = await deriveBridgeSessionKey(
      app.privateKey,
      app.publicKey,
      extension.publicKey,
    )

    const request = { type: 'search', query: 'github' }
    const encrypted = await encryptBridgePayload(
      key,
      'session-1',
      1,
      'extension-to-app',
      request,
    )
    await expect(
      decryptBridgePayload(key, 'session-1', 1, 'extension-to-app', encrypted),
    ).resolves.toEqual(request)

    const response = { type: 'search-result', items: [] }
    const encryptedResponse = await encryptBridgePayload(
      key,
      'session-1',
      1,
      'app-to-extension',
      response,
    )
    await expect(
      decryptBridgePayload(
        key,
        'session-1',
        1,
        'app-to-extension',
        encryptedResponse,
      ),
    ).resolves.toEqual(response)
  })

  it('refuse un mauvais compteur, une mauvaise direction ou une autre clé', async () => {
    const app = await createBridgeKeyPair()
    const extension = await createBridgeKeyPair()
    const other = await createBridgeKeyPair()
    const key = await deriveBridgeSessionKey(
      app.privateKey,
      app.publicKey,
      extension.publicKey,
    )
    const otherKey = await deriveBridgeSessionKey(
      other.privateKey,
      other.publicKey,
      extension.publicKey,
    )

    const encrypted = await encryptBridgePayload(
      key,
      'session-1',
      4,
      'extension-to-app',
      { type: 'search' },
    )

    await expect(
      decryptBridgePayload(key, 'session-1', 3, 'extension-to-app', encrypted),
    ).rejects.toBeInstanceOf(BridgeCryptoError)
    await expect(
      decryptBridgePayload(key, 'session-1', 4, 'app-to-extension', encrypted),
    ).rejects.toBeInstanceOf(BridgeCryptoError)
    await expect(
      decryptBridgePayload(otherKey, 'session-1', 4, 'extension-to-app', encrypted),
    ).rejects.toBeInstanceOf(BridgeCryptoError)
    await expect(
      decryptBridgePayload(key, 'session-2', 4, 'extension-to-app', encrypted),
    ).rejects.toBeInstanceOf(BridgeCryptoError)
  })

  it('dérive la clé attendue pour les scalaires P-256 1 et 2 (vecteur du CLI Rust)', async () => {
    // Vecteur calculé indépendamment : les deux côtés (TS ici, Rust dans
    // coffre-cli) doivent dériver exactement la même clé de session.
    const PUB_1 =
      'BGsX0fLhLEJH+Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT+NC4v4af5uO5+tKfA+eFivOM1drMV7Oy7ZAaDe/UfU='
    const PUB_2 =
      'BHzyexiNA09+ilI4AwS1GsPAiWnid/IbNaYLSPxHZpl4B3dVENuO0EApPZrGn3Qw27p9reY86YIpngS3nSJ4c9E='
    const jwk = (x: string, y: string, d: string): JsonWebKey => ({
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
    })
    const key1 = await crypto.subtle.importKey(
      'jwk',
      jwk(
        'axfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5RdiYwpY',
        'T-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU',
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE',
      ),
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )
    const key2 = await crypto.subtle.importKey(
      'jwk',
      jwk(
        'fPJ7GI0DT36KUjgDBLUaw8CJaeJ38hs1pgtI_EdmmXg',
        'B3dVENuO0EApPZrGn3Qw27p9reY86YIpngS3nSJ4c9E',
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAI',
      ),
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )
    await expect(deriveBridgeSessionKey(key1, PUB_1, PUB_2)).resolves.toBe(
      'dLDLNh1/Uqu5I4yl3sDo+gjfBVomAj8NCF4EYZOFAOs=',
    )
    await expect(deriveBridgeSessionKey(key2, PUB_2, PUB_1)).resolves.toBe(
      'dLDLNh1/Uqu5I4yl3sDo+gjfBVomAj8NCF4EYZOFAOs=',
    )
  })

})

const PUB_1 =
  'BGsX0fLhLEJH+Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT+NC4v4af5uO5+tKfA+eFivOM1drMV7Oy7ZAaDe/UfU='
const PUB_2 =
  'BHzyexiNA09+ilI4AwS1GsPAiWnid/IbNaYLSPxHZpl4B3dVENuO0EApPZrGn3Qw27p9reY86YIpngS3nSJ4c9E='

function scalarKey(x: string, y: string, d: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d } as JsonWebKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )
}

describe('P19 — SAS natif v3, empreinte hex16 et dérivation v3', () => {
  it('le SAS lie version, rôles ordonnés, kind et recover (vecteurs du CLI Rust)', async () => {
    await expect(
      computeNativeBridgePairingCode(PUB_1, PUB_2, 'cli', false),
    ).resolves.toBe('373754')
    await expect(
      computeNativeBridgePairingCode(PUB_1, PUB_2, 'extension', false),
    ).resolves.toBe('024649')
    await expect(
      computeNativeBridgePairingCode(PUB_1, PUB_2, 'extension', true),
    ).resolves.toBe('926019')
    // Rôles échangés : transcript différent.
    const swapped = await computeNativeBridgePairingCode(
      PUB_2,
      PUB_1,
      'extension',
      false,
    )
    expect(swapped).not.toBe('024649')
    expect(swapped).toMatch(/^\d{6}$/)
  })

  it('l’empreinte hex16 est celle du SHA-256 de la clé brute, regroupée par 4', async () => {
    await expect(bridgePublicKeyFingerprint(PUB_1)).resolves.toBe(
      '698B-EA63-DC44-A344',
    )
    await expect(bridgePublicKeyFingerprint(PUB_2)).resolves.toBe(
      'A9F3-00EB-5960-E891',
    )
    expect(await bridgePublicKeyFingerprint(PUB_1)).not.toBe(
      await bridgePublicKeyFingerprint(PUB_2),
    )
  })

  it('la dérivation v3 est symétrique, liée à kind/recover et distincte de v1', async () => {
    const key1 = await scalarKey(
      'axfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5RdiYwpY',
      'T-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU',
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAE',
    )
    const key2 = await scalarKey(
      'fPJ7GI0DT36KUjgDBLUaw8CJaeJ38hs1pgtI_EdmmXg',
      'B3dVENuO0EApPZrGn3Qw27p9reY86YIpngS3nSJ4c9E',
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAI',
    )
    const appSide = await deriveBridgeSessionKeyV3(
      key1,
      PUB_2,
      PUB_1,
      PUB_2,
      'extension',
      false,
    )
    const clientSide = await deriveBridgeSessionKeyV3(
      key2,
      PUB_1,
      PUB_1,
      PUB_2,
      'extension',
      false,
    )
    expect(appSide).toBe('IPu5GRll4CGMT5K4TVWpALjSTcnqaIGq7n2SaBGyxzI=')
    expect(clientSide).toBe(appSide)
    await expect(
      deriveBridgeSessionKeyV3(key1, PUB_2, PUB_1, PUB_2, 'extension', true),
    ).resolves.toBe('dpXCK7NpbdgaNwRVzsMi5xiqf7/9nZJxM60dKKt+/XE=')
    await expect(
      deriveBridgeSessionKeyV3(key1, PUB_2, PUB_1, PUB_2, 'cli', false),
    ).resolves.toBe('z5izUTarOtQkn6f1uOCPRB/OKXTP+zuTuekvSZXn6e4=')
    // v1 historique inchangée (vecteur existant ci-dessus).
    expect(appSide).not.toBe(
      'dLDLNh1/Uqu5I4yl3sDo+gjfBVomAj8NCF4EYZOFAOs=',
    )
  })

  it('la forme pair-begin refuse absent/<3/>3, clé invalide et recover CLI, sans compter', () => {
    const base = { id: 'x', type: 'pair-begin', publicKey: PUB_1 }
    expect(validateBridgePairBeginForm(base)).toEqual({
      error: 'pairing-version',
    })
    expect(
      validateBridgePairBeginForm({ ...base, protocolVersion: 2 }),
    ).toEqual({ error: 'pairing-version' })
    expect(
      validateBridgePairBeginForm({ ...base, protocolVersion: 4 }),
    ).toEqual({ error: 'pairing-version' })
    expect(
      validateBridgePairBeginForm({
        ...base,
        protocolVersion: 3,
        publicKey: 'AAAA',
      }),
    ).toEqual({ error: 'pairing-key' })
    expect(
      validateBridgePairBeginForm({
        ...base,
        protocolVersion: 3,
        client: 'cli',
        recover: true,
      }),
    ).toEqual({ error: 'pairing-key' })
    expect(
      validateBridgePairBeginForm({
        ...base,
        protocolVersion: 3,
        client: 'inconnu',
      }),
    ).toEqual({ error: 'pairing-key' })
    const valid = validateBridgePairBeginForm({
      ...base,
      protocolVersion: 3,
      extensionId: 'abc\n123',
      extensionName: 'Coffre',
    })
    expect(valid).toMatchObject({
      kind: 'extension',
      recover: false,
      clientPublicKey: PUB_1,
      extensionName: 'Coffre',
    })
  })

  it('limite : 5 bien formés par fenêtre et par kind, refus sans prolongation, fenêtre expirée rouverte', () => {
    const limiter = new BridgePairingAttemptLimiter()
    const t0 = 1_000_000
    // Forme invalide : validate échoue, tryAcquire n’est jamais appelé
    // (ordre forme → quota de handlePairBegin) — aucun compte consommé.
    expect(
      validateBridgePairBeginForm({ publicKey: 'AAAA', protocolVersion: 3 }),
    ).toEqual({ error: 'pairing-key' })
    for (let index = 0; index < 5; index++) {
      expect(limiter.tryAcquire('extension', t0)).toBe(true)
    }
    expect(limiter.tryAcquire('extension', t0 + 60_000)).toBe(false)
    // Le refus ne prolonge pas la fenêtre ancrée au premier essai.
    expect(
      limiter.tryAcquire('extension', t0 + BRIDGE_PAIRING_ATTEMPT_WINDOW_MS - 1),
    ).toBe(false)
    // Compteur CLI indépendant.
    expect(limiter.tryAcquire('cli', t0 + 60_000)).toBe(true)
    // Fenêtre expirée : nouvel essai accepté (le compteur en mémoire est
    // réinitialisé au redémarrage de l’application par construction).
    expect(
      limiter.tryAcquire('extension', t0 + BRIDGE_PAIRING_ATTEMPT_WINDOW_MS),
    ).toBe(true)
  })
})
