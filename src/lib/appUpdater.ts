import { APP_VERSION } from '../types/taskflow';
import { isCapacitorNativeRuntime } from './notifications';

export interface AppUpdateInfo {
  repo: string;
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
  assets?: GithubReleaseAsset[];
}

export function getDefaultConfiguredGithubRepo(): string {
  const envRepo = (import.meta.env.VITE_GITHUB_REPO || '').trim();
  return normalizeGithubRepo(envRepo);
}

export function normalizeGithubRepo(raw?: string | null): string {
  const input = (raw || '').trim();
  if (!input) return '';
  const urlMatch = /^https?:\/\/github\.com\/([^/\s#?]+)\/([^/\s#?]+)/i.exec(input);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, '');
    return `${owner}/${repo}`;
  }
  const slugMatch = /^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?$/.exec(input);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2]}`;
  }
  return '';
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
  return stripVersionPrefix(APP_VERSION) || '1.0.0';
}

export function hasNativeApkInstaller(): boolean {
  if (typeof window === 'undefined' || !isCapacitorNativeRuntime()) return false;
  const w = window as UpdaterBridgeWindow;
  return typeof w.AndroidBridge?.downloadAndInstallApk === 'function';
}

export function startNativeApkDownloadAndInstall(downloadUrl: string, version: string): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as UpdaterBridgeWindow;
  if (typeof w.AndroidBridge?.downloadAndInstallApk !== 'function') return false;
  w.AndroidBridge.downloadAndInstallApk(downloadUrl, version);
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
      progress: typeof parsed.progress === 'number' ? parsed.progress : 0,
      downloadedBytes: typeof parsed.downloadedBytes === 'number' ? parsed.downloadedBytes : 0,
      totalBytes: typeof parsed.totalBytes === 'number' ? parsed.totalBytes : 0,
      version: typeof parsed.version === 'string' ? parsed.version : '',
      error: typeof parsed.error === 'string' ? parsed.error : '',
      canInstall: Boolean(parsed.canInstall),
      hasPendingApk: Boolean(parsed.hasPendingApk),
    };
  } catch {
    return null;
  }
}

export async function checkLatestApkRelease(repoOverride?: string): Promise<AppUpdateInfo> {
  const repo = normalizeGithubRepo(repoOverride) || getDefaultConfiguredGithubRepo();
  const currentVersion = getEffectiveInstalledVersion();

  if (!repo) {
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
      release = Array.isArray(list) ? list.find((r) => !r.draft) || null : null;
    } else {
      throw new Error(`Gagal mengecek GitHub Release (HTTP ${latestResp.status}).`);
    }

    if (!release || !release.tag_name) {
      throw new Error(`Belum ada release APK yang dipublikasikan di "${repo}".`);
    }

    const latestVersion = stripVersionPrefix(release.tag_name) || currentVersion;
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const signedApk = assets.find(
      (a) =>
        typeof a.name === 'string' &&
        a.name.toLowerCase().endsWith('-signed.apk') &&
        typeof a.browser_download_url === 'string'
    );
    const anyApk =
      signedApk ||
      assets.find(
        (a) =>
          typeof a.name === 'string' &&
          a.name.toLowerCase().endsWith('.apk') &&
          typeof a.browser_download_url === 'string'
      );

    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const releaseUrl =
      typeof release.html_url === 'string' && release.html_url
        ? release.html_url
        : `https://github.com/${repo}/releases/latest`;

    return {
      repo,
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseTitle: (release.name || `TaskFlow Pro v${latestVersion}`).trim(),
      releaseNotes: (release.body || '').trim(),
      publishedAt: release.published_at || null,
      releaseUrl,
      apkDownloadUrl: anyApk?.browser_download_url || null,
      apkFileName: anyApk?.name || null,
      apkSizeBytes: typeof anyApk?.size === 'number' ? anyApk.size : null,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Waktu pengecekan update habis. Periksa koneksi internet Anda.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
