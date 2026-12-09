import {
  DEFAULT_CATEGORIES,
  DEFAULT_NOTIF_TEMPLATES,
  DEFAULT_QUICK_PRESETS,
  DEFAULT_TASK_TEMPLATES,
  type InternalBackupEntry,
  type PersistedAppPayload,
  type WorkspaceSettings,
} from '../types/taskflow';
import { toDateStr, uid } from './utils';

const DB_NAME = 'TaskFlowProDB_v5';
const DB_VERSION = 1;
const STORE_APP = 'appData';
const STORE_BACKUPS = 'internalBackups';
const STORE_HANDLES = 'fsHandles';
const FALLBACK_KEY = 'TaskFlowPro_Fallback_v5';
const FALLBACK_BACKUPS_KEY = 'TaskFlowPro_Backups_v5';
export const MAX_INTERNAL_BACKUPS = 10;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      [STORE_APP, STORE_BACKUPS, STORE_HANDLES].forEach((s) => {
        if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      });
    };
    req.onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result);
    req.onerror = () => resolve(null);
  });
  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(storeName, 'readonly').objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(storeName: string, key: string, value: unknown): Promise<boolean> {
  const db = await openDatabase();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export function createDefaultSettings(): WorkspaceSettings {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return {
    theme: prefersDark ? 'dark' : 'light',
    soundEnabled: true,
    pushEnabled: true,
    fcmEnabled: false,
    fcmVapidKey: '',
    fcmToken: '',
    fcmDeviceId: '',
    lastSyncAt: null,
    categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
    notificationTemplates: JSON.parse(JSON.stringify(DEFAULT_NOTIF_TEMPLATES)),
    taskTemplates: JSON.parse(JSON.stringify(DEFAULT_TASK_TEMPLATES)),
    quickAddPresets: JSON.parse(JSON.stringify(DEFAULT_QUICK_PRESETS)),
    selectedCalendarIds: ['primary'],
    targetCalendarId: 'primary',
    categoryCalendarMap: {},
    twoWayCalendarSync: true,
    autoArchiveDays: 180,
    defaultTaskDensity: 'normal',
    defaultTaskViewMode: 'list',
    autoBackupEnabled: false,
    autoBackupIntervalMinutes: 60,
    autoBackupWriteLocal: true,
    lastAutoBackupAt: null,
    backupFolderName: '',
    pinnedHeaders: { myday: false, tasks: false, calendar: false, history: false, settings: false },
  };
}

export function createInitialSeedPayload(): PersistedAppPayload {
  const tomorrow = new Date(Date.now() + 86400000);
  const nowIso = new Date().toISOString();
  return {
    appVersion: '5.0',
    exportedAt: nowIso,
    tasks: [
      {
        id: uid('tsk'),
        title: 'Contoh: Review Tagihan & Laporan Bulanan',
        description:
          'Deadline tampil menonjol di kanan kartu tugas dan otomatis tersorot bila masuk jadwal notifikasi mendesak.',
        category: 'Keuangan',
        subcategory: 'Tagihan',
        priority: 'high',
        hasDeadline: true,
        dueDate: toDateStr(tomorrow),
        dueTime: '09:00',
        hasReminder: false,
        reminderDate: null,
        reminderTime: null,
        tags: ['bulanan', 'rutin'],
        recurrence: 'custom',
        customIntervalValue: 1,
        customIntervalUnit: 'months',
        autoRegenerate: true,
        resetSubtasksOnRepeat: true,
        notifyOffsets: ['H-2', 'H-1', 'on_time'],
        customNotifs: [],
        subtasks: [
          { id: uid('sub'), title: 'Cek mutasi rekening', done: true, completedAt: nowIso },
          { id: uid('sub'), title: 'Ekspor laporan PDF/Excel', done: false, completedAt: null },
        ],
        status: 'active',
        cycleCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      },
    ],
    trashedTasks: [],
    completedHistory: [],
    archivedHistory: [],
    activityLogs: [
      {
        id: uid('log'),
        timestamp: nowIso,
        action: 'Sistem',
        description: 'TaskFlow Pro diinisialisasi.',
      },
    ],
    deletedIds: {},
    sentNotifications: {},
    inAppNotifications: [],
    settings: createDefaultSettings(),
  };
}

export const TRASH_RETENTION_DAYS = 30;

export function purgeExpiredTrashedTasks<T extends { deletedAt: string }>(items: T[]): T[] {
  const cutoffMs = Date.now() - TRASH_RETENTION_DAYS * 86400000;
  return (items || []).filter((item) => {
    const ms = new Date(item.deletedAt).getTime();
    return Number.isNaN(ms) ? true : ms >= cutoffMs;
  });
}

export async function loadLocalState(): Promise<{
  payload: PersistedAppPayload;
  backups: InternalBackupEntry[];
  dirHandle: FileSystemDirectoryHandle | null;
}> {
  let saved = await idbGet<PersistedAppPayload>(STORE_APP, 'mainState');
  if (!saved) {
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (raw) saved = JSON.parse(raw) as PersistedAppPayload;
    } catch {
      // Ignore invalid fallback
    }
  }

  let backups = await idbGet<InternalBackupEntry[]>(STORE_BACKUPS, 'list');
  if (!Array.isArray(backups)) {
    try {
      const rb = localStorage.getItem(FALLBACK_BACKUPS_KEY);
      backups = rb ? (JSON.parse(rb) as InternalBackupEntry[]) : [];
    } catch {
      backups = [];
    }
  }

  const dirHandle = await idbGet<FileSystemDirectoryHandle>(STORE_HANDLES, 'backupDir');

  if (!saved) {
    saved = createInitialSeedPayload();
  } else {
    const defSettings = createDefaultSettings();
    saved.trashedTasks = purgeExpiredTrashedTasks(Array.isArray(saved.trashedTasks) ? saved.trashedTasks : []);
    saved.archivedHistory = Array.isArray(saved.archivedHistory) ? saved.archivedHistory : [];
    saved.settings = {
      ...defSettings,
      ...(saved.settings || {}),
      categories: saved.settings?.categories?.length
        ? saved.settings.categories.map((c) => ({
            ...c,
            subcategories: c.subcategories || [],
            tags: c.tags || [],
          }))
        : defSettings.categories,
      notificationTemplates: saved.settings?.notificationTemplates?.length
        ? saved.settings.notificationTemplates
        : defSettings.notificationTemplates,
      taskTemplates: saved.settings?.taskTemplates?.length
        ? saved.settings.taskTemplates
        : defSettings.taskTemplates,
      quickAddPresets: saved.settings?.quickAddPresets?.length
        ? saved.settings.quickAddPresets
        : defSettings.quickAddPresets,
      categoryCalendarMap: saved.settings?.categoryCalendarMap || {},
      twoWayCalendarSync: saved.settings?.twoWayCalendarSync !== false,
      autoArchiveDays:
        typeof saved.settings?.autoArchiveDays === 'number' ? saved.settings.autoArchiveDays : 180,
      defaultTaskDensity: saved.settings?.defaultTaskDensity === 'compact' ? 'compact' : 'normal',
      defaultTaskViewMode: saved.settings?.defaultTaskViewMode === 'kanban' ? 'kanban' : 'list',
      pinnedHeaders: { ...defSettings.pinnedHeaders, ...(saved.settings?.pinnedHeaders || {}) },
    };
  }

  return { payload: saved, backups, dirHandle };
}

export async function saveLocalState(payload: PersistedAppPayload): Promise<void> {
  await idbPut(STORE_APP, 'mainState', payload);
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveLocalBackups(backups: InternalBackupEntry[]): Promise<void> {
  const trimmed = backups.slice(0, MAX_INTERNAL_BACKUPS);
  await idbPut(STORE_BACKUPS, 'list', trimmed);
  try {
    localStorage.setItem(FALLBACK_BACKUPS_KEY, JSON.stringify(trimmed.slice(0, 5)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveBackupDirHandle(
  handle: FileSystemDirectoryHandle | null
): Promise<void> {
  await idbPut(STORE_HANDLES, 'backupDir', handle);
}
