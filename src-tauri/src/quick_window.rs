//! Mini-fenêtre d’accès rapide (U23) : seconde fenêtre Tauri « quick ».
//!
//! Créée à la demande par Rust (aucune surface au repos), protégée des
//! captures quand le système le permet, centrée sur l’écran du curseur
//! (repli : écran principal). Elle ne reçoit ni coffre, ni secret : la
//! fenêtre principale exécute copie et déverrouillage, et cette fenêtre
//! ne parle qu’en événements ciblés sans charge utile secrète. Sa
//! capacité (capabilities/quick.json) lui refuse coffre, presse-papiers,
//! trousseau et biométrie.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, Runtime, WindowEvent};

pub const QUICK_LABEL: &str = "quick";
pub const EVENT_QUICK_SEARCH: &str = "coffre:quick-search";

/// Mode porté par Rust : `classic` = ancien comportement (fenêtre
/// principale + recherche), sinon mini-fenêtre (nouveau défaut U23).
/// `mode_synced` reste faux tant que le pont JS n’a pas porté le réglage
/// persisté : avant cette première synchronisation, l’activation retombe
/// sur le classique et n’ouvre jamais la mini à tort.
pub struct QuickWindowState {
    classic: AtomicBool,
    mode_synced: AtomicBool,
    mini_ready: AtomicBool,
    pending_open: AtomicBool,
    open_generation: AtomicU64,
}

impl Default for QuickWindowState {
    fn default() -> Self {
        Self {
            classic: AtomicBool::new(false),
            mode_synced: AtomicBool::new(false),
            mini_ready: AtomicBool::new(false),
            pending_open: AtomicBool::new(false),
            open_generation: AtomicU64::new(0),
        }
    }
}

/// Repli borné de l’attente de préparation JS à la première création.
const READY_TIMEOUT_MS: u128 = 1500;
const READY_POLL_MS: u64 = 25;

#[derive(Debug, PartialEq, Eq)]
enum Activation {
    Classic,
    Mini,
}

/// Routage avant première synchronisation : sans mode connu, jamais la
/// mini (le réglage persisté peut être `classic`).
fn resolve_activation(mode_synced: bool, classic: bool) -> Activation {
    if !mode_synced || classic {
        Activation::Classic
    } else {
        Activation::Mini
    }
}

/// Une ouverture en attente s’affiche dès la préparation JS, ou au
/// timeout borné (affichage quand même, état demandé au montage).
fn should_show_pending(ready: bool, elapsed_ms: u128, timeout_ms: u128) -> bool {
    ready || elapsed_ms >= timeout_ms
}

fn parse_mode(mode: &str) -> Result<bool, String> {
    match mode {
        "mini" => Ok(false),
        "classic" => Ok(true),
        _ => Err("Mode de recherche rapide inconnu.".into()),
    }
}

fn activation<R: Runtime>(app: &AppHandle<R>) -> Activation {
    app.try_state::<QuickWindowState>()
        .map(|state| {
            resolve_activation(
                state.mode_synced.load(Ordering::Relaxed),
                state.classic.load(Ordering::Relaxed),
            )
        })
        .unwrap_or(Activation::Classic)
}

#[tauri::command]
pub fn quick_set_mode(
    state: tauri::State<'_, QuickWindowState>,
    mode: String,
) -> Result<(), String> {
    let classic = parse_mode(&mode)?;
    state.classic.store(classic, Ordering::Relaxed);
    state.mode_synced.store(true, Ordering::Relaxed);
    Ok(())
}

/// Le pont confirme que la mini-fenêtre a enregistré ses écouteurs et
/// demandé l’état courant : une première ouverture en attente peut
/// s’afficher.
#[tauri::command]
pub fn quick_ready(state: tauri::State<'_, QuickWindowState>) {
    state.mini_ready.store(true, Ordering::Relaxed);
}

#[tauri::command]
pub fn quick_hide(app: AppHandle) {
    hide_quick(&app);
}

pub fn hide_quick<R: Runtime>(app: &AppHandle<R>) {
    // Invalide toute ouverture en attente : elle ne doit pas réafficher
    // la fenêtre après un masquage (verrouillage conjoint compris).
    if let Some(state) = app.try_state::<QuickWindowState>() {
        state.open_generation.fetch_add(1, Ordering::Relaxed);
    }
    if let Some(window) = app.get_webview_window(QUICK_LABEL) {
        let _ = window.hide();
    }
}

