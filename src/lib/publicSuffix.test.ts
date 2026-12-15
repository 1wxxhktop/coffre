import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  isPublicSuffix,
  isPublicSuffixListLoaded,
  publicSuffixOf,
  registrableDomain,
} from './publicSuffix'
import { loadPublicSuffixList } from './publicSuffixList'

interface PublicSuffixVector {
  host: string
  publicSuffix: string | null
  registrableDomain: string | null
  isPublicSuffix: boolean
  note: string
}

const vectors = JSON.parse(
  readFileSync('test-vectors/public-suffix.json', 'utf8'),
) as { description: string; cases: PublicSuffixVector[] }

describe('publicSuffix — vecteurs officiels PSL (P22)', () => {
  beforeAll(async () => {
    await loadPublicSuffixList()
  })

  it('charge le jeu complet paresseux', () => {
    expect(isPublicSuffixListLoaded()).toBe(true)
    expect(vectors.cases.length).toBe(32)
  })

  for (const vector of vectors.cases) {
    it(`${vector.host || '(vide)'} : ${vector.note}`, () => {
      expect(registrableDomain(vector.host)).toBe(vector.registrableDomain)
      expect(isPublicSuffix(vector.host)).toBe(vector.isPublicSuffix)
      expect(publicSuffixOf(vector.host)).toBe(vector.publicSuffix)
    })
  }
})

describe('publicSuffix — repli synchrone avant chargement', () => {
  it('utilise le jeu réduit tant que le chargeur paresseux n a pas tourné', async () => {
    vi.resetModules()
    const fresh = await import('./publicSuffix')
    expect(fresh.isPublicSuffixListLoaded()).toBe(false)
    expect(fresh.registrableDomain('x.k12.ca.us')).toBe('ca.us')
    expect(fresh.registrableDomain('test.sch.uk')).toBe('test.sch.uk')
    const loader = await import('./publicSuffixList')
    await loader.loadPublicSuffixList()
    expect(fresh.isPublicSuffixListLoaded()).toBe(true)
    expect(fresh.registrableDomain('x.k12.ca.us')).toBe('x.k12.ca.us')
    expect(fresh.registrableDomain('test.sch.uk')).toBeNull()
  })
})
describe('générateur PSL — refus des sources incomplètes (P22 audit)', () => {
  const target = 'src/lib/public-suffix-list.json'

  function runGenerator(sourceText: string) {
    const dir = mkdtempSync(join(tmpdir(), 'coffre-psl-'))
    const source = join(dir, 'public_suffix_list.dat')
    writeFileSync(source, sourceText)
    const before = readFileSync(target, 'utf8')
    const result = spawnSync(
      process.execPath,
      ['scripts/update-public-suffix-list.mjs', '--source', source],
      { encoding: 'utf8' },
    )
    return { result, before, after: readFileSync(target, 'utf8') }
  }

  it('refuse une source sans en-têtes VERSION/COMMIT, sans écrire le jeu généré', () => {
    const { result, before, after } = runGenerator(
      '// ===BEGIN ICANN DOMAINS===\ncom\n// ===END ICANN DOMAINS===\n// ===BEGIN PRIVATE DOMAINS===\n// ===END PRIVATE DOMAINS===\n',
    )
    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/VERSION\/COMMIT/)
    expect(after).toBe(before)
  })

  it('refuse une source sans marqueurs BEGIN/END ICANN et PRIVATE, sans écrire le jeu généré', () => {
    const { result, before, after } = runGenerator(
      '// VERSION: 2026-01-01\n// COMMIT: abc123\ncom\n',
    )
    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/Marqueurs de section/)
    expect(after).toBe(before)
  })
})
