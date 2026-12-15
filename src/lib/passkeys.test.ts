import { describe, expect, it, vi } from 'vitest'
import { decodeCbor, type CborValue } from './cbor'
import { sha256 } from './crypto'
import {
  createPasskey,
  decodeClientData,
  derSignatureToRaw,
  fromBase64Url,
  isValidRpId,
  PasskeyError,
  signPasskey,
  type CreatedPasskey,
} from './passkeys'
import { emptyDraft, type PasskeyItem } from './types'
import { isPublicSuffixListLoaded } from './publicSuffix'

// Échec de chargement simulé (audit P22) : drapeau basculé par le test
// « échec du chargement », délégation réelle sinon.
const pslFailure = vi.hoisted(() => ({ enabled: false }))
vi.mock('./publicSuffixList', async (importOriginal) => {
  const original = await importOriginal<typeof import('./publicSuffixList')>()
  return {
    ...original,
    ensurePublicSuffixListLoaded: async () => {
      if (pslFailure.enabled) {
        throw new original.PublicSuffixListUnavailableError()
      }
      return original.ensurePublicSuffixListLoaded()
    },
  }
})

function base64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function toItem(created: CreatedPasskey): PasskeyItem {
  return {
    ...emptyDraft('passkey', 'v_test'),
    ...created,
    rpId: 'example.com',
    userName: 'ada@example.com',
    id: 'i_passkey',
    vaultId: 'v_test',
    title: 'Passkey · example.com',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as PasskeyItem
}

async function verifyAssertion(created: CreatedPasskey, assertion: {
  authenticatorData: string
  clientDataJSON: string
  signature: string
}): Promise<boolean> {
  const cose = decodeCbor(base64(created.publicKeyCose)) as Map<
    CborValue,
    CborValue
  >
  const x = cose.get(-2) as Uint8Array
  const y = cose.get(-3) as Uint8Array
  const raw = concat(Uint8Array.of(0x04), x, y)
  const key = await crypto.subtle.importKey(
    'raw',
    raw as BufferSource,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  )
  const authData = fromBase64Url(assertion.authenticatorData)
  const client = fromBase64Url(assertion.clientDataJSON)
  const signature = derSignatureToRaw(fromBase64Url(assertion.signature))
  return crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    signature as BufferSource,
    concat(authData, await sha256(client)) as BufferSource,
  )
}

describe('RP ID WebAuthn', () => {
  it('avant chargement, une validation en attente se résout avec la liste complète et rejette test.sch.uk', async () => {
    // Fenêtre fail-open corrigée (audit P22) : la validation part alors que
    // le chunk complet n'est pas encore arrivé — elle l'attend au lieu de
    // décider sur le repli réduit (qui accepte test.sch.uk et k12.ca.us).
    const pending = isValidRpId('test.sch.uk', 'https://foo.test.sch.uk')
    expect(isPublicSuffixListLoaded()).toBe(false)
    await expect(pending).resolves.toBe(false)
    expect(isPublicSuffixListLoaded()).toBe(true)
    await expect(
      isValidRpId('k12.ca.us', 'https://x.k12.ca.us'),
    ).resolves.toBe(false)
    await expect(
      isValidRpId('x.k12.ca.us', 'https://x.k12.ca.us'),
    ).resolves.toBe(true)
  })

  it('accepte le domaine exact et ses sous-domaines', async () => {
    await expect(
      isValidRpId('example.com', 'https://example.com'),
    ).resolves.toBe(true)
    await expect(
      isValidRpId('example.com', 'https://login.example.com'),
    ).resolves.toBe(true)
    await expect(
      isValidRpId('localhost', 'http://localhost:1420'),
    ).resolves.toBe(true)
  })

  it('refuse les suffixes publics, les IP et les autres domaines', async () => {
    await expect(isValidRpId('com', 'https://example.com')).resolves.toBe(false)
    await expect(
      isValidRpId('github.io', 'https://user.github.io'),
    ).resolves.toBe(false)
    await expect(
      isValidRpId('127.0.0.1', 'http://127.0.0.1:1420'),
    ).resolves.toBe(false)
    await expect(
      isValidRpId('evil.com', 'https://example.com'),
    ).resolves.toBe(false)
    await expect(
      isValidRpId('ample.com', 'https://example.com'),
    ).resolves.toBe(false)
    await expect(
      isValidRpId('example.com', 'http://example.com'),
    ).rejects.toThrow(PasskeyError)
  })

  it('échec du chargement du chunk = refus fermé nommé, jamais le repli', async () => {
    pslFailure.enabled = true
    try {
      await expect(
        isValidRpId('example.com', 'https://example.com'),
      ).rejects.toThrow(PasskeyError)
      await expect(
        isValidRpId('example.com', 'https://example.com'),
      ).rejects.toThrow(/indisponible/)
      await expect(
        createPasskey({
          rpId: 'example.com',
          origin: 'https://example.com',
          challenge: 'Y2hhbGxlbmdlLTE',
          userName: 'ada@example.com',
        }),
      ).rejects.toThrow(PasskeyError)
    } finally {
      pslFailure.enabled = false
    }
  })
})

describe('passkeys ES256', () => {
  it('crée une attestation none vérifiable', async () => {
    const created = await createPasskey({
      rpId: 'example.com',
      origin: 'https://login.example.com',
      challenge: 'Y2hhbGxlbmdlLTE',
      userName: 'ada@example.com',
      userHandle: 'dXNlci0x',
    })
    expect(created.credentialId).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(created.userHandle).toBe('dXNlci0x')
    expect(created.signCount).toBe(0)

    const client = decodeClientData(created.clientDataJSON)
    expect(client).toMatchObject({
      type: 'webauthn.create',
      challenge: 'Y2hhbGxlbmdlLTE',
      origin: 'https://login.example.com',
    })

    const attestation = decodeCbor(
      fromBase64Url(created.attestationObject),
    ) as Map<CborValue, CborValue>
    expect(attestation.get('fmt')).toBe('none')
    const authData = attestation.get('authData') as Uint8Array
    expect(authData.length).toBeGreaterThan(100)
    // rpIdHash = SHA-256("example.com")
    const rpHash = await sha256(new TextEncoder().encode('example.com'))
    expect(authData.slice(0, 32)).toEqual(rpHash)
  })

  it('signe une assertion DER vérifiable sans exposer la clé privée', async () => {
    const created = await createPasskey({
      rpId: 'example.com',
      origin: 'https://login.example.com',
      challenge: 'Y3JlYXRl',
      userName: 'ada@example.com',
    })
    const item = toItem(created)

    const assertion = await signPasskey(item, {
      rpId: 'example.com',
      origin: 'https://login.example.com',
      challenge: 'YXNzZXJ0',
    })
    expect(assertion.credentialId).toBe(created.credentialId)
    expect(assertion.signCount).toBe(0)
    expect(decodeClientData(assertion.clientDataJSON)).toMatchObject({
      type: 'webauthn.get',
      challenge: 'YXNzZXJ0',
    })
    await expect(verifyAssertion(created, assertion)).resolves.toBe(true)

    await expect(
      signPasskey(item, {
        rpId: 'evil.com',
        origin: 'https://evil.com',
        challenge: 'YXNzZXJ0',
      }),
    ).rejects.toBeInstanceOf(PasskeyError)
  })

  it('refuse une création pour un RP ID non autorisé', async () => {
    await expect(
      createPasskey({
        rpId: 'github.io',
        origin: 'https://user.github.io',
        challenge: 'Y3JlYXRl',
        userName: 'ada',
      }),
    ).rejects.toBeInstanceOf(PasskeyError)
  })
})
