import type { NotificationTemplate, TaskItem } from '../types/taskflow';
import {
  formatDisplayDate,
  getTaskScheduleInfo,
  getTaskTriggerList,
  parseDueTimestamp,
  toDateStr,
} from './utils';

export interface NotificationTriggerCandidate {
  key: string;
  trigMs: number;
  isUrgent: boolean;
  isReminderFollowup?: boolean;
  title: string;
  body: string;
  kind: 'deadline' | 'reminder';
  logAction: string;
}

export interface EvaluatedTaskTriggers {
  emit: NotificationTriggerCandidate | null;
  suppressedKeys: string[];
}

function getEffectiveTriggers(
  task: TaskItem,
  templates: NotificationTemplate[],
  isDeadlineMode: boolean
) {
  const triggers = getTaskTriggerList(task, templates);
  if (!isDeadlineMode && !triggers.some((t) => t.key === 'on_time')) {
    return [
      ...triggers,
      {
        key: 'on_time',
        leadMs: 0,
        label: 'Waktunya Sekarang!',
        isDayUnit: false,
        daysCount: 0,
      },
    ];
  }
  return triggers;
}

export function buildTriggerKey(
  taskId: string,
  mode: 'deadline' | 'reminder',
  date: string,
  time: string,
  triggerKey: string
): string {
  return `${taskId}__${mode}__${date}__${time}__${triggerKey}`;
}

export function buildOverdueKey(taskId: string, dateKey: string): string {
  return `${taskId}__overdue__${dateKey}`;
}

export function buildReminderFollowupKey(taskId: string, dateKey: string): string {
  return `${taskId}__reminder_followup__${dateKey}`;
}

