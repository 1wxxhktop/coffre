// @vitest-environment node
/**
 * P20 — protocole d’appairage et de preuve du mode Web.
 * Le code est lié aux deux clés publiques (une substitution change le code),
 * la preuve fraîche est liée au défi et à la méthode, un rejeu est refusé.
 */
import { describe, expect, it } from 'vitest'
import {
  bridgeRandomId,
  createBridgeKeyPair,
  deriveBridgeSessionKey,
} from './bridgeProtocol'
import {
  WEB_PROOF_MAX_PENDING,
  WEB_PROOF_METHODS,
  WEB_PROOF_TTL_MS,
  computeWebPairingCode,
  createWebProofLedger,
  createWebProof,
  isP256PublicKey,
  verifyWebProof,
} from './webBridgeProtocol'

async function pairedKeys() {
  const app = await createBridgeKeyPair()
  const ext = await createBridgeKeyPair()
  const other = await createBridgeKeyPair()
  const appKey = await deriveBridgeSessionKey(app.privateKey, app.publicKey, ext.publicKey)
  const extKey = await deriveBridgeSessionKey(ext.privateKey, ext.publicKey, app.publicKey)
  expect(extKey).toBe(appKey)
  return { app, ext, other, appKey, extKey }
}

describe('P20 — code d’appairage lié aux deux clés publiques', () => {
  it('vecteur P20 inchangé après extraction de la réduction partagée (P19)', async () => {
    // Transcript trié des scalaires 1 et 2 : la délégation à
    // computeBridgePairingCode ne change ni le hash ni le code.
    await expect(
      computeWebPairingCode(
        'BGsX0fLhLEJH+Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT+NC4v4af5uO5+tKfA+eFivOM1drMV7Oy7ZAaDe/UfU=',
        'BHzyexiNA09+ilI4AwS1GsPAiWnid/IbNaYLSPxHZpl4B3dVENuO0EApPZrGn3Qw27p9reY86YIpngS3nSJ4c9E=',
      ),
    ).resolves.toBe('979053')
  })

  it('identique des deux côtés, quel que soit l’ordre des arguments', async () => {
    const { app, ext } = await pairedKeys()
    const fromApp = await computeWebPairingCode(app.publicKey, ext.publicKey)
    const fromExt = await computeWebPairingCode(ext.publicKey, app.publicKey)
    expect(fromExt).toBe(fromApp)
    expect(fromApp).toMatch(/^\d{6}$/)
  })

  it('une clé substituée donne un code différent', async () => {
    const { app, ext, other } = await pairedKeys()
    const nominal = await computeWebPairingCode(app.publicKey, ext.publicKey)
    const substitutedExt = await computeWebPairingCode(app.publicKey, other.publicKey)
    const substitutedApp = await computeWebPairingCode(other.publicKey, ext.publicKey)
    expect(substitutedExt).not.toBe(nominal)
    expect(substitutedApp).not.toBe(nominal)
  })

  it('isP256PublicKey accepte les clés réelles et refuse le reste', async () => {
    const { app } = await pairedKeys()
    expect(isP256PublicKey(app.publicKey)).toBe(true)
    expect(isP256PublicKey('')).toBe(false)
    expect(isP256PublicKey('AAAA')).toBe(false)
    expect(isP256PublicKey(null)).toBe(false)
    expect(isP256PublicKey(42)).toBe(false)
  })
})

