/**
 * Normalisation des exclusions par site.
 *
 * Les listes stockées ne contiennent que des domaines, jamais des URL, des
 * chemins ni des identifiants. Le domaine retenu est le domaine enregistrable
 * de la Public Suffix List partagée avec l'application et Rust
 * (src/lib/publicSuffix.ts ; liste active : complète après chargement
 * dans l'application, le service worker, le popup et les options, repli
 * réduit synchrone avant ce chargement et en permanence dans le content
 * script IIFE, dont les décisions locales sont revérifiées par le service
 * worker). La normalisation qui produit une clé persistée attend la liste
 * complète — voir la garde de saveSettings (settings.ts), qui refuse
 * nommément sans liste chargée : login.example.com et www.example.com
 * deviennent example.com. Les clés déjà stockées restent comparables :
 * isSiteExcluded renormalise l'entrée et l'hôte avant comparaison.
 */
import { registrableDomain as pslRegistrableDomain } from '../src/lib/publicSuffix'

function hostOf(value: string): string {
  const raw = value.trim()
  if (!raw) return ''
  try {
    return new URL(
      /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`,
    ).hostname
      .toLowerCase()
      .replace(/\.$/, '')
  } catch {
    return ''
  }
}

/** Domaine enregistrable usuel, sans `www`, IP ni port. */
export function siteKey(value: string): string {
  const raw = hostOf(value) || value.trim().toLowerCase()
  const host = raw.replace(/^www\./, '').replace(/^\.+|\.+$/g, '')
  if (!host) return ''
  if (
    host === 'localhost' ||
    host.includes(':') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
  ) {
    return host
  }
  const labels = host.split('.').filter(Boolean)
  if (labels.length <= 1) return host
  // Suffixe public seul (pslRegistrableDomain null) : l'hôte fait foi,
  // comme avant pour github.io ou sch.uk.
  return pslRegistrableDomain(host) ?? host
}

export function normalizeExclusions(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  const sites = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string') continue
    const key = siteKey(value)
    if (key) sites.add(key)
    if (sites.size >= 500) break
  }
  return [...sites]
}

export function isSiteExcluded(entries: string[], host: string): boolean {
  const target = siteKey(host)
  if (!target) return false
  return entries.some((entry) => {
    const value = siteKey(entry)
    return Boolean(value) && (target === value || target.endsWith(`.${value}`))
  })
}
