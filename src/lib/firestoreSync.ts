import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ALL_FLOATING_BAR_ACTIONS,
  DEFAULT_FLOATING_BAR_ACTIONS,
  MAX_CATEGORIES,
  MAX_CATEGORY_LEN,
  MAX_CLOUD_ARCHIVE,
  MAX_CLOUD_HISTORY,
  MAX_CLOUD_LOGS,
  MAX_CLOUD_TASKS,
  MAX_CLOUD_TRASH,
  MAX_DESC_LEN,
  MAX_MANAGED_TAGS,
  MAX_NOTIF_TEMPLATES,
  MAX_QUICK_CAT_FILTERS,
  MAX_QUICK_PRESETS,
  MAX_SUBTASKS,
  MAX_TASK_TEMPLATES,
  MAX_TITLE_LEN,
  type ActiveSnoozeItem,
  type ActivityLogItem,
  type CategoryGroup,
  type CompletedHistoryItem,
  type FloatingBarActionId,
  type InAppNotification,
  type NotificationTemplate,
  type PersistedAppPayload,
  type QuickAddDefaultTimeMode,
  type QuickCategoryFilterItem,
  type QuickPresetItem,
  type TaskItem,
  type TaskTemplate,
  type TrashedTaskItem,
  type WorkspaceSettings,
} from '../types/taskflow';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isValidDateStr, isValidTimeStr, normalizeTag, sanitizeId, sanitizeTagList } from './utils';
import { planHistoryMigration, planTaskMigration, planTrashMigration } from './syncConflict';

const ensuredWorkspaceUids = new Set<string>();

export function resetFirestoreSyncSessionCache(): void {
  ensuredWorkspaceUids.clear();
}

