import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from '@capacitor/local-notifications';
import { getMessaging, getToken, isSupported as isMessagingSupported, onMessage } from 'firebase/messaging';
import type { InAppNotification, NotificationTemplate, TaskItem } from '../types/taskflow';
import { app } from './firebase';
import {
  formatDisplayDate,
  getTaskScheduleInfo,
  getTaskTriggerList,
  parseDueTimestamp,
  playChime,
  uid,
} from './utils';

const URGENT_CHANNEL_ID = 'taskflow-urgent';
const REMINDER_CHANNEL_ID = 'taskflow-reminders';
const ACTION_TYPE_ID = 'TASKFLOW_REMINDER_ACTIONS';
const MAX_NATIVE_SCHEDULED_ALARMS = 60;

let nativeChannelsInitialized = false;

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

export async function initNativeNotificationChannelsAndActions(): Promise<void> {
  if (!isCapacitorNativeRuntime() || nativeChannelsInitialized) return;
  nativeChannelsInitialized = true;
  try {
    await LocalNotifications.createChannel({
      id: URGENT_CHANNEL_ID,
      name: 'Deadline Mendesak',
      description: 'Pengingat tugas prioritas tinggi, mendesak, dan hari-H',
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Pengingat Tugas',
      description: 'Pengingat jadwal tugas dan deadline mendatang',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_TYPE_ID,
          actions: [
            { id: 'complete', title: 'Tandai Selesai' },
            { id: 'snooze', title: 'Tunda 15m' },
          ],
        },
      ],
    });
  } catch {
    nativeChannelsInitialized = false;
  }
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
  scheduleAt?: Date
): Promise<boolean> {
  if (isCapacitorNativeRuntime()) {
    try {
      await initNativeNotificationChannelsAndActions();
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return false;
      const atDate = scheduleAt && scheduleAt.getTime() > Date.now() ? scheduleAt : new Date(Date.now() + 250);
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashTagToNotificationId(tag),
            title,
            body,
            channelId: urgent ? URGENT_CHANNEL_ID : REMINDER_CHANNEL_ID,
            actionTypeId: taskId ? ACTION_TYPE_ID : undefined,
            smallIcon: 'ic_stat_taskflow',
            iconColor: '#4f46e5',
            schedule: { at: atDate, allowWhileIdle: true },
            extra: { taskId: taskId || '', tag, urgent, source: 'taskflow-instant' },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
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
    data: { taskId: taskId || '', urgent },
    actions: taskId
      ? [
          { action: 'complete', title: 'Tandai Selesai' },
          { action: 'snooze', title: 'Tunda 15m' },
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
  pushEnabled: boolean;
  sentNotifications?: Record<string, string>;
}): Promise<number> {
  if (!isCapacitorNativeRuntime()) return 0;

  try {
    await initNativeNotificationChannelsAndActions();
    const pendingRes = await LocalNotifications.getPending();
    const pendingList = pendingRes.notifications || [];

    if (!params.pushEnabled) {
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
      const dueMs = parseDueTimestamp(task);
      const effectiveMs = dueMs ?? targetMs;
      const triggers = getTaskTriggerList(task, params.templates);

      for (const tr of triggers) {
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

        desired.push({
          id: hashTagToNotificationId(key),
          trigMs,
          schema: {
            id: hashTagToNotificationId(key),
            title,
            body,
            channelId: isUrgent ? URGENT_CHANNEL_ID : REMINDER_CHANNEL_ID,
            actionTypeId: ACTION_TYPE_ID,
            smallIcon: 'ic_stat_taskflow',
            iconColor: '#4f46e5',
            schedule: { at: new Date(trigMs), allowWhileIdle: true },
            extra: {
              taskId: task.id,
              tag: key,
              title,
              body,
              urgent: isUrgent,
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

    if (staleCancel.length > 0) {
      await LocalNotifications.cancel({ notifications: staleCancel });
    }

    // Re-schedule all capped future alarms so edited titles/times/channels stay fresh
    if (capped.length > 0) {
      await LocalNotifications.schedule({
        notifications: capped.map((d) => d.schema),
      });
    }

    return capped.length;
  } catch {
    return 0;
  }
}

export async function subscribeNativeNotificationEvents(callbacks: {
  onAction: (actionId: string, taskId: string, title?: string, body?: string) => void;
  onReceived: (tag: string, title: string, body: string, taskId?: string, urgent?: boolean) => void;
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
        };
        const taskId = extra.taskId || '';
        if (!taskId) return;
        callbacks.onAction(
          event.actionId || 'tap',
          taskId,
          event.notification?.title || extra.title,
          event.notification?.body || extra.body
        );
      }
    );
    handles.push(actionHandle);

    const recvHandle = await LocalNotifications.addListener('localNotificationReceived', (notif) => {
      const extra = (notif.extra || {}) as {
        tag?: string;
        taskId?: string;
        urgent?: boolean;
      };
      if (extra.tag) {
        callbacks.onReceived(
          extra.tag,
          notif.title || 'Pengingat Tugas',
          notif.body || '',
          extra.taskId,
          Boolean(extra.urgent)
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

  if (isCapacitorNativeRuntime()) {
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
  if (isCapacitorNativeRuntime()) return () => {};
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
  sentNotifications: Record<string, string>;
  soundEnabled: boolean;
  pushEnabled: boolean;
}): Promise<EvaluatedNotificationResult> {
  const { tasks, templates, sentNotifications, soundEnabled, pushEnabled } = params;
  const nowMs = Date.now();
  const newInApp: InAppNotification[] = [];
  const newSentKeys: Record<string, string> = {};
  const urgentLogs: { action: string; description: string }[] = [];

  for (const task of tasks) {
    if (task.status !== 'active') continue;
    const sched = getTaskScheduleInfo(task);
    if (!sched) continue;
    const targetMs = new Date(`${sched.date}T${sched.time}:00`).getTime();
    if (Number.isNaN(targetMs)) continue;

    const isCriticalOrHigh = task.priority === 'critical' || task.priority === 'high';
    const isDeadlineMode = sched.mode === 'deadline';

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
          createdAt: new Date().toISOString(),
          read: false,
        });
        urgentLogs.push({ action: 'Push Mendesak', description: title });
        if (pushEnabled) {
          await dispatchSystemPushNotification(title, body, overdueKey, true, task.id);
        }
      }
    }

    // 2. Check configured notification triggers (H-7..on_time + custom) for both deadline and reminder
    const dueMs = parseDueTimestamp(task);
    const effectiveMs = dueMs ?? targetMs;
    const triggers = getTaskTriggerList(task, templates);
    for (const tr of triggers) {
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
            createdAt: new Date().toISOString(),
            read: false,
          });
          urgentLogs.push({ action: isUrgent ? 'Push Mendesak' : 'Notifikasi', description: title });
          if (pushEnabled) {
            await dispatchSystemPushNotification(title, body, key, isUrgent, task.id);
          }
        }
      }
    }
  }

  if (newInApp.length > 0) {
    playChime(soundEnabled);
  }

  return { newInApp, newSentKeys, urgentLogs };
}
