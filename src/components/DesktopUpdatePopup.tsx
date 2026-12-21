import React, { useCallback, useEffect, useState } from 'react';
import { ApkUpdateModal } from './ApkUpdateModal';
import {
  checkLatestApkRelease,
  dismissWebUpdateVersion,
  getDismissedWebUpdateVersion,
  type AppUpdateInfo,
} from '../lib/appUpdater';
import {
  getDesktopUpdatePopupPayload,
  hideDesktopUpdatePopup,
  notifyDesktopUpdateDismissed,
  setDesktopUpdatePopupPayload,
  subscribeDesktopUpdatePopupData,
  type DesktopUpdatePopupPayload,
} from '../lib/desktopBridge';

export const DesktopUpdatePopup: React.FC = () => {
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dismissedWebVersion, setDismissedWebVersion] = useState<string>(() =>
    getDismissedWebUpdateVersion()
  );
  const [githubUpdateRepo, setGithubUpdateRepo] = useState<string | undefined>(undefined);

  const applyTheme = useCallback((theme?: string | null) => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  const applyPayload = useCallback(
    (payload: DesktopUpdatePopupPayload | null) => {
      if (!payload) return;
      if (payload.theme) applyTheme(payload.theme);
      setUpdateInfo((payload.updateInfo as AppUpdateInfo | null) ?? null);
      setChecking(Boolean(payload.checking));
      setErrorMsg(payload.errorMsg ?? null);
      if (typeof payload.dismissedWebVersion === 'string') {
        setDismissedWebVersion(payload.dismissedWebVersion);
      }
      if (payload.githubUpdateRepo) {
        setGithubUpdateRepo(payload.githubUpdateRepo);
      }
    },
    [applyTheme]
  );

  useEffect(() => {
    try {
      applyTheme(window.localStorage.getItem('TaskFlowPro_Theme_v5'));
    } catch {
      // Ignore storage error
    }

    let active = true;
    let unsub: (() => void) | null = null;

    void getDesktopUpdatePopupPayload().then((payload) => {
      if (active) applyPayload(payload);
    });

    void subscribeDesktopUpdatePopupData((payload) => {
      if (active) applyPayload(payload);
    }).then((cleanup) => {
      unsub = cleanup;
    });

    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, [applyPayload, applyTheme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void hideDesktopUpdatePopup();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleRecheck = useCallback(async () => {
    setChecking(true);
    setErrorMsg(null);
    const currentTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    try {
      const res = await checkLatestApkRelease(githubUpdateRepo, {
        throwIfNoRepo: true,
      });
      setUpdateInfo(res);
      setErrorMsg(null);
      void setDesktopUpdatePopupPayload({
        updateInfo: res,
        checking: false,
        errorMsg: null,
        dismissedWebVersion,
        githubUpdateRepo,
        theme: currentTheme,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memeriksa pembaruan aplikasi.';
      setErrorMsg(msg);
      void setDesktopUpdatePopupPayload({
        updateInfo,
        checking: false,
        errorMsg: msg,
        dismissedWebVersion,
        githubUpdateRepo,
        theme: currentTheme,
      });
    } finally {
      setChecking(false);
    }
  }, [dismissedWebVersion, githubUpdateRepo, updateInfo]);

  const handleDismiss = useCallback((version: string) => {
    dismissWebUpdateVersion(version);
    setDismissedWebVersion(version);
    void notifyDesktopUpdateDismissed(version);
  }, []);

  return (
    <ApkUpdateModal
      standalone
      open
      updateInfo={updateInfo}
      checking={checking}
      errorMsg={errorMsg}
      dismissedWebVersion={dismissedWebVersion}
      onClose={() => void hideDesktopUpdatePopup()}
      onRecheck={() => void handleRecheck()}
      onDismissWebVersion={handleDismiss}
    />
  );
};
