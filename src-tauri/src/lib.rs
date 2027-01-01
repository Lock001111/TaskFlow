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
    update_popup_payload: Mutex<Option<String>>,
    last_maximized: AtomicBool,
    pending_maximize: AtomicBool,
    quick_add_creating: AtomicBool,
    update_popup_creating: AtomicBool,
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

#[cfg(target_os = "windows")]
fn build_hidden_command(program: &str) -> Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut cmd = Command::new(program);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

#[cfg(target_os = "windows")]
fn windows_curl_path() -> String {
    if let Ok(sys_root) = std::env::var("SystemRoot") {
        let candidate = PathBuf::from(sys_root).join("System32").join("curl.exe");
        if candidate.exists() {
            return candidate.to_string_lossy().to_string();
        }
    }
    "curl.exe".to_string()
}

fn format_transport_error_id(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("10054")
        || lower.contains("forcibly closed")
        || lower.contains("connection reset")
        || lower.contains("tls connection init failed")
    {
        format!(
            "Koneksi HTTPS ke GitHub diputus oleh server/jaringan (TLS reset 10054). Biasanya disebabkan oleh gangguan ISP, firewall, proxy, atau pemindaian HTTPS antivirus. Coba ulangi beberapa saat lagi atau gunakan tombol \"Via Browser\". Detail: {raw}"
        )
    } else {
        format!("Gagal terhubung ke server unduhan: {raw}")
    }
}

#[cfg(target_os = "windows")]
fn curl_get_json_with_status(url: &str) -> Result<(u16, String), String> {
    let output = build_hidden_command(&windows_curl_path())
        .args([
            "-sS",
            "-L",
            "--retry",
            "2",
            "--retry-delay",
            "1",
            "--connect-timeout",
            "15",
            "--max-time",
            "25",
            "-H",
            "Accept: application/vnd.github+json",
            "-A",
            "TaskFlowPro-Desktop-Updater/1.0",
            "-w",
            "\n%{http_code}",
            url,
        ])
        .output()
        .map_err(|e| format!("Gagal menjalankan curl sistem Windows: {e}"))?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if err.is_empty() {
            "Koneksi curl sistem Windows gagal.".to_string()
        } else {
            err
        });
    }

    let full = String::from_utf8_lossy(&output.stdout).to_string();
    let (body, code_str) = match full.rfind('\n') {
        Some(idx) => (&full[..idx], full[idx + 1..].trim()),
        None => ("", full.trim()),
    };
    let status = code_str.parse::<u16>().unwrap_or(0);
    if status == 0 {
        return Err("Respons status HTTP tidak valid dari curl sistem Windows.".to_string());
    }
    Ok((status, body.to_string()))
}

fn fetch_github_json(url: &str) -> Result<(u16, String), String> {
    let mut last_transport_err = String::new();

    for attempt in 0..2 {
        if attempt > 0 {
            std::thread::sleep(Duration::from_millis(600));
        }
        let agent = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(12))
            .timeout_read(Duration::from_secs(15))
            .redirects(5)
            .build();

        match agent
            .get(url)
            .set("Accept", "application/vnd.github+json")
            .set("User-Agent", "TaskFlowPro-Desktop-Updater/1.0")
            .set("Connection", "close")
            .call()
        {
            Ok(resp) => {
                let status = resp.status();
                let body = resp
                    .into_string()
                    .map_err(|e| format!("Gagal membaca respons rilis GitHub: {e}"))?;
                return Ok((status, body));
            }
            Err(ureq::Error::Status(code, resp)) => {
                let body = resp.into_string().unwrap_or_default();
                return Ok((code, body));
            }
            Err(ureq::Error::Transport(t)) => {
                last_transport_err = t.to_string();
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(res) = curl_get_json_with_status(url) {
            return Ok(res);
        }
    }

    Err(format!(
        "Gagal terhubung ke server GitHub ({last_transport_err}). Periksa koneksi internet Anda."
    ))
}

#[tauri::command]
async fn check_github_release(repo: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let clean_repo = repo.trim().trim_end_matches(".git").to_string();
        if !is_valid_github_repo_slug(&clean_repo) {
            return Err("Format repository GitHub tidak valid (gunakan owner/repo).".to_string());
        }

        let latest_url = format!("https://api.github.com/repos/{clean_repo}/releases/latest");
        match fetch_github_json(&latest_url)? {
            (200..=299, body) => Ok(body),
            (404, _) => {
                let list_url =
                    format!("https://api.github.com/repos/{clean_repo}/releases?per_page=5");
                match fetch_github_json(&list_url)? {
                    (200..=299, body) => {
                        let releases: Vec<serde_json::Value> = serde_json::from_str(&body)
                            .map_err(|e| format!("Format JSON rilis GitHub tidak valid: {e}"))?;
                        let first_published = releases
                            .into_iter()
                            .find(|item| {
                                !item.get("draft").and_then(|v| v.as_bool()).unwrap_or(false)
                            })
                            .ok_or_else(|| {
                                format!(
                                    "Belum ada release yang dipublikasikan di \"{clean_repo}\"."
                                )
                            })?;
                        serde_json::to_string(&first_published)
                            .map_err(|e| format!("Gagal memproses data rilis: {e}"))
                    }
                    (code, _) => Err(format!(
                        "Release belum ditemukan di repository \"{clean_repo}\" (HTTP {code})."
                    )),
                }
            }
            (403, _) | (429, _) => Err(
                "Batas permintaan API GitHub tercapai sementara. Coba lagi beberapa menit lagi."
                    .to_string(),
            ),
            (code, _) => Err(format!("Gagal mengecek GitHub Release (HTTP {code}).")),
        }
    })
    .await
    .map_err(|e| format!("Gagal memproses pengecekan rilis GitHub: {e}"))?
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
        let _ = app.emit("taskflow://window-shown", ());
    }
}

