import {
  ALL_FLOATING_BAR_ACTIONS,
  APP_VERSION,
  DEFAULT_CATEGORIES,
  DEFAULT_FLOATING_BAR_ACTIONS,
  DEFAULT_NOTIF_TEMPLATES,
  DEFAULT_QUICK_PRESETS,
  DEFAULT_TASK_TEMPLATES,
  MAX_CATEGORIES,
  MAX_CATEGORY_LEN,
  MAX_CLOUD_ARCHIVE,
  MAX_CLOUD_HISTORY,
  MAX_CLOUD_LOGS,
  MAX_CLOUD_TASKS,
  MAX_CLOUD_TRASH,
  MAX_DELETED_IDS,
  MAX_DESC_LEN,
  MAX_MANAGED_TAGS,
  MAX_NOTIF_TEMPLATES,
  MAX_QUICK_CAT_FILTERS,
  MAX_QUICK_PRESETS,
  MAX_SENT_NOTIFS,
  MAX_SUBTASKS,
  MAX_TASK_TEMPLATES,
  MAX_TITLE_LEN,
  type ActiveSnoozeItem,
  type ActivityLogItem,
  type CategoryGroup,
  type CompletedHistoryItem,
  type CustomIntervalUnit,
  type FloatingBarActionId,
  type InAppNotification,
  type InternalBackupEntry,
  type NotificationTemplate,
  type PersistedAppPayload,
  type Priority,
  type QuickAddDefaultTimeMode,
  type QuickCategoryFilterItem,
  type QuickPresetItem,
  type RecurrenceType,
  type TaskDensity,
  type TaskGroupByMode,
  type TaskItem,
  type TaskTemplate,
  type TrashedTaskItem,
  type WorkspaceSettings,
} from '../types/taskflow';
import {
  isValidDateStr,
  isValidTimeStr,
  normalizeTag,
  sanitizeId,
  sanitizeTagList,
  toDateStr,
  uid,
} from './utils';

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
    req.onblocked = () => resolve(null);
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
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function stripUnsafeKeys(val: unknown, depth = 0): unknown {
  if (depth > 12 || val === null || typeof val !== 'object') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => stripUnsafeKeys(item, depth + 1));
  }
  const src = val as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    out[key] = stripUnsafeKeys(src[key], depth + 1);
  }
  return out;
}

const VALID_PRIORITIES: Priority[] = ['low', 'medium', 'high', 'critical'];
const VALID_RECURRENCES: RecurrenceType[] = ['none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'];
const VALID_UNITS: CustomIntervalUnit[] = ['days', 'weeks', 'months', 'years'];

