import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildOverdueKey,
  buildReminderFollowupKey,
  buildTriggerKey,
  collectSuppressedKeysOnUserReschedule,
  evaluateNotificationSyncGate,
  evaluateTaskNotificationPure,
  NOTIFICATION_CLOUD_GRACE_PERIOD_MS,
} from '../src/lib/notificationLogic.ts';
import { evaluateDueAndUrgentNotifications } from '../src/lib/notifications.ts';
import {
  formatOverdueBreakdown,
  getTaskDeadlineVisualState,
  getTaskOverdueKind,
  toDateStr,
} from '../src/lib/utils.ts';
import { APP_CHANGELOG } from '../src/data/changelog.ts';
import {
  APP_VERSION,
  DEFAULT_NOTIF_TEMPLATES,
  type TaskItem,
} from '../src/types/taskflow.ts';

function makeBaseTask(overrides: Partial<TaskItem> = {}): TaskItem {
  return {
    id: 'tsk_test_1',
    title: 'Bayar Tagihan Cloud',
    description: 'Cek invoice bulanan',
    category: 'Keuangan',
    subcategory: '',
    priority: 'high',
    hasDeadline: true,
    dueDate: '2026-12-21',
    dueTime: '09:00',
    hasReminder: false,
    reminderDate: null,
    reminderTime: null,
    recurrence: 'none',
    customIntervalValue: 1,
    customIntervalUnit: 'days',
    autoRegenerate: true,
    resetSubtasksOnRepeat: true,
    status: 'active',
    cycleCount: 1,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    completedAt: null,
    notifyOffsets: ['H-1', '1h', 'on_time'],
    customNotifs: [],
    tags: [],
    subtasks: [],
    ...overrides,
  };
}

