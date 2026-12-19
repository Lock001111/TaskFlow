import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from '@capacitor/local-notifications';
import { getMessaging, getToken, isSupported as isMessagingSupported, onMessage } from 'firebase/messaging';
import type {
  ActiveSnoozeItem,
  CategoryGroup,
  InAppNotification,
  NotificationTemplate,
  TaskItem,
} from '../types/taskflow';
import { isTauriDesktopRuntime, sendDesktopNotification } from './desktopBridge';
import { app } from './firebase';
import {
  formatDisplayDate,
  formatSnoozeLabel,
  getTaskScheduleInfo,
  getTaskTriggerList,
  parseDueTimestamp,
  playChime,
  resolveTaskSnoozeMinutes,
  uid,
} from './utils';

const DEADLINE_URGENT_CHANNEL_ID = 'taskflow-deadline-urgent-v2';
const DEADLINE_CHANNEL_ID = 'taskflow-deadline-v2';
const REMINDER_CHANNEL_ID = 'taskflow-reminder-v2';
const DEADLINE_ACTION_TYPE_ID = 'TASKFLOW_DEADLINE_ACTIONS';
const REMINDER_ACTION_TYPE_ID = 'TASKFLOW_REMINDER_ACTIONS';
const MAX_NATIVE_SCHEDULED_ALARMS = 60;

let nativeChannelsInitialized = false;
let registeredActionSignature = '';
let lastScheduledSignature = '';

function getActionTypeIdForSnooze(kind: 'deadline' | 'reminder', snoozeMinutes: number): string {
  const safe = Math.max(1, Math.min(10080, Math.round(Number(snoozeMinutes) || 15)));
  return kind === 'reminder' ? `TASKFLOW_REM_${safe}` : `TASKFLOW_DL_${safe}`;
}

async function scheduleNativeNotificationsWithFallback(
  notifications: LocalNotificationSchema[]
): Promise<void> {
  if (notifications.length === 0) return;
  try {
    await LocalNotifications.schedule({ notifications });
  } catch {
    const relaxed = notifications.map((n) => ({
      ...n,
      schedule: n.schedule ? { ...n.schedule, allowWhileIdle: false } : undefined,
    }));
    await LocalNotifications.schedule({ notifications: relaxed });
  }
}

export function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return Capacitor.isNativePlatform();
}