/// Ancien comportement : fenêtre principale au premier plan, recherche
/// focalisée par l’événement historique.
fn activate_classic<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        // Tauri n’expose pas « unminimize » sur Android (pas de fenêtre
        // minimisable) : l’appel n’y est pas compilé, le reste suit.
        #[cfg(not(target_os = "android"))]
        {
            let _ = window.unminimize();
        }
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit(EVENT_QUICK_SEARCH, ());
}

/// Point d’entrée du raccourci global et de l’entrée de recherche de
/// l’icône de barre de menus : le mode choisi dans les réglages fait foi.
pub fn activate<R: Runtime>(app: &AppHandle<R>) {
    match activation(app) {
        Activation::Classic => activate_classic(app),
        Activation::Mini => show_quick(app),
    }
}

#[cfg(desktop)]
fn show_quick_window<R: Runtime>(app: &AppHandle<R>, window: &tauri::WebviewWindow<R>) {
    // Le pont de main marque la mini visible avant le blur de main
    // provoque par la focalisation (exemption blur-lock, U23).
    let _ = app.emit_to("main", "coffre:quick-opening", ());
    position_on_cursor_screen(app, window);
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let _ = app.emit_to(QUICK_LABEL, "coffre:quick-opened", ());
}

#[cfg(desktop)]
fn show_quick<R: Runtime>(app: &AppHandle<R>) {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    // Ouverture deja en attente (premiere creation) : le thread
    // d'attente affichera la fenetre ; ne pas empiler un second.
    let pending = app
        .try_state::<QuickWindowState>()
        .map(|state| state.pending_open.load(Ordering::Relaxed))
        .unwrap_or(false);
    if pending {
        return;
    }

    let window = match app.get_webview_window(QUICK_LABEL) {
        // Fenetre deja chargee (reutilisee masquee) : affichage immediat,
        // ses ecouteurs sont enregistres depuis longtemps.
        Some(window) => {
            show_quick_window(app, &window);
            return;
        }
        None => {
            let built = WebviewWindowBuilder::new(
                app,
                QUICK_LABEL,
                WebviewUrl::App("index.html?window=quick".into()),
            )
            .title("Coffre — Recherche rapide")
            .inner_size(680.0, 440.0)
            .resizable(false)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible(false)
            .content_protected(true)
            .build();
            match built {
                Ok(window) => window,
                Err(error) => {
                    eprintln!("Mini-fenetre indisponible : {error}");
                    return;
                }
            }
        }
    };
    let _ = &window;

    // Premiere creation : la WebView charge en arriere-plan. Attendre
    // sa preparation (quick_ready via le pont) avant d'afficher, avec
    // un repli borne : au timeout, afficher quand meme (la mini demande
    // l'etat courant au montage, coffre:quick-opened peut etre perdu).
    let generation = app
        .try_state::<QuickWindowState>()
        .map(|state| {
            state.pending_open.store(true, Ordering::Relaxed);
            state.open_generation.load(Ordering::Relaxed)
        })
        .unwrap_or(0);
    let handle = app.clone();
    std::thread::spawn(move || {
        let start = Instant::now();
        loop {
            let (ready, generation_ok) = match handle.try_state::<QuickWindowState>() {
                Some(state) => (
                    state.mini_ready.load(Ordering::Relaxed),
                    state.open_generation.load(Ordering::Relaxed) == generation,
                ),
                None => (false, true),
            };
            if !generation_ok {
                if let Some(state) = handle.try_state::<QuickWindowState>() {
                    state.pending_open.store(false, Ordering::Relaxed);
                }
                return;
            }
            if should_show_pending(ready, start.elapsed().as_millis(), READY_TIMEOUT_MS) {
                break;
            }
            std::thread::sleep(Duration::from_millis(READY_POLL_MS));
        }
        if let Some(state) = handle.try_state::<QuickWindowState>() {
            if state.open_generation.load(Ordering::Relaxed) != generation {
                state.pending_open.store(false, Ordering::Relaxed);
                return;
            }
            state.pending_open.store(false, Ordering::Relaxed);
        }
        if let Some(window) = handle.get_webview_window(QUICK_LABEL) {
            show_quick_window(&handle, &window);
        }
    });
}

#[cfg(not(desktop))]
fn show_quick<R: Runtime>(_app: &AppHandle<R>) {}

