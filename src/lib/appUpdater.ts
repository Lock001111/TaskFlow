import { APP_VERSION } from '../types/taskflow';
import {
  checkDesktopGithubRelease,
  DESKTOP_VERSION_UPDATED_EVENT,
  ensureDesktopVersionResolved,
  getCachedDesktopVersion,
  isTauriDesktopRuntime,
} from './desktopBridge';
import { isCapacitorNativeRuntime } from './notifications';

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface AppUpdateInfo {
  repo: string;
  runtime: 'android' | 'desktop' | 'web';
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseTitle: string;
  releaseNotes: string;
  publishedAt: string | null;
  releaseUrl: string;
  apkDownloadUrl: string | null;
  apkFileName: string | null;
  apkSizeBytes: number | null;
  desktopDownloadUrl?: string | null;
  desktopFileName?: string | null;
  desktopSizeBytes?: number | null;
  webServerVersion?: string | null;
  webServerUpdateAvailable?: boolean;
  swUpdateReady?: boolean;
  githubPagesUrl?: string | null;
}

export interface NativeApkUpdateStatus {
  status: 'idle' | 'downloading' | 'permission_required' | 'installing' | 'error';
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  version: string;
  error: string;
  canInstall: boolean;
  hasPendingApk: boolean;
}

interface UpdaterBridgeWindow extends Window {
  AndroidBridge?: {
    downloadAndInstallApk?: (downloadUrl: string, version: string) => void;
    installPendingApk?: () => void;
    getApkUpdateStatus?: () => string;
    getNativeAppVersion?: () => string;
    canRequestPackageInstalls?: () => boolean;
  };
}

interface GithubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

interface GithubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GithubReleaseAsset[];
}

export const SW_NEED_REFRESH_EVENT = 'taskflow:sw-need-refresh';
const DISMISSED_WEB_VERSION_KEY = 'TaskFlowPro_DismissedWebVersion_v1';

let swUpdateExecutor: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistrationRef: ServiceWorkerRegistration | null = null;
let swNeedRefreshFlag = false;

export function setSwUpdateExecutor(fn: (reloadPage?: boolean) => Promise<void>): void {
  swUpdateExecutor = fn;
}

export function setSwRegistrationRef(reg: ServiceWorkerRegistration | undefined): void {
  swRegistrationRef = reg || null;
}

export function notifySwNeedRefresh(): void {
  swNeedRefreshFlag = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SW_NEED_REFRESH_EVENT));
  }
}

export function isSwUpdateReady(): boolean {
  return swNeedRefreshFlag;
}

export async function checkWebServiceWorkerUpdate(): Promise<boolean> {
  if (typeof window === 'undefined' || isCapacitorNativeRuntime() || isTauriDesktopRuntime()) {
    return false;
  }
  try {
    if (swRegistrationRef) {
      await swRegistrationRef.update();
    } else if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        swRegistrationRef = reg;
        await reg.update();
      }
    }
  } catch {
    // Ignore SW update check failures offline
  }
  return swNeedRefreshFlag;
}

export async function applyWebAppUpdateReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if (swUpdateExecutor && swNeedRefreshFlag) {
      await swUpdateExecutor(true);
      window.setTimeout(() => {
        window.location.reload();
      }, 1200);
      return;
    }
  } catch {
    // Fall through to cache refresh + hard reload
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
      for (const r of regs) {
        if (r.waiting) {
          r.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    }
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.includes('workbox') || k.includes('precache'))
          .map((k) => window.caches.delete(k))
      );
    }
  } catch {
    // Ignore cache clear failure
  }

  window.location.reload();
}