function sanitizeTaskRecord(
  raw: unknown,
  ownerId: string | null | undefined,
  fallbackIso: string
): TaskItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = String(r.title || '').trim().slice(0, MAX_TITLE_LEN);
  if (!title) return null;

  const hasDeadline = Boolean(r.hasDeadline) && isValidDateStr(r.dueDate);
  const hasReminder = Boolean(r.hasReminder) && isValidDateStr(r.reminderDate);
  const hasSchedule = hasDeadline || hasReminder;

  const priority: Priority = VALID_PRIORITIES.includes(r.priority as Priority)
    ? (r.priority as Priority)
    : 'medium';
  const recurrence: RecurrenceType =
    hasSchedule && VALID_RECURRENCES.includes(r.recurrence as RecurrenceType)
      ? (r.recurrence as RecurrenceType)
      : 'none';
  const customIntervalUnit: CustomIntervalUnit = VALID_UNITS.includes(
    r.customIntervalUnit as CustomIntervalUnit
  )
    ? (r.customIntervalUnit as CustomIntervalUnit)
    : 'days';

  const subtasksRaw = Array.isArray(r.subtasks) ? r.subtasks : [];
  const subtasks = subtasksRaw
    .slice(0, MAX_SUBTASKS)
    .map((s) => {
      if (!s || typeof s !== 'object') return null;
      const so = s as Record<string, unknown>;
      const sTitle = String(so.title || '').trim().slice(0, MAX_TITLE_LEN);
      if (!sTitle) return null;
      return {
        id: sanitizeId(so.id, 'sub'),
        title: sTitle,
        done: Boolean(so.done),
        completedAt: typeof so.completedAt === 'string' ? so.completedAt.slice(0, 40) : null,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const customNotifsRaw = Array.isArray(r.customNotifs) ? r.customNotifs : [];
  const customNotifs = customNotifsRaw
    .slice(0, 15)
    .map((c) => {
      if (!c || typeof c !== 'object') return null;
      const co = c as Record<string, unknown>;
      return {
        value: Math.max(1, Math.min(3650, Math.round(Number(co.value) || 1))),
        unit: (co.unit === 'hours' ? 'hours' : 'days') as 'days' | 'hours',
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  return {
    id: sanitizeId(r.id, 'tsk'),
    ...(ownerId ? { ownerId } : {}),
    title,
    description: String(r.description || '').slice(0, MAX_DESC_LEN),
    category: (String(r.category || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum'),
    subcategory: String(r.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
    priority,
    hasDeadline,
    dueDate: hasDeadline ? String(r.dueDate) : null,
    dueTime: hasDeadline ? (isValidTimeStr(r.dueTime) ? String(r.dueTime) : '09:00') : null,
    hasReminder,
    reminderDate: hasReminder ? String(r.reminderDate) : null,
    reminderTime: hasReminder ? (isValidTimeStr(r.reminderTime) ? String(r.reminderTime) : '09:00') : null,
    tags: sanitizeTagList(Array.isArray(r.tags) ? (r.tags as string[]) : []),
    recurrence,
    customIntervalValue: Math.max(1, Math.min(3650, Math.round(Number(r.customIntervalValue) || 1))),
    customIntervalUnit,
    autoRegenerate: hasSchedule ? Boolean(r.autoRegenerate) : false,
    resetSubtasksOnRepeat: r.resetSubtasksOnRepeat !== false,
    notifyOffsets: Array.isArray(r.notifyOffsets)
      ? r.notifyOffsets.slice(0, 20).map((x) => String(x).slice(0, 40)).filter(Boolean)
      : [],
    customNotifs,
    snoozeMinutes:
      typeof r.snoozeMinutes === 'number' && !Number.isNaN(r.snoozeMinutes) && r.snoozeMinutes > 0
        ? Math.max(1, Math.min(10080, Math.round(r.snoozeMinutes)))
        : null,
    subtasks,
    status: r.status === 'completed' ? 'completed' : 'active',
    cycleCount: Math.max(1, Math.min(100000, Math.round(Number(r.cycleCount) || 1))),
    googleCalendarEventId:
      typeof r.googleCalendarEventId === 'string' && r.googleCalendarEventId
        ? r.googleCalendarEventId.slice(0, 256)
        : undefined,
    googleCalendarId:
      typeof r.googleCalendarId === 'string' && r.googleCalendarId
        ? r.googleCalendarId.slice(0, 256)
        : undefined,
    googleCalendarUpdatedAt:
      typeof r.googleCalendarUpdatedAt === 'string' && r.googleCalendarUpdatedAt
        ? r.googleCalendarUpdatedAt.slice(0, 40)
        : undefined,
    needsDetails: Boolean(r.needsDetails),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : fallbackIso,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt.slice(0, 40) : fallbackIso,
    completedAt: typeof r.completedAt === 'string' ? r.completedAt.slice(0, 40) : null,
  };
}

function sanitizeHistoryRecord(
  raw: unknown,
  ownerId: string | null | undefined,
  fallbackIso: string
): CompletedHistoryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const title = String(r.title || '').trim().slice(0, MAX_TITLE_LEN);
  if (!title) return null;
  const hasDl = Boolean(r.hasDeadline) && isValidDateStr(r.dueDate);
  const subsRaw = Array.isArray(r.subtasksSnapshot) ? r.subtasksSnapshot : [];

  return {
    id: sanitizeId(r.id, 'hist'),
    ...(ownerId ? { ownerId } : {}),
    taskId: sanitizeId(r.taskId, 'tsk'),
    title,
    category: (String(r.category || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum'),
    subcategory: String(r.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
    priority: VALID_PRIORITIES.includes(r.priority as Priority) ? (r.priority as Priority) : 'medium',
    hasDeadline: hasDl,
    dueDate: hasDl ? String(r.dueDate) : null,
    dueTime: hasDl ? (isValidTimeStr(r.dueTime) ? String(r.dueTime) : '09:00') : null,
    tags: sanitizeTagList(Array.isArray(r.tags) ? (r.tags as string[]) : []),
    recurrence: String(r.recurrence || 'none').slice(0, 20),
    customIntervalValue: Math.max(1, Math.min(3650, Math.round(Number(r.customIntervalValue) || 1))),
    customIntervalUnit: String(r.customIntervalUnit || 'days').slice(0, 20),
    cycleCount: Math.max(1, Math.min(100000, Math.round(Number(r.cycleCount) || 1))),
    subtasksSummary: String(r.subtasksSummary || '0/0').slice(0, 40),
    subtasksSnapshot: subsRaw
      .slice(0, MAX_SUBTASKS)
      .map((s) => {
        if (!s || typeof s !== 'object') return null;
        const so = s as Record<string, unknown>;
        return {
          id: sanitizeId(so.id, 'sub'),
          title: String(so.title || '').slice(0, MAX_TITLE_LEN),
          done: Boolean(so.done),
          completedAt: typeof so.completedAt === 'string' ? so.completedAt.slice(0, 40) : null,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null),
    completedAt: typeof r.completedAt === 'string' ? r.completedAt.slice(0, 40) : fallbackIso,
    wasOnTime: Boolean(r.wasOnTime),
  };
}

export function sanitizeWorkspaceSettings(
  rawSettings: Partial<WorkspaceSettings> | null | undefined,
  defSettings: WorkspaceSettings = createDefaultSettings()
): WorkspaceSettings {
  const s = (rawSettings || {}) as Partial<WorkspaceSettings>;
  const safeCategories: CategoryGroup[] =
    Array.isArray(s.categories) && s.categories.length > 0
      ? s.categories
          .slice(0, MAX_CATEGORIES)
          .map((c) => {
            const subList = Array.isArray(c.subcategories)
              ? c.subcategories.slice(0, 50).map((sub) => String(sub).trim().slice(0, MAX_CATEGORY_LEN)).filter(Boolean)
              : [];
            const rawSubSnooze =
              c.subcategorySnoozeMinutes && typeof c.subcategorySnoozeMinutes === 'object'
                ? c.subcategorySnoozeMinutes
                : {};
            const subcategorySnoozeMinutes: Record<string, number> = {};
            Object.entries(rawSubSnooze)
              .slice(0, 50)
              .forEach(([subName, mins]) => {
                const cleanSub = String(subName || '').trim().slice(0, MAX_CATEGORY_LEN);
                if (
                  cleanSub &&
                  typeof mins === 'number' &&
                  !Number.isNaN(mins) &&
                  mins > 0
                ) {
                  subcategorySnoozeMinutes[cleanSub] = Math.max(1, Math.min(10080, Math.round(mins)));
                }
              });
            return {
              id: sanitizeId(c.id, 'cat'),
              name: (String(c.name || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum'),
              color: /^#[0-9a-fA-F]{3,8}$/.test(String(c.color || ''))
                ? String(c.color)
                : '#64748b',
              subcategories: subList,
              tags: sanitizeTagList(c.tags),
              snoozeMinutes:
                typeof c.snoozeMinutes === 'number' && !Number.isNaN(c.snoozeMinutes) && c.snoozeMinutes > 0
                  ? Math.max(1, Math.min(10080, Math.round(c.snoozeMinutes)))
                  : null,
              subcategorySnoozeMinutes,
            };
          })
      : defSettings.categories;

  const safeNotifs: NotificationTemplate[] =
    Array.isArray(s.notificationTemplates) && s.notificationTemplates.length > 0
      ? s.notificationTemplates.slice(0, MAX_NOTIF_TEMPLATES).map((n) => ({
          id: sanitizeId(n.id, 'nt'),
          key: String(n.key || 'on_time').slice(0, 40),
          label: String(n.label || 'Pengingat').slice(0, 120),
          unit: n.unit === 'days' || n.unit === 'hours' || n.unit === 'minutes' ? n.unit : 'days',
          value: Math.max(0, Math.min(3650, Math.round(Number(n.value) || 0))),
          enabled: n.enabled !== false,
          defaultChecked: Boolean(n.defaultChecked),
          system: Boolean(n.system),
        }))
      : defSettings.notificationTemplates;

  const safeTaskTemplates: TaskTemplate[] =
    Array.isArray(s.taskTemplates) && s.taskTemplates.length > 0
      ? s.taskTemplates.slice(0, MAX_TASK_TEMPLATES).map((tpl) => ({
          id: sanitizeId(tpl.id, 'tpl'),
          name: String(tpl.name || 'Template').slice(0, MAX_TITLE_LEN),
          description: String(tpl.description || '').slice(0, MAX_DESC_LEN),
          category: String(tpl.category || 'Umum').slice(0, MAX_CATEGORY_LEN),
          subcategory: String(tpl.subcategory || '').slice(0, MAX_CATEGORY_LEN),
          priority: VALID_PRIORITIES.includes(tpl.priority) ? tpl.priority : 'medium',
          hasDeadline: Boolean(tpl.hasDeadline),
          defaultTime: isValidTimeStr(tpl.defaultTime) ? tpl.defaultTime : '09:00',
          recurrence: VALID_RECURRENCES.includes(tpl.recurrence) ? tpl.recurrence : 'none',
          customIntervalValue: Math.max(1, Math.min(3650, Math.round(Number(tpl.customIntervalValue) || 1))),
          customIntervalUnit: VALID_UNITS.includes(tpl.customIntervalUnit) ? tpl.customIntervalUnit : 'days',
          autoRegenerate: Boolean(tpl.autoRegenerate),
          notifyOffsets: Array.isArray(tpl.notifyOffsets)
            ? tpl.notifyOffsets.slice(0, 20).map((x) => String(x).slice(0, 40))
            : ['H-1', 'on_time'],
          subtasks: Array.isArray(tpl.subtasks)
            ? tpl.subtasks.slice(0, MAX_SUBTASKS).map((x) => String(x).slice(0, MAX_TITLE_LEN))
            : [],
          tags: sanitizeTagList(tpl.tags),
        }))
      : defSettings.taskTemplates;

  const safeQuickPresets: QuickPresetItem[] =
    Array.isArray(s.quickAddPresets) && s.quickAddPresets.length > 0
      ? s.quickAddPresets.slice(0, MAX_QUICK_PRESETS).map((p, idx) => ({
          id: sanitizeId(p.id, 'qp'),
          label: String(p.label || 'Preset').slice(0, 80),
          trigger: String(p.trigger || '').slice(0, 120),
          kind:
            p.kind === 'deadline' ||
            p.kind === 'reminder' ||
            p.kind === 'priority' ||
            p.kind === 'category' ||
            p.kind === 'recurrence' ||
            p.kind === 'tag'
              ? p.kind
              : 'tag',
          enabled: p.enabled !== false,
          order: typeof p.order === 'number' ? p.order : idx,
          system: Boolean(p.system),
        }))
      : defSettings.quickAddPresets;

  const rawCalMap =
    s.categoryCalendarMap && typeof s.categoryCalendarMap === 'object' ? s.categoryCalendarMap : {};
  const categoryCalendarMap: Record<string, string> = {};
  Object.entries(rawCalMap)
    .slice(0, 50)
    .forEach(([k, v]) => {
      if (k && typeof v === 'string' && v.trim()) {
        categoryCalendarMap[k.slice(0, MAX_CATEGORY_LEN)] = v.trim().slice(0, 256);
      }
    });

  return {
    ...defSettings,
    theme: s.theme === 'dark' ? 'dark' : 'light',
    soundEnabled: s.soundEnabled !== false,
    pushEnabled: s.pushEnabled !== false,
    deadlineSnoozeMinutes:
      typeof s.deadlineSnoozeMinutes === 'number' && !Number.isNaN(s.deadlineSnoozeMinutes)
        ? Math.max(1, Math.min(10080, Math.round(s.deadlineSnoozeMinutes)))
        : 15,
    reminderSnoozeMinutes:
      typeof s.reminderSnoozeMinutes === 'number' && !Number.isNaN(s.reminderSnoozeMinutes)
        ? Math.max(1, Math.min(10080, Math.round(s.reminderSnoozeMinutes)))
        : 60,
    quickAddDefaultTimeMode: (
      ['fixed', 'now', 'plus_1h', 'plus_2h', 'plus_3h', 'custom_offset'].includes(
        String(s.quickAddDefaultTimeMode || '')
      )
        ? s.quickAddDefaultTimeMode
        : 'fixed'
    ) as QuickAddDefaultTimeMode,
    quickAddDefaultTimeFixed: isValidTimeStr(s.quickAddDefaultTimeFixed)
      ? String(s.quickAddDefaultTimeFixed)
      : '09:00',
    quickAddDefaultTimeOffsetMinutes:
      typeof s.quickAddDefaultTimeOffsetMinutes === 'number' &&
      !Number.isNaN(s.quickAddDefaultTimeOffsetMinutes)
        ? Math.max(1, Math.min(1440, Math.round(s.quickAddDefaultTimeOffsetMinutes)))
        : 60,
    tasksCollapseQuickAdd: Boolean(s.tasksCollapseQuickAdd),
    tasksCollapseControls: Boolean(s.tasksCollapseControls),
    tasksCollapseFilters: Boolean(s.tasksCollapseFilters),
    tasksCollapsePeriod: Boolean(s.tasksCollapsePeriod),
    tasksCollapseQuickPresets: Boolean(s.tasksCollapseQuickPresets),
    autoCheckApkUpdate: s.autoCheckApkUpdate !== false,
    githubUpdateRepo:
      typeof s.githubUpdateRepo === 'string' ? s.githubUpdateRepo.trim().slice(0, 160) : '',
    fcmEnabled: Boolean(s.fcmEnabled),
    fcmVapidKey: typeof s.fcmVapidKey === 'string' ? s.fcmVapidKey.slice(0, 256) : '',
    fcmToken: typeof s.fcmToken === 'string' ? s.fcmToken.slice(0, 512) : '',
    fcmDeviceId: typeof s.fcmDeviceId === 'string' ? s.fcmDeviceId.slice(0, 128) : '',
    lastSyncAt: typeof s.lastSyncAt === 'string' ? s.lastSyncAt.slice(0, 40) : null,
    categories: safeCategories,
    managedTags: Array.isArray(s.managedTags)
      ? Array.from(
          new Set(
            s.managedTags
              .map((tg) => normalizeTag(String(tg || '')))
              .filter(Boolean)
          )
        ).slice(0, MAX_MANAGED_TAGS)
      : defSettings.managedTags || [],
    notificationTemplates: safeNotifs,
    taskTemplates: safeTaskTemplates,
    quickAddPresets: safeQuickPresets,
    selectedCalendarIds:
      Array.isArray(s.selectedCalendarIds) && s.selectedCalendarIds.length > 0
        ? s.selectedCalendarIds.slice(0, 30).map((id) => String(id).slice(0, 256))
        : ['primary'],
    targetCalendarId:
      typeof s.targetCalendarId === 'string' && s.targetCalendarId
        ? s.targetCalendarId.slice(0, 256)
        : 'primary',
    categoryCalendarMap,
    twoWayCalendarSync: s.twoWayCalendarSync !== false,
    autoArchiveDays:
      typeof s.autoArchiveDays === 'number' && !Number.isNaN(s.autoArchiveDays)
        ? Math.max(0, Math.min(3650, Math.round(s.autoArchiveDays)))
        : 180,
    defaultTaskDensity: s.defaultTaskDensity === 'normal' ? 'normal' : 'compact',
    defaultTaskViewMode: s.defaultTaskViewMode === 'kanban' ? 'kanban' : 'list',
    floatingBarEnabled: s.floatingBarEnabled !== false,
    floatingBarActions: (() => {
      const validIds = new Set(ALL_FLOATING_BAR_ACTIONS.map((a) => a.id));
      const hasQuickFilterIds =
        Array.isArray(s.floatingBarQuickFilterIds) && s.floatingBarQuickFilterIds.length > 0;
      if (!Array.isArray(s.floatingBarActions)) return [...DEFAULT_FLOATING_BAR_ACTIONS];
      const cleaned: FloatingBarActionId[] = [];
      for (const item of s.floatingBarActions.slice(0, 20)) {
        if (typeof item === 'string' && validIds.has(item as FloatingBarActionId) && !cleaned.includes(item as FloatingBarActionId)) {
          cleaned.push(item as FloatingBarActionId);
        }
      }
      if (cleaned.length === 0 && hasQuickFilterIds) return [];
      return cleaned.length > 0 ? cleaned : [...DEFAULT_FLOATING_BAR_ACTIONS];
    })(),
    floatingBarQuickFilterIds: Array.isArray(s.floatingBarQuickFilterIds)
      ? Array.from(
          new Set(
            s.floatingBarQuickFilterIds
              .slice(0, MAX_QUICK_CAT_FILTERS)
              .map((id) => sanitizeId(id, 'qcf'))
              .filter(Boolean)
          )
        )
      : [],
    floatingBarShowLabels: s.floatingBarShowLabels !== false,
    quickCategoryFilters: Array.isArray(s.quickCategoryFilters)
      ? s.quickCategoryFilters
          .slice(0, MAX_QUICK_CAT_FILTERS)
          .map((item, idx): QuickCategoryFilterItem | null => {
            if (!item || typeof item !== 'object') return null;
            const raw = item as unknown as Record<string, unknown>;
            const cat = typeof raw.category === 'string' ? raw.category.trim().slice(0, MAX_CATEGORY_LEN) : '';
            const sub = typeof raw.subcategory === 'string' ? raw.subcategory.trim().slice(0, MAX_CATEGORY_LEN) : '';
            const rawLabel = typeof raw.label === 'string' ? raw.label.trim().slice(0, 80) : '';
            if (!rawLabel && !cat && !sub && !raw.status && !raw.priority && !raw.tag) return null;
            const fallbackLabel = rawLabel || (sub ? `${cat || 'Semua'} · ${sub}` : cat || 'Filter');
            return {
              id: sanitizeId(item.id, 'qcf'),
              label: fallbackLabel.slice(0, 80),
              ...(cat ? { category: cat } : {}),
              ...(sub ? { subcategory: sub } : {}),
              ...(typeof raw.status === 'string' && raw.status ? { status: raw.status.slice(0, 40) } : {}),
              ...(typeof raw.priority === 'string' && raw.priority ? { priority: raw.priority.slice(0, 20) } : {}),
              ...(typeof raw.tag === 'string' && raw.tag ? { tag: raw.tag.slice(0, 40) } : {}),
              ...(typeof raw.period === 'string' &&
              ['all', 'none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'].includes(raw.period)
                ? { period: raw.period as 'all' | RecurrenceType }
                : {}),
              ...(typeof raw.needsDetails === 'boolean' ? { needsDetails: raw.needsDetails } : {}),
              ...(typeof raw.sortBy === 'string' && raw.sortBy ? { sortBy: raw.sortBy.slice(0, 40) } : {}),
              ...(typeof raw.groupBy === 'string' &&
              ['category_sub', 'category', 'priority', 'deadline', 'tag', 'recurrence', 'none'].includes(
                raw.groupBy
              )
                ? { groupBy: raw.groupBy as TaskGroupByMode }
                : {}),
              ...(typeof raw.viewMode === 'string' && (raw.viewMode === 'list' || raw.viewMode === 'kanban')
                ? { viewMode: raw.viewMode }
                : {}),
              ...(typeof raw.color === 'string' && raw.color ? { color: raw.color.slice(0, 24) } : {}),
              ...(typeof raw.icon === 'string' && raw.icon ? { icon: raw.icon.slice(0, 40) } : {}),
              enabled: item.enabled !== false,
              order: typeof item.order === 'number' ? item.order : idx,
            };
          })
          .filter((x): x is QuickCategoryFilterItem => x !== null)
      : defSettings.quickCategoryFilters || [],
    autoBackupEnabled: Boolean(s.autoBackupEnabled),
    autoBackupIntervalMinutes:
      typeof s.autoBackupIntervalMinutes === 'number' && s.autoBackupIntervalMinutes > 0
        ? Math.max(5, Math.min(43200, Math.round(s.autoBackupIntervalMinutes)))
        : 60,
    autoBackupWriteLocal: s.autoBackupWriteLocal !== false,
    lastAutoBackupAt: typeof s.lastAutoBackupAt === 'string' ? s.lastAutoBackupAt.slice(0, 40) : null,
    backupFolderName: typeof s.backupFolderName === 'string' ? s.backupFolderName.slice(0, 120) : '',
    autoSnapshotEnabled: Boolean(s.autoSnapshotEnabled),
    autoSnapshotIntervalMinutes:
      typeof s.autoSnapshotIntervalMinutes === 'number' && s.autoSnapshotIntervalMinutes > 0
        ? Math.max(5, Math.min(43200, Math.round(s.autoSnapshotIntervalMinutes)))
        : 1440,
    lastAutoSnapshotAt:
      typeof s.lastAutoSnapshotAt === 'string' ? s.lastAutoSnapshotAt.slice(0, 40) : null,
    pinnedHeaders: {
      myday: Boolean(s.pinnedHeaders?.myday),
      tasks: Boolean(s.pinnedHeaders?.tasks),
      calendar: Boolean(s.pinnedHeaders?.calendar),
      history: Boolean(s.pinnedHeaders?.history),
      settings: Boolean(s.pinnedHeaders?.settings),
    },
  };
}

export function sanitizeImportedPayload(
  rawInput: unknown,
  currentUid?: string | null
): PersistedAppPayload {
  const cleaned = stripUnsafeKeys(rawInput);
  if (!cleaned || typeof cleaned !== 'object' || Array.isArray(cleaned)) {
    throw new Error('Format JSON backup tidak valid.');
  }
  const src = cleaned as Record<string, unknown>;
  if (!Array.isArray(src.tasks)) {
    throw new Error('File backup tidak memiliki daftar tugas yang valid.');
  }

  const nowIso = new Date().toISOString();
  const tasks: TaskItem[] = [];
  const seenTaskIds = new Set<string>();
  for (const item of src.tasks.slice(0, MAX_CLOUD_TASKS)) {
    const t = sanitizeTaskRecord(item, currentUid, nowIso);
    if (t && !seenTaskIds.has(t.id)) {
      seenTaskIds.add(t.id);
      tasks.push(t);
    }
  }

  const trashedRaw = Array.isArray(src.trashedTasks) ? src.trashedTasks : [];
  const trashedParsed: TrashedTaskItem[] = [];
  const seenTrashIds = new Set<string>();
  for (const item of trashedRaw.slice(0, MAX_CLOUD_TRASH)) {
    const base = sanitizeTaskRecord(item, currentUid, nowIso);
    if (base && !seenTrashIds.has(base.id) && !seenTaskIds.has(base.id)) {
      seenTrashIds.add(base.id);
      const rawObj = item as Record<string, unknown>;
      trashedParsed.push({
        ...base,
        deletedAt: typeof rawObj.deletedAt === 'string' ? rawObj.deletedAt.slice(0, 40) : nowIso,
      });
    }
  }
  const trashedTasks = purgeExpiredTrashedTasks(trashedParsed);

  const completedHistory: CompletedHistoryItem[] = [];
  const seenHistIds = new Set<string>();
  const histRaw = Array.isArray(src.completedHistory) ? src.completedHistory : [];
  for (const item of histRaw.slice(0, MAX_CLOUD_HISTORY)) {
    const h = sanitizeHistoryRecord(item, currentUid, nowIso);
    if (h && !seenHistIds.has(h.id)) {
      seenHistIds.add(h.id);
      completedHistory.push(h);
    }
  }

  const archivedHistory: CompletedHistoryItem[] = [];
  const seenArchIds = new Set<string>();
  const archRaw = Array.isArray(src.archivedHistory) ? src.archivedHistory : [];
  for (const item of archRaw.slice(0, MAX_CLOUD_ARCHIVE)) {
    const h = sanitizeHistoryRecord(item, currentUid, nowIso);
    if (h && !seenArchIds.has(h.id) && !seenHistIds.has(h.id)) {
      seenArchIds.add(h.id);
      archivedHistory.push(h);
    }
  }

  const activityLogs: ActivityLogItem[] = [];
  const logsRaw = Array.isArray(src.activityLogs) ? src.activityLogs : [];
  for (const item of logsRaw.slice(0, MAX_CLOUD_LOGS)) {
    if (!item || typeof item !== 'object') continue;
    const l = item as Record<string, unknown>;
    activityLogs.push({
      id: sanitizeId(l.id, 'log'),
      ...(currentUid ? { ownerId: currentUid } : {}),
      timestamp: typeof l.timestamp === 'string' ? l.timestamp.slice(0, 40) : nowIso,
      action: String(l.action || 'Aktivitas').slice(0, 80),
      description: String(l.description || '').slice(0, 500),
    });
  }

  const deletedIds: Record<string, string> = {};
  if (src.deletedIds && typeof src.deletedIds === 'object' && !Array.isArray(src.deletedIds)) {
    Object.entries(src.deletedIds as Record<string, unknown>)
      .slice(0, MAX_DELETED_IDS)
      .forEach(([k, v]) => {
        if (k && typeof v === 'string') {
          deletedIds[sanitizeId(k, 'del')] = v.slice(0, 40);
        }
      });
  }

  const sentNotifications: Record<string, string> = {};
  if (
    src.sentNotifications &&
    typeof src.sentNotifications === 'object' &&
    !Array.isArray(src.sentNotifications)
  ) {
    Object.entries(src.sentNotifications as Record<string, unknown>)
      .slice(0, MAX_SENT_NOTIFS)
      .forEach(([k, v]) => {
        if (k && typeof v === 'string') {
          sentNotifications[k.slice(0, 200)] = v.slice(0, 40);
        }
      });
  }

  const inAppNotifications: InAppNotification[] = [];
  const notifRaw = Array.isArray(src.inAppNotifications) ? src.inAppNotifications : [];
  for (const item of notifRaw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Record<string, unknown>;
    inAppNotifications.push({
      id: sanitizeId(n.id, 'notif'),
      title: String(n.title || 'Pengingat').slice(0, 200),
      body: String(n.body || '').slice(0, 400),
      taskId: sanitizeId(n.taskId, 'tsk'),
      urgent: Boolean(n.urgent),
      createdAt: typeof n.createdAt === 'string' ? n.createdAt.slice(0, 40) : nowIso,
      read: Boolean(n.read),
      snoozedUntil: typeof n.snoozedUntil === 'string' ? n.snoozedUntil.slice(0, 40) : null,
      ...(n.kind === 'deadline' || n.kind === 'reminder' || n.kind === 'app_update' || n.kind === 'sync_alert'
        ? { kind: n.kind }
        : {}),
    });
  }

  const activeSnoozes = sanitizeActiveSnoozes(src.activeSnoozes);

  const settings = sanitizeWorkspaceSettings(
    src.settings && typeof src.settings === 'object'
      ? (src.settings as Partial<WorkspaceSettings>)
      : undefined
  );

  return {
    appVersion: typeof src.appVersion === 'string' ? src.appVersion.slice(0, 20) : APP_VERSION,
    exportedAt: typeof src.exportedAt === 'string' ? src.exportedAt.slice(0, 40) : nowIso,
    lastOwnerUid: currentUid ?? null,
    tasks,
    trashedTasks,
    completedHistory,
    archivedHistory,
    activityLogs,
    deletedIds,
    sentNotifications,
    inAppNotifications,
    activeSnoozes,
    settings,
  };
}

export function sanitizeActiveSnoozes(raw: unknown): ActiveSnoozeItem[] {
  if (!Array.isArray(raw)) return [];
  const nowIso = new Date().toISOString();
  const byTask = new Map<string, ActiveSnoozeItem>();
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const taskId = typeof o.taskId === 'string' && o.taskId.trim() ? o.taskId.trim().slice(0, 128) : '';
    if (!taskId) continue;
    const wakeAt = typeof o.wakeAt === 'string' && !Number.isNaN(Date.parse(o.wakeAt)) ? o.wakeAt.slice(0, 40) : '';
    if (!wakeAt) continue;
    const snoozedAt =
      typeof o.snoozedAt === 'string' && !Number.isNaN(Date.parse(o.snoozedAt))
        ? o.snoozedAt.slice(0, 40)
        : nowIso;
    const entry: ActiveSnoozeItem = {
      id: sanitizeId(o.id, 'snz'),
      taskId,
      title: String(o.title || 'Pengingat Tugas').slice(0, 200),
      body: String(o.body || '').slice(0, 400),
      urgent: Boolean(o.urgent),
      kind: o.kind === 'reminder' ? 'reminder' : 'deadline',
      minutes: Math.max(1, Math.min(10080, Math.round(Number(o.minutes) || 15))),
      snoozedAt,
      wakeAt,
    };
    const prev = byTask.get(taskId);
    if (!prev || entry.wakeAt >= prev.wakeAt) {
      byTask.set(taskId, entry);
    }
  }
  return Array.from(byTask.values())
    .sort((a, b) => a.wakeAt.localeCompare(b.wakeAt))
    .slice(0, 40);
}

export function createDefaultSettings(): WorkspaceSettings {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return {
    theme: prefersDark ? 'dark' : 'light',
    soundEnabled: true,
    pushEnabled: true,
    deadlineSnoozeMinutes: 15,
    reminderSnoozeMinutes: 60,
    quickAddDefaultTimeMode: 'fixed',
    quickAddDefaultTimeFixed: '09:00',
    quickAddDefaultTimeOffsetMinutes: 60,
    tasksCollapseQuickAdd: false,
    tasksCollapseControls: false,
    tasksCollapseFilters: false,
    tasksCollapsePeriod: false,
    tasksCollapseQuickPresets: false,
    autoCheckApkUpdate: true,
    githubUpdateRepo: '',
    fcmEnabled: false,
    fcmVapidKey: '',
    fcmToken: '',
    fcmDeviceId: '',
    lastSyncAt: null,
    categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
    managedTags: [],
    notificationTemplates: JSON.parse(JSON.stringify(DEFAULT_NOTIF_TEMPLATES)),
    taskTemplates: JSON.parse(JSON.stringify(DEFAULT_TASK_TEMPLATES)),
    quickAddPresets: JSON.parse(JSON.stringify(DEFAULT_QUICK_PRESETS)),
    selectedCalendarIds: ['primary'],
    targetCalendarId: 'primary',
    categoryCalendarMap: {},
    twoWayCalendarSync: true,
    autoArchiveDays: 180,
    defaultTaskDensity: 'compact',
    defaultTaskViewMode: 'list',
    floatingBarEnabled: true,
    floatingBarActions: [...DEFAULT_FLOATING_BAR_ACTIONS],
    floatingBarQuickFilterIds: [],
    floatingBarShowLabels: true,
    quickCategoryFilters: [],
    autoBackupEnabled: false,
    autoBackupIntervalMinutes: 60,
    autoBackupWriteLocal: true,
    lastAutoBackupAt: null,
    backupFolderName: '',
    autoSnapshotEnabled: false,
    autoSnapshotIntervalMinutes: 1440,
    lastAutoSnapshotAt: null,
    pinnedHeaders: { myday: false, tasks: false, calendar: false, history: false, settings: false },
  };
}

export function createCleanGuestPayload(preserveTheme?: 'light' | 'dark'): PersistedAppPayload {
  const nowIso = new Date().toISOString();
  const def = createDefaultSettings();
  if (preserveTheme === 'light' || preserveTheme === 'dark') {
    def.theme = preserveTheme;
  }
  return {
    appVersion: APP_VERSION,
    exportedAt: nowIso,
    lastOwnerUid: null,
    tasks: [],
    trashedTasks: [],
    completedHistory: [],
    archivedHistory: [],
    activityLogs: [],
    deletedIds: {},
    sentNotifications: {},
    inAppNotifications: [],
    activeSnoozes: [],
    notificationsClearedAt: null,
    settings: def,
  };
}

export function createInitialSeedPayload(): PersistedAppPayload {
  const tomorrow = new Date(Date.now() + 86400000);
  const nowIso = new Date().toISOString();
  return {
    appVersion: APP_VERSION,
    exportedAt: nowIso,
    lastOwnerUid: null,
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
    activeSnoozes: [],
    notificationsClearedAt: null,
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
    saved.appVersion = typeof saved.appVersion === 'string' && saved.appVersion.trim() ? saved.appVersion : APP_VERSION;
    saved.lastOwnerUid = typeof saved.lastOwnerUid === 'string' ? saved.lastOwnerUid : null;
    saved.tasks = Array.isArray(saved.tasks) ? saved.tasks : [];
    saved.completedHistory = Array.isArray(saved.completedHistory) ? saved.completedHistory : [];
    saved.trashedTasks = purgeExpiredTrashedTasks(Array.isArray(saved.trashedTasks) ? saved.trashedTasks : []);
    saved.archivedHistory = Array.isArray(saved.archivedHistory) ? saved.archivedHistory : [];
    saved.activityLogs = Array.isArray(saved.activityLogs) ? saved.activityLogs : [];
    const rawDeleted: unknown = saved.deletedIds;
    saved.deletedIds =
      rawDeleted && typeof rawDeleted === 'object' && !Array.isArray(rawDeleted)
        ? (rawDeleted as Record<string, string>)
        : {};
    const rawSent: unknown = saved.sentNotifications;
    saved.sentNotifications =
      rawSent && typeof rawSent === 'object' && !Array.isArray(rawSent)
        ? (rawSent as Record<string, string>)
        : {};
    saved.inAppNotifications = Array.isArray(saved.inAppNotifications) ? saved.inAppNotifications : [];
    saved.notificationsClearedAt =
      typeof saved.notificationsClearedAt === 'string' ? saved.notificationsClearedAt.slice(0, 40) : null;
    saved.activeSnoozes = sanitizeActiveSnoozes(saved.activeSnoozes);
    saved.settings = sanitizeWorkspaceSettings(saved.settings, defSettings);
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
