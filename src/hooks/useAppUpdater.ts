import { useCallback, useEffect, useRef, useState } from 'react';
import type { InAppNotification } from '../types/taskflow';
import {
  checkLatestApkRelease,
  getDefaultConfiguredGithubRepo,
  getDismissedWebUpdateVersion,
  isSwUpdateReady,
  normalizeGithubRepo,
  SW_NEED_REFRESH_EVENT,
  type AppUpdateInfo,
} from '../lib/appUpdater';
import {
  isTauriDesktopRuntime,
  sendDesktopNotification,
  showDesktopUpdatePopup,
  subscribeDesktopUpdateDismissed,
} from '../lib/desktopBridge';
import { dispatchSystemPushNotification, isCapacitorNativeRuntime } from '../lib/notifications';
import { saveNativeUpdateConfig } from '../lib/nativeBridge';

interface UseAppUpdaterOptions {
  hydrated: boolean;
  autoCheckApkUpdate?: boolean;
  githubUpdateRepo?: string;
  pushEnabled?: boolean;
  setInAppNotifications: React.Dispatch<React.SetStateAction<InAppNotification[]>>;
  showToast: (
    title: string,
    msg?: string,
    type?: 'info' | 'success' | 'warning' | 'danger',
    options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
  ) => void;
}