fn hide_main_window_to_tray(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false) {
            let is_max = window.is_maximized().unwrap_or(false);
            let state = app.state::<DesktopState>();
            let prev = state.last_maximized.swap(is_max, Ordering::Relaxed);
            if prev != is_max {
                save_window_state(app, is_max);
            }
        }
        let _ = window.hide();
    }
}

fn toggle_main_window_visibility(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(false);
        let is_minimized = window.is_minimized().unwrap_or(false);
        if is_visible && !is_minimized {
            hide_main_window_to_tray(app);
            return;
        }
    }
    show_main_window(app);
}

struct CreatingPopupGuard<'a>(&'a AtomicBool);

impl Drop for CreatingPopupGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

fn notify_popup_error(app: &AppHandle, title: &str, message: &str) {
    let _ = app
        .notification()
        .builder()
        .title(title)
        .body(message)
        .show();
}

fn reveal_popup_window(app: &AppHandle, label: &'static str, window: &tauri::WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.center();
    let _ = window.set_always_on_top(true);
    let _ = window.show();
    let _ = window.set_focus();

    // Windows tray context menu teardown (TrackPopupMenu) can briefly reclaim foreground focus
    // right after a menu click; nudge focus again only if the popup is still open.
    let app_handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(140));
        if let Some(win) = app_handle.get_webview_window(label) {
            if win.is_visible().unwrap_or(false) {
                let _ = win.set_always_on_top(true);
                let _ = win.set_focus();
            }
        }
    });
}

fn show_quick_add_window(app: &AppHandle) {
    let app_handle = app.clone();
    std::thread::spawn(move || {
        // Give Windows TrackPopupMenu a brief moment to finish closing so it does not
        // immediately reclaim foreground focus or bury the popup window.
        std::thread::sleep(Duration::from_millis(60));

        if let Some(window) = app_handle.get_webview_window("quick-add") {
            reveal_popup_window(&app_handle, "quick-add", &window);
            let _ = window.emit("taskflow://quick-add-reset", ());
            return;
        }

        let state = app_handle.state::<DesktopState>();
        if state
            .quick_add_creating
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }
        let _guard = CreatingPopupGuard(&state.quick_add_creating);

        let mut builder = WebviewWindowBuilder::new(
            &app_handle,
            "quick-add",
            WebviewUrl::App("index.html?window=quick-add".into()),
        )
        .initialization_script("window.__TASKFLOW_WINDOW__ = 'quick-add';")
        .title("Catat Tugas Baru — TaskFlow Pro")
        .inner_size(520.0, 540.0)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .always_on_top(true)
        .center()
        .focused(true)
        .visible(false);

        if let Some(icon) = app_handle.default_window_icon().cloned() {
            builder = match builder.icon(icon) {
                Ok(with_icon) => with_icon,
                Err(err) => {
                    notify_popup_error(
                        &app_handle,
                        "Gagal Membuka Tambah Tugas",
                        &format!("Ikon jendela tidak dapat dimuat: {err}"),
                    );
                    return;
                }
            };
        }

        match builder.build() {
            Ok(window) => {
                reveal_popup_window(&app_handle, "quick-add", &window);
            }
            Err(err) => {
                if let Some(window) = app_handle.get_webview_window("quick-add") {
                    reveal_popup_window(&app_handle, "quick-add", &window);
                    let _ = window.emit("taskflow://quick-add-reset", ());
                } else {
                    notify_popup_error(
                        &app_handle,
                        "Gagal Membuka Tambah Tugas",
                        &format!("Jendela Catat Cepat tidak dapat dibuat: {err}"),
                    );
                }
            }
        }
    });
}

