import React from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarArrowUp,
  Check,
  CheckCircle2,
  Hash,
  Inbox,
  Pencil,
  Pin,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  CategoryGroup,
  CompletedHistoryItem,
  NotificationTemplate,
  QuickPresetItem,
  TaskItem,
} from '../types/taskflow';
import {
  formatDisplayDate,
  getCategoryColor,
  getPriorityMeta,
  getTaskDeadlineVisualState,
  hasValidDeadline,
  hasValidReminder,
  toDateStr,
} from '../lib/utils';
import { QuickAddBar, type QuickAddSubmitPayload } from './QuickAddBar';

interface MyDayViewProps {
  tasks: TaskItem[];
  completedHistory: CompletedHistoryItem[];
  categories: CategoryGroup[];
  templates: NotificationTemplate[];
  quickPresets?: QuickPresetItem[];
  pinned: boolean;
  onTogglePin: () => void;
  onQuickCreate: (payload: QuickAddSubmitPayload) => void;
  onOpenFullModal: (prefill: QuickAddSubmitPayload) => void;
  onOpenPresetModal?: () => void;
  onToggleComplete: (taskId: string) => void;
  onEditTask: (taskId: string) => void;
  onMoveToTomorrow: (taskId: string) => void;
  onMarkDetailsReady: (taskId: string) => void;
}

