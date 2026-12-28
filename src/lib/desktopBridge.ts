export type DesktopTrayAction = 'quick-add' | 'myday' | 'calendar' | 'sync' | 'check-update';

export interface DesktopInfo {
  version: string;
  platform: string;
  autostartEnabled: boolean;
  minimizeToTray: boolean;
}

export interface DesktopUpdateStatus {
  status: 'idle' | 'downloading' | 'installing' | 'error';
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  version: string;
  error: string | null;
}

interface TauriCoreLike {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

interface TauriEventLike {
  listen?: <T = unknown>(
    event: string,
    handler: (event: { payload: T }) => void
  ) => Promise<() => void>;
}

interface TauriGlobalLike {
  core?: TauriCoreLike;
  event?: TauriEventLike;
}

interface TauriWindow extends Window {
  __TAURI__?: TauriGlobalLike;
  __TAURI_INTERNALS__?: TauriCoreLike;
}

const MINIMIZE_TO_TRAY_STORAGE_KEY = 'TaskFlowPro_DesktopMinimizeToTray_v1';
const DESKTOP_VERSION_CACHE_KEY = 'TaskFlowPro_DesktopVersion_v1';
export const DESKTOP_VERSION_UPDATED_EVENT = 'taskflow:desktop-version-updated';

let cachedDesktopVersion: string | null = null;
let desktopInfoPromise: Promise<DesktopInfo | null> | null = null;

function getTauriInvoke(): TauriCoreLike['invoke'] | null {
  if (typeof window === 'undefined') return null;
  const w = window as TauriWindow;
  if (typeof w.__TAURI__?.core?.invoke === 'function') {
    return w.__TAURI__.core.invoke;
  }
  if (typeof w.__TAURI_INTERNALS__?.invoke === 'function') {
    return w.__TAURI_INTERNALS__.invoke;
  }
  return null;
}

function getTauriListen(): TauriEventLike['listen'] | null {
  if (typeof window === 'undefined') return null;
  const w = window as TauriWindow;
  if (typeof w.__TAURI__?.event?.listen === 'function') {
    return w.__TAURI__.event.listen;
  }
  return null;
}

export function isTauriDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as TauriWindow;
  return Boolean(w.__TAURI_INTERNALS__ || w.__TAURI__?.core?.invoke);
}

export function getCachedDesktopVersion(): string | null {
  if (cachedDesktopVersion) return cachedDesktopVersion;
  if (typeof window === 'undefined') return null;
  try {
    const raw = (window.localStorage.getItem(DESKTOP_VERSION_CACHE_KEY) || '').trim();
    if (raw && /^\d+(\.\d+)+/.test(raw)) {
      cachedDesktopVersion = raw;
      return raw;
    }
  } catch {
    // Ignore storage read failure
  }
  return null;
}

export function getStoredMinimizeToTrayPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(MINIMIZE_TO_TRAY_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveStoredMinimizeToTrayPreference(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MINIMIZE_TO_TRAY_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write failure
  }
}

export async function getDesktopInfo(): Promise<DesktopInfo | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  if (desktopInfoPromise) return desktopInfoPromise;
  desktopInfoPromise = (async () => {
    try {
      const info = await invoke<DesktopInfo>('get_desktop_info');
      if (info?.version) {
        const nextVer = info.version.trim();
        cachedDesktopVersion = nextVer;
        try {
          window.localStorage.setItem(DESKTOP_VERSION_CACHE_KEY, nextVer);
        } catch {
          // Ignore storage write failure
        }
        try {
          window.dispatchEvent(
            new CustomEvent<string>(DESKTOP_VERSION_UPDATED_EVENT, { detail: nextVer })
          );
        } catch {
          // Ignore CustomEvent failure
        }
      }
      return info;
    } catch {
      return null;
    } finally {
      desktopInfoPromise = null;
    }
  })();
  return desktopInfoPromise;
}

export async function ensureDesktopVersionResolved(): Promise<string | null> {
  if (!isTauriDesktopRuntime()) return null;
  const cached = getCachedDesktopVersion();
  if (cached) return cached;
  const info = await getDesktopInfo();
  return info?.version?.trim() || cachedDesktopVersion;
}

