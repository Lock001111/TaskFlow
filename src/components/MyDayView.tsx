import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CalendarArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CornerDownRight,
  GripVertical,
  Hash,
  Inbox,
  Pencil,
  Pin,
  Rows3,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  CategoryGroup,
  CompletedHistoryItem,
  NotificationTemplate,
  QuickPresetItem,
  TaskDensity,
  TaskItem,
} from '../types/taskflow';
import {
  formatDisplayDate,
  formatShortDateTime,
  getCategoryColor,
  getPriorityMeta,
  getTaskDeadlineVisualState,
  getTaskOverdueKind,
  groupItemsByCategoryAndSubcategory,
  hasValidDeadline,
  hasValidReminder,
  parseDueTimestamp,
  toDateStr,
  type QuickAddDefaultTimeConfig,
} from '../lib/utils';
import { QuickAddBar, type QuickAddSubmitPayload } from './QuickAddBar';
import { useCategoryPointerDrag } from '../hooks/useCategoryPointerDrag';

export type MyDayFocusScope = 'all' | 'today' | 'active' | 'overdue' | 'upcoming' | 'completed';

interface SwipeableFocusRowProps {
  compact?: boolean;
  onSwipeRight: () => void;
  onSwipeLeft?: () => void;
  children: React.ReactNode;
}

