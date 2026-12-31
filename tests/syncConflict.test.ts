import test from 'node:test';
import assert from 'node:assert/strict';
import type { CompletedHistoryItem, TaskItem, TrashedTaskItem } from '../src/types/taskflow';
import {
  DEFAULT_SAMPLE_TASK_TITLE,
  mergePendingWithCloudTasks,
  planHistoryMigration,
  planTaskMigration,
  planTrashMigration,
} from '../src/lib/syncConflict';

function makeTask(overrides: Partial<TaskItem> & { id: string; title: string }): TaskItem {
  const baseTime = '2026-06-01T10:00:00.000Z';
  return {
    description: '',
    category: 'Umum',
    subcategory: '',
    priority: 'medium',
    hasDeadline: false,
    dueDate: null,
    dueTime: null,
    hasReminder: false,
    reminderDate: null,
    reminderTime: null,
    recurrence: 'none',
    customIntervalValue: 1,
    customIntervalUnit: 'days',
    autoRegenerate: false,
    resetSubtasksOnRepeat: true,
    notifyOffsets: [],
    customNotifs: [],
    subtasks: [],
    status: 'active',
    cycleCount: 1,
    createdAt: baseTime,
    updatedAt: baseTime,
    completedAt: null,
    ...overrides,
  };
}

function makeTrash(
  overrides: Partial<TrashedTaskItem> & { id: string; title: string; deletedAt: string }
): TrashedTaskItem {
  return {
    ...makeTask(overrides),
    deletedAt: overrides.deletedAt,
  };
}

function makeHistory(
  overrides: Partial<CompletedHistoryItem> & { id: string; taskId: string; title: string }
): CompletedHistoryItem {
  return {
    category: 'Umum',
    subcategory: '',
    priority: 'medium',
    hasDeadline: false,
    dueDate: null,
    dueTime: null,
    recurrence: 'none',
    customIntervalValue: 1,
    customIntervalUnit: 'days',
    cycleCount: 1,
    subtasksSummary: '0/0',
    subtasksSnapshot: [],
    completedAt: '2026-06-01T10:00:00.000Z',
    wasOnTime: true,
    ...overrides,
  };
}

test('planTaskMigration merges local A & B with existing cloud C & D', () => {
  const local = [
    makeTask({ id: 'task-a', title: 'Tugas A dari HP' }),
    makeTask({ id: 'task-b', title: 'Tugas B dari HP' }),
  ];
  const cloud = [
    makeTask({ id: 'task-c', title: 'Tugas C dari PC', ownerId: 'u1' }),
    makeTask({ id: 'task-d', title: 'Tugas D dari PC', ownerId: 'u1' }),
  ];

  const plan = planTaskMigration({ localTasks: local, cloudTasks: cloud, userId: 'u1' });
  assert.deepEqual(
    plan.toCreate.map((t) => t.id),
    ['task-a', 'task-b']
  );
  assert.equal(plan.toUpdate.length, 0);
});

test('planTaskMigration updates cloud task only when local updatedAt is strictly newer', () => {
  const local = [
    makeTask({
      id: 'shared-newer',
      title: 'Versi Lokal Lebih Baru',
      updatedAt: '2026-06-01T12:00:00.000Z',
    }),
    makeTask({
      id: 'shared-older',
      title: 'Versi Lokal Lama',
      updatedAt: '2026-06-01T09:00:00.000Z',
    }),
    makeTask({
      id: 'shared-skew',
      title: 'Selisih 500ms',
      updatedAt: '2026-06-01T10:00:00.500Z',
    }),
  ];
  const cloud = [
    makeTask({
      id: 'shared-newer',
      title: 'Versi Cloud Lama',
      ownerId: 'u1',
      updatedAt: '2026-06-01T10:00:00.000Z',
    }),
    makeTask({
      id: 'shared-older',
      title: 'Versi Cloud Lebih Baru',
      ownerId: 'u1',
      updatedAt: '2026-06-01T11:00:00.000Z',
    }),
    makeTask({
      id: 'shared-skew',
      title: 'Versi Cloud Sama',
      ownerId: 'u1',
      updatedAt: '2026-06-01T10:00:00.000Z',
    }),
  ];

  const plan = planTaskMigration({ localTasks: local, cloudTasks: cloud, userId: 'u1' });
  assert.equal(plan.toCreate.length, 0);
  assert.deepEqual(
    plan.toUpdate.map((t) => t.id),
    ['shared-newer']
  );
  assert.deepEqual(plan.conflictedLocalNewerIds, ['shared-newer']);
});