export function hashTagToNotificationId(tag: string): number {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = ((hash << 5) - hash + tag.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 2147480000;
  return positive + 1000;
}

export async function refreshNativeNotificationActionTypes(
  deadlineSnoozeMinutes = 15,
  reminderSnoozeMinutes = 60,
  extraSpecs: { kind: 'deadline' | 'reminder'; minutes: number }[] = []
): Promise<void> {
  if (!isCapacitorNativeRuntime()) return;
  const safeDeadline = Math.max(1, Math.min(10080, Math.round(Number(deadlineSnoozeMinutes) || 15)));
  const safeReminder = Math.max(1, Math.min(10080, Math.round(Number(reminderSnoozeMinutes) || 60)));

  const typesMap = new Map<
    string,
    { id: string; actions: { id: string; title: string }[] }
  >();
  typesMap.set(DEADLINE_ACTION_TYPE_ID, {
    id: DEADLINE_ACTION_TYPE_ID,
    actions: [
      { id: 'complete', title: 'Tandai Selesai' },
      { id: 'snooze', title: `Tunda ${formatSnoozeLabel(safeDeadline)}` },
    ],
  });
  typesMap.set(REMINDER_ACTION_TYPE_ID, {
    id: REMINDER_ACTION_TYPE_ID,
    actions: [
      { id: 'complete', title: 'Tandai Selesai' },
      { id: 'snooze', title: `Tunda ${formatSnoozeLabel(safeReminder)}` },
    ],
  });

  const addDynamic = (kind: 'deadline' | 'reminder', mins: number) => {
    const safe = Math.max(1, Math.min(10080, Math.round(Number(mins) || 15)));
    const id = getActionTypeIdForSnooze(kind, safe);
    if (!typesMap.has(id)) {
      typesMap.set(id, {
        id,
        actions: [
          { id: 'complete', title: 'Tandai Selesai' },
          { id: 'snooze', title: `Tunda ${formatSnoozeLabel(safe)}` },
        ],
      });
    }
  };

  addDynamic('deadline', safeDeadline);
  addDynamic('reminder', safeReminder);
  extraSpecs.forEach((s) => addDynamic(s.kind, s.minutes));

  const nextSignature = Array.from(typesMap.keys()).sort().join('|') + `@${safeDeadline}:${safeReminder}`;
  if (registeredActionSignature === nextSignature) {
    return;
  }
  try {
    await LocalNotifications.registerActionTypes({
      types: Array.from(typesMap.values()),
    });
    registeredActionSignature = nextSignature;
  } catch {
    // Ignore registration errors
  }
}

export async function initNativeNotificationChannelsAndActions(
  deadlineSnoozeMinutes = 15,
  reminderSnoozeMinutes = 60,
  extraSpecs: { kind: 'deadline' | 'reminder'; minutes: number }[] = []
): Promise<void> {
  if (!isCapacitorNativeRuntime()) return;
  if (!nativeChannelsInitialized) {
    nativeChannelsInitialized = true;
    try {
      await LocalNotifications.createChannel({
        id: DEADLINE_URGENT_CHANNEL_ID,
        name: 'Deadline Mendesak',
        description: 'Pengingat tugas deadline prioritas tinggi, mendesak, dan hari-H',
        importance: 5,
        visibility: 1,
        vibration: true,
        sound: 'sound_deadline.wav',
      });
      await LocalNotifications.createChannel({
        id: DEADLINE_CHANNEL_ID,
        name: 'Jadwal Deadline',
        description: 'Pengingat tugas yang memiliki tanggal deadline',
        importance: 4,
        visibility: 1,
        vibration: true,
        sound: 'sound_deadline.wav',
      });
      await LocalNotifications.createChannel({
        id: REMINDER_CHANNEL_ID,
        name: 'Pengingat (Reminder)',
        description: 'Pengingat lembut untuk tugas bertipe Reminder',
        importance: 4,
        visibility: 1,
        vibration: true,
        sound: 'sound_reminder.wav',
      });
    } catch {
      nativeChannelsInitialized = false;
    }
  }
  await refreshNativeNotificationActionTypes(deadlineSnoozeMinutes, reminderSnoozeMinutes, extraSpecs);
}

export async function checkNativeNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorNativeRuntime()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      return res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'default';
    } catch {
      return 'default';
    }
  }
  if (isTauriDesktopRuntime()) {
    return 'granted';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (isCapacitorNativeRuntime()) {
    try {
      await initNativeNotificationChannelsAndActions();
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return 'granted';
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'default';
    } catch {
      return 'denied';
    }
  }
  if (isTauriDesktopRuntime()) {
    return 'granted';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  return await Notification.requestPermission();
}

export async function dispatchSystemPushNotification(
  title: string,
  body: string,
  tag: string,
  urgent = false,
  taskId?: string,
  scheduleAt?: Date,
  kind: 'deadline' | 'reminder' = 'deadline',
  snoozeMinutes?: number
): Promise<boolean> {
  const effectiveSnooze = Math.max(
    1,
    Math.min(10080, Math.round(Number(snoozeMinutes ?? (kind === 'reminder' ? 60 : 15)) || 15))
  );
  const snoozeText = `Tunda ${formatSnoozeLabel(effectiveSnooze)}`;

  if (isCapacitorNativeRuntime()) {
    try {
      await initNativeNotificationChannelsAndActions(
        kind === 'deadline' ? effectiveSnooze : 15,
        kind === 'reminder' ? effectiveSnooze : 60,
        [{ kind, minutes: effectiveSnooze }]
      );
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      const atDate = scheduleAt && scheduleAt.getTime() > Date.now() ? scheduleAt : new Date(Date.now() + 250);
      const channelId =
        kind === 'reminder'
          ? REMINDER_CHANNEL_ID
          : urgent
          ? DEADLINE_URGENT_CHANNEL_ID
          : DEADLINE_CHANNEL_ID;
      const actionTypeId = taskId
        ? getActionTypeIdForSnooze(kind, effectiveSnooze)
        : undefined;

      await scheduleNativeNotificationsWithFallback([
        {
          id: hashTagToNotificationId(tag),
          title,
          body,
          channelId,
          actionTypeId,
          sound: kind === 'reminder' ? 'sound_reminder.wav' : 'sound_deadline.wav',
          smallIcon: 'ic_stat_taskflow',
          iconColor: kind === 'reminder' ? '#0d9488' : '#4f46e5',
          schedule: { at: atDate, allowWhileIdle: true },
          extra: {
            taskId: taskId || '',
            tag,
            urgent,
            kind,
            snoozeMinutes: effectiveSnooze,
            source: 'taskflow-instant',
          },
        },
      ]);
      return true;
    } catch {
      return false;
    }
  }

  if (isTauriDesktopRuntime()) {
    const sent = await sendDesktopNotification(title, body, {
      taskId,
      urgent,
      kind,
      snoozeMinutes: effectiveSnooze,
      snoozeLabel: snoozeText,
      tag,
    });
    if (sent) return true;
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const baseUrl = import.meta.env.BASE_URL || '/';
  const options: NotificationOptions & {
    actions?: { action: string; title: string }[];
    data?: Record<string, unknown>;
  } = {
    body,
    icon: `${baseUrl}pwa-192x192.png`,
    badge: `${baseUrl}pwa-192x192.png`,
    tag,
    requireInteraction: urgent,
    data: { taskId: taskId || '', urgent, kind, snoozeMinutes: effectiveSnooze },
    actions: taskId
      ? [
          { action: 'complete', title: 'Tandai Selesai' },
          { action: 'snooze', title: snoozeText },
        ]
      : undefined,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    try {
      new Notification(title, { body, icon: options.icon, tag, requireInteraction: urgent });
      return true;
    } catch {
      return false;
    }
  }
}

export async function syncNativeScheduledNotifications(params: {
  tasks: TaskItem[];
  templates: NotificationTemplate[];
  categories?: CategoryGroup[];
  pushEnabled: boolean;
  sentNotifications?: Record<string, string>;
  deadlineSnoozeMinutes?: number;
  reminderSnoozeMinutes?: number;
}): Promise<number> {
  if (!isCapacitorNativeRuntime()) return 0;

  const dlSnooze = Math.max(1, Math.min(10080, Math.round(Number(params.deadlineSnoozeMinutes) || 15)));
  const remSnooze = Math.max(1, Math.min(10080, Math.round(Number(params.reminderSnoozeMinutes) || 60)));
  const categories = params.categories || [];
  const settingsLike = { deadlineSnoozeMinutes: dlSnooze, reminderSnoozeMinutes: remSnooze };

  try {
    const extraSpecs: { kind: 'deadline' | 'reminder'; minutes: number }[] = [];
    for (const t of params.tasks) {
      if (t.status !== 'active') continue;
      const sc = getTaskScheduleInfo(t);
      if (!sc) continue;
      const kd: 'deadline' | 'reminder' = sc.mode === 'deadline' ? 'deadline' : 'reminder';
      extraSpecs.push({
        kind: kd,
        minutes: resolveTaskSnoozeMinutes(t, categories, settingsLike, kd),
      });
    }
    await initNativeNotificationChannelsAndActions(dlSnooze, remSnooze, extraSpecs);
    const pendingRes = await LocalNotifications.getPending();
    const pendingList = pendingRes.notifications || [];

    if (!params.pushEnabled) {
      lastScheduledSignature = 'disabled';
      const toCancel = pendingList
        .filter((n) => (n.extra as { source?: string } | undefined)?.source === 'taskflow-scheduled')
        .map((n) => ({ id: n.id }));
      if (toCancel.length > 0) {
        await LocalNotifications.cancel({ notifications: toCancel });
      }
      return 0;
    }

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return 0;

    const nowMs = Date.now();
    const horizonMs = nowMs + 30 * 86400000;
    const desired: {
      id: number;
      trigMs: number;
      schema: LocalNotificationSchema;
    }[] = [];

    for (const task of params.tasks) {
      if (task.status !== 'active') continue;
      const sched = getTaskScheduleInfo(task);
      if (!sched) continue;
      const targetMs = new Date(`${sched.date}T${sched.time}:00`).getTime();
      if (Number.isNaN(targetMs)) continue;

      const isCriticalOrHigh = task.priority === 'critical' || task.priority === 'high';
      const isDeadlineMode = sched.mode === 'deadline';
      const kind: 'deadline' | 'reminder' = isDeadlineMode ? 'deadline' : 'reminder';
      const snoozeMins = resolveTaskSnoozeMinutes(task, categories, settingsLike, kind);
      const dueMs = parseDueTimestamp(task);
      const effectiveMs = dueMs ?? targetMs;
      const triggers = getTaskTriggerList(task, params.templates);

      // Ensure Reminder tasks also always schedule an on_time chime even if user only chose advance triggers
      const effectiveTriggers =
        !isDeadlineMode && !triggers.some((t) => t.key === 'on_time')
          ? [
              ...triggers,
              {
                key: 'on_time',
                leadMs: 0,
                label: 'Waktunya Sekarang!',
                isDayUnit: false,
                daysCount: 0,
              },
            ]
          : triggers;

      for (const tr of effectiveTriggers) {
        const trigMs = effectiveMs - tr.leadMs;
        if (trigMs <= nowMs + 2000 || trigMs > horizonMs) continue;
        const key = `${task.id}__${sched.mode}__${sched.date}__${sched.time}__${tr.key}`;
        if (params.sentNotifications?.[key]) continue;

        const isUrgent = isCriticalOrHigh || tr.leadMs <= 3600000;
        const shortTiming =
          tr.key === 'on_time'
            ? 'Hari-H'
            : tr.label.replace(/\s*\([^)]*\)/g, '').replace(/\s+Sebelum$/i, '').trim() || tr.key;
        const prefix = isDeadlineMode ? 'Deadline' : 'Pengingat';
        const title = `${prefix} (${shortTiming}): ${task.title}`;
        const body = `${isDeadlineMode ? 'Jadwal Deadline' : 'Pengingat'}: ${formatDisplayDate(
          sched.date,
          sched.time
        )} · ${task.category}`;

        const channelId =
          kind === 'reminder'
            ? REMINDER_CHANNEL_ID
            : isUrgent
            ? DEADLINE_URGENT_CHANNEL_ID
            : DEADLINE_CHANNEL_ID;
        const actionTypeId = getActionTypeIdForSnooze(kind, snoozeMins);

        desired.push({
          id: hashTagToNotificationId(key),
          trigMs,
          schema: {
            id: hashTagToNotificationId(key),
            title,
            body,
            channelId,
            actionTypeId,
            sound: kind === 'reminder' ? 'sound_reminder.wav' : 'sound_deadline.wav',
            smallIcon: 'ic_stat_taskflow',
            iconColor: kind === 'reminder' ? '#0d9488' : '#4f46e5',
            schedule: { at: new Date(trigMs), allowWhileIdle: true },
            extra: {
              taskId: task.id,
              tag: key,
              title,
              body,
              urgent: isUrgent,
              kind,
              snoozeMinutes: snoozeMins,
              source: 'taskflow-scheduled',
            },
          },
        });
      }
    }

    desired.sort((a, b) => a.trigMs - b.trigMs);
    const capped = desired.slice(0, MAX_NATIVE_SCHEDULED_ALARMS);
    const desiredIds = new Set(capped.map((d) => d.id));

    const staleCancel = pendingList
      .filter(
        (n) =>
          (n.extra as { source?: string } | undefined)?.source === 'taskflow-scheduled' &&
          !desiredIds.has(n.id)
      )
      .map((n) => ({ id: n.id }));

    const nextSig = `${dlSnooze}|${remSnooze}|${capped
      .map((d) => `${d.id}:${d.trigMs}:${d.schema.title}:${d.schema.channelId}:${d.schema.actionTypeId}`)
      .join(';')}`;

    if (staleCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: staleCancel });
    }

    if (nextSig !== lastScheduledSignature || staleCancel.length > 0) {
      lastScheduledSignature = nextSig;
      if (capped.length > 0) {
        await scheduleNativeNotificationsWithFallback(capped.map((d) => d.schema));
      }
    }

    return capped.length;
  } catch {
    return 0;
  }
}

