use serde::{Deserialize, Serialize};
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

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SavedWindowState {
    maximized: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopNotificationActionPayload {
    action: String, // "complete" | "snooze" | "open"
    task_id: String,
    kind: String,
    snooze_minutes: u32,
    tag: String,
}

struct DesktopState {
    minimize_to_tray: AtomicBool,
    update_in_progress: AtomicBool,
    update_status: Mutex<DesktopUpdateStatus>,
    last_maximized: AtomicBool,
    pending_maximize: AtomicBool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopInfo {
    version: String,
    platform: String,
    autostart_enabled: bool,
    minimize_to_tray: bool,
}

fn window_state_path(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| dir.join("window-state.json"))
}

fn load_window_state(app: &AppHandle) -> SavedWindowState {
    let Some(path) = window_state_path(app) else {
        return SavedWindowState::default();
    };
    let Ok(content) = std::fs::read_to_string(path) else {
        return SavedWindowState::default();
    };
    serde_json::from_str::<SavedWindowState>(&content).unwrap_or_default()
}

fn save_window_state(app: &AppHandle, maximized: bool) {
    let Some(path) = window_state_path(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&SavedWindowState { maximized }) {
        let _ = std::fs::write(path, json);
    }
}

fn sync_main_window_maximized_state(app: &AppHandle, window: &tauri::Window) {
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    if !window.is_visible().unwrap_or(false) {
        return;
    }
    let is_max = window.is_maximized().unwrap_or(false);
    let state = app.state::<DesktopState>();
    let prev = state.last_maximized.swap(is_max, Ordering::Relaxed);
    if prev != is_max {
        save_window_state(app, is_max);
    }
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

fn is_valid_github_repo_slug(repo: &str) -> bool {
    let mut parts = repo.split('/');
    let Some(owner) = parts.next() else {
        return false;
    };
    let Some(name) = parts.next() else {
        return false;
    };
    if parts.next().is_some() || owner.is_empty() || name.is_empty() {
        return false;
    }
    let valid_part = |p: &str| {
        p.len() <= 100
            && p.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
    };
    valid_part(owner) && valid_part(name)
}

#[tauri::command]
fn check_github_release(repo: String) -> Result<String, String> {
    let clean_repo = repo.trim().trim_end_matches(".git").to_string();
    if !is_valid_github_repo_slug(&clean_repo) {
        return Err("Format repository GitHub tidak valid (gunakan owner/repo).".to_string());
    }

    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(12))
        .timeout_read(Duration::from_secs(12))
        .redirects(5)
        .build();

    let latest_url = format!("https://api.github.com/repos/{clean_repo}/releases/latest");
    match agent
        .get(&latest_url)
        .set("Accept", "application/vnd.github+json")
        .set("User-Agent", "TaskFlowPro-Desktop-Updater/1.0")
        .call()
    {
        Ok(resp) => resp
            .into_string()
            .map_err(|e| format!("Gagal membaca respons rilis GitHub: {e}")),
        Err(ureq::Error::Status(404, _)) => {
            let list_url = format!("https://api.github.com/repos/{clean_repo}/releases?per_page=5");
            match agent
                .get(&list_url)
                .set("Accept", "application/vnd.github+json")
                .set("User-Agent", "TaskFlowPro-Desktop-Updater/1.0")
                .call()
            {
                Ok(list_resp) => {
                    let body = list_resp
                        .into_string()
                        .map_err(|e| format!("Gagal membaca daftar rilis GitHub: {e}"))?;
                    let releases: Vec<serde_json::Value> = serde_json::from_str(&body)
                        .map_err(|e| format!("Format JSON rilis GitHub tidak valid: {e}"))?;
                    let first_published = releases
                        .into_iter()
                        .find(|item| !item.get("draft").and_then(|v| v.as_bool()).unwrap_or(false))
                        .ok_or_else(|| {
                            format!("Belum ada release yang dipublikasikan di \"{clean_repo}\".")
                        })?;
                    serde_json::to_string(&first_published)
                        .map_err(|e| format!("Gagal memproses data rilis: {e}"))
                }
                Err(ureq::Error::Status(code, _)) => Err(format!(
                    "Release belum ditemukan di repository \"{clean_repo}\" (HTTP {code})."
                )),
                Err(ureq::Error::Transport(t)) => Err(format!(
                    "Gagal terhubung ke server GitHub ({t}). Periksa koneksi internet Anda."
                )),
            }
        }
        Err(ureq::Error::Status(403, _)) | Err(ureq::Error::Status(429, _)) => Err(
            "Batas permintaan API GitHub tercapai sementara. Coba lagi beberapa menit lagi."
                .to_string(),
        ),
        Err(ureq::Error::Status(code, _)) => {
            Err(format!("Gagal mengecek GitHub Release (HTTP {code})."))
        }
        Err(ureq::Error::Transport(t)) => Err(format!(
            "Gagal terhubung ke server GitHub ({t}). Periksa koneksi internet Anda."
        )),
    }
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
        let should_maximize = app
            .state::<DesktopState>()
            .pending_maximize
            .swap(false, Ordering::Relaxed);
        let _ = window.show();
        let _ = window.unminimize();
        if should_maximize {
            let _ = window.maximize();
        }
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
    .inner_size(520.0, 540.0)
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
    let is_msi = url
        .to_ascii_lowercase()
        .split('?')
        .next()
        .unwrap_or("")
        .ends_with(".msi");
    let ext = if is_msi { "msi" } else { "exe" };
    let safe_ver = sanitize_version_for_filename(version);
    let target_path =
        std::env::temp_dir().join(format!("TaskFlowPro-v{safe_ver}-windows-setup.{ext}"));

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
        return Err(format!(
            "Server mengembalikan status HTTP {}.",
            response.status()
        ));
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
        return Err(
            "URL pembaruan tidak valid. Hanya rilis resmi GitHub (https) yang diizinkan."
                .to_string(),
        );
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

                // Launch installer with administrator elevation so updates to C:\Program Files succeed
                // without access denied permission errors even if the app was opened without admin rights.
                let spawn_result = {
                    #[cfg(target_os = "windows")]
                    {
                        let ps_cmd = if is_msi {
                            format!(
                                "Start-Process -FilePath 'msiexec.exe' -ArgumentList '/i \"{}\" /passive' -Verb RunAs",
                                installer_path.to_string_lossy().replace('\'', "''")
                            )
                        } else {
                            format!(
                                "Start-Process -FilePath '{}' -Verb RunAs",
                                installer_path.to_string_lossy().replace('\'', "''")
                            )
                        };
                        match Command::new("powershell")
                            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_cmd])
                            .spawn()
                        {
                            Ok(child) => Ok(child),
                            Err(_) => {
                                if is_msi {
                                    Command::new("msiexec")
                                        .arg("/i")
                                        .arg(&installer_path)
                                        .arg("/passive")
                                        .spawn()
                                } else {
                                    Command::new(&installer_path).spawn()
                                }
                            }
                        }
                    }
                    #[cfg(not(target_os = "windows"))]
                    {
                        Command::new(&installer_path).spawn()
                    }
                };

                match spawn_result {
                    Ok(_) => {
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
fn send_desktop_notification(
    app: AppHandle,
    title: String,
    body: String,
    task_id: Option<String>,
    urgent: Option<bool>,
    kind: Option<String>,
    snooze_minutes: Option<u32>,
    snooze_label: Option<String>,
    tag: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use tauri_winrt_notification::{Duration as ToastDuration, Sound, Toast};

        let app_id = app.config().identifier.clone();
        let clean_task_id = task_id.clone().unwrap_or_default().trim().to_string();
        let clean_kind = kind.unwrap_or_else(|| "deadline".to_string());
        let is_urgent = urgent.unwrap_or(false);
        let safe_snooze_minutes = snooze_minutes.unwrap_or(15).clamp(1, 10080);
        let clean_snooze_label = snooze_label
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("Tunda {safe_snooze_minutes} mnt"));
        let clean_tag = tag.unwrap_or_default();

        let mut toast = Toast::new(&app_id)
            .title(&title)
            .text1(&body)
            .sound(Some(Sound::Default))
            .duration(if is_urgent {
                ToastDuration::Long
            } else {
                ToastDuration::Short
            });

        if !clean_task_id.is_empty() {
            toast = toast
                .add_button("Tandai Selesai", "complete")
                .add_button(&clean_snooze_label, "snooze");
        }

        let app_for_cb = app.clone();
        let task_id_for_cb = clean_task_id.clone();
        let kind_for_cb = clean_kind.clone();
        let tag_for_cb = clean_tag.clone();

        toast = toast.on_activated(move |action_opt| {
            let action = match action_opt.as_deref() {
                Some("complete") => "complete",
                Some("snooze") => "snooze",
                _ => "open",
            };
            if action == "open" {
                show_main_window(&app_for_cb);
            }
            if !task_id_for_cb.is_empty() {
                let _ = app_for_cb.emit_to(
                    "main",
                    "taskflow://notification-action",
                    DesktopNotificationActionPayload {
                        action: action.to_string(),
                        task_id: task_id_for_cb.clone(),
                        kind: kind_for_cb.clone(),
                        snooze_minutes: safe_snooze_minutes,
                        tag: tag_for_cb.clone(),
                    },
                );
            }
            Ok(())
        });

        if toast.show().is_ok() {
            return Ok(());
        }
    }

    #[cfg(not(target_os = "windows"))]
    let _ = (task_id, urgent, kind, snooze_minutes, snooze_label, tag);
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn open_installer_folder(version: String) -> Result<(), String> {
    let safe_ver = sanitize_version_for_filename(&version);
    let temp_dir = std::env::temp_dir();
    let exe_file = temp_dir.join(format!("TaskFlowPro-v{safe_ver}-windows-setup.exe"));
    let msi_file = temp_dir.join(format!("TaskFlowPro-v{safe_ver}-windows-setup.msi"));

    let target = if exe_file.exists() {
        exe_file
    } else if msi_file.exists() {
        msi_file
    } else {
        temp_dir
    };

    #[cfg(target_os = "windows")]
    {
        if target.is_file() {
            let _ = Command::new("explorer")
                .arg(format!("/select,{}", target.to_string_lossy()))
                .spawn();
        } else {
            let _ = Command::new("explorer")
                .arg(target.to_string_lossy().as_ref())
                .spawn();
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(())
    }
}

#[tauri::command]
fn restart_desktop_as_admin(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        if let Ok(exe_path) = std::env::current_exe() {
            let ps_cmd = format!(
                "Start-Process -FilePath '{}' -Verb RunAs",
                exe_path.to_string_lossy().replace('\'', "''")
            );
            let _ = Command::new("powershell")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps_cmd])
                .spawn();
            std::thread::sleep(Duration::from_millis(300));
            app.exit(0);
            return Ok(());
        }
        Err("Gagal mendeteksi lokasi file eksekusi aplikasi.".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Restart sebagai Administrator hanya didukung pada sistem operasi Windows.".to_string())
    }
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
            last_maximized: AtomicBool::new(false),
            pending_maximize: AtomicBool::new(false),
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
            check_github_release,
            download_and_install_desktop_update,
            open_installer_folder,
            restart_desktop_as_admin,
            send_desktop_notification,
            open_external_url,
        ])
        .setup(|app| {
            let saved_win_state = load_window_state(app.handle());
            app.state::<DesktopState>()
                .last_maximized
                .store(saved_win_state.maximized, Ordering::Relaxed);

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

            let launched_autostart = std::env::args().any(|arg| arg == "--autostart");
            let popup_app_handle = app.handle().clone();

            if launched_autostart && saved_win_state.maximized {
                app.state::<DesktopState>()
                    .pending_maximize
                    .store(true, Ordering::Relaxed);
            }

            let mut main_builder = WebviewWindowBuilder::new(
                app.handle(),
                "main",
                WebviewUrl::App("index.html".into()),
            )
            .title("TaskFlow Pro")
            .inner_size(1200.0, 800.0)
            .min_inner_size(420.0, 560.0)
            .resizable(true)
            .fullscreen(false)
            .center()
            .visible(!launched_autostart)
            .disable_drag_drop_handler()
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

            let main_window = main_builder.build()?;
            if !launched_autostart && saved_win_state.maximized {
                let _ = main_window.maximize();
            }

            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Resized(_) => {
                if window.label() == "main" {
                    sync_main_window_maximized_state(window.app_handle(), window);
                }
            }
            WindowEvent::CloseRequested { api, .. } => {
                if window.label() == "quick-add" {
                    api.prevent_close();
                    let _ = window.hide();
                    return;
                }
                if window.label() == "main" {
                    sync_main_window_maximized_state(window.app_handle(), window);
                }
                let state = window.app_handle().state::<DesktopState>();
                if state.minimize_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("error while running TaskFlow Pro desktop application");
}
