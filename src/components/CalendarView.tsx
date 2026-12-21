import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Hash,
  Pin,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  CompletedHistoryItem,
  GoogleCalendarEvent,
  GoogleCalendarInfo,
  TaskItem,
} from '../types/taskflow';
import {
  computeNextDueDate,
  formatDisplayDate,
  formatShortDateTime,
  getPriorityMeta,
  getTaskOverdueKind,
  hasValidDeadline,
  hasValidReminder,
  isSafeHttpUrl,
  isValidDateStr,
  toDateStr,
} from '../lib/utils';
import { GoogleSignInButton } from './GoogleSignInButton';

export type CalendarCardFilter = 'none' | 'active' | 'overdue' | 'upcoming' | 'completed';

interface CalendarViewProps {
  tasks: TaskItem[];
  completedHistory?: CompletedHistoryItem[];
  activeCardFilter?: CalendarCardFilter;
  onClearCardFilter?: () => void;
  calYear: number;
  calMonth: number;
  selectedDate: string;
  pinned: boolean;
  hasStatsAbove: boolean;
  isCalendarConnected: boolean;
  isLoadingCalendar: boolean;
  calendars: GoogleCalendarInfo[];
  targetCalendarId: string;
  googleEvents: GoogleCalendarEvent[];
  onChangeMonth: (delta: number) => void;
  onGoToday: () => void;
  onSelectDate: (dateStr: string) => void;
  onTogglePin: () => void;
  onAddTaskForDate: (dateStr: string) => void;
  onEditTask: (taskId: string) => void;
  onToggleComplete: (taskId: string) => void;
  onSyncTaskToCalendar: (task: TaskItem) => void;
  onConnectGoogleCalendar: () => void;
  onRefreshGoogleCalendar: () => void;
  onRequestCreateGoogleEvent: (payload: {
    calendarId: string;
    summary: string;
    description: string;
    date: string;
    startTime: string;
    durationMinutes: number;
  }) => void;
  onRequestDeleteGoogleEvent: (event: GoogleCalendarEvent) => void;
  onImportGoogleEventAsTask: (event: GoogleCalendarEvent) => void;
  onRescheduleTaskDate?: (taskId: string, targetDateStr: string, isReminder: boolean) => void;
  onOpenTwoWaySync?: () => void;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
}