let lastSnoozeScheduledSignature = '';

function buildNativeSnoozeSchema(item: ActiveSnoozeItem): LocalNotificationSchema | null {
  const wakeMs = Date.parse(item.wakeAt);
  if (Number.isNaN(wakeMs) || wakeMs <= Date.now() + 500) return null;
  const cleanTitle = item.title.replace(/^Tunda\s+[^:]+:\s*/i, '').trim() || item.title;
  const wakeTitle = `Tunda ${formatSnoozeLabel(item.minutes)}: ${cleanTitle}`;
  const isRem = item.kind === 'reminder';
  return {
    id: hashTagToNotificationId(`snooze__${item.taskId}`),
    title: wakeTitle,
    body: item.body || 'Waktunya menindaklanjuti tugas ini.',
    channelId: isRem
      ? REMINDER_CHANNEL_ID
      : item.urgent
      ? DEADLINE_URGENT_CHANNEL_ID
      : DEADLINE_CHANNEL_ID,
    actionTypeId: getActionTypeIdForSnooze(item.kind, item.minutes),
    sound: isRem ? 'sound_reminder.wav' : 'sound_deadline.wav',
    smallIcon: 'ic_stat_taskflow',
    iconColor: isRem ? '#0d9488' : '#4f46e5',
    schedule: { at: new Date(wakeMs), allowWhileIdle: true },
    extra: {
      taskId: item.taskId,
      tag: `snooze_wake_${item.id}`,
      snoozeId: item.id,
      title: wakeTitle,
      body: item.body || '',
      urgent: Boolean(item.urgent),
      kind: item.kind,
      snoozeMinutes: item.minutes,
      source: 'taskflow-snooze',
    },
  };
}

