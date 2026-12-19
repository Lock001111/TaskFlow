import { Capacitor } from '@capacitor/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary';
import App from './App.tsx';
import './index.css';

import {
  notifySwNeedRefresh,
  setSwRegistrationRef,
  setSwUpdateExecutor,
} from './lib/appUpdater';
import { DesktopQuickAddPopup } from './components/DesktopQuickAddPopup';
import { isTauriDesktopRuntime } from './lib/desktopBridge';

const isQuickAddPopupWindow =
  typeof window !== 'undefined' &&
  isTauriDesktopRuntime() &&
  new URLSearchParams(window.location.search).get('window') === 'quick-add';

if (Capacitor.isNativePlatform() || isTauriDesktopRuntime()) {
  const hadController =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    Boolean(navigator.serviceWorker.controller);

  const cleanupTasks: Promise<unknown>[] = [];
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    cleanupTasks.push(
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .catch(() => {})
    );
  }
  if (typeof window !== 'undefined' && 'caches' in window) {
    cleanupTasks.push(
      window.caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => window.caches.delete(key))))
        .catch(() => {})
    );
  }

  if (
    !isQuickAddPopupWindow &&
    hadController &&
    typeof sessionStorage !== 'undefined' &&
    !sessionStorage.getItem('tf_sw_cleared')
  ) {
    sessionStorage.setItem('tf_sw_cleared', '1');
    void Promise.allSettled(cleanupTasks).finally(() => {
      window.location.reload();
    });
  }
} else {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      notifySwNeedRefresh();
    },
    onRegisteredSW(_swUrl, registration) {
      setSwRegistrationRef(registration);
      if (registration?.waiting) {
        notifySwNeedRefresh();
      }
    },
  });
  setSwUpdateExecutor(updateSW);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isQuickAddPopupWindow ? <DesktopQuickAddPopup /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);