function parseDateKeyUtcMidnightMs(dateKey: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function isStaleDayUnitTrigger(params: {
  tr: { isDayUnit: boolean; daysCount: number };
  trigMs: number;
  todayKey: string;
  daysUntilSchedule: number | null;
}): boolean {
  const { tr, trigMs, todayKey, daysUntilSchedule } = params;
  if (!tr.isDayUnit || tr.daysCount <= 0) return false;
  if (daysUntilSchedule !== null && daysUntilSchedule < tr.daysCount) {
    return true;
  }
  const trigDateStr = toDateStr(new Date(trigMs));
  return trigDateStr < todayKey;
}

/**
 * Evaluates a single active scheduled task at `nowMs` and returns at most ONE
 * notification to emit (reflecting the latest state) plus any older/obsolete
 * trigger keys to mark as suppressed so they never fire retroactively or twice.
 */
export function evaluateTaskNotificationPure(params: {
  task: TaskItem;
  templates: NotificationTemplate[];
  sentNotifications: Record<string, string>;
  nowMs: number;
}): EvaluatedTaskTriggers {
  const { task, templates, sentNotifications, nowMs } = params;
  if (task.status !== 'active') {
    return { emit: null, suppressedKeys: [] };
  }

  const sched = getTaskScheduleInfo(task);
  if (!sched) {
    return { emit: null, suppressedKeys: [] };
  }

  const targetMs = new Date(`${sched.date}T${sched.time}:00`).getTime();
  if (Number.isNaN(targetMs)) {
    return { emit: null, suppressedKeys: [] };
  }

  const isCriticalOrHigh = task.priority === 'critical' || task.priority === 'high';
  const isDeadlineMode = sched.mode === 'deadline';
  const kind: 'deadline' | 'reminder' = isDeadlineMode ? 'deadline' : 'reminder';
  const todayKey = toDateStr(new Date(nowMs));
  const dueMs = parseDueTimestamp(task);
  const effectiveMs = dueMs ?? targetMs;
  const effectiveTriggers = getEffectiveTriggers(task, templates, isDeadlineMode);

  // Rule 1 (Deadline Overdue): Suppress all H-n & Hari-H triggers and emit ONLY Terlambat once per day.
  if (isDeadlineMode && nowMs > targetMs) {
    const suppressedKeys: string[] = [];
    for (const tr of effectiveTriggers) {
      const trigMs = effectiveMs - tr.leadMs;
      if (trigMs <= nowMs) {
        const key = buildTriggerKey(task.id, sched.mode, sched.date, sched.time, tr.key);
        if (!sentNotifications[key]) {
          suppressedKeys.push(key);
        }
      }
    }

    const overdueKey = buildOverdueKey(task.id, todayKey);
    if (sentNotifications[overdueKey]) {
      return { emit: null, suppressedKeys };
    }

    return {
      emit: {
        key: overdueKey,
        trigMs: targetMs,
        isUrgent: true,
        title: `Terlambat: ${task.title}`,
        body: `Deadline terlewati (${formatDisplayDate(sched.date, sched.time)}) · ${task.category}`,
        kind: 'deadline',
        logAction: 'Push Mendesak',
      },
      suppressedKeys,
    };
  }

  // Rule 2 (Reminder from a previous day still active & uncompleted):
  // Keep notifying once per day while still active, suppressing stale H-n/on_time triggers.
  if (!isDeadlineMode && sched.date < todayKey && nowMs > targetMs) {
    const suppressedKeys: string[] = [];
    for (const tr of effectiveTriggers) {
      const trigMs = effectiveMs - tr.leadMs;
      if (trigMs <= nowMs) {
        const key = buildTriggerKey(task.id, sched.mode, sched.date, sched.time, tr.key);
        if (!sentNotifications[key]) {
          suppressedKeys.push(key);
        }
      }
    }

    const followupKey = buildReminderFollowupKey(task.id, todayKey);
    if (sentNotifications[followupKey]) {
      return { emit: null, suppressedKeys };
    }

    return {
      emit: {
        key: followupKey,
        trigMs: targetMs,
        isUrgent: isCriticalOrHigh,
        isReminderFollowup: true,
        title: `Pengingat Aktif: ${task.title}`,
        body: `Pengingat belum selesai (${formatDisplayDate(sched.date, sched.time)}) · ${task.category}`,
        kind: 'reminder',
        logAction: 'Pengingat',
      },
      suppressedKeys,
    };
  }

  // Rule 3 (Active triggers due now):
  // - Day-unit advance triggers (H-1, H-2, H-7, etc.) must ONLY fire on/before their intended calendar day
  //   (never on Hari-H or later once `daysUntilSchedule < tr.daysCount` or `trigDateStr < todayKey`).
  // - For deadline tasks not yet overdue, keep non-expired triggers within 24h window.
  // - For reminder tasks, fire any remaining non-expired due trigger while active.
  const todayUtcMs = parseDateKeyUtcMidnightMs(todayKey);
  const schedUtcMs = parseDateKeyUtcMidnightMs(sched.date);
  const daysUntilSchedule =
    todayUtcMs !== null && schedUtcMs !== null
      ? Math.round((schedUtcMs - todayUtcMs) / 86400000)
      : null;

  const suppressedKeys: string[] = [];
  const candidateTriggers = effectiveTriggers.map((tr) => {
    const trigMs = effectiveMs - tr.leadMs;
    return {
      tr,
      trigMs,
      key: buildTriggerKey(task.id, sched.mode, sched.date, sched.time, tr.key),
      staleDayUnit: isStaleDayUnitTrigger({
        tr,
        trigMs,
        todayKey,
        daysUntilSchedule,
      }),
    };
  });

  for (const stale of candidateTriggers) {
    if (stale.staleDayUnit && !sentNotifications[stale.key]) {
      suppressedKeys.push(stale.key);
    }
  }

  const dueTriggers = candidateTriggers
    .filter((entry) => {
      if (entry.staleDayUnit) return false;
      if (nowMs < entry.trigMs) return false;
      if (isDeadlineMode && nowMs - entry.trigMs > 86400000) return false;
      return true;
    })
    .sort((a, b) => {
      if (b.trigMs !== a.trigMs) return b.trigMs - a.trigMs;
      return a.tr.leadMs - b.tr.leadMs;
    });

  if (dueTriggers.length === 0) {
    return { emit: null, suppressedKeys };
  }

  const latest = dueTriggers[0];
  for (const older of dueTriggers.slice(1)) {
    if (!sentNotifications[older.key]) {
      suppressedKeys.push(older.key);
    }
  }

  if (sentNotifications[latest.key]) {
    return { emit: null, suppressedKeys };
  }

  const tr = latest.tr;
  const isUrgent = isCriticalOrHigh || tr.leadMs <= 3600000;
  const shortTiming =
    tr.key === 'on_time'
      ? 'Hari-H'
      : tr.label.replace(/\s*\([^)]*\)/g, '').replace(/\s+Sebelum$/i, '').trim() || tr.key;
  const prefix = isDeadlineMode ? 'Deadline' : 'Pengingat';
  const title = `${prefix} (${shortTiming}): ${task.title}`;
  const body = `${isDeadlineMode ? 'Jadwal Deadline' : 'Pengingat'}: ${formatDisplayDate(sched.date, sched.time)} · ${task.category}`;

  return {
    emit: {
      key: latest.key,
      trigMs: latest.trigMs,
      isUrgent,
      title,
      body,
      kind,
      logAction: isDeadlineMode ? (isUrgent ? 'Push Mendesak' : 'Notifikasi') : 'Pengingat',
    },
    suppressedKeys,
  };
}

function didUserInterveneOnSchedule(prevTask: TaskItem | null, nextTask: TaskItem): boolean {
  if (!prevTask) return false;
  if (prevTask.status !== 'active' && nextTask.status === 'active') return true;
  if (Boolean(prevTask.hasDeadline) !== Boolean(nextTask.hasDeadline)) return true;
  if ((prevTask.dueDate || null) !== (nextTask.dueDate || null)) return true;
  if ((prevTask.dueTime || null) !== (nextTask.dueTime || null)) return true;
  if (Boolean(prevTask.hasReminder) !== Boolean(nextTask.hasReminder)) return true;
  if ((prevTask.reminderDate || null) !== (nextTask.reminderDate || null)) return true;
  if ((prevTask.reminderTime || null) !== (nextTask.reminderTime || null)) return true;

  const prevOffsets = [...(prevTask.notifyOffsets || [])].sort().join('|');
  const nextOffsets = [...(nextTask.notifyOffsets || [])].sort().join('|');
  if (prevOffsets !== nextOffsets) return true;

  const prevCustom = JSON.stringify(prevTask.customNotifs || []);
  const nextCustom = JSON.stringify(nextTask.customNotifs || []);
  if (prevCustom !== nextCustom) return true;

  return false;
}