export async function scheduleNativeSnoozeAlarm(item: ActiveSnoozeItem): Promise<void> {
  if (!isCapacitorNativeRuntime()) return;
  try {
    await initNativeNotificationChannelsAndActions(
      item.kind === 'deadline' ? item.minutes : 15,
      item.kind === 'reminder' ? item.minutes : 60,
      [{ kind: item.kind, minutes: item.minutes }]
    );
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    const schema = buildNativeSnoozeSchema(item);
    if (!schema) return;
    lastSnoozeScheduledSignature = '';
    await scheduleNativeNotificationsWithFallback([schema]);
  } catch {
    // Ignore native snooze alarm error
  }
}

export async function cancelNativeSnoozeAlarm(taskId: string): Promise<void> {
  if (!isCapacitorNativeRuntime() || !taskId) return;
  try {
    lastSnoozeScheduledSignature = '';
    await LocalNotifications.cancel({
      notifications: [{ id: hashTagToNotificationId(`snooze__${taskId}`) }],
    });
  } catch {
    // Ignore cancel errors
  }
}

export async function syncNativeActiveSnoozes(
  snoozes: ActiveSnoozeItem[],
  pushEnabled: boolean
): Promise<void> {
  if (!isCapacitorNativeRuntime()) return;
  try {
    const pendingRes = await LocalNotifications.getPending();
    const pendingList = pendingRes.notifications || [];

    if (!pushEnabled) {
      lastSnoozeScheduledSignature = 'disabled';
      const toCancel = pendingList
        .filter((n) => (n.extra as { source?: string } | undefined)?.source === 'taskflow-snooze')
        .map((n) => ({ id: n.id }));
      if (toCancel.length > 0) {
        await LocalNotifications.cancel({ notifications: toCancel });
      }
      return;
    }

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const specs = snoozes.map((s) => ({ kind: s.kind, minutes: s.minutes }));
    await initNativeNotificationChannelsAndActions(15, 60, specs);

    const schemas = snoozes
      .map(buildNativeSnoozeSchema)
      .filter((s): s is LocalNotificationSchema => s !== null);
    const desiredIds = new Set(schemas.map((s) => s.id));

    const staleCancel = pendingList
      .filter(
        (n) =>
          (n.extra as { source?: string } | undefined)?.source === 'taskflow-snooze' &&
          !desiredIds.has(n.id)
      )
      .map((n) => ({ id: n.id }));

    const nextSig = schemas
      .map((s) => `${s.id}:${s.schedule?.at?.getTime() || 0}:${s.title}:${s.actionTypeId}`)
      .join(';');

    if (staleCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: staleCancel });
    }
    if (nextSig !== lastSnoozeScheduledSignature || staleCancel.length > 0) {
      lastSnoozeScheduledSignature = nextSig;
      if (schemas.length > 0) {
        await scheduleNativeNotificationsWithFallback(schemas);
      }
    }
  } catch {
    // Ignore native snooze sync errors
  }
}