describe('notificationLogic (Deduplication & Reschedule Suppression)', () => {
  it('emits ONLY overdue notification and suppresses missed H-n & Hari-H triggers for overdue deadline tasks', () => {
    // Task deadline was 2026-12-19 09:00, now is 2026-12-21 10:00 (2 days overdue)
    const overdueTask = makeBaseTask({
      id: 'tsk_overdue',
      dueDate: '2026-12-19',
      dueTime: '09:00',
      notifyOffsets: ['H-1', '1h', 'on_time'],
    });
    const nowMs = new Date('2026-12-21T10:00:00').getTime();

    const firstEval = evaluateTaskNotificationPure({
      task: overdueTask,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs,
    });

    assert.ok(firstEval.emit);
    assert.equal(firstEval.emit.key, buildOverdueKey('tsk_overdue', '2026-12-21'));
    assert.match(firstEval.emit.title, /^Terlambat:/);
    assert.equal(firstEval.emit.isUrgent, true);

    assert.ok(
      firstEval.suppressedKeys.includes(
        buildTriggerKey('tsk_overdue', 'deadline', '2026-12-19', '09:00', 'H-1')
      )
    );
    assert.ok(
      firstEval.suppressedKeys.includes(
        buildTriggerKey('tsk_overdue', 'deadline', '2026-12-19', '09:00', '1h')
      )
    );
    assert.ok(
      firstEval.suppressedKeys.includes(
        buildTriggerKey('tsk_overdue', 'deadline', '2026-12-19', '09:00', 'on_time')
      )
    );

    // Second evaluation same day after recording overdueKey + suppressedKeys emits nothing
    const nextSent: Record<string, string> = {
      [firstEval.emit.key]: new Date(nowMs).toISOString(),
    };
    for (const k of firstEval.suppressedKeys) {
      nextSent[k] = new Date(nowMs).toISOString();
    }
    const secondEval = evaluateTaskNotificationPure({
      task: overdueTask,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: nextSent,
      nowMs: nowMs + 60_000,
    });
    assert.equal(secondEval.emit, null);
  });

  it('picks only the latest due trigger when multiple upcoming deadline triggers passed simultaneously', () => {
    // Task due 2026-12-21 15:00; app opens at 2026-12-21 14:30 -> both 1d and 1h passed
    const task = makeBaseTask({
      id: 'tsk_multi_due',
      dueDate: '2026-12-21',
      dueTime: '15:00',
      notifyOffsets: ['H-1', '1h', 'on_time'],
    });
    const nowMs = new Date('2026-12-21T14:30:00').getTime();

    const res = evaluateTaskNotificationPure({
      task,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs,
    });

    assert.ok(res.emit);
    assert.equal(
      res.emit.key,
      buildTriggerKey('tsk_multi_due', 'deadline', '2026-12-21', '15:00', '1h')
    );
    assert.ok(
      res.suppressedKeys.includes(
        buildTriggerKey('tsk_multi_due', 'deadline', '2026-12-21', '15:00', 'H-1')
      )
    );
  });

  it('continues firing uncompleted reminders via daily followup without duplicating old triggers', () => {
    const remTask = makeBaseTask({
      id: 'tsk_rem_active',
      hasDeadline: false,
      dueDate: null,
      dueTime: null,
      hasReminder: true,
      reminderDate: '2026-12-19',
      reminderTime: '08:00',
      notifyOffsets: ['1h', 'on_time'],
    });
    const nowMs = new Date('2026-12-21T09:00:00').getTime();

    const res = evaluateTaskNotificationPure({
      task: remTask,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs,
    });

    assert.ok(res.emit);
    assert.equal(res.emit.isReminderFollowup, true);
    assert.equal(res.emit.key, buildReminderFollowupKey('tsk_rem_active', '2026-12-21'));
    assert.match(res.emit.title, /^Pengingat Aktif:/);

    const completedEval = evaluateTaskNotificationPure({
      task: { ...remTask, status: 'completed' },
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs,
    });
    assert.equal(completedEval.emit, null);
  });

  it('suppresses today H-n notifications on user reschedule while keeping future-day triggers active', () => {
    const now = new Date('2026-12-21T08:00:00');

    // Case A: Task due today (H-1 active) moved to tomorrow -> H-1 falls on today (2026-12-21), so suppress it!
    const prevToday = makeBaseTask({
      id: 'tsk_resched_1',
      dueDate: '2026-12-21',
      dueTime: '09:00',
      notifyOffsets: ['H-1', 'on_time'],
    });
    const movedTomorrow: TaskItem = {
      ...prevToday,
      dueDate: '2026-12-22',
    };

    const suppressed1 = collectSuppressedKeysOnUserReschedule(
      prevToday,
      movedTomorrow,
      DEFAULT_NOTIF_TEMPLATES,
      now
    );
    const tomorrowH1Key = buildTriggerKey('tsk_resched_1', 'deadline', '2026-12-22', '09:00', 'H-1');
    const tomorrowOnTimeKey = buildTriggerKey(
      'tsk_resched_1',
      'deadline',
      '2026-12-22',
      '09:00',
      'on_time'
    );
    assert.ok(suppressed1[tomorrowH1Key], 'H-1 falling today after moving to tomorrow must be suppressed');
    assert.equal(
      suppressed1[tomorrowOnTimeKey],
      undefined,
      'Hari-H tomorrow must remain active'
    );

    // Case B: H-7 moved +7 days forward -> H-7 falls today (suppressed); moved +8 days forward -> H-7 falls tomorrow (NOT suppressed)
    const prev7d = makeBaseTask({
      id: 'tsk_resched_7d',
      dueDate: '2026-12-21',
      dueTime: '09:00',
      notifyOffsets: ['H-7', 'on_time'],
    });
    const movedPlus7: TaskItem = { ...prev7d, dueDate: '2026-12-28' };
    const suppressedPlus7 = collectSuppressedKeysOnUserReschedule(
      prev7d,
      movedPlus7,
      DEFAULT_NOTIF_TEMPLATES,
      now
    );
    const plus7Key = buildTriggerKey('tsk_resched_7d', 'deadline', '2026-12-28', '09:00', 'H-7');
    assert.ok(suppressedPlus7[plus7Key], 'H-7 on +7d falls today so must be suppressed');

    const movedPlus8: TaskItem = { ...prev7d, dueDate: '2026-12-29' };
    const suppressedPlus8 = collectSuppressedKeysOnUserReschedule(
      prev7d,
      movedPlus8,
      DEFAULT_NOTIF_TEMPLATES,
      now
    );
    const plus8Key = buildTriggerKey('tsk_resched_7d', 'deadline', '2026-12-29', '09:00', 'H-7');
    assert.equal(
      suppressedPlus8[plus8Key],
      undefined,
      'H-7 on +8d falls tomorrow so must remain active'
    );

    // Case C: Non-schedule metadata edit should NOT suppress anything
    const renamedOnly: TaskItem = { ...prevToday, title: 'Judul Baru Saja' };
    const suppressedRename = collectSuppressedKeysOnUserReschedule(
      prevToday,
      renamedOnly,
      DEFAULT_NOTIF_TEMPLATES,
      now
    );
    assert.deepEqual(suppressedRename, {});
  });

  it('never emits H-1 or H-n notifications once today is already Hari-H (for both deadline and reminder)', () => {
    const deadlineHariH = makeBaseTask({
      id: 'tsk_dl_hari_h',
      dueDate: '2026-12-27',
      dueTime: '18:00',
      notifyOffsets: ['H-2', 'H-1', '1h', 'on_time'],
    });
    const morningOnHariH = new Date('2026-12-27T09:00:00').getTime();

    const dlRes = evaluateTaskNotificationPure({
      task: deadlineHariH,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs: morningOnHariH,
    });
    assert.equal(dlRes.emit, null, 'H-1 must NOT fire on Hari-H morning');
    assert.ok(
      dlRes.suppressedKeys.includes(
        buildTriggerKey('tsk_dl_hari_h', 'deadline', '2026-12-27', '18:00', 'H-1')
      )
    );
    assert.ok(
      dlRes.suppressedKeys.includes(
        buildTriggerKey('tsk_dl_hari_h', 'deadline', '2026-12-27', '18:00', 'H-2')
      )
    );

    // Same task evaluated on the actual H-1 calendar day after trigger time DOES emit H-1
    const onHMinus1 = new Date('2026-12-26T18:05:00').getTime();
    const hMinus1Res = evaluateTaskNotificationPure({
      task: deadlineHariH,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs: onHMinus1,
    });
    assert.ok(hMinus1Res.emit);
    assert.equal(
      hMinus1Res.emit.key,
      buildTriggerKey('tsk_dl_hari_h', 'deadline', '2026-12-27', '18:00', 'H-1')
    );

    // Reminder task on Hari-H morning also suppresses H-1 instead of firing H-1
    const reminderHariH = makeBaseTask({
      id: 'tsk_rem_hari_h',
      hasDeadline: false,
      dueDate: null,
      dueTime: null,
      hasReminder: true,
      reminderDate: '2026-12-27',
      reminderTime: '20:00',
      notifyOffsets: ['H-1', 'on_time'],
    });
    const remRes = evaluateTaskNotificationPure({
      task: reminderHariH,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs: morningOnHariH,
    });
    assert.equal(remRes.emit, null, 'Reminder H-1 must NOT fire on Hari-H morning');
    assert.ok(
      remRes.suppressedKeys.includes(
        buildTriggerKey('tsk_rem_hari_h', 'reminder', '2026-12-27', '20:00', 'H-1')
      )
    );

    // Once Hari-H arrives at 20:00, on_time still fires cleanly
    const onTimeHariH = new Date('2026-12-27T20:00:00').getTime();
    const onTimeRes = evaluateTaskNotificationPure({
      task: reminderHariH,
      templates: DEFAULT_NOTIF_TEMPLATES,
      sentNotifications: {},
      nowMs: onTimeHariH,
    });
    assert.ok(onTimeRes.emit);
    assert.equal(
      onTimeRes.emit.key,
      buildTriggerKey('tsk_rem_hari_h', 'reminder', '2026-12-27', '20:00', 'on_time')
    );
  });
});