export async function getDesktopAutostart(): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    return Boolean(await invoke<boolean>('get_autostart_enabled'));
  } catch {
    return false;
  }
}

export async function setDesktopAutostart(enabled: boolean): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('set_autostart_enabled', { enabled });
    return true;
  } catch {
    return false;
  }
}

export async function setDesktopMinimizeToTray(enabled: boolean): Promise<boolean> {
  saveStoredMinimizeToTrayPreference(enabled);
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('set_minimize_to_tray', { enabled });
    return true;
  } catch {
    return false;
  }
}

export async function hideQuickAddWindow(): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('hide_quick_add_window');
    return true;
  } catch {
    return false;
  }
}

export async function submitQuickAddTask(payloadJson: string): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('submit_quick_add_task', { payloadJson });
    return true;
  } catch {
    return false;
  }
}

export async function getDesktopUpdateStatus(): Promise<DesktopUpdateStatus | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    return await invoke<DesktopUpdateStatus>('get_desktop_update_status');
  } catch {
    return null;
  }
}

export async function checkDesktopGithubRelease(
  repo: string
): Promise<{ ok: true; data: unknown } | { ok: false; unavailable?: boolean; error: string }> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return { ok: false, unavailable: true, error: 'Bridge desktop tidak tersedia.' };
  }
  try {
    const rawJson = await invoke<string>('check_github_release', { repo: repo.trim() });
    const parsed: unknown = JSON.parse(rawJson);
    return { ok: true, data: parsed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err || 'Gagal mengecek GitHub Release.'),
    };
  }
}

export async function downloadAndInstallDesktopUpdate(
  url: string,
  version: string
): Promise<{ ok: boolean; error?: string }> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    return { ok: false, error: 'Bridge desktop tidak tersedia.' };
  }
  try {
    await invoke('download_and_install_desktop_update', { url: url.trim(), version: version.trim() });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err || 'Gagal memulai unduhan pembaruan.'),
    };
  }
}

export async function openDesktopInstallerFolder(version: string): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('open_installer_folder', { version: version.trim() });
    return true;
  } catch {
    return false;
  }
}

export async function restartDesktopAsAdmin(): Promise<{ ok: boolean; error?: string }> {
  const invoke = getTauriInvoke();
  if (!invoke) return { ok: false, error: 'Bridge desktop tidak tersedia.' };
  try {
    await invoke('restart_desktop_as_admin');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err || 'Gagal menjalankan ulang sebagai Administrator.'),
    };
  }
}

export async function subscribeDesktopUpdateProgress(
  onStatus: (status: DesktopUpdateStatus) => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<DesktopUpdateStatus>(
      'taskflow://desktop-update-progress',
      (event) => {
        if (event?.payload && typeof event.payload.status === 'string') {
          onStatus(event.payload);
        }
      }
    );
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export interface DesktopNotificationOptions {
  taskId?: string;
  urgent?: boolean;
  kind?: 'deadline' | 'reminder';
  snoozeMinutes?: number;
  snoozeLabel?: string;
  tag?: string;
}

export interface DesktopNotificationAction {
  action: 'complete' | 'snooze' | 'open';
  taskId: string;
  kind: 'deadline' | 'reminder';
  snoozeMinutes: number;
  tag: string;
}

export async function sendDesktopNotification(
  title: string,
  body: string,
  options?: DesktopNotificationOptions
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('send_desktop_notification', {
      title,
      body,
      taskId: options?.taskId || null,
      urgent: Boolean(options?.urgent),
      kind: options?.kind || 'deadline',
      snoozeMinutes:
        typeof options?.snoozeMinutes === 'number'
          ? Math.max(1, Math.min(10080, Math.round(options.snoozeMinutes)))
          : null,
      snoozeLabel: options?.snoozeLabel || null,
      tag: options?.tag || null,
    });
    return true;
  } catch {
    return false;
  }
}