fn open_or_focus_update_popup(app: &AppHandle, payload_json: Option<String>) {
    if let Some(ref payload) = payload_json {
        if let Ok(mut guard) = app.state::<DesktopState>().update_popup_payload.lock() {
            *guard = Some(payload.clone());
        }
    }

    if let Some(window) = app.get_webview_window("update-popup") {
        reveal_popup_window(app, "update-popup", &window);
        if let Some(payload) = payload_json {
            let _ = window.emit("taskflow://update-popup-data", payload);
        } else {
            let _ = window.emit("taskflow://update-popup-refresh", ());
        }
        return;
    }

    let state = app.state::<DesktopState>();
    if state
        .update_popup_creating
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }
    let _guard = CreatingPopupGuard(&state.update_popup_creating);

    let mut builder = WebviewWindowBuilder::new(
        app,
        "update-popup",
        WebviewUrl::App("index.html?window=update-popup".into()),
    )
    .initialization_script("window.__TASKFLOW_WINDOW__ = 'update-popup';")
    .title("Pembaruan Aplikasi — TaskFlow Pro")
    .inner_size(540.0, 560.0)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .always_on_top(true)
    .center()
    .focused(true)
    .visible(false);

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = match builder.icon(icon) {
            Ok(with_icon) => with_icon,
            Err(err) => {
                notify_popup_error(
                    app,
                    "Gagal Membuka Cek Update",
                    &format!("Ikon jendela tidak dapat dimuat: {err}"),
                );
                return;
            }
        };
    }

    match builder.build() {
        Ok(window) => {
            reveal_popup_window(app, "update-popup", &window);
        }
        Err(err) => {
            if let Some(window) = app.get_webview_window("update-popup") {
                reveal_popup_window(app, "update-popup", &window);
                if let Some(payload) = payload_json {
                    let _ = window.emit("taskflow://update-popup-data", payload);
                }
            } else {
                notify_popup_error(
                    app,
                    "Gagal Membuka Cek Update",
                    &format!("Jendela Pembaruan tidak dapat dibuat: {err}"),
                );
            }
        }
    }
}

fn emit_tray_action(app: &AppHandle, action: &str) {
    show_main_window(app);
    let _ = app.emit("taskflow://tray-action", action.to_string());
}