describe('changelog, Windows updater, tray menu & sidebar cleanup', () => {
  it('contains valid changelog entries, current APP_VERSION semver, and silent relaunch command in Rust', () => {
    assert.ok(APP_CHANGELOG.length > 0 && APP_CHANGELOG.every((c) => /^\d+\.\d+\.\d+$/.test(c.version)));
    assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
    const rustSrc = readFileSync('src-tauri/src/lib.rs', 'utf8');
    assert.match(rustSrc, /launch_silent_windows_installer_and_relaunch/);
    assert.match(rustSrc, /taskflow:\/\/window-shown/);
    assert.match(rustSrc, /"check_update"/);
    assert.match(rustSrc, /emit_tray_action_silent\(app,\s*"check-update"\)/);
    assert.match(rustSrc, /emit_tray_action_silent\(app,\s*"sync"\)/);
    assert.match(rustSrc, /fn open_or_focus_update_popup/);
    assert.match(rustSrc, /async fn show_update_popup_window/);
    assert.match(rustSrc, /async fn check_github_release/);
    assert.match(rustSrc, /fn toggle_main_window_visibility/);
    assert.match(rustSrc, /fn reveal_popup_window/);
    assert.match(rustSrc, /__TASKFLOW_WINDOW__/);
    assert.match(rustSrc, /spawn_blocking\(move \|\| \{\s*open_or_focus_update_popup/);
    assert.doesNotMatch(rustSrc, /\.skip_taskbar\(true\)/);
    assert.match(rustSrc, /TrayIconEvent::DoubleClick/);
    assert.match(rustSrc, /window\.is_minimized\(\)/);

    const capsSrc = readFileSync('src-tauri/capabilities/default.json', 'utf8');
    assert.match(capsSrc, /"update-popup"/);

    const popupSrc = readFileSync('src/components/DesktopUpdatePopup.tsx', 'utf8');
    assert.match(popupSrc, /updateInfoRef/);
    assert.match(popupSrc, /recheckInFlightRef/);
    assert.doesNotMatch(popupSrc, /\},\s*\[dismissedWebVersion,\s*githubUpdateRepo,\s*updateInfo\]\)/);

    const updaterSrc = readFileSync('src/hooks/useAppUpdater.ts', 'utf8');
    assert.match(updaterSrc, /apkUpdateCheckingRef/);
    assert.doesNotMatch(updaterSrc, /checking:\s*true/);
    assert.match(updaterSrc, /tray_update_latest/);

    const bridgeSrc = readFileSync('src/lib/desktopBridge.ts', 'utf8');
    assert.match(bridgeSrc, /'check-update'/);
    assert.match(bridgeSrc, /showDesktopUpdatePopup/);

    const mainSrc = readFileSync('src/main.tsx', 'utf8');
    assert.match(mainSrc, /DesktopUpdatePopup/);
    assert.match(mainSrc, /__TASKFLOW_WINDOW__/);

    const appSrc = readFileSync('src/App.tsx', 'utf8');
    assert.doesNotMatch(appSrc, /<span>Log Perubahan<\/span>/);
    assert.doesNotMatch(appSrc, /Smart Reminder &amp; Sync · v\{APP_VERSION\}/);
    assert.match(appSrc, /action === 'check-update'/);
    assert.match(appSrc, /fromTray: true/);
    assert.match(appSrc, /reason: 'tray_sync'/);

    const androidWorkflow = readFileSync('.github/workflows/android-apk.yml', 'utf8');
    assert.match(androidWorkflow, /git fetch --tags --force/);
    assert.match(androidWorkflow, /src\/ src-tauri\/ android\//);
    assert.match(androidWorkflow, /auto-bump.*--invert-grep/);
    assert.match(androidWorkflow, /chore\(release\): auto-bump version/);
  });
});

describe('getTaskOverdueKind & formatOverdueBreakdown', () => {
  it('classifies overdue deadlines and strictly past-date reminder-only tasks', () => {
    const nowMs = new Date('2026-12-21T15:00:00').getTime();
    const todayStr = '2026-12-21';

    const overdueDeadline = makeBaseTask({
      id: 'dl_late',
      hasDeadline: true,
      dueDate: '2026-12-21',
      dueTime: '14:00',
    });
    assert.equal(getTaskOverdueKind(overdueDeadline, nowMs, todayStr), 'deadline');

    const missedReminder = makeBaseTask({
      id: 'rem_missed',
      hasDeadline: false,
      dueDate: null,
      dueTime: null,
      hasReminder: true,
      reminderDate: '2026-12-19',
      reminderTime: '09:00',
    });
    assert.equal(getTaskOverdueKind(missedReminder, nowMs, todayStr), 'reminder');

    const todayReminderPastTime = makeBaseTask({
      id: 'rem_today_past_time',
      hasDeadline: false,
      dueDate: null,
      dueTime: null,
      hasReminder: true,
      reminderDate: '2026-12-21',
      reminderTime: '08:00',
    });
    assert.equal(
      getTaskOverdueKind(todayReminderPastTime, nowMs, todayStr),
      null,
      'Reminder on today must NOT be classified as missed even after its time passes'
    );

    const completedMissedRem = { ...missedReminder, status: 'completed' as const };
    assert.equal(getTaskOverdueKind(completedMissedRem, nowMs, todayStr), null);

    assert.equal(formatOverdueBreakdown(3, 2), '3 DL · 2 Rem');
    assert.equal(formatOverdueBreakdown(3, 0), '3 DL');
    assert.equal(formatOverdueBreakdown(0, 2), '2 Rem');
    assert.equal(formatOverdueBreakdown(0, 0), '');
  });

  it('returns missed_reminder visual state for reminder-only task before today', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 2);
    const missedRem = makeBaseTask({
      id: 'rem_vis',
      hasDeadline: false,
      dueDate: null,
      dueTime: null,
      hasReminder: true,
      reminderDate: toDateStr(yesterday),
      reminderTime: '09:00',
    });
    assert.equal(getTaskDeadlineVisualState(missedRem, DEFAULT_NOTIF_TEMPLATES), 'missed_reminder');

    const overdueDl = makeBaseTask({
      id: 'dl_vis',
      hasDeadline: true,
      dueDate: toDateStr(yesterday),
      dueTime: '09:00',
    });
    assert.equal(getTaskDeadlineVisualState(overdueDl, DEFAULT_NOTIF_TEMPLATES), 'overdue');
  });
});

