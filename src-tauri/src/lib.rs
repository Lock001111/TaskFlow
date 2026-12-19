use serde::Serialize;
use std::fs::File;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopUpdateStatus {
    status: String, // "idle" | "downloading" | "installing" | "error"
    progress: u8,
    downloaded_bytes: u64,
    total_bytes: u64,
    version: String,
    error: Option<String>,
}

impl Default for DesktopUpdateStatus {
    fn default() -> Self {
        Self {
            status: "idle".to_string(),
            progress: 0,
            downloaded_bytes: 0,
            total_bytes: 0,
            version: String::new(),
            error: None,
        }
    }
}

struct DesktopState {
    minimize_to_tray: AtomicBool,
    update_in_progress: AtomicBool,
    update_status: Mutex<DesktopUpdateStatus>,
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

fn is_allowed_update_url(raw: &str) -> bool {
    let Ok(url) = tauri::Url::parse(raw.trim()) else {
        return false;
    };
    if url.scheme() != "https" {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let h = host.to_ascii_lowercase();
    h == "github.com"
        || h.ends_with(".github.com")
        || h == "githubusercontent.com"
        || h.ends_with(".githubusercontent.com")
}

fn sanitize_version_for_filename(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-' || *c == '_')
        .collect();
    if cleaned.is_empty() {
        "latest".to_string()
    } else {
        cleaned.chars().take(32).collect()
    }
}

fn set_and_emit_update_status(app: &AppHandle, status: DesktopUpdateStatus) {
    if let Ok(mut guard) = app.state::<DesktopState>().update_status.lock() {
        *guard = status.clone();
    }
    let _ = app.emit("taskflow://desktop-update-progress", status);
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn show_quick_add_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("quick-add") {
        let _ = window.center();
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = window.emit("taskflow://quick-add-reset", ());
        return;
    }

    let mut builder = WebviewWindowBuilder::new(
        app,
        "quick-add",
        WebviewUrl::App("index.html?window=quick-add".into()),
    )
    .title("Catat Tugas Baru — TaskFlow Pro")
    .inner_size(460.0, 480.0)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .always_on_top(true)
    .center()
    .skip_taskbar(true)
    .visible(true);

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = match builder.icon(icon) {
            Ok(with_icon) => with_icon,
            Err(_) => return,
        };
    }

    if let Ok(window) = builder.build() {
        let _ = window.set_focus();
    }
}

fn emit_tray_action(app: &AppHandle, action: &str) {
    show_main_window(app);
    let _ = app.emit("taskflow://tray-action", action.to_string());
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
fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|e| e.to_string())?;
    Ok(manager.is_enabled().unwrap_or(enabled))
}

#[tauri::command]
fn set_minimize_to_tray(state: State<'_, DesktopState>, enabled: bool) -> bool {
    state.minimize_to_tray.store(enabled, Ordering::Relaxed);
    enabled
}