export function getDismissedWebUpdateVersion(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(DISMISSED_WEB_VERSION_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function dismissWebUpdateVersion(version: string): void {
  if (typeof window === 'undefined') return;
  const clean = stripVersionPrefix(version);
  if (!clean) return;
  try {
    window.localStorage.setItem(DISMISSED_WEB_VERSION_KEY, clean);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearDismissedWebUpdateVersion(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DISMISSED_WEB_VERSION_KEY);
  } catch {
    // Ignore storage failure
  }
}

export function getDefaultConfiguredGithubRepo(): string {
  const envRepo = (import.meta.env.VITE_GITHUB_REPO || '').trim();
  return normalizeGithubRepo(envRepo);
}

export function normalizeGithubRepo(raw?: string | null): string {
  const input = (raw || '').trim();
  if (!input) return '';
  const validSeg = (seg: string) =>
    /^[a-zA-Z0-9_.-]+$/.test(seg) && seg !== '.' && seg !== '..';
  const urlMatch = /^https?:\/\/github\.com\/([^/\s#?]+)\/([^/\s#?]+)/i.exec(input);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, '');
    return validSeg(owner) && validSeg(repo) ? `${owner}/${repo}` : '';
  }
  const slugMatch = /^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?$/.exec(input);
  if (slugMatch && validSeg(slugMatch[1]) && validSeg(slugMatch[2])) {
    return `${slugMatch[1]}/${slugMatch[2]}`;
  }
  return '';
}

export function deriveGithubPagesUrl(repo: string): string | null {
  const clean = normalizeGithubRepo(repo);
  if (!clean) return null;
  const [owner, repoName] = clean.split('/');
  if (!owner || !repoName) return null;
  const lowerOwner = owner.toLowerCase();
  if (repoName.toLowerCase() === `${lowerOwner}.github.io`) {
    return `https://${lowerOwner}.github.io/`;
  }
  return `https://${lowerOwner}.github.io/${repoName}/`;
}

export function stripVersionPrefix(version: string): string {
  return String(version || '')
    .trim()
    .replace(/^[vV]/, '')
    .split(/[-+]/)[0]
    .trim();
}

export function compareSemver(a: string, b: string): number {
  const pa = stripVersionPrefix(a)
    .split('.')
    .map((n) => Number.parseInt(n.replace(/[^0-9]/g, ''), 10) || 0);
  const pb = stripVersionPrefix(b)
    .split('.')
    .map((n) => Number.parseInt(n.replace(/[^0-9]/g, ''), 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function formatApkSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getEffectiveInstalledVersion(): string {
  if (typeof window !== 'undefined' && isCapacitorNativeRuntime()) {
    const w = window as UpdaterBridgeWindow;
    try {
      const raw = w.AndroidBridge?.getNativeAppVersion?.();
      if (raw) {
        const parsed = JSON.parse(raw) as { versionName?: string };
        const clean = stripVersionPrefix(parsed.versionName || '');
        if (clean && /^\d+(\.\d+)+/.test(clean)) {
          return clean;
        }
      }
    } catch {
      // Ignore native version read failure
    }
  }
  if (typeof window !== 'undefined' && isTauriDesktopRuntime()) {
    const cached = getCachedDesktopVersion();
    if (cached) return stripVersionPrefix(cached);
  }
  return stripVersionPrefix(APP_VERSION) || '1.0.0';
}

export function subscribeInstalledVersionChange(
  onChange: (version: string) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => {
    onChange(getEffectiveInstalledVersion());
  };
  window.addEventListener(DESKTOP_VERSION_UPDATED_EVENT, handler);
  return () => {
    window.removeEventListener(DESKTOP_VERSION_UPDATED_EVENT, handler);
  };
}

export async function fetchLiveWebServerVersion(): Promise<{
  version: string;
  builtAt?: string;
} | null> {
  if (typeof window === 'undefined' || isCapacitorNativeRuntime() || isTauriDesktopRuntime()) {
    return null;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const base = import.meta.env.BASE_URL || '/';
    const resp = await fetch(`${base}version.json?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { version?: string; builtAt?: string };
    const clean = stripVersionPrefix(data.version || '');
    if (!clean || !/^\d+(\.\d+)+/.test(clean)) return null;
    return { version: clean, builtAt: data.builtAt };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function hasNativeApkInstaller(): boolean {
  if (typeof window === 'undefined' || !isCapacitorNativeRuntime()) return false;
  const w = window as UpdaterBridgeWindow;
  return typeof w.AndroidBridge?.downloadAndInstallApk === 'function';
}

export function startNativeApkDownloadAndInstall(downloadUrl: string, version: string): boolean {
  if (typeof window === 'undefined' || !isSafeHttpsUrl(downloadUrl)) return false;
  const w = window as UpdaterBridgeWindow;
  if (typeof w.AndroidBridge?.downloadAndInstallApk !== 'function') return false;
  w.AndroidBridge.downloadAndInstallApk(downloadUrl.trim(), version);
  return true;
}

export function installPendingNativeApk(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as UpdaterBridgeWindow;
  if (typeof w.AndroidBridge?.installPendingApk !== 'function') return false;
  w.AndroidBridge.installPendingApk();
  return true;
}

export function getNativeApkUpdateStatus(): NativeApkUpdateStatus | null {
  if (typeof window === 'undefined') return null;
  const w = window as UpdaterBridgeWindow;
  if (typeof w.AndroidBridge?.getApkUpdateStatus !== 'function') return null;
  try {
    const raw = w.AndroidBridge.getApkUpdateStatus();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeApkUpdateStatus>;
    const validStatus =
      parsed.status === 'downloading' ||
      parsed.status === 'permission_required' ||
      parsed.status === 'installing' ||
      parsed.status === 'error'
        ? parsed.status
        : 'idle';
    return {
      status: validStatus,
      progress:
        typeof parsed.progress === 'number' && Number.isFinite(parsed.progress)
          ? Math.max(0, Math.min(100, parsed.progress))
          : 0,
      downloadedBytes:
        typeof parsed.downloadedBytes === 'number' && Number.isFinite(parsed.downloadedBytes)
          ? Math.max(0, parsed.downloadedBytes)
          : 0,
      totalBytes:
        typeof parsed.totalBytes === 'number' && Number.isFinite(parsed.totalBytes)
          ? Math.max(0, parsed.totalBytes)
          : 0,
      version: typeof parsed.version === 'string' ? parsed.version : '',
      error: typeof parsed.error === 'string' ? parsed.error : '',
      canInstall: Boolean(parsed.canInstall),
      hasPendingApk: Boolean(parsed.hasPendingApk),
    };
  } catch {
    return null;
  }
}

export async function checkLatestApkRelease(
  repoOverride?: string,
  options?: { throwIfNoRepo?: boolean }
): Promise<AppUpdateInfo> {
  const repo = normalizeGithubRepo(repoOverride) || getDefaultConfiguredGithubRepo();
  const isNativeAndroid = isCapacitorNativeRuntime();
  const isDesktopApp = !isNativeAndroid && isTauriDesktopRuntime();
  const runtime: 'android' | 'desktop' | 'web' = isNativeAndroid
    ? 'android'
    : isDesktopApp
    ? 'desktop'
    : 'web';
  if (isDesktopApp) {
    await ensureDesktopVersionResolved();
  }
  const currentVersion = getEffectiveInstalledVersion();
  const throwIfNoRepo = options?.throwIfNoRepo !== false;

  let webServerVersion: string | null = null;
  let swUpdateReady = false;
  if (!isNativeAndroid && !isDesktopApp) {
    const [liveWeb, swReady] = await Promise.all([
      fetchLiveWebServerVersion(),
      checkWebServiceWorkerUpdate(),
    ]);
    webServerVersion = liveWeb?.version || null;
    swUpdateReady = swReady;
  }
  const webServerUpdateAvailable = Boolean(
    !isNativeAndroid &&
      !isDesktopApp &&
      (swUpdateReady || (webServerVersion && compareSemver(webServerVersion, currentVersion) > 0))
  );

  if (!repo) {
    if (!isNativeAndroid && !isDesktopApp && (webServerUpdateAvailable || !throwIfNoRepo)) {
      const targetWebVer =
        webServerVersion && compareSemver(webServerVersion, currentVersion) > 0
          ? webServerVersion
          : currentVersion;
      return {
        repo: '',
        runtime,
        currentVersion,
        latestVersion: targetWebVer,
        hasUpdate: webServerUpdateAvailable,
        releaseTitle: `Pembaruan Web TaskFlow Pro v${targetWebVer}`,
        releaseNotes: webServerUpdateAvailable
          ? 'Build web terbaru sudah tersedia di server dan siap diterapkan pada perangkat ini.'
          : '',
        publishedAt: null,
        releaseUrl: '',
        apkDownloadUrl: null,
        apkFileName: null,
        apkSizeBytes: null,
        webServerVersion,
        webServerUpdateAvailable,
        swUpdateReady,
        githubPagesUrl: null,
      };
    }
    throw new Error(
      'Repository GitHub Release belum dikonfigurasi. Isi format owner/repo di Pengaturan.'
    );
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);

  try {
    const headers: HeadersInit = {
      Accept: 'application/vnd.github+json',
    };
    let release: GithubReleasePayload | null = null;

    if (isDesktopApp) {
      const desktopRes = await checkDesktopGithubRelease(repo);
      if (desktopRes.ok) {
        release = desktopRes.data as GithubReleasePayload;
      } else if (!desktopRes.unavailable) {
        throw new Error(desktopRes.error);
      }
    }

    if (!release) {
      const latestResp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers,
        signal: controller.signal,
      });

      if (latestResp.ok) {
        release = (await latestResp.json()) as GithubReleasePayload;
      } else if (latestResp.status === 404) {
        const listResp = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=5`, {
          headers,
          signal: controller.signal,
        });
        if (!listResp.ok) {
          throw new Error(`Release belum ditemukan di repository "${repo}" (HTTP ${listResp.status}).`);
        }
        const list = (await listResp.json()) as GithubReleasePayload[];
        release = Array.isArray(list) ? list.find((r) => !r.draft && !r.prerelease) || null : null;
      } else {
        throw new Error(`Gagal mengecek GitHub Release (HTTP ${latestResp.status}).`);
      }
    }

    if (!release || !release.tag_name) {
      throw new Error(`Belum ada release yang dipublikasikan di "${repo}".`);
    }

    const githubVersion = stripVersionPrefix(release.tag_name) || currentVersion;
    const latestVersion =
      webServerVersion && compareSemver(webServerVersion, githubVersion) > 0
        ? webServerVersion
        : githubVersion;

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const signedApk = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('-signed.apk') &&
        isSafeHttpsUrl(a.browser_download_url)
    );
    const anyApk =
      signedApk ||
      assets.find(
        (a) =>
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.apk') &&
          isSafeHttpsUrl(a.browser_download_url)
      );

    const desktopExe = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('.exe') &&
        isSafeHttpsUrl(a.browser_download_url)
    );
    const desktopInstaller =
      desktopExe ||
      assets.find(
        (a) =>
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.msi') &&
          isSafeHttpsUrl(a.browser_download_url)
      );

    const hasNewerVersion = compareSemver(latestVersion, currentVersion) > 0;
    const hasUpdate = hasNewerVersion || webServerUpdateAvailable;
    const releaseUrl = isSafeHttpsUrl(release.html_url)
      ? release.html_url.trim()
      : `https://github.com/${repo}/releases/latest`;

    return {
      repo,
      runtime,
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseTitle: (release.name || `TaskFlow Pro v${latestVersion}`).trim(),
      releaseNotes: (release.body || '').trim(),
      publishedAt: release.published_at || null,
      releaseUrl,
      apkDownloadUrl: anyApk && isSafeHttpsUrl(anyApk.browser_download_url) ? anyApk.browser_download_url.trim() : null,
      apkFileName: anyApk?.name || null,
      apkSizeBytes: typeof anyApk?.size === 'number' ? anyApk.size : null,
      desktopDownloadUrl:
        desktopInstaller && isSafeHttpsUrl(desktopInstaller.browser_download_url)
          ? desktopInstaller.browser_download_url.trim()
          : null,
      desktopFileName: desktopInstaller?.name || null,
      desktopSizeBytes: typeof desktopInstaller?.size === 'number' ? desktopInstaller.size : null,
      webServerVersion,
      webServerUpdateAvailable,
      swUpdateReady,
      githubPagesUrl: deriveGithubPagesUrl(repo),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Waktu pengecekan update habis. Periksa koneksi internet Anda.');
    }
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    if (/failed to fetch|networkerror|load failed|fetch/i.test(rawMsg)) {
      throw new Error(
        'Gagal mengambil data rilis dari GitHub. Periksa koneksi internet atau firewall/VPN Anda.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
