import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type {
  CategoryGroup,
  CustomIntervalUnit,
  Priority,
  QuickAddDefaultTimeMode,
  RecurrenceType,
  TaskItem,
} from '../types/taskflow';
import {
  getCategoryColor,
  getTaskOverdueKind,
  hasValidDeadline,
  hasValidReminder,
  parseDueTimestamp,
  toDateStr,
  uid,
} from './utils';

import { isTauriDesktopRuntime } from './desktopBridge';

export type AppRuntimeMode =
  | 'capacitor-native'
  | 'tauri-desktop'
  | 'pwa-standalone'
  | 'pwa-browser';

export interface WidgetFocusTaskItem {
  id: string;
  title: string;
  description?: string;
  category: string;
  categoryColor?: string;
  subcategory: string;
  priority: Priority;
  scheduleDate: string | null;
  scheduleTime: string | null;
  isOverdue: boolean;
  hasDeadline: boolean;
  hasReminder: boolean;
  createdAt: string;
}

export interface WidgetFocusSnapshot {
  version: 1;
  generatedAt: string;
  todayStr: string;
  todayActiveCount: number;
  overdueCount: number;
  overdueDeadlineCount?: number;
  overdueReminderCount?: number;
  inboxPendingCount: number;
  activeCount: number;
  categories?: string[];
  categoryColors?: Record<string, string>;
  categorySubcategories?: Record<string, string[]>;
  categoryTags?: Record<string, string[]>;
  knownTags?: string[];
  defaultNotifyOffsets?: string[];
  quickAddDefaultTimeMode?: QuickAddDefaultTimeMode;
  quickAddDefaultTimeFixed?: string;
  quickAddDefaultTimeOffsetMinutes?: number;
  topTasks: WidgetFocusTaskItem[];
  activeTasks: WidgetFocusTaskItem[];
}

export interface NativeQuickCaptureItem {
  id: string;
  rawText: string;
  receivedAt: string;
  source: 'widget' | 'share-target' | 'deep-link';
}

export interface NativePendingWidgetTask {
  id: string;
  title: string;
  category: string;
  subcategory?: string;
  priority: Priority;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  hasReminder: boolean;
  reminderDate: string | null;
  reminderTime: string | null;
  recurrence?: RecurrenceType;
  customIntervalValue?: number;
  customIntervalUnit?: CustomIntervalUnit;
  tags?: string[];
  rawText: string;
  scheduleOverridden?: boolean;
  createdAt: string;
  syncedToCloud?: boolean;
}

export interface NativePendingWidgetCompletion {
  id: string;
  completedAt: string;
  syncedToCloud?: boolean;
  regeneratedInCloud?: boolean;
  historyWrittenInCloud?: boolean;
  historyId?: string;
}

const WIDGET_SNAPSHOT_KEY = 'TaskFlowPro_WidgetSnapshot_v1';
const QUICK_QUEUE_KEY = 'TaskFlowPro_NativeQuickQueue_v1';

interface CapacitorLikeWindow extends Window {
  AndroidBridge?: {
    updateWidgetSnapshot?: (json: string) => void;
    consumePendingWidgetTasks?: () => string;
    consumePendingWidgetCompletions?: () => string;
    saveCloudAuthSession?: (json: string) => void;
    saveUpdateConfig?: (json: string) => void;
  };
  __TASKFLOW_PENDING_ANDROID_SHARE__?: string[];
  __TASKFLOW_NATIVE_BRIDGE__?: {
    getSnapshot: () => WidgetFocusSnapshot | null;
    enqueueQuickCapture: (rawText: string, source?: NativeQuickCaptureItem['source']) => void;
  };
}