/**
 * When a user edits/reschedules an active task, returns `sentNotifications`
 * entries to add immediately so any trigger on the updated schedule that falls
 * today (or in the past) is suppressed (user is already aware due to direct intervention),
 * while future-day triggers (e.g. tomorrow onward) remain active.
 */
export function collectSuppressedKeysOnUserReschedule(
  prevTask: TaskItem | null,
  nextTask: TaskItem,
  templates: NotificationTemplate[],
  nowDate: Date = new Date()
): Record<string, string> {
  if (nextTask.status !== 'active') return {};
  if (!didUserInterveneOnSchedule(prevTask, nextTask)) return {};

  const sched = getTaskScheduleInfo(nextTask);
  if (!sched) return {};

  const targetMs = new Date(`${sched.date}T${sched.time}:00`).getTime();
  if (Number.isNaN(targetMs)) return {};

  const isDeadlineMode = sched.mode === 'deadline';
  const effectiveMs = parseDueTimestamp(nextTask) ?? targetMs;
  const effectiveTriggers = getEffectiveTriggers(nextTask, templates, isDeadlineMode);

  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const todayStr = toDateStr(nowDate);
  const out: Record<string, string> = {};

  for (const tr of effectiveTriggers) {
    const trigMs = effectiveMs - tr.leadMs;
    const trigDateStr = toDateStr(new Date(trigMs));
    const shouldSuppressTodayAdvance =
      trigDateStr <= todayStr && (tr.isDayUnit || sched.date > todayStr);
    const alreadyPassed = trigMs <= nowMs;

    if (shouldSuppressTodayAdvance || alreadyPassed) {
      const key = buildTriggerKey(nextTask.id, sched.mode, sched.date, sched.time, tr.key);
      out[key] = nowIso;
    }
  }

  // If user edited a past/today schedule on an uncompleted task, also avoid immediate
  // today overdue/followup ping right after direct edit.
  if (sched.date <= todayStr && nowMs > targetMs) {
    if (isDeadlineMode) {
      out[buildOverdueKey(nextTask.id, todayStr)] = nowIso;
    } else {
      out[buildReminderFollowupKey(nextTask.id, todayStr)] = nowIso;
    }
  }

  return out;
}

export const NOTIFICATION_CLOUD_GRACE_PERIOD_MS = 15 * 60 * 1000;

export interface NotificationSyncGateState {
  hasCloudUser: boolean;
  dailyGateSettled: boolean;
  syncInFlight: boolean;
  todayKey: string;
  lastDailySyncDate: string | null;
  dailyGateClearedDate: string | null;
  nowMs: number;
  lastCheckWallMs: number;
  wakeGapThresholdMs?: number;
  awaitingCloudReconnect?: boolean;
  cloudWaitStartedAtMs?: number | null;
  gracePeriodMs?: number;
}

export type NotificationGateDecision =
  | { allow: true }
  | {
      allow: false;
      reason:
        | 'gate_closed'
        | 'sync_in_flight'
        | 'wake_gap'
        | 'needs_daily_sync'
        | 'awaiting_cloud_grace';
    };

/**
 * Guards automated notification evaluation against firing on stale local tasks
 * before a fresh cloud sync completes after app startup, midnight rollover, or
 * PC wake from sleep/hibernate. Holds notifications up to 15 minutes while
 * waiting for internet connectivity, then falls back to local tasks so reminders
 * are not silently lost during prolonged offline work.
 */
export function evaluateNotificationSyncGate(
  state: NotificationSyncGateState
): NotificationGateDecision {
  if (!state.dailyGateSettled) {
    return { allow: false, reason: 'gate_closed' };
  }
  if (!state.hasCloudUser) {
    return { allow: true };
  }
  if (state.syncInFlight) {
    return { allow: false, reason: 'sync_in_flight' };
  }
  const wakeThreshold = state.wakeGapThresholdMs ?? 60_000;
  if (state.lastCheckWallMs > 0 && state.nowMs - state.lastCheckWallMs > wakeThreshold) {
    return { allow: false, reason: 'wake_gap' };
  }
  if (state.awaitingCloudReconnect) {
    const graceMs = state.gracePeriodMs ?? NOTIFICATION_CLOUD_GRACE_PERIOD_MS;
    const waitStart = state.cloudWaitStartedAtMs;
    const elapsedMs = waitStart && waitStart > 0 ? Math.max(0, state.nowMs - waitStart) : 0;
    if (elapsedMs < graceMs) {
      return { allow: false, reason: 'awaiting_cloud_grace' };
    }
    return { allow: true };
  }
  if (
    state.lastDailySyncDate !== state.todayKey &&
    state.dailyGateClearedDate !== state.todayKey
  ) {
    return { allow: false, reason: 'needs_daily_sync' };
  }
  return { allow: true };
}