export async function subscribeNativeNotificationEvents(callbacks: {
  onAction: (
    actionId: string,
    taskId: string,
    title?: string,
    body?: string,
    kind?: 'deadline' | 'reminder',
    snoozeMinutes?: number
  ) => void;
  onReceived: (
    tag: string,
    title: string,
    body: string,
    taskId?: string,
    urgent?: boolean,
    kind?: 'deadline' | 'reminder',
    snoozeId?: string
  ) => void;
}): Promise<() => Promise<void>> {
  if (!isCapacitorNativeRuntime()) {
    return async () => {};
  }

  const handles: { remove: () => Promise<void> }[] = [];
  try {
    const actionHandle = await LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (event) => {
        const extra = (event.notification?.extra || {}) as {
          taskId?: string;
          title?: string;
          body?: string;
          kind?: 'deadline' | 'reminder';
          snoozeMinutes?: number;
        };
        const taskId = extra.taskId || '';
        if (!taskId) return;
        callbacks.onAction(
          event.actionId || 'tap',
          taskId,
          event.notification?.title || extra.title,
          event.notification?.body || extra.body,
          extra.kind === 'reminder' ? 'reminder' : 'deadline',
          typeof extra.snoozeMinutes === 'number' ? extra.snoozeMinutes : undefined
        );
      }
    );
    handles.push(actionHandle);

    const recvHandle = await LocalNotifications.addListener('localNotificationReceived', (notif) => {
      const extra = (notif.extra || {}) as {
        tag?: string;
        taskId?: string;
        urgent?: boolean;
        kind?: 'deadline' | 'reminder';
        snoozeId?: string;
      };
      if (extra.tag) {
        callbacks.onReceived(
          extra.tag,
          notif.title || 'Pengingat Tugas',
          notif.body || '',
          extra.taskId,
          Boolean(extra.urgent),
          extra.kind === 'reminder' ? 'reminder' : 'deadline',
          typeof extra.snoozeId === 'string' ? extra.snoozeId : undefined
        );
      }
    });
    handles.push(recvHandle);
  } catch {
    // Ignore listener errors if plugin unavailable
  }

  return async () => {
    for (const h of handles) {
      await h.remove().catch(() => {});
    }
  };
}

