import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')

describe('A19 — extension bandeau sûr, jetons unifiés et copie rapide', () => {
  it('donne le style primaire et le focus initial à Annuler sur le bandeau anti-hameçonnage', () => {
    const menuHtml = read('../../extension/menu.html')
    const menuTs = read('../../extension/menu.ts')
    expect(menuHtml).toMatch(
      /id="phishing-cancel"[^>]*class="[^"]*button--primary[^"]*"/,
    )
    expect(menuHtml).toMatch(
      /id="phishing-continue"[^>]*class="[^"]*button--secondary[^"]*"/,
    )
    expect(menuTs).toContain('phishingCancel.focus()')
  })

  it('supprime le linear-gradient de l’en-tête et les glyphes bruts de popup.html', () => {
    const popupCss = read('../../extension/popup.css')
    const popupHtml = read('../../extension/popup.html')
    expect(popupCss).not.toMatch(/\.header\s*\{[^}]*linear-gradient/s)
    expect(popupHtml).not.toContain('▤')
    expect(popupHtml).not.toContain('⚙')
    expect(popupHtml).not.toContain('>×<')
  })

  it('propose la copie rapide 1-clic dans chaque résultat de popup.ts', () => {
    const popupTs = read('../../extension/popup.ts')
    expect(popupTs).toContain("quick.className = 'result__quick'")
    expect(popupTs).toContain("addQuickCopy('username', 'details_username')")
    expect(popupTs).toContain("addQuickCopy('password', 'details_password')")
    expect(popupTs).toContain("if (entry.hasTotp) addQuickCopy('totp', 'details_totp')")
  })
})
