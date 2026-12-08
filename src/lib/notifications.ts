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

export async function requestPushNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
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
  taskId?: string
): Promise<boolean> {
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
      error: permission === 'denied' ? 'Izin notifikasi ditolak di browser.' : undefined,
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
  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) return () => {};
  try {
    const messaging = getMessaging(app);
    return onMessage(messaging, (payload) => {
      const title = payload.notification?.title || 'Pengingat TaskFlow Pro';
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
        const title = `Mendesak (Terlambat): ${task.title}`;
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
          const prefix = isDeadlineMode
            ? isUrgent
              ? 'Pengingat Deadline Mendesak'
              : 'Pengingat Deadline'
            : isUrgent
            ? 'Pengingat Penting'
            : 'Pengingat';
          const title = `${prefix} (${tr.label}): ${task.title}`;
          const body = `${isDeadlineMode ? 'Deadline' : 'Pengingat'}: ${formatDisplayDate(sched.date, sched.time)} · ${task.category}`;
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