interface DayTaskEntry {
  task: TaskItem;
  isProjected: boolean;
  isReminder: boolean;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  completedHistory = [],
  activeCardFilter = 'none',
  onClearCardFilter,
  calYear,
  calMonth,
  selectedDate,
  pinned,
  isCalendarConnected,
  isLoadingCalendar,
  calendars,
  targetCalendarId,
  googleEvents,
  onChangeMonth,
  onGoToday,
  onSelectDate,
  onTogglePin,
  onAddTaskForDate,
  onEditTask,
  onToggleComplete,
  onSyncTaskToCalendar,
  onConnectGoogleCalendar,
  onRefreshGoogleCalendar,
  onRequestCreateGoogleEvent,
  onRequestDeleteGoogleEvent,
  onImportGoogleEventAsTask,
  onRescheduleTaskDate,
  onOpenTwoWaySync,
  registerInlineCancel,
}) => {
  const [showAddEventForm, setShowAddEventForm] = useState(false);
  const [evSummary, setEvSummary] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evTime, setEvTime] = useState('09:00');
  const [evDuration, setEvDuration] = useState(60);
  const [evCalendarId, setEvCalendarId] = useState(targetCalendarId || 'primary');
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  useEffect(() => {
    setEvCalendarId(targetCalendarId || 'primary');
  }, [targetCalendarId]);

  useEffect(() => {
    if (!showAddEventForm || !registerInlineCancel) return;
    return registerInlineCancel('calendar_add_event', () => {
      setShowAddEventForm(false);
    });
  }, [showAddEventForm, registerInlineCancel]);

  const todayStr = toDateStr(new Date());

  const taskEventsMap = useMemo(() => {
    const map: Record<string, DayTaskEntry[]> = {};
    const startStr = toDateStr(new Date(calYear, calMonth, 1));
    const endStr = toDateStr(new Date(calYear, calMonth + 1, 0));
    const push = (ds: string, task: TaskItem, isProjected: boolean, isReminder: boolean) => {
      if (!map[ds]) map[ds] = [];
      map[ds].push({ task, isProjected, isReminder });
    };

    tasks
      .filter((t) => t.status === 'active')
      .forEach((t) => {
        const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
        const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
        if (!hasDl && !hasRem) return;

        const baseDate = hasDl ? t.dueDate! : t.reminderDate!;
        if (baseDate >= startStr && baseDate <= endStr) {
          push(baseDate, t, false, hasRem);
        }
        if (t.recurrence !== 'none' && t.autoRegenerate) {
          let cur: string | null = baseDate;
          let g = 0;
          while (cur && cur <= endStr && g < 45) {
            cur = computeNextDueDate(
              cur,
              t.recurrence,
              t.customIntervalValue || 1,
              t.customIntervalUnit || 'days'
            );
            if (cur && cur >= startStr && cur <= endStr && cur !== baseDate) {
              push(cur, t, true, hasRem);
            }
            g++;
          }
        }
      });

    return map;
  }, [tasks, calYear, calMonth]);

  const googleEventsMap = useMemo(() => {
    const map: Record<string, GoogleCalendarEvent[]> = {};
    googleEvents.forEach((ev) => {
      if (!map[ev.startDate]) map[ev.startDate] = [];
      map[ev.startDate].push(ev);
    });
    return map;
  }, [googleEvents]);

  const cells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1);
    const startOff = (firstDay.getDay() + 6) % 7;
    const daysInM = new Date(calYear, calMonth + 1, 0).getDate();
    const prevDays = new Date(calYear, calMonth, 0).getDate();

    const list: {
      dayNum: number;
      dateStr: string;
      isOtherMonth: boolean;
      isSat: boolean;
      isSun: boolean;
    }[] = [];

    for (let i = 0; i < 42; i++) {
      let dn: number;
      let cm = calMonth;
      let cy = calYear;
      let other = false;
      if (i < startOff) {
        dn = prevDays - startOff + i + 1;
        cm--;
        if (cm < 0) {
          cm = 11;
          cy--;
        }
        other = true;
      } else if (i >= startOff + daysInM) {
        dn = i - (startOff + daysInM) + 1;
        cm++;
        if (cm > 11) {
          cm = 0;
          cy++;
        }
        other = true;
      } else {
        dn = i - startOff + 1;
      }
      const ds = `${cy}-${String(cm + 1).padStart(2, '0')}-${String(dn).padStart(2, '0')}`;
      list.push({
        dayNum: dn,
        dateStr: ds,
        isOtherMonth: other,
        isSat: i % 7 === 5,
        isSun: i % 7 === 6,
      });
    }
    return list;
  }, [calYear, calMonth]);

  const monthTitle = new Date(calYear, calMonth, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });

  const dayTasks = taskEventsMap[selectedDate] || [];
  const dayGoogleEvents = googleEventsMap[selectedDate] || [];

  // Filter items matching the active calendar month & clicked card filter
  const cardFilterResult = useMemo(() => {
    const startStr = toDateStr(new Date(calYear, calMonth, 1));
    const endStr = toDateStr(new Date(calYear, calMonth + 1, 0));
    const nowMs = Date.now();
    const todayStr = toDateStr(new Date(nowMs));
    const sevenMs = nowMs + 7 * 86400000;
    const highlightedDates = new Set<string>();

    if (activeCardFilter === 'none') {
      return {
        highlightedDates,
        taskItems: [] as { dateStr: string; entry: DayTaskEntry }[],
        completedItems: [] as { dateStr: string; item: CompletedHistoryItem }[],
        label: '',
      };
    }

    if (activeCardFilter === 'completed') {
      const completedItems: { dateStr: string; item: CompletedHistoryItem }[] = [];
      completedHistory.forEach((h) => {
        const ds =
          h.dueDate && h.dueDate >= startStr && h.dueDate <= endStr
            ? h.dueDate
            : h.completedAt
            ? h.completedAt.slice(0, 10)
            : '';
        if (ds && ds >= startStr && ds <= endStr) {
          highlightedDates.add(ds);
          completedItems.push({ dateStr: ds, item: h });
        }
      });
      completedItems.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
      return {
        highlightedDates,
        taskItems: [],
        completedItems,
        label: 'Selesai di Kalender Ini',
      };
    }

    const taskItems: { dateStr: string; entry: DayTaskEntry }[] = [];
    Object.entries(taskEventsMap).forEach(([ds, entries]) => {
      if (ds < startStr || ds > endStr) return;
      entries.forEach((entry) => {
        const t = entry.task;
        if (activeCardFilter === 'active') {
          highlightedDates.add(ds);
          taskItems.push({ dateStr: ds, entry });
        } else if (activeCardFilter === 'overdue') {
          if (!entry.isProjected && getTaskOverdueKind(t, nowMs, todayStr) !== null) {
            highlightedDates.add(ds);
            taskItems.push({ dateStr: ds, entry });
          }
        } else if (activeCardFilter === 'upcoming') {
          if (hasValidDeadline(t)) {
            const timePart = t.dueTime || '09:00';
            const entryMs = new Date(`${ds}T${timePart}:00`).getTime();
            if (!Number.isNaN(entryMs) && entryMs >= nowMs && entryMs <= sevenMs) {
              highlightedDates.add(ds);
              taskItems.push({ dateStr: ds, entry });
            }
          }
        }
      });
    });

    taskItems.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
    const labelMap: Record<Exclude<CalendarCardFilter, 'none' | 'completed'>, string> = {
      active: 'Tugas Aktif di Kalender Ini',
      overdue: 'Terlambat/Terlewat di Kalender Ini',
      upcoming: '7 Hari Kedepan di Kalender Ini',
    };
    return {
      highlightedDates,
      taskItems,
      completedItems: [],
      label: labelMap[activeCardFilter],
    };
  }, [activeCardFilter, calYear, calMonth, taskEventsMap, completedHistory]);

  const handleSubmitNewEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim()) return;
    onRequestCreateGoogleEvent({
      calendarId: evCalendarId || targetCalendarId || 'primary',
      summary: evSummary.trim(),
      description: evDesc.trim(),
      date: selectedDate,
      startTime: evTime,
      durationMinutes: evDuration,
    });
    setEvSummary('');
    setEvDesc('');
    setShowAddEventForm(false);
  };

  return (
    <div className="space-y-3 sm:space-y-3.5">
      {/* Header bar */}
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
          pinned ? 'md:sticky md:top-[var(--tf-topbar-h,56px)] z-20 shadow-md' : 'shadow-xs'
        }`}
      >
        <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onChangeMonth(-1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 min-w-[130px] sm:min-w-[150px] text-center capitalize">
            {monthTitle}
          </h2>
          <button
            type="button"
            onClick={() => onChangeMonth(1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto">
          {isCalendarConnected ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={onRefreshGoogleCalendar}
                disabled={isLoadingCalendar}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50 min-h-[36px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingCalendar ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Muat Ulang</span>
                <span className="sm:hidden">GCal</span>
              </button>
              {onOpenTwoWaySync && (
                <button
                  type="button"
                  onClick={onOpenTwoWaySync}
                  disabled={isLoadingCalendar}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 cursor-pointer disabled:opacity-50 min-h-[36px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync 2 Arah</span>
                </button>
              )}
            </div>
          ) : (
            <GoogleSignInButton
              compact
              label="Hubungkan GCal"
              onClick={onConnectGoogleCalendar}
            />
          )}

          <button
            type="button"
            onClick={onGoToday}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap min-h-[36px]"
          >
            Hari Ini
          </button>

          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? 'Lepas sematan header' : 'Sematkan header'}
            className={`hidden md:inline-flex p-2 rounded-lg border cursor-pointer transition-colors ${
              pinned
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            <Pin className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Calendar Grid + Side Day Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] xl:grid-cols-[1fr_380px] gap-3 sm:gap-4 items-start">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 sm:p-3.5 shadow-xs">
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((w, i) => (
              <div
                key={w}
                className={`text-center text-[10.5px] sm:text-[11px] font-bold py-1.5 rounded-md uppercase ${
                  i === 5
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                    : i === 6
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mt-1 sm:mt-1.5">
            {cells.map((c) => {
              const tEvts = taskEventsMap[c.dateStr] || [];
              const gEvts = googleEventsMap[c.dateStr] || [];
              const totalCount = tEvts.length + gEvts.length;
              const isToday = c.dateStr === todayStr;
              const isSel = c.dateStr === selectedDate;
              const isCardHighlighted =
                activeCardFilter !== 'none' && cardFilterResult.highlightedDates.has(c.dateStr);
              const highlightClass = isCardHighlighted
                ? activeCardFilter === 'overdue'
                  ? 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-500 ring-2 ring-rose-500/35'
                  : activeCardFilter === 'upcoming'
                  ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-500 ring-2 ring-amber-500/35'
                  : activeCardFilter === 'completed'
                  ? 'bg-emerald-100/90 dark:bg-emerald-950/60 border-emerald-500 ring-2 ring-emerald-500/35'
                  : 'bg-indigo-100/90 dark:bg-indigo-950/60 border-indigo-500 ring-2 ring-indigo-500/35'
                : '';

              return (
                <div
                  role="button"
                  tabIndex={0}
                  key={c.dateStr}
                  onClick={() => {
                    onSelectDate(c.dateStr);
                    if (activeCardFilter !== 'none' && onClearCardFilter) {
                      onClearCardFilter();
                    }
                  }}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      onSelectDate(c.dateStr);
                      if (activeCardFilter !== 'none' && onClearCardFilter) {
                        onClearCardFilter();
                      }
                    }
                  }}
                  onDragOver={(ev) => {
                    if (!onRescheduleTaskDate) return;
                    ev.preventDefault();
                    ev.dataTransfer.dropEffect = 'move';
                    if (dragOverDate !== c.dateStr) setDragOverDate(c.dateStr);
                  }}
                  onDragLeave={() => {
                    if (dragOverDate === c.dateStr) setDragOverDate(null);
                  }}
                  onDrop={(ev) => {
                    ev.preventDefault();
                    setDragOverDate(null);
                    if (!onRescheduleTaskDate) return;
                    try {
                      const raw = ev.dataTransfer.getData('text/plain');
                      const parsed = JSON.parse(raw) as { taskId?: string; isReminder?: boolean };
                      if (
                        parsed &&
                        typeof parsed.taskId === 'string' &&
                        parsed.taskId.trim() &&
                        isValidDateStr(c.dateStr)
                      ) {
                        onRescheduleTaskDate(parsed.taskId, c.dateStr, Boolean(parsed.isReminder));
                      }
                    } catch {
                      // Ignore non-task drops
                    }
                  }}
                  className={`min-h-[54px] sm:min-h-[88px] rounded-lg border p-1 sm:p-1.5 flex flex-col gap-1 text-left transition-colors overflow-hidden cursor-pointer ${
                    dragOverDate === c.dateStr
                      ? 'bg-indigo-100 dark:bg-indigo-950/80 border-indigo-600 ring-2 ring-indigo-500/50'
                      : highlightClass
                      ? highlightClass
                      : isSel
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500'
                      : c.isSat
                      ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200/60 dark:border-blue-900/40 hover:border-indigo-400'
                      : c.isSun
                      ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200/60 dark:border-rose-900/40 hover:border-indigo-400'
                      : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  } ${
                    activeCardFilter !== 'none' && !isCardHighlighted
                      ? 'opacity-45'
                      : c.isOtherMonth
                      ? 'opacity-45'
                      : ''
                  } ${isToday ? 'ring-1 ring-indigo-600' : ''}`}
                >
                  <div className="flex items-center justify-between w-full text-[11px] font-bold tabular-nums">
                    <span
                      className={
                        isToday
                          ? 'w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10.5px]'
                          : c.isSat
                          ? 'text-blue-600 dark:text-blue-400'
                          : c.isSun
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-200'
                      }
                    >
                      {c.dayNum}
                    </span>
                    {totalCount > 0 && (
                      <span className="text-[9.5px] sm:text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        {totalCount}
                      </span>
                    )}
                  </div>

                  {/* Mobile Compact Colored Dot Indicators (< sm) */}
                  {totalCount > 0 && (
                    <div className="flex sm:hidden flex-wrap items-center gap-0.5 mt-auto pt-0.5">
                      {tEvts.slice(0, 4).map((e, idx) => (
                        <span
                          key={`dot_${e.task.id}_${idx}`}
                          className={`w-1.5 h-1.5 rounded-full ${
                            e.isReminder
                              ? 'bg-teal-500'
                              : e.task.priority === 'critical'
                              ? 'bg-rose-500'
                              : e.task.priority === 'high'
                              ? 'bg-amber-500'
                              : 'bg-indigo-500'
                          }`}
                        />
                      ))}
                      {gEvts.slice(0, 2).map((ge) => (
                        <span
                          key={`gdot_${ge.id}`}
                          className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                        />
                      ))}
                    </div>
                  )}

                  {/* Desktop Text Chips (>= sm) - Draggable */}
                  <div className="hidden sm:block w-full space-y-0.5">
                    {tEvts.slice(0, 2).map((e, idx) => (
                      <div
                        key={`${e.task.id}_${idx}`}
                        draggable={!e.isProjected && Boolean(onRescheduleTaskDate)}
                        onDragStart={(ev) => {
                          if (e.isProjected) return;
                          ev.stopPropagation();
                          ev.dataTransfer.setData(
                            'text/plain',
                            JSON.stringify({ taskId: e.task.id, isReminder: e.isReminder })
                          );
                          ev.dataTransfer.effectAllowed = 'move';
                        }}
                        title={!e.isProjected && onRescheduleTaskDate ? 'Seret ke tanggal lain untuk mengubah jadwal' : undefined}
                        className={`text-[10px] font-semibold px-1 py-0.5 rounded truncate ${
                          !e.isProjected && onRescheduleTaskDate ? 'cursor-grab active:cursor-grabbing' : ''
                        } ${
                          e.isProjected
                            ? 'border border-dashed border-indigo-400 text-indigo-700 dark:text-indigo-300'
                            : e.isReminder
                            ? 'bg-teal-100 dark:bg-teal-950/80 text-teal-800 dark:text-teal-300'
                            : e.task.priority === 'critical'
                            ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300'
                            : e.task.priority === 'high'
                            ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300'
                            : 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {e.isProjected ? '↻ ' : e.isReminder ? '🔔 ' : ''}
                        {e.task.title}
                      </div>
                    ))}
                    {gEvts.slice(0, Math.max(1, 3 - tEvts.slice(0, 2).length)).map((ge) => (
                      <div
                        key={ge.id}
                        className="text-[10px] font-semibold px-1 py-0.5 rounded truncate bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300"
                      >
                        GCal: {ge.summary}
                      </div>
                    ))}
                    {totalCount > 3 && (
                      <div className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400">
                        +{totalCount - 3} lainnya
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              Tugas Deadline
            </span>
            <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-teal-500" />
              Pengingat (Tanpa Deadline)
            </span>
            <span>Garis Putus: Berulang</span>
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Google Calendar
            </span>
          </div>
        </div>

        {/* Side Day / Filtered Card Panel */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 shadow-xs space-y-3">
          {activeCardFilter !== 'none' ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">
                    Ringkasan Kalender · {monthTitle}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {cardFilterResult.label} (
                    {activeCardFilter === 'completed'
                      ? cardFilterResult.completedItems.length
                      : cardFilterResult.taskItems.length}
                    )
                  </h3>
                </div>
                {onClearCardFilter && (
                  <button
                    type="button"
                    onClick={onClearCardFilter}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer shrink-0"
                  >
                    Lihat Tanggal
                  </button>
                )}
              </div>

              {activeCardFilter === 'completed' ? (
                cardFilterResult.completedItems.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    Tidak ada tugas selesai pada bulan kalender ini.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
                    {cardFilterResult.completedItems.map(({ dateStr, item }) => (
                      <button
                        key={`cal_comp_${item.id}`}
                        type="button"
                        onClick={() => {
                          onSelectDate(dateStr);
                          onClearCardFilter?.();
                        }}
                        className="w-full text-left p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 hover:border-emerald-400 cursor-pointer space-y-1 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 line-through">
                            {item.title}
                          </span>
                          <span className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                            {formatDisplayDate(dateStr, null)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.category || 'Umum'}
                          {item.subcategory ? ` / ${item.subcategory}` : ''} · Selesai{' '}
                          {formatShortDateTime(item.completedAt)}
                        </div>
                      </button>
                    ))}
                  </div>
                )
              ) : cardFilterResult.taskItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                  Tidak ada tugas yang cocok pada bulan kalender ini.
                </div>
              ) : (
                <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
                  {cardFilterResult.taskItems.map(({ dateStr, entry }, idx) => {
                    const { task, isProjected, isReminder } = entry;
                    const prio = getPriorityMeta(task.priority);
                    const overdueKind = !isProjected
                      ? getTaskOverdueKind(task, Date.now(), todayStr)
                      : null;
                    const schedTime = isReminder
                      ? task.reminderTime || '09:00'
                      : task.dueTime || '09:00';
                    return (
                      <div
                        key={`cal_flt_${task.id}_${dateStr}_${idx}`}
                        className={`p-2.5 rounded-lg border space-y-1.5 ${
                          overdueKind === 'deadline'
                            ? 'border-rose-200 dark:border-rose-800/80 bg-rose-50/50 dark:bg-rose-950/20'
                            : overdueKind === 'reminder'
                            ? 'border-amber-200 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/20'
                            : isReminder
                            ? 'border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectDate(dateStr);
                              onClearCardFilter?.();
                            }}
                            title={
                              task.description && task.description.trim()
                                ? `${task.title} — ${task.description.trim()}`
                                : task.title
                            }
                            className="text-left text-xs leading-snug text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer min-w-0 flex-1 line-clamp-3 break-words"
                          >
                            <span className="font-bold">{task.title}</span>
                            {task.description && task.description.trim() && (
                              <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400">
                                {' '}
                                <ArrowRight className="inline w-3 h-3 text-indigo-500 mx-0.5 -mt-0.5 shrink-0" />{' '}
                                {task.description.trim()}
                              </span>
                            )}
                          </button>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${prio.badgeClass}`}
                          >
                            {prio.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1.5 flex-wrap">
                            {overdueKind === 'deadline' && (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-rose-700 dark:text-rose-300">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Terlambat ·
                              </span>
                            )}
                            {overdueKind === 'reminder' && (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700 dark:text-amber-300">
                                <Clock className="w-3 h-3 shrink-0" />
                                Terlewat ·
                              </span>
                            )}
                            <span>
                              {formatDisplayDate(dateStr, schedTime)} · {task.category}
                              {isProjected ? ' · Berulang' : ''}
                            </span>
                          </span>
                          {!isProjected && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onToggleComplete(task.id)}
                                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer min-h-[30px]"
                              >
                                Selesai
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditTask(task.id)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[30px]"
                              >
                                Edit
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Jadwal Tanggal
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {formatDisplayDate(selectedDate, null)}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onAddTaskForDate(selectedDate)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tugas
                  </button>
                  {isCalendarConnected && (
                    <button
                      type="button"
                      onClick={() => setShowAddEventForm((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer min-h-[36px]"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      GCal
                    </button>
                  )}
                </div>
              </div>

          {showAddEventForm && isCalendarConnected && (
            <form
              onSubmit={handleSubmitNewEvent}
              className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2"
            >
              <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                Buat Acara Google Calendar Baru
              </div>
              <input
                type="text"
                required
                value={evSummary}
                onChange={(e) => setEvSummary(e.target.value)}
                placeholder="Nama acara..."
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              />
              <textarea
                rows={2}
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                placeholder="Catatan (opsional)"
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="time"
                  value={evTime}
                  onChange={(e) => setEvTime(e.target.value)}
                  className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={evDuration}
                  onChange={(e) => setEvDuration(Number(e.target.value))}
                  className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value={30}>30 Menit</option>
                  <option value={60}>1 Jam</option>
                  <option value={120}>2 Jam</option>
                </select>
              </div>
              {calendars.length > 0 && (
                <select
                  value={evCalendarId}
                  onChange={(e) => setEvCalendarId(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                >
                  {calendars
                    .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary} {c.primary ? '(Utama)' : ''}
                      </option>
                    ))}
                </select>
              )}
              <div className="flex justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddEventForm(false)}
                  className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[34px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer min-h-[34px]"
                >
                  Simpan Acara
                </button>
              </div>
            </form>
          )}

          {/* TaskFlow Tasks on Selected Date */}
          <div className="space-y-2">
            {dayTasks.length === 0 && dayGoogleEvents.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                Tidak ada jadwal pada tanggal ini.
              </div>
            ) : (
              <>
                {dayTasks.map(({ task, isProjected, isReminder }, idx) => {
                  const prio = getPriorityMeta(task.priority);
                  const overdueKind = !isProjected
                    ? getTaskOverdueKind(task, Date.now(), todayStr)
                    : null;
                  const schedTime = isReminder
                    ? task.reminderTime || '09:00'
                    : task.dueTime || '09:00';
                  return (
                    <div
                      key={`${task.id}_${idx}`}
                      className={`p-3 rounded-lg border space-y-2 ${
                        overdueKind === 'deadline'
                          ? 'border-rose-200 dark:border-rose-800/80 bg-rose-50/50 dark:bg-rose-950/20'
                          : overdueKind === 'reminder'
                          ? 'border-amber-200 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/20'
                          : isReminder
                          ? 'border-teal-200 dark:border-teal-800/70 bg-teal-50/40 dark:bg-teal-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className="min-w-0 flex-1 text-xs leading-snug line-clamp-3 break-words"
                          title={
                            task.description && task.description.trim()
                              ? `${task.title} — ${task.description.trim()}`
                              : task.title
                          }
                        >
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {task.title}
                          </span>
                          {task.description && task.description.trim() && (
                            <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400">
                              {' '}
                              <ArrowRight className="inline w-3 h-3 text-indigo-500 mx-0.5 -mt-0.5 shrink-0" />{' '}
                              {task.description.trim()}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${prio.badgeClass}`}
                        >
                          {prio.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {overdueKind === 'deadline' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300 text-[10.5px]">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Terlambat
                          </span>
                        )}
                        {overdueKind === 'reminder' && (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300 text-[10.5px]">
                            <Clock className="w-3 h-3 shrink-0" />
                            Terlewat
                          </span>
                        )}
                        {isReminder && !overdueKind && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-semibold text-[10px]">
                            <BellRing className="w-2.5 h-2.5" />
                            Pengingat (Tanpa Deadline)
                          </span>
                        )}
                        <span>
                          {schedTime} · {task.category}
                          {isProjected ? ' · Proyeksi Berulang' : ''}
                        </span>
                      </div>
                      {(task.tags || []).length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {(task.tags || []).map((tg) => (
                            <span
                              key={tg}
                              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                            >
                              <Hash className="w-2.5 h-2.5" />
                              {tg}
                            </span>
                          ))}
                        </div>
                      )}
                      {!isProjected && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onToggleComplete(task.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Selesai
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditTask(task.id)}
                            className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Edit
                          </button>
                          {isCalendarConnected && hasValidDeadline(task) && (
                            <button
                              type="button"
                              onClick={() => onSyncTaskToCalendar(task)}
                              className="px-2.5 py-1.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                            >
                              {task.googleCalendarEventId ? 'Update GCal' : 'Kirim ke GCal'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Google Calendar Events on Selected Date */}
                {dayGoogleEvents.map((ev) => (
                  <div
                    key={`${ev.calendarId}_${ev.id}`}
                    className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/25 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {ev.summary}
                      </div>
                      <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                        Google Calendar
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      {ev.isAllDay ? 'Sepanjang Hari' : `${ev.startTime || ''}`}
                      {ev.calendarSummary ? ` · ${ev.calendarSummary}` : ''}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </div>
                    {ev.description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {ev.description}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onImportGoogleEventAsTask(ev)}
                        className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        Jadikan Tugas
                      </button>
                      {ev.htmlLink && isSafeHttpUrl(ev.htmlLink) && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <span>Buka</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onRequestDeleteGoogleEvent(ev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[11px] font-semibold hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

