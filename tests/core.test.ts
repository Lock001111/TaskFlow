import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickTaskInput, validateQuickPresetTrigger } from '../src/lib/quickParse.ts';
import {
  addDays,
  computeNextDueDate,
  formatCompactMobileDate,
  formatSnoozeLabel,
  isValidDateStr,
  isValidTimeStr,
  resolveTaskSnoozeMinutes,
  toDateStr,
} from '../src/lib/utils.ts';
import {
  clampSnoozeMinutes,
  cleanSnoozeBaseTitle,
  createActiveSnoozeItem,
  extendActiveSnooze,
  mergeActiveSnoozes,
  partitionDueSnoozes,
  upsertActiveSnooze,
} from '../src/lib/snoozeLogic.ts';
import { readFileSync } from 'node:fs';
import { isTauriDesktopRuntime } from '../src/lib/desktopBridge.ts';
import type { CategoryGroup } from '../src/types/taskflow.ts';

const SAMPLE_CATEGORIES: CategoryGroup[] = [
  {
    id: 'cat_work',
    name: 'Kerja',
    color: '#4f46e5',
    subcategories: ['Rapat', 'Laporan'],
    snoozeMinutes: 30,
    subcategorySnoozeMinutes: { Rapat: 10 },
    tags: ['kantor'],
  },
  {
    id: 'cat_home',
    name: 'Pribadi',
    color: '#10b981',
    subcategories: ['Belanja'],
  },
];

