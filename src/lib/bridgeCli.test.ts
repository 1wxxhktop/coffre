import { describe, expect, it, vi } from 'vitest'
import {
  cliKindAllows,
  handleCliBridgePayload,
  type CliBridgeContext,
} from './bridgeCli'
import type { VaultItem } from './types'

function login(overrides: Record<string, unknown> = {}): VaultItem {
  return {
    id: 'item-1',
    vaultId: 'vault-1',
    type: 'login',
    title: 'GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [{ label: 'Projet', value: 'perso', secret: false }],
    attachments: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    username: 'ada',
    password: 'mot-de-passe-1',
    urls: ['https://github.com'],
    totp: 'otpauth://totp/GitHub?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&digits=8&period=30',
    ...overrides,
  } as unknown as VaultItem
}

function context(items: VaultItem[]): CliBridgeContext & {
  recordActivity: ReturnType<typeof vi.fn>
} {
  return {
    items,
    vaults: [{ id: 'vault-1', name: 'Perso' }] as unknown as CliBridgeContext['vaults'],
    recordActivity: vi.fn(async () => undefined),
  }
}

describe('cloisonnement kind de session (cliKindAllows)', () => {
  it('autorise chaque kind sur ses propres types', () => {
    expect(cliKindAllows('cli', 'cli-get')).toBe(true)
    expect(cliKindAllows('cli', 'cli-list')).toBe(true)
    expect(cliKindAllows('cli', 'cli-totp')).toBe(true)
    expect(cliKindAllows('extension', 'search')).toBe(true)
    expect(cliKindAllows('extension', 'fill')).toBe(true)
    expect(cliKindAllows('extension', 'status')).toBe(true)
  })

  it('refuse les types CLI à une session extension', () => {
    expect(cliKindAllows('extension', 'cli-get')).toBe(false)
    expect(cliKindAllows('extension', 'cli-list')).toBe(false)
    expect(cliKindAllows('extension', 'cli-totp')).toBe(false)
  })

  it('refuse les types extension à une session CLI (écriture, passkeys)', () => {
    for (const type of [
      'search',
      'fill',
      'save-login',
      'save-card',
      'save-identity',
      'record-generated-password',
      'passkey-create',
      'passkey-get',
      'check-login',
    ]) {
      expect(cliKindAllows('cli', type)).toBe(false)
    }
  })

  it('refuse les types inconnus ou non chaîne dans les deux sens', () => {
    expect(cliKindAllows('cli', 'inconnu')).toBe(false)
    expect(cliKindAllows('extension', 'inconnu')).toBe(false)
    expect(cliKindAllows('cli', undefined)).toBe(false)
    expect(cliKindAllows('extension', 42)).toBe(false)
  })
})