export const MyDayView: React.FC<MyDayViewProps> = ({
  tasks,
  completedHistory,
  categories,
  templates,
  quickPresets,
  pinned,
  onTogglePin,
  onQuickCreate,
  onOpenFullModal,
  onOpenPresetModal,
  onToggleComplete,
  onEditTask,
  onMoveToTomorrow,
  onMarkDetailsReady,
}) => {
  const todayStr = toDateStr(new Date());
  const todayLabel = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const activeTasks = tasks.filter((t) => t.status === 'active');

  const urgentOverdue = activeTasks.filter((t) => {
    const state = getTaskDeadlineVisualState(t, templates);
    return (
      state === 'overdue' ||
      (t.priority === 'critical' && (!hasValidDeadline(t) || (t.dueDate || '') <= todayStr))
    );
  });

  const urgentIds = new Set(urgentOverdue.map((t) => t.id));

  const dueTodayOrReminder = activeTasks.filter(
    (t) =>
      !urgentIds.has(t.id) &&
      ((hasValidDeadline(t) && t.dueDate === todayStr) ||
        (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate === todayStr))
  );

  const inboxNeedsDetails = activeTasks.filter((t) => t.needsDetails);

  const completedToday = completedHistory.filter(
    (h) => h.completedAt && h.completedAt.slice(0, 10) === todayStr
  );

  const totalFocusCount = urgentOverdue.length + dueTodayOrReminder.length + completedToday.length;
  const progressPct =
    totalFocusCount > 0 ? Math.round((completedToday.length / totalFocusCount) * 100) : 0;

  const renderFocusRow = (task: TaskItem, badge?: 'overdue' | 'today' | 'inbox') => {
    const prio = getPriorityMeta(task.priority);
    const catColor = getCategoryColor(categories, task.category);
    const hasDl = hasValidDeadline(task);
    const hasRem = !hasDl && hasValidReminder(task);
    const doneSubs = (task.subtasks || []).filter((s) => s.done).length;
    const tags = task.tags || [];

    return (
      <div
        key={`${badge || 'row'}_${task.id}`}
        className={`rounded-xl border p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors ${
          badge === 'overdue'
            ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20'
            : badge === 'inbox'
            ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15'
            : hasRem
            ? 'border-teal-200 dark:border-teal-900/60 bg-teal-50/30 dark:bg-teal-950/15'
            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
        }`}
      >
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onToggleComplete(task.id)}
            aria-label="Tandai selesai"
            className="mt-0.5 w-6 h-6 sm:w-5.5 sm:h-5.5 rounded-md border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-emerald-500 flex items-center justify-center shrink-0 cursor-pointer"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                {task.title}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${prio.badgeClass}`}
              >
                {prio.label}
              </span>
              {task.needsDetails && (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  Input Cepat
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: catColor }}
                />
                {task.category}
              </span>
              <span aria-hidden="true">·</span>
              {hasDl ? (
                <span>Deadline: {formatDisplayDate(task.dueDate, task.dueTime)}</span>
              ) : hasRem ? (
                <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-medium">
                  <BellRing className="w-3 h-3" />
                  Pengingat: {formatDisplayDate(task.reminderDate, task.reminderTime)}
                </span>
              ) : (
                <span>Tanpa Deadline</span>
              )}
              {task.subtasks.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Subtask {doneSubs}/{task.subtasks.length}
                  </span>
                </>
              )}
            </div>
            {tags.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {tags.map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <Hash className="w-2.5 h-2.5" />
                    {tg}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap pl-8 sm:pl-0">
          {badge === 'inbox' ? (
            <>
              <button
                type="button"
                onClick={() => onEditTask(task.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                <Pencil className="w-3.5 h-3.5" />
                Lengkapi Detail
              </button>
              <button
                type="button"
                onClick={() => onMarkDetailsReady(task.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[36px]"
              >
                <Check className="w-3.5 h-3.5" />
                Tandai Siap
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onToggleComplete(task.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                <Check className="w-3.5 h-3.5" />
                Selesai
              </button>
              <button
                type="button"
                onClick={() => onMoveToTomorrow(task.id)}
                title="Geser jadwal ke besok"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[36px]"
              >
                <CalendarArrowUp className="w-3.5 h-3.5" />
                Besok
              </button>
              <button
                type="button"
                onClick={() => onEditTask(task.id)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
                title="Edit tugas"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Header Banner */}
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
          pinned ? 'lg:sticky lg:top-16 z-20 shadow-md' : 'shadow-xs'
        }`}
      >
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Sun className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Fokus Hari Ini
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 capitalize">
              {todayLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 ml-auto sm:ml-0">
          <div className="text-right tabular-nums">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {completedToday.length} / {totalFocusCount || 0} Fokus Selesai
            </div>
            <div className="w-28 sm:w-32 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 mt-1 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? 'Lepas sematan header' : 'Sematkan header'}
            className={`hidden lg:inline-flex p-2 rounded-lg border cursor-pointer transition-colors ${
              pinned
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            <Pin className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Embedded Quick Add defaulting to Today */}
      <QuickAddBar
        variant="inline"
        defaultDatePreset="today"
        categories={categories}
        quickPresets={quickPresets}
        onQuickCreate={onQuickCreate}
        onOpenFullModal={onOpenFullModal}
        onOpenPresetModal={onOpenPresetModal}
      />

      {/* Section 1: Mendesak & Terlambat */}
      {urgentOverdue.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5 px-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Mendesak & Terlambat ({urgentOverdue.length})
          </h3>
          <div className="space-y-2">{urgentOverdue.map((t) => renderFocusRow(t, 'overdue'))}</div>
        </section>
      )}

      {/* Section 2: Jadwal Hari Ini */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-1">
          <Sun className="w-3.5 h-3.5 text-amber-500" />
          Jadwal & Pengingat Hari Ini ({dueTodayOrReminder.length})
        </h3>
        {dueTodayOrReminder.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 py-7 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {urgentOverdue.length === 0
              ? 'Semua jadwal hari ini bersih! Gunakan bilah Catat Cepat di atas untuk menambah fokus baru.'
              : 'Tidak ada jadwal atau pengingat lain hari ini.'}
          </div>
        ) : (
          <div className="space-y-2">
            {dueTodayOrReminder.map((t) => renderFocusRow(t, 'today'))}
          </div>
        )}
      </section>

      {/* Section 3: Inbox Input Cepat */}
      {inboxNeedsDetails.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5 px-1">
            <Inbox className="w-3.5 h-3.5" />
            Inbox Input Cepat — Perlu Dilengkapi ({inboxNeedsDetails.length})
          </h3>
          <div className="space-y-2">
            {inboxNeedsDetails.map((t) => renderFocusRow(t, 'inbox'))}
          </div>
        </section>
      )}

      {/* Section 4: Selesai Hari Ini */}
      {completedToday.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 px-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Selesai Hari Ini ({completedToday.length})
          </h3>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {completedToday.slice(0, 8).map((h) => (
              <div
                key={h.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <span className="line-through text-slate-500 dark:text-slate-400 font-medium truncate">
                  {h.title}
                </span>
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                  ✓{' '}
                  {new Date(h.completedAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

