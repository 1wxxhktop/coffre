import { describe, expect, it } from 'vitest'
import { loginPasswordAndTotpTogether } from './totpColocation'
import type { LoginItem, NoteItem } from './types'

const TOTP_URI =
  'otpauth://totp/GitHub?secret=JBSWY3DPEHPK3PXP&issuer=GitHub'

function login(extra: Partial<LoginItem> = {}): LoginItem {
  return {
    id: 'login-1',
    vaultId: 'v1',
    type: 'login',
    title: 'GitHub',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    username: 'ada@example.com',
    password: 'mot-de-passe-test',
    urls: ['https://github.com/login'],
    totp: TOTP_URI,
    ...extra,
  }
}

function note(): NoteItem {
  return {
    id: 'note-1',
    vaultId: 'v1',
    type: 'note',
    title: 'Note',
    favorite: false,
    notes: '',
    tags: [],
    customFields: [],
    attachments: [],
    deletedAt: null,
    expiresAt: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

describe('P21 — mot de passe et code 2FA au même endroit', () => {
  it('signale une connexion portant mot de passe et secret TOTP', () => {
    expect(loginPasswordAndTotpTogether(login())).toBe(true)
  })

  it('ne signale pas un mot de passe seul, sans TOTP', () => {
    expect(loginPasswordAndTotpTogether(login({ totp: '' }))).toBe(false)
    expect(loginPasswordAndTotpTogether(login({ totp: '   ' }))).toBe(false)
  })

  it('ne signale pas un TOTP seul, sans mot de passe', () => {
    expect(loginPasswordAndTotpTogether(login({ password: '' }))).toBe(false)
  })

  it('ne signale pas les autres types d’éléments', () => {
    expect(loginPasswordAndTotpTogether(note())).toBe(false)
  })
})
