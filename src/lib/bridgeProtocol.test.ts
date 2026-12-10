import { describe, expect, it } from 'vitest'
import {
  BridgeCryptoError,
  createBridgeKeyPair,
  decryptBridgePayload,
  deriveBridgeSessionKey,
  encryptBridgePayload,
  bridgePairingCode,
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

  it('génère un code d’appairage à six chiffres', () => {
    for (let index = 0; index < 20; index++) {
      expect(bridgePairingCode()).toMatch(/^\d{6}$/)
    }
  })
})
