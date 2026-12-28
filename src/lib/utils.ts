import {
  MAX_TAG_LEN,
  MAX_TAGS,
  type CategoryGroup,
  type CustomIntervalUnit,
  type NotificationTemplate,
  type Priority,
  type QuickAddDefaultTimeMode,
  type RecurrenceType,
  type TaskGroupByMode,
  type TaskItem,
  type WorkspaceSettings,
} from '../types/taskflow';

export function uid(prefix = 'id'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'id';
  try {
    if (typeof crypto !== 'undefined') {
      if (typeof crypto.randomUUID === 'function') {
        return `${safePrefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
      }
      if (typeof crypto.getRandomValues === 'function') {
        const bytes = new Uint8Array(7);
        crypto.getRandomValues(bytes);
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        return `${safePrefix}_${Date.now().toString(36)}_${hex}`;
      }
    }
  } catch {
    // Fallback below if Web Crypto unavailable
  }
  return `${safePrefix}_${Date.now().toString(36)}_${performance.now().toString(36).replace('.', '')}`;
}

export function sanitizeId(raw: unknown, fallbackPrefix = 'id'): string {
  if (typeof raw !== 'string') return uid(fallbackPrefix);
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : uid(fallbackPrefix);
}

export function isValidDateStr(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidTimeStr(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{2}:\d{2}$/.test(s)) return false;
  const [h, m] = s.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export type { TaskGroupByMode };

export interface CategorySubgroup<T extends { category?: string; subcategory?: string }> {
  key: string;
  label: string;
  isUncategorizedSub: boolean;
  items: T[];
}

export interface CategoryGroupBucket<T extends { category?: string; subcategory?: string }> {
  key: string;
  label: string;
  color: string;
  totalCount: number;
  subgroups: CategorySubgroup<T>[];
}

export function sortSubcategoriesAlpha(subs: string[]): string[] {
  return [...subs].sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
}

export function groupItemsByCategoryAndSubcategory<
  T extends { category?: string; subcategory?: string },
>(items: T[], categories: CategoryGroup[]): CategoryGroupBucket<T>[] {
  const catOrder = new Map<string, number>();
  const catColorMap = new Map<string, string>();

  categories.forEach((c, idx) => {
    const key = c.name.trim().toLowerCase();
    catOrder.set(key, idx);
    catColorMap.set(key, c.color || '#64748b');
  });

  const bucketMap = new Map<
    string,
    {
      key: string;
      label: string;
      color: string;
      subMap: Map<string, CategorySubgroup<T>>;
    }
  >();

  items.forEach((item) => {
    const catLabel = (item.category || '').trim() || 'Umum';
    const catKey = catLabel.toLowerCase();
    let bucket = bucketMap.get(catKey);
    if (!bucket) {
      bucket = {
        key: catKey,
        label: catLabel,
        color: catColorMap.get(catKey) || getCategoryColor(categories, catLabel),
        subMap: new Map(),
      };
      bucketMap.set(catKey, bucket);
    }

    const rawSub = (item.subcategory || '').trim();
    const subKey = rawSub ? rawSub.toLowerCase() : '__none';
    const subLabel = rawSub || 'Tanpa Subkategori';
    let sg = bucket.subMap.get(subKey);
    if (!sg) {
      sg = {
        key: subKey,
        label: subLabel,
        isUncategorizedSub: !rawSub,
        items: [],
      };
      bucket.subMap.set(subKey, sg);
    }
    sg.items.push(item);
  });

  return Array.from(bucketMap.values())
    .sort((a, b) => {
      const oa = catOrder.has(a.key) ? catOrder.get(a.key)! : Number.MAX_SAFE_INTEGER;
      const ob = catOrder.has(b.key) ? catOrder.get(b.key)! : Number.MAX_SAFE_INTEGER;
      if (oa !== ob) return oa - ob;
      return a.label.localeCompare(b.label, 'id');
    })
    .map((b) => {
      const subgroups = Array.from(b.subMap.values()).sort((a, bSub) => {
        if (a.isUncategorizedSub && !bSub.isUncategorizedSub) return 1;
        if (!a.isUncategorizedSub && bSub.isUncategorizedSub) return -1;
        return a.label.localeCompare(bSub.label, 'id', { sensitivity: 'base' });
      });
      const totalCount = subgroups.reduce((acc, s) => acc + s.items.length, 0);
      return {
        key: b.key,
        label: b.label,
        color: b.color,
        totalCount,
        subgroups,
      };
    });
}

export function normalizeTag(raw: string): string {
  return raw
    .replace(/^#+/, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9_\-\u00C0-\u024F]/g, '')
    .toLowerCase()
    .slice(0, MAX_TAG_LEN);
}

export function sanitizeTagList(list: string[] | undefined): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const clean = normalizeTag(String(raw || ''));
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_TAGS) break;
    }
  }
  return out;
}

export function collectKnownTags(
  tasks: TaskItem[],
  categories: CategoryGroup[] = [],
  managedTags: string[] = []
): string[] {
  const set = new Set<string>();
  managedTags.forEach((tg) => {
    const clean = normalizeTag(tg);
    if (clean) set.add(clean);
  });
  categories.forEach((c) => {
    (c.tags || []).forEach((tg) => {
      const clean = normalizeTag(tg);
      if (clean) set.add(clean);
    });
  });
  tasks.forEach((t) => {
    (t.tags || []).forEach((tg) => {
      const clean = normalizeTag(tg);
      if (clean) set.add(clean);
    });
  });
  return Array.from(set).sort();
}

export function toDateStr(d: Date): string {
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return `${safe.getFullYear()}-${String(safe.getMonth() + 1).padStart(2, '0')}-${String(safe.getDate()).padStart(2, '0')}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function hasValidDeadline(t: Pick<TaskItem, 'hasDeadline' | 'dueDate'> | null | undefined): boolean {
  return Boolean(t && t.hasDeadline !== false && isValidDateStr(t.dueDate));
}

export function hasValidReminder(
  t: Pick<TaskItem, 'hasReminder' | 'reminderDate'> | null | undefined
): boolean {
  return Boolean(t && t.hasReminder === true && isValidDateStr(t.reminderDate));
}

export function hasActiveSchedule(
  t: Pick<TaskItem, 'hasDeadline' | 'dueDate' | 'hasReminder' | 'reminderDate'> | null | undefined
): boolean {
  return hasValidDeadline(t) || hasValidReminder(t);
}

export function getTaskScheduleInfo(
  t: Pick<TaskItem, 'hasDeadline' | 'dueDate' | 'dueTime' | 'hasReminder' | 'reminderDate' | 'reminderTime'> | null | undefined
): { mode: 'deadline' | 'reminder'; date: string; time: string } | null {
  if (!t) return null;
  if (hasValidDeadline(t) && isValidDateStr(t.dueDate)) {
    return { mode: 'deadline', date: t.dueDate, time: isValidTimeStr(t.dueTime) ? t.dueTime : '09:00' };
  }
  if (hasValidReminder(t) && isValidDateStr(t.reminderDate)) {
    return {
      mode: 'reminder',
      date: t.reminderDate,
      time: isValidTimeStr(t.reminderTime) ? t.reminderTime : '09:00',
    };
  }
  return null;
}

export function parseDueTimestamp(t: Pick<TaskItem, 'hasDeadline' | 'dueDate' | 'dueTime'>): number | null {
  if (!hasValidDeadline(t) || !isValidDateStr(t.dueDate)) return null;
  const safeTime = isValidTimeStr(t.dueTime) ? t.dueTime : '09:00';
  const ms = new Date(`${t.dueDate}T${safeTime}:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function parseReminderTimestamp(
  t: Pick<TaskItem, 'hasReminder' | 'reminderDate' | 'reminderTime'>
): number | null {
  if (!hasValidReminder(t) || !isValidDateStr(t.reminderDate)) return null;
  const safeTime = isValidTimeStr(t.reminderTime) ? t.reminderTime : '09:00';
  const ms = new Date(`${t.reminderDate}T${safeTime}:00`).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function parseEffectiveScheduleTimestamp(
  t: Pick<TaskItem, 'hasDeadline' | 'dueDate' | 'dueTime' | 'hasReminder' | 'reminderDate' | 'reminderTime'>
): number | null {
  return parseDueTimestamp(t) ?? parseReminderTimestamp(t);
}

export function formatDisplayDate(
  dStr: string | null | undefined,
  tStr?: string | null,
  fallback = 'Tanpa Deadline'
): string {
  if (!isValidDateStr(dStr)) return fallback;
  const parsed = new Date(`${dStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return fallback;
  const f = parsed.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return isValidTimeStr(tStr) ? `${f} · ${tStr}` : f;
}

export function formatCompactMobileDate(
  dStr: string | null | undefined,
  tStr?: string | null,
  fallback = 'Fleksibel',
  todayStrOverride?: string
): string {
  if (!isValidDateStr(dStr)) return fallback;
  const parsed = new Date(`${dStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return fallback;

  const todayRef =
    todayStrOverride && isValidDateStr(todayStrOverride)
      ? new Date(`${todayStrOverride}T00:00:00`)
      : new Date();
  const safeTodayStr = toDateStr(todayRef);
  const tomorrowStr = toDateStr(addDays(todayRef, 1));

  let dateLabel: string;
  if (dStr === safeTodayStr) {
    dateLabel = 'Hari ini';
  } else if (dStr === tomorrowStr) {
    dateLabel = 'Besok';
  } else {
    const shortDate = parsed.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
    });
    dateLabel =
      parsed.getFullYear() !== todayRef.getFullYear()
        ? `${shortDate} '${String(parsed.getFullYear()).slice(-2)}`
        : shortDate;
  }

  return isValidTimeStr(tStr) ? `${dateLabel} · ${tStr}` : dateLabel;
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getDeadlineCountdownLabel(task: TaskItem): string {
  if (task.status === 'completed') return 'SELESAI';

  const hasDl = hasValidDeadline(task) && Boolean(task.dueDate);
  const hasRem = !hasDl && hasValidReminder(task) && Boolean(task.reminderDate);

  if (!hasDl && !hasRem) return 'TANPA DEADLINE';

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetDate = hasDl ? task.dueDate! : task.reminderDate!;
  const [y, m, d] = targetDate.split('-').map(Number);
  const targetMidnight = new Date(y, m - 1, d).getTime();
  const diffDays = Math.round((targetMidnight - todayMidnight) / 86400000);
  const targetMs = hasDl ? parseDueTimestamp(task) : parseReminderTimestamp(task);

  if (hasRem) {
    if (diffDays < 0) {
      return `TERLEWAT ${Math.abs(diffDays)} HARI`;
    }
    if (targetMs !== null && now.getTime() > targetMs) {
      return 'PENGINGAT TIBA';
    }
    if (diffDays === 0) {
      if (targetMs !== null) {
        const diffMins = Math.max(0, Math.round((targetMs - now.getTime()) / 60000));
        if (diffMins <= 60) return `PENGINGAT ${diffMins} MENIT`;
        const diffHours = Math.round(diffMins / 60);
        return `PENGINGAT HARI INI (${diffHours}J)`;
      }
      return 'PENGINGAT HARI INI';
    }
    if (diffDays === 1) return 'PENGINGAT BESOK';
    return `PENGINGAT · ${diffDays} HARI LAGI`;
  }

  if (targetMs !== null && now.getTime() > targetMs) {
    return diffDays < 0 ? `TERLAMBAT ${Math.abs(diffDays)} HARI` : 'MELEWATI JAM';
  }
  if (diffDays === 0) {
    if (targetMs !== null) {
      const diffMins = Math.max(0, Math.round((targetMs - now.getTime()) / 60000));
      if (diffMins <= 60) return `${diffMins} MENIT LAGI`;
      const diffHours = Math.round(diffMins / 60);
      return `HARI INI (${diffHours} JAM)`;
    }
    return 'DEADLINE HARI INI';
  }
  if (diffDays === 1) return 'BESOK DEADLINE';
  return `${diffDays} HARI LAGI`;
}

export function computeNextDueDate(
  currentDateStr: string | null,
  recurrence: RecurrenceType | string,
  customVal = 1,
  customUnit: CustomIntervalUnit | string = 'days'
): string | null {
  if (!isValidDateStr(currentDateStr)) return null;
  const [y, m, d] = currentDateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return null;
  const n = Math.max(1, Math.min(3650, Math.round(Number(customVal) || 1)));
  const addMonths = (mAdd: number) => {
    dt.setDate(1);
    dt.setMonth(dt.getMonth() + mAdd);
    dt.setDate(Math.min(d, new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()));
  };
  if (recurrence === 'daily') dt.setDate(dt.getDate() + 1);
  else if (recurrence === 'weekly') dt.setDate(dt.getDate() + 7);
  else if (recurrence === 'monthly') addMonths(1);
  else if (recurrence === 'yearly') addMonths(12);
  else if (recurrence === 'custom') {
    if (customUnit === 'days') dt.setDate(dt.getDate() + n);
    else if (customUnit === 'weeks') dt.setDate(dt.getDate() + n * 7);
    else if (customUnit === 'months') addMonths(n);
    else if (customUnit === 'years') addMonths(n * 12);
  }
  return toDateStr(dt);
}

export function getRecurrenceLabel(
  rec: string,
  customVal = 1,
  customUnit = 'days'
): string {
  if (rec === 'custom') {
    const unitMap: Record<string, string> = {
      days: 'Hari',
      weeks: 'Minggu',
      months: 'Bulan',
      years: 'Tahun',
    };
    return `Tiap ${customVal || 1} ${unitMap[customUnit] || 'Hari'}`;
  }
  const map: Record<string, string> = {
    none: 'Sekali',
    daily: 'Harian',
    weekly: 'Mingguan',
    monthly: 'Bulanan',
    yearly: 'Tahunan',
  };
  return map[rec] || 'Sekali';
}

export function getPriorityMeta(p: Priority | string) {
  const map: Record<string, { label: string; weight: number; badgeClass: string }> = {
    critical: {
      label: 'Kritis',
      weight: 4,
      badgeClass: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
    },
    high: {
      label: 'Tinggi',
      weight: 3,
      badgeClass: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
    },
    medium: {
      label: 'Sedang',
      weight: 2,
      badgeClass: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800',
    },
    low: {
      label: 'Rendah',
      weight: 1,
      badgeClass: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    },
  };
  return map[p] || map.medium;
}

export function getCategoryColor(categories: CategoryGroup[], catName: string): string {
  return (
    categories.find((c) => c.name.toLowerCase() === (catName || '').toLowerCase())?.color ||
    '#64748b'
  );
}

export interface TriggerInfo {
  key: string;
  leadMs: number;
  label: string;
  isDayUnit: boolean;
  daysCount: number;
}

export function resolveOffsetInfo(
  offsetKey: string,
  templates: NotificationTemplate[]
): Omit<TriggerInfo, 'key'> | null {
  const tpl = templates.find((t) => t.key === offsetKey);
  if (tpl) {
    const mult = tpl.unit === 'days' ? 86400000 : tpl.unit === 'hours' ? 3600000 : 60000;
    return {
      leadMs: tpl.value * mult,
      label: tpl.label,
      isDayUnit: tpl.unit === 'days',
      daysCount: tpl.unit === 'days' ? tpl.value : 0,
    };
  }
  if (offsetKey === 'on_time') {
    return { leadMs: 0, label: 'Waktunya Sekarang!', isDayUnit: false, daysCount: 0 };
  }
  const dayMatch = /^H-(\d+)$/.exec(offsetKey);
  if (dayMatch) {
    const d = Number(dayMatch[1]);
    return { leadMs: d * 86400000, label: `H-${d}`, isDayUnit: true, daysCount: d };
  }
  const hourMatch = /^(\d+)h$/.exec(offsetKey);
  if (hourMatch) {
    const h = Number(hourMatch[1]);
    return { leadMs: h * 3600000, label: `${h} jam lagi`, isDayUnit: false, daysCount: 0 };
  }
  const minMatch = /^(\d+)m$/.exec(offsetKey);
  if (minMatch) {
    const m = Number(minMatch[1]);
    return { leadMs: m * 60000, label: `${m} menit lagi`, isDayUnit: false, daysCount: 0 };
  }
  return null;
}

export function getTaskTriggerList(
  task: TaskItem,
  templates: NotificationTemplate[]
): TriggerInfo[] {
  const triggers: TriggerInfo[] = [];
  (task.notifyOffsets || []).forEach((k) => {
    const info = resolveOffsetInfo(k, templates);
    if (info) triggers.push({ key: k, ...info });
  });
  (task.customNotifs || []).forEach((cn) => {
    const mult = cn.unit === 'days' ? 86400000 : 3600000;
    triggers.push({
      key: `custom_${cn.unit}_${cn.value}`,
      leadMs: cn.value * mult,
      label: `${cn.value} ${cn.unit === 'days' ? 'hari' : 'jam'} sebelum`,
      isDayUnit: cn.unit === 'days',
      daysCount: cn.unit === 'days' ? cn.value : 0,
    });
  });
  if (triggers.length === 0 && !hasValidDeadline(task) && hasValidReminder(task)) {
    triggers.push({
      key: 'on_time',
      leadMs: 0,
      label: 'Waktunya Sekarang!',
      isDayUnit: false,
      daysCount: 0,
    });
  }
  return triggers;
}

export type TaskOverdueKind = 'deadline' | 'reminder';

/**
 * Classifies an active task as:
 * - 'deadline' when it has a valid deadline whose timestamp is past `nowMs`
 * - 'reminder' when it is a reminder-only task whose reminder date is strictly before `todayStr`
 * - null otherwise
 */
export function getTaskOverdueKind(
  task: TaskItem,
  nowMs: number = Date.now(),
  todayStr: string = toDateStr(new Date(nowMs))
): TaskOverdueKind | null {
  if (task.status !== 'active') return null;
  if (hasValidDeadline(task) && Boolean(task.dueDate)) {
    const dueMs = parseDueTimestamp(task);
    return dueMs !== null && dueMs < nowMs ? 'deadline' : null;
  }
  if (hasValidReminder(task) && Boolean(task.reminderDate)) {
    return task.reminderDate! < todayStr ? 'reminder' : null;
  }
  return null;
}

/**
 * Formats a compact unboxed breakdown string (e.g. "3 DL · 2 Rem"), omitting zero counts.
 */
export function formatOverdueBreakdown(deadlineCount: number, reminderCount: number): string {
  const parts: string[] = [];
  if (deadlineCount > 0) parts.push(`${deadlineCount} DL`);
  if (reminderCount > 0) parts.push(`${reminderCount} Rem`);
  return parts.join(' · ');
}

export function getTaskDeadlineVisualState(
  task: TaskItem,
  templates: NotificationTemplate[]
): 'normal' | 'in_notif' | 'overdue' | 'missed_reminder' {
  if (task.status !== 'active') return 'normal';
  const nowMs = Date.now();
  const todayStr = toDateStr(new Date(nowMs));
  const overdueKind = getTaskOverdueKind(task, nowMs, todayStr);
  if (overdueKind === 'deadline') return 'overdue';
  if (overdueKind === 'reminder') return 'missed_reminder';

  const sched = getTaskScheduleInfo(task);
  if (!sched) return 'normal';

  const targetMs = new Date(`${sched.date}T${sched.time}:00`).getTime();
  if (Number.isNaN(targetMs)) return 'normal';

  for (const tr of getTaskTriggerList(task, templates)) {
    if (tr.isDayUnit && tr.daysCount > 0) {
      const [y, m, d] = sched.date.split('-').map(Number);
      const td = new Date(y, m - 1, d);
      td.setDate(td.getDate() - tr.daysCount);
      if (!Number.isNaN(td.getTime()) && todayStr >= toDateStr(td)) return 'in_notif';
    } else if (nowMs >= targetMs - tr.leadMs) {
      return 'in_notif';
    }
  }
  if (sched.mode === 'reminder' && nowMs >= targetMs) {
    return 'in_notif';
  }
  return 'normal';
}

export function formatTaskNotifySummary(t: TaskItem): string {
  return [
    ...(t.notifyOffsets || []),
    ...(t.customNotifs || []).map((c) => `-${c.value} ${c.unit === 'days' ? 'Hari' : 'Jam'}`),
  ].join(', ');
}

export function formatSnoozeLabel(minutesRaw: number | undefined): string {
  const mins = Math.max(1, Math.min(10080, Math.round(Number(minutesRaw) || 15)));
  if (mins === 1440) return 'Besok (24j)';
  if (mins > 1440 && mins % 1440 === 0) return `${mins / 1440} Hari`;
  if (mins >= 60 && mins % 60 === 0) return `${mins / 60} Jam`;
  if (mins > 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${h}j ${rem}m`;
  }
  return `${mins}m`;
}

export function resolveTaskSnoozeMinutes(
  task: Pick<TaskItem, 'category' | 'subcategory' | 'snoozeMinutes'> | null | undefined,
  categories: CategoryGroup[] = [],
  settings?: Pick<WorkspaceSettings, 'deadlineSnoozeMinutes' | 'reminderSnoozeMinutes'> | null,
  kind: 'deadline' | 'reminder' = 'deadline'
): number {
  const clamp = (val: unknown): number | null => {
    if (typeof val !== 'number' || Number.isNaN(val) || val <= 0) return null;
    return Math.max(1, Math.min(10080, Math.round(val)));
  };

  const taskSnooze = clamp(task?.snoozeMinutes);
  if (taskSnooze !== null) return taskSnooze;

  const catName = (task?.category || '').trim().toLowerCase();
  const subName = (task?.subcategory || '').trim();
  if (catName) {
    const matchedCat = categories.find((c) => c.name.trim().toLowerCase() === catName);
    if (matchedCat) {
      if (subName && matchedCat.subcategorySnoozeMinutes) {
        const subLower = subName.toLowerCase();
        const directSub = clamp(matchedCat.subcategorySnoozeMinutes[subName]);
        if (directSub !== null) return directSub;
        for (const [k, v] of Object.entries(matchedCat.subcategorySnoozeMinutes)) {
          if (k.trim().toLowerCase() === subLower) {
            const matchedSub = clamp(v);
            if (matchedSub !== null) return matchedSub;
          }
        }
      }
      const catSnooze = clamp(matchedCat.snoozeMinutes);
      if (catSnooze !== null) return catSnooze;
    }
  }

  const globalFallback =
    kind === 'reminder'
      ? settings?.reminderSnoozeMinutes ?? 60
      : settings?.deadlineSnoozeMinutes ?? 15;
  return clamp(globalFallback) ?? (kind === 'reminder' ? 60 : 15);
}

export interface QuickAddDefaultTimeConfig {
  quickAddDefaultTimeMode?: QuickAddDefaultTimeMode;
  quickAddDefaultTimeFixed?: string;
  quickAddDefaultTimeOffsetMinutes?: number;
}

export function resolveQuickAddDefaultDateTime(
  config?: QuickAddDefaultTimeConfig | null,
  now: Date = new Date()
): { date: string; time: string } {
  const mode: QuickAddDefaultTimeMode = config?.quickAddDefaultTimeMode || 'fixed';
  if (mode === 'fixed') {
    const fixed = isValidTimeStr(config?.quickAddDefaultTimeFixed)
      ? config!.quickAddDefaultTimeFixed!
      : '09:00';
    return { date: toDateStr(now), time: fixed };
  }
  let offsetMinutes = 0;
  if (mode === 'plus_1h') offsetMinutes = 60;
  else if (mode === 'plus_2h') offsetMinutes = 120;
  else if (mode === 'plus_3h') offsetMinutes = 180;
  else if (mode === 'custom_offset') {
    const raw = Number(config?.quickAddDefaultTimeOffsetMinutes);
    offsetMinutes = Number.isNaN(raw) ? 60 : Math.max(1, Math.min(1440, Math.round(raw)));
  }
  const target = new Date(now.getTime() + offsetMinutes * 60000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return {
    date: toDateStr(target),
    time: `${hh}:${mm}`,
  };
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AC();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playChime(
  soundEnabled: boolean,
  kind: 'deadline' | 'reminder' = 'deadline'
): void {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const scheduleNote = (
      startOffset: number,
      duration: number,
      freq: number,
      type: OscillatorType,
      peakGain: number
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      g.gain.setValueAtTime(0.0001, now + startOffset);
      g.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, now + startOffset + duration);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'reminder') {
      // Soft melodic reminder bell: C5 -> G5 (calm & distinct)
      scheduleNote(0, 0.34, 523.25, 'sine', 0.065);
      scheduleNote(0.18, 0.45, 783.99, 'sine', 0.06);
    } else {
      // Crisp urgent deadline chime: A5 -> C#6 -> E6
      scheduleNote(0, 0.2, 880, 'triangle', 0.075);
      scheduleNote(0.12, 0.22, 1108.73, 'triangle', 0.075);
      scheduleNote(0.24, 0.32, 1318.51, 'triangle', 0.08);
    }
  } catch {
    // Ignore audio context autoplay errors
  }
}

export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  const win =
    typeof window !== 'undefined'
      ? (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } })
      : null;
  const isNative = Boolean(win?.Capacitor?.isNativePlatform?.());
  if (isNative && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, {
        type: blob.type || 'application/octet-stream',
      });
      const navShare = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
      if (!navShare.canShare || navShare.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      // Fallback to anchor download below
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const LOWERCASE_ABBREVS = new Set([
  'a.n.',
  'a.n',
  's.d.',
  's.d',
  'd.a.',
  'd.a',
  'u.p.',
  'u.p',
  'u.b.',
  'u.b',
  'dll.',
  'dkk.',
  'dsb.',
  'tsb.',
]);

function formatSmartWordSegment(segment: string): string {
  if (!segment) return segment;
  if (/^(?:https?:\/\/|www\.)/i.test(segment) || segment.includes('@')) {
    return segment;
  }
  const strippedPunct = segment.replace(/^[^a-zA-Z\u00C0-\u024F0-9]+|[^a-zA-Z\u00C0-\u024F0-9.]+$/g, '');
  const lowerCheck = strippedPunct.toLowerCase();
  if (
    LOWERCASE_ABBREVS.has(lowerCheck) ||
    /^(?:[a-z]\.){2,}$/i.test(strippedPunct)
  ) {
    return segment;
  }

  let firstLetterIdx = -1;
  let hasUppercaseAfterFirst = false;
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    const isLetter = ch.toLowerCase() !== ch.toUpperCase();
    if (!isLetter) continue;
    if (firstLetterIdx === -1) {
      firstLetterIdx = i;
    } else if (ch !== ch.toLowerCase() && ch === ch.toUpperCase()) {
      hasUppercaseAfterFirst = true;
      break;
    }
  }

  if (firstLetterIdx === -1) return segment;
  // Preserve acronyms (PLN, PDF, KTP) or intentional mixed/uppercase (iPhone, GitHub, BAYAR)
  if (hasUppercaseAfterFirst) {
    return segment;
  }

  const firstUpper = segment[firstLetterIdx].toLocaleUpperCase('id-ID');
  return (
    segment.slice(0, firstLetterIdx) +
    firstUpper +
    segment.slice(firstLetterIdx + 1)
  );
}

export function smartTitleCase(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed
    .split(' ')
    .map((token) => {
      if (!token) return token;
      if (
        token.startsWith('#') ||
        token.startsWith('!') ||
        /^(?:https?:\/\/|www\.)/i.test(token) ||
        token.includes('@')
      ) {
        return token;
      }
      // Handle slash or hyphenated compounds (e.g. follow-up -> Follow-Up, kerja/meeting -> Kerja/Meeting)
      return token
        .split(/([/-])/)
        .map((part) => (part === '/' || part === '-' ? part : formatSmartWordSegment(part)))
        .join('');
    })
    .join(' ');
}

