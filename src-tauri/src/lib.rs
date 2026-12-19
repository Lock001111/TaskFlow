use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

struct DesktopState {
    minimize_to_tray: AtomicBool,
    autostart_item: Mutex<Option<CheckMenuItem<Wry>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopInfo {
    version: String,
    platform: String,
    autostart_enabled: bool,
    minimize_to_tray: bool,
}

fn is_allowed_oauth_popup(url: &tauri::Url) -> bool {
    let raw = url.as_str();
    if raw.is_empty() || raw == "about:blank" || url.scheme() == "about" {
        return true;
    }
    if let Some(host) = url.host_str() {
        let h = host.to_ascii_lowercase();
        if h == "accounts.google.com"
            || h == "apis.google.com"
            || h == "firebaseapp.com"
            || h.ends_with(".firebaseapp.com")
            || h == "web.app"
            || h.ends_with(".web.app")
            || h == "tauri.localhost"
            || h == "localhost"
            || h == "127.0.0.1"
        {
            return true;
        }
    }
    false
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn emit_tray_action(app: &AppHandle, action: &str) {
    show_main_window(app);
    let _ = app.emit("taskflow://tray-action", action.to_string());
}

fn update_autostart_checkmark(state: &DesktopState, enabled: bool) {
    if let Ok(guard) = state.autostart_item.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_checked(enabled);
        }
    }
}

#[tauri::command]
fn get_desktop_info(app: AppHandle, state: State<'_, DesktopState>) -> DesktopInfo {
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    DesktopInfo {
        version: app.package_info().version.to_string(),
        platform: std::env::consts::OS.to_string(),
        autostart_enabled,
        minimize_to_tray: state.minimize_to_tray.load(Ordering::Relaxed),
    }
}

#[tauri::command]
fn get_autostart_enabled(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart_enabled(
    app: AppHandle,
    state: State<'_, DesktopState>,
    enabled: bool,
) -> Result<bool, String> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|e| e.to_string())?;
    let actual = manager.is_enabled().unwrap_or(enabled);
    update_autostart_checkmark(&state, actual);
    Ok(actual)
}

#[tauri::command]
fn set_minimize_to_tray(state: State<'_, DesktopState>, enabled: bool) -> bool {
    state.minimize_to_tray.store(enabled, Ordering::Relaxed);
    enabled
}

#[tauri::command]
fn send_desktop_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return Err("Hanya URL http/https yang diizinkan.".to_string());
    }
    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(DesktopState {
            minimize_to_tray: AtomicBool::new(true),
            autostart_item: Mutex::new(None),
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_desktop_info,
            get_autostart_enabled,
            set_autostart_enabled,
            set_minimize_to_tray,
            send_desktop_notification,
            open_external_url,
        ])
        .setup(|app| {
            let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);

            let show_item = MenuItem::with_id(app, "show", "Buka TaskFlow Pro", true, None::<&str>)?;
            let quick_add_item =
                MenuItem::with_id(app, "quick_add", "+ Tambah Tugas Baru", true, None::<&str>)?;
            let myday_item =
                MenuItem::with_id(app, "myday", "Fokus Hari Ini", true, None::<&str>)?;
            let calendar_item =
                MenuItem::with_id(app, "calendar", "Kalender Jadwal", true, None::<&str>)?;
            let sync_item =
                MenuItem::with_id(app, "sync", "Sinkronisasi Sekarang", true, None::<&str>)?;
            let autostart_item = CheckMenuItem::with_id(
                app,
                "autostart",
                "Mulai Otomatis Saat Windows Menyala",
                true,
                autostart_enabled,
                None::<&str>,
            )?;
            let quit_item =
                MenuItem::with_id(app, "quit", "Keluar Sepenuhnya", true, None::<&str>)?;

            let sep1 = PredefinedMenuItem::separator(app)?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let sep3 = PredefinedMenuItem::separator(app)?;

            let menu = Menu::with_items(
                app,
                &[
                    &show_item,
                    &sep1,
                    &quick_add_item,
                    &myday_item,
                    &calendar_item,
                    &sync_item,
                    &sep2,
                    &autostart_item,
                    &sep3,
                    &quit_item,
                ],
            )?;

            if let Ok(mut guard) = app.state::<DesktopState>().autostart_item.lock() {
                *guard = Some(autostart_item.clone());
            }

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .tooltip("TaskFlow Pro")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main_window(app),
                    "quick_add" => emit_tray_action(app, "quick-add"),
                    "myday" => emit_tray_action(app, "myday"),
                    "calendar" => emit_tray_action(app, "calendar"),
                    "sync" => emit_tray_action(app, "sync"),
                    "autostart" => {
                        let manager = app.autolaunch();
                        let current = manager.is_enabled().unwrap_or(false);
                        let target = !current;
                        let result = if target {
                            manager.enable()
                        } else {
                            manager.disable()
                        };
                        if result.is_ok() {
                            let actual = manager.is_enabled().unwrap_or(target);
                            let state = app.state::<DesktopState>();
                            update_autostart_checkmark(&state, actual);
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            tray_builder.build(app)?;

            // Start hidden to tray when launched automatically at Windows login
            let launched_autostart = std::env::args().any(|arg| arg == "--autostart");
            let popup_app_handle = app.handle().clone();

            let mut main_builder =
                WebviewWindowBuilder::new(app.handle(), "main", WebviewUrl::App("index.html".into()))
                    .title("TaskFlow Pro")
                    .inner_size(1200.0, 800.0)
                    .min_inner_size(420.0, 560.0)
                    .resizable(true)
                    .fullscreen(false)
                    .center()
                    .visible(!launched_autostart)
                    .on_new_window(move |url, _features| {
                        // Allow Firebase Auth / Google OAuth popups (including initial about:blank)
                        // so window.opener postMessage handshake succeeds inside WebView2.
                        if is_allowed_oauth_popup(&url) {
                            return NewWindowResponse::Allow;
                        }
                        if url.scheme() == "http" || url.scheme() == "https" {
                            let _ = popup_app_handle
                                .opener()
                                .open_url(url.as_str(), None::<&str>);
                        }
                        NewWindowResponse::Deny
                    });

            if let Some(icon) = app.default_window_icon().cloned() {
                main_builder = main_builder.icon(icon)?;
            }

            main_builder.build()?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.app_handle().state::<DesktopState>();
                if state.minimize_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running TaskFlow Pro desktop application");
}
