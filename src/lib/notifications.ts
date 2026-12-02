import type { InAppNotification, NotificationTemplate, TaskItem } from '../types/taskflow';
import {
  formatDisplayDate,
  getTaskTriggerList,
  hasValidDeadline,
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
  urgent = false
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const baseUrl = import.meta.env.BASE_URL || '/';
  const options: NotificationOptions = {
    body,
    icon: `${baseUrl}pwa-192x192.png`,
    badge: `${baseUrl}pwa-192x192.png`,
    tag,
    requireInteraction: urgent,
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
      new Notification(title, options);
      return true;
    } catch {
      return false;
    }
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
    if (task.status !== 'active' || !hasValidDeadline(task)) continue;
    const dueMs = parseDueTimestamp(task);
    if (dueMs === null) continue;

    const isCriticalOrHigh = task.priority === 'critical' || task.priority === 'high';

    // 1. Check overdue urgent alert (fires once per day if overdue)
    if (nowMs > dueMs) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const overdueKey = `${task.id}__overdue__${todayKey}`;
      if (!sentNotifications[overdueKey]) {
        const title = `Mendesak (Terlambat): ${task.title}`;
        const body = `Deadline terlewati (${formatDisplayDate(task.dueDate, task.dueTime)}) · ${task.category}`;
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
          await dispatchSystemPushNotification(title, body, overdueKey, true);
        }
      }
    }

    // 2. Check configured notification triggers (H-7..on_time + custom)
    const triggers = getTaskTriggerList(task, templates);
    for (const tr of triggers) {
      const trigMs = dueMs - tr.leadMs;
      if (nowMs >= trigMs && nowMs - trigMs <= 86400000) {
        const key = `${task.id}__${task.dueDate}__${task.dueTime}__${tr.key}`;
        if (!sentNotifications[key]) {
          const isUrgent =
            isCriticalOrHigh || tr.leadMs <= 3600000; // <= 1 hour or critical/high priority
          const title = `${isUrgent ? 'Pengingat Mendesak' : 'Pengingat'} (${tr.label}): ${task.title}`;
          const body = `Deadline: ${formatDisplayDate(task.dueDate, task.dueTime)} · ${task.category}`;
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
            await dispatchSystemPushNotification(title, body, key, isUrgent);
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