const SwipeableFocusRow: React.FC<SwipeableFocusRowProps> = ({
  compact = false,
  onSwipeRight,
  onSwipeLeft,
  children,
}) => {
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchRef = useRef<{ x: number; y: number; lock: 'h' | 'v' | null } | null>(null);
  const hapticFiredRef = useRef<'left' | 'right' | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('input, textarea, select, [data-no-swipe="true"]')) return;
    const t = e.touches[0];
    // Reserve far-left edge for navigation drawer gesture
    if (t.clientX <= 24) return;
    hapticFiredRef.current = null;
    touchRef.current = { x: t.clientX, y: t.clientY, lock: null };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchRef.current || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - touchRef.current.x;
    const dy = t.clientY - touchRef.current.y;

    if (!touchRef.current.lock) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        touchRef.current.lock = 'v';
        return;
      }
      if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        touchRef.current.lock = 'h';
      } else {
        return;
      }
    }

    if (touchRef.current.lock === 'h') {
      e.stopPropagation();
      const maxLeft = onSwipeLeft ? -105 : 0;
      const clamped = Math.max(maxLeft, Math.min(105, dx));
      if (clamped >= 72 && hapticFiredRef.current !== 'right') {
        hapticFiredRef.current = 'right';
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      } else if (clamped <= -72 && onSwipeLeft && hapticFiredRef.current !== 'left') {
        hapticFiredRef.current = 'left';
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      } else if (Math.abs(clamped) < 64) {
        hapticFiredRef.current = null;
      }
      setSwipeOffset(clamped);
    }
  };

  const handleTouchEnd = () => {
    if (touchRef.current?.lock === 'h') {
      if (swipeOffset >= 72) {
        onSwipeRight();
      } else if (swipeOffset <= -72 && onSwipeLeft) {
        onSwipeLeft();
      }
    }
    touchRef.current = null;
    hapticFiredRef.current = null;
    setSwipeOffset(0);
  };

  const locked = Math.abs(swipeOffset) >= 72;
  const radiusClass = compact ? 'rounded-lg' : 'rounded-xl';

  return (
    <div data-swipe-card="true" className={`relative overflow-hidden ${radiusClass}`}>
      {Math.abs(swipeOffset) > 12 && (
        <div
          className={`absolute inset-0 flex items-center justify-between px-3.5 text-xs font-bold text-white ${radiusClass} pointer-events-none transition-colors ${
            swipeOffset > 0
              ? locked
                ? 'bg-emerald-600'
                : 'bg-emerald-600/80'
              : locked
              ? 'bg-indigo-600'
              : 'bg-indigo-600/80'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Check className={`w-4 h-4 transition-transform ${locked && swipeOffset > 0 ? 'scale-125' : ''}`} />
            {locked && swipeOffset > 0 ? 'Lepas: Selesai ✓' : 'Geser: Selesai'}
          </span>
          {onSwipeLeft && (
            <span className="inline-flex items-center gap-1.5">
              {locked && swipeOffset < 0 ? 'Lepas: Besok →' : 'Geser: Besok'}
              <CalendarArrowUp
                className={`w-4 h-4 transition-transform ${locked && swipeOffset < 0 ? 'scale-125' : ''}`}
              />
            </span>
          )}
        </div>
      )}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={
          swipeOffset !== 0
            ? { transform: `translateX(${swipeOffset}px)`, transition: 'none' }
            : { transform: 'translateX(0)', transition: 'transform 180ms ease-out' }
        }
      >
        {children}
      </div>
    </div>
  );
};

interface MyDayViewProps {
  tasks: TaskItem[];
  completedHistory: CompletedHistoryItem[];
  categories: CategoryGroup[];
  knownTags?: string[];
  todayKey?: string;
  templates: NotificationTemplate[];
  quickPresets?: QuickPresetItem[];
  defaultTimeConfig?: QuickAddDefaultTimeConfig | null;
  showQuickInbox?: boolean;
  pinned: boolean;
  density?: TaskDensity;
  onToggleDensity?: () => void;
  focusScope?: MyDayFocusScope;
  onResetFocusScope?: () => void;
  onTogglePin: () => void;
  onQuickCreate: (payload: QuickAddSubmitPayload) => void;
  onOpenFullModal: (prefill: QuickAddSubmitPayload) => void;
  onOpenPresetModal?: () => void;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
  onToggleComplete: (taskId: string) => void;
  onEditTask: (taskId: string) => void;
  onMoveToTomorrow: (taskId: string) => void;
  onMarkDetailsReady: (taskId: string) => void;
  onReorderCategories?: (categories: CategoryGroup[]) => void;
}

export const MyDayView: React.FC<MyDayViewProps> = ({
  tasks,
  completedHistory,
  categories,
  knownTags = [],
  todayKey,
  templates,
  quickPresets,
  defaultTimeConfig,
  showQuickInbox = false,
  pinned,
  density = 'compact',
  onToggleDensity,
  focusScope = 'all',
  onResetFocusScope,
  onTogglePin,
  onQuickCreate,
  onOpenFullModal,
  onOpenPresetModal,
  registerInlineCancel,
  onToggleComplete,
  onEditTask,
  onMoveToTomorrow,
  onMarkDetailsReady,
  onReorderCategories,
}) => {
  const isCompact = density === 'compact';
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const knownCategoryKeySet = useMemo(
    () => new Set(categories.map((c) => c.name.trim().toLowerCase())),
    [categories]
  );

  const handleReorderCategoryByKey = (fromKey: string, toKey: string) => {
    if (!onReorderCategories || !fromKey || !toKey || fromKey === toKey) return;
    const fromIdx = categories.findIndex((c) => c.name.trim().toLowerCase() === fromKey);
    const toIdx = categories.findIndex((c) => c.name.trim().toLowerCase() === toKey);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const next = [...categories];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorderCategories(next);
  };

  const {
    draggingCatKey,
    dragOverCatKey,
    activeDragPreview,
    startHeaderPointerDown,
    shouldSuppressClick,
  } = useCategoryPointerDrag({
    onReorderByKey: handleReorderCategoryByKey,
  });
  const todayStr = todayKey || toDateStr(new Date());
  const todayLabel = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);

  const urgentOverdue = useMemo(
    () =>
      activeTasks.filter((t) => {
        const state = getTaskDeadlineVisualState(t, templates);
        return (
          state === 'overdue' ||
          state === 'missed_reminder' ||
          (t.priority === 'critical' && (!hasValidDeadline(t) || (t.dueDate || '') <= todayStr))
        );
      }),
    [activeTasks, templates, todayStr]
  );

  const urgentIds = useMemo(() => new Set(urgentOverdue.map((t) => t.id)), [urgentOverdue]);

  const dueTodayOrReminder = useMemo(
    () =>
      activeTasks.filter(
        (t) =>
          !urgentIds.has(t.id) &&
          ((hasValidDeadline(t) && t.dueDate === todayStr) ||
            (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate === todayStr))
      ),
    [activeTasks, urgentIds, todayStr]
  );

  const inboxNeedsDetails = useMemo(
    () => activeTasks.filter((t) => t.needsDetails),
    [activeTasks]
  );

  const completedToday = useMemo(
    () =>
      completedHistory.filter((h) => h.completedAt && h.completedAt.slice(0, 10) === todayStr),
    [completedHistory, todayStr]
  );

  // Scope lists matching the Fokus Hari Ini summary cards so clicking cards keeps user in Fokus Hari Ini
  const scopedTasks = useMemo(() => {
    const nowMs = Date.now();
    const sevenMs = nowMs + 7 * 86400000;
    if (focusScope === 'today') {
      return activeTasks.filter((t) => {
        if (getTaskOverdueKind(t, nowMs, todayStr) !== null) return false;
        return (
          (hasValidDeadline(t) && t.dueDate === todayStr) ||
          (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate === todayStr)
        );
      });
    }
    if (focusScope === 'active') return activeTasks;
    if (focusScope === 'overdue') {
      return activeTasks.filter((t) => getTaskOverdueKind(t, nowMs, todayStr) !== null);
    }
    if (focusScope === 'upcoming') {
      return activeTasks.filter((t) => {
        const ms = parseDueTimestamp(t);
        return hasValidDeadline(t) && ms !== null && ms >= nowMs && ms <= sevenMs;
      });
    }
    return [];
  }, [activeTasks, focusScope, todayStr]);

  const totalFocusCount = urgentOverdue.length + dueTodayOrReminder.length + completedToday.length;
  const progressPct =
    totalFocusCount > 0 ? Math.round((completedToday.length / totalFocusCount) * 100) : 0;

  const toggleGroupCollapse = (collapseKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [collapseKey]: !prev[collapseKey] }));
  };

  const renderFocusRow = (
    task: TaskItem,
    badge?: 'overdue' | 'today' | 'inbox' | 'scoped'
  ) => {
    const prio = getPriorityMeta(task.priority);
    const catColor = getCategoryColor(categories, task.category);
    const hasDl = hasValidDeadline(task);
    const hasRem = !hasDl && hasValidReminder(task);
    const overdueKind = getTaskOverdueKind(task, Date.now(), todayStr);
    const isOverdueDeadline = overdueKind === 'deadline';
    const isMissedReminder = overdueKind === 'reminder';
    const doneSubs = (task.subtasks || []).filter((s) => s.done).length;
    const tags = task.tags || [];

    if (isCompact) {
      return (
        <SwipeableFocusRow
          key={`${badge || 'row'}_${task.id}`}
          compact
          onSwipeRight={() => onToggleComplete(task.id)}
          onSwipeLeft={badge !== 'inbox' ? () => onMoveToTomorrow(task.id) : undefined}
        >
          <div
            className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 transition-colors ${
            isOverdueDeadline
              ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20'
              : isMissedReminder
              ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/20'
              : badge === 'inbox'
              ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15'
              : hasRem
              ? 'border-teal-200 dark:border-teal-900/60 bg-teal-50/30 dark:bg-teal-950/15'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onToggleComplete(task.id)}
              aria-label="Tandai selesai"
              className="w-4.5 h-4.5 rounded-md border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-emerald-500 flex items-center justify-center shrink-0 cursor-pointer"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: catColor }}
                  title={task.category}
                />
                <button
                  type="button"
                  onClick={() => onEditTask(task.id)}
                  className={`text-xs font-bold text-slate-900 dark:text-slate-100 truncate text-left hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer ${
                    task.description?.trim() ? 'max-w-[58%] sm:max-w-[52%] shrink-0' : 'min-w-0'
                  }`}
                >
                  {task.title}
                </button>
                <span
                  className={`inline-flex items-center justify-center h-[18px] px-1.5 rounded border text-[10px] leading-none font-semibold whitespace-nowrap shrink-0 ${prio.badgeClass}`}
                >
                  {prio.label}
                </span>
                {task.description?.trim() && (
                  <span
                    className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate min-w-0 flex-1"
                    title={task.description}
                  >
                    — {task.description.replace(/\s+/g, ' ').trim()}
                  </span>
                )}
                {task.needsDetails && (
                  <Sparkles className="w-3 h-3 text-amber-500 shrink-0" aria-label="Input Cepat" />
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                {task.subcategory && (
                  <>
                    <span className="font-medium text-slate-600 dark:text-slate-300 truncate max-w-[110px]">
                      {task.subcategory}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                {hasDl ? (
                  <span
                    className={
                      isOverdueDeadline
                        ? 'inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-300 font-semibold'
                        : ''
                    }
                  >
                    {isOverdueDeadline && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
                    {isOverdueDeadline ? 'TERLAMBAT · ' : ''}
                    {formatDisplayDate(task.dueDate, task.dueTime)}
                  </span>
                ) : hasRem ? (
                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold ${
                      isMissedReminder
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-teal-700 dark:text-teal-300 font-medium'
                    }`}
                  >
                    {isMissedReminder ? (
                      <Clock className="w-2.5 h-2.5 shrink-0" />
                    ) : (
                      <BellRing className="w-2.5 h-2.5 shrink-0" />
                    )}
                    {isMissedReminder ? 'TERLEWAT · ' : ''}
                    {formatDisplayDate(task.reminderDate, task.reminderTime)}
                  </span>
                ) : (
                  <span>Tanpa Deadline</span>
                )}
                {task.subtasks.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {doneSubs}/{task.subtasks.length}
                    </span>
                  </>
                )}
                {tags.slice(0, 2).map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    #{tg}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {badge === 'inbox' ? (
              <>
                <button
                  type="button"
                  onClick={() => onEditTask(task.id)}
                  title="Lengkapi Detail"
                  className="inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  <Pencil className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Lengkapi</span>
                </button>
                <button
                  type="button"
                  onClick={() => onMarkDetailsReady(task.id)}
                  title="Tandai Siap"
                  aria-label="Tandai Siap"
                  className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onToggleComplete(task.id)}
                  title="Tandai selesai"
                  className="inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  <Check className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Selesai</span>
                </button>
                <button
                  type="button"
                  onClick={() => onMoveToTomorrow(task.id)}
                  title="Geser jadwal ke besok"
                  aria-label="Geser jadwal ke besok"
                  className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <CalendarArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onEditTask(task.id)}
                  title="Edit tugas"
                  aria-label="Edit tugas"
                  className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
        </div>
        </SwipeableFocusRow>
      );
    }

    return (
      <SwipeableFocusRow
        key={`${badge || 'row'}_${task.id}`}
        onSwipeRight={() => onToggleComplete(task.id)}
        onSwipeLeft={badge !== 'inbox' ? () => onMoveToTomorrow(task.id) : undefined}
      >
        <div
          className={`rounded-xl border p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors ${
          isOverdueDeadline
            ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/20'
            : isMissedReminder
            ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/20'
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
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words leading-snug">
                {task.title}
              </span>
              <span
                className={`inline-flex items-center justify-center px-2 py-0.5 rounded-md border text-[10.5px] sm:text-[11px] leading-none font-semibold whitespace-nowrap shrink-0 ${prio.badgeClass}`}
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
            {task.description?.trim() && (
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                {task.description}
              </p>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: catColor }}
                />
                {task.category}
                {task.subcategory ? ` / ${task.subcategory}` : ''}
              </span>
              <span aria-hidden="true">·</span>
              {hasDl ? (
                <span
                  className={
                    isOverdueDeadline
                      ? 'inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-semibold'
                      : ''
                  }
                >
                  {isOverdueDeadline && <AlertTriangle className="w-3 h-3 shrink-0" />}
                  {isOverdueDeadline ? 'TERLAMBAT · ' : 'Deadline: '}
                  {formatDisplayDate(task.dueDate, task.dueTime)}
                </span>
              ) : hasRem ? (
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    isMissedReminder
                      ? 'text-amber-700 dark:text-amber-300 font-semibold'
                      : 'text-teal-700 dark:text-teal-300'
                  }`}
                >
                  {isMissedReminder ? (
                    <Clock className="w-3 h-3 shrink-0" />
                  ) : (
                    <BellRing className="w-3 h-3 shrink-0" />
                  )}
                  {isMissedReminder ? 'TERLEWAT · ' : 'Pengingat: '}
                  {formatDisplayDate(task.reminderDate, task.reminderTime)}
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

        <div className="flex items-center justify-end gap-1.5 shrink-0 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800/80 sm:border-t-0 sm:pt-0">
          {badge === 'inbox' ? (
            <>
              <button
                type="button"
                onClick={() => onEditTask(task.id)}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[38px] flex-1 sm:flex-initial"
              >
                <Pencil className="w-3.5 h-3.5 shrink-0" />
                Lengkapi Detail
              </button>
              <button
                type="button"
                onClick={() => onMarkDetailsReady(task.id)}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[38px]"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                Tandai Siap
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onToggleComplete(task.id)}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer min-h-[38px] flex-1 sm:flex-initial"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                Selesai
              </button>
              <button
                type="button"
                onClick={() => onMoveToTomorrow(task.id)}
                title="Geser jadwal ke besok"
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[38px]"
              >
                <CalendarArrowUp className="w-3.5 h-3.5 shrink-0" />
                Besok
              </button>
              <button
                type="button"
                onClick={() => onEditTask(task.id)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-w-[38px] min-h-[38px] flex items-center justify-center"
                title="Edit tugas"
                aria-label="Edit tugas"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
      </SwipeableFocusRow>
    );
  };

  const renderGroupedTaskList = (
    list: TaskItem[],
    sectionPrefix: string,
    badge: 'overdue' | 'today' | 'inbox' | 'scoped'
  ) => {
    const grouped = groupItemsByCategoryAndSubcategory(list, categories);
    return (
      <div className="space-y-4">
        {grouped.map((catBucket) => {
          const cKey = `${sectionPrefix}_${catBucket.key}`;
          const isCollapsed = Boolean(collapsedGroups[cKey]);
          const hasNamedSubgroups =
            catBucket.subgroups.length > 1 ||
            (catBucket.subgroups.length === 1 && !catBucket.subgroups[0].isUncategorizedSub);

          const canDragCat = Boolean(onReorderCategories) && knownCategoryKeySet.has(catBucket.key);
          const isBeingDragged = draggingCatKey === catBucket.key;
          const isDropTarget = dragOverCatKey === catBucket.key && draggingCatKey !== catBucket.key;

          return (
            <div
              key={cKey}
              data-cat-drop-key={canDragCat ? catBucket.key : undefined}
              data-cat-drop-section={sectionPrefix}
              style={{ borderColor: `${catBucket.color}88` }}
              className={`rounded-xl border-2 bg-white/85 dark:bg-slate-900/55 overflow-hidden shadow-xs transition-all ${
                isBeingDragged ? 'opacity-55 scale-[0.99]' : ''
              } ${isDropTarget ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950' : ''}`}
            >
              <div
                role="button"
                tabIndex={0}
                onPointerDown={(e) =>
                  startHeaderPointerDown(e, {
                    canDrag: canDragCat,
                    key: catBucket.key,
                    label: catBucket.label,
                    color: catBucket.color,
                    sectionScope: sectionPrefix,
                  })
                }
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  toggleGroupCollapse(cKey);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleGroupCollapse(cKey);
                  }
                }}
                style={{ backgroundColor: `${catBucket.color}12` }}
                title={canDragCat ? 'Klik untuk buka/tutup · Seret untuk ubah urutan kategori' : undefined}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80 text-left cursor-pointer hover:brightness-95 transition-all select-none"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {canDragCat && (
                    <span
                      data-cat-drag-handle="true"
                      className="inline-flex items-center p-0.5 -ml-1 rounded text-slate-400 dark:text-slate-500 shrink-0 cursor-grab active:cursor-grabbing touch-none"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                  )}
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
                    style={{
                      backgroundColor: `${catBucket.color}20`,
                      borderColor: `${catBucket.color}45`,
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: catBucket.color }}
                    />
                    <span className="truncate">{catBucket.label}</span>
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                  {catBucket.totalCount} tugas
                </span>
              </div>

              {!isCollapsed && (
                <div className={isCompact ? 'p-2 space-y-2' : 'p-2.5 sm:p-3 space-y-3'}>
                  {catBucket.subgroups.map((sub, subIdx) => (
                    <div
                      key={`${cKey}_${sub.key}`}
                      className={`${isCompact ? 'space-y-1.5' : 'space-y-2'} ${
                        subIdx > 0
                          ? isCompact
                            ? 'pt-2 border-t border-slate-200/70 dark:border-slate-800'
                            : 'pt-2.5 border-t border-slate-200/70 dark:border-slate-800'
                          : ''
                      }`}
                    >
                      {hasNamedSubgroups && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{sub.label}</span>
                          <span className="text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                            ({sub.items.length})
                          </span>
                        </div>
                      )}
                      <div className={isCompact ? 'space-y-1.5' : 'space-y-2'}>
                        {sub.items.map((t) => renderFocusRow(t, badge))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderGroupedCompletedHistory = (items: CompletedHistoryItem[]) => {
    const grouped = groupItemsByCategoryAndSubcategory(items, categories);
    return (
      <div className="space-y-4">
        {grouped.map((catBucket) => {
          const cKey = `completed_${catBucket.key}`;
          const isCollapsed = Boolean(collapsedGroups[cKey]);
          const hasNamedSubgroups =
            catBucket.subgroups.length > 1 ||
            (catBucket.subgroups.length === 1 && !catBucket.subgroups[0].isUncategorizedSub);

          const canDragCat = Boolean(onReorderCategories) && knownCategoryKeySet.has(catBucket.key);
          const isBeingDragged = draggingCatKey === catBucket.key;
          const isDropTarget = dragOverCatKey === catBucket.key && draggingCatKey !== catBucket.key;

          return (
            <div
              key={cKey}
              data-cat-drop-key={canDragCat ? catBucket.key : undefined}
              data-cat-drop-section="completed"
              style={{ borderColor: `${catBucket.color}88` }}
              className={`rounded-xl border-2 bg-white/85 dark:bg-slate-900/55 overflow-hidden shadow-xs transition-all ${
                isBeingDragged ? 'opacity-55 scale-[0.99]' : ''
              } ${isDropTarget ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950' : ''}`}
            >
              <div
                role="button"
                tabIndex={0}
                onPointerDown={(e) =>
                  startHeaderPointerDown(e, {
                    canDrag: canDragCat,
                    key: catBucket.key,
                    label: catBucket.label,
                    color: catBucket.color,
                    sectionScope: 'completed',
                  })
                }
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  toggleGroupCollapse(cKey);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleGroupCollapse(cKey);
                  }
                }}
                style={{ backgroundColor: `${catBucket.color}12` }}
                title={canDragCat ? 'Klik untuk buka/tutup · Seret untuk ubah urutan kategori' : undefined}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80 text-left cursor-pointer hover:brightness-95 transition-all select-none"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {canDragCat && (
                    <span
                      data-cat-drag-handle="true"
                      className="inline-flex items-center p-0.5 -ml-1 rounded text-slate-400 dark:text-slate-500 shrink-0 cursor-grab active:cursor-grabbing touch-none"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                  )}
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-bold text-slate-900 dark:text-slate-100 truncate"
                    style={{
                      backgroundColor: `${catBucket.color}20`,
                      borderColor: `${catBucket.color}45`,
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: catBucket.color }}
                    />
                    <span className="truncate">{catBucket.label}</span>
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/60 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                  {catBucket.totalCount} selesai
                </span>
              </div>

              {!isCollapsed && (
                <div className="p-2.5 sm:p-3 space-y-2.5">
                  {catBucket.subgroups.map((sub, subIdx) => (
                    <div
                      key={`${cKey}_${sub.key}`}
                      className={`space-y-1.5 ${
                        subIdx > 0 ? 'pt-2 border-t border-slate-200/70 dark:border-slate-800' : ''
                      }`}
                    >
                      {hasNamedSubgroups && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          <CornerDownRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{sub.label}</span>
                          <span className="text-slate-500 dark:text-slate-400 font-semibold tabular-nums">
                            ({sub.items.length})
                          </span>
                        </div>
                      )}
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                        {sub.items.map((h) => (
                          <div
                            key={h.id}
                            className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="line-through text-slate-600 dark:text-slate-300 font-semibold break-words">
                                {h.title}
                              </div>
                              {(h.tags || []).length > 0 && (
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  {(h.tags || []).map((tg) => (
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
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                              ✓ {formatShortDateTime(h.completedAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const scopeMeta: Record<
    Exclude<MyDayFocusScope, 'all'>,
    { title: string; subtitle: string; emptyText: string; icon: React.ReactNode; badge: 'scoped' | 'overdue' | 'today' }
  > = {
    today: {
      title: 'Tugas Aktif Hari Ini',
      subtitle: 'Jadwal deadline dan reminder hari ini yang belum terlewat, dikelompokkan per kategori.',
      emptyText: 'Belum ada jadwal deadline atau reminder aktif untuk hari ini.',
      icon: <Sun className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
      badge: 'today',
    },
    active: {
      title: 'Semua Tugas Aktif',
      subtitle: 'Menampilkan seluruh tugas aktif dikelompokkan berdasarkan kategori & subkategori.',
      emptyText: 'Belum ada tugas aktif saat ini.',
      icon: <Sun className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
      badge: 'scoped',
    },
    overdue: {
      title: 'Terlambat & Terlewat',
      subtitle: 'Deadline terlambat dan pengingat yang telah melewati tanggalnya.',
      emptyText: 'Tidak ada tugas terlambat atau pengingat terlewat. Mantap!',
      icon: <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
      badge: 'overdue',
    },
    upcoming: {
      title: 'Agenda 7 Hari Kedepan',
      subtitle: 'Tugas dengan batas waktu dalam 7 hari ke depan.',
      emptyText: 'Tidak ada jadwal deadline dalam 7 hari ke depan.',
      icon: <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      badge: 'scoped',
    },
    completed: {
      title: 'Riwayat Total Selesai',
      subtitle: 'Daftar tugas yang sudah diselesaikan dikelompokkan berdasarkan kategori & subkategori.',
      emptyText: 'Belum ada tugas yang selesai dicatat.',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      badge: 'scoped',
    },
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Header Banner */}
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
          pinned ? 'md:sticky md:top-[var(--tf-topbar-h,56px)] z-20 shadow-md' : 'shadow-xs'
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

        <div className="flex items-center gap-2 ml-auto sm:ml-0">
          <div className="text-right tabular-nums mr-1">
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

          {onToggleDensity && (
            <button
              type="button"
              onClick={onToggleDensity}
              title={
                isCompact
                  ? 'Mode Padat Aktif (Klik untuk Normal)'
                  : 'Ganti ke Mode Padat (Compact)'
              }
              className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                isCompact
                  ? 'bg-sky-600 border-sky-600 text-white'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400'
              }`}
            >
              <Rows3 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{isCompact ? 'Padat' : 'Normal'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? 'Lepas sematan header' : 'Sematkan header'}
            className={`hidden md:inline-flex h-9 w-9 items-center justify-center rounded-lg border cursor-pointer transition-colors ${
              pinned
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            <Pin className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Embedded Quick Add defaulting to No Deadline / No Reminder */}
      <QuickAddBar
        variant="inline"
        defaultDatePreset="none"
        categories={categories}
        knownTags={knownTags}
        quickPresets={quickPresets}
        defaultTimeConfig={defaultTimeConfig}
        onQuickCreate={onQuickCreate}
        onOpenFullModal={onOpenFullModal}
        onOpenPresetModal={onOpenPresetModal}
        registerInlineCancel={registerInlineCancel}
      />

      {focusScope !== 'all' ? (
        <section className="space-y-3">
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {scopeMeta[focusScope].icon}
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  {scopeMeta[focusScope].title} (
                  {focusScope === 'completed' ? completedHistory.length : scopedTasks.length})
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  {scopeMeta[focusScope].subtitle}
                </div>
              </div>
            </div>
            {onResetFocusScope && (
              <button
                type="button"
                onClick={onResetFocusScope}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali ke Fokus Hari Ini
              </button>
            )}
          </div>

          {focusScope === 'completed' ? (
            completedHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {scopeMeta.completed.emptyText}
              </div>
            ) : (
              renderGroupedCompletedHistory(completedHistory)
            )
          ) : scopedTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
              {scopeMeta[focusScope].emptyText}
            </div>
          ) : (
            renderGroupedTaskList(
              scopedTasks,
              `scope_${focusScope}`,
              scopeMeta[focusScope].badge
            )
          )}
        </section>
      ) : (
        <>
          {/* Section 1: Mendesak & Terlambat (Grouped by Category -> Subcategory) */}
          {urgentOverdue.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center gap-1.5 px-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                Mendesak & Terlambat/Terlewat ({urgentOverdue.length})
              </h3>
              {renderGroupedTaskList(urgentOverdue, 'urgent', 'overdue')}
            </section>
          )}

          {/* Section 2: Jadwal Hari Ini (Grouped by Category -> Subcategory) */}
          <section className="space-y-2.5">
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
              renderGroupedTaskList(dueTodayOrReminder, 'today', 'today')
            )}
          </section>

          {/* Section 3: Inbox Input Cepat (Only shown when Inbox quick toggle is active) */}
          {showQuickInbox && (
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5 px-1">
                <Inbox className="w-3.5 h-3.5" />
                Inbox Input Cepat — Perlu Dilengkapi ({inboxNeedsDetails.length})
              </h3>
              {inboxNeedsDetails.length === 0 ? (
                <div className="rounded-xl border border-dashed border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/15 py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada item Inbox Cepat yang menunggu dilengkapi.
                </div>
              ) : (
                renderGroupedTaskList(inboxNeedsDetails, 'inbox', 'inbox')
              )}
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
        </>
      )}

      {activeDragPreview && (
        <div
          className="fixed z-[90] pointer-events-none inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border-2 border-indigo-500 bg-white/95 dark:bg-slate-900/95 shadow-xl text-xs font-extrabold text-slate-900 dark:text-white"
          style={{
            left: activeDragPreview.pointerX + 14,
            top: activeDragPreview.pointerY - 14,
          }}
        >
          <GripVertical className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: activeDragPreview.color }}
          />
          <span>{activeDragPreview.label}</span>
        </div>
      )}
    </div>
  );
};
