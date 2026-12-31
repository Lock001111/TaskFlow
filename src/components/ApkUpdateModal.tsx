import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Monitor,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  compareSemver,
  formatApkSize,
  getEffectiveInstalledVersion,
  getNativeApkUpdateStatus,
  hasNativeApkInstaller,
  installPendingNativeApk,
  startNativeApkDownloadAndInstall,
  subscribeInstalledVersionChange,
  type AppUpdateInfo,
  type NativeApkUpdateStatus,
} from '../lib/appUpdater';
import {
  downloadAndInstallDesktopUpdate,
  getDesktopUpdateStatus,
  isTauriDesktopRuntime,
  openDesktopExternalUrl,
  openDesktopInstallerFolder,
  restartDesktopAsAdmin,
  subscribeDesktopUpdateProgress,
  type DesktopUpdateStatus,
} from '../lib/desktopBridge';
import { isCapacitorNativeRuntime } from '../lib/notifications';

interface ApkUpdateModalProps {
  open: boolean;
  updateInfo: AppUpdateInfo | null;
  checking: boolean;
  errorMsg: string | null;
  webSwUpdateAvailable?: boolean;
  dismissedWebVersion?: string;
  zIndex?: number;
  standalone?: boolean;
  onClose: () => void;
  onRecheck: () => void;
  onApplyWebUpdate?: () => void;
  onDismissWebVersion?: (version: string) => void;
}