#[cfg(desktop)]
fn position_on_cursor_screen<R: Runtime>(app: &AppHandle<R>, window: &tauri::WebviewWindow<R>) {
    use tauri::PhysicalPosition;

    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|point| app.monitor_from_point(point.x, point.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());
    if let Some(monitor) = monitor
        && let Ok(size) = window.outer_size()
    {
        let origin = monitor.position();
        let area = monitor.size();
        let (x, y) = quick_window_position(
            (origin.x, origin.y),
            (area.width, area.height),
            (size.width, size.height),
        );
        if window.set_position(PhysicalPosition::new(x, y)).is_ok() {
            return;
        }
    }
    let _ = window.center();
}

/// Position physique de la mini-fenêtre sur un écran : centrée
/// horizontalement, au tiers supérieur verticalement. Une fenêtre plus
/// grande que l’écran est plaquée à l’origine de l’écran (saturation).
#[cfg(desktop)]
fn quick_window_position(
    monitor_origin: (i32, i32),
    monitor_size: (u32, u32),
    window_size: (u32, u32),
) -> (i32, i32) {
    let x = monitor_origin.0 + ((monitor_size.0.saturating_sub(window_size.0)) / 2) as i32;
    let slack = monitor_size.1.saturating_sub(window_size.1) as i32;
    let y = monitor_origin.1 + (slack / 3).max(0);
    (x, y)
}

/// Événements de la mini-fenêtre : fermeture interceptée (masquage) et
/// perte de focus (masquage + effacement côté interface ; le verrouillage
/// conjoint éventuel est décidé par la fenêtre principale, qui connaît le
/// réglage « verrouiller à la perte de focus »).
pub fn handle_window_event<R: Runtime>(app: &AppHandle<R>, label: &str, event: &WindowEvent) {
    if label != QUICK_LABEL {
        return;
    }
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            // Purge avant masquage : l'emission part avant le hide.
            // Residuel : pas d'acquittement synchrone possible ; la
            // WebView masquee recoit l'evenement et purge a reception,
            // et resetForOpen au prochain ouverture sert de filet.
            let _ = app.emit_to(QUICK_LABEL, "coffre:quick-purge", ());
            hide_quick(app);
        }
        WindowEvent::Focused(false) => {
            let visible = app
                .get_webview_window(QUICK_LABEL)
                .and_then(|window| window.is_visible().ok())
                .unwrap_or(false);
            if visible {
                let _ = app.emit_to(QUICK_LABEL, "coffre:quick-purge", ());
                let _ = app.emit_to(QUICK_LABEL, "coffre:quick-blurred", ());
                hide_quick(app);
                let _ = app.emit_to("main", "coffre:quick-focus-lost", ());
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    #[cfg(desktop)]
    use super::quick_window_position;
    use super::{
        Activation, READY_TIMEOUT_MS, parse_mode, resolve_activation, should_show_pending,
    };

    #[test]
    fn modes_reconnus() {
        assert_eq!(parse_mode("mini"), Ok(false));
        assert_eq!(parse_mode("classic"), Ok(true));
    }

    #[test]
    fn mode_inconnu_refuse() {
        assert!(parse_mode("").is_err());
        assert!(parse_mode("fenetre").is_err());
        assert!(parse_mode("MINI").is_err());
    }
    #[cfg(desktop)]
    #[test]
    fn position_centree_au_tiers_superieur() {
        assert_eq!(
            quick_window_position((0, 0), (1920, 1080), (680, 440)),
            (620, 213)
        );
        assert_eq!(
            quick_window_position((-1920, 0), (1920, 1080), (680, 440)),
            (-1300, 213)
        );
    }

    #[cfg(desktop)]
    #[test]
    fn position_saturee_si_fenetre_plus_grande_que_l_ecran() {
        assert_eq!(
            quick_window_position((100, 50), (320, 200), (680, 440)),
            (100, 50)
        );
    }

    #[test]
    fn routage_avant_synchro_reste_classic() {
        assert_eq!(resolve_activation(false, false), Activation::Classic);
        assert_eq!(resolve_activation(false, true), Activation::Classic);
        assert_eq!(resolve_activation(true, true), Activation::Classic);
        assert_eq!(resolve_activation(true, false), Activation::Mini);
    }

    #[test]
    fn attente_premiere_ouverture_prete_ou_timeout() {
        assert!(should_show_pending(true, 0, READY_TIMEOUT_MS));
        assert!(!should_show_pending(false, 10, READY_TIMEOUT_MS));
        assert!(should_show_pending(
            false,
            READY_TIMEOUT_MS,
            READY_TIMEOUT_MS
        ));
    }
}