fn emit_tray_action_silent(app: &AppHandle, action: &str) {
    let _ = app.emit_to("main", "taskflow://tray-action", action.to_string());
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
async fn show_update_popup_window(app: AppHandle, payload_json: Option<String>) {
    let app_handle = app.clone();
    let _ = tauri::async_runtime::spawn_blocking(move || {
        open_or_focus_update_popup(&app_handle, payload_json);
    })
    .await;
}

#[tauri::command]
fn hide_update_popup_window(app: AppHandle) {
    if let Some(window) = app.get_webview_window("update-popup") {
        let _ = window.hide();
    }
}

#[tauri::command]
fn get_desktop_update_popup_payload(state: State<'_, DesktopState>) -> Option<String> {
    state
        .update_popup_payload
        .lock()
        .ok()
        .and_then(|guard| guard.clone())
}

#[tauri::command]
fn set_desktop_update_popup_payload(
    app: AppHandle,
    state: State<'_, DesktopState>,
    payload_json: String,
) {
    if let Ok(mut guard) = state.update_popup_payload.lock() {
        *guard = Some(payload_json.clone());
    }
    let _ = app.emit_to("update-popup", "taskflow://update-popup-data", payload_json);
}

#[tauri::command]
fn notify_desktop_update_dismissed(app: AppHandle, version: String) {
    let _ = app.emit_to("main", "taskflow://update-dismissed", version);
}

#[tauri::command]
fn get_desktop_update_status(state: State<'_, DesktopState>) -> DesktopUpdateStatus {
    state
        .update_status
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

#[cfg(target_os = "windows")]
fn curl_probe_content_length(url: &str) -> u64 {
    let Ok(output) = build_hidden_command(&windows_curl_path())
        .args([
            "-sI",
            "-L",
            "--connect-timeout",
            "10",
            "--max-time",
            "15",
            "-A",
            "TaskFlowPro-Desktop-Updater/1.0",
            url,
        ])
        .output()
    else {
        return 0;
    };
    if !output.status.success() {
        return 0;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut len = 0u64;
    for line in text.lines() {
        let lower = line.to_ascii_lowercase();
        if let Some(rest) = lower.strip_prefix("content-length:") {
            if let Ok(parsed) = rest.trim().parse::<u64>() {
                if parsed > 0 {
                    len = parsed;
                }
            }
        }
    }
    len
}

#[cfg(target_os = "windows")]
fn curl_download_installer(
    app: &AppHandle,
    url: &str,
    target_path: &PathBuf,
    version: &str,
) -> Result<u64, String> {
    let _ = std::fs::remove_file(target_path);
    let total_bytes = curl_probe_content_length(url);

    let mut child = build_hidden_command(&windows_curl_path())
        .args([
            "-sS",
            "-L",
            "--fail",
            "--retry",
            "3",
            "--retry-delay",
            "1",
            "--connect-timeout",
            "20",
            "--max-time",
            "600",
            "-A",
            "TaskFlowPro-Desktop-Updater/1.0",
            "-o",
            &target_path.to_string_lossy(),
            url,
        ])
        .stderr(std::process::Stdio::piped())
        .stdout(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Gagal menjalankan pengunduh cadangan Windows (curl.exe): {e}"))?;

    let mut last_emit = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                if status.success() {
                    let final_len = target_path.metadata().map(|m| m.len()).unwrap_or(0);
                    return Ok(final_len);
                }
                let mut stderr_msg = String::new();
                if let Some(mut stderr) = child.stderr.take() {
                    let _ = stderr.read_to_string(&mut stderr_msg);
                }
                let _ = std::fs::remove_file(target_path);
                let trimmed = stderr_msg.trim();
                return Err(if trimmed.is_empty() {
                    format!("Unduhan cadangan Windows gagal (kode keluar {status}).")
                } else {
                    trimmed.to_string()
                });
            }
            Ok(None) => {
                if last_emit.elapsed() >= Duration::from_millis(200) {
                    let downloaded = target_path.metadata().map(|m| m.len()).unwrap_or(0);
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
                std::thread::sleep(Duration::from_millis(120));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = std::fs::remove_file(target_path);
                return Err(format!("Gagal memantau proses unduhan Windows: {e}"));
            }
        }
    }
}

fn try_ureq_download(
    app: &AppHandle,
    url: &str,
    target_path: &PathBuf,
    version: &str,
) -> Result<u64, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(20))
        .timeout_read(Duration::from_secs(60))
        .redirects(6)
        .build();

    let response = agent
        .get(url)
        .set("User-Agent", "TaskFlowPro-Desktop-Updater/1.0")
        .set("Accept", "*/*")
        .set("Connection", "close")
        .call()
        .map_err(|e| e.to_string())?;

    if response.status() >= 400 {
        return Err(format!(
            "HTTP_STATUS:Server mengembalikan status HTTP {}.",
            response.status()
        ));
    }

    let total_bytes: u64 = response
        .header("Content-Length")
        .and_then(|v| v.trim().parse::<u64>().ok())
        .unwrap_or(0);

    let mut reader = response.into_reader();
    let mut file = File::create(target_path)
        .map_err(|e| format!("FILE_ERR:Gagal membuat file sementara installer: {e}"))?;

    let mut buffer = [0u8; 32 * 1024];
    let mut downloaded: u64 = 0;
    let mut last_emit = Instant::now();

    loop {
        let bytes_read = match reader.read(&mut buffer) {
            Ok(n) => n,
            Err(e) => {
                let _ = std::fs::remove_file(target_path);
                return Err(format!("Unduhan terputus: {e}"));
            }
        };
        if bytes_read == 0 {
            break;
        }
        if let Err(e) = file.write_all(&buffer[..bytes_read]) {
            let _ = std::fs::remove_file(target_path);
            return Err(format!("FILE_ERR:Gagal menyimpan data installer: {e}"));
        }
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
        .map_err(|e| format!("FILE_ERR:Gagal menyelesaikan penulisan file installer: {e}"))?;

    Ok(downloaded)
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

    let mut last_err = String::new();
    let mut downloaded_opt: Option<u64> = None;

    for (attempt, delay_ms) in [0u64, 700, 1500].iter().enumerate() {
        if attempt > 0 {
            std::thread::sleep(Duration::from_millis(*delay_ms));
            set_and_emit_update_status(
                app,
                DesktopUpdateStatus {
                    status: "downloading".to_string(),
                    progress: 0,
                    downloaded_bytes: 0,
                    total_bytes: 0,
                    version: version.to_string(),
                    error: None,
                },
            );
        }
        match try_ureq_download(app, url, &target_path, version) {
            Ok(bytes) => {
                downloaded_opt = Some(bytes);
                break;
            }
            Err(e) => {
                if let Some(msg) = e.strip_prefix("HTTP_STATUS:") {
                    return Err(msg.to_string());
                }
                if let Some(msg) = e.strip_prefix("FILE_ERR:") {
                    return Err(msg.to_string());
                }
                last_err = e;
            }
        }
    }

    // Fallback to Windows built-in curl.exe (uses native Schannel TLS & system proxy/certs),
    // which resolves rustls TLS reset errors (os error 10054) on strict networks/antivirus.
    let downloaded = match downloaded_opt {
        Some(n) => n,
        None => {
            #[cfg(target_os = "windows")]
            {
                match curl_download_installer(app, url, &target_path, version) {
                    Ok(n) => n,
                    Err(curl_err) => {
                        return Err(format_transport_error_id(&format!(
                            "{last_err} | Fallback curl: {curl_err}"
                        )));
                    }
                }
            }
            #[cfg(not(target_os = "windows"))]
            {
                return Err(format_transport_error_id(&last_err));
            }
        }
    };

    if downloaded < 100 * 1024 {
        let _ = std::fs::remove_file(&target_path);
        return Err("File installer tidak valid atau berukuran terlalu kecil.".to_string());
    }

    Ok((target_path, is_msi))
}

#[cfg(target_os = "windows")]
fn launch_elevated_windows_command(file_path: &str, argument_list: Option<&str>) -> Result<(), String> {
    let escaped_file = file_path.replace('\'', "''");
    let ps_cmd = match argument_list {
        Some(args) => {
            let escaped_args = args.replace('\'', "''");
            format!(
                "$ErrorActionPreference='Stop'; try {{ Start-Process -FilePath '{escaped_file}' -ArgumentList '{escaped_args}' -Verb RunAs | Out-Null; exit 0 }} catch {{ [Console]::Error.WriteLine($_.Exception.Message); exit 1 }}"
            )
        }
        None => format!(
            "$ErrorActionPreference='Stop'; try {{ Start-Process -FilePath '{escaped_file}' -Verb RunAs | Out-Null; exit 0 }} catch {{ [Console]::Error.WriteLine($_.Exception.Message); exit 1 }}"
        ),
    };

    let output = build_hidden_command("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            &ps_cmd,
        ])
        .output()
        .map_err(|e| {
            format!(
                "Gagal meminta izin Administrator (UAC): {e}. Silakan buka lokasi installer dan jalankan file setup secara manual."
            )
        })?;

    if output.status.success() {
        return Ok(());
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let lower = stderr.to_ascii_lowercase();
    if lower.contains("canceled") || lower.contains("cancelled") || lower.contains("1223") {
        Err(
            "Permintaan izin Administrator (UAC) dibatalkan. Klik \"Download & Pasang\" lagi atau klik \"Buka Lokasi Installer (.exe)\" untuk memasang manual."
                .to_string(),
        )
    } else if stderr.is_empty() {
        Err(
            "Gagal menjalankan proses sebagai Administrator. Silakan klik \"Buka Lokasi Installer (.exe)\" dan jalankan sebagai Administrator secara manual."
                .to_string(),
        )
    } else {
        Err(format!("Gagal menjalankan dengan izin Administrator: {stderr}"))
    }
}

#[cfg(target_os = "windows")]
fn launch_silent_windows_installer_and_relaunch(
    installer_path: &std::path::Path,
    is_msi: bool,
) -> Result<(), String> {
    let installer_str = installer_path.to_string_lossy().replace('\'', "''");
    let current_exe_str = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
        .replace('\'', "''");
    let script_path = std::env::temp_dir().join("taskflow_silent_update.ps1");
    let script_path_str = script_path.to_string_lossy().to_string();

    let install_step = if is_msi {
        format!(
            "$proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', '{installer_str}', '/qn', '/norestart') -Wait -PassThru -WindowStyle Hidden"
        )
    } else {
        format!(
            "$proc = Start-Process -FilePath '{installer_str}' -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden"
        )
    };

    let ps_script = format!(
        r#"$ErrorActionPreference = 'SilentlyContinue'
Start-Sleep -Milliseconds 1100
Get-Process -Name 'TaskFlow Pro' | Wait-Process -Timeout 6
{install_step}
Start-Sleep -Milliseconds 600
$candidates = @(
  '{current_exe_str}',
  (Join-Path $env:ProgramFiles 'TaskFlow Pro\TaskFlow Pro.exe'),
  (Join-Path $env:LOCALAPPDATA 'TaskFlow Pro\TaskFlow Pro.exe'),
  (Join-Path ${{env:ProgramFiles(x86)}} 'TaskFlow Pro\TaskFlow Pro.exe')
) | Where-Object {{ $_ -and (Test-Path $_) }}
$launchExe = $candidates | Select-Object -First 1
if ($launchExe) {{
  Start-Process -FilePath $launchExe
}}
Remove-Item -Path '{installer_str}' -Force
Remove-Item -Path $PSCommandPath -Force
"#
    );

    std::fs::write(&script_path, ps_script.as_bytes()).map_err(|e| {
        format!("Gagal menyiapkan skrip instalasi otomatis: {e}")
    })?;

    let ps_args = format!(
        "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{}\"",
        script_path_str
    );
    launch_elevated_windows_command("powershell.exe", Some(&ps_args))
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

                // Launch silent unattended installer (/S for NSIS, /qn for MSI) with
                // administrator elevation (UAC RunAs), then automatically relaunch the updated app.
                let spawn_result: Result<(), String> = {
                    #[cfg(target_os = "windows")]
                    {
                        launch_silent_windows_installer_and_relaunch(&installer_path, is_msi)
                    }
                    #[cfg(not(target_os = "windows"))]
                    {
                        let _ = is_msi;
                        Command::new(&installer_path)
                            .spawn()
                            .map(|_| ())
                            .map_err(|e| format!("Gagal menjalankan installer pembaruan: {e}"))
                    }
                };

                match spawn_result {
                    Ok(_) => {
                        std::thread::sleep(Duration::from_millis(350));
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
                                error: Some(e),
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
        let exe_path = std::env::current_exe()
            .map_err(|_| "Gagal mendeteksi lokasi file eksekusi aplikasi.".to_string())?;
        let exe_str = exe_path.to_string_lossy().to_string();
        launch_elevated_windows_command(&exe_str, None)?;
        std::thread::sleep(Duration::from_millis(350));
        app.exit(0);
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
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
            update_popup_payload: Mutex::new(None),
            last_maximized: AtomicBool::new(false),
            pending_maximize: AtomicBool::new(false),
            quick_add_creating: AtomicBool::new(false),
            update_popup_creating: AtomicBool::new(false),
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            toggle_main_window_visibility(app);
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
            show_update_popup_window,
            hide_update_popup_window,
            get_desktop_update_popup_payload,
            set_desktop_update_popup_payload,
            notify_desktop_update_dismissed,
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
            let check_update_item =
                MenuItem::with_id(app, "check_update", "Cek Update", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Exit", true, None::<&str>)?;

            let sep = PredefinedMenuItem::separator(app)?;

            let menu = Menu::with_items(
                app,
                &[
                    &quick_add_item,
                    &myday_item,
                    &calendar_item,
                    &sync_item,
                    &check_update_item,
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
                    "sync" => emit_tray_action_silent(app, "sync"),
                    "check_update" => emit_tray_action_silent(app, "check-update"),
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
                        toggle_main_window_visibility(tray.app_handle());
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
                    if window.is_minimized().unwrap_or(false) {
                        if window.is_visible().unwrap_or(false)
                            && window
                                .app_handle()
                                .state::<DesktopState>()
                                .minimize_to_tray
                                .load(Ordering::Relaxed)
                        {
                            let _ = window.hide();
                        }
                        return;
                    }
                    sync_main_window_maximized_state(window.app_handle(), window);
                }
            }
            WindowEvent::CloseRequested { api, .. } => {
                if window.label() == "quick-add" || window.label() == "update-popup" {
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
