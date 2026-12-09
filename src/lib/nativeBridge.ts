import type { Priority, TaskItem } from '../types/taskflow';
import { hasValidDeadline, hasValidReminder, parseDueTimestamp, toDateStr } from './utils';

export type AppRuntimeMode = 'capacitor-native' | 'pwa-standalone' | 'pwa-browser';

export interface WidgetFocusTaskItem {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  priority: Priority;
  scheduleDate: string | null;
  scheduleTime: string | null;
  isOverdue: boolean;
}

export interface WidgetFocusSnapshot {
  version: 1;
  generatedAt: string;
  todayStr: string;
  todayActiveCount: number;
  overdueCount: number;
  inboxPendingCount: number;
  topTasks: WidgetFocusTaskItem[];
}

export interface NativeQuickCaptureItem {
  id: string;
  rawText: string;
  receivedAt: string;
  source: 'widget' | 'share-target' | 'deep-link';
}

const WIDGET_SNAPSHOT_KEY = 'TaskFlowPro_WidgetSnapshot_v1';
const QUICK_QUEUE_KEY = 'TaskFlowPro_NativeQuickQueue_v1';

interface CapacitorLikeWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      Preferences?: {
        set?: (opts: { key: string; value: string }) => Promise<void>;
      };
    };
  };
  AndroidBridge?: {
    updateWidgetSnapshot?: (json: string) => void;
  };
  __TASKFLOW_NATIVE_BRIDGE__?: {
    getSnapshot: () => WidgetFocusSnapshot | null;
    enqueueQuickCapture: (rawText: string, source?: NativeQuickCaptureItem['source']) => void;
  };
}

export function detectAppRuntimeMode(): AppRuntimeMode {
  if (typeof window === 'undefined') return 'pwa-browser';
  const w = window as CapacitorLikeWindow;
  if (w.Capacitor?.isNativePlatform?.()) return 'capacitor-native';
  if (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true
  ) {
    return 'pwa-standalone';
  }
  return 'pwa-browser';
}

export function buildWidgetFocusSnapshot(
  tasks: TaskItem[],
  todayStr: string = toDateStr(new Date())
): WidgetFocusSnapshot {
  const nowMs = Date.now();
  const active = tasks.filter((t) => t.status === 'active');

  const overdue = active.filter((t) => {
    const dueMs = parseDueTimestamp(t);
    return hasValidDeadline(t) && dueMs !== null && dueMs < nowMs;
  });

  const todayActive = active.filter((t) => {
    const isDueToday = hasValidDeadline(t) && t.dueDate === todayStr;
    const isRemToday = hasValidReminder(t) && t.reminderDate === todayStr;
    return isDueToday || isRemToday;
  });

  const inboxPending = active.filter((t) => t.needsDetails);

  const priorityRank: Record<Priority, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };

  const mergedMap = new Map<string, TaskItem>();
  [...overdue, ...todayActive].forEach((t) => mergedMap.set(t.id, t));
  const sorted = Array.from(mergedMap.values()).sort((a, b) => {
    const aOver = hasValidDeadline(a) && (parseDueTimestamp(a) ?? Infinity) < nowMs ? 0 : 1;
    const bOver = hasValidDeadline(b) && (parseDueTimestamp(b) ?? Infinity) < nowMs ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    return (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
  });

  const topTasks: WidgetFocusTaskItem[] = sorted.slice(0, 5).map((t) => {
    const isDl = hasValidDeadline(t);
    const dueMs = parseDueTimestamp(t);
    return {
      id: t.id,
      title: t.title,
      category: t.category,
      subcategory: t.subcategory || '',
      priority: t.priority,
      scheduleDate: isDl ? t.dueDate : t.hasReminder ? t.reminderDate || null : null,
      scheduleTime: isDl ? t.dueTime : t.hasReminder ? t.reminderTime || null : null,
      isOverdue: Boolean(isDl && dueMs !== null && dueMs < nowMs),
    };
  });

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    todayStr,
    todayActiveCount: todayActive.length,
    overdueCount: overdue.length,
    inboxPendingCount: inboxPending.length,
    topTasks,
  };
}

export function publishWidgetFocusSnapshot(
  tasks: TaskItem[],
  todayStr: string = toDateStr(new Date())
): WidgetFocusSnapshot {
  const snapshot = buildWidgetFocusSnapshot(tasks, todayStr);
  if (typeof window === 'undefined') return snapshot;
  const serialized = JSON.stringify(snapshot);
  try {
    localStorage.setItem(WIDGET_SNAPSHOT_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }

  const w = window as CapacitorLikeWindow;
  try {
    w.AndroidBridge?.updateWidgetSnapshot?.(serialized);
  } catch {
    // Optional bridge
  }
  try {
    void w.Capacitor?.Plugins?.Preferences?.set?.({
      key: WIDGET_SNAPSHOT_KEY,
      value: serialized,
    });
  } catch {
    // Optional Capacitor Preferences plugin
  }
  return snapshot;
}

export function getStoredWidgetSnapshot(): WidgetFocusSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WIDGET_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WidgetFocusSnapshot;
  } catch {
    return null;
  }
}

export function enqueueNativeQuickCapture(
  rawText: string,
  source: NativeQuickCaptureItem['source'] = 'deep-link'
): void {
  if (typeof window === 'undefined' || !rawText.trim()) return;
  try {
    const existingRaw = localStorage.getItem(QUICK_QUEUE_KEY);
    const list: NativeQuickCaptureItem[] = existingRaw ? JSON.parse(existingRaw) : [];
    list.push({
      id: `nqc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      rawText: rawText.trim().slice(0, 300),
      receivedAt: new Date().toISOString(),
      source,
    });
    localStorage.setItem(QUICK_QUEUE_KEY, JSON.stringify(list.slice(-25)));
    window.dispatchEvent(new CustomEvent('taskflow:native-quick-capture'));
  } catch {
    // Ignore
  }
}

export function consumePendingNativeQuickAdds(): NativeQuickCaptureItem[] {
  if (typeof window === 'undefined') return [];
  const collected: NativeQuickCaptureItem[] = [];
  try {
    const raw = localStorage.getItem(QUICK_QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as NativeQuickCaptureItem[];
      if (Array.isArray(parsed)) collected.push(...parsed);
      localStorage.removeItem(QUICK_QUEUE_KEY);
    }
  } catch {
    // Ignore
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const qcParam = params.get('quickcapture') || params.get('text') || params.get('title');
    if (qcParam && qcParam.trim()) {
      collected.push({
        id: `url_${Date.now()}`,
        rawText: qcParam.trim().slice(0, 300),
        receivedAt: new Date().toISOString(),
        source: params.get('quickcapture') ? 'deep-link' : 'share-target',
      });
      params.delete('quickcapture');
      params.delete('text');
      params.delete('title');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {
    // Ignore
  }

  return collected;
}

export function registerNativeBridgeGlobals(): void {
  if (typeof window === 'undefined') return;
  const w = window as CapacitorLikeWindow;
  w.__TASKFLOW_NATIVE_BRIDGE__ = {
    getSnapshot: getStoredWidgetSnapshot,
    enqueueQuickCapture: enqueueNativeQuickCapture,
  };
}