export function detectAppRuntimeMode(): AppRuntimeMode {
  if (typeof window === 'undefined') return 'pwa-browser';
  if (Capacitor.isNativePlatform()) return 'capacitor-native';
  if (isTauriDesktopRuntime()) return 'tauri-desktop';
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
  todayStr: string = toDateStr(new Date()),
  categories?: CategoryGroup[],
  knownTags?: string[],
  defaultTimeConfig?: {
    quickAddDefaultTimeMode?: QuickAddDefaultTimeMode;
    quickAddDefaultTimeFixed?: string;
    quickAddDefaultTimeOffsetMinutes?: number;
  },
  defaultNotifyOffsets?: string[]
): WidgetFocusSnapshot {
  const nowMs = Date.now();
  const active = tasks.filter((t) => t.status === 'active');

  let overdueDeadlineCount = 0;
  let overdueReminderCount = 0;
  const overdue = active.filter((t) => {
    const kind = getTaskOverdueKind(t, nowMs, todayStr);
    if (kind === 'deadline') overdueDeadlineCount++;
    else if (kind === 'reminder') overdueReminderCount++;
    return kind !== null;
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

  const catList = Array.isArray(categories) ? categories : [];
  const categoryColors: Record<string, string> = {};
  const categorySubcategories: Record<string, string[]> = {};
  const categoryTags: Record<string, string[]> = {};
  for (const cat of catList) {
    if (cat?.name && cat?.color) {
      categoryColors[cat.name] = cat.color;
    }
    if (cat?.name && Array.isArray(cat.subcategories) && cat.subcategories.length > 0) {
      categorySubcategories[cat.name] = cat.subcategories.filter((s) => Boolean(s && s.trim()));
    }
    if (cat?.name && Array.isArray(cat.tags) && cat.tags.length > 0) {
      const cleanTags = cat.tags
        .map((tg) => String(tg || '').replace(/^#+/, '').trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 20);
      if (cleanTags.length > 0) {
        categoryTags[cat.name] = Array.from(new Set(cleanTags));
      }
    }
  }

  const toWidgetItem = (t: TaskItem): WidgetFocusTaskItem => {
    const isDl = hasValidDeadline(t);
    const isRem = !isDl && hasValidReminder(t);
    const isOver = getTaskOverdueKind(t, nowMs, todayStr) !== null;
    return {
      id: t.id,
      title: t.title,
      description: (t.description || '').replace(/\s+/g, ' ').trim().slice(0, 140),
      category: t.category,
      categoryColor: getCategoryColor(catList, t.category),
      subcategory: t.subcategory || '',
      priority: t.priority,
      scheduleDate: isDl ? t.dueDate : isRem ? t.reminderDate || null : null,
      scheduleTime: isDl ? t.dueTime : isRem ? t.reminderTime || null : null,
      isOverdue: isOver,
      hasDeadline: isDl,
      hasReminder: isRem,
      createdAt: t.createdAt || '',
    };
  };

  const mergedMap = new Map<string, TaskItem>();
  [...overdue, ...todayActive].forEach((t) => mergedMap.set(t.id, t));
  const sortedFocus = Array.from(mergedMap.values()).sort((a, b) => {
    const aOver = getTaskOverdueKind(a, nowMs, todayStr) !== null ? 0 : 1;
    const bOver = getTaskOverdueKind(b, nowMs, todayStr) !== null ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    return (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
  });

  const sortedAllActive = [...active].sort((a, b) => {
    const aDue = hasValidDeadline(a)
      ? parseDueTimestamp(a) ?? Infinity
      : hasValidReminder(a) && a.reminderDate
      ? new Date(`${a.reminderDate}T${a.reminderTime || '09:00'}:00`).getTime()
      : Infinity;
    const bDue = hasValidDeadline(b)
      ? parseDueTimestamp(b) ?? Infinity
      : hasValidReminder(b) && b.reminderDate
      ? new Date(`${b.reminderDate}T${b.reminderTime || '09:00'}:00`).getTime()
      : Infinity;
    const aOver = getTaskOverdueKind(a, nowMs, todayStr) !== null ? 0 : 1;
    const bOver = getTaskOverdueKind(b, nowMs, todayStr) !== null ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    if (aDue !== bDue) return aDue - bDue;
    return (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
  });

  // Remove arbitrary 8/12 item caps so Android home-screen widgets display all user tasks (safety cap 500)
  const topTasks: WidgetFocusTaskItem[] = sortedFocus.slice(0, 500).map(toWidgetItem);
  const activeTasks: WidgetFocusTaskItem[] = sortedAllActive.slice(0, 500).map(toWidgetItem);

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    todayStr,
    todayActiveCount: todayActive.length,
    overdueCount: overdue.length,
    overdueDeadlineCount,
    overdueReminderCount,
    inboxPendingCount: inboxPending.length,
    activeCount: active.length,
    ...(catList.length > 0
      ? {
          categories: catList.map((c) => c.name),
          categoryColors,
          categorySubcategories,
          ...(Object.keys(categoryTags).length > 0 ? { categoryTags } : {}),
        }
      : {}),
    ...(Array.isArray(knownTags) && knownTags.length > 0
      ? {
          knownTags: knownTags.slice(0, 100),
        }
      : {}),
    ...(Array.isArray(defaultNotifyOffsets) && defaultNotifyOffsets.length > 0
      ? {
          defaultNotifyOffsets: Array.from(
            new Set(
              defaultNotifyOffsets
                .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
                .map((k) => k.trim())
            )
          ).slice(0, 20),
        }
      : {}),
    quickAddDefaultTimeMode: defaultTimeConfig?.quickAddDefaultTimeMode || 'fixed',
    quickAddDefaultTimeFixed: defaultTimeConfig?.quickAddDefaultTimeFixed || '09:00',
    quickAddDefaultTimeOffsetMinutes: defaultTimeConfig?.quickAddDefaultTimeOffsetMinutes || 60,
    topTasks,
    activeTasks,
  };
}

let lastPublishedSnapshotContent = '';

export function publishWidgetFocusSnapshot(
  tasks: TaskItem[],
  todayStr: string = toDateStr(new Date()),
  categories?: CategoryGroup[],
  knownTags?: string[],
  defaultTimeConfig?: {
    quickAddDefaultTimeMode?: QuickAddDefaultTimeMode;
    quickAddDefaultTimeFixed?: string;
    quickAddDefaultTimeOffsetMinutes?: number;
  },
  defaultNotifyOffsets?: string[]
): WidgetFocusSnapshot {
  const snapshot = buildWidgetFocusSnapshot(
    tasks,
    todayStr,
    categories,
    knownTags,
    defaultTimeConfig,
    defaultNotifyOffsets
  );
  if (typeof window === 'undefined') return snapshot;
  const contentOnly = JSON.stringify({ ...snapshot, generatedAt: '' });
  if (contentOnly === lastPublishedSnapshotContent) {
    return snapshot;
  }
  lastPublishedSnapshotContent = contentOnly;

  const serialized = JSON.stringify(snapshot);
  try {
    localStorage.setItem(WIDGET_SNAPSHOT_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }

  const w = window as CapacitorLikeWindow;
  const hasNativeBridge = typeof w.AndroidBridge?.updateWidgetSnapshot === 'function';
  if (hasNativeBridge) {
    try {
      w.AndroidBridge!.updateWidgetSnapshot!(serialized);
    } catch {
      // Optional bridge
    }
  } else if (Capacitor.isNativePlatform()) {
    void Preferences.set({
      key: WIDGET_SNAPSHOT_KEY,
      value: serialized,
    }).catch(() => {});
  }
  return snapshot;
}

export function getStoredWidgetSnapshot(): WidgetFocusSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(WIDGET_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WidgetFocusSnapshot>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !Array.isArray(parsed.topTasks)) {
      return null;
    }
    return parsed as WidgetFocusSnapshot;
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
    const parsedExisting = existingRaw ? (JSON.parse(existingRaw) as unknown) : [];
    const list: NativeQuickCaptureItem[] = Array.isArray(parsedExisting) ? parsedExisting : [];
    list.push({
      id: uid('nqc'),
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
  const w = window as CapacitorLikeWindow;

  // Drain any cold-launch Android ACTION_SEND payloads buffered before React mounted
  if (Array.isArray(w.__TASKFLOW_PENDING_ANDROID_SHARE__) && w.__TASKFLOW_PENDING_ANDROID_SHARE__.length > 0) {
    for (const txt of w.__TASKFLOW_PENDING_ANDROID_SHARE__) {
      if (typeof txt === 'string' && txt.trim()) {
        collected.push({
          id: uid('shr'),
          rawText: txt.trim().slice(0, 300),
          receivedAt: new Date().toISOString(),
          source: 'share-target',
        });
      }
    }
    w.__TASKFLOW_PENDING_ANDROID_SHARE__ = [];
  }

  try {
    const raw = localStorage.getItem(QUICK_QUEUE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            item &&
            typeof item === 'object' &&
            typeof (item as NativeQuickCaptureItem).rawText === 'string' &&
            (item as NativeQuickCaptureItem).rawText.trim()
          ) {
            const it = item as NativeQuickCaptureItem;
            collected.push({
              id: typeof it.id === 'string' && it.id ? it.id.slice(0, 64) : uid('nqc'),
              rawText: it.rawText.trim().slice(0, 300),
              receivedAt: typeof it.receivedAt === 'string' ? it.receivedAt : new Date().toISOString(),
              source:
                it.source === 'widget' || it.source === 'share-target' || it.source === 'deep-link'
                  ? it.source
                  : 'deep-link',
            });
          }
        }
      }
      localStorage.removeItem(QUICK_QUEUE_KEY);
    }
  } catch {
    // Ignore
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const isWebShareSheet = params.get('action') === 'share';
    const qcParam =
      params.get('quickcapture') || (!isWebShareSheet ? params.get('text') || params.get('title') : null);
    if (qcParam && qcParam.trim()) {
      collected.push({
        id: uid('url'),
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

export function consumePendingNativeWidgetTasks(): NativePendingWidgetTask[] {
  if (typeof window === 'undefined') return [];
  const w = window as CapacitorLikeWindow;
  try {
    const raw = w.AndroidBridge?.consumePendingWidgetTasks?.();
    if (!raw || !raw.trim() || raw.trim() === '[]') return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: NativePendingWidgetTask[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<NativePendingWidgetTask>;
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      if (!title) continue;
      const prio: Priority =
        obj.priority === 'low' || obj.priority === 'medium' || obj.priority === 'high' || obj.priority === 'critical'
          ? obj.priority
          : 'medium';
      const rec: RecurrenceType =
        obj.recurrence === 'daily' ||
        obj.recurrence === 'weekly' ||
        obj.recurrence === 'monthly' ||
        obj.recurrence === 'yearly' ||
        obj.recurrence === 'custom'
          ? obj.recurrence
          : 'none';
      const customVal =
        typeof obj.customIntervalValue === 'number' && obj.customIntervalValue >= 1
          ? Math.min(3650, Math.round(obj.customIntervalValue))
          : 1;
      const customUnit: CustomIntervalUnit =
        obj.customIntervalUnit === 'weeks' ||
        obj.customIntervalUnit === 'months' ||
        obj.customIntervalUnit === 'years'
          ? obj.customIntervalUnit
          : 'days';
      out.push({
        id:
          typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(obj.id)
            ? obj.id
            : uid('wqt'),
        title: title.slice(0, 300),
        category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim().slice(0, 80) : 'Umum',
        subcategory: typeof obj.subcategory === 'string' && obj.subcategory.trim() ? obj.subcategory.trim().slice(0, 80) : '',
        priority: prio,
        hasDeadline: Boolean(obj.hasDeadline),
        dueDate: typeof obj.dueDate === 'string' && obj.dueDate.trim() ? obj.dueDate.trim() : null,
        dueTime: typeof obj.dueTime === 'string' && obj.dueTime.trim() ? obj.dueTime.trim() : null,
        hasReminder: Boolean(obj.hasReminder),
        reminderDate:
          typeof obj.reminderDate === 'string' && obj.reminderDate.trim() ? obj.reminderDate.trim() : null,
        reminderTime:
          typeof obj.reminderTime === 'string' && obj.reminderTime.trim() ? obj.reminderTime.trim() : null,
        recurrence: rec,
        customIntervalValue: customVal,
        customIntervalUnit: customUnit,
        tags: Array.isArray(obj.tags)
          ? obj.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 20)
          : [],
        rawText: typeof obj.rawText === 'string' ? obj.rawText : title,
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
        syncedToCloud: Boolean(obj.syncedToCloud),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function consumePendingNativeWidgetCompletions(): NativePendingWidgetCompletion[] {
  if (typeof window === 'undefined') return [];
  const w = window as CapacitorLikeWindow;
  try {
    const raw = w.AndroidBridge?.consumePendingWidgetCompletions?.();
    if (!raw || !raw.trim() || raw.trim() === '[]') return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: NativePendingWidgetCompletion[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Partial<NativePendingWidgetCompletion>;
      const id = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(obj.id.trim()) ? obj.id.trim() : '';
      if (!id) continue;
      out.push({
        id,
        completedAt:
          typeof obj.completedAt === 'string' && obj.completedAt.trim()
            ? obj.completedAt.trim()
            : new Date().toISOString(),
        syncedToCloud: Boolean(obj.syncedToCloud),
        regeneratedInCloud: Boolean(obj.regeneratedInCloud),
        historyWrittenInCloud: Boolean(obj.historyWrittenInCloud),
        ...(typeof obj.historyId === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(obj.historyId.trim())
          ? { historyId: obj.historyId.trim() }
          : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function saveNativeCloudAuthSession(json: string): void {
  if (typeof window === 'undefined') return;
  const w = window as CapacitorLikeWindow;
  try {
    w.AndroidBridge?.saveCloudAuthSession?.(json);
  } catch {
    // Optional bridge
  }
}

export interface NativeUpdateConfigPayload {
  autoCheckApkUpdate?: boolean;
  githubUpdateRepo?: string;
  dismissedVersion?: string;
  pushEnabled?: boolean;
  markCheckedNow?: boolean;
  notifiedVersion?: string;
}

export function saveNativeUpdateConfig(config: NativeUpdateConfigPayload): void {
  if (typeof window === 'undefined') return;
  const w = window as CapacitorLikeWindow;
  try {
    w.AndroidBridge?.saveUpdateConfig?.(JSON.stringify(config));
  } catch {
    // Optional bridge
  }
}

export function clearNativeBridgeData(): void {
  lastPublishedSnapshotContent = '';
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(WIDGET_SNAPSHOT_KEY);
    localStorage.removeItem(QUICK_QUEUE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  const w = window as CapacitorLikeWindow;
  w.__TASKFLOW_PENDING_ANDROID_SHARE__ = [];
  try {
    w.AndroidBridge?.updateWidgetSnapshot?.('');
    w.AndroidBridge?.saveCloudAuthSession?.('');
    w.AndroidBridge?.saveUpdateConfig?.('');
  } catch {
    // Optional bridge
  }
  if (Capacitor.isNativePlatform()) {
    void Preferences.remove({ key: WIDGET_SNAPSHOT_KEY }).catch(() => {});
  }
}

export function registerNativeBridgeGlobals(): void {
  if (typeof window === 'undefined') return;
  const w = window as CapacitorLikeWindow;
  w.__TASKFLOW_NATIVE_BRIDGE__ = {
    getSnapshot: getStoredWidgetSnapshot,
    enqueueQuickCapture: enqueueNativeQuickCapture,
  };
}