describe('pont CLI (cli-list / cli-get / cli-totp)', () => {
  it('liste sans aucun secret et journalise', async () => {
    const ctx = context([
      login(),
      login({ id: 'item-2', title: 'Supprimé', deletedAt: '2026-01-01T00:00:00.000Z' }),
    ])
    const result = await handleCliBridgePayload({ type: 'cli-list' }, ctx)
    expect(result).toEqual({
      type: 'cli-list-result',
      ok: true,
      items: [{ id: 'item-1', type: 'login', title: 'GitHub', username: 'ada' }],
    })
    expect(JSON.stringify(result)).not.toContain('mot-de-passe-1')
    expect(ctx.recordActivity).toHaveBeenCalledWith('cli-access', 'list', 'cli')
  })

  it('révèle uniquement le champ demandé et journalise avant envoi', async () => {
    const order: string[] = []
    const ctx = context([login()])
    ctx.recordActivity.mockImplementation(async () => {
      order.push('activity')
    })
    const result = (await handleCliBridgePayload(
      { type: 'cli-get', query: 'github', field: 'password' },
      ctx,
    )) as { value?: string }
    order.push('result')
    expect(result.value).toBe('mot-de-passe-1')
    expect(order).toEqual(['activity', 'result'])
    expect(ctx.recordActivity).toHaveBeenCalledWith('cli-access', 'get:GitHub', 'cli')

    const username = await handleCliBridgePayload(
      { type: 'cli-get', query: 'ada', field: 'username' },
      ctx,
    )
    expect(username).toMatchObject({ ok: true, value: 'ada' })
    const custom = await handleCliBridgePayload(
      { type: 'cli-get', query: 'item-1', field: 'projet' },
      ctx,
    )
    expect(custom).toMatchObject({ ok: true, value: 'perso' })
  })

  it('refuse les champs hors liste fermée (secret TOTP, clé privée…)', async () => {
    const ctx = context([login()])
    for (const field of ['totp', 'privateKey', 'cardNumber']) {
      const result = await handleCliBridgePayload(
        { type: 'cli-get', query: 'github', field },
        ctx,
      )
      expect(result).toMatchObject({ ok: false, error: 'field-not-found' })
    }
    expect(ctx.recordActivity).not.toHaveBeenCalled()
  })

  it('renvoie la chaîne vide avec succès pour un champ connu absent ou non chaîne', async () => {
    // Sémantique alignée sur field_value côté CLI local : absent/non-chaîne
    // vaut "" (succès, journalisé), pas field-not-found.
    const ctx = context([login({ password: undefined, username: 123, notes: null })])
    await expect(
      handleCliBridgePayload(
        { type: 'cli-get', query: 'github', field: 'password' },
        ctx,
      ),
    ).resolves.toMatchObject({ type: 'cli-result', ok: true, value: '' })
    await expect(
      handleCliBridgePayload(
        { type: 'cli-get', query: 'github', field: 'username' },
        ctx,
      ),
    ).resolves.toMatchObject({ ok: true, value: '' })
    await expect(
      handleCliBridgePayload(
        { type: 'cli-get', query: 'github', field: 'notes' },
        ctx,
      ),
    ).resolves.toMatchObject({ ok: true, value: '' })
    expect(ctx.recordActivity).toHaveBeenCalledTimes(3)
    expect(ctx.recordActivity).toHaveBeenCalledWith(
      'cli-access',
      'get:GitHub',
      'cli',
    )

    // Un champ personnalisé inconnu reste introuvable (named_field_value).
    const inconnu = await handleCliBridgePayload(
      { type: 'cli-get', query: 'github', field: 'champ-inconnu' },
      ctx,
    )
    expect(inconnu).toMatchObject({ ok: false, error: 'field-not-found' })
    expect(ctx.recordActivity).toHaveBeenCalledTimes(3)
  })

  it('calcule le TOTP côté application sans exposer le secret', async () => {
    const ctx = context([login()])
    const result = await handleCliBridgePayload(
      { type: 'cli-totp', query: 'github' },
      ctx,
    )
    expect(result).toMatchObject({ ok: true })
    const value = (result as { value: string }).value
    expect(value).toMatch(/^\d{8}$|^\d{6}$/)
    expect(JSON.stringify(result)).not.toContain('GEZDGNBVGY3TQOJQ')
    expect(ctx.recordActivity).toHaveBeenCalledWith('cli-access', 'totp:GitHub', 'cli')
  })

  it('refuse un fichier qui ne correspond pas au coffre déverrouillé', async () => {
    const ctx = context([login()])
    const result = await handleCliBridgePayload(
      { type: 'cli-list', vaultIds: ['vault-autre'] },
      ctx,
    )
    expect(result).toMatchObject({ ok: false, error: 'vault-mismatch' })
    expect(ctx.recordActivity).not.toHaveBeenCalled()
  })

  it('ignore les éléments en corbeille et les recherches vides', async () => {
    const ctx = context([login({ deletedAt: '2026-01-01T00:00:00.000Z' })])
    await expect(
      handleCliBridgePayload({ type: 'cli-get', query: 'github' }, ctx),
    ).resolves.toMatchObject({ ok: false, error: 'not-found' })
    await expect(
      handleCliBridgePayload({ type: 'cli-get', query: ' ' }, ctx),
    ).resolves.toMatchObject({ ok: false, error: 'not-found' })
  })
})