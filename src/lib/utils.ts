import type {
  CategoryGroup,
  CustomIntervalUnit,
  NotificationTemplate,
  Priority,
  RecurrenceType,
  TaskItem,
} from '../types/taskflow';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function hasValidDeadline(t: Pick<TaskItem, 'hasDeadline' | 'dueDate'> | null | undefined): boolean {
  return Boolean(t && t.hasDeadline !== false && t.dueDate);
}

export function parseDueTimestamp(t: Pick<TaskItem, 'hasDeadline' | 'dueDate' | 'dueTime'>): number | null {
  if (!hasValidDeadline(t) || !t.dueDate) return null;
  return new Date(`${t.dueDate}T${t.dueTime || '09:00'}:00`).getTime();
}

export function formatDisplayDate(dStr: string | null | undefined, tStr?: string | null): string {
  if (!dStr) return 'Tanpa Deadline';
  const f = new Date(`${dStr}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return tStr ? `${f} · ${tStr}` : f;
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getDeadlineCountdownLabel(task: TaskItem): string {
  if (task.status === 'completed') return 'SELESAI';
  if (!hasValidDeadline(task) || !task.dueDate) return 'TANPA DEADLINE';
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = task.dueDate.split('-').map(Number);
  const dueMidnight = new Date(y, m - 1, d).getTime();
  const diffDays = Math.round((dueMidnight - todayMidnight) / 86400000);
  const dueMs = parseDueTimestamp(task);
  if (dueMs !== null && now.getTime() > dueMs) {
    return diffDays < 0 ? `TERLAMBAT ${Math.abs(diffDays)} HARI` : 'MELEWATI JAM';
  }
  if (diffDays === 0) {
    if (dueMs !== null) {
      const diffMins = Math.max(0, Math.round((dueMs - now.getTime()) / 60000));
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
  if (!currentDateStr) return null;
  const [y, m, d] = currentDateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const n = Math.max(1, Number(customVal) || 1);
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
  return triggers;
}

export function getTaskDeadlineVisualState(
  task: TaskItem,
  templates: NotificationTemplate[]
): 'normal' | 'in_notif' | 'overdue' {
  if (task.status !== 'active' || !hasValidDeadline(task) || !task.dueDate) return 'normal';
  const nowMs = Date.now();
  const dueMs = parseDueTimestamp(task);
  if (dueMs !== null && nowMs > dueMs) return 'overdue';
  const todayStr = toDateStr(new Date());
  for (const tr of getTaskTriggerList(task, templates)) {
    if (tr.isDayUnit && tr.daysCount > 0) {
      const [y, m, d] = task.dueDate.split('-').map(Number);
      const td = new Date(y, m - 1, d);
      td.setDate(td.getDate() - tr.daysCount);
      if (todayStr >= toDateStr(td)) return 'in_notif';
    } else if (dueMs !== null && nowMs >= dueMs - tr.leadMs) {
      return 'in_notif';
    }
  }
  return 'normal';
}

export function formatTaskNotifySummary(t: TaskItem): string {
  return [
    ...(t.notifyOffsets || []),
    ...(t.customNotifs || []).map((c) => `-${c.value} ${c.unit === 'days' ? 'Hari' : 'Jam'}`),
  ].join(', ');
}

export function playChime(soundEnabled: boolean): void {
  if (!soundEnabled || typeof window === 'undefined') return;
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    g.gain.setValueAtTime(0.07, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.43);
  } catch {
    // Ignore audio context autoplay errors
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