export interface BackgroundPushRegistrationResult {
  permission: NotificationPermission | 'unsupported';
  periodicSyncRegistered: boolean;
  fcmSupported: boolean;
  fcmToken: string | null;
  error?: string;
}

export async function registerBackgroundPushAndFcm(
  vapidKey?: string
): Promise<BackgroundPushRegistrationResult> {
  const permission = await requestPushNotificationPermission();
  if (permission !== 'granted') {
    return {
      permission,
      periodicSyncRegistered: false,
      fcmSupported: false,
      fcmToken: null,
      error: permission === 'denied' ? 'Izin notifikasi ditolak di perangkat/browser.' : undefined,
    };
  }

  if (isCapacitorNativeRuntime() || isTauriDesktopRuntime()) {
    return {
      permission,
      periodicSyncRegistered: true,
      fcmSupported: false,
      fcmToken: null,
      error: undefined,
    };
  }

  let periodicSyncRegistered = false;
  let swReg: ServiceWorkerRegistration | undefined;
  if ('serviceWorker' in navigator) {
    try {
      swReg = await navigator.serviceWorker.ready;
      const periodicSync = (
        swReg as ServiceWorkerRegistration & {
          periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
        }
      ).periodicSync;
      if (periodicSync && typeof periodicSync.register === 'function') {
        await periodicSync.register('taskflow-deadline-check', {
          minInterval: 15 * 60 * 1000,
        });
        periodicSyncRegistered = true;
      }
    } catch {
      periodicSyncRegistered = false;
    }
  }

  const fcmSupported = await isMessagingSupported().catch(() => false);
  if (!fcmSupported) {
    return {
      permission,
      periodicSyncRegistered,
      fcmSupported: false,
      fcmToken: null,
    };
  }

  const effectiveVapidKey = (vapidKey || import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();
  if (!effectiveVapidKey) {
    return {
      permission,
      periodicSyncRegistered,
      fcmSupported: true,
      fcmToken: null,
    };
  }

  try {
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: effectiveVapidKey,
      serviceWorkerRegistration: swReg,
    });
    return {
      permission,
      periodicSyncRegistered,
      fcmSupported: true,
      fcmToken: token || null,
    };
  } catch (err) {
    return {
      permission,
      periodicSyncRegistered,
      fcmSupported: true,
      fcmToken: null,
      error: err instanceof Error ? err.message : 'Gagal mendaftarkan token FCM.',
    };
  }
}

