import type { ActiveSnoozeItem, TaskItem } from '../types/taskflow';

export const ACTIVE_SNOOZES_STORAGE_KEY = 'TaskFlowPro_ActiveSnoozes_v1';
export const MAX_ACTIVE_SNOOZES = 40;
export const MAX_SNOOZE_MINUTES = 10080; // 7 days

export function clampSnoozeMinutes(minutes: unknown, fallback = 15): number {
  const num = Number(minutes);
  const resolved = Number.isFinite(num) && num > 0 ? num : fallback;
  return Math.max(1, Math.min(MAX_SNOOZE_MINUTES, Math.round(resolved)));
}

export function cleanSnoozeBaseTitle(rawTitle: string): string {
  const stripped = String(rawTitle || '').replace(/^Tunda\s+[^:]+:\s*/i, '').trim();
  return stripped || String(rawTitle || '').trim() || 'Pengingat Tugas';
}

export function sortActiveSnoozes(list: ActiveSnoozeItem[]): ActiveSnoozeItem[] {
  return [...list].sort((a, b) => a.wakeAt.localeCompare(b.wakeAt)).slice(0, MAX_ACTIVE_SNOOZES);
}

export function createActiveSnoozeItem(
  params: {
    id: string;
    taskId: string;
    title: string;
    body?: string;
    urgent?: boolean;
    kind: 'deadline' | 'reminder';
    minutes: number;
  },
  nowMs = Date.now()
): ActiveSnoozeItem {
  const safeMins = clampSnoozeMinutes(params.minutes, 15);
  return {
    id: params.id,
    taskId: params.taskId,
    title: cleanSnoozeBaseTitle(params.title),
    body: params.body || '',
    urgent: Boolean(params.urgent),
    kind: params.kind,
    minutes: safeMins,
    snoozedAt: new Date(nowMs).toISOString(),
    wakeAt: new Date(nowMs + safeMins * 60000).toISOString(),
  };
}

export function upsertActiveSnooze(
  list: ActiveSnoozeItem[],
  item: ActiveSnoozeItem
): ActiveSnoozeItem[] {
  return sortActiveSnoozes([item, ...list.filter((s) => s.taskId !== item.taskId)]);
}

export function extendActiveSnooze(
  list: ActiveSnoozeItem[],
  snoozeId: string,
  addMinutes = 15,
  nowMs = Date.now()
): { nextList: ActiveSnoozeItem[]; updated: ActiveSnoozeItem | null } {
  const target = list.find((s) => s.id === snoozeId);
  if (!target) return { nextList: list, updated: null };
  const safeAdd = clampSnoozeMinutes(addMinutes, 15);
  const baseMs = Math.max(nowMs, Date.parse(target.wakeAt) || nowMs);
  const updated: ActiveSnoozeItem = {
    ...target,
    minutes: Math.min(MAX_SNOOZE_MINUTES, target.minutes + safeAdd),
    wakeAt: new Date(baseMs + safeAdd * 60000).toISOString(),
  };
  const nextList = sortActiveSnoozes(list.map((s) => (s.id === snoozeId ? updated : s)));
  return { nextList, updated };
}

export function mergeActiveSnoozes(
  primary: ActiveSnoozeItem[],
  secondary: ActiveSnoozeItem[]
): ActiveSnoozeItem[] {
  const byTask = new Map<string, ActiveSnoozeItem>();
  for (const s of [...primary, ...secondary]) {
    const existing = byTask.get(s.taskId);
    if (!existing || s.wakeAt > existing.wakeAt) {
      byTask.set(s.taskId, s);
    }
  }
  return sortActiveSnoozes(Array.from(byTask.values()));
}

export function partitionDueSnoozes(
  list: ActiveSnoozeItem[],
  tasks: Pick<TaskItem, 'id' | 'status'>[],
  trashedTaskIds: Set<string>,
  nowMs = Date.now()
): {
  stillPending: ActiveSnoozeItem[];
  dueItems: ActiveSnoozeItem[];
  droppedStale: boolean;
} {
  const taskStatusMap = new Map(tasks.map((t) => [t.id, t.status]));
  const stillPending: ActiveSnoozeItem[] = [];
  const dueItems: ActiveSnoozeItem[] = [];
  let droppedStale = false;

  for (const item of list) {
    if (trashedTaskIds.has(item.taskId) || taskStatusMap.get(item.taskId) === 'completed') {
      droppedStale = true;
      continue;
    }
    const wakeMs = Date.parse(item.wakeAt);
    if (Number.isNaN(wakeMs) || wakeMs <= nowMs) {
      dueItems.push(item);
    } else {
      stillPending.push(item);
    }
  }

  return { stillPending, dueItems, droppedStale };
}

export function areSnoozeListsEqual(a: ActiveSnoozeItem[], b: ActiveSnoozeItem[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (item, idx) =>
        item.id === b[idx]?.id &&
        item.wakeAt === b[idx]?.wakeAt &&
        item.minutes === b[idx]?.minutes
    )
  );
}