describe('quickParse (Indonesian Quick-Add Parser)', () => {
  it('parses natural time-of-day phrases accurately', () => {
    const res1 = parseQuickTaskInput('Rapat tim 3 sore', SAMPLE_CATEGORIES);
    assert.equal(res1.dueTime, '15:00');
    assert.equal(res1.hasDeadline, true);
    assert.equal(res1.explicitSchedule, 'deadline');

    const res2 = parseQuickTaskInput('Telepon klien 3 sore lebih 15 menit', SAMPLE_CATEGORIES);
    assert.equal(res2.dueTime, '15:15');

    const res3 = parseQuickTaskInput('Minum obat 8 pagi', SAMPLE_CATEGORIES);
    assert.equal(res3.dueTime, '08:00');

    const res4 = parseQuickTaskInput('Evaluasi harian 7 malam', SAMPLE_CATEGORIES);
    assert.equal(res4.dueTime, '19:00');

    const res5 = parseQuickTaskInput('Berangkat jam 7 kurang 15', SAMPLE_CATEGORIES);
    assert.equal(res5.dueTime, '06:45');

    const res6 = parseQuickTaskInput('Cek email setengah 9 pagi', SAMPLE_CATEGORIES);
    assert.equal(res6.dueTime, '08:30');
  });

  it('distinguishes reminder-only, deadline, no-deadline, and unspecified schedules', () => {
    const rem = parseQuickTaskInput('ingatkan bayar listrik besok 09:00', SAMPLE_CATEGORIES);
    assert.equal(rem.explicitSchedule, 'reminder');
    assert.equal(rem.hasReminder, true);
    assert.equal(rem.hasDeadline, false);
    assert.equal(rem.reminderTime, '09:00');

    const noDl = parseQuickTaskInput('Rapikan arsip tanpa deadline', SAMPLE_CATEGORIES);
    assert.equal(noDl.explicitSchedule, 'none');
    assert.equal(noDl.hasDeadline, false);
    assert.equal(noDl.hasReminder, false);

    const unspec = parseQuickTaskInput('Beli kopi', SAMPLE_CATEGORIES);
    assert.equal(unspec.explicitSchedule, 'unspecified');
    assert.equal(unspec.hasDeadline, false);
    assert.equal(unspec.hasReminder, false);
    assert.equal(unspec.title, 'Beli Kopi');
  });

  it('extracts priority, category/subcategory, tags, and recurrence while keeping clean title', () => {
    const res = parseQuickTaskInput(
      'kirim rekap bulanan !tinggi #Kerja/Laporan #keuangan 2026-05-15 14:30',
      SAMPLE_CATEGORIES
    );
    assert.equal(res.priority, 'high');
    assert.equal(res.category, 'Kerja');
    assert.equal(res.subcategory, 'Laporan');
    assert.equal(res.recurrence, 'monthly');
    assert.equal(res.dueDate, '2026-05-15');
    assert.equal(res.dueTime, '14:30');
    assert.ok(res.tags.includes('keuangan'));
    assert.ok(res.tags.includes('kantor'));
    assert.equal(res.title, 'Kirim Rekap');
  });

  it('distinguishes besok + weekday from standalone besok', () => {
    const now = new Date();
    const tomorrow = toDateStr(addDays(now, 1));
    const diffTue = (2 - now.getDay() + 7) % 7 || 7;
    const expectedTuesday = toDateStr(addDays(now, diffTue));

    const solo = parseQuickTaskInput('Bayar internet besok 09:00', SAMPLE_CATEGORIES);
    assert.equal(solo.dueDate, tomorrow);
    assert.equal(solo.title, 'Bayar Internet');

    const combo = parseQuickTaskInput('Diskusi proyek besok selasa 10:00', SAMPLE_CATEGORIES);
    assert.equal(combo.dueDate, expectedTuesday);
    assert.equal(combo.dueTime, '10:00');
    assert.equal(combo.title, 'Diskusi Proyek');

    const withBareSub = parseQuickTaskInput('Rapat tim besok selasa 10:00', SAMPLE_CATEGORIES);
    assert.equal(withBareSub.category, 'Kerja');
    assert.equal(withBareSub.subcategory, 'Rapat');
    assert.equal(withBareSub.dueDate, expectedTuesday);
    assert.equal(withBareSub.title, 'Tim');

    const presetCheck = validateQuickPresetTrigger(
      'besok selasa 09:00',
      'deadline',
      SAMPLE_CATEGORIES,
      []
    );
    assert.equal(presetCheck.valid, true);
  });

  it('parses N-unit offsets, besok lusa, period boundaries, and chained last-wins dates/times', () => {
    const now = new Date();
    const lusaExpected = toDateStr(addDays(now, 2));
    const lusaRes = parseQuickTaskInput('Bayar paket besok lusa', SAMPLE_CATEGORIES);
    assert.equal(lusaRes.dueDate, lusaExpected);
    assert.equal(lusaRes.hasDeadline, true);
    assert.equal(lusaRes.title, 'Bayar Paket');

    const weeksRes = parseQuickTaskInput('Kontrol dokter 3 minggu lagi', SAMPLE_CATEGORIES);
    assert.equal(weeksRes.dueDate, toDateStr(addDays(now, 21)));
    assert.equal(weeksRes.title, 'Kontrol Dokter');

    const monthsRes = parseQuickTaskInput('Servis rutin 5 bulan lagi', SAMPLE_CATEGORIES);
    const monthsTarget = new Date(now.getFullYear(), now.getMonth() + 5, 1);
    monthsTarget.setDate(
      Math.min(now.getDate(), new Date(monthsTarget.getFullYear(), monthsTarget.getMonth() + 1, 0).getDate())
    );
    assert.equal(monthsRes.dueDate, toDateStr(monthsTarget));

    const nextMonthRes = parseQuickTaskInput('Evaluasi bulan depan', SAMPLE_CATEGORIES);
    const nmTarget = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    nmTarget.setDate(
      Math.min(now.getDate(), new Date(nmTarget.getFullYear(), nmTarget.getMonth() + 1, 0).getDate())
    );
    assert.equal(nextMonthRes.dueDate, toDateStr(nmTarget));

    const nextYearRes = parseQuickTaskInput('Perpanjang paspor tahun depan', SAMPLE_CATEGORIES);
    const nyTarget = new Date(now.getFullYear(), now.getMonth() + 12, 1);
    nyTarget.setDate(
      Math.min(now.getDate(), new Date(nyTarget.getFullYear(), nyTarget.getMonth() + 1, 0).getDate())
    );
    assert.equal(nextYearRes.dueDate, toDateStr(nyTarget));

    // Period boundaries
    const diffSat = (6 - now.getDay() + 7) % 7;
    assert.equal(
      parseQuickTaskInput('Berbenah akhir minggu', SAMPLE_CATEGORIES).dueDate,
      toDateStr(addDays(now, diffSat))
    );
    assert.equal(
      parseQuickTaskInput('Tutup buku akhir bulan', SAMPLE_CATEGORIES).dueDate,
      toDateStr(new Date(now.getFullYear(), now.getMonth() + 1, 0))
    );
    assert.equal(
      parseQuickTaskInput('Arsip tahunan akhir tahun', SAMPLE_CATEGORIES).dueDate,
      `${now.getFullYear()}-12-31`
    );
    const diffMon = (1 - now.getDay() + 7) % 7 || 7;
    assert.equal(
      parseQuickTaskInput('Plan awal minggu', SAMPLE_CATEGORIES).dueDate,
      toDateStr(addDays(now, diffMon))
    );
    assert.equal(
      parseQuickTaskInput('Cek tagihan awal bulan', SAMPLE_CATEGORIES).dueDate,
      toDateStr(new Date(now.getFullYear(), now.getMonth() + 1, 1))
    );
    assert.equal(
      parseQuickTaskInput('Target awal tahun', SAMPLE_CATEGORIES).dueDate,
      `${now.getFullYear() + 1}-01-01`
    );

    // Chained last-wins strips ALL date/time tokens from title
    const chainedDate = parseQuickTaskInput('Kirim berkas besok 3 bulan lagi', SAMPLE_CATEGORIES);
    const chainedTarget = new Date(now.getFullYear(), now.getMonth() + 3, 1);
    chainedTarget.setDate(
      Math.min(now.getDate(), new Date(chainedTarget.getFullYear(), chainedTarget.getMonth() + 1, 0).getDate())
    );
    assert.equal(chainedDate.dueDate, toDateStr(chainedTarget));
    assert.equal(chainedDate.title, 'Kirim Berkas');

    const chainedTime = parseQuickTaskInput('Call vendor jam 9 jam 14:30', SAMPLE_CATEGORIES);
    assert.equal(chainedTime.dueTime, '14:30');
    assert.equal(chainedTime.title, 'Call Vendor');

    // Distinction: "<weekday> minggu depan" vs "hari minggu depan" / "<weekday> depan"
    const isoOffset = (now.getDay() + 6) % 7;
    const nextMonday = addDays(addDays(now, -isoOffset), 7);
    const tueNextCalWeek = toDateStr(addDays(nextMonday, 1));
    assert.equal(
      parseQuickTaskInput('Presentasi selasa minggu depan', SAMPLE_CATEGORIES).dueDate,
      tueNextCalWeek
    );
    const sunDiff = (0 - now.getDay() + 7) % 7 || 7;
    assert.equal(
      parseQuickTaskInput('Jalan pagi hari minggu depan', SAMPLE_CATEGORIES).dueDate,
      toDateStr(addDays(now, sunDiff))
    );
  });

  it('parses custom recurrence, weekday cycles, day-of-month cycles, and defaults to deadline', () => {
    const now = new Date();
    const todayStr = toDateStr(now);

    const custDays = parseQuickTaskInput('Ganti filter setiap 5 hari', SAMPLE_CATEGORIES);
    assert.equal(custDays.recurrence, 'custom');
    assert.equal(custDays.customIntervalValue, 5);
    assert.equal(custDays.customIntervalUnit, 'days');
    assert.equal(custDays.hasDeadline, true);
    assert.equal(custDays.hasReminder, false);
    assert.equal(custDays.dueDate, todayStr);
    assert.equal(custDays.title, 'Ganti Filter');

    const custMonths = parseQuickTaskInput('Notif servis setiap 5 bulan', SAMPLE_CATEGORIES);
    assert.equal(custMonths.recurrence, 'custom');
    assert.equal(custMonths.customIntervalValue, 5);
    assert.equal(custMonths.customIntervalUnit, 'months');
    assert.equal(custMonths.hasReminder, true);
    assert.equal(custMonths.hasDeadline, false);
    assert.equal(custMonths.title, 'Servis');

    const weeklyToday = parseQuickTaskInput('Backup database setiap minggu', SAMPLE_CATEGORIES);
    assert.equal(weeklyToday.recurrence, 'weekly');
    assert.equal(weeklyToday.hasDeadline, true);
    assert.equal(weeklyToday.dueDate, todayStr);

    const everySunday = parseQuickTaskInput('Olahraga setiap hari minggu', SAMPLE_CATEGORIES);
    const sunDiffSameOrNext = (0 - now.getDay() + 7) % 7;
    assert.equal(everySunday.recurrence, 'weekly');
    assert.equal(everySunday.dueDate, toDateStr(addDays(now, sunDiffSameOrNext)));
    assert.equal(everySunday.title, 'Olahraga');

    const notifKeyword = parseQuickTaskInput('Notifikasi bayar air setiap tanggal 15', SAMPLE_CATEGORIES);
    assert.equal(notifKeyword.recurrence, 'monthly');
    assert.equal(notifKeyword.hasReminder, true);
    assert.equal(notifKeyword.hasDeadline, false);
    assert.ok(notifKeyword.reminderDate?.endsWith('-15'));
  });

  it('rolls past day/month (without year) and past time-only inputs forward to the next upcoming occurrence', () => {
    const fixedNow = new Date('2026-12-23T17:05:00');

    // Past day+month without year rolls to next year across all 3 formats
    assert.equal(
      parseQuickTaskInput('Bayar pajak 5 Jan', SAMPLE_CATEGORIES, [], null, fixedNow).dueDate,
      '2027-01-05'
    );
    assert.equal(
      parseQuickTaskInput('Bayar pajak Jan 5', SAMPLE_CATEGORIES, [], null, fixedNow).dueDate,
      '2027-01-05'
    );
    assert.equal(
      parseQuickTaskInput('Bayar pajak 5/1', SAMPLE_CATEGORIES, [], null, fixedNow).dueDate,
      '2027-01-05'
    );

    // Leap day rolls forward to next leap year (2028)
    assert.equal(
      parseQuickTaskInput('Ulang tahun 29 Feb', SAMPLE_CATEGORIES, [], null, fixedNow).dueDate,
      '2028-02-29'
    );

    // Upcoming day+month stays in current year
    assert.equal(
      parseQuickTaskInput('Tutup buku 30 Des', SAMPLE_CATEGORIES, [], null, fixedNow).dueDate,
      '2026-12-30'
    );

    // Today's day+month without year: past time -> next year, future time -> stays today
    const sameDayPastTime = parseQuickTaskInput(
      'Rapat 23 Des 09:00',
      SAMPLE_CATEGORIES,
      [],
      null,
      fixedNow
    );
    assert.equal(sameDayPastTime.dueDate, '2027-12-23');
    assert.equal(sameDayPastTime.dueTime, '09:00');

    const sameDayFutureTime = parseQuickTaskInput(
      'Rapat 23 Des 20:00',
      SAMPLE_CATEGORIES,
      [],
      null,
      fixedNow
    );
    assert.equal(sameDayFutureTime.dueDate, '2026-12-23');
    assert.equal(sameDayFutureTime.dueTime, '20:00');

    // Explicit year is preserved verbatim
    assert.equal(
      parseQuickTaskInput('Arsip 5 Jan 2026', SAMPLE_CATEGORIES, [], null, fixedNow).dueDate,
      '2026-01-05'
    );

    // Time-only without date: past time -> tomorrow, future time -> today
    const pastTimeOnly = parseQuickTaskInput(
      'Minum obat 08:00',
      SAMPLE_CATEGORIES,
      [],
      null,
      fixedNow
    );
    assert.equal(pastTimeOnly.dueDate, '2026-12-24');
    assert.equal(pastTimeOnly.dueTime, '08:00');

    const futureTimeOnly = parseQuickTaskInput(
      'Ingatkan evaluasi 19:30',
      SAMPLE_CATEGORIES,
      [],
      null,
      fixedNow
    );
    assert.equal(futureTimeOnly.reminderDate, '2026-12-23');
    assert.equal(futureTimeOnly.reminderTime, '19:30');

    // Keyword-only with default fixed time 09:00 already passed -> tomorrow 09:00
    const keywordOnlyPastDefault = parseQuickTaskInput(
      'Reminder cek server',
      SAMPLE_CATEGORIES,
      [],
      { quickAddDefaultTimeMode: 'fixed', quickAddDefaultTimeFixed: '09:00' },
      fixedNow
    );
    assert.equal(keywordOnlyPastDefault.reminderDate, '2026-12-24');
    assert.equal(keywordOnlyPastDefault.reminderTime, '09:00');

    // Verify Android native widget QuickTaskParser.java mirrors the exact same rollover & weekly/weekday logic
    const javaParserSrc = readFileSync(
      'android/app/src/main/java/com/taskflowpro/app/widget/QuickTaskParser.java',
      'utf8'
    );
    assert.match(javaParserSrc, /resolveUpcomingDayMonthDate/);
    assert.match(javaParserSrc, /resolveNextYearSameMonthDay/);
    assert.match(javaParserSrc, /isDateTimePastOrNow/);
    assert.match(javaParserSrc, /winningDate\.hasImplicitYear/);
    assert.match(javaParserSrc, /"minggu"\.equals\(wdToken\)\s*\|\|\s*hasExplicitHari/);

    // Verify widget Terlambat/Terlewat parity across JS bridge & Android widget files
    const nativeBridgeSrc = readFileSync('src/lib/nativeBridge.ts', 'utf8');
    const cloudSyncWidgetSrc = readFileSync(
      'android/app/src/main/java/com/taskflowpro/app/widget/WidgetCloudSyncHelper.java',
      'utf8'
    );
    assert.match(nativeBridgeSrc, /overdueDeadlineCount/);
    assert.match(nativeBridgeSrc, /overdueReminderCount/);
    assert.match(nativeBridgeSrc, /getTaskOverdueKind/);
    assert.match(cloudSyncWidgetSrc, /overdueDeadlineCount/);
    assert.match(cloudSyncWidgetSrc, /overdueReminderCount/);
    assert.match(cloudSyncWidgetSrc, /isMissedReminder/);

    // Verify widget chip override preservation on import into App
    const widgetActivitySrc = readFileSync(
      'android/app/src/main/java/com/taskflowpro/app/widget/WidgetQuickAddActivity.java',
      'utf8'
    );
    const appSrc = readFileSync('src/App.tsx', 'utf8');
    assert.match(widgetActivitySrc, /pendingObj\.put\("scheduleOverridden"/);
    assert.match(appSrc, /const scheduleLocked = Boolean\(wt\.scheduleOverridden\)/);

    // Verify widget last-sync status display & midnight rollover trigger wiring
    const widgetPrefsSrc = readFileSync(
      'android/app/src/main/java/com/taskflowpro/app/widget/WidgetPrefs.java',
      'utf8'
    );
    const midnightSrc = readFileSync(
      'android/app/src/main/java/com/taskflowpro/app/widget/WidgetMidnightReceiver.java',
      'utf8'
    );
    const manifestSrc = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
    const mainActivitySrc = readFileSync(
      'android/app/src/main/java/com/taskflowpro/app/MainActivity.java',
      'utf8'
    );
    assert.match(widgetPrefsSrc, /formatLastSyncLabel/);
    assert.match(widgetPrefsSrc, /rolloverSnapshotForNewDay/);
    assert.match(widgetPrefsSrc, /SYNC_STATUS_AUTH_EXPIRED/);
    assert.match(midnightSrc, /scheduleNextMidnightRefresh/);
    assert.match(midnightSrc, /rolloverSnapshotForNewDay/);
    assert.match(manifestSrc, /WidgetMidnightReceiver/);
    assert.match(manifestSrc, /android\.intent\.action\.DATE_CHANGED/);
    assert.match(mainActivitySrc, /WidgetMidnightReceiver\.scheduleNextMidnightRefresh/);
    assert.match(cloudSyncWidgetSrc, /WidgetMidnightReceiver\.scheduleNextMidnightRefresh/);

    const widgetPairs: [string, string, string][] = [
      ['widget_task_list.xml', 'TaskListWidgetProvider.java', 'widget_last_sync'],
      ['widget_task_compact.xml', 'TaskCompactWidgetProvider.java', 'widget_compact_last_sync'],
      ['widget_task_group.xml', 'TaskGroupWidgetProvider.java', 'widget_group_last_sync'],
      ['widget_quick_add.xml', 'QuickAddWidgetProvider.java', 'widget_qa_last_sync'],
    ];
    for (const [xmlFile, javaFile, viewId] of widgetPairs) {
      const xml = readFileSync(`android/app/src/main/res/layout/${xmlFile}`, 'utf8');
      const java = readFileSync(
        `android/app/src/main/java/com/taskflowpro/app/widget/${javaFile}`,
        'utf8'
      );
      assert.match(xml, new RegExp(`@\\+id/${viewId}`));
      assert.match(java, new RegExp(`R\\.id\\.${viewId}`));
      assert.match(java, /formatLastSyncLabel/);
    }
  });
});

describe('utils (Recurrence, Date Validation, Snooze Resolution)', () => {
  it('validates ISO date strings and HH:mm time strings', () => {
    assert.equal(isValidDateStr('2026-02-28'), true);
    assert.equal(isValidDateStr('2026-02-29'), false);
    assert.equal(isValidDateStr('2024-02-29'), true);
    assert.equal(isValidDateStr('15-05-2026'), false);
    assert.equal(isValidTimeStr('00:00'), true);
    assert.equal(isValidTimeStr('23:59'), true);
    assert.equal(isValidTimeStr('24:00'), false);
    assert.equal(isValidTimeStr('9:05'), false);
  });

  it('computes recurring next due dates including month-end & leap-year clamping', () => {
    assert.equal(computeNextDueDate('2026-05-10', 'daily'), '2026-05-11');
    assert.equal(computeNextDueDate('2026-05-10', 'weekly'), '2026-05-17');
    assert.equal(computeNextDueDate('2026-01-31', 'monthly'), '2026-02-28');
    assert.equal(computeNextDueDate('2024-01-31', 'monthly'), '2024-02-29');
    assert.equal(computeNextDueDate('2024-02-29', 'yearly'), '2025-02-28');
    assert.equal(computeNextDueDate('2026-05-01', 'custom', 3, 'days'), '2026-05-04');
    assert.equal(computeNextDueDate('2026-05-01', 'custom', 2, 'weeks'), '2026-05-15');
    assert.equal(computeNextDueDate('2026-01-31', 'custom', 3, 'months'), '2026-04-30');
    assert.equal(computeNextDueDate('invalid', 'daily'), null);
  });

  it('formats snooze labels clearly in Indonesian', () => {
    assert.equal(formatSnoozeLabel(15), '15m');
    assert.equal(formatSnoozeLabel(60), '1 Jam');
    assert.equal(formatSnoozeLabel(90), '1j 30m');
    assert.equal(formatSnoozeLabel(1440), 'Besok (24j)');
    assert.equal(formatSnoozeLabel(2880), '2 Hari');
  });

  it('resolves snooze minutes with precedence: task > subcategory > category > global', () => {
    const globals = { deadlineSnoozeMinutes: 15, reminderSnoozeMinutes: 60 };
    assert.equal(
      resolveTaskSnoozeMinutes(
        { category: 'Kerja', subcategory: 'Rapat', snoozeMinutes: 5 },
        SAMPLE_CATEGORIES,
        globals,
        'deadline'
      ),
      5
    );
    assert.equal(
      resolveTaskSnoozeMinutes(
        { category: 'Kerja', subcategory: 'Rapat' },
        SAMPLE_CATEGORIES,
        globals,
        'deadline'
      ),
      10
    );
    assert.equal(
      resolveTaskSnoozeMinutes(
        { category: 'Kerja', subcategory: 'Laporan' },
        SAMPLE_CATEGORIES,
        globals,
        'deadline'
      ),
      30
    );
    assert.equal(
      resolveTaskSnoozeMinutes(
        { category: 'Pribadi', subcategory: 'Belanja' },
        SAMPLE_CATEGORIES,
        globals,
        'reminder'
      ),
      60
    );
  });
});

describe('snoozeLogic (Persistent Snooze State Machine)', () => {
  const BASE_MS = Date.parse('2026-05-10T10:00:00.000Z');

  it('clamps snooze durations and strips duplicate Tunda prefixes', () => {
    assert.equal(clampSnoozeMinutes(0, 15), 15);
    assert.equal(clampSnoozeMinutes(-5, 20), 20);
    assert.equal(clampSnoozeMinutes(99999, 15), 10080);
    assert.equal(clampSnoozeMinutes(14.6, 15), 15);
    assert.equal(cleanSnoozeBaseTitle('Tunda 15m: Tunda 1 Jam: Bayar WiFi'), 'Tunda 1 Jam: Bayar WiFi');
    assert.equal(cleanSnoozeBaseTitle('Tunda 15m: Bayar WiFi'), 'Bayar WiFi');
    assert.equal(cleanSnoozeBaseTitle('   '), 'Pengingat Tugas');
  });

  it('upserts by taskId keeping earliest wakeAt sorted first', () => {
    const a1 = createActiveSnoozeItem(
      { id: 's1', taskId: 't1', title: 'Tugas 1', kind: 'deadline', minutes: 30 },
      BASE_MS
    );
    const b1 = createActiveSnoozeItem(
      { id: 's2', taskId: 't2', title: 'Tugas 2', kind: 'reminder', minutes: 10 },
      BASE_MS
    );
    const a2 = createActiveSnoozeItem(
      { id: 's3', taskId: 't1', title: 'Tugas 1', kind: 'deadline', minutes: 5 },
      BASE_MS
    );
    const list1 = upsertActiveSnooze([], a1);
    const list2 = upsertActiveSnooze(list1, b1);
    assert.deepEqual(
      list2.map((x) => x.id),
      ['s2', 's1']
    );
    const list3 = upsertActiveSnooze(list2, a2);
    assert.deepEqual(
      list3.map((x) => x.id),
      ['s3', 's2']
    );
  });

  it('extends an active snooze relative to max(now, wakeAt)', () => {
    const item = createActiveSnoozeItem(
      { id: 's1', taskId: 't1', title: 'Follow Up', kind: 'deadline', minutes: 15 },
      BASE_MS
    );
    const { nextList, updated } = extendActiveSnooze([item], 's1', 20, BASE_MS + 5 * 60000);
    assert.ok(updated);
    assert.equal(updated.minutes, 35);
    assert.equal(updated.wakeAt, new Date(BASE_MS + 35 * 60000).toISOString());
    assert.equal(nextList[0].wakeAt, updated.wakeAt);
  });

  it('merges primary and secondary lists keeping latest wakeAt per task', () => {
    const older = createActiveSnoozeItem(
      { id: 'old', taskId: 't1', title: 'A', kind: 'deadline', minutes: 10 },
      BASE_MS
    );
    const newer = createActiveSnoozeItem(
      { id: 'new', taskId: 't1', title: 'A', kind: 'deadline', minutes: 45 },
      BASE_MS
    );
    const merged = mergeActiveSnoozes([older], [newer]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, 'new');
  });

  it('partitions due snoozes and drops completed or trashed tasks', () => {
    const dueItem = createActiveSnoozeItem(
      { id: 'due', taskId: 't_active', title: 'Aktif Jatuh Tempo', kind: 'deadline', minutes: 5 },
      BASE_MS
    );
    const pendingItem = createActiveSnoozeItem(
      { id: 'pend', taskId: 't_active2', title: 'Masih Nanti', kind: 'reminder', minutes: 60 },
      BASE_MS
    );
    const completedItem = createActiveSnoozeItem(
      { id: 'done', taskId: 't_done', title: 'Sudah Selesai', kind: 'deadline', minutes: 5 },
      BASE_MS
    );
    const trashedItem = createActiveSnoozeItem(
      { id: 'trash', taskId: 't_trash', title: 'Di Sampah', kind: 'deadline', minutes: 5 },
      BASE_MS
    );

    const res = partitionDueSnoozes(
      [dueItem, pendingItem, completedItem, trashedItem],
      [
        { id: 't_active', status: 'active' },
        { id: 't_active2', status: 'active' },
        { id: 't_done', status: 'completed' },
      ],
      new Set(['t_trash']),
      BASE_MS + 10 * 60000
    );

    assert.equal(res.droppedStale, true);
    assert.deepEqual(
      res.dueItems.map((x) => x.id),
      ['due']
    );
    assert.deepEqual(
      res.stillPending.map((x) => x.id),
      ['pend']
    );
  });
});

describe('desktopBridge & version parity', () => {
  it('returns false for isTauriDesktopRuntime outside Tauri WebView', () => {
    assert.equal(isTauriDesktopRuntime(), false);
  });

  it('keeps package.json, tauri.conf.json, and Cargo.toml versions synchronized', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    const tauriConf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
      version: string;
    };
    const cargo = readFileSync('src-tauri/Cargo.toml', 'utf8');
    const cargoMatch = /^version\s*=\s*"([^"]+)"/m.exec(cargo);
    assert.ok(pkg.version);
    assert.equal(tauriConf.version, pkg.version);
    assert.equal(cargoMatch?.[1], pkg.version);
  });

  it('uses valid explicit autostart permissions in Tauri capabilities', () => {
    const cap = JSON.parse(readFileSync('src-tauri/capabilities/default.json', 'utf8')) as {
      permissions: string[];
    };
    assert.equal(cap.permissions.includes('autostart:default'), false);
    assert.equal(cap.permissions.includes('autostart:allow-enable'), true);
    assert.equal(cap.permissions.includes('autostart:allow-disable'), true);
    assert.equal(cap.permissions.includes('autostart:allow-is-enabled'), true);
  });
});

describe('formatCompactMobileDate (mobile compact schedule label)', () => {
  it('formats today, tomorrow, same-year, cross-year, and fallback concisely', () => {
    const today = '2026-12-28';
    assert.equal(formatCompactMobileDate('2026-12-28', '09:00', 'Fleksibel', today), 'Hari ini · 09:00');
    assert.equal(formatCompactMobileDate('2026-12-29', '14:30', 'Fleksibel', today), 'Besok · 14:30');
    assert.equal(formatCompactMobileDate('2026-12-28', null, 'Fleksibel', today), 'Hari ini');
    assert.match(
      formatCompactMobileDate('2026-12-30', '08:00', 'Fleksibel', today),
      /^30\s+\w+\s+·\s+08:00$/
    );
    assert.match(
      formatCompactMobileDate('2027-01-15', '10:00', 'Fleksibel', today),
      /^15\s+\w+\s+'27\s+·\s+10:00$/
    );
    assert.equal(formatCompactMobileDate(null, null, 'Fleksibel', today), 'Fleksibel');
  });
});