export async function subscribeForegroundFcm(
  onPayload: (title: string, body: string, taskId?: string) => void
): Promise<() => void> {
  if (isCapacitorNativeRuntime() || isTauriDesktopRuntime()) return () => {};
  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) return () => {};
  try {
    const messaging = getMessaging(app);
    return onMessage(messaging, (payload) => {
      const title = payload.notification?.title || 'TaskFlow Pro';
      const body = payload.notification?.body || 'Ada pembaruan pengingat tugas.';
      const taskId = payload.data?.taskId;
      onPayload(title, body, taskId);
    });
  } catch {
    return () => {};
  }
}

export interface EvaluatedNotificationResult {
  newInApp: InAppNotification[];
  newSentKeys: Record<string, string>;
  urgentLogs: { action: string; description: string }[];
}

export async function evaluateDueAndUrgentNotifications(params: {
  tasks: TaskItem[];
  templates: NotificationTemplate[];
  categories?: CategoryGroup[];
  sentNotifications: Record<string, string>;
  soundEnabled: boolean;
  pushEnabled: boolean;
  deadlineSnoozeMinutes?: number;
  reminderSnoozeMinutes?: number;
}): Promise<EvaluatedNotificationResult> {
  const {
    tasks,
    templates,
    categories = [],
    sentNotifications,
    soundEnabled,
    pushEnabled,
    deadlineSnoozeMinutes = 15,
    reminderSnoozeMinutes = 60,
  } = params;
  const settingsLike = { deadlineSnoozeMinutes, reminderSnoozeMinutes };
  const nowMs = Date.now();
  const newInApp: InAppNotification[] = [];
  const newSentKeys: Record<string, string> = {};
  const urgentLogs: { action: string; description: string }[] = [];
  let hasDeadlineAlert = false;
  let hasReminderAlert = false;

  for (const task of tasks) {
    if (task.status !== 'active') continue;
    const sched = getTaskScheduleInfo(task);
    if (!sched) continue;
    const targetMs = new Date(`${sched.date}T${sched.time}:00`).getTime();
    if (Number.isNaN(targetMs)) continue;

    const isCriticalOrHigh = task.priority === 'critical' || task.priority === 'high';
    const isDeadlineMode = sched.mode === 'deadline';
    const kind: 'deadline' | 'reminder' = isDeadlineMode ? 'deadline' : 'reminder';
    const snoozeMins = resolveTaskSnoozeMinutes(task, categories, settingsLike, kind);

    // 1. Check overdue urgent alert ONLY for tasks with actual deadline (fires once per day)
    if (isDeadlineMode && nowMs > targetMs) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const overdueKey = `${task.id}__overdue__${todayKey}`;
      if (!sentNotifications[overdueKey]) {
        const title = `Terlambat: ${task.title}`;
        const body = `Deadline terlewati (${formatDisplayDate(sched.date, sched.time)}) · ${task.category}`;
        newSentKeys[overdueKey] = new Date().toISOString();
        newInApp.push({
          id: uid('ntf'),
          title,
          body,
          taskId: task.id,
          urgent: true,
          kind: 'deadline',
          createdAt: new Date().toISOString(),
          read: false,
        });
        urgentLogs.push({ action: 'Push Mendesak', description: title });
        hasDeadlineAlert = true;
        if (pushEnabled) {
          await dispatchSystemPushNotification(
            title,
            body,
            overdueKey,
            true,
            task.id,
            undefined,
            'deadline',
            snoozeMins
          );
        }
      }
    }

    // 2. Check configured notification triggers (H-7..on_time + custom) for both deadline and reminder
    const dueMs = parseDueTimestamp(task);
    const effectiveMs = dueMs ?? targetMs;
    const triggers = getTaskTriggerList(task, templates);
    const effectiveTriggers =
      !isDeadlineMode && !triggers.some((t) => t.key === 'on_time')
        ? [
            ...triggers,
            {
              key: 'on_time',
              leadMs: 0,
              label: 'Waktunya Sekarang!',
              isDayUnit: false,
              daysCount: 0,
            },
          ]
        : triggers;

    for (const tr of effectiveTriggers) {
      const trigMs = effectiveMs - tr.leadMs;
      if (nowMs >= trigMs && nowMs - trigMs <= 86400000) {
        const key = `${task.id}__${sched.mode}__${sched.date}__${sched.time}__${tr.key}`;
        if (!sentNotifications[key]) {
          const isUrgent = isCriticalOrHigh || tr.leadMs <= 3600000;
          const shortTiming =
            tr.key === 'on_time'
              ? 'Hari-H'
              : tr.label.replace(/\s*\([^)]*\)/g, '').replace(/\s+Sebelum$/i, '').trim() || tr.key;
          const prefix = isDeadlineMode ? 'Deadline' : 'Pengingat';
          const title = `${prefix} (${shortTiming}): ${task.title}`;
          const body = `${isDeadlineMode ? 'Jadwal Deadline' : 'Pengingat'}: ${formatDisplayDate(sched.date, sched.time)} · ${task.category}`;
          newSentKeys[key] = new Date().toISOString();
          newInApp.push({
            id: uid('ntf'),
            title,
            body,
            taskId: task.id,
            urgent: isUrgent,
            kind,
            createdAt: new Date().toISOString(),
            read: false,
          });
          urgentLogs.push({
            action: isDeadlineMode ? (isUrgent ? 'Push Mendesak' : 'Notifikasi') : 'Pengingat',
            description: title,
          });
          if (isDeadlineMode) hasDeadlineAlert = true;
          else hasReminderAlert = true;

          if (pushEnabled) {
            await dispatchSystemPushNotification(
              title,
              body,
              key,
              isUrgent,
              task.id,
              undefined,
              kind,
              snoozeMins
            );
          }
        }
      }
    }
  }

  if (hasDeadlineAlert) {
    playChime(soundEnabled, 'deadline');
    if (hasReminderAlert && typeof window !== 'undefined') {
      window.setTimeout(() => playChime(soundEnabled, 'reminder'), 480);
    }
  } else if (hasReminderAlert) {
    playChime(soundEnabled, 'reminder');
  }

  return { newInApp, newSentKeys, urgentLogs };
}
