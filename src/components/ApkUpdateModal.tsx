import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatApkSize,
  getEffectiveInstalledVersion,
  getNativeApkUpdateStatus,
  hasNativeApkInstaller,
  installPendingNativeApk,
  startNativeApkDownloadAndInstall,
  type AppUpdateInfo,
  type NativeApkUpdateStatus,
} from '../lib/appUpdater';

interface ApkUpdateModalProps {
  open: boolean;
  updateInfo: AppUpdateInfo | null;
  checking: boolean;
  errorMsg: string | null;
  zIndex?: number;
  onClose: () => void;
  onRecheck: () => void;
}

export const ApkUpdateModal: React.FC<ApkUpdateModalProps> = ({
  open,
  updateInfo,
  checking,
  errorMsg,
  zIndex,
  onClose,
  onRecheck,
}) => {
  const [nativeStatus, setNativeStatus] = useState<NativeApkUpdateStatus | null>(() =>
    getNativeApkUpdateStatus()
  );

  const canDirectInstall = hasNativeApkInstaller();
  const isDownloading = nativeStatus?.status === 'downloading';

  useEffect(() => {
    if (!open || !canDirectInstall) return;
    setNativeStatus(getNativeApkUpdateStatus());
    const interval = window.setInterval(() => {
      setNativeStatus(getNativeApkUpdateStatus());
    }, 350);
    return () => window.clearInterval(interval);
  }, [open, canDirectInstall]);

  if (!open) return null;

  const installedVersion = updateInfo?.currentVersion || getEffectiveInstalledVersion();
  const hasUpdate = Boolean(updateInfo?.hasUpdate);
  const apkUrl = updateInfo?.apkDownloadUrl || '';
  const sizeLabel = formatApkSize(updateInfo?.apkSizeBytes);

  const handleDirectDownloadAndInstall = () => {
    if (!apkUrl || !updateInfo) return;
    const started = startNativeApkDownloadAndInstall(apkUrl, updateInfo.latestVersion);
    if (started) {
      setNativeStatus(getNativeApkUpdateStatus());
    }
  };

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Pembaruan Aplikasi TaskFlow Pro
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Versi terpasang: v{installedVersion}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="min-w-0">{errorMsg}</div>
            </div>
          )}

          {checking && !updateInfo && (
            <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <RefreshCw className="w-5 h-5 animate-spin text-indigo-600" />
              <span>Memeriksa versi APK terbaru dari GitHub Release...</span>
            </div>
          )}

          {updateInfo && (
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
                      ? `Update Tersedia: v${updateInfo.latestVersion}`
                      : `Aplikasi Sudah Terbaru (v${installedVersion})`}
                  </span>
                </div>
                {updateInfo.publishedAt && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {new Date(updateInfo.publishedAt).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                )}
              </div>

              <div className="text-[11.5px] text-slate-700 dark:text-slate-300 space-y-1">
                <div className="font-semibold">{updateInfo.releaseTitle}</div>
                {updateInfo.releaseNotes && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed max-h-36 overflow-y-auto bg-white/70 dark:bg-slate-900/60 rounded-lg p-2.5 border border-slate-200/70 dark:border-slate-800">
                    {updateInfo.releaseNotes}
                  </p>
                )}
                {updateInfo.apkFileName && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                    File APK: <strong className="text-slate-700 dark:text-slate-200">{updateInfo.apkFileName}</strong>
                    {sizeLabel ? ` · ${sizeLabel}` : ''}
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
                <div className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{nativeStatus.error}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={checking || isDownloading}
            onClick={onRecheck}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Cek Ulang
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {updateInfo && (apkUrl || updateInfo.releaseUrl) && (
              <a
                href={apkUrl || updateInfo.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{canDirectInstall ? 'Via Browser' : apkUrl ? 'Unduh APK' : 'Buka Release'}</span>
              </a>
            )}

            {canDirectInstall && hasUpdate && apkUrl && (
              <button
                type="button"
                disabled={isDownloading}
                onClick={handleDirectDownloadAndInstall}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {isDownloading
                  ? `Mengunduh (${nativeStatus?.progress || 0}%)...`
                  : `Download & Pasang v${updateInfo?.latestVersion}`}
              </button>
            )}

            {!canDirectInstall && hasUpdate && apkUrl && (
              <a
                href={apkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
              >
                <Download className="w-3.5 h-3.5" />
                Download APK v{updateInfo?.latestVersion}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
