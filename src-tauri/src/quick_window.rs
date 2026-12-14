//! Mini-fenêtre d’accès rapide (U23) : seconde fenêtre Tauri « quick ».
//!
//! Créée à la demande par Rust (aucune surface au repos), protégée des
//! captures quand le système le permet, centrée sur l’écran du curseur
//! (repli : écran principal). Elle ne reçoit ni coffre, ni secret : la
//! fenêtre principale exécute copie et déverrouillage, et cette fenêtre
//! ne parle qu’en événements ciblés sans charge utile secrète. Sa
//! capacité (capabilities/quick.json) lui refuse coffre, presse-papiers,
//! trousseau et biométrie.

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Emitter, Manager, Runtime, WindowEvent};

pub const QUICK_LABEL: &str = "quick";
pub const EVENT_QUICK_SEARCH: &str = "coffre:quick-search";

/// Mode porté par Rust : `classic` = ancien comportement (fenêtre
/// principale + recherche), sinon mini-fenêtre (nouveau défaut U23).
pub struct QuickWindowState {
    classic: AtomicBool,
}

impl Default for QuickWindowState {
    fn default() -> Self {
        Self {
            classic: AtomicBool::new(false),
        }
    }
}

fn parse_mode(mode: &str) -> Result<bool, String> {
    match mode {
        "mini" => Ok(false),
        "classic" => Ok(true),
        _ => Err("Mode de recherche rapide inconnu.".into()),
    }
}

fn is_classic<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.try_state::<QuickWindowState>()
        .map(|state| state.classic.load(Ordering::Relaxed))
        .unwrap_or(false)
}

#[tauri::command]
pub fn quick_set_mode(
    state: tauri::State<'_, QuickWindowState>,
    mode: String,
) -> Result<(), String> {
    let classic = parse_mode(&mode)?;
    state.classic.store(classic, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
pub fn quick_hide(app: AppHandle) {
    hide_quick(&app);
}

pub fn hide_quick<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(QUICK_LABEL) {
        let _ = window.hide();
    }
}

/// Ancien comportement : fenêtre principale au premier plan, recherche
/// focalisée par l’événement historique.
fn activate_classic<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit(EVENT_QUICK_SEARCH, ());
}

/// Point d’entrée du raccourci global et de l’entrée de recherche de
/// l’icône de barre de menus : le mode choisi dans les réglages fait foi.
pub fn activate<R: Runtime>(app: &AppHandle<R>) {
    if is_classic(app) {
        activate_classic(app);
    } else {
        show_quick(app);
    }
}

#[cfg(desktop)]
fn show_quick<R: Runtime>(app: &AppHandle<R>) {
    use tauri::{WebviewUrl, WebviewWindowBuilder};

    let window = match app.get_webview_window(QUICK_LABEL) {
        Some(window) => window,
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
                    eprintln!("Mini-fenêtre indisponible : {error}");
                    return;
                }
            }
        }
    };

    position_on_cursor_screen(app, &window);
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    let _ = app.emit_to(QUICK_LABEL, "coffre:quick-opened", ());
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
        let x = origin.x + ((area.width.saturating_sub(size.width)) / 2) as i32;
        let slack = area.height.saturating_sub(size.height) as i32;
        let y = origin.y + (slack / 3).max(0);
        if window.set_position(PhysicalPosition::new(x, y)).is_ok() {
            return;
        }
    }
    let _ = window.center();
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
            hide_quick(app);
        }
        WindowEvent::Focused(false) => {
            let visible = app
                .get_webview_window(QUICK_LABEL)
                .and_then(|window| window.is_visible().ok())
                .unwrap_or(false);
            if visible {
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
    use super::parse_mode;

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
}
