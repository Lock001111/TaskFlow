import React, { useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  BookmarkPlus,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  Hash,
  Pencil,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CategoryGroup, NotificationTemplate, TaskItem } from '../types/taskflow';
import {
  formatDisplayDate,
  formatShortDateTime,
  formatTaskNotifySummary,
  getCategoryColor,
  getDeadlineCountdownLabel,
  getPriorityMeta,
  getRecurrenceLabel,
  getTaskDeadlineVisualState,
  hasValidDeadline,
  hasValidReminder,
} from '../lib/utils';

interface TaskCardProps {
  task: TaskItem;
  categories: CategoryGroup[];
  templates: NotificationTemplate[];
  isCalendarConnected: boolean;
  onToggleComplete: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleSubtask: (taskId: string, subId: string) => void;
  onAddSubtask: (taskId: string, title: string) => void;
  onDeleteSubtask: (taskId: string, subId: string) => void;
  onSyncCalendar: (task: TaskItem) => void;
  onSaveAsTemplate?: (task: TaskItem) => void;
  onTagClick?: (tag: string) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  categories,
  templates,
  isCalendarConnected,
  onToggleComplete,
  onEdit,
  onDelete,
  onToggleSubtask,
  onAddSubtask,
  onDeleteSubtask,
  onSyncCalendar,
  onSaveAsTemplate,
  onTagClick,
}) => {
  const [quickSub, setQuickSub] = useState('');
  const prio = getPriorityMeta(task.priority);
  const catColor = getCategoryColor(categories, task.category);
  const hasDl = hasValidDeadline(task);
  const hasRem = !hasDl && hasValidReminder(task);
  const hasSchedule = hasDl || hasRem;
  const visualState = getTaskDeadlineVisualState(task, templates);
  const subs = task.subtasks || [];
  const doneCount = subs.filter((s) => s.done).length;
  const pct = subs.length > 0 ? Math.round((doneCount / subs.length) * 100) : 0;
  const notifySummary = formatTaskNotifySummary(task);
  const recLabel = getRecurrenceLabel(
    task.recurrence,
    task.customIntervalValue || 1,
    task.customIntervalUnit
  );
  const tags = task.tags || [];

  const cardSurfaceClass =
    task.status === 'completed'
      ? 'bg-white/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 opacity-75'
      : visualState === 'overdue'
      ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800/80'
      : visualState === 'in_notif' && hasRem
      ? 'bg-teal-50/60 dark:bg-teal-950/20 border-teal-300 dark:border-teal-800/70'
      : visualState === 'in_notif'
      ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800/80'
      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800';

  const spotlightClass =
    task.status === 'completed'
      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
      : hasRem
      ? visualState === 'in_notif'
        ? 'bg-teal-600 dark:bg-teal-600 border-teal-600 text-white'
        : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
      : !hasDl
      ? 'bg-slate-50 dark:bg-slate-800/60 border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
      : visualState === 'overdue'
      ? 'bg-rose-600 dark:bg-rose-600 border-rose-600 text-white'
      : visualState === 'in_notif'
      ? 'bg-amber-600 dark:bg-amber-600 border-amber-600 text-white'
      : 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300';

  return (
    <article
      className={`rounded-xl border p-3 sm:p-4 transition-shadow hover:shadow-sm ${cardSurfaceClass}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
        {/* Left: Check + Content */}
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onToggleComplete(task.id)}
            aria-label={task.status === 'completed' ? 'Aktifkan kembali' : 'Tandai selesai'}
            className={`mt-0.5 w-6 h-6 sm:w-5.5 sm:h-5.5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              task.status === 'completed'
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-indigo-500'
            }`}
          >
            {task.status === 'completed' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h3
                className={`text-[14.5px] sm:text-[15px] font-bold break-words leading-snug ${
                  task.status === 'completed'
                    ? 'line-through text-slate-500 dark:text-slate-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {task.title}
              </h3>
              <span
                className={`inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-md border text-[10.5px] sm:text-[11px] font-semibold whitespace-nowrap ${prio.badgeClass}`}
              >
                {prio.label}
              </span>
              {visualState === 'in_notif' && task.status === 'active' && (
                <span
                  className={`inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-semibold ${
                    hasRem
                      ? 'text-teal-700 dark:text-teal-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {hasRem ? <BellRing className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                  Masuk Jadwal Pengingat
                </span>
              )}
              {visualState === 'overdue' && task.status === 'active' && (
                <span className="inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="w-3 h-3" />
                  Mendesak / Terlambat
                </span>
              )}
              {task.needsDetails && task.status === 'active' && (
                <button
                  type="button"
                  onClick={() => onEdit(task.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Input Cepat · Lengkapi
                </button>
              )}
            </div>

            {task.description && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed">
                {task.description}
              </p>
            )}

            {/* Metadata Row */}
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: catColor }}
                />
                {task.category || 'Umum'}
                {task.subcategory ? ` / ${task.subcategory}` : ''}
              </span>

              {hasSchedule && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    {task.recurrence !== 'none' ? (
                      <>
                        <Repeat className="w-3 h-3" />
                        <span>
                          {recLabel} (Siklus #{task.cycleCount || 1})
                        </span>
                      </>
                    ) : (
                      <span>Sekali</span>
                    )}
                  </span>
                </>
              )}

              {hasSchedule && notifySummary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Pengingat: {notifySummary}</span>
                </>
              )}

              {task.googleCalendarEventId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CalendarCheck className="w-3.5 h-3.5" />
                    Tersinkron Google Calendar
                  </span>
                </>
              )}
            </div>

            {/* Cross-Category Hashtags */}
            {tags.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {tags.map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => onTagClick && onTagClick(tg)}
                    title={onTagClick ? `Filter semua tugas dengan #${tg}` : `#${tg}`}
                    className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 ${
                      onTagClick ? 'hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer' : ''
                    }`}
                  >
                    <Hash className="w-2.5 h-2.5 shrink-0" />
                    <span>{tg}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Schedule Spotlight + Actions */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2 shrink-0 pt-1 sm:pt-0">
          <div
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg border text-left sm:text-right flex-1 sm:flex-initial min-w-[140px] sm:min-w-[168px] tabular-nums ${spotlightClass}`}
          >
            <div className="text-[10px] sm:text-[10.5px] font-bold tracking-wide flex items-center sm:justify-end gap-1">
              {hasRem && <BellRing className="w-3 h-3 shrink-0" />}
              <span>{getDeadlineCountdownLabel(task)}</span>
            </div>
            <div className="text-[11.5px] sm:text-xs font-bold mt-0.5">
              {hasDl
                ? formatDisplayDate(task.dueDate, task.dueTime)
                : hasRem
                ? `${formatDisplayDate(task.reminderDate, task.reminderTime)} · Tanpa Deadline`
                : 'Fleksibel'}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isCalendarConnected && hasDl && (
              <button
                type="button"
                onClick={() => onSyncCalendar(task)}
                title={
                  task.googleCalendarEventId
                    ? 'Perbarui di Google Calendar'
                    : 'Kirim ke Google Calendar'
                }
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
              >
                {task.googleCalendarEventId ? (
                  <CalendarCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <CalendarPlus className="w-4 h-4" />
                )}
              </button>
            )}
            {task.status === 'active' && (
              <button
                type="button"
                onClick={() => onEdit(task.id)}
                title="Edit tugas"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {onSaveAsTemplate && (
              <button
                type="button"
                onClick={() => onSaveAsTemplate(task)}
                title="Jadikan template tugas"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
              >
                <BookmarkPlus className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(task.id)}
              title="Hapus tugas"
              className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Subtask Section */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
        {subs.length > 0 && (
          <>
            <div className="flex items-center gap-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                Subtask {doneCount}/{subs.length}
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span>{pct}%</span>
            </div>

            <div className="space-y-1">
              {subs.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <label
                    className={`flex items-center gap-2 text-xs flex-1 min-w-0 ${
                      task.status === 'completed' ? 'cursor-default opacity-75' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={s.done}
                      disabled={task.status === 'completed'}
                      onChange={() => onToggleSubtask(task.id, s.id)}
                      className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500 disabled:cursor-not-allowed"
                    />
                    <span
                      className={`break-words ${
                        s.done
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {s.title}
                    </span>
                    {s.done && s.completedAt && (
                      <span className="text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        ✓ {formatShortDateTime(s.completedAt)}
                      </span>
                    )}
                  </label>
                  {task.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onDeleteSubtask(task.id, s.id)}
                      aria-label="Hapus subtask"
                      className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {task.status === 'active' && (
          <input
            type="text"
            value={quickSub}
            onChange={(e) => setQuickSub(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && quickSub.trim()) {
                e.preventDefault();
                onAddSubtask(task.id, quickSub.trim());
                setQuickSub('');
              }
            }}
            placeholder="+ Tambah subtask cepat lalu Enter..."
            className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/50 text-base sm:text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
          />
        )}
      </div>
    </article>
  );
};