#[tauri::command]
fn hide_quick_add_window(app: AppHandle) {
    if let Some(window) = app.get_webview_window("quick-add") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn submit_quick_add_task(app: AppHandle, payload_json: String) -> Result<(), String> {
    let _ = app.emit_to("main", "taskflow://quick-add-submit", payload_json);
    if let Some(window) = app.get_webview_window("quick-add") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn get_desktop_update_status(state: State<'_, DesktopState>) -> DesktopUpdateStatus {
    state
        .update_status
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

fn download_installer_to_temp(
    app: &AppHandle,
    url: &str,
    version: &str,
) -> Result<(PathBuf, bool), String> {
    let is_msi = url.to_ascii_lowercase().split('?').next().unwrap_or("").ends_with(".msi");
    let ext = if is_msi { "msi" } else { "exe" };
    let safe_ver = sanitize_version_for_filename(version);
    let target_path = std::env::temp_dir().join(format!("TaskFlowPro-v{safe_ver}-windows-setup.{ext}"));

    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(60))
        .redirects(6)
        .build();

    let response = agent
        .get(url)
        .set("User-Agent", "TaskFlowPro-Desktop-Updater/1.0")
        .call()
        .map_err(|e| format!("Gagal terhubung ke server unduhan: {e}"))?;

    if response.status() >= 400 {
        return Err(format!("Server mengembalikan status HTTP {}.", response.status()));
    }

    let total_bytes: u64 = response
        .header("Content-Length")
        .and_then(|v| v.trim().parse::<u64>().ok())
        .unwrap_or(0);

    let mut reader = response.into_reader();
    let mut file = File::create(&target_path)
        .map_err(|e| format!("Gagal membuat file sementara installer: {e}"))?;

    let mut buffer = [0u8; 32 * 1024];
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();

    loop {
        let bytes_read = reader
            .read(&mut buffer)
            .map_err(|e| format!("Unduhan terputus: {e}"))?;
        if bytes_read == 0 {
            break;
        }
        file.write_all(&buffer[..bytes_read])
            .map_err(|e| format!("Gagal menyimpan data installer: {e}"))?;
        downloaded += bytes_read as u64;

        if last_emit.elapsed() >= Duration::from_millis(80) {
            let progress = if total_bytes > 0 {
                ((downloaded as f64 / total_bytes as f64) * 100.0).min(99.0) as u8
            } else {
                0
            };
            set_and_emit_update_status(
                app,
                DesktopUpdateStatus {
                    status: "downloading".to_string(),
                    progress,
                    downloaded_bytes: downloaded,
                    total_bytes,
                    version: version.to_string(),
                    error: None,
                },
            );
            last_emit = Instant::now();
        }
    }

    file.flush()
        .map_err(|e| format!("Gagal menyelesaikan penulisan file installer: {e}"))?;

    // Reject tiny HTML error pages
    if downloaded < 100 * 1024 {
        let _ = std::fs::remove_file(&target_path);
        return Err("File installer tidak valid atau berukuran terlalu kecil.".to_string());
    }

    Ok((target_path, is_msi))
}

#[tauri::command]
fn download_and_install_desktop_update(
    app: AppHandle,
    state: State<'_, DesktopState>,
    url: String,
    version: String,
) -> Result<(), String> {
    let trimmed_url = url.trim().to_string();
    if !is_allowed_update_url(&trimmed_url) {
        return Err("URL pembaruan tidak valid. Hanya rilis resmi GitHub (https) yang diizinkan.".to_string());
    }

    if state
        .update_in_progress
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("Proses unduhan pembaruan sedang berjalan.".to_string());
    }

    let clean_version = version.trim().to_string();
    set_and_emit_update_status(
        &app,
        DesktopUpdateStatus {
            status: "downloading".to_string(),
            progress: 0,
            downloaded_bytes: 0,
            total_bytes: 0,
            version: clean_version.clone(),
            error: None,
        },
    );

    let app_handle = app.clone();
    std::thread::spawn(move || {
        match download_installer_to_temp(&app_handle, &trimmed_url, &clean_version) {
            Ok((installer_path, is_msi)) => {
                set_and_emit_update_status(
                    &app_handle,
                    DesktopUpdateStatus {
                        status: "installing".to_string(),
                        progress: 100,
                        downloaded_bytes: installer_path.metadata().map(|m| m.len()).unwrap_or(0),
                        total_bytes: installer_path.metadata().map(|m| m.len()).unwrap_or(0),
                        version: clean_version.clone(),
                        error: None,
                    },
                );

                // Launch installer in passive in-place update mode so existing files are overwritten
                // without triggering an interactive "Uninstall before installing" prompt.
                let spawn_result = if is_msi {
                    Command::new("msiexec")
                        .arg("/i")
                        .arg(&installer_path)
                        .arg("/passive")
                        .spawn()
                } else {
                    Command::new(&installer_path)
                        .args(["/P", "/UPDATE", "/R"])
                        .spawn()
                };

                match spawn_result {
                    Ok(_) => {
                        // Give WebView a brief moment to render the "installing" state, then exit
                        // so Windows releases the lock on the running TaskFlow Pro executable.
                        std::thread::sleep(Duration::from_millis(450));
                        app_handle.exit(0);
                    }
                    Err(e) => {
                        app_handle
                            .state::<DesktopState>()
                            .update_in_progress
                            .store(false, Ordering::SeqCst);
                        set_and_emit_update_status(
                            &app_handle,
                            DesktopUpdateStatus {
                                status: "error".to_string(),
                                progress: 0,
                                downloaded_bytes: 0,
                                total_bytes: 0,
                                version: clean_version,
                                error: Some(format!("Gagal menjalankan installer pembaruan: {e}")),
                            },
                        );
                    }
                }
            }
            Err(err_msg) => {
                app_handle
                    .state::<DesktopState>()
                    .update_in_progress
                    .store(false, Ordering::SeqCst);
                set_and_emit_update_status(
                    &app_handle,
                    DesktopUpdateStatus {
                        status: "error".to_string(),
                        progress: 0,
                        downloaded_bytes: 0,
                        total_bytes: 0,
                        version: clean_version,
                        error: Some(err_msg),
                    },
                );
            }
        }
    });

    Ok(())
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
            update_in_progress: AtomicBool::new(false),
            update_status: Mutex::new(DesktopUpdateStatus::default()),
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
            hide_quick_add_window,
            submit_quick_add_task,
            get_desktop_update_status,
            download_and_install_desktop_update,
            send_desktop_notification,
            open_external_url,
        ])
        .setup(|app| {
            let quick_add_item =
                MenuItem::with_id(app, "quick_add", "+ Tambah Tugas Baru", true, None::<&str>)?;
            let myday_item =
                MenuItem::with_id(app, "myday", "Fokus Hari Ini", true, None::<&str>)?;
            let calendar_item =
                MenuItem::with_id(app, "calendar", "Kalender Jadwal", true, None::<&str>)?;
            let sync_item =
                MenuItem::with_id(app, "sync", "Sinkronisasi Sekarang", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Exit", true, None::<&str>)?;

            let sep = PredefinedMenuItem::separator(app)?;

            let menu = Menu::with_items(
                app,
                &[
                    &quick_add_item,
                    &myday_item,
                    &calendar_item,
                    &sync_item,
                    &sep,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .tooltip("TaskFlow Pro")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quick_add" => show_quick_add_window(app),
                    "myday" => emit_tray_action(app, "myday"),
                    "calendar" => emit_tray_action(app, "calendar"),
                    "sync" => emit_tray_action(app, "sync"),
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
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
                if window.label() == "quick-add" {
                    api.prevent_close();
                    let _ = window.hide();
                    return;
                }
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
