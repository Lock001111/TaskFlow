import type { CompletedHistoryItem, TaskItem, TrashedTaskItem } from '../types/taskflow';
import { sanitizeId } from './utils';

export const DEFAULT_SAMPLE_TASK_TITLE = 'Contoh: Review Tagihan & Laporan Bulanan';
export const DEFAULT_TIMESTAMP_SKEW_MS = 1000;

export function parseTimestampMs(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function isSampleDefaultTask(task: TaskItem): boolean {
  return !task.ownerId && task.title.trim() === DEFAULT_SAMPLE_TASK_TITLE;
}

function isDeletedId(
  id: string,
  safeId: string,
  deletedIds?: Record<string, string>
): boolean {
  if (!deletedIds) return false;
  return Boolean(deletedIds[id] || deletedIds[safeId]);
}

export interface TaskMigrationPlan {
  toCreate: TaskItem[];
  toUpdate: TaskItem[];
  skippedSampleCount: number;
  skippedDeletedCount: number;
  skippedCloudTrashCount: number;
  conflictedLocalNewerIds: string[];
}

/**
 * Plans how local tasks should be merged into existing cloud tasks during login/re-sync.
 * - Never migrates tasks owned by a different user or listed in `deletedIds`.
 * - Skips the default guest sample task if the cloud account already has data.
 * - Creates local tasks missing from cloud (e.g. tasks A & B made before signing in while C & D exist on cloud).
 * - Updates existing cloud tasks when local `updatedAt` is strictly newer than cloud `updatedAt` (+ skew guard).
 * - Avoids resurrecting tasks already present in cloud trash unless the local edit is strictly newer than `deletedAt`.
 */
export function planTaskMigration(params: {
  localTasks: TaskItem[];
  cloudTasks: TaskItem[];
  cloudTrashedTasks?: TrashedTaskItem[];
  userId: string;
  deletedIds?: Record<string, string>;
  skewMs?: number;
}): TaskMigrationPlan {
  const {
    localTasks,
    cloudTasks,
    cloudTrashedTasks = [],
    userId,
    deletedIds,
    skewMs = DEFAULT_TIMESTAMP_SKEW_MS,
  } = params;

  const cloudById = new Map<string, TaskItem>();
  for (const ct of cloudTasks) {
    cloudById.set(sanitizeId(ct.id, 'tsk'), ct);
  }

  const trashById = new Map<string, TrashedTaskItem>();
  for (const tr of cloudTrashedTasks) {
    trashById.set(sanitizeId(tr.id, 'tsk'), tr);
  }

  const hasCloudData = cloudById.size > 0 || trashById.size > 0;
  const toCreate: TaskItem[] = [];
  const toUpdate: TaskItem[] = [];
  const conflictedLocalNewerIds: string[] = [];
  let skippedSampleCount = 0;
  let skippedDeletedCount = 0;
  let skippedCloudTrashCount = 0;
  const seenSafeIds = new Set<string>();

  for (const local of localTasks) {
    if (local.ownerId && local.ownerId !== userId) continue;
    const safeId = sanitizeId(local.id, 'tsk');
    if (seenSafeIds.has(safeId)) continue;
    seenSafeIds.add(safeId);

    if (isDeletedId(local.id, safeId, deletedIds)) {
      skippedDeletedCount += 1;
      continue;
    }

    if (hasCloudData && isSampleDefaultTask(local)) {
      skippedSampleCount += 1;
      continue;
    }

    const existingCloud = cloudById.get(safeId);
    if (!existingCloud) {
      const existingTrash = trashById.get(safeId);
      if (existingTrash) {
        const localMs = parseTimestampMs(local.updatedAt);
        const trashMs = parseTimestampMs(existingTrash.deletedAt || existingTrash.updatedAt);
        if (localMs <= trashMs + skewMs) {
          skippedCloudTrashCount += 1;
          continue;
        }
      }
      toCreate.push(local);
      continue;
    }

    const localMs = parseTimestampMs(local.updatedAt);
    const cloudMs = parseTimestampMs(existingCloud.updatedAt);
    if (localMs > cloudMs + skewMs) {
      toUpdate.push(local);
      conflictedLocalNewerIds.push(safeId);
    }
  }

  return {
    toCreate,
    toUpdate,
    skippedSampleCount,
    skippedDeletedCount,
    skippedCloudTrashCount,
    conflictedLocalNewerIds,
  };
}

/**
 * Selects local trashed tasks that do not exist yet in cloud trash or active cloud tasks.
 * Prevents resurrecting a task that was already restored on another device.
 */
export function planTrashMigration(params: {
  localTrash: TrashedTaskItem[];
  cloudTasks: TaskItem[];
  cloudTrash: TrashedTaskItem[];
  userId: string;
  deletedIds?: Record<string, string>;
  maxItems?: number;
}): TrashedTaskItem[] {
  const {
    localTrash,
    cloudTasks,
    cloudTrash,
    userId,
    deletedIds,
    maxItems = 100,
  } = params;

  const activeIds = new Set(cloudTasks.map((t) => sanitizeId(t.id, 'tsk')));
  const trashIds = new Set(cloudTrash.map((t) => sanitizeId(t.id, 'tsk')));
  const seen = new Set<string>();
  const out: TrashedTaskItem[] = [];

  for (const item of localTrash) {
    if (out.length >= maxItems) break;
    if (item.ownerId && item.ownerId !== userId) continue;
    const safeId = sanitizeId(item.id, 'tsk');
    if (seen.has(safeId)) continue;
    seen.add(safeId);
    if (isDeletedId(item.id, safeId, deletedIds)) continue;
    if (trashIds.has(safeId) || activeIds.has(safeId)) continue;
    out.push(item);
  }

  return out;
}

/**
 * Selects local completed/archived history items missing from cloud (immutable collections).
 */
export function planHistoryMigration(params: {
  localHistory: CompletedHistoryItem[];
  cloudHistory: CompletedHistoryItem[];
  userId: string;
  deletedIds?: Record<string, string>;
  maxItems?: number;
}): CompletedHistoryItem[] {
  const { localHistory, cloudHistory, userId, deletedIds, maxItems = 100 } = params;
  const existingIds = new Set(cloudHistory.map((h) => sanitizeId(h.id, 'hist')));
  const seen = new Set<string>();
  const out: CompletedHistoryItem[] = [];

  for (const item of localHistory) {
    if (out.length >= maxItems) break;
    if (item.ownerId && item.ownerId !== userId) continue;
    const safeId = sanitizeId(item.id, 'hist');
    if (seen.has(safeId)) continue;
    seen.add(safeId);
    if (isDeletedId(item.id, safeId, deletedIds)) continue;
    if (existingIds.has(safeId)) continue;
    out.push(item);
  }

  return out;
}

/**
 * Merges un-uploaded pending local tasks on top of incoming cloud tasks so a failed or
 * partial migration never silently overwrites local work created before login/reconnect.
 */
export function mergePendingWithCloudTasks(
  cloudTasks: TaskItem[],
  pendingLocalTasks: TaskItem[],
  deletedIds?: Record<string, string>,
  skewMs = DEFAULT_TIMESTAMP_SKEW_MS
): TaskItem[] {
  if (!pendingLocalTasks || pendingLocalTasks.length === 0) {
    return cloudTasks;
  }

  const byId = new Map<string, TaskItem>();
  for (const ct of cloudTasks) {
    byId.set(sanitizeId(ct.id, 'tsk'), ct);
  }

  let changed = false;
  for (const local of pendingLocalTasks) {
    const safeId = sanitizeId(local.id, 'tsk');
    if (isDeletedId(local.id, safeId, deletedIds)) continue;
    const existing = byId.get(safeId);
    if (!existing) {
      byId.set(safeId, local);
      changed = true;
      continue;
    }
    const localMs = parseTimestampMs(local.updatedAt);
    const cloudMs = parseTimestampMs(existing.updatedAt);
    if (localMs > cloudMs + skewMs) {
      byId.set(safeId, local);
      changed = true;
    }
  }

  if (!changed) return cloudTasks;
  return Array.from(byId.values()).sort(
    (a, b) => parseTimestampMs(b.createdAt) - parseTimestampMs(a.createdAt)
  );
}
