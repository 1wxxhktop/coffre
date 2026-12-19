/**
 * Traductions par texte source pour les écrans en cours de migration.
 *
 * Les écrans déjà structurés utilisent des clés (`i18n.ts`). Ce catalogue
 * permet de traduire les chaînes existantes sans renommer toutes les clés
 * d'un coup ; une chaîne absente reste en français.
 *
 * Le catalogue anglais vit dans `i18n-text-en.ts`, chargé à la demande
 * (U26) : ce module ne contient que le registre, pour ne pas peser sur le
 * fichier principal. Précaché par le service worker, il reste disponible
 * hors ligne après un changement de langue.
 */
let enText: Record<string, string> | null = null
let enTextLoading: Promise<void> | null = null
let esText: Record<string, string> | null = null
let esTextLoading: Promise<void> | null = null

export function registerEnText(catalog: Record<string, string>): void {
  enText = catalog
}

export function registerEsText(catalog: Record<string, string>): void {
  esText = catalog
}

export function isEnTextLoaded(): boolean {
  return enText !== null
}

export function isEsTextLoaded(): boolean {
  return esText !== null
}

export function loadEnTextCatalog(): Promise<void> {
  if (enText) return Promise.resolve()
  enTextLoading ??= import('./i18n-text-en')
    .then((module) => {
      registerEnText(module.EN_TEXT)
    })
    .finally(() => {
      enTextLoading = null
    })
  return enTextLoading
}

export function loadEsTextCatalog(): Promise<void> {
  if (esText) return Promise.resolve()
  esTextLoading ??= import('./i18n-text-es')
    .then((module) => {
      registerEsText(module.ES_TEXT)
    })
    .finally(() => {
      esTextLoading = null
    })
  return esTextLoading
}

/** Traduit un texte source ; renvoie le texte tel quel s'il est inconnu (ou si le catalogue cible n'est pas encore chargé). */
export function translateText(locale: 'fr' | 'en' | 'es', text: string): string {
  if (locale === 'en') return enText?.[text] ?? text
  if (locale === 'es') return esText?.[text] ?? text
  return text
}