describe('concurrent overdue reminder deduplication', () => {
  it('emits a missed reminder dated the 19th strictly once across 3 simultaneous checks', async () => {
    const remTask = makeBaseTask({
      id: 'tsk_rem_19',
      hasDeadline: false,
      dueDate: null,
      dueTime: null,
      hasReminder: true,
      reminderDate: '2026-12-19',
      reminderTime: '09:00',
      notifyOffsets: ['1h', 'on_time'],
    });
    const nowMs = new Date('2026-12-21T10:00:00').getTime();
    let sharedSent: Record<string, string> = {};
    const dispatchedTags: string[] = [];

    const mockPush = async (_t: string, _b: string, tag: string) => {
      await new Promise((r) => setTimeout(r, 15));
      dispatchedTags.push(tag);
      return true;
    };

    const runOnce = () =>
      evaluateDueAndUrgentNotifications({
        tasks: [remTask],
        templates: DEFAULT_NOTIF_TEMPLATES,
        sentNotifications: sharedSent,
        soundEnabled: false,
        pushEnabled: true,
        nowMs,
        dispatchPushFn: mockPush as typeof import('../src/lib/notifications.ts').dispatchSystemPushNotification,
        onReserveSentKeys: (keys) => {
          sharedSent = { ...sharedSent, ...keys };
        },
      });

    const results = await Promise.all([runOnce(), runOnce(), runOnce()]);
    const totalInApp = results.reduce((sum, r) => sum + r.newInApp.length, 0);

    assert.equal(totalInApp, 1, 'Expected strictly 1 in-app notification across 3 concurrent runs');
    assert.equal(dispatchedTags.length, 1, 'Expected strictly 1 push dispatch across 3 concurrent runs');
    assert.equal(dispatchedTags[0], buildReminderFollowupKey('tsk_rem_19', '2026-12-21'));
  });
});