test('planTaskMigration skips sample task when cloud has data, other ownerId, deletedIds, and older trashed task', () => {
  const local = [
    makeTask({ id: 'sample-1', title: DEFAULT_SAMPLE_TASK_TITLE }),
    makeTask({ id: 'other-user', title: 'Milik User Lain', ownerId: 'u2' }),
    makeTask({ id: 'deleted-local', title: 'Sudah Dihapus' }),
    makeTask({
      id: 'trashed-old',
      title: 'Sudah Di Sampah Cloud',
      updatedAt: '2026-06-01T08:00:00.000Z',
    }),
    makeTask({
      id: 'trashed-edited',
      title: 'Diedit Setelah Dibuang',
      updatedAt: '2026-06-01T15:00:00.000Z',
    }),
  ];
  const cloud = [makeTask({ id: 'task-c', title: 'Existing', ownerId: 'u1' })];
  const cloudTrash = [
    makeTrash({
      id: 'trashed-old',
      title: 'Sudah Di Sampah Cloud',
      ownerId: 'u1',
      deletedAt: '2026-06-01T12:00:00.000Z',
    }),
    makeTrash({
      id: 'trashed-edited',
      title: 'Dibuang Lebih Awal',
      ownerId: 'u1',
      deletedAt: '2026-06-01T12:00:00.000Z',
    }),
  ];

  const plan = planTaskMigration({
    localTasks: local,
    cloudTasks: cloud,
    cloudTrashedTasks: cloudTrash,
    userId: 'u1',
    deletedIds: { 'deleted-local': '2026-06-01T12:00:00.000Z' },
  });

  assert.equal(plan.skippedSampleCount, 1);
  assert.equal(plan.skippedDeletedCount, 1);
  assert.equal(plan.skippedCloudTrashCount, 1);
  assert.deepEqual(
    plan.toCreate.map((t) => t.id),
    ['trashed-edited']
  );
});

test('planTrashMigration avoids resurrecting restored active cloud tasks and duplicates', () => {
  const localTrash = [
    makeTrash({ id: 't-new', title: 'Baru dibuang', deletedAt: '2026-06-01T10:00:00.000Z' }),
    makeTrash({ id: 't-active', title: 'Direstore di PC', deletedAt: '2026-06-01T10:00:00.000Z' }),
    makeTrash({ id: 't-dup', title: 'Sudah di cloud trash', deletedAt: '2026-06-01T10:00:00.000Z' }),
  ];
  const cloudTasks = [makeTask({ id: 't-active', title: 'Direstore di PC', ownerId: 'u1' })];
  const cloudTrash = [
    makeTrash({ id: 't-dup', title: 'Sudah di cloud trash', ownerId: 'u1', deletedAt: '2026-06-01T10:00:00.000Z' }),
  ];

  const res = planTrashMigration({ localTrash, cloudTasks, cloudTrash, userId: 'u1' });
  assert.deepEqual(
    res.map((t) => t.id),
    ['t-new']
  );
});

test('planHistoryMigration skips existing IDs, deletedIds, and other owners', () => {
  const localHistory = [
    makeHistory({ id: 'h-new', taskId: 't1', title: 'Baru' }),
    makeHistory({ id: 'h-dup', taskId: 't2', title: 'Duplikat' }),
    makeHistory({ id: 'h-del', taskId: 't3', title: 'Terhapus' }),
    makeHistory({ id: 'h-other', taskId: 't4', title: 'User Lain', ownerId: 'u2' }),
  ];
  const cloudHistory = [makeHistory({ id: 'h-dup', taskId: 't2', title: 'Duplikat', ownerId: 'u1' })];

  const res = planHistoryMigration({
    localHistory,
    cloudHistory,
    userId: 'u1',
    deletedIds: { 'h-del': '2026-06-01T10:00:00.000Z' },
  });
  assert.deepEqual(
    res.map((h) => h.id),
    ['h-new']
  );
});

test('mergePendingWithCloudTasks keeps un-uploaded local tasks A & B and newer local edits', () => {
  const cloudTasks = [
    makeTask({
      id: 'task-c',
      title: 'C Cloud',
      ownerId: 'u1',
      createdAt: '2026-06-01T08:00:00.000Z',
      updatedAt: '2026-06-01T08:00:00.000Z',
    }),
    makeTask({
      id: 'task-shared',
      title: 'Shared Cloud Lama',
      ownerId: 'u1',
      createdAt: '2026-06-01T09:00:00.000Z',
      updatedAt: '2026-06-01T09:00:00.000Z',
    }),
  ];
  const pendingLocal = [
    makeTask({
      id: 'task-a',
      title: 'A Lokal Belum Terunggah',
      createdAt: '2026-06-01T11:00:00.000Z',
      updatedAt: '2026-06-01T11:00:00.000Z',
    }),
    makeTask({
      id: 'task-shared',
      title: 'Shared Lokal Baru',
      createdAt: '2026-06-01T09:00:00.000Z',
      updatedAt: '2026-06-01T12:00:00.000Z',
    }),
  ];

  const merged = mergePendingWithCloudTasks(cloudTasks, pendingLocal);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'task-a');
  assert.equal(merged.find((t) => t.id === 'task-shared')?.title, 'Shared Lokal Baru');
  assert.equal(merged.find((t) => t.id === 'task-c')?.title, 'C Cloud');
});
