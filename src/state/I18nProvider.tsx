import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react'
import {
  intlLocale,
  isLocaleLoaded,
  loadLocale,
  setActiveLocale,
  translate,
  type Locale,
  type MessageKey,
  type Translate,
} from '../lib/i18n'
import { translateText } from '../lib/i18n-text'
import { useSettings } from './SettingsProvider'

interface I18nContextValue {
  locale: Locale
  intl: string
  t: Translate
  /** Traduction par texte source, pour les écrans en cours de migration. */
  tt: (text: string) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

/** Fournit la langue courante et le traducteur à toute l'application. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  const desiredLocale = settings.language
  // Catalogue anglais en mémoire ? `main.tsx` le charge avant le premier
  // rendu quand il est déjà la langue enregistrée : aucun flash au départ.
  const [enReady, setEnReady] = useState(() => isLocaleLoaded(desiredLocale))

  useEffect(() => {
    if (desiredLocale !== 'en') return
    if (isLocaleLoaded('en')) return
    let cancelled = false
    void loadLocale('en')
      .then(() => {
        if (!cancelled) setEnReady(true)
      })
      .catch(() => {
        // Échec du chunk (cache du service worker abîmé) : l'interface
        // reste en français plutôt qu'à moitié traduite ou bloquée.
      })
    return () => {
      cancelled = true
    }
  }, [desiredLocale])

  // Préchargement différé du catalogue anglais (déjà précaché par le
  // service worker) pour que le changement de langue soit immédiat.
  useEffect(() => {
    if (isLocaleLoaded('en')) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void loadLocale('en')
        .then(() => {
          if (!cancelled) setEnReady(true)
        })
        .catch(() => undefined)
    }, 2000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  // Tant que l'anglais n'est pas chargé, on affiche le français en entier :
  // pas de mélange des langues ni d'écran qui clignote.
  const locale: Locale =
    desiredLocale === 'en' && !enReady && !isLocaleLoaded('en')
      ? 'fr'
      : desiredLocale

  useLayoutEffect(() => {
    setActiveLocale(locale)
  }, [locale])

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  )

  const tt = useCallback((text: string) => translateText(locale, text), [locale])

  return (
    <I18nContext.Provider value={{ locale, intl: intlLocale(locale), t, tt }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext)
  if (!context) throw new Error('useI18n doit être utilisé dans I18nProvider')
  return context
}
