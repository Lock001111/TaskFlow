import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Download, LogOut, Monitor, RefreshCw, Smartphone } from 'lucide-react';
import type { WorkspaceSettings } from '../../types/taskflow';
import {
  getDesktopAutostart,
  getDesktopInfo,
  getStoredMinimizeToTrayPreference,
  setDesktopAutostart,
  setDesktopMinimizeToTray,
} from '../../lib/desktopBridge';
import { detectAppRuntimeMode, getStoredWidgetSnapshot } from '../../lib/nativeBridge';
import {
  getEffectiveInstalledVersion,
  subscribeInstalledVersionChange,
  type AppUpdateInfo,
} from '../../lib/appUpdater';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { PWAInstallButton } from '../PWAInstallButton';

interface SettingsSyncTabProps {
  user: User | null;
  isSigningIn: boolean;
  settings: WorkspaceSettings;
  availableApkUpdate?: AppUpdateInfo | null;
  apkUpdateChecking?: boolean;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onForceCloudSync: () => void;
  onCheckApkUpdate?: (isManual?: boolean) => void;
  onOpenApkUpdateModal?: () => void;
}

export const SettingsSyncTab: React.FC<SettingsSyncTabProps> = ({
  user,
  isSigningIn,
  settings,
  availableApkUpdate = null,
  apkUpdateChecking = false,
  onGoogleSignIn,
  onGoogleSignOut,
  onForceCloudSync,
  onCheckApkUpdate,
  onOpenApkUpdateModal,
}) => {
  const runtimeMode = detectAppRuntimeMode();
  const isDesktopApp = runtimeMode === 'tauri-desktop';
  const snap = getStoredWidgetSnapshot();
  const [autostartEnabled, setAutostartEnabled] = useState(false);
  const [minimizeToTray, setMinimizeToTray] = useState<boolean>(() =>
    getStoredMinimizeToTrayPreference()
  );
  const [desktopBusy, setDesktopBusy] = useState(false);
  const [installedVersion, setInstalledVersion] = useState<string>(() =>
    getEffectiveInstalledVersion()
  );

  useEffect(() => {
    setInstalledVersion(getEffectiveInstalledVersion());
    return subscribeInstalledVersionChange(setInstalledVersion);
  }, []);

  useEffect(() => {
    if (!isDesktopApp) return;
    let active = true;
    const syncDesktopState = () => {
      void getDesktopInfo().then((info) => {
        if (!active || !info) return;
        setAutostartEnabled(Boolean(info.autostartEnabled));
        setMinimizeToTray(Boolean(info.minimizeToTray));
        setInstalledVersion(getEffectiveInstalledVersion());
      });
    };
    syncDesktopState();
    const onFocus = () => {
      void getDesktopAutostart().then((val) => {
        if (active) setAutostartEnabled(val);
      });
    };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [isDesktopApp]);

  const handleToggleAutostart = async () => {
    if (desktopBusy) return;
    setDesktopBusy(true);
    const next = !autostartEnabled;
    const ok = await setDesktopAutostart(next);
    if (ok) {
      setAutostartEnabled(next);
    }
    setDesktopBusy(false);
  };

  const handleToggleMinimizeToTray = async () => {
    const next = !minimizeToTray;
    setMinimizeToTray(next);
    await setDesktopMinimizeToTray(next);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Sinkronisasi Cloud Real-Time
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Masuk dengan akun Google Anda agar seluruh tugas, riwayat, kategori, dan pengaturan langsung tersinkron otomatis antar PC dan HP secara real-time.
            </p>
          </div>
          {user ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onForceCloudSync}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Sekarang
              </button>
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          ) : (
            <GoogleSignInButton onClick={onGoogleSignIn} disabled={isSigningIn} />
          )}
        </div>

        <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <div>
            Status:{' '}
            {user ? (
              <strong className="text-emerald-600 dark:text-emerald-400">
                Terhubung sebagai {user.email || user.displayName}
              </strong>
            ) : (
              <strong className="text-slate-600 dark:text-slate-400">
                Penyimpanan Lokal (Offline-First)
              </strong>
            )}
          </div>
          <div className="text-slate-500 dark:text-slate-400 tabular-nums">
            Terakhir sync:{' '}
            {settings.lastSyncAt
              ? new Date(settings.lastSyncAt).toLocaleString('id-ID')
              : '-'}
          </div>
        </div>
      </div>

      {isDesktopApp ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Monitor className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Aplikasi Desktop Windows (System Tray)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                TaskFlow Pro tetap aktif di area notifikasi Windows (sebelah jam) sehingga pengingat, snooze, dan sinkronisasi terus berjalan meski jendela ditutup.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              Mode: Windows Desktop (Tauri)
            </span>
          </div>

          <div className="space-y-2">
            <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Sembunyikan ke System Tray saat tombol X ditekan
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Jika dimatikan, menutup jendela akan langsung keluar dari aplikasi.
                </div>
              </div>
              <input
                type="checkbox"
                checked={minimizeToTray}
                onChange={() => void handleToggleMinimizeToTray()}
                className="w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Mulai otomatis saat Windows menyala (Autostart)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Aplikasi langsung berjalan senyap di System Tray saat login Windows.
                </div>
              </div>
              <input
                type="checkbox"
                checked={autostartEnabled}
                disabled={desktopBusy}
                onChange={() => void handleToggleAutostart()}
                className="w-4 h-4 accent-indigo-600 cursor-pointer shrink-0 disabled:opacity-50"
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Instalasi Aplikasi Mandiri (PWA)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Pasang TaskFlow Pro di Windows, Mac, Android, atau iOS agar dapat diakses cepat dan tetap bekerja saat offline.
              </p>
            </div>
            <PWAInstallButton variant="settings" />
          </div>
        </div>
      )}

      {/* Native Companion & Android Widget Bridge Readiness */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Kesiapan Native Companion & Widget Android
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {runtimeMode === 'capacitor-native'
                ? 'Aplikasi berjalan di mode Android Hybrid (Capacitor). Tersedia 5 pilihan Widget Layar Utama (Daftar Tugas, Fokus Ringkas, Grup & Kategori, Catat Cepat, & Tombol Catat) dengan opsi filter, tema terang/gelap, dan tombol + Catat Cepat.'
                : 'Bridge snapshot fokus harian & antrean quick-capture sudah aktif untuk 5 pilihan Widget Android (Daftar Tugas, Fokus Ringkas, Grup & Kategori, Catat Cepat, & Tombol Catat).'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
            Mode:{' '}
            {runtimeMode === 'capacitor-native'
              ? 'Android Native (Capacitor)'
              : runtimeMode === 'tauri-desktop'
              ? 'Windows Desktop (Tauri)'
              : runtimeMode === 'pwa-standalone'
              ? 'PWA Standalone'
              : 'PWA Browser'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <div className="text-[11px] text-slate-500">Fokus Hari Ini</div>
            <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {snap ? snap.todayActiveCount : 0} tugas
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <div className="text-[11px] text-slate-500">Terlambat</div>
            <div className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
              {snap ? snap.overdueCount : 0} tugas
            </div>
          </div>
          <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
            <div className="text-[11px] text-slate-500">Inbox Cepat</div>
            <div className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {snap ? snap.inboxPendingCount : 0} tugas
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-800 dark:text-slate-100">
            Versi Aplikasi TaskFlow Pro
          </span>
          <span className="px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
            v{installedVersion}
          </span>
          {availableApkUpdate?.hasUpdate && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold tabular-nums">
              Baru: v{availableApkUpdate.latestVersion}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {availableApkUpdate?.hasUpdate && onOpenApkUpdateModal ? (
            <button
              type="button"
              onClick={onOpenApkUpdateModal}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Download className="w-3 h-3" />
              Update v{availableApkUpdate.latestVersion}
            </button>
          ) : (
            onCheckApkUpdate && (
              <button
                type="button"
                disabled={apkUpdateChecking}
                onClick={() => onCheckApkUpdate(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${apkUpdateChecking ? 'animate-spin' : ''}`} />
                Cek Update
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