export function useAppUpdater({
  hydrated,
  autoCheckApkUpdate,
  githubUpdateRepo,
  pushEnabled,
  setInAppNotifications,
  showToast,
}: UseAppUpdaterOptions) {
  const [apkUpdateModalOpen, setApkUpdateModalOpen] = useState(false);
  const [availableApkUpdate, setAvailableApkUpdate] = useState<AppUpdateInfo | null>(null);
  const [apkUpdateChecking, setApkUpdateChecking] = useState(false);
  const [apkUpdateLastCheckedAt, setApkUpdateLastCheckedAt] = useState<string | null>(null);
  const [apkUpdateError, setApkUpdateError] = useState<string | null>(null);
  const [webSwUpdateAvailable, setWebSwUpdateAvailable] = useState<boolean>(
    () => !isCapacitorNativeRuntime() && !isTauriDesktopRuntime() && isSwUpdateReady()
  );
  const [dismissedWebVersion, setDismissedWebVersion] = useState<string>(() =>
    getDismissedWebUpdateVersion()
  );
  const autoUpdateCheckedRef = useRef(false);
  const availableApkUpdateRef = useRef<AppUpdateInfo | null>(null);
  availableApkUpdateRef.current = availableApkUpdate;

  const handleCheckApkUpdate = useCallback(
    async (isManual = false, options?: { fromTray?: boolean }) => {
      const fromTray = Boolean(options?.fromTray);
      const isNativeAndroid = isCapacitorNativeRuntime();
      const isDesktopApp = !isNativeAndroid && isTauriDesktopRuntime();
      const isPackagedApp = isNativeAndroid || isDesktopApp;
      const currentTheme =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
          ? 'dark'
          : 'light';
      setApkUpdateChecking(true);
      setApkUpdateError(null);
      if (isManual && fromTray && isDesktopApp) {
        void showDesktopUpdatePopup({
          updateInfo: availableApkUpdateRef.current,
          checking: true,
          errorMsg: null,
          dismissedWebVersion,
          githubUpdateRepo,
          theme: currentTheme,
        });
      }
      try {
        const res = await checkLatestApkRelease(githubUpdateRepo, {
          throwIfNoRepo: isManual,
        });
        setAvailableApkUpdate(res);
        setApkUpdateLastCheckedAt(new Date().toISOString());
        if (!isPackagedApp && res.swUpdateReady) {
          setWebSwUpdateAvailable(true);
        }

        const hasPlatformPackage = isNativeAndroid
          ? Boolean(res.apkDownloadUrl)
          : isDesktopApp
          ? Boolean(res.desktopDownloadUrl)
          : true;

        if (isNativeAndroid) {
          saveNativeUpdateConfig({
            markCheckedNow: true,
            ...(res.hasUpdate && hasPlatformPackage ? { notifiedVersion: res.latestVersion } : {}),
          });
        }

        if (res.hasUpdate) {
          const isVersionDismissed =
            !isNativeAndroid &&
            !isManual &&
            dismissedWebVersion &&
            dismissedWebVersion === res.latestVersion &&
            (isDesktopApp || !res.swUpdateReady);

          if (!isVersionDismissed && (hasPlatformPackage || isManual)) {
            const notifId = `app_update_${res.latestVersion}`;
            const title = isNativeAndroid
              ? `Update Tersedia: TaskFlow Pro v${res.latestVersion}`
              : isDesktopApp
              ? `Update Desktop Tersedia: TaskFlow Pro v${res.latestVersion}`
              : `Update Web Tersedia: TaskFlow Pro v${res.latestVersion}`;
            const body = isNativeAndroid
              ? hasPlatformPackage
                ? `Versi terpasang v${res.currentVersion}. Ketuk untuk mengunduh & memasang APK terbaru.`
                : `Rilis v${res.latestVersion} sudah tersedia, namun file APK belum terunggah.`
              : isDesktopApp
              ? hasPlatformPackage
                ? `Versi desktop terpasang v${res.currentVersion}. Klik untuk mengunduh & memasang pembaruan Windows terbaru langsung dari aplikasi.`
                : `Rilis v${res.latestVersion} sudah tersedia di GitHub, namun installer Windows (.exe) belum terunggah.`
              : `Versi web aktif v${res.currentVersion}. Klik untuk memilih perbarui sekarang atau abaikan.`;
            const nowIso = new Date().toISOString();

            if (hasPlatformPackage) {
              setInAppNotifications((prev) => {
                const exists = prev.some((n) => n.id === notifId);
                if (exists && !isManual) return prev;
                const entry: InAppNotification = {
                  id: notifId,
                  title,
                  body,
                  taskId: 'app_update',
                  urgent: true,
                  kind: 'app_update',
                  createdAt: nowIso,
                  read: false,
                };
                return [entry, ...prev.filter((n) => n.id !== notifId)].slice(0, 80);
              });

              if (isPackagedApp && !isManual && pushEnabled !== false) {
                void dispatchSystemPushNotification(
                  title,
                  body,
                  notifId,
                  false,
                  undefined,
                  undefined,
                  'reminder'
                );
              }
            }

            if (hasPlatformPackage) {
              showToast(
                isNativeAndroid
                  ? 'Update APK Tersedia'
                  : isDesktopApp
                  ? 'Update Desktop Tersedia'
                  : 'Update Web Tersedia',
                isNativeAndroid
                  ? `TaskFlow Pro v${res.latestVersion} siap dipasang.`
                  : isDesktopApp
                  ? `Pembaruan Windows v${res.latestVersion} siap diunduh & dipasang.`
                  : `Versi v${res.latestVersion} tersedia. Pilih perbarui atau nanti.`,
                'info',
                {
                  actionLabel: isNativeAndroid
                    ? 'Update APK'
                    : isDesktopApp
                    ? 'Update Desktop'
                    : 'Pilih Update',
                  onAction: () => setApkUpdateModalOpen(true),
                  durationMs: 9000,
                }
              );
            }
          }

          if (isManual) {
            if (fromTray && isDesktopApp) {
              void showDesktopUpdatePopup({
                updateInfo: res,
                checking: false,
                errorMsg: null,
                dismissedWebVersion,
                githubUpdateRepo,
                theme: currentTheme,
              });
            } else {
              setApkUpdateModalOpen(true);
            }
          }
        } else if (isManual) {
          if (fromTray && isDesktopApp) {
            void showDesktopUpdatePopup({
              updateInfo: res,
              checking: false,
              errorMsg: null,
              dismissedWebVersion,
              githubUpdateRepo,
              theme: currentTheme,
            });
            void sendDesktopNotification(
              'Aplikasi Sudah Terbaru',
              `Anda sudah memakai versi terbaru v${res.currentVersion}.`,
              { kind: 'reminder', tag: 'tray_update_latest' }
            );
          } else {
            showToast('Aplikasi Sudah Terbaru', `Anda sudah memakai v${res.currentVersion}.`, 'success');
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal memeriksa pembaruan aplikasi.';
        setApkUpdateError(msg);
        if (isManual) {
          if (fromTray && isDesktopApp) {
            void showDesktopUpdatePopup({
              updateInfo: availableApkUpdateRef.current,
              checking: false,
              errorMsg: msg,
              dismissedWebVersion,
              githubUpdateRepo,
              theme: currentTheme,
            });
          } else {
            showToast('Gagal Cek Update', msg, 'warning');
            setApkUpdateModalOpen(true);
          }
        }
      } finally {
        setApkUpdateChecking(false);
      }
    },
    [dismissedWebVersion, githubUpdateRepo, pushEnabled, setInAppNotifications, showToast]
  );

  useEffect(() => {
    if (!isTauriDesktopRuntime()) return;
    let unsub: (() => void) | null = null;
    void subscribeDesktopUpdateDismissed((version) => {
      setDismissedWebVersion(version);
    }).then((cleanup) => {
      unsub = cleanup;
    });
    return () => {
      if (unsub) unsub();
    };
  }, []);

  useEffect(() => {
    if (isCapacitorNativeRuntime() || isTauriDesktopRuntime()) return;
    const onSwRefresh = () => {
      setWebSwUpdateAvailable(true);
      showToast(
        'Pembaruan Web Siap',
        'Versi web baru telah diunduh di latar belakang. Pilih perbarui atau nanti.',
        'info',
        {
          actionLabel: 'Pilih Update',
          onAction: () => setApkUpdateModalOpen(true),
          durationMs: 10000,
        }
      );
    };
    window.addEventListener(SW_NEED_REFRESH_EVENT, onSwRefresh);
    return () => window.removeEventListener(SW_NEED_REFRESH_EVENT, onSwRefresh);
  }, [showToast]);

  useEffect(() => {
    if (!hydrated || !isCapacitorNativeRuntime()) return;
    saveNativeUpdateConfig({
      autoCheckApkUpdate: autoCheckApkUpdate !== false,
      githubUpdateRepo: normalizeGithubRepo(githubUpdateRepo) || '',
      dismissedVersion: dismissedWebVersion || '',
      pushEnabled: pushEnabled !== false,
    });
  }, [hydrated, autoCheckApkUpdate, githubUpdateRepo, pushEnabled, dismissedWebVersion]);

  useEffect(() => {
    if (!hydrated || autoUpdateCheckedRef.current) return;
    if (autoCheckApkUpdate === false) return;
    const configuredRepo = normalizeGithubRepo(githubUpdateRepo) || getDefaultConfiguredGithubRepo();
    if (!configuredRepo && (isCapacitorNativeRuntime() || isTauriDesktopRuntime())) return;
    autoUpdateCheckedRef.current = true;
    const timer = window.setTimeout(() => {
      void handleCheckApkUpdate(false);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [hydrated, autoCheckApkUpdate, githubUpdateRepo, handleCheckApkUpdate]);

  return {
    apkUpdateModalOpen,
    setApkUpdateModalOpen,
    availableApkUpdate,
    apkUpdateChecking,
    apkUpdateLastCheckedAt,
    apkUpdateError,
    webSwUpdateAvailable,
    dismissedWebVersion,
    setDismissedWebVersion,
    handleCheckApkUpdate,
  };
}
