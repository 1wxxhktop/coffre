import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { loadSettings } from './lib/settings'
import { loadLocale } from './lib/i18n'
import { loadPublicSuffixList } from './lib/publicSuffixList'
import { currentWindowChrome } from './lib/windowChrome'
import { isMobileRuntime } from './lib/platform'

// Dans l’application desktop, la barre de titre est intégrée à la fenêtre :
// macOS garde les feux de circulation natifs en surcouche, Windows utilise une
// barre dessinée par l’application.
const windowChrome = currentWindowChrome()
if (windowChrome === 'macos') {
  document.documentElement.classList.add('is-tauri-macos')
}
if (windowChrome === 'windows') {
  document.documentElement.classList.add('is-tauri-windows')
}
if (isMobileRuntime()) {
  document.documentElement.classList.add('is-tauri-mobile')
}

// Applique le thème avant le premier rendu pour éviter un flash sombre.
const initialSettings = loadSettings()
const systemLight =
  window.matchMedia?.('(prefers-color-scheme: dark)').matches === false
const initialTheme =
  initialSettings.theme === 'system'
    ? systemLight
      ? 'light'
      : 'dark'
    : initialSettings.theme
document.documentElement.dataset.theme = initialTheme
document.documentElement.style.colorScheme = initialTheme
// U12 : densité et taille du texte dès le premier rendu, comme le thème.
document.documentElement.dataset.density = initialSettings.density
document.documentElement.dataset.textSize = initialSettings.textSize

// U26 : quand la langue enregistrée est l'anglais, son catalogue (chunk
// séparé, précaché hors ligne par le service worker) est chargé avant le
// premier rendu pour ne montrer aucun flash en français. En cas d'échec,
// l'application démarre en français plutôt que de rester bloquée.
async function start(): Promise<void> {
  // U23 : la mini-fenêtre arrive avec ?window=quick. Elle ne monte ni
  // VaultProvider ni le déchiffrement : seul le thème et la langue des
  // réglages existants sont lus.
  if (new URLSearchParams(window.location.search).get('window') === 'quick') {
    const [{ SettingsProvider }, { I18nProvider }, { QuickWindow }] =
      await Promise.all([
        import('./state/SettingsProvider'),
        import('./state/I18nProvider'),
        import('./components/QuickWindow'),
      ])
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <SettingsProvider>
          <I18nProvider>
            <QuickWindow />
          </I18nProvider>
        </SettingsProvider>
      </StrictMode>,
    )
    return
  }
  let launchLanguage = initialSettings.language
  try {
    await loadLocale(launchLanguage)
  } catch {
    // Repli : `I18nProvider` réessaiera et gardera le français en attendant.
    launchLanguage = 'fr'
  }
  // Attribut lang correct dès le premier rendu (lecteurs d'écran inclus),
  // sans attendre l'effet de `I18nProvider`.
  document.documentElement.lang =
    launchLanguage === 'en' || launchLanguage === 'es' ? launchLanguage : 'fr'
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

// P22 : le chunk de la Public Suffix List complète démarre dès l'entrée,
// sans bloquer le premier rendu — publicSuffix.ts sert le repli réduit
// tant qu'il n'est pas arrivé, pour les correspondances d'affichage
// uniquement : les validations RP-ID attendent ce chunk et échouent
// fermées si son chargement échoue.
void loadPublicSuffixList()

void start()
