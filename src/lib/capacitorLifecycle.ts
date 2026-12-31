import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { AppView } from '../types/taskflow';
import { enqueueNativeQuickCapture } from './nativeBridge';

export async function hideNativeSplashScreen(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 320 });
  } catch {
    // Ignore on unsupported platforms
  }
}

export async function exitNativeApp(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await CapacitorApp.exitApp();
  } catch {
    try {
      await CapacitorApp.minimizeApp();
    } catch {
      // Ignore on unsupported platforms
    }
  }
}

export async function setupNativeStatusBar(darkMode: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    // Both #0f172a and #4f46e5 backgrounds require light status bar icons (Style.Dark in Capacitor).
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: darkMode ? '#0f172a' : '#4f46e5' });
  } catch {
    // Ignore if StatusBar plugin unavailable
  }
}

export async function setupCapacitorAppListeners(callbacks: {
  onHardwareBack: () => boolean;
  onForegroundResume: () => void;
  onOpenView?: (view: AppView) => void;
  onOpenQuickSheet?: (fromWidget: boolean) => void;
  onOpenTaskId?: (taskId: string, fromWidget: boolean) => void;
  onOpenUpdateModal?: () => void;
  onOpenRelogin?: () => void;
}): Promise<() => Promise<void>> {
  if (!Capacitor.isNativePlatform()) {
    return async () => {};
  }

  const handles: { remove: () => Promise<void> }[] = [];
  let lastHandledUrl = '';
  let lastHandledAt = 0;

  const processDeepLinkUrl = (url: string | undefined | null) => {
    if (!url) return;
    const now = Date.now();
    if (url === lastHandledUrl && now - lastHandledAt < 1500) {
      return;
    }
    lastHandledUrl = url;
    lastHandledAt = now;
    try {
      const parsed = new URL(url);
      const fromWidget = parsed.searchParams.get('fromWidget') === '1';
      const viewParam = parsed.searchParams.get('view') as AppView | null;
      if (viewParam && ['myday', 'tasks', 'calendar', 'history', 'settings'].includes(viewParam)) {
        callbacks.onOpenView?.(viewParam);
      }
      const taskIdParam = parsed.searchParams.get('taskId');
      if (taskIdParam && taskIdParam.trim()) {
        callbacks.onOpenTaskId?.(taskIdParam.trim(), fromWidget);
      }
      const actionParam = parsed.searchParams.get('action');
      if (actionParam === 'quick-add') {
        callbacks.onOpenQuickSheet?.(fromWidget);
      } else if (actionParam === 'check-update') {
        callbacks.onOpenUpdateModal?.();
      } else if (actionParam === 'relogin') {
        callbacks.onOpenRelogin?.();
      }
      const qcText = parsed.searchParams.get('quickcapture') || parsed.searchParams.get('text');
      if (qcText && qcText.trim()) {
        enqueueNativeQuickCapture(qcText.trim(), 'deep-link');
      }
    } catch {
      // Ignore malformed deep link URLs
    }
  };

  try {
    const backHandle = await CapacitorApp.addListener('backButton', () => {
      const handled = callbacks.onHardwareBack();
      if (!handled) {
        void CapacitorApp.minimizeApp();
      }
    });
    handles.push(backHandle);

    const stateHandle = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        callbacks.onForegroundResume();
      }
    });
    handles.push(stateHandle);

    const urlHandle = await CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      processDeepLinkUrl(url);
    });
    handles.push(urlHandle);

    void CapacitorApp.getLaunchUrl()
      .then((res) => {
        if (res?.url) {
          processDeepLinkUrl(res.url);
        }
      })
      .catch(() => {});
  } catch {
    // Ignore listener errors
  }

  return async () => {
    for (const h of handles) {
      await h.remove().catch(() => {});
    }
  };
}