export async function subscribeDesktopNotificationAction(
  onAction: (payload: DesktopNotificationAction) => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<DesktopNotificationAction>(
      'taskflow://notification-action',
      (event) => {
        const payload = event?.payload;
        if (!payload || !payload.taskId) return;
        if (
          payload.action === 'complete' ||
          payload.action === 'snooze' ||
          payload.action === 'open'
        ) {
          onAction({
            action: payload.action,
            taskId: String(payload.taskId),
            kind: payload.kind === 'reminder' ? 'reminder' : 'deadline',
            snoozeMinutes:
              typeof payload.snoozeMinutes === 'number' ? payload.snoozeMinutes : 15,
            tag: String(payload.tag || ''),
          });
        }
      }
    );
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export async function openDesktopExternalUrl(url: string): Promise<boolean> {
  const trimmed = String(url || '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('open_external_url', { url: trimmed });
    return true;
  } catch {
    return false;
  }
}

export async function subscribeDesktopTrayActions(
  onAction: (action: DesktopTrayAction) => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<string>('taskflow://tray-action', (event) => {
      const payload = String(event?.payload || '').trim();
      if (
        payload === 'quick-add' ||
        payload === 'myday' ||
        payload === 'calendar' ||
        payload === 'sync' ||
        payload === 'check-update'
      ) {
        onAction(payload);
      }
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export async function subscribeDesktopQuickAddSubmit(
  onSubmit: (payloadJson: string) => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<string>('taskflow://quick-add-submit', (event) => {
      const raw = String(event?.payload || '').trim();
      if (raw) {
        onSubmit(raw);
      }
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export async function subscribeDesktopQuickAddReset(
  onReset: () => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<unknown>('taskflow://quick-add-reset', () => {
      onReset();
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export async function subscribeDesktopWindowShown(
  onShown: () => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<unknown>('taskflow://window-shown', () => {
      onShown();
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export interface DesktopUpdatePopupPayload {
  updateInfo: unknown | null;
  checking: boolean;
  errorMsg: string | null;
  dismissedWebVersion?: string;
  githubUpdateRepo?: string;
  theme?: 'light' | 'dark';
}

export async function showDesktopUpdatePopup(
  payload?: DesktopUpdatePopupPayload
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('show_update_popup_window', {
      payloadJson: payload ? JSON.stringify(payload) : null,
    });
    return true;
  } catch {
    return false;
  }
}

export async function hideDesktopUpdatePopup(): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('hide_update_popup_window');
    return true;
  } catch {
    return false;
  }
}

export async function getDesktopUpdatePopupPayload(): Promise<DesktopUpdatePopupPayload | null> {
  const invoke = getTauriInvoke();
  if (!invoke) return null;
  try {
    const raw = await invoke<string | null>('get_desktop_update_popup_payload');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DesktopUpdatePopupPayload;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export async function setDesktopUpdatePopupPayload(
  payload: DesktopUpdatePopupPayload
): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('set_desktop_update_popup_payload', {
      payloadJson: JSON.stringify(payload),
    });
    return true;
  } catch {
    return false;
  }
}

export async function subscribeDesktopUpdatePopupData(
  onData: (payload: DesktopUpdatePopupPayload) => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<string>('taskflow://update-popup-data', (event) => {
      try {
        const parsed = JSON.parse(String(event?.payload || '')) as DesktopUpdatePopupPayload;
        if (parsed && typeof parsed === 'object') {
          onData(parsed);
        }
      } catch {
        // Ignore malformed popup payload
      }
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export async function subscribeDesktopUpdatePopupRefresh(
  onRefresh: () => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<unknown>('taskflow://update-popup-refresh', () => {
      onRefresh();
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}

export async function notifyDesktopUpdateDismissed(version: string): Promise<boolean> {
  const invoke = getTauriInvoke();
  if (!invoke) return false;
  try {
    await invoke('notify_desktop_update_dismissed', { version });
    return true;
  } catch {
    return false;
  }
}

export async function subscribeDesktopUpdateDismissed(
  onDismissed: (version: string) => void
): Promise<() => void> {
  if (!isTauriDesktopRuntime()) return () => {};
  const listen = getTauriListen();
  if (!listen) return () => {};
  try {
    const unlisten = await listen<string>('taskflow://update-dismissed', (event) => {
      const version = String(event?.payload || '').trim();
      if (version) onDismissed(version);
    });
    return () => {
      try {
        unlisten();
      } catch {
        // Ignore unlisten error
      }
    };
  } catch {
    return () => {};
  }
}
