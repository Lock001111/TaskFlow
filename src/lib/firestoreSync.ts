import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  MAX_CATEGORY_LEN,
  MAX_DESC_LEN,
  MAX_SUBTASKS,
  MAX_TITLE_LEN,
  type ActivityLogItem,
  type CompletedHistoryItem,
  type TaskItem,
  type TrashedTaskItem,
  type WorkspaceSettings,
} from '../types/taskflow';
import { db, handleFirestoreError, OperationType } from './firebase';

import { sanitizeTagList } from './utils';

function sanitizeTaskForCreate(task: TaskItem, userId: string) {
  const hasSchedule = Boolean(task.hasDeadline) || Boolean(task.hasReminder);
  return {
    id: task.id.slice(0, 128),
    ownerId: userId,
    title: (task.title || 'Tanpa Judul').trim().slice(0, MAX_TITLE_LEN) || 'Tanpa Judul',
    description: (task.description || '').slice(0, MAX_DESC_LEN),
    category: (task.category || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum',
    subcategory: (task.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
    priority: task.priority || 'medium',
    hasDeadline: Boolean(task.hasDeadline),
    dueDate: task.hasDeadline && task.dueDate ? task.dueDate.slice(0, 20) : null,
    dueTime: task.hasDeadline && task.dueTime ? task.dueTime.slice(0, 10) : null,
    hasReminder: Boolean(task.hasReminder),
    reminderDate: task.hasReminder && task.reminderDate ? task.reminderDate.slice(0, 20) : null,
    reminderTime: task.hasReminder && task.reminderTime ? task.reminderTime.slice(0, 10) : null,
    tags: sanitizeTagList(task.tags),
    recurrence: hasSchedule ? task.recurrence || 'none' : 'none',
    customIntervalValue: Math.max(1, Math.min(3650, Math.round(task.customIntervalValue || 1))),
    customIntervalUnit: task.customIntervalUnit || 'days',
    autoRegenerate: hasSchedule ? Boolean(task.autoRegenerate) : false,
    resetSubtasksOnRepeat: task.resetSubtasksOnRepeat !== false,
    notifyOffsets: (task.notifyOffsets || []).slice(0, 20).map((s) => String(s).slice(0, 40)),
    customNotifs: (task.customNotifs || []).slice(0, 15).map((c) => ({
      value: Math.max(1, Math.round(c.value || 1)),
      unit: c.unit === 'hours' ? 'hours' : 'days',
    })),
    subtasks: (task.subtasks || []).slice(0, MAX_SUBTASKS).map((s) => ({
      id: String(s.id).slice(0, 128),
      title: String(s.title || '').slice(0, 300),
      done: Boolean(s.done),
      completedAt: s.completedAt || null,
    })),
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

function fromFirestoreTime(val: unknown, fallbackIso: string): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return fallbackIso;
}

export async function ensureWorkspaceDoc(
  userId: string,
  settings: WorkspaceSettings
): Promise<void> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        theme: settings.theme === 'dark' ? 'dark' : 'light',
        soundEnabled: settings.soundEnabled !== false,
        pushEnabled: settings.pushEnabled !== false,
        fcmEnabled: Boolean(settings.fcmEnabled),
        fcmVapidKey: (settings.fcmVapidKey || '').slice(0, 256),
        categories: (settings.categories || []).slice(0, 50),
        notificationTemplates: (settings.notificationTemplates || []).slice(0, 40),
        taskTemplates: (settings.taskTemplates || []).slice(0, 30),
        quickAddPresets: (settings.quickAddPresets || []).slice(0, 40),
        selectedCalendarIds: (settings.selectedCalendarIds || ['primary']).slice(0, 30),
        targetCalendarId: (settings.targetCalendarId || 'primary').slice(0, 256),
        categoryCalendarMap: sanitizeCategoryCalendarMap(settings.categoryCalendarMap),
        twoWayCalendarSync: settings.twoWayCalendarSync !== false,
        autoArchiveDays: Math.max(0, Math.min(3650, Math.round(settings.autoArchiveDays ?? 180))),
        defaultTaskDensity: settings.defaultTaskDensity === 'compact' ? 'compact' : 'normal',
        defaultTaskViewMode: settings.defaultTaskViewMode === 'kanban' ? 'kanban' : 'list',
        pinnedHeaders: settings.pinnedHeaders || {
          myday: false,
          tasks: false,
          calendar: false,
          history: false,
          settings: false,
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncWorkspaceSettingsToCloud(
  userId: string,
  settings: WorkspaceSettings
): Promise<void> {
  const path = `users/${userId}`;
  const ref = doc(db, 'users', userId);
  try {
    await ensureWorkspaceDoc(userId, settings);
    await updateDoc(ref, {
      theme: settings.theme === 'dark' ? 'dark' : 'light',
      soundEnabled: settings.soundEnabled !== false,
      pushEnabled: settings.pushEnabled !== false,
      fcmEnabled: Boolean(settings.fcmEnabled),
      fcmVapidKey: (settings.fcmVapidKey || '').slice(0, 256),
      categories: (settings.categories || []).slice(0, 50),
      notificationTemplates: (settings.notificationTemplates || []).slice(0, 40),
      taskTemplates: (settings.taskTemplates || []).slice(0, 30),
      quickAddPresets: (settings.quickAddPresets || []).slice(0, 40),
      selectedCalendarIds: (settings.selectedCalendarIds || ['primary']).slice(0, 30),
      targetCalendarId: (settings.targetCalendarId || 'primary').slice(0, 256),
      categoryCalendarMap: sanitizeCategoryCalendarMap(settings.categoryCalendarMap),
      twoWayCalendarSync: settings.twoWayCalendarSync !== false,
      autoArchiveDays: Math.max(0, Math.min(3650, Math.round(settings.autoArchiveDays ?? 180))),
      defaultTaskDensity: settings.defaultTaskDensity === 'compact' ? 'compact' : 'normal',
      defaultTaskViewMode: settings.defaultTaskViewMode === 'kanban' ? 'kanban' : 'list',
      pinnedHeaders: settings.pinnedHeaders || {
        myday: false,
        tasks: false,
        calendar: false,
        history: false,
        settings: false,
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createTaskInCloud(userId: string, task: TaskItem): Promise<void> {
  const path = `users/${userId}/tasks/${task.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'tasks', task.id), sanitizeTaskForCreate(task, userId));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTaskDetailsInCloud(userId: string, task: TaskItem): Promise<void> {
  const path = `users/${userId}/tasks/${task.id}`;
  const hasSchedule = Boolean(task.hasDeadline) || Boolean(task.hasReminder);
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', task.id), {
      title: (task.title || 'Tanpa Judul').trim().slice(0, MAX_TITLE_LEN) || 'Tanpa Judul',
      description: (task.description || '').slice(0, MAX_DESC_LEN),
      category: (task.category || 'Umum').trim().slice(0, MAX_CATEGORY_LEN) || 'Umum',
      subcategory: (task.subcategory || '').trim().slice(0, MAX_CATEGORY_LEN),
      priority: task.priority || 'medium',
      hasDeadline: Boolean(task.hasDeadline),
      dueDate: task.hasDeadline && task.dueDate ? task.dueDate.slice(0, 20) : null,
      dueTime: task.hasDeadline && task.dueTime ? task.dueTime.slice(0, 10) : null,
      hasReminder: Boolean(task.hasReminder),
      reminderDate: task.hasReminder && task.reminderDate ? task.reminderDate.slice(0, 20) : null,
      reminderTime: task.hasReminder && task.reminderTime ? task.reminderTime.slice(0, 10) : null,
      tags: sanitizeTagList(task.tags),
      recurrence: hasSchedule ? task.recurrence || 'none' : 'none',
      customIntervalValue: Math.max(1, Math.min(3650, Math.round(task.customIntervalValue || 1))),
      customIntervalUnit: task.customIntervalUnit || 'days',
      autoRegenerate: hasSchedule ? Boolean(task.autoRegenerate) : false,
      resetSubtasksOnRepeat: task.resetSubtasksOnRepeat !== false,
      notifyOffsets: (task.notifyOffsets || []).slice(0, 20).map((s) => String(s).slice(0, 40)),
      customNotifs: (task.customNotifs || []).slice(0, 15).map((c) => ({
        value: Math.max(1, Math.round(c.value || 1)),
        unit: c.unit === 'hours' ? 'hours' : 'days',
      })),
      subtasks: (task.subtasks || []).slice(0, MAX_SUBTASKS).map((s) => ({
        id: String(s.id).slice(0, 128),
        title: String(s.title || '').slice(0, 300),
        done: Boolean(s.done),
        completedAt: s.completedAt || null,
      })),
      needsDetails: Boolean(task.needsDetails),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateTaskCycleOrCompleteInCloud(
  userId: string,
  task: TaskItem
): Promise<void> {
  const path = `users/${userId}/tasks/${task.id}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', task.id), {
      status: task.status === 'completed' ? 'completed' : 'active',
      completedAt: task.completedAt ? task.completedAt.slice(0, 40) : null,
      dueDate: task.hasDeadline && task.dueDate ? task.dueDate.slice(0, 20) : null,
      reminderDate: task.hasReminder && task.reminderDate ? task.reminderDate.slice(0, 20) : null,
      cycleCount: Math.max(1, Math.min(100000, Math.round(task.cycleCount || 1))),
      subtasks: (task.subtasks || []).slice(0, MAX_SUBTASKS).map((s) => ({
        id: String(s.id).slice(0, 128),
        title: String(s.title || '').slice(0, 300),
        done: Boolean(s.done),
        completedAt: s.completedAt || null,
      })),
      needsDetails: Boolean(task.needsDetails),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function reopenTaskInCloud(userId: string, taskId: string): Promise<void> {
  const path = `users/${userId}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', taskId), {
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
  const path = `users/${userId}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', taskId), {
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
  const path = `users/${userId}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function moveTaskToTrashInCloud(
  userId: string,
  trashed: TrashedTaskItem
): Promise<void> {
  const trashPath = `users/${userId}/trashedTasks/${trashed.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'trashedTasks', trashed.id), {
      ...sanitizeTaskForCreate(trashed, userId),
      deletedAt: (trashed.deletedAt || new Date().toISOString()).slice(0, 40),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, trashPath);
  }
  const taskPath = `users/${userId}/tasks/${trashed.id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', trashed.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, taskPath);
  }
}

export async function restoreTaskFromTrashInCloud(
  userId: string,
  task: TaskItem
): Promise<void> {
  await createTaskInCloud(userId, task);
  const trashPath = `users/${userId}/trashedTasks/${task.id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'trashedTasks', task.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, trashPath);
  }
}

export async function deleteTrashedTaskFromCloud(userId: string, taskId: string): Promise<void> {
  const path = `users/${userId}/trashedTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'trashedTasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addCompletedHistoryToCloud(
  userId: string,
  item: CompletedHistoryItem
): Promise<void> {
  const path = `users/${userId}/completedHistory/${item.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'completedHistory', item.id), {
      id: item.id.slice(0, 128),
      ownerId: userId,
      taskId: item.taskId.slice(0, 128),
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
      subtasksSnapshot: (item.subtasksSnapshot || []).slice(0, MAX_SUBTASKS),
      completedAt: item.completedAt.slice(0, 40),
      wasOnTime: Boolean(item.wasOnTime),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCompletedHistoryFromCloud(
  userId: string,
  historyId: string
): Promise<void> {
  const path = `users/${userId}/completedHistory/${historyId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'completedHistory', historyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addArchivedHistoryToCloud(
  userId: string,
  item: CompletedHistoryItem
): Promise<void> {
  const path = `users/${userId}/archivedHistory/${item.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'archivedHistory', item.id), {
      id: item.id.slice(0, 128),
      ownerId: userId,
      taskId: item.taskId.slice(0, 128),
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
      subtasksSnapshot: (item.subtasksSnapshot || []).slice(0, MAX_SUBTASKS),
      completedAt: item.completedAt.slice(0, 40),
      wasOnTime: Boolean(item.wasOnTime),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteArchivedHistoryFromCloud(
  userId: string,
  historyId: string
): Promise<void> {
  const path = `users/${userId}/archivedHistory/${historyId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'archivedHistory', historyId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addActivityLogToCloud(
  userId: string,
  log: ActivityLogItem
): Promise<void> {
  const path = `users/${userId}/activityLogs/${log.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'activityLogs', log.id), {
      id: log.id.slice(0, 128),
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

export async function migrateLocalDataToCloud(
  userId: string,
  localTasks: TaskItem[],
  localHistory: CompletedHistoryItem[],
  settings: WorkspaceSettings
): Promise<void> {
  await ensureWorkspaceDoc(userId, settings);
  const tasksPath = `users/${userId}/tasks`;
  try {
    const existingTasksSnap = await getDocs(
      query(collection(db, 'users', userId, 'tasks'), where('ownerId', '==', userId))
    );
    const existingIds = new Set(existingTasksSnap.docs.map((d) => d.id));
    for (const t of localTasks) {
      if (!existingIds.has(t.id)) {
        await createTaskInCloud(userId, t);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, tasksPath);
  }

  const histPath = `users/${userId}/completedHistory`;
  try {
    const existingHistSnap = await getDocs(
      query(collection(db, 'users', userId, 'completedHistory'), where('ownerId', '==', userId))
    );
    const existingHistIds = new Set(existingHistSnap.docs.map((d) => d.id));
    for (const h of localHistory.slice(0, 50)) {
      if (!existingHistIds.has(h.id)) {
        await addCompletedHistoryToCloud(userId, h);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, histPath);
  }
}

export interface CloudListenersCallbacks {
  onWorkspaceUpdate: (partial: Partial<WorkspaceSettings>) => void;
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
    hasDeadline: d.hasDeadline !== false,
    dueDate: typeof d.dueDate === 'string' ? d.dueDate : null,
    dueTime: typeof d.dueTime === 'string' ? d.dueTime : null,
    hasReminder: Boolean(d.hasReminder),
    reminderDate: typeof d.reminderDate === 'string' ? d.reminderDate : null,
    reminderTime: typeof d.reminderTime === 'string' ? d.reminderTime : null,
    tags: Array.isArray(d.tags) ? (d.tags as string[]) : [],
    recurrence: (d.recurrence as TaskItem['recurrence']) || 'none',
    customIntervalValue: typeof d.customIntervalValue === 'number' ? d.customIntervalValue : 1,
    customIntervalUnit: (d.customIntervalUnit as TaskItem['customIntervalUnit']) || 'days',
    autoRegenerate: d.autoRegenerate !== false,
    resetSubtasksOnRepeat: d.resetSubtasksOnRepeat !== false,
    notifyOffsets: Array.isArray(d.notifyOffsets) ? (d.notifyOffsets as string[]) : [],
    customNotifs: Array.isArray(d.customNotifs) ? (d.customNotifs as TaskItem['customNotifs']) : [],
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
        callbacks.onWorkspaceUpdate({
          theme: d.theme === 'dark' ? 'dark' : 'light',
          soundEnabled: d.soundEnabled !== false,
          pushEnabled: d.pushEnabled !== false,
          fcmEnabled: Boolean(d.fcmEnabled),
          fcmVapidKey: typeof d.fcmVapidKey === 'string' ? d.fcmVapidKey : undefined,
          categories: Array.isArray(d.categories) ? d.categories : undefined,
          notificationTemplates: Array.isArray(d.notificationTemplates)
            ? d.notificationTemplates
            : undefined,
          taskTemplates: Array.isArray(d.taskTemplates) ? d.taskTemplates : undefined,
          quickAddPresets: Array.isArray(d.quickAddPresets) ? d.quickAddPresets : undefined,
          selectedCalendarIds: Array.isArray(d.selectedCalendarIds)
            ? d.selectedCalendarIds
            : undefined,
          targetCalendarId: typeof d.targetCalendarId === 'string' ? d.targetCalendarId : undefined,
          categoryCalendarMap:
            d.categoryCalendarMap && typeof d.categoryCalendarMap === 'object'
              ? (d.categoryCalendarMap as Record<string, string>)
              : undefined,
          twoWayCalendarSync:
            typeof d.twoWayCalendarSync === 'boolean' ? d.twoWayCalendarSync : undefined,
          autoArchiveDays:
            typeof d.autoArchiveDays === 'number' ? d.autoArchiveDays : undefined,
          defaultTaskDensity:
            d.defaultTaskDensity === 'compact' || d.defaultTaskDensity === 'normal'
              ? d.defaultTaskDensity
              : undefined,
          defaultTaskViewMode:
            d.defaultTaskViewMode === 'kanban' || d.defaultTaskViewMode === 'list'
              ? d.defaultTaskViewMode
              : undefined,
          pinnedHeaders: d.pinnedHeaders || undefined,
          lastSyncAt: new Date().toISOString(),
        });
      },
      (err) => {
        callbacks.onError(err);
        handleFirestoreError(err, OperationType.GET, wsPath);
      }
    )
  );

  const tasksPath = `users/${userId}/tasks`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', userId, 'tasks'), where('ownerId', '==', userId)),
      (snap) => {
        const nowIso = new Date().toISOString();
        const tasks: TaskItem[] = snap.docs.map((docSnap) =>
          mapDocToTaskItem(docSnap.id, docSnap.data(), nowIso)
        );
        tasks.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        callbacks.onTasksUpdate(tasks);
      },
      (err) => {
        callbacks.onError(err);
        handleFirestoreError(err, OperationType.LIST, tasksPath);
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
          limit(250)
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
          trashed.sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime());
          callbacks.onTrashUpdate?.(trashed);
        },
        (err) => {
          callbacks.onError(err);
          handleFirestoreError(err, OperationType.LIST, trashPath);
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
        orderBy('createdAt', 'desc'),
        limit(500)
      ),
      (snap) => {
        const items: CompletedHistoryItem[] = snap.docs.map((docSnap) =>
          mapDocToHistoryItem(docSnap.id, docSnap.data())
        );
        callbacks.onHistoryUpdate(items);
      },
      (err) => {
        callbacks.onError(err);
        handleFirestoreError(err, OperationType.LIST, histPath);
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
          orderBy('createdAt', 'desc'),
          limit(500)
        ),
        (snap) => {
          const items: CompletedHistoryItem[] = snap.docs.map((docSnap) =>
            mapDocToHistoryItem(docSnap.id, docSnap.data())
          );
          callbacks.onArchiveUpdate?.(items);
        },
        (err) => {
          callbacks.onError(err);
          handleFirestoreError(err, OperationType.LIST, archivePath);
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
        orderBy('createdAt', 'desc'),
        limit(300)
      ),
      (snap) => {
        const logs: ActivityLogItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            ownerId: d.ownerId,
            timestamp: d.timestamp,
            action: d.action,
            description: d.description,
          };
        });
        callbacks.onLogsUpdate(logs);
      },
      (err) => {
        callbacks.onError(err);
        handleFirestoreError(err, OperationType.LIST, logsPath);
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}