async function getDocPreferServer(ref: Parameters<typeof getDoc>[0]) {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

async function getDocsPreferServer(q: Parameters<typeof getDocs>[0]) {
  return await getDocs(q);
}

function sanitizeSubtaskForCloud(s: TaskItem['subtasks'][number]) {
  return {
    id: sanitizeId(s.id, 'sub'),
    title: String(s.title || '').slice(0, MAX_TITLE_LEN),
    done: Boolean(s.done),
    completedAt: typeof s.completedAt === 'string' && s.completedAt ? s.completedAt.slice(0, 40) : null,
  };
}

function sanitizeTaskForCreate(task: TaskItem, userId: string) {
  const hasDeadline = Boolean(task.hasDeadline) && isValidDateStr(task.dueDate);
  const hasReminder = Boolean(task.hasReminder) && isValidDateStr(task.reminderDate);
  const hasSchedule = hasDeadline || hasReminder;
  const taskId = sanitizeId(task.id, 'tsk');
  return {
    id: taskId,
    ownerId: userId,
    title: (task.title || 'Tanpa Judul').trim().slice(0, MAX_TITLE_LEN) || 'Tanpa Judul',
    description: (task.description || '').slice(0, MAX_DESC_LEN),
    category: (task.category || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum',
    subcategory: (task.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
    priority: task.priority || 'medium',
    hasDeadline,
    dueDate: hasDeadline && task.dueDate ? task.dueDate.slice(0, 20) : null,
    dueTime: hasDeadline && isValidTimeStr(task.dueTime) ? task.dueTime.slice(0, 10) : hasDeadline ? '09:00' : null,
    hasReminder,
    reminderDate: hasReminder && task.reminderDate ? task.reminderDate.slice(0, 20) : null,
    reminderTime:
      hasReminder && isValidTimeStr(task.reminderTime)
        ? task.reminderTime.slice(0, 10)
        : hasReminder
        ? '09:00'
        : null,
    tags: sanitizeTagList(task.tags),
    recurrence: hasSchedule ? task.recurrence || 'none' : 'none',
    customIntervalValue: Math.max(1, Math.min(3650, Math.round(task.customIntervalValue || 1))),
    customIntervalUnit: task.customIntervalUnit || 'days',
    autoRegenerate: hasSchedule ? Boolean(task.autoRegenerate) : false,
    resetSubtasksOnRepeat: task.resetSubtasksOnRepeat !== false,
    notifyOffsets: (task.notifyOffsets || []).slice(0, 20).map((s) => String(s).slice(0, 40)),
    customNotifs: (task.customNotifs || []).slice(0, 15).map((c) => ({
      value: Math.max(1, Math.min(3650, Math.round(c.value || 1))),
      unit: c.unit === 'hours' ? 'hours' : 'days',
    })),
    snoozeMinutes:
      typeof task.snoozeMinutes === 'number' && !Number.isNaN(task.snoozeMinutes) && task.snoozeMinutes > 0
        ? Math.max(1, Math.min(10080, Math.round(task.snoozeMinutes)))
        : null,
    subtasks: (task.subtasks || []).slice(0, MAX_SUBTASKS).map(sanitizeSubtaskForCloud),
    status: task.status === 'completed' ? 'completed' : 'active',
    cycleCount: Math.max(1, Math.min(100000, Math.round(task.cycleCount || 1))),
    googleCalendarEventId: (task.googleCalendarEventId || '').slice(0, 256),
    googleCalendarId: (task.googleCalendarId || '').slice(0, 256),
    googleCalendarUpdatedAt: (task.googleCalendarUpdatedAt || '').slice(0, 40),
    completedAt: task.completedAt ? task.completedAt.slice(0, 40) : null,
    needsDetails: Boolean(task.needsDetails),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function sanitizeCategoriesForCloud(categories: CategoryGroup[] | undefined) {
  return (categories || []).slice(0, MAX_CATEGORIES).map((c) => {
    const subSnoozeOut: Record<string, number> = {};
    if (c.subcategorySnoozeMinutes && typeof c.subcategorySnoozeMinutes === 'object') {
      Object.entries(c.subcategorySnoozeMinutes)
        .slice(0, 50)
        .forEach(([subName, mins]) => {
          const cleanSub = String(subName || '').trim().slice(0, MAX_CATEGORY_LEN);
          if (cleanSub && typeof mins === 'number' && !Number.isNaN(mins) && mins > 0) {
            subSnoozeOut[cleanSub] = Math.max(1, Math.min(10080, Math.round(mins)));
          }
        });
    }
    return {
      id: sanitizeId(c.id, 'cat'),
      name: (String(c.name || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum'),
      color: String(c.color || '#64748b').slice(0, 24),
      subcategories: (c.subcategories || [])
        .slice(0, 50)
        .map((s) => String(s).trim().slice(0, MAX_CATEGORY_LEN))
        .filter(Boolean),
      tags: sanitizeTagList(c.tags),
      snoozeMinutes:
        typeof c.snoozeMinutes === 'number' && !Number.isNaN(c.snoozeMinutes) && c.snoozeMinutes > 0
          ? Math.max(1, Math.min(10080, Math.round(c.snoozeMinutes)))
          : null,
      subcategorySnoozeMinutes: subSnoozeOut,
    };
  });
}

function sanitizeManagedTagsForCloud(list?: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list || []) {
    const clean = normalizeTag(String(raw || ''));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_MANAGED_TAGS) break;
    }
  }
  return out;
}

function sanitizeNotifTemplatesForCloud(list: NotificationTemplate[] | undefined) {
  return (list || []).slice(0, MAX_NOTIF_TEMPLATES).map((n) => ({
    id: sanitizeId(n.id, 'nt'),
    key: String(n.key || 'on_time').slice(0, 40),
    label: String(n.label || 'Pengingat').slice(0, 120),
    unit: n.unit === 'days' || n.unit === 'hours' || n.unit === 'minutes' ? n.unit : 'days',
    value: Math.max(0, Math.min(3650, Math.round(Number(n.value) || 0))),
    enabled: n.enabled !== false,
    defaultChecked: Boolean(n.defaultChecked),
    system: Boolean(n.system),
  }));
}

function sanitizeTaskTemplatesForCloud(list: TaskTemplate[] | undefined) {
  return (list || []).slice(0, MAX_TASK_TEMPLATES).map((t) => ({
    id: sanitizeId(t.id, 'tpl'),
    name: String(t.name || 'Template').slice(0, MAX_TITLE_LEN),
    description: String(t.description || '').slice(0, MAX_DESC_LEN),
    category: String(t.category || 'Umum').slice(0, MAX_CATEGORY_LEN),
    subcategory: String(t.subcategory || '').slice(0, MAX_CATEGORY_LEN),
    priority: t.priority || 'medium',
    hasDeadline: Boolean(t.hasDeadline),
    defaultTime: isValidTimeStr(t.defaultTime) ? t.defaultTime : '09:00',
    recurrence: t.recurrence || 'none',
    customIntervalValue: Math.max(1, Math.min(3650, Math.round(Number(t.customIntervalValue) || 1))),
    customIntervalUnit: t.customIntervalUnit || 'days',
    autoRegenerate: Boolean(t.autoRegenerate),
    notifyOffsets: (t.notifyOffsets || []).slice(0, 20).map((s) => String(s).slice(0, 40)),
    subtasks: (t.subtasks || []).slice(0, MAX_SUBTASKS).map((s) => String(s).slice(0, MAX_TITLE_LEN)),
    tags: sanitizeTagList(t.tags),
  }));
}

function sanitizeQuickPresetsForCloud(list: QuickPresetItem[] | undefined) {
  return (list || []).slice(0, MAX_QUICK_PRESETS).map((p, idx) => ({
    id: sanitizeId(p.id, 'qp'),
    label: String(p.label || 'Preset').slice(0, 80),
    trigger: String(p.trigger || '').slice(0, 120),
    kind: p.kind || 'tag',
    enabled: p.enabled !== false,
    order: typeof p.order === 'number' ? p.order : idx,
    system: Boolean(p.system),
  }));
}

function sanitizeCategoryCalendarMap(map?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!map || typeof map !== 'object') return out;
  Object.entries(map).slice(0, 50).forEach(([k, v]) => {
    if (k && typeof v === 'string' && v.trim()) {
      out[k.slice(0, 80)] = v.trim().slice(0, 256);
    }
  });
  return out;
}

function sanitizeFloatingBarActionsForCloud(
  actions?: FloatingBarActionId[],
  hasQuickFilters = false
): FloatingBarActionId[] {
  const valid = new Set(ALL_FLOATING_BAR_ACTIONS.map((a) => a.id));
  if (!Array.isArray(actions)) return [...DEFAULT_FLOATING_BAR_ACTIONS];
  const out: FloatingBarActionId[] = [];
  for (const a of actions.slice(0, 20)) {
    if (typeof a === 'string' && valid.has(a as FloatingBarActionId) && !out.includes(a as FloatingBarActionId)) {
      out.push(a as FloatingBarActionId);
    }
  }
  if (out.length === 0 && hasQuickFilters) return [];
  return out.length > 0 ? out : [...DEFAULT_FLOATING_BAR_ACTIONS];
}

function sanitizeFloatingBarQuickFilterIdsForCloud(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const id of ids.slice(0, MAX_QUICK_CAT_FILTERS)) {
    const clean = typeof id === 'string' ? sanitizeId(id, 'qcf') : '';
    if (clean && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

function sanitizeQuickCategoryFiltersForCloud(list?: QuickCategoryFilterItem[]) {
  return (list || [])
    .slice(0, MAX_QUICK_CAT_FILTERS)
    .map((item, idx) => ({
      id: sanitizeId(item.id, 'qcf'),
      label: String(item.label || item.category || 'Filter').trim().slice(0, 80) || 'Filter',
      category: String(item.category || '').trim().slice(0, MAX_CATEGORY_LEN),
      subcategory: String(item.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
      ...(item.status ? { status: String(item.status).slice(0, 40) } : {}),
      ...(item.priority ? { priority: String(item.priority).slice(0, 20) } : {}),
      ...(item.tag ? { tag: String(item.tag).slice(0, 40) } : {}),
      ...(item.period ? { period: String(item.period).slice(0, 40) } : {}),
      ...(typeof item.needsDetails === 'boolean' ? { needsDetails: item.needsDetails } : {}),
      ...(item.sortBy ? { sortBy: String(item.sortBy).slice(0, 40) } : {}),
      ...(item.groupBy ? { groupBy: String(item.groupBy).slice(0, 40) } : {}),
      ...(item.viewMode ? { viewMode: String(item.viewMode).slice(0, 20) } : {}),
      ...(item.color ? { color: String(item.color).slice(0, 24) } : {}),
      ...(item.icon ? { icon: String(item.icon).slice(0, 40) } : {}),
      enabled: item.enabled !== false,
      order: typeof item.order === 'number' ? item.order : idx,
    }));
}

function sanitizeInAppNotificationsForCloud(list?: InAppNotification[]) {
  return (list || []).slice(0, 40).map((n) => ({
    id: sanitizeId(n.id, 'ntf'),
    title: String(n.title || 'Notifikasi').slice(0, 200),
    body: String(n.body || '').slice(0, 500),
    taskId: String(n.taskId || 'system').slice(0, 128),
    urgent: Boolean(n.urgent),
    createdAt: String(n.createdAt || new Date().toISOString()).slice(0, 40),
    read: Boolean(n.read),
    kind:
      n.kind === 'reminder' || n.kind === 'app_update' || n.kind === 'sync_alert' || n.kind === 'deadline'
        ? n.kind
        : 'deadline',
  }));
}

function sanitizeSentNotifKeysForCloud(sentMap?: Record<string, string>): string[] {
  if (!sentMap || typeof sentMap !== 'object') return [];
  const cutoffD = new Date(Date.now() - 14 * 86_400_000);
  const cutoffDateStr = `${cutoffD.getFullYear()}-${String(cutoffD.getMonth() + 1).padStart(2, '0')}-${String(cutoffD.getDate()).padStart(2, '0')}`;
  return Object.entries(sentMap)
    .filter(([k]) => {
      const m = /(?:__overdue__|__reminder_followup__)(\d{4}-\d{2}-\d{2})$/.exec(String(k));
      return !m || m[1] >= cutoffDateStr;
    })
    .sort((a, b) => String(b[1] || '').localeCompare(String(a[1] || '')))
    .slice(0, 200)
    .map(([k]) => String(k).slice(0, 160))
    .filter(Boolean);
}

function sanitizeActiveSnoozesForCloud(list?: ActiveSnoozeItem[]) {
  const byTask = new Map<string, ActiveSnoozeItem>();
  for (const item of list || []) {
    if (!item || !item.taskId || !item.wakeAt) continue;
    const taskId = String(item.taskId).trim().slice(0, 128);
    const wakeAt = String(item.wakeAt).slice(0, 40);
    if (!taskId || Number.isNaN(Date.parse(wakeAt))) continue;
    const entry: ActiveSnoozeItem = {
      id: sanitizeId(item.id, 'snz'),
      taskId,
      title: String(item.title || 'Pengingat Tugas').slice(0, 200),
      body: String(item.body || '').slice(0, 400),
      urgent: Boolean(item.urgent),
      kind: item.kind === 'reminder' ? 'reminder' : 'deadline',
      minutes: Math.max(1, Math.min(10080, Math.round(Number(item.minutes) || 15))),
      snoozedAt: String(item.snoozedAt || new Date().toISOString()).slice(0, 40),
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

function mapCloudNotificationsPayload(d: Record<string, unknown>): {
  notifications: InAppNotification[];
  clearedAt: string | null;
  sentKeys: string[];
  activeSnoozes: ActiveSnoozeItem[];
  hasNotificationsField: boolean;
  hasSentKeysField: boolean;
  hasActiveSnoozesField: boolean;
} {
  const hasNotificationsField = 'syncedNotifications' in d || 'notificationsClearedAt' in d;
  const hasSentKeysField = 'syncedSentNotifKeys' in d;
  const hasActiveSnoozesField = 'activeSnoozes' in d;
  const clearedAt =
    typeof d.notificationsClearedAt === 'string' && d.notificationsClearedAt.trim()
      ? d.notificationsClearedAt.trim().slice(0, 40)
      : null;
  const rawList = Array.isArray(d.syncedNotifications) ? d.syncedNotifications : [];
  const notifications: InAppNotification[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const createdAt =
      typeof o.createdAt === 'string' && o.createdAt ? o.createdAt.slice(0, 40) : new Date().toISOString();
    if (clearedAt && createdAt <= clearedAt) continue;
    notifications.push({
      id: typeof o.id === 'string' && o.id ? o.id : sanitizeId('', 'ntf'),
      title: typeof o.title === 'string' ? o.title : 'Notifikasi',
      body: typeof o.body === 'string' ? o.body : '',
      taskId: typeof o.taskId === 'string' ? o.taskId : 'system',
      urgent: Boolean(o.urgent),
      createdAt,
      read: Boolean(o.read),
      kind:
        o.kind === 'reminder' || o.kind === 'app_update' || o.kind === 'sync_alert' || o.kind === 'deadline'
          ? o.kind
          : undefined,
    });
  }
  const sentKeys = Array.isArray(d.syncedSentNotifKeys)
    ? d.syncedSentNotifKeys.filter((k): k is string => typeof k === 'string' && k.length > 0).slice(0, 200)
    : [];
  const rawSnoozes = Array.isArray(d.activeSnoozes) ? d.activeSnoozes : [];
  const activeSnoozes = sanitizeActiveSnoozesForCloud(rawSnoozes as ActiveSnoozeItem[]);
  return {
    notifications,
    clearedAt,
    sentKeys,
    activeSnoozes,
    hasNotificationsField,
    hasSentKeysField,
    hasActiveSnoozesField,
  };
}

function fromFirestoreTime(val: unknown, fallbackIso: string): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return fallbackIso;
}

function buildWorkspaceSettingsFields(settings: WorkspaceSettings): Record<string, unknown> {
  return {
    theme: settings.theme === 'dark' ? 'dark' : 'light',
    soundEnabled: settings.soundEnabled !== false,
    pushEnabled: settings.pushEnabled !== false,
    deadlineSnoozeMinutes: Math.max(
      1,
      Math.min(10080, Math.round(Number(settings.deadlineSnoozeMinutes) || 15))
    ),
    reminderSnoozeMinutes: Math.max(
      1,
      Math.min(10080, Math.round(Number(settings.reminderSnoozeMinutes) || 60))
    ),
    quickAddDefaultTimeMode: (
      ['fixed', 'now', 'plus_1h', 'plus_2h', 'plus_3h', 'custom_offset'].includes(
        String(settings.quickAddDefaultTimeMode || '')
      )
        ? settings.quickAddDefaultTimeMode
        : 'fixed'
    ) as QuickAddDefaultTimeMode,
    quickAddDefaultTimeFixed: isValidTimeStr(settings.quickAddDefaultTimeFixed)
      ? String(settings.quickAddDefaultTimeFixed).slice(0, 10)
      : '09:00',
    quickAddDefaultTimeOffsetMinutes: Math.max(
      1,
      Math.min(1440, Math.round(Number(settings.quickAddDefaultTimeOffsetMinutes) || 60))
    ),
    tasksCollapseQuickAdd: Boolean(settings.tasksCollapseQuickAdd),
    tasksCollapseControls: Boolean(settings.tasksCollapseControls),
    tasksCollapseFilters: Boolean(settings.tasksCollapseFilters),
    tasksCollapsePeriod: Boolean(settings.tasksCollapsePeriod),
    tasksCollapseQuickPresets: Boolean(settings.tasksCollapseQuickPresets),
    autoCheckApkUpdate: settings.autoCheckApkUpdate !== false,
    githubUpdateRepo: (settings.githubUpdateRepo || '').trim().slice(0, 160),
    fcmEnabled: Boolean(settings.fcmEnabled),
    fcmVapidKey: (settings.fcmVapidKey || '').slice(0, 256),
    categories: sanitizeCategoriesForCloud(settings.categories),
    managedTags: sanitizeManagedTagsForCloud(settings.managedTags),
    notificationTemplates: sanitizeNotifTemplatesForCloud(settings.notificationTemplates),
    taskTemplates: sanitizeTaskTemplatesForCloud(settings.taskTemplates),
    quickAddPresets: sanitizeQuickPresetsForCloud(settings.quickAddPresets),
    selectedCalendarIds: (settings.selectedCalendarIds || ['primary'])
      .filter((x): x is string => typeof x === 'string' && x.length > 0)
      .slice(0, 30),
    targetCalendarId: String(settings.targetCalendarId || 'primary').slice(0, 256),
    categoryCalendarMap: sanitizeCategoryCalendarMap(settings.categoryCalendarMap),
    twoWayCalendarSync: settings.twoWayCalendarSync !== false,
    autoArchiveDays: Math.max(0, Math.min(3650, Math.round(settings.autoArchiveDays ?? 180))),
    defaultTaskDensity: settings.defaultTaskDensity === 'normal' ? 'normal' : 'compact',
    defaultTaskViewMode: settings.defaultTaskViewMode === 'kanban' ? 'kanban' : 'list',
    floatingBarEnabled: settings.floatingBarEnabled !== false,
    floatingBarActions: sanitizeFloatingBarActionsForCloud(
      settings.floatingBarActions,
      (settings.floatingBarQuickFilterIds || []).length > 0
    ),
    floatingBarQuickFilterIds: sanitizeFloatingBarQuickFilterIdsForCloud(settings.floatingBarQuickFilterIds),
    floatingBarShowLabels: settings.floatingBarShowLabels !== false,
    quickCategoryFilters: sanitizeQuickCategoryFiltersForCloud(settings.quickCategoryFilters),
    autoSnapshotEnabled: Boolean(settings.autoSnapshotEnabled),
    autoSnapshotIntervalMinutes:
      typeof settings.autoSnapshotIntervalMinutes === 'number' &&
      settings.autoSnapshotIntervalMinutes > 0
        ? Math.max(5, Math.min(43200, Math.round(settings.autoSnapshotIntervalMinutes)))
        : 1440,
    pinnedHeaders: {
      myday: Boolean(settings.pinnedHeaders?.myday),
      tasks: Boolean(settings.pinnedHeaders?.tasks),
      calendar: Boolean(settings.pinnedHeaders?.calendar),
      history: Boolean(settings.pinnedHeaders?.history),
      settings: Boolean(settings.pinnedHeaders?.settings),
    },
  };
}

const ALLOWED_WORKSPACE_DOC_KEYS = new Set<string>([
  'ownerId',
  'theme',
  'soundEnabled',
  'pushEnabled',
  'deadlineSnoozeMinutes',
  'reminderSnoozeMinutes',
  'quickAddDefaultTimeMode',
  'quickAddDefaultTimeFixed',
  'quickAddDefaultTimeOffsetMinutes',
  'tasksCollapseQuickAdd',
  'tasksCollapseControls',
  'tasksCollapseFilters',
  'tasksCollapsePeriod',
  'tasksCollapseQuickPresets',
  'fcmEnabled',
  'fcmVapidKey',
  'fcmToken',
  'fcmDeviceId',
  'categories',
  'managedTags',
  'notificationTemplates',
  'taskTemplates',
  'quickAddPresets',
  'selectedCalendarIds',
  'targetCalendarId',
  'categoryCalendarMap',
  'twoWayCalendarSync',
  'autoArchiveDays',
  'defaultTaskDensity',
  'defaultTaskViewMode',
  'floatingBarEnabled',
  'floatingBarActions',
  'floatingBarQuickFilterIds',
  'floatingBarShowLabels',
  'quickCategoryFilters',
  'autoSnapshotEnabled',
  'autoSnapshotIntervalMinutes',
  'lastAutoSnapshotAt',
  'autoBackupEnabled',
  'autoBackupIntervalMinutes',
  'autoBackupWriteLocal',
  'lastAutoBackupAt',
  'backupFolderName',
  'lastSyncAt',
  'autoCheckApkUpdate',
  'githubUpdateRepo',
  'notificationsClearedAt',
  'syncedNotifications',
  'syncedSentNotifKeys',
  'activeSnoozes',
  'pinnedHeaders',
  'sentNotifications',
  'createdAt',
  'updatedAt',
]);

function extractFirestoreErrorCode(err: unknown): { code: string; msg: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return { code: code.toLowerCase(), msg: msg.toLowerCase() };
}

function isRetryableDocError(err: unknown): boolean {
  const { code, msg } = extractFirestoreErrorCode(err);
  return (
    code === 'not-found' ||
    code === 'permission-denied' ||
    msg.includes('no document to update') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission')
  );
}

function isValidExistingNotifFields(d: Record<string, unknown>): boolean {
  if (
    'notificationsClearedAt' in d &&
    d.notificationsClearedAt !== null &&
    (typeof d.notificationsClearedAt !== 'string' || d.notificationsClearedAt.length > 40)
  ) {
    return false;
  }
  if ('syncedNotifications' in d) {
    if (
      !Array.isArray(d.syncedNotifications) ||
      d.syncedNotifications.length > 40 ||
      (d.syncedNotifications.length > 0 &&
        (typeof d.syncedNotifications[0] !== 'object' || d.syncedNotifications[0] === null))
    ) {
      return false;
    }
  }
  if ('syncedSentNotifKeys' in d) {
    if (
      !Array.isArray(d.syncedSentNotifKeys) ||
      d.syncedSentNotifKeys.length > 200 ||
      (d.syncedSentNotifKeys.length > 0 && typeof d.syncedSentNotifKeys[0] !== 'string')
    ) {
      return false;
    }
  }
  if ('activeSnoozes' in d) {
    if (
      !Array.isArray(d.activeSnoozes) ||
      d.activeSnoozes.length > 40 ||
      (d.activeSnoozes.length > 0 &&
        (typeof d.activeSnoozes[0] !== 'object' || d.activeSnoozes[0] === null))
    ) {
      return false;
    }
  }
  return true;
}

function repairLegacyNotifFieldsFromExisting(
  existingData: Record<string, unknown>
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if ('notificationsClearedAt' in existingData) {
    const val = existingData.notificationsClearedAt;
    if (val instanceof Timestamp) {
      patch.notificationsClearedAt = val.toDate().toISOString().slice(0, 40);
    } else if (val !== null && (typeof val !== 'string' || val.length > 40)) {
      patch.notificationsClearedAt = typeof val === 'string' ? val.slice(0, 40) : null;
    }
  }
  if ('syncedNotifications' in existingData) {
    const raw = existingData.syncedNotifications;
    if (
      !Array.isArray(raw) ||
      raw.length > 40 ||
      (raw.length > 0 && (typeof raw[0] !== 'object' || raw[0] === null))
    ) {
      patch.syncedNotifications = Array.isArray(raw)
        ? sanitizeInAppNotificationsForCloud(raw as InAppNotification[])
        : [];
    }
  }
  if ('syncedSentNotifKeys' in existingData) {
    const raw = existingData.syncedSentNotifKeys;
    if (
      !Array.isArray(raw) ||
      raw.length > 200 ||
      (raw.length > 0 && typeof raw[0] !== 'string')
    ) {
      patch.syncedSentNotifKeys = Array.isArray(raw)
        ? raw
            .filter((x): x is string => typeof x === 'string' && x.length > 0)
            .slice(0, 200)
            .map((x) => x.slice(0, 160))
        : [];
    }
  }
  if ('activeSnoozes' in existingData) {
    const raw = existingData.activeSnoozes;
    if (
      !Array.isArray(raw) ||
      raw.length > 40 ||
      (raw.length > 0 && (typeof raw[0] !== 'object' || raw[0] === null))
    ) {
      patch.activeSnoozes = Array.isArray(raw)
        ? sanitizeActiveSnoozesForCloud(raw as ActiveSnoozeItem[])
        : [];
    }
  }
  return patch;
}

function needsWorkspaceSchemaRepair(d: Record<string, unknown>, userId: string): boolean {
  if (d.ownerId !== userId) return true;
  if ('pinnedHeaders' in d && (typeof d.pinnedHeaders !== 'object' || d.pinnedHeaders === null)) {
    return true;
  }
  return false;
}

function preserveValidExistingExtras(
  existingData: Record<string, unknown>
): Record<string, unknown> {
  const preserved: Record<string, unknown> = {};

  if ('notificationsClearedAt' in existingData) {
    const v = existingData.notificationsClearedAt;
    if (v === null || (typeof v === 'string' && v.length <= 40) || v instanceof Timestamp) {
      preserved.notificationsClearedAt = v;
    }
  }
  if ('syncedNotifications' in existingData) {
    const v = existingData.syncedNotifications;
    if (
      Array.isArray(v) &&
      v.length <= 100 &&
      v.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item))
    ) {
      preserved.syncedNotifications = v;
    }
  }
  if ('syncedSentNotifKeys' in existingData) {
    const v = existingData.syncedSentNotifKeys;
    if (Array.isArray(v) && v.length <= 200 && v.every((item) => typeof item === 'string')) {
      preserved.syncedSentNotifKeys = v;
    }
  }
  if ('activeSnoozes' in existingData) {
    const v = existingData.activeSnoozes;
    if (
      Array.isArray(v) &&
      v.length <= 100 &&
      v.every((item) => typeof item === 'object' && item !== null && !Array.isArray(item))
    ) {
      preserved.activeSnoozes = v;
    }
  }
  if ('sentNotifications' in existingData) {
    const v = existingData.sentNotifications;
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      preserved.sentNotifications = v;
    }
  }
  if ('fcmToken' in existingData) {
    const v = existingData.fcmToken;
    if (v === null || (typeof v === 'string' && v.length <= 512)) {
      preserved.fcmToken = v;
    }
  }
  if ('fcmDeviceId' in existingData) {
    const v = existingData.fcmDeviceId;
    if (v === null || (typeof v === 'string' && v.length <= 128)) {
      preserved.fcmDeviceId = v;
    }
  }
  if ('lastSyncAt' in existingData) {
    const v = existingData.lastSyncAt;
    if (v === null || (typeof v === 'string' && v.length <= 40)) {
      preserved.lastSyncAt = v;
    }
  }

  return preserved;
}

async function repairOrCreateWorkspaceDoc(
  userId: string,
  settings: WorkspaceSettings,
  notifOverrides?: Record<string, unknown>
): Promise<void> {
  const ref = doc(db, 'users', userId);
  const snap = await getDocPreferServer(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      ownerId: userId,
      ...buildWorkspaceSettingsFields(settings),
      ...(notifOverrides || {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const existingData = snap.data() as Record<string, unknown>;
  const existingCreatedAt =
    existingData.createdAt instanceof Timestamp ? existingData.createdAt : serverTimestamp();
  const baseFields = buildWorkspaceSettingsFields(settings);
  const preservedExtras = preserveValidExistingExtras(existingData);
  const repairedNotifFields = notifOverrides
    ? notifOverrides
    : repairLegacyNotifFieldsFromExisting(existingData);
  const cleanDocPayload: Record<string, unknown> = {
    ...preservedExtras,
    ...baseFields,
    ...repairedNotifFields,
    ownerId: userId,
    createdAt: existingCreatedAt,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, cleanDocPayload);
  } catch {
    await updateDoc(ref, {
      ...preservedExtras,
      ...baseFields,
      ...repairedNotifFields,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function ensureWorkspaceDoc(
  userId: string,
  settings: WorkspaceSettings
): Promise<void> {
  if (ensuredWorkspaceUids.has(userId)) return;
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  try {
    const snap = await getDocPreferServer(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        ...buildWorkspaceSettingsFields(settings),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (needsWorkspaceSchemaRepair(snap.data() as Record<string, unknown>, userId)) {
      await repairOrCreateWorkspaceDoc(userId, settings);
    }
    ensuredWorkspaceUids.add(userId);
  } catch (err) {
    console.warn(`ensureWorkspaceDoc non-fatal at ${path}:`, err);
  }
}

export async function syncWorkspaceSettingsToCloud(
  userId: string,
  settings: WorkspaceSettings,
  changedKeys?: (keyof WorkspaceSettings)[]
): Promise<void> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  const fullFields = buildWorkspaceSettingsFields(settings);
  let updatePayload: Record<string, unknown>;
  if (changedKeys && changedKeys.length > 0) {
    updatePayload = {};
    for (const k of changedKeys) {
      const keyStr = String(k);
      if (Object.prototype.hasOwnProperty.call(fullFields, keyStr)) {
        updatePayload[keyStr] = fullFields[keyStr];
      }
    }
    if (Object.keys(updatePayload).length === 0) {
      return;
    }
  } else {
    updatePayload = fullFields;
  }

  try {
    await ensureWorkspaceDoc(userId, settings);
    await updateDoc(ref, {
      ...updatePayload,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isRetryableDocError(err)) {
      try {
        ensuredWorkspaceUids.delete(userId);
        await repairOrCreateWorkspaceDoc(userId, settings);
        ensuredWorkspaceUids.add(userId);
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncNotificationsToCloud(
  userId: string,
  settings: WorkspaceSettings,
  notifications: InAppNotification[],
  clearedAt: string | null,
  sentNotifications: Record<string, string>,
  activeSnoozes?: ActiveSnoozeItem[]
): Promise<void> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  const notifFields: Record<string, unknown> = {
    syncedNotifications: sanitizeInAppNotificationsForCloud(notifications),
    notificationsClearedAt: clearedAt ? clearedAt.slice(0, 40) : null,
    syncedSentNotifKeys: sanitizeSentNotifKeysForCloud(sentNotifications),
    ...(activeSnoozes !== undefined
      ? { activeSnoozes: sanitizeActiveSnoozesForCloud(activeSnoozes) }
      : {}),
  };
  const payload = {
    ...notifFields,
    updatedAt: serverTimestamp(),
  };
  try {
    await ensureWorkspaceDoc(userId, settings);
    await updateDoc(ref, payload);
  } catch (err) {
    if (isRetryableDocError(err)) {
      try {
        ensuredWorkspaceUids.delete(userId);
        await repairOrCreateWorkspaceDoc(userId, settings, notifFields);
        ensuredWorkspaceUids.add(userId);
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createTaskInCloud(userId: string, task: TaskItem): Promise<void> {
  const safeId = sanitizeId(task.id, 'tsk');
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'tasks', safeId), sanitizeTaskForCreate(task, userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTaskDetailsInCloud(userId: string, task: TaskItem): Promise<void> {
  const safeId = sanitizeId(task.id, 'tsk');
  const path = `users/${userId}/tasks/${safeId}`;
  const hasDeadline = Boolean(task.hasDeadline) && isValidDateStr(task.dueDate);
  const hasReminder = Boolean(task.hasReminder) && isValidDateStr(task.reminderDate);
  const hasSchedule = hasDeadline || hasReminder;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', safeId), {
      title: (task.title || 'Tanpa Judul').trim().slice(0, MAX_TITLE_LEN) || 'Tanpa Judul',
      description: (task.description || '').slice(0, MAX_DESC_LEN),
      category: (task.category || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum',
      subcategory: (task.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
      priority: task.priority || 'medium',
      hasDeadline,
      dueDate: hasDeadline && task.dueDate ? task.dueDate.slice(0, 20) : null,
      dueTime: hasDeadline && isValidTimeStr(task.dueTime) ? task.dueTime.slice(0, 10) : hasDeadline ? '09:00' : null,
      hasReminder,
      reminderDate: hasReminder && task.reminderDate ? task.reminderDate.slice(0, 20) : null,
      reminderTime:
        hasReminder && isValidTimeStr(task.reminderTime)
          ? task.reminderTime.slice(0, 10)
          : hasReminder
          ? '09:00'
          : null,
      tags: sanitizeTagList(task.tags),
      recurrence: hasSchedule ? task.recurrence || 'none' : 'none',
      customIntervalValue: Math.max(1, Math.min(3650, Math.round(task.customIntervalValue || 1))),
      customIntervalUnit: task.customIntervalUnit || 'days',
      autoRegenerate: hasSchedule ? Boolean(task.autoRegenerate) : false,
      resetSubtasksOnRepeat: task.resetSubtasksOnRepeat !== false,
      notifyOffsets: (task.notifyOffsets || []).slice(0, 20).map((s) => String(s).slice(0, 40)),
      customNotifs: (task.customNotifs || []).slice(0, 15).map((c) => ({
        value: Math.max(1, Math.min(3650, Math.round(c.value || 1))),
        unit: c.unit === 'hours' ? 'hours' : 'days',
      })),
      snoozeMinutes:
        typeof task.snoozeMinutes === 'number' && !Number.isNaN(task.snoozeMinutes) && task.snoozeMinutes > 0
          ? Math.max(1, Math.min(10080, Math.round(task.snoozeMinutes)))
          : null,
      subtasks: (task.subtasks || []).slice(0, MAX_SUBTASKS).map(sanitizeSubtaskForCloud),
      needsDetails: Boolean(task.needsDetails),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const { code, msg } = extractFirestoreErrorCode(err);
    if (code === 'not-found' || msg.includes('no document to update')) {
      try {
        await createTaskInCloud(userId, task);
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateTaskCycleOrCompleteInCloud(
  userId: string,
  task: TaskItem
): Promise<void> {
  const safeId = sanitizeId(task.id, 'tsk');
  const path = `users/${userId}/tasks/${safeId}`;
  const hasDeadline = Boolean(task.hasDeadline) && isValidDateStr(task.dueDate);
  const hasReminder = Boolean(task.hasReminder) && isValidDateStr(task.reminderDate);
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', safeId), {
      status: task.status === 'completed' ? 'completed' : 'active',
      completedAt: task.completedAt ? task.completedAt.slice(0, 40) : null,
      dueDate: hasDeadline && task.dueDate ? task.dueDate.slice(0, 20) : null,
      reminderDate: hasReminder && task.reminderDate ? task.reminderDate.slice(0, 20) : null,
      cycleCount: Math.max(1, Math.min(100000, Math.round(task.cycleCount || 1))),
      subtasks: (task.subtasks || []).slice(0, MAX_SUBTASKS).map(sanitizeSubtaskForCloud),
      needsDetails: Boolean(task.needsDetails),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    const { code, msg } = extractFirestoreErrorCode(err);
    if (code === 'not-found' || msg.includes('no document to update')) {
      try {
        await createTaskInCloud(userId, task);
        return;
      } catch (createErr) {
        handleFirestoreError(createErr, OperationType.UPDATE, path);
      }
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function reopenTaskInCloud(userId: string, taskId: string): Promise<void> {
  const safeId = sanitizeId(taskId, 'tsk');
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', safeId), {
      status: 'active',
      completedAt: null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateTaskCalendarLinkInCloud(
  userId: string,
  taskId: string,
  googleCalendarEventId: string,
  googleCalendarId: string,
  googleCalendarUpdatedAt?: string
): Promise<void> {
  const safeId = sanitizeId(taskId, 'tsk');
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', safeId), {
      googleCalendarEventId: googleCalendarEventId.slice(0, 256),
      googleCalendarId: googleCalendarId.slice(0, 256),
      googleCalendarUpdatedAt: (googleCalendarUpdatedAt || '').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTaskFromCloud(userId: string, taskId: string): Promise<void> {
  const safeId = sanitizeId(taskId, 'tsk');
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function moveTaskToTrashInCloud(
  userId: string,
  trashed: TrashedTaskItem
): Promise<void> {
  const safeId = sanitizeId(trashed.id, 'tsk');
  const trashPath = `users/${userId}/trashedTasks/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'trashedTasks', safeId), {
      ...sanitizeTaskForCreate(trashed, userId),
      deletedAt: (trashed.deletedAt || new Date().toISOString()).slice(0, 40),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, trashPath);
  }
  const taskPath = `users/${userId}/tasks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, taskPath);
  }
}

export async function restoreTaskFromTrashInCloud(
  userId: string,
  task: TaskItem
): Promise<void> {
  const safeId = sanitizeId(task.id, 'tsk');
  await createTaskInCloud(userId, task);
  const trashPath = `users/${userId}/trashedTasks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'trashedTasks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, trashPath);
  }
}

export async function deleteTrashedTaskFromCloud(userId: string, taskId: string): Promise<void> {
  const safeId = sanitizeId(taskId, 'tsk');
  const path = `users/${userId}/trashedTasks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'trashedTasks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function buildHistoryDocPayload(
  userId: string,
  safeId: string,
  item: CompletedHistoryItem
): Record<string, unknown> {
  return {
    id: safeId,
    ownerId: userId,
    taskId: sanitizeId(item.taskId, 'tsk'),
    title: (item.title || '').slice(0, MAX_TITLE_LEN) || 'Tugas',
    category: (item.category || 'Umum').slice(0, MAX_CATEGORY_LEN),
    subcategory: (item.subcategory || '').slice(0, MAX_CATEGORY_LEN),
    priority: item.priority || 'medium',
    hasDeadline: Boolean(item.hasDeadline),
    dueDate: item.dueDate ? item.dueDate.slice(0, 20) : null,
    dueTime: item.dueTime ? item.dueTime.slice(0, 10) : null,
    tags: sanitizeTagList(item.tags),
    recurrence: (item.recurrence || 'none').slice(0, 20),
    customIntervalValue: Math.max(1, Math.min(3650, Math.round(item.customIntervalValue || 1))),
    customIntervalUnit: (item.customIntervalUnit || 'days').slice(0, 20),
    cycleCount: Math.max(1, Math.min(100000, Math.round(item.cycleCount || 1))),
    subtasksSummary: (item.subtasksSummary || '0/0').slice(0, 40),
    subtasksSnapshot: (item.subtasksSnapshot || []).slice(0, MAX_SUBTASKS).map(sanitizeSubtaskForCloud),
    completedAt: item.completedAt.slice(0, 40),
    wasOnTime: Boolean(item.wasOnTime),
    createdAt: serverTimestamp(),
  };
}

const FIRESTORE_BATCH_CHUNK_SIZE = 400;

async function commitWriteOpsInBatches(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  fallbackPath: string
): Promise<void> {
  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_CHUNK_SIZE) {
    const chunk = ops.slice(i, i + FIRESTORE_BATCH_CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const apply of chunk) {
      apply(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, fallbackPath);
    }
  }
}

export async function addCompletedHistoryToCloud(
  userId: string,
  item: CompletedHistoryItem
): Promise<void> {
  const safeId = sanitizeId(item.id, 'hist');
  const path = `users/${userId}/completedHistory/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'completedHistory', safeId), buildHistoryDocPayload(userId, safeId, item));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCompletedHistoryFromCloud(
  userId: string,
  historyId: string
): Promise<void> {
  const safeId = sanitizeId(historyId, 'hist');
  const path = `users/${userId}/completedHistory/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'completedHistory', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addArchivedHistoryToCloud(
  userId: string,
  item: CompletedHistoryItem
): Promise<void> {
  const safeId = sanitizeId(item.id, 'hist');
  const path = `users/${userId}/archivedHistory/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'archivedHistory', safeId), buildHistoryDocPayload(userId, safeId, item));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteArchivedHistoryFromCloud(
  userId: string,
  historyId: string
): Promise<void> {
  const safeId = sanitizeId(historyId, 'hist');
  const path = `users/${userId}/archivedHistory/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'archivedHistory', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addActivityLogToCloud(
  userId: string,
  log: ActivityLogItem
): Promise<void> {
  const safeId = sanitizeId(log.id, 'log');
  const path = `users/${userId}/activityLogs/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'activityLogs', safeId), {
      id: safeId,
      ownerId: userId,
      timestamp: log.timestamp.slice(0, 40),
      action: (log.action || 'Aktivitas').slice(0, 80),
      description: (log.description || '').slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function registerPushDeviceInCloud(
  userId: string,
  deviceId: string,
  token: string,
  platform: string
): Promise<void> {
  const safeDeviceId = deviceId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'web_device';
  const path = `users/${userId}/pushDevices/${safeDeviceId}`;
  const ref = doc(db, 'users', userId, 'pushDevices', safeDeviceId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: safeDeviceId,
        ownerId: userId,
        token: token.slice(0, 512),
        platform: platform.slice(0, 40) || 'web',
        enabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        token: token.slice(0, 512),
        platform: platform.slice(0, 40) || 'web',
        enabled: true,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface MigrationResult {
  uploadedTasks: number;
  updatedTasks: number;
  uploadedTrash: number;
  uploadedHistory: number;
  uploadedArchive: number;
  skippedSampleCount: number;
  skippedCloudTrashCount: number;
  failedTaskIds: string[];
  failedTrashIds: string[];
  failedHistoryIds: string[];
  failedArchiveIds: string[];
  listFailed: boolean;
  pendingTasks: TaskItem[];
  pendingTrash: TrashedTaskItem[];
  pendingHistory: CompletedHistoryItem[];
  pendingArchive: CompletedHistoryItem[];
}

export async function migrateLocalDataToCloud(
  userId: string,
  localTasks: TaskItem[],
  localHistory: CompletedHistoryItem[],
  settings: WorkspaceSettings,
  deletedIds: Record<string, string> = {},
  localTrashedTasks: TrashedTaskItem[] = [],
  localArchivedHistory: CompletedHistoryItem[] = []
): Promise<MigrationResult> {
  const result: MigrationResult = {
    uploadedTasks: 0,
    updatedTasks: 0,
    uploadedTrash: 0,
    uploadedHistory: 0,
    uploadedArchive: 0,
    skippedSampleCount: 0,
    skippedCloudTrashCount: 0,
    failedTaskIds: [],
    failedTrashIds: [],
    failedHistoryIds: [],
    failedArchiveIds: [],
    listFailed: false,
    pendingTasks: [],
    pendingTrash: [],
    pendingHistory: [],
    pendingArchive: [],
  };

  await ensureWorkspaceDoc(userId, settings);

  const safeTasks = localTasks.filter(
    (t) => (!t.ownerId || t.ownerId === userId) && !deletedIds[t.id] && !deletedIds[sanitizeId(t.id, 'tsk')]
  );
  const safeTrash = localTrashedTasks.filter(
    (t) => (!t.ownerId || t.ownerId === userId) && !deletedIds[t.id] && !deletedIds[sanitizeId(t.id, 'tsk')]
  );
  const safeHistory = localHistory.filter(
    (h) => (!h.ownerId || h.ownerId === userId) && !deletedIds[h.id] && !deletedIds[sanitizeId(h.id, 'hist')]
  );
  const safeArchive = localArchivedHistory.filter(
    (a) => (!a.ownerId || a.ownerId === userId) && !deletedIds[a.id] && !deletedIds[sanitizeId(a.id, 'hist')]
  );

  const nowIso = new Date().toISOString();
  let cloudTasks: TaskItem[] = [];
  let cloudTrash: TrashedTaskItem[] = [];
  let tasksListed = false;
  let trashListed = false;

  if (safeTasks.length > 0 || safeTrash.length > 0) {
    try {
      const existingTasksSnap = await getDocsPreferServer(
        query(collection(db, 'users', userId, 'tasks'), where('ownerId', '==', userId))
      );
      cloudTasks = existingTasksSnap.docs.map((d) =>
        mapDocToTaskItem(d.id, d.data() as Record<string, unknown>, nowIso)
      );
      tasksListed = true;
    } catch (err) {
      result.listFailed = true;
      console.error('Gagal memuat daftar tugas cloud saat migrasi:', err);
    }

    try {
      const existingTrashSnap = await getDocsPreferServer(
        query(collection(db, 'users', userId, 'trashedTasks'), where('ownerId', '==', userId))
      );
      cloudTrash = existingTrashSnap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...mapDocToTaskItem(d.id, data, nowIso),
          deletedAt: typeof data.deletedAt === 'string' ? data.deletedAt : nowIso,
        };
      });
      trashListed = true;
    } catch (err) {
      result.listFailed = true;
      console.error('Gagal memuat daftar sampah cloud saat migrasi:', err);
    }
  }

  if (safeTasks.length > 0) {
    if (!tasksListed) {
      // Keep every local task pending so incoming snapshots never wipe un-uploaded work.
      result.pendingTasks = [...safeTasks];
    } else {
      const cloudTaskById = new Map(cloudTasks.map((t) => [sanitizeId(t.id, 'tsk'), t]));
      const plan = planTaskMigration({
        localTasks: safeTasks,
        cloudTasks,
        cloudTrashedTasks: trashListed ? cloudTrash : [],
        userId,
        deletedIds,
      });
      result.skippedSampleCount = plan.skippedSampleCount;
      result.skippedCloudTrashCount = plan.skippedCloudTrashCount;

      for (const t of plan.toCreate) {
        try {
          await createTaskInCloud(userId, t);
          result.uploadedTasks += 1;
        } catch (itemErr) {
          console.error(`Gagal migrasi task ${t.id}:`, itemErr);
          result.failedTaskIds.push(t.id);
          result.pendingTasks.push(t);
        }
      }

      for (const t of plan.toUpdate) {
        try {
          await updateTaskDetailsInCloud(userId, t);
          const existing = cloudTaskById.get(sanitizeId(t.id, 'tsk'));
          if (
            existing &&
            (existing.status !== t.status ||
              existing.cycleCount !== t.cycleCount ||
              (existing.completedAt || null) !== (t.completedAt || null))
          ) {
            await updateTaskCycleOrCompleteInCloud(userId, t);
          }
          result.updatedTasks += 1;
        } catch (itemErr) {
          console.error(`Gagal memperbarui konflik task ${t.id}:`, itemErr);
          result.failedTaskIds.push(t.id);
          result.pendingTasks.push(t);
        }
      }
    }
  }

  if (safeTrash.length > 0) {
    if (!tasksListed || !trashListed) {
      result.pendingTrash = safeTrash.slice(0, MAX_CLOUD_TRASH);
    } else {
      const trashToUpload = planTrashMigration({
        localTrash: safeTrash,
        cloudTasks,
        cloudTrash,
        userId,
        deletedIds,
        maxItems: MAX_CLOUD_TRASH,
      });
      for (const tr of trashToUpload) {
        const safeId = sanitizeId(tr.id, 'tsk');
        try {
          await setDoc(doc(db, 'users', userId, 'trashedTasks', safeId), {
            ...sanitizeTaskForCreate(tr, userId),
            deletedAt: (tr.deletedAt || nowIso).slice(0, 40),
          });
          result.uploadedTrash += 1;
        } catch (itemErr) {
          console.error(`Gagal migrasi sampah ${tr.id}:`, itemErr);
          result.failedTrashIds.push(tr.id);
          result.pendingTrash.push(tr);
        }
      }
    }
  }

  if (safeHistory.length > 0) {
    try {
      const existingHistSnap = await getDocsPreferServer(
        query(collection(db, 'users', userId, 'completedHistory'), where('ownerId', '==', userId))
      );
      const cloudHistory = existingHistSnap.docs.map((d) =>
        mapDocToHistoryItem(d.id, d.data() as Record<string, unknown>)
      );
      const histToUpload = planHistoryMigration({
        localHistory: safeHistory,
        cloudHistory,
        userId,
        deletedIds,
        maxItems: MAX_CLOUD_HISTORY,
      });
      for (const h of histToUpload) {
        try {
          await addCompletedHistoryToCloud(userId, h);
          result.uploadedHistory += 1;
        } catch (itemErr) {
          console.error(`Gagal migrasi riwayat ${h.id}:`, itemErr);
          result.failedHistoryIds.push(h.id);
          result.pendingHistory.push(h);
        }
      }
    } catch (err) {
      result.listFailed = true;
      result.pendingHistory = safeHistory.slice(0, MAX_CLOUD_HISTORY);
      console.error('Gagal memuat daftar riwayat cloud saat migrasi:', err);
    }
  }

  if (safeArchive.length > 0) {
    try {
      const existingArchiveSnap = await getDocsPreferServer(
        query(collection(db, 'users', userId, 'archivedHistory'), where('ownerId', '==', userId))
      );
      const cloudArchive = existingArchiveSnap.docs.map((d) =>
        mapDocToHistoryItem(d.id, d.data() as Record<string, unknown>)
      );
      const archiveToUpload = planHistoryMigration({
        localHistory: safeArchive,
        cloudHistory: cloudArchive,
        userId,
        deletedIds,
        maxItems: MAX_CLOUD_ARCHIVE,
      });
      for (const a of archiveToUpload) {
        try {
          await addArchivedHistoryToCloud(userId, a);
          result.uploadedArchive += 1;
        } catch (itemErr) {
          console.error(`Gagal migrasi arsip ${a.id}:`, itemErr);
          result.failedArchiveIds.push(a.id);
          result.pendingArchive.push(a);
        }
      }
    } catch (err) {
      result.listFailed = true;
      result.pendingArchive = safeArchive.slice(0, MAX_CLOUD_ARCHIVE);
      console.error('Gagal memuat daftar arsip cloud saat migrasi:', err);
    }
  }

  return result;
}

export async function syncRestoredWorkspaceToCloud(
  userId: string,
  restored: PersistedAppPayload,
  settings: WorkspaceSettings
): Promise<void> {
  await syncWorkspaceSettingsToCloud(userId, settings);

  // Upsert restored documents in chunks (<= 400 writes per batch) so large multi-year backups never lose items.
  const restoredTasks = (restored.tasks || []).slice(0, MAX_CLOUD_TASKS);
  const restoredTaskIds = new Set(restoredTasks.map((t) => sanitizeId(t.id, 'tsk')));
  const taskUpsertOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const t of restoredTasks) {
    const safeId = sanitizeId(t.id, 'tsk');
    const ref = doc(db, 'users', userId, 'tasks', safeId);
    const payload = sanitizeTaskForCreate(t, userId);
    taskUpsertOps.push((batch) => batch.set(ref, payload));
  }
  await commitWriteOpsInBatches(taskUpsertOps, `users/${userId}/tasks`);

  // Fetch existing immutable collections once so already-present IDs are skipped (allow update: if false).
  const existingTrashSnap = await getDocs(
    query(collection(db, 'users', userId, 'trashedTasks'), where('ownerId', '==', userId))
  );
  const existingTrashIds = new Set(existingTrashSnap.docs.map((d) => d.id));

  const restoredTrashList = (restored.trashedTasks || []).slice(0, MAX_CLOUD_TRASH);
  const restoredTrashIds = new Set(restoredTrashList.map((t) => sanitizeId(t.id, 'tsk')));
  const trashCreateOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const nowIso = new Date().toISOString();
  for (const tr of restoredTrashList) {
    const safeId = sanitizeId(tr.id, 'tsk');
    if (existingTrashIds.has(safeId)) continue;
    const ref = doc(db, 'users', userId, 'trashedTasks', safeId);
    const payload = {
      ...sanitizeTaskForCreate(tr, userId),
      deletedAt: (tr.deletedAt || nowIso).slice(0, 40),
    };
    trashCreateOps.push((batch) => batch.set(ref, payload));
  }
  await commitWriteOpsInBatches(trashCreateOps, `users/${userId}/trashedTasks`);

  const existingCompletedSnap = await getDocs(
    query(collection(db, 'users', userId, 'completedHistory'), where('ownerId', '==', userId))
  );
  const existingCompletedIds = new Set(existingCompletedSnap.docs.map((d) => d.id));
  const completedCreateOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const h of (restored.completedHistory || []).slice(0, MAX_CLOUD_HISTORY)) {
    const safeId = sanitizeId(h.id, 'hist');
    if (existingCompletedIds.has(safeId)) continue;
    const ref = doc(db, 'users', userId, 'completedHistory', safeId);
    const payload = buildHistoryDocPayload(userId, safeId, h);
    completedCreateOps.push((batch) => batch.set(ref, payload));
  }
  await commitWriteOpsInBatches(completedCreateOps, `users/${userId}/completedHistory`);

  const existingArchivedSnap = await getDocs(
    query(collection(db, 'users', userId, 'archivedHistory'), where('ownerId', '==', userId))
  );
  const existingArchivedIds = new Set(existingArchivedSnap.docs.map((d) => d.id));
  const archivedCreateOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const a of (restored.archivedHistory || []).slice(0, MAX_CLOUD_ARCHIVE)) {
    const safeId = sanitizeId(a.id, 'hist');
    if (existingArchivedIds.has(safeId)) continue;
    const ref = doc(db, 'users', userId, 'archivedHistory', safeId);
    const payload = buildHistoryDocPayload(userId, safeId, a);
    archivedCreateOps.push((batch) => batch.set(ref, payload));
  }
  await commitWriteOpsInBatches(archivedCreateOps, `users/${userId}/archivedHistory`);

  // Delete obsolete tasks & trashedTasks only after restored documents are safely written.
  const existingTasksSnap = await getDocs(
    query(collection(db, 'users', userId, 'tasks'), where('ownerId', '==', userId))
  );
  const taskDeleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const docSnap of existingTasksSnap.docs) {
    if (!restoredTaskIds.has(docSnap.id)) {
      taskDeleteOps.push((batch) => batch.delete(doc(db, 'users', userId, 'tasks', docSnap.id)));
    }
  }
  await commitWriteOpsInBatches(taskDeleteOps, `users/${userId}/tasks`);

  const trashDeleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const docSnap of existingTrashSnap.docs) {
    if (!restoredTrashIds.has(docSnap.id)) {
      trashDeleteOps.push((batch) => batch.delete(doc(db, 'users', userId, 'trashedTasks', docSnap.id)));
    }
  }
  await commitWriteOpsInBatches(trashDeleteOps, `users/${userId}/trashedTasks`);
}

export interface CloudListenersCallbacks {
  onWorkspaceUpdate: (partial: Partial<WorkspaceSettings>) => void;
  onNotificationsSync?: (data: {
    notifications: InAppNotification[];
    clearedAt: string | null;
    sentKeys: string[];
    activeSnoozes: ActiveSnoozeItem[];
    hasNotificationsField: boolean;
    hasSentKeysField: boolean;
    hasActiveSnoozesField: boolean;
  }) => void;
  onTasksUpdate: (tasks: TaskItem[]) => void;
  onTrashUpdate?: (trashed: TrashedTaskItem[]) => void;
  onHistoryUpdate: (history: CompletedHistoryItem[]) => void;
  onArchiveUpdate?: (archived: CompletedHistoryItem[]) => void;
  onLogsUpdate: (logs: ActivityLogItem[]) => void;
  onError: (err: unknown) => void;
}

function mapDocToTaskItem(id: string, d: Record<string, unknown>, nowIso: string): TaskItem {
  return {
    id,
    ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
    title: typeof d.title === 'string' ? d.title : '',
    description: typeof d.description === 'string' ? d.description : '',
    category: typeof d.category === 'string' ? d.category : 'Umum',
    subcategory: typeof d.subcategory === 'string' ? d.subcategory : '',
    priority: (d.priority as TaskItem['priority']) || 'medium',
    hasDeadline:
      d.hasDeadline === true || (d.hasDeadline === undefined && isValidDateStr(d.dueDate)),
    dueDate: typeof d.dueDate === 'string' ? d.dueDate : null,
    dueTime: typeof d.dueTime === 'string' ? d.dueTime : null,
    hasReminder: Boolean(d.hasReminder),
    reminderDate: typeof d.reminderDate === 'string' ? d.reminderDate : null,
    reminderTime: typeof d.reminderTime === 'string' ? d.reminderTime : null,
    tags: Array.isArray(d.tags) ? (d.tags as string[]) : [],
    recurrence: (d.recurrence as TaskItem['recurrence']) || 'none',
    customIntervalValue: typeof d.customIntervalValue === 'number' ? d.customIntervalValue : 1,
    customIntervalUnit: (d.customIntervalUnit as TaskItem['customIntervalUnit']) || 'days',
    autoRegenerate: Boolean(d.autoRegenerate),
    resetSubtasksOnRepeat: d.resetSubtasksOnRepeat !== false,
    notifyOffsets: Array.isArray(d.notifyOffsets) ? (d.notifyOffsets as string[]) : [],
    customNotifs: Array.isArray(d.customNotifs) ? (d.customNotifs as TaskItem['customNotifs']) : [],
    snoozeMinutes:
      typeof d.snoozeMinutes === 'number' && !Number.isNaN(d.snoozeMinutes) && d.snoozeMinutes > 0
        ? Math.max(1, Math.min(10080, Math.round(d.snoozeMinutes)))
        : null,
    subtasks: Array.isArray(d.subtasks) ? (d.subtasks as TaskItem['subtasks']) : [],
    status: d.status === 'completed' ? 'completed' : 'active',
    cycleCount: typeof d.cycleCount === 'number' ? d.cycleCount : 1,
    googleCalendarEventId:
      typeof d.googleCalendarEventId === 'string' && d.googleCalendarEventId
        ? d.googleCalendarEventId
        : undefined,
    googleCalendarId:
      typeof d.googleCalendarId === 'string' && d.googleCalendarId
        ? d.googleCalendarId
        : undefined,
    googleCalendarUpdatedAt:
      typeof d.googleCalendarUpdatedAt === 'string' && d.googleCalendarUpdatedAt
        ? d.googleCalendarUpdatedAt
        : undefined,
    needsDetails: Boolean(d.needsDetails),
    completedAt: typeof d.completedAt === 'string' ? d.completedAt : null,
    createdAt: fromFirestoreTime(d.createdAt, nowIso),
    updatedAt: fromFirestoreTime(d.updatedAt, nowIso),
  };
}

function mapDocToHistoryItem(id: string, d: Record<string, unknown>): CompletedHistoryItem {
  return {
    id,
    ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
    taskId: typeof d.taskId === 'string' ? d.taskId : '',
    title: typeof d.title === 'string' ? d.title : '',
    category: typeof d.category === 'string' ? d.category : 'Umum',
    subcategory: typeof d.subcategory === 'string' ? d.subcategory : '',
    priority: (d.priority as CompletedHistoryItem['priority']) || 'medium',
    hasDeadline: Boolean(d.hasDeadline),
    dueDate: typeof d.dueDate === 'string' ? d.dueDate : null,
    dueTime: typeof d.dueTime === 'string' ? d.dueTime : null,
    tags: Array.isArray(d.tags) ? (d.tags as string[]) : [],
    recurrence: typeof d.recurrence === 'string' ? d.recurrence : 'none',
    customIntervalValue: typeof d.customIntervalValue === 'number' ? d.customIntervalValue : 1,
    customIntervalUnit: typeof d.customIntervalUnit === 'string' ? d.customIntervalUnit : 'days',
    cycleCount: typeof d.cycleCount === 'number' ? d.cycleCount : 1,
    subtasksSummary: typeof d.subtasksSummary === 'string' ? d.subtasksSummary : '0/0',
    subtasksSnapshot: Array.isArray(d.subtasksSnapshot)
      ? (d.subtasksSnapshot as CompletedHistoryItem['subtasksSnapshot'])
      : [],
    completedAt: typeof d.completedAt === 'string' ? d.completedAt : new Date().toISOString(),
    wasOnTime: Boolean(d.wasOnTime),
  };
}

function mapWorkspaceDocToPartial(d: Record<string, unknown>): Partial<WorkspaceSettings> {
  return {
    theme: d.theme === 'dark' ? 'dark' : 'light',
    soundEnabled: d.soundEnabled !== false,
    pushEnabled: d.pushEnabled !== false,
    deadlineSnoozeMinutes:
      typeof d.deadlineSnoozeMinutes === 'number' ? d.deadlineSnoozeMinutes : undefined,
    reminderSnoozeMinutes:
      typeof d.reminderSnoozeMinutes === 'number' ? d.reminderSnoozeMinutes : undefined,
    quickAddDefaultTimeMode:
      typeof d.quickAddDefaultTimeMode === 'string' &&
      ['fixed', 'now', 'plus_1h', 'plus_2h', 'plus_3h', 'custom_offset'].includes(
        d.quickAddDefaultTimeMode
      )
        ? (d.quickAddDefaultTimeMode as QuickAddDefaultTimeMode)
        : undefined,
    quickAddDefaultTimeFixed:
      typeof d.quickAddDefaultTimeFixed === 'string' ? d.quickAddDefaultTimeFixed : undefined,
    quickAddDefaultTimeOffsetMinutes:
      typeof d.quickAddDefaultTimeOffsetMinutes === 'number'
        ? d.quickAddDefaultTimeOffsetMinutes
        : undefined,
    tasksCollapseQuickAdd:
      typeof d.tasksCollapseQuickAdd === 'boolean' ? d.tasksCollapseQuickAdd : undefined,
    tasksCollapseControls:
      typeof d.tasksCollapseControls === 'boolean' ? d.tasksCollapseControls : undefined,
    tasksCollapseFilters:
      typeof d.tasksCollapseFilters === 'boolean' ? d.tasksCollapseFilters : undefined,
    tasksCollapsePeriod:
      typeof d.tasksCollapsePeriod === 'boolean' ? d.tasksCollapsePeriod : undefined,
    tasksCollapseQuickPresets:
      typeof d.tasksCollapseQuickPresets === 'boolean' ? d.tasksCollapseQuickPresets : undefined,
    autoCheckApkUpdate:
      typeof d.autoCheckApkUpdate === 'boolean' ? d.autoCheckApkUpdate : undefined,
    githubUpdateRepo:
      typeof d.githubUpdateRepo === 'string' ? d.githubUpdateRepo : undefined,
    fcmEnabled: Boolean(d.fcmEnabled),
    fcmVapidKey: typeof d.fcmVapidKey === 'string' ? d.fcmVapidKey : undefined,
    categories: Array.isArray(d.categories) ? (d.categories as CategoryGroup[]) : undefined,
    managedTags: Array.isArray(d.managedTags)
      ? sanitizeManagedTagsForCloud(d.managedTags.filter((x): x is string => typeof x === 'string'))
      : undefined,
    notificationTemplates: Array.isArray(d.notificationTemplates)
      ? (d.notificationTemplates as NotificationTemplate[])
      : undefined,
    taskTemplates: Array.isArray(d.taskTemplates) ? (d.taskTemplates as TaskTemplate[]) : undefined,
    quickAddPresets: Array.isArray(d.quickAddPresets)
      ? (d.quickAddPresets as QuickPresetItem[])
      : undefined,
    selectedCalendarIds: Array.isArray(d.selectedCalendarIds)
      ? (d.selectedCalendarIds as string[])
      : undefined,
    targetCalendarId: typeof d.targetCalendarId === 'string' ? d.targetCalendarId : undefined,
    categoryCalendarMap:
      d.categoryCalendarMap && typeof d.categoryCalendarMap === 'object'
        ? (d.categoryCalendarMap as Record<string, string>)
        : undefined,
    twoWayCalendarSync: typeof d.twoWayCalendarSync === 'boolean' ? d.twoWayCalendarSync : undefined,
    autoArchiveDays: typeof d.autoArchiveDays === 'number' ? d.autoArchiveDays : undefined,
    defaultTaskDensity:
      d.defaultTaskDensity === 'compact' || d.defaultTaskDensity === 'normal'
        ? d.defaultTaskDensity
        : undefined,
    defaultTaskViewMode:
      d.defaultTaskViewMode === 'kanban' || d.defaultTaskViewMode === 'list'
        ? d.defaultTaskViewMode
        : undefined,
    floatingBarEnabled: typeof d.floatingBarEnabled === 'boolean' ? d.floatingBarEnabled : undefined,
    floatingBarActions: Array.isArray(d.floatingBarActions)
      ? (d.floatingBarActions as FloatingBarActionId[])
      : undefined,
    floatingBarQuickFilterIds: Array.isArray(d.floatingBarQuickFilterIds)
      ? (d.floatingBarQuickFilterIds.filter((x) => typeof x === 'string') as string[])
      : undefined,
    floatingBarShowLabels:
      typeof d.floatingBarShowLabels === 'boolean' ? d.floatingBarShowLabels : undefined,
    quickCategoryFilters: Array.isArray(d.quickCategoryFilters)
      ? (d.quickCategoryFilters as QuickCategoryFilterItem[])
      : undefined,
    autoSnapshotEnabled: typeof d.autoSnapshotEnabled === 'boolean' ? d.autoSnapshotEnabled : undefined,
    autoSnapshotIntervalMinutes:
      typeof d.autoSnapshotIntervalMinutes === 'number' ? d.autoSnapshotIntervalMinutes : undefined,
    pinnedHeaders: (d.pinnedHeaders as WorkspaceSettings['pinnedHeaders']) || undefined,
    lastSyncAt: new Date().toISOString(),
  };
}

export interface PulledCloudSnapshot {
  workspace: Partial<WorkspaceSettings> | null;
  notifications?: ReturnType<typeof mapCloudNotificationsPayload>;
  tasks: TaskItem[];
  trashedTasks: TrashedTaskItem[];
  completedHistory: CompletedHistoryItem[];
  archivedHistory: CompletedHistoryItem[];
  activityLogs: ActivityLogItem[];
}

function safeTimeMs(raw: string | undefined): number {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function mapSnapshotDocs(
  wsSnap: Awaited<ReturnType<typeof getDoc>>,
  tasksSnap: Awaited<ReturnType<typeof getDocs>>,
  trashSnap: Awaited<ReturnType<typeof getDocs>>,
  histSnap: Awaited<ReturnType<typeof getDocs>>,
  archiveSnap: Awaited<ReturnType<typeof getDocs>>,
  logsSnap: Awaited<ReturnType<typeof getDocs>>,
  nowIso: string
): PulledCloudSnapshot {
  const tasks: TaskItem[] = tasksSnap.docs
    .map((docSnap) => mapDocToTaskItem(docSnap.id, docSnap.data() as Record<string, unknown>, nowIso))
    .sort((a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt));

  const trashedTasks: TrashedTaskItem[] = trashSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      return {
        ...mapDocToTaskItem(docSnap.id, d, nowIso),
        deletedAt: typeof d.deletedAt === 'string' ? d.deletedAt : nowIso,
      };
    })
    .sort((a, b) => safeTimeMs(b.deletedAt) - safeTimeMs(a.deletedAt));

  const completedHistory: CompletedHistoryItem[] = histSnap.docs
    .map((docSnap) => mapDocToHistoryItem(docSnap.id, docSnap.data() as Record<string, unknown>))
    .sort((a, b) => safeTimeMs(b.completedAt) - safeTimeMs(a.completedAt));

  const archivedHistory: CompletedHistoryItem[] = archiveSnap.docs
    .map((docSnap) => mapDocToHistoryItem(docSnap.id, docSnap.data() as Record<string, unknown>))
    .sort((a, b) => safeTimeMs(b.completedAt) - safeTimeMs(a.completedAt));

  const activityLogs: ActivityLogItem[] = logsSnap.docs
    .map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      return {
        id: docSnap.id,
        ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
        timestamp: typeof d.timestamp === 'string' ? d.timestamp : nowIso,
        action: typeof d.action === 'string' ? d.action : 'Aktivitas',
        description: typeof d.description === 'string' ? d.description : '',
      };
    })
    .sort((a, b) => safeTimeMs(b.timestamp) - safeTimeMs(a.timestamp));

  const wsData = wsSnap.exists() ? (wsSnap.data() as Record<string, unknown>) : null;
  return {
    workspace: wsData ? mapWorkspaceDocToPartial(wsData) : null,
    notifications: wsData ? mapCloudNotificationsPayload(wsData) : undefined,
    tasks,
    trashedTasks,
    completedHistory,
    archivedHistory,
    activityLogs,
  };
}

export async function pullUserCloudSnapshot(userId: string): Promise<PulledCloudSnapshot> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Perangkat sedang offline. Periksa koneksi internet Anda.');
  }
  const nowIso = new Date().toISOString();
  const [wsSnap, tasksSnap, trashSnap, histSnap, archiveSnap, logsSnap] = await Promise.all([
    getDoc(doc(db, 'users', userId)),
    getDocs(
      query(
        collection(db, 'users', userId, 'tasks'),
        where('ownerId', '==', userId),
        limit(MAX_CLOUD_TASKS)
      )
    ),
    getDocs(
      query(
        collection(db, 'users', userId, 'trashedTasks'),
        where('ownerId', '==', userId),
        orderBy('deletedAt', 'desc'),
        limit(MAX_CLOUD_TRASH)
      )
    ),
    getDocs(
      query(
        collection(db, 'users', userId, 'completedHistory'),
        where('ownerId', '==', userId),
        orderBy('completedAt', 'desc'),
        limit(MAX_CLOUD_HISTORY)
      )
    ),
    getDocs(
      query(
        collection(db, 'users', userId, 'archivedHistory'),
        where('ownerId', '==', userId),
        orderBy('completedAt', 'desc'),
        limit(MAX_CLOUD_ARCHIVE)
      )
    ),
    getDocs(
      query(
        collection(db, 'users', userId, 'activityLogs'),
        where('ownerId', '==', userId),
        orderBy('timestamp', 'desc'),
        limit(MAX_CLOUD_LOGS)
      )
    ),
  ]);

  return mapSnapshotDocs(wsSnap, tasksSnap, trashSnap, histSnap, archiveSnap, logsSnap, nowIso);
}

export async function pullUserCloudSnapshotFromServer(
  userId: string,
  timeoutMs = 8500
): Promise<PulledCloudSnapshot> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Perangkat sedang offline. Periksa koneksi internet Anda.');
  }
  const nowIso = new Date().toISOString();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const snaps = await Promise.race([
      Promise.all([
        getDocFromServer(doc(db, 'users', userId)),
        getDocsFromServer(
          query(
            collection(db, 'users', userId, 'tasks'),
            where('ownerId', '==', userId),
            limit(MAX_CLOUD_TASKS)
          )
        ),
        getDocsFromServer(
          query(
            collection(db, 'users', userId, 'trashedTasks'),
            where('ownerId', '==', userId),
            orderBy('deletedAt', 'desc'),
            limit(MAX_CLOUD_TRASH)
          )
        ),
        getDocsFromServer(
          query(
            collection(db, 'users', userId, 'completedHistory'),
            where('ownerId', '==', userId),
            orderBy('completedAt', 'desc'),
            limit(MAX_CLOUD_HISTORY)
          )
        ),
        getDocsFromServer(
          query(
            collection(db, 'users', userId, 'archivedHistory'),
            where('ownerId', '==', userId),
            orderBy('completedAt', 'desc'),
            limit(MAX_CLOUD_ARCHIVE)
          )
        ),
        getDocsFromServer(
          query(
            collection(db, 'users', userId, 'activityLogs'),
            where('ownerId', '==', userId),
            orderBy('timestamp', 'desc'),
            limit(MAX_CLOUD_LOGS)
          )
        ),
      ]),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Batas waktu sinkronisasi server habis.')),
          timeoutMs
        );
      }),
    ]);

    return mapSnapshotDocs(
      snaps[0],
      snaps[1],
      snaps[2],
      snaps[3],
      snaps[4],
      snaps[5],
      nowIso
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function flushPendingCloudWrites(timeoutMs = 2500): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      waitForPendingWrites(db),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    // Non-fatal flush failure when connection is unstable
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function subscribeToUserCloudData(
  userId: string,
  callbacks: CloudListenersCallbacks
): () => void {
  const unsubs: Unsubscribe[] = [];

  const wsPath = `users/${userId}`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', userId),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        callbacks.onWorkspaceUpdate(mapWorkspaceDocToPartial(d));
        if (callbacks.onNotificationsSync) {
          callbacks.onNotificationsSync(mapCloudNotificationsPayload(d));
        }
      },
      (err) => {
        console.error(`Firestore listener error (${wsPath}):`, err);
        callbacks.onError(err);
      }
    )
  );

  const tasksPath = `users/${userId}/tasks`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', userId, 'tasks'),
        where('ownerId', '==', userId),
        limit(MAX_CLOUD_TASKS)
      ),
      (snap) => {
        const nowIso = new Date().toISOString();
        const tasks: TaskItem[] = snap.docs.map((docSnap) =>
          mapDocToTaskItem(docSnap.id, docSnap.data(), nowIso)
        );
        tasks.sort((a, b) => safeTimeMs(b.createdAt) - safeTimeMs(a.createdAt));
        callbacks.onTasksUpdate(tasks);
      },
      (err) => {
        console.error(`Firestore listener error (${tasksPath}):`, err);
        callbacks.onError(err);
      }
    )
  );

  if (callbacks.onTrashUpdate) {
    const trashPath = `users/${userId}/trashedTasks`;
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'users', userId, 'trashedTasks'),
          where('ownerId', '==', userId),
          orderBy('deletedAt', 'desc'),
          limit(MAX_CLOUD_TRASH)
        ),
        (snap) => {
          const nowIso = new Date().toISOString();
          const trashed: TrashedTaskItem[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              ...mapDocToTaskItem(docSnap.id, d, nowIso),
              deletedAt: typeof d.deletedAt === 'string' ? d.deletedAt : nowIso,
            };
          });
          trashed.sort((a, b) => safeTimeMs(b.deletedAt) - safeTimeMs(a.deletedAt));
          callbacks.onTrashUpdate?.(trashed);
        },
        (err) => {
          console.error(`Firestore listener error (${trashPath}):`, err);
          callbacks.onError(err);
        }
      )
    );
  }

  const histPath = `users/${userId}/completedHistory`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', userId, 'completedHistory'),
        where('ownerId', '==', userId),
        orderBy('completedAt', 'desc'),
        limit(MAX_CLOUD_HISTORY)
      ),
      (snap) => {
        const items: CompletedHistoryItem[] = snap.docs
          .map((docSnap) => mapDocToHistoryItem(docSnap.id, docSnap.data()))
          .sort((a, b) => safeTimeMs(b.completedAt) - safeTimeMs(a.completedAt));
        callbacks.onHistoryUpdate(items);
      },
      (err) => {
        console.error(`Firestore listener error (${histPath}):`, err);
        callbacks.onError(err);
      }
    )
  );

  if (callbacks.onArchiveUpdate) {
    const archivePath = `users/${userId}/archivedHistory`;
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'users', userId, 'archivedHistory'),
          where('ownerId', '==', userId),
          orderBy('completedAt', 'desc'),
          limit(MAX_CLOUD_ARCHIVE)
        ),
        (snap) => {
          const items: CompletedHistoryItem[] = snap.docs
            .map((docSnap) => mapDocToHistoryItem(docSnap.id, docSnap.data()))
            .sort((a, b) => safeTimeMs(b.completedAt) - safeTimeMs(a.completedAt));
          callbacks.onArchiveUpdate?.(items);
        },
        (err) => {
          console.error(`Firestore listener error (${archivePath}):`, err);
          callbacks.onError(err);
        }
      )
    );
  }

  const logsPath = `users/${userId}/activityLogs`;
  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', userId, 'activityLogs'),
        where('ownerId', '==', userId),
        orderBy('timestamp', 'desc'),
        limit(MAX_CLOUD_LOGS)
      ),
      (snap) => {
        const nowIso = new Date().toISOString();
        const logs: ActivityLogItem[] = snap.docs
          .map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              ownerId: typeof d.ownerId === 'string' ? d.ownerId : undefined,
              timestamp: typeof d.timestamp === 'string' ? d.timestamp : nowIso,
              action: typeof d.action === 'string' ? d.action : 'Aktivitas',
              description: typeof d.description === 'string' ? d.description : '',
            };
          })
          .sort((a, b) => safeTimeMs(b.timestamp) - safeTimeMs(a.timestamp));
        callbacks.onLogsUpdate(logs);
      },
      (err) => {
        console.error(`Firestore listener error (${logsPath}):`, err);
        callbacks.onError(err);
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}