describe('evaluateNotificationSyncGate (sleep/hibernate wake protection)', () => {
  it('blocks notifications on wake gap, unsynced day rollover, in-flight sync, or closed gate', () => {
    const baseMs = new Date('2026-12-23T08:00:00').getTime();

    // Wake after sleep/hibernate (>60s jump) even on the same day
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-23',
        dailyGateClearedDate: '2026-12-23',
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 120_000,
      }),
      { allow: false, reason: 'wake_gap' }
    );

    // Day rolled over while app stayed open with yesterday's settled gate
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-22',
        dailyGateClearedDate: '2026-12-22',
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
      }),
      { allow: false, reason: 'needs_daily_sync' }
    );

    // Cloud sync currently in flight
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: true,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-23',
        dailyGateClearedDate: '2026-12-23',
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
      }),
      { allow: false, reason: 'sync_in_flight' }
    );

    // Gate explicitly closed
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: false,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-23',
        dailyGateClearedDate: '2026-12-23',
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
      }),
      { allow: false, reason: 'gate_closed' }
    );

    // Allowed after today's sync settled with normal 15s heartbeat
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-23',
        dailyGateClearedDate: '2026-12-23',
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
      }),
      { allow: true }
    );

    // Local-only user is never blocked by cloud wake gap
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: false,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: null,
        dailyGateClearedDate: null,
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 3_600_000,
      }),
      { allow: true }
    );

    // Holds notifications up to 15 minutes while awaiting cloud reconnect (startup, wake, or same-day wake)
    assert.equal(NOTIFICATION_CLOUD_GRACE_PERIOD_MS, 15 * 60 * 1000);
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-22',
        dailyGateClearedDate: null,
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
        awaitingCloudReconnect: true,
        cloudWaitStartedAtMs: baseMs - 14 * 60_000 - 59_000,
      }),
      { allow: false, reason: 'awaiting_cloud_grace' }
    );

    // Same-day wake while offline also holds until 15-minute grace completes or sync succeeds
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-23',
        dailyGateClearedDate: '2026-12-23',
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
        awaitingCloudReconnect: true,
        cloudWaitStartedAtMs: baseMs - 60_000,
      }),
      { allow: false, reason: 'awaiting_cloud_grace' }
    );

    // Releases to local fallback once 15-minute grace period has elapsed offline
    assert.deepEqual(
      evaluateNotificationSyncGate({
        hasCloudUser: true,
        dailyGateSettled: true,
        syncInFlight: false,
        todayKey: '2026-12-23',
        lastDailySyncDate: '2026-12-22',
        dailyGateClearedDate: null,
        nowMs: baseMs,
        lastCheckWallMs: baseMs - 15_000,
        awaitingCloudReconnect: true,
        cloudWaitStartedAtMs: baseMs - 15 * 60_000,
      }),
      { allow: true }
    );

    // App wires awaitingCloudReconnect and cloudWaitStartedAtMs into gate evaluation
    const appSrc = readFileSync('src/App.tsx', 'utf8');
    assert.match(appSrc, /awaitingCloudReconnect:\s*pendingOnlineAutoSyncRef\.current/);
    assert.match(appSrc, /cloudWaitStartedAtMs:\s*cloudWaitStartedAtMsRef\.current/);

    // firestoreSync read cap matches write cap (200 per firestore.rules) and prunes old daily keys
    const syncSrc = readFileSync('src/lib/firestoreSync.ts', 'utf8');
    assert.match(syncSrc, /d\.syncedSentNotifKeys\.filter\([\s\S]{0,120}\.slice\(0,\s*200\)/);
    assert.match(syncSrc, /\(__overdue__\|__reminder_followup__\)|__overdue__\|__reminder_followup__/);
  });
});