describe('P20 — preuve fraîche par défi', () => {
  it('une preuve nominale est acceptée pour son défi et sa méthode', async () => {
    const { appKey, extKey } = await pairedKeys()
    const challenge = bridgeRandomId() + bridgeRandomId()
    const proof = await createWebProof(appKey, challenge, 'search')
    expect(await verifyWebProof(extKey, proof, challenge, 'search')).toBe('ok')
  })

  it('le rejeu d’une même enveloppe pour un nouveau défi est refusé', async () => {
    const { appKey, extKey } = await pairedKeys()
    const challenge = bridgeRandomId() + bridgeRandomId()
    const proof = await createWebProof(appKey, challenge, 'saveLogin')
    const freshChallenge = bridgeRandomId() + bridgeRandomId()
    expect(await verifyWebProof(extKey, proof, freshChallenge, 'saveLogin')).toBe('invalid')
  })

  it('une preuve pour une autre méthode est refusée', async () => {
    const { appKey, extKey } = await pairedKeys()
    const challenge = bridgeRandomId() + bridgeRandomId()
    const proof = await createWebProof(appKey, challenge, 'search')
    expect(await verifyWebProof(extKey, proof, challenge, 'fill')).toBe('invalid')
  })

  it('la méthode status (statut prouvé) est acceptée pour elle seulement', async () => {
    const { appKey, extKey } = await pairedKeys()
    expect(WEB_PROOF_METHODS).toContain('status')
    const challenge = bridgeRandomId() + bridgeRandomId()
    const proof = await createWebProof(appKey, challenge, 'status')
    expect(await verifyWebProof(extKey, proof, challenge, 'status')).toBe('ok')
    expect(await verifyWebProof(extKey, proof, challenge, 'search')).toBe(
      'invalid',
    )
  })

  it('une clé substituée ne peut pas prouver (indéchiffrable)', async () => {
    const { app, ext, other } = await pairedKeys()
    const substituteKey = await deriveBridgeSessionKey(
      other.privateKey,
      other.publicKey,
      ext.publicKey,
    )
    const challenge = bridgeRandomId() + bridgeRandomId()
    const proof = await createWebProof(substituteKey, challenge, 'search')
    const appKey = await deriveBridgeSessionKey(app.privateKey, app.publicKey, ext.publicKey)
    expect(await verifyWebProof(appKey, proof, challenge, 'search')).toBe('undecryptable')
    expect(app.publicKey).toBeTruthy()
  })
})
describe('registre des preuves côté application (Q13)', () => {
  it('deux preuves concurrentes de la même méthode autorisent deux appels', () => {
    // Badge et menu cherchent en même temps : la seconde preuve ne doit pas
    // écraser la première (l’un des deux appels recevait une liste vide).
    const ledger = createWebProofLedger()
    ledger.grant('search', 1_000)
    ledger.grant('search', 1_001)
    expect(ledger.consume('search', 1_002)).toBe(true)
    expect(ledger.consume('search', 1_003)).toBe(true)
    expect(ledger.consume('search', 1_004)).toBe(false)
  })

  it('une preuve ne sert qu’une fois et seulement pour sa méthode', () => {
    const ledger = createWebProofLedger()
    ledger.grant('search', 0)
    expect(ledger.consume('fill', 1)).toBe(false)
    expect(ledger.consume('search', 1)).toBe(true)
    expect(ledger.consume('search', 2)).toBe(false)
  })

  it('une preuve expirée est refusée', () => {
    const ledger = createWebProofLedger()
    ledger.grant('fill', 0)
    expect(ledger.consume('fill', WEB_PROOF_TTL_MS + 1)).toBe(false)
    ledger.grant('fill', 0)
    expect(ledger.consume('fill', WEB_PROOF_TTL_MS)).toBe(true)
  })

  it('les preuves en attente restent bornées', () => {
    const ledger = createWebProofLedger()
    for (let index = 0; index < WEB_PROOF_MAX_PENDING + 5; index += 1) {
      ledger.grant('search', index)
    }
    let granted = 0
    while (ledger.consume('search', 100)) granted += 1
    expect(granted).toBe(WEB_PROOF_MAX_PENDING)
  })

  it('le verrouillage efface toutes les preuves', () => {
    const ledger = createWebProofLedger()
    ledger.grant('search', 0)
    ledger.grant('fill', 0)
    ledger.clear()
    expect(ledger.consume('search', 1)).toBe(false)
    expect(ledger.consume('fill', 1)).toBe(false)
  })
})
