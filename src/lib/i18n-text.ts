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

export function registerEnText(catalog: Record<string, string>): void {
  enText = catalog
}

export function isEnTextLoaded(): boolean {
  return enText !== null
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

/** Traduit un texte source ; renvoie le texte tel quel s'il est inconnu (ou si le catalogue anglais n'est pas encore chargé). */
export function translateText(locale: 'fr' | 'en', text: string): string {
  return locale === 'en' ? enText?.[text] ?? text : text
}