export const ApkUpdateModal: React.FC<ApkUpdateModalProps> = ({
  open,
  updateInfo,
  checking,
  errorMsg,
  webSwUpdateAvailable = false,
  dismissedWebVersion = '',
  zIndex,
  standalone = false,
  onClose,
  onRecheck,
  onApplyWebUpdate,
  onDismissWebVersion,
}) => {
  const [nativeStatus, setNativeStatus] = useState<NativeApkUpdateStatus | null>(() =>
    getNativeApkUpdateStatus()
  );
  const [desktopStatus, setDesktopStatus] = useState<DesktopUpdateStatus | null>(null);
  const [applyingWebUpdate, setApplyingWebUpdate] = useState(false);
  const [effectiveInstalledVersion, setEffectiveInstalledVersion] = useState<string>(() =>
    getEffectiveInstalledVersion()
  );

  useEffect(() => {
    setEffectiveInstalledVersion(getEffectiveInstalledVersion());
    return subscribeInstalledVersionChange(setEffectiveInstalledVersion);
  }, []);

  const isNativeAndroid = isCapacitorNativeRuntime();
  const isDesktopApp = !isNativeAndroid && isTauriDesktopRuntime();
  const canDirectInstall = hasNativeApkInstaller();
  const isDesktopDownloading =
    desktopStatus?.status === 'downloading' || desktopStatus?.status === 'installing';
  const isDownloading = nativeStatus?.status === 'downloading' || isDesktopDownloading;

  useEffect(() => {
    if (!open || !canDirectInstall) return;
    setNativeStatus(getNativeApkUpdateStatus());
    const interval = window.setInterval(() => {
      setNativeStatus(getNativeApkUpdateStatus());
    }, 350);
    return () => window.clearInterval(interval);
  }, [open, canDirectInstall]);

  useEffect(() => {
    if (!open || !isDesktopApp) return;
    let active = true;
    let unsub: (() => void) | null = null;
    void getDesktopUpdateStatus().then((st) => {
      if (active && st) setDesktopStatus(st);
    });
    void subscribeDesktopUpdateProgress((st) => {
      if (active) setDesktopStatus(st);
    }).then((cleanup) => {
      unsub = cleanup;
    });
    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [open, isDesktopApp]);

  useEffect(() => {
    if (!open) {
      setApplyingWebUpdate(false);
    }
  }, [open]);

  if (!open) return null;

  const installedVersion = updateInfo?.currentVersion || effectiveInstalledVersion;
  const targetVersion = updateInfo?.latestVersion || installedVersion;
  const hasNewerGithubVersion = Boolean(
    updateInfo && compareSemver(updateInfo.latestVersion, installedVersion) > 0
  );
  const webBuildReady = Boolean(
    !isNativeAndroid &&
      !isDesktopApp &&
      (webSwUpdateAvailable || updateInfo?.swUpdateReady || updateInfo?.webServerUpdateAvailable)
  );
  const hasUpdate = Boolean(updateInfo?.hasUpdate || webBuildReady);
  const apkUrl = updateInfo?.apkDownloadUrl || '';
  const desktopUrl = updateInfo?.desktopDownloadUrl || '';
  const sizeLabel = formatApkSize(
    isDesktopApp ? updateInfo?.desktopSizeBytes : updateInfo?.apkSizeBytes
  );
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const showGithubPagesLink = Boolean(
    !isNativeAndroid &&
      !isDesktopApp &&
      updateInfo?.githubPagesUrl &&
      !currentHost.endsWith('github.io') &&
      hasNewerGithubVersion &&
      !webBuildReady
  );
  const isCurrentlyDismissed = Boolean(
    !isNativeAndroid &&
      dismissedWebVersion &&
      dismissedWebVersion === targetVersion
  );

  const handleDirectDownloadAndInstall = () => {
    if (!apkUrl || !updateInfo) return;
    const started = startNativeApkDownloadAndInstall(apkUrl, updateInfo.latestVersion);
    if (started) {
      setNativeStatus(getNativeApkUpdateStatus());
    }
  };

  const handleDesktopDownloadAndInstall = async () => {
    if (!desktopUrl || !updateInfo || isDesktopDownloading) return;
    setDesktopStatus({
      status: 'downloading',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: updateInfo.desktopSizeBytes || 0,
      version: updateInfo.latestVersion,
      error: null,
    });
    const result = await downloadAndInstallDesktopUpdate(desktopUrl, updateInfo.latestVersion);
    if (!result.ok) {
      setDesktopStatus({
        status: 'error',
        progress: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        version: updateInfo.latestVersion,
        error: result.error || 'Gagal mengunduh installer pembaruan.',
      });
    }
  };

  const handleConfirmWebUpdate = () => {
    if (!onApplyWebUpdate) return;
    setApplyingWebUpdate(true);
    onApplyWebUpdate();
  };

  const panelContent = (
      <div
        className={
          standalone
            ? 'w-full h-screen flex flex-col bg-white dark:bg-slate-900 overflow-hidden'
            : 'w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden'
        }
        onClick={standalone ? undefined : (e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              {isNativeAndroid ? (
                <Smartphone className="w-4 h-4" />
              ) : isDesktopApp ? (
                <Monitor className="w-4 h-4" />
              ) : (
                <Globe className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {isNativeAndroid
                  ? 'Pembaruan Aplikasi Android TaskFlow Pro'
                  : isDesktopApp
                  ? 'Pembaruan Aplikasi Windows TaskFlow Pro'
                  : 'Pembaruan Web App TaskFlow Pro'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {isNativeAndroid
                  ? 'Versi terpasang'
                  : isDesktopApp
                  ? 'Versi desktop terpasang'
                  : 'Versi web aktif'}
                : v{installedVersion}
              </p>
            </div>
          </div>
          {!standalone && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2 min-w-0 overflow-hidden">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">
                {errorMsg}
              </div>
            </div>
          )}

          {checking && !updateInfo && (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <RefreshCw className="w-5 h-5 animate-spin text-indigo-600" />
              <span>
                {isNativeAndroid
                  ? 'Memeriksa versi APK terbaru dari GitHub Release...'
                  : isDesktopApp
                  ? 'Memeriksa installer Windows terbaru dari GitHub Release...'
                  : 'Memeriksa versi Web App & rilis terbaru di GitHub...'}
              </span>
            </div>
          )}

          {!checking && !updateInfo && !webBuildReady && !errorMsg && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 text-center space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Siap memeriksa pembaruan aplikasi (v{installedVersion})
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Klik tombol <strong>Cek Ulang</strong> di bawah untuk memuat informasi rilis terbaru.
              </p>
            </div>
          )}

          {(updateInfo || webBuildReady) && (
            <div
              className={`rounded-xl border p-3.5 space-y-2.5 ${
                hasUpdate
                  ? 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30'
                  : 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/60 dark:bg-emerald-950/25'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {hasUpdate ? (
                    <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {hasUpdate
                      ? !isNativeAndroid && webBuildReady
                        ? `Update Web Siap Dipasang: v${targetVersion}`
                        : `Versi Baru Tersedia: v${targetVersion}`
                      : `Sudah Menggunakan Versi Terbaru (v${installedVersion})`}
                  </span>
                </div>
                {updateInfo?.publishedAt && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {new Date(updateInfo.publishedAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                )}
              </div>

              <div className="text-[11.5px] text-slate-700 dark:text-slate-300 space-y-1.5">
                {updateInfo?.releaseTitle && (
                  <div className="font-semibold">{updateInfo.releaseTitle}</div>
                )}

                {!isNativeAndroid && !isDesktopApp && hasUpdate && (
                  <div className="rounded-lg bg-white/80 dark:bg-slate-900/70 border border-indigo-200/70 dark:border-indigo-900/60 px-2.5 py-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {webBuildReady ? (
                      <>
                        Build web terbaru sudah siap di server ini. Pilih{' '}
                        <strong>Perbarui Sekarang</strong> untuk memuat versi terbaru atau{' '}
                        <strong>Nanti</strong> jika Anda ingin menyelesaikan pekerjaan terlebih dahulu.
                      </>
                    ) : (
                      <>
                        Rilis <strong>v{targetVersion}</strong> sudah tersedia di GitHub, sedangkan server
                        web yang sedang dibuka masih berada di <strong>v{installedVersion}</strong>. Anda
                        dapat mencoba memuat ulang cache server web, membuka versi web GitHub Pages, atau
                        mengabaikan pemberitahuan untuk versi ini.
                      </>
                    )}
                  </div>
                )}

                {updateInfo?.releaseNotes && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed max-h-36 overflow-y-auto bg-white/70 dark:bg-slate-900/60 rounded-lg p-2.5 border border-slate-200/70 dark:border-slate-800">
                    {updateInfo.releaseNotes}
                  </p>
                )}

                {isNativeAndroid && updateInfo?.apkFileName && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                    File APK:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {updateInfo.apkFileName}
                    </strong>
                    {sizeLabel ? ` · ${sizeLabel}` : ''}
                  </div>
                )}

                {isDesktopApp && updateInfo?.desktopFileName && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                    Installer Windows:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {updateInfo.desktopFileName}
                    </strong>
                    {sizeLabel ? ` · ${sizeLabel}` : ''}
                  </div>
                )}

                {isDesktopApp && hasUpdate && desktopUrl && (
                  <div className="rounded-lg border border-indigo-200/80 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 px-2.5 py-2 text-[11px] text-indigo-900 dark:text-indigo-300 leading-relaxed">
                    💡 <strong>Info Program Files:</strong> Pemasang update kini otomatis meminta izin Administrator (UAC Windows) saat dijalankan agar penulisan file ke <code>C:\Program Files</code> berhasil tanpa perlu menutup aplikasi secara manual.
                  </div>
                )}

                {isDesktopApp && hasUpdate && !desktopUrl && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                    Installer Windows (<strong>.exe / .msi</strong>) untuk{' '}
                    <strong>v{targetVersion}</strong> belum tersedia di aset GitHub Release ini
                    (kemungkinan proses build Windows masih berjalan atau belum terunggah). Klik{' '}
                    <strong>Cek Ulang</strong> beberapa saat lagi.
                  </div>
                )}

                {isNativeAndroid && hasUpdate && !apkUrl && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                    File <strong>.apk</strong> untuk <strong>v{targetVersion}</strong> belum
                    tersedia di aset GitHub Release ini. Silakan klik <strong>Cek Ulang</strong>{' '}
                    beberapa saat lagi.
                  </div>
                )}

                {isCurrentlyDismissed && hasUpdate && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                    Notifikasi otomatis untuk versi v{targetVersion} sedang diabaikan.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Native Android Download / Install Progress & Permission Guidance */}
          {canDirectInstall && nativeStatus && nativeStatus.status !== 'idle' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-2">
              {nativeStatus.status === 'downloading' && (
                <>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <span>Mengunduh APK v{nativeStatus.version || updateInfo?.latestVersion}...</span>
                    <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
                      {nativeStatus.totalBytes > 0
                        ? `${nativeStatus.progress}%`
                        : formatApkSize(nativeStatus.downloadedBytes) || '...'}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-200"
                      style={{
                        width: `${
                          nativeStatus.totalBytes > 0 ? Math.max(4, nativeStatus.progress) : 40
                        }%`,
                      }}
                    />
                  </div>
                  {nativeStatus.totalBytes > 0 && (
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatApkSize(nativeStatus.downloadedBytes)} / {formatApkSize(nativeStatus.totalBytes)}
                    </div>
                  )}
                </>
              )}

              {nativeStatus.status === 'permission_required' && (
                <div className="space-y-2 text-xs text-amber-800 dark:text-amber-300">
                  <div className="flex items-start gap-2 font-semibold">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Aktifkan izin &ldquo;Pasang aplikasi tidak dikenal&rdquo; untuk TaskFlow Pro di Setelan Android, lalu ketuk tombol di bawah untuk melanjutkan pemasangan APK.
                    </span>
                  </div>
                  {nativeStatus.hasPendingApk && (
                    <button
                      type="button"
                      onClick={() => installPendingNativeApk()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Pasang APK Sekarang
                    </button>
                  )}
                </div>
              )}

              {nativeStatus.status === 'installing' && (
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Pemasang Android dibuka. Konfirmasi &ldquo;Update / Pasang&rdquo; pada dialog sistem.</span>
                </div>
              )}

              {nativeStatus.status === 'error' && nativeStatus.error && (
                <div className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-start gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">
                    {nativeStatus.error}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Windows Desktop Internal Download & In-Place Update Progress */}
          {isDesktopApp && desktopStatus && desktopStatus.status !== 'idle' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-2 min-w-0 overflow-hidden">
              {desktopStatus.status === 'downloading' && (
                <>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <span>Mengunduh pembaruan v{desktopStatus.version || targetVersion}...</span>
                    <span className="tabular-nums text-indigo-600 dark:text-indigo-400">
                      {desktopStatus.totalBytes > 0
                        ? `${desktopStatus.progress}%`
                        : formatApkSize(desktopStatus.downloadedBytes) || '...'}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-200"
                      style={{
                        width: `${
                          desktopStatus.totalBytes > 0 ? Math.max(4, desktopStatus.progress) : 40
                        }%`,
                      }}
                    />
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {desktopStatus.totalBytes > 0
                      ? `${formatApkSize(desktopStatus.downloadedBytes)} / ${formatApkSize(desktopStatus.totalBytes)}`
                      : 'Menghubungkan ke server rilis GitHub...'}
                  </div>
                </>
              )}

              {desktopStatus.status === 'installing' && (
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Unduhan selesai! Memasang pembaruan secara otomatis tanpa wizard — aplikasi akan menutup sebentar lalu terbuka ulang di versi terbaru.
                  </span>
                </div>
              )}

              {desktopStatus.status === 'error' && desktopStatus.error && (
                <div className="space-y-2 min-w-0">
                  <div className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-start gap-2 min-w-0 max-h-40 overflow-y-auto">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed">
                      {desktopStatus.error}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void openDesktopInstallerFolder(desktopStatus.version || targetVersion)}
                      className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer"
                    >
                      Buka Lokasi Installer (.exe)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void restartDesktopAsAdmin().then((res) => {
                          if (!res.ok && res.error) {
                            setDesktopStatus((prev) => ({
                              status: 'error',
                              progress: 0,
                              downloadedBytes: 0,
                              totalBytes: 0,
                              version: prev?.version || targetVersion,
                              error: res.error || null,
                            }));
                          }
                        });
                      }}
                      className="px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:border-amber-500 cursor-pointer"
                    >
                      Mulai Ulang sebagai Admin (Run as Admin)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={checking || isDownloading || applyingWebUpdate}
                onClick={onRecheck}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                Cek Ulang
              </button>

              {isNativeAndroid && updateInfo && (apkUrl || updateInfo.releaseUrl) && (
                <a
                  href={apkUrl || updateInfo.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{canDirectInstall ? 'Via Browser' : apkUrl ? 'Unduh APK' : 'Buka Release'}</span>
                </a>
              )}

              {isDesktopApp && (desktopUrl || updateInfo?.releaseUrl) && !(hasUpdate && !desktopUrl) && (
                <button
                  type="button"
                  onClick={() =>
                    void openDesktopExternalUrl(desktopUrl || updateInfo?.releaseUrl || '')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Via Browser
                </button>
              )}

              {!isNativeAndroid && !isDesktopApp && showGithubPagesLink && updateInfo?.githubPagesUrl && (
                <a
                  href={updateInfo.githubPagesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:border-indigo-400"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Web GitHub Pages
                </a>
              )}

              {!isNativeAndroid && !isDesktopApp && updateInfo?.releaseUrl && !showGithubPagesLink && (
                <a
                  href={updateInfo.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Rilis GitHub
                </a>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {!isNativeAndroid && hasUpdate && onDismissWebVersion && !isCurrentlyDismissed && (
                <button
                  type="button"
                  disabled={isDesktopDownloading}
                  onClick={() => {
                    onDismissWebVersion(targetVersion);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Abaikan Versi Ini
                </button>
              )}

              {!(
                (isNativeAndroid && canDirectInstall && hasUpdate && apkUrl) ||
                (isDesktopApp && hasUpdate && (desktopUrl || updateInfo?.releaseUrl)) ||
                (!isNativeAndroid && !isDesktopApp && hasUpdate && onApplyWebUpdate)
              ) && (
                <button
                  type="button"
                  disabled={desktopStatus?.status === 'installing'}
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {hasUpdate ? 'Nanti' : 'Tutup'}
                </button>
              )}
            </div>
          </div>

          {((isNativeAndroid && ((canDirectInstall && hasUpdate && apkUrl) || (!canDirectInstall && hasUpdate && apkUrl))) ||
            (isDesktopApp && hasUpdate && (desktopUrl || updateInfo?.releaseUrl)) ||
            (!isNativeAndroid && !isDesktopApp && hasUpdate && onApplyWebUpdate)) && (
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
              <button
                type="button"
                disabled={desktopStatus?.status === 'installing'}
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                Nanti
              </button>

              {isNativeAndroid && canDirectInstall && hasUpdate && apkUrl && (
                <button
                  type="button"
                  disabled={isDownloading}
                  onClick={handleDirectDownloadAndInstall}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isDownloading
                    ? `Mengunduh (${nativeStatus?.progress || 0}%)...`
                    : `Download & Pasang v${updateInfo?.latestVersion}`}
                </button>
              )}

              {isNativeAndroid && !canDirectInstall && hasUpdate && apkUrl && (
                <a
                  href={apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download APK v{updateInfo?.latestVersion}
                </a>
              )}

              {isDesktopApp && hasUpdate && desktopUrl && (
                <button
                  type="button"
                  disabled={isDesktopDownloading}
                  onClick={() => void handleDesktopDownloadAndInstall()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {desktopStatus?.status === 'downloading'
                    ? `Mengunduh (${desktopStatus.progress}%)...`
                    : desktopStatus?.status === 'installing'
                    ? 'Memasang Update...'
                    : `Download & Pasang v${updateInfo?.latestVersion}`}
                </button>
              )}

              {isDesktopApp && hasUpdate && !desktopUrl && updateInfo?.releaseUrl && (
                <button
                  type="button"
                  onClick={() => void openDesktopExternalUrl(updateInfo.releaseUrl)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Halaman Release
                </button>
              )}

              {!isNativeAndroid && !isDesktopApp && hasUpdate && onApplyWebUpdate && (
                <button
                  type="button"
                  disabled={applyingWebUpdate}
                  onClick={handleConfirmWebUpdate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${applyingWebUpdate ? 'animate-spin' : ''}`} />
                  {applyingWebUpdate
                    ? 'Memperbarui Web...'
                    : webBuildReady
                    ? `Perbarui Sekarang (v${targetVersion})`
                    : 'Muat Ulang & Perbarui'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
  );

  if (standalone) {
    return panelContent;
  }

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      {panelContent}
    </div>
  );
};
