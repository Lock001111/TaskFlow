import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  BookmarkPlus,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock,
  GripVertical,
  Hash,
  MoreHorizontal,
  Pencil,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CategoryGroup, NotificationTemplate, TaskDensity, TaskItem } from '../types/taskflow';
import {
  formatCompactMobileDate,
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
  density?: TaskDensity;
  variant?: 'list' | 'kanban';
  selectable?: boolean;
  selected?: boolean;
  draggableCard?: boolean;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
  onToggleSelect?: (id: string) => void;
  onToggleComplete: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleSubtask: (taskId: string, subId: string) => void;
  onAddSubtask: (taskId: string, title: string) => void;
  onDeleteSubtask: (taskId: string, subId: string) => void;
  onSyncCalendar: (task: TaskItem) => void;
  onSaveAsTemplate?: (task: TaskItem) => void;
  onTagClick?: (tag: string) => void;
  onMoveToTomorrow?: (id: string) => void;
  onDragStartCard?: (e: React.DragEvent, task: TaskItem) => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  categories,
  templates,
  isCalendarConnected,
  density = 'normal',
  variant = 'list',
  selectable = false,
  selected = false,
  draggableCard = false,
  registerInlineCancel,
  onToggleSelect,
  onToggleComplete,
  onEdit,
  onDelete,
  onToggleSubtask,
  onAddSubtask,
  onDeleteSubtask,
  onSyncCalendar,
  onSaveAsTemplate,
  onTagClick,
  onMoveToTomorrow,
  onDragStartCard,
}) => {
  const [quickSub, setQuickSub] = useState('');
  const [quickSubFocused, setQuickSubFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const quickSubRef = useRef<HTMLInputElement>(null);
  const mobileCardRef = useRef<HTMLDivElement>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchRef = useRef<{ x: number; y: number; lock: 'h' | 'v' | null } | null>(null);
  const hapticFiredRef = useRef<'left' | 'right' | null>(null);

  useEffect(() => {
    if (!quickSubFocused || !registerInlineCancel) return;
    return registerInlineCancel(`taskcard_quicksub_${task.id}`, () => {
      setQuickSub('');
      setQuickSubFocused(false);
      quickSubRef.current?.blur();
    });
  }, [quickSubFocused, registerInlineCancel, task.id]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const unreg = registerInlineCancel?.(`taskcard_mobile_menu_${task.id}`, () => {
      setMobileMenuOpen(false);
    });
    const onPointerDown = (e: PointerEvent) => {
      if (mobileCardRef.current && !mobileCardRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      unreg?.();
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [mobileMenuOpen, registerInlineCancel, task.id]);

  const prio = getPriorityMeta(task.priority);
  const priorityAccentClass =
    task.priority === 'critical'
      ? 'bg-rose-500 dark:bg-rose-400'
      : task.priority === 'high'
      ? 'bg-amber-500 dark:bg-amber-400'
      : task.priority === 'medium'
      ? 'bg-sky-500 dark:bg-sky-400'
      : 'bg-slate-400 dark:bg-slate-500';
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
  const isCompact = density === 'compact';

  const cardSurfaceClass =
    task.status === 'completed'
      ? 'bg-white/80 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 opacity-75'
      : visualState === 'overdue'
      ? 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800/80'
      : visualState === 'missed_reminder'
      ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800/80'
      : visualState === 'in_notif' && hasRem
      ? 'bg-teal-50/60 dark:bg-teal-950/20 border-teal-300 dark:border-teal-800/70'
      : visualState === 'in_notif'
      ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800/80'
      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800';

  const spotlightClass =
    task.status === 'completed'
      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
      : hasRem
      ? visualState === 'missed_reminder'
        ? 'bg-amber-600 dark:bg-amber-600 border-amber-600 text-white'
        : visualState === 'in_notif'
        ? 'bg-teal-600 dark:bg-teal-600 border-teal-600 text-white'
        : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
      : !hasDl
      ? 'bg-slate-50 dark:bg-slate-800/60 border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
      : visualState === 'overdue'
      ? 'bg-rose-600 dark:bg-rose-600 border-rose-600 text-white'
      : visualState === 'in_notif'
      ? 'bg-amber-600 dark:bg-amber-600 border-amber-600 text-white'
      : 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300';

  const handleTouchStart = (e: React.TouchEvent) => {
    if (task.status !== 'active' || e.touches.length !== 1) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('input, textarea, select, [data-no-swipe="true"]')) return;
    const t = e.touches[0];
    // Reserve far-left screen edge for opening mobile navigation drawer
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
      const maxLeft = onMoveToTomorrow ? -105 : 0;
      const clamped = Math.max(maxLeft, Math.min(105, dx));
      if (clamped >= 72 && hapticFiredRef.current !== 'right') {
        hapticFiredRef.current = 'right';
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(12);
        }
      } else if (clamped <= -72 && onMoveToTomorrow && hapticFiredRef.current !== 'left') {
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
        onToggleComplete(task.id);
      } else if (swipeOffset <= -72 && onMoveToTomorrow) {
        onMoveToTomorrow(task.id);
      }
    }
    touchRef.current = null;
    hapticFiredRef.current = null;
    setSwipeOffset(0);
  };

  const swipeLocked = Math.abs(swipeOffset) >= 72;

  const cardElement = (
    <div className="relative overflow-hidden rounded-xl flex-1 min-w-0">
      {/* Mobile Swipe Reveal Layer */}
      {Math.abs(swipeOffset) > 12 && (
        <div
          className={`absolute inset-0 flex items-center justify-between px-4 text-xs font-bold text-white rounded-xl pointer-events-none transition-colors ${
            swipeOffset > 0
              ? swipeLocked
                ? 'bg-emerald-600'
                : 'bg-emerald-600/80'
              : swipeLocked
              ? 'bg-indigo-600'
              : 'bg-indigo-600/80'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Check className={`w-4 h-4 transition-transform ${swipeLocked && swipeOffset > 0 ? 'scale-125' : ''}`} />
            {swipeLocked && swipeOffset > 0 ? 'Lepas: Selesai ✓' : 'Geser: Selesai'}
          </span>
          {onMoveToTomorrow && (
            <span className="inline-flex items-center gap-1.5">
              {swipeLocked && swipeOffset < 0 ? 'Lepas: Besok →' : 'Geser: Besok'}
              <Calendar className={`w-4 h-4 transition-transform ${swipeLocked && swipeOffset < 0 ? 'scale-125' : ''}`} />
            </span>
          )}
        </div>
      )}

      <article
        data-swipe-card={task.status === 'active' ? 'true' : undefined}
        draggable={draggableCard}
        onDragStart={
          draggableCard && onDragStartCard
            ? (e) => onDragStartCard(e, task)
            : undefined
        }
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={
          swipeOffset !== 0
            ? { transform: `translateX(${swipeOffset}px)`, transition: 'none' }
            : { transform: 'translateX(0)', transition: 'transform 180ms ease-out' }
        }
        className={`relative border transition-shadow hover:shadow-sm ${
          variant === 'kanban'
            ? 'rounded-xl p-3'
            : isCompact
            ? 'rounded-lg pl-3 pr-2.5 py-2 sm:px-3 sm:py-1.5'
            : 'rounded-xl p-3 sm:p-4'
        } ${cardSurfaceClass} ${
          selected ? 'ring-2 ring-indigo-500/50 border-indigo-400 dark:border-indigo-600' : ''
        }`}
      >
        {variant === 'kanban' ? (
          <div className="space-y-2.5">
            {/* Kanban Row 1: Grip/Done + Title + Compact Actions */}
            <div className="flex items-start gap-2">
              {draggableCard && (
                <span
                  className="hidden sm:inline-flex mt-0.5 text-slate-300 dark:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
                  title="Seret tugas"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </span>
              )}
              <button
                type="button"
                onClick={() => onToggleComplete(task.id)}
                aria-label={task.status === 'completed' ? 'Aktifkan kembali' : 'Tandai selesai'}
                className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  task.status === 'completed'
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-indigo-500'
                }`}
              >
                {task.status === 'completed' && <Check className="w-3 h-3 stroke-[3]" />}
              </button>

              <h3
                className={`flex-1 min-w-0 text-[13px] font-bold leading-snug break-words ${
                  task.status === 'completed'
                    ? 'line-through text-slate-500 dark:text-slate-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {task.title}
              </h3>

              <div className="flex items-center gap-1 shrink-0">
                {task.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => onEdit(task.id)}
                    title="Edit tugas"
                    className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer flex items-center justify-center"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(task.id)}
                  title="Hapus tugas (ke Tempat Sampah)"
                  className="w-7 h-7 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Kanban Row 2: Priority + Category/Sub + Recurrence */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${prio.badgeClass}`}
              >
                {prio.label}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 font-semibold text-slate-700 dark:text-slate-200 max-w-full">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: catColor }}
                />
                <span className="truncate">
                  {task.category || 'Umum'}
                  {task.subcategory ? ` / ${task.subcategory}` : ''}
                </span>
              </span>
              {hasSchedule && task.recurrence !== 'none' && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                  <Repeat className="w-2.5 h-2.5 shrink-0" />
                  {recLabel}
                </span>
              )}
              {task.needsDetails && task.status === 'active' && (
                <button
                  type="button"
                  onClick={() => onEdit(task.id)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-[10px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                >
                  <Sparkles className="w-2.5 h-2.5 shrink-0" />
                  Lengkapi
                </button>
              )}
            </div>

            {/* Kanban Row 3: Full-width Schedule Spotlight */}
            <div
              className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 tabular-nums ${spotlightClass}`}
            >
              <span className="text-[10.5px] font-bold flex items-center gap-1 truncate">
                {hasRem && <BellRing className="w-3 h-3 shrink-0" />}
                <span className="truncate">{getDeadlineCountdownLabel(task)}</span>
              </span>
              <span className="text-[11px] font-bold shrink-0">
                {hasDl
                  ? formatDisplayDate(task.dueDate, task.dueTime)
                  : hasRem
                  ? formatDisplayDate(task.reminderDate, task.reminderTime)
                  : 'Fleksibel'}
              </span>
            </div>

            {/* Kanban Row 4: Subtasks summary + Tags */}
            {(subs.length > 0 || tags.length > 0 || task.googleCalendarEventId) && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800/80 text-[10.5px]">
                {subs.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums mr-1">
                    <span>Sub {doneCount}/{subs.length}</span>
                    <span className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden inline-block">
                      <span
                        className="block h-full bg-indigo-600 dark:bg-indigo-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                  </span>
                )}
                {task.googleCalendarEventId && (
                  <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <CalendarCheck className="w-3 h-3" />
                    GCal
                  </span>
                )}
                {tags.map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    onClick={() => onTagClick && onTagClick(tg)}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/40 font-semibold text-emerald-700 dark:text-emerald-300 ${
                      onTagClick ? 'hover:bg-emerald-100 cursor-pointer' : ''
                    }`}
                  >
                    <Hash className="w-2.5 h-2.5" />
                    {tg}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : isCompact ? (
          <>
            {/* Mobile-only Priority Accent Bar */}
            <span
              aria-hidden="true"
              className={`sm:hidden absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full ${priorityAccentClass}`}
            />

            {/* Mobile (< sm) Optimized 2-Row Compact Layout */}
            <div ref={mobileCardRef} className="sm:hidden">
              {/* Row 1: Checkbox + Category Dot + Max-Width Title + Single Menu Button */}
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => onToggleComplete(task.id)}
                  aria-label={task.status === 'completed' ? 'Aktifkan kembali' : 'Tandai selesai'}
                  className={`mt-0.5 w-[18px] h-[18px] rounded border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    task.status === 'completed'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-indigo-500'
                  }`}
                >
                  {task.status === 'completed' && <Check className="w-3 h-3 stroke-[3]" />}
                </button>

                <span
                  className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                  style={{ backgroundColor: catColor }}
                  title={task.category || 'Umum'}
                />

                <h3
                  className={`flex-1 min-w-0 text-[13.5px] font-semibold leading-snug break-words line-clamp-2 ${
                    task.status === 'completed'
                      ? 'line-through text-slate-500 dark:text-slate-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {task.title}
                </h3>

                <button
                  type="button"
                  data-no-swipe="true"
                  onClick={() => setMobileMenuOpen((prev) => !prev)}
                  aria-expanded={mobileMenuOpen}
                  aria-label="Menu aksi tugas"
                  className={`w-7 h-7 -mt-0.5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                    mobileMenuOpen
                      ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              {/* Description: full inner width for maximal readability */}
              {task.description?.trim() && (
                <p
                  className="mt-1 text-[11.5px] font-normal leading-snug text-slate-500 dark:text-slate-400 break-words line-clamp-2"
                  title={task.description}
                >
                  {task.description.replace(/\s+/g, ' ').trim()}
                </p>
              )}

              {/* Row 2: Concise Schedule + Compact Priority + Sub-metadata */}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10.5px] leading-tight">
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums whitespace-nowrap ${spotlightClass}`}
                  title={
                    hasDl
                      ? `${getDeadlineCountdownLabel(task)} · ${formatDisplayDate(task.dueDate, task.dueTime)}`
                      : hasRem
                      ? `Pengingat · ${formatDisplayDate(task.reminderDate, task.reminderTime)}`
                      : 'Fleksibel'
                  }
                >
                  {hasDl
                    ? `${visualState === 'overdue' ? 'Telat · ' : ''}${formatCompactMobileDate(task.dueDate, task.dueTime)}`
                    : hasRem
                    ? `${visualState === 'missed_reminder' ? 'Lewat · ' : '⏰ '}${formatCompactMobileDate(task.reminderDate, task.reminderTime)}`
                    : 'Fleksibel'}
                </span>

                <span
                  className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded border text-[10px] leading-none font-semibold whitespace-nowrap shrink-0 ${prio.badgeClass}`}
                >
                  {prio.label}
                </span>

                {task.needsDetails && task.status === 'active' && (
                  <button
                    type="button"
                    data-no-swipe="true"
                    onClick={() => onEdit(task.id)}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-[10px] leading-none font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    Lengkapi
                  </button>
                )}

                {task.subcategory && (
                  <span className="font-medium text-slate-600 dark:text-slate-300 truncate max-w-[120px]">
                    {task.subcategory}
                  </span>
                )}

                {task.recurrence !== 'none' && (
                  <span className="inline-flex items-center gap-0.5 text-slate-500 dark:text-slate-400 shrink-0">
                    <Repeat className="w-2.5 h-2.5" />
                    {recLabel}
                  </span>
                )}

                {subs.length > 0 && (
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                    Sub {doneCount}/{subs.length}
                  </span>
                )}

                {tags.slice(0, 2).map((tg) => (
                  <button
                    key={tg}
                    type="button"
                    data-no-swipe="true"
                    onClick={() => onTagClick && onTagClick(tg)}
                    className="inline-flex items-center text-emerald-700 dark:text-emerald-300 font-semibold hover:underline cursor-pointer shrink-0"
                  >
                    #{tg}
                  </button>
                ))}
                {tags.length > 2 && (
                  <span className="text-slate-400 shrink-0">+{tags.length - 2}</span>
                )}

                {task.googleCalendarEventId && (
                  <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                    <CalendarCheck className="w-3 h-3" />
                    GCal
                  </span>
                )}
              </div>

              {/* Expandable Single-Menu Action Strip */}
              {mobileMenuOpen && (
                <div
                  data-no-swipe="true"
                  className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5"
                >
                  {task.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onEdit(task.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                  )}
                  {isCalendarConnected && hasDl && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onSyncCalendar(task);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {task.googleCalendarEventId ? (
                        <CalendarCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <CalendarPlus className="w-3 h-3" />
                      )}
                      {task.googleCalendarEventId ? 'Update GCal' : 'GCal'}
                    </button>
                  )}
                  {onMoveToTomorrow && task.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onMoveToTomorrow(task.id);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                    >
                      <Calendar className="w-3 h-3" />
                      Besok
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onDelete(task.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-[11px] font-semibold text-rose-600 dark:text-rose-400 cursor-pointer ml-auto"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus
                  </button>
                </div>
              )}
            </div>

            {/* Tablet & Desktop (sm+) Compact Layout (Unchanged) */}
            <div className="hidden sm:flex items-center justify-between gap-2">
              {/* Compact Left */}
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {draggableCard && (
                  <span
                    className="hidden sm:inline-flex text-slate-300 dark:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
                    title="Seret tugas"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onToggleComplete(task.id)}
                  aria-label={task.status === 'completed' ? 'Aktifkan kembali' : 'Tandai selesai'}
                  className={`w-[18px] h-[18px] rounded border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                    task.status === 'completed'
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-indigo-500'
                  }`}
                >
                  {task.status === 'completed' && <Check className="w-3 h-3 stroke-[3]" />}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: catColor }}
                      title={task.category || 'Umum'}
                    />
                    <h3
                      className={`text-[13px] font-semibold truncate min-w-0 ${
                        task.description?.trim() ? 'max-w-[58%] sm:max-w-[52%] shrink-0' : ''
                      } ${
                        task.status === 'completed'
                          ? 'line-through text-slate-500 dark:text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.title}
                    </h3>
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
                    {task.needsDetails && task.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => onEdit(task.id)}
                        title="Input Cepat · Lengkapi detail"
                        className="inline-flex items-center justify-center gap-0.5 h-[18px] px-1.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-[10px] leading-none font-semibold text-amber-700 dark:text-amber-300 shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span className="hidden md:inline">Lengkapi</span>
                      </button>
                    )}
                  </div>

                  {(task.subcategory ||
                    subs.length > 0 ||
                    task.recurrence !== 'none' ||
                    tags.length > 0 ||
                    task.googleCalendarEventId) && (
                    <div className="flex items-center gap-1.5 text-[10.5px] leading-tight text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {task.subcategory && (
                        <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                          {task.subcategory}
                        </span>
                      )}
                      {task.recurrence !== 'none' && (
                        <span className="inline-flex items-center gap-0.5 shrink-0">
                          <Repeat className="w-2.5 h-2.5" />
                          {recLabel}
                        </span>
                      )}
                      {subs.length > 0 && (
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                          Sub {doneCount}/{subs.length}
                        </span>
                      )}
                      {tags.slice(0, 2).map((tg) => (
                        <button
                          key={tg}
                          type="button"
                          onClick={() => onTagClick && onTagClick(tg)}
                          className="inline-flex items-center text-emerald-700 dark:text-emerald-300 font-semibold hover:underline cursor-pointer shrink-0"
                        >
                          #{tg}
                        </button>
                      ))}
                      {tags.length > 2 && (
                        <span className="text-slate-400 shrink-0">+{tags.length - 2}</span>
                      )}
                      {task.googleCalendarEventId && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                          <CalendarCheck className="w-3 h-3" />
                          GCal
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Compact Right: Concise Schedule Pill + Compact Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold tabular-nums whitespace-nowrap max-w-[125px] sm:max-w-[175px] truncate ${spotlightClass}`}
                  title={
                    hasDl
                      ? `${getDeadlineCountdownLabel(task)} · ${formatDisplayDate(task.dueDate, task.dueTime)}`
                      : hasRem
                      ? `Pengingat · ${formatDisplayDate(task.reminderDate, task.reminderTime)}`
                      : 'Fleksibel'
                  }
                >
                  {hasDl
                    ? `${visualState === 'overdue' ? 'TERLAMBAT · ' : ''}${formatDisplayDate(task.dueDate, task.dueTime)}`
                    : hasRem
                    ? `${visualState === 'missed_reminder' ? 'TERLEWAT · ' : '⏰ '}${formatDisplayDate(task.reminderDate, task.reminderTime)}`
                    : 'Fleksibel'}
                </span>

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
                      className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer flex items-center justify-center"
                    >
                      {task.googleCalendarEventId ? (
                        <CalendarCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <CalendarPlus className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  {task.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onEdit(task.id)}
                      title="Edit tugas"
                      className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer flex items-center justify-center"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDelete(task.id)}
                    title="Hapus tugas (ke Tempat Sampah)"
                    className="w-7 h-7 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : (
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 sm:gap-3">
          {/* Left: Drag + Check + Content */}
          <div className="flex items-start gap-2 sm:gap-2.5 min-w-0 flex-1">
            {draggableCard && (
              <span
                className="hidden sm:inline-flex mt-1 text-slate-300 dark:text-slate-600 cursor-grab active:cursor-grabbing shrink-0"
                title="Seret tugas"
              >
                <GripVertical className="w-4 h-4" />
              </span>
            )}

            <button
              type="button"
              onClick={() => onToggleComplete(task.id)}
              aria-label={task.status === 'completed' ? 'Aktifkan kembali' : 'Tandai selesai'}
              className={`mt-0.5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer w-6 h-6 sm:w-5.5 sm:h-5.5 ${
                task.status === 'completed'
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:border-indigo-500'
              }`}
            >
              {task.status === 'completed' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
                  <h3
                    className={`font-bold break-words leading-snug text-[14.5px] sm:text-[15px] ${
                      task.status === 'completed'
                        ? 'line-through text-slate-500 dark:text-slate-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {task.title}
                  </h3>
                  <span
                    className={`inline-flex items-center justify-center px-1.5 sm:px-2 py-0.5 rounded-md border text-[10.5px] sm:text-[11px] leading-none font-semibold whitespace-nowrap shrink-0 ${prio.badgeClass}`}
                  >
                    {prio.label}
                  </span>
                </div>
              </div>

              {(((visualState === 'in_notif' || visualState === 'overdue' || visualState === 'missed_reminder') && task.status === 'active') ||
                (task.needsDetails && task.status === 'active')) && (
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  {visualState === 'overdue' && task.status === 'active' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      TERLAMBAT · Deadline
                    </span>
                  )}
                  {visualState === 'missed_reminder' && task.status === 'active' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      <Clock className="w-3 h-3 shrink-0" />
                      TERLEWAT · Pengingat
                    </span>
                  )}
                  {visualState === 'in_notif' && task.status === 'active' && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                        hasRem
                          ? 'text-teal-700 dark:text-teal-300'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {hasRem ? (
                        <BellRing className="w-3 h-3 shrink-0" />
                      ) : (
                        <Clock className="w-3 h-3 shrink-0" />
                      )}
                      Masuk Jadwal Pengingat
                    </span>
                  )}
                  {task.needsDetails && task.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => onEdit(task.id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      Input Cepat · Lengkapi
                    </button>
                  )}
                </div>
              )}

              {task.description && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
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
                      Tersinkron GCal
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
          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 mt-0.5 border-t border-slate-100 dark:border-slate-800/80 sm:border-t-0 sm:pt-0 sm:mt-0">
            <div
              className={`rounded-lg border text-left sm:text-right min-w-0 flex-1 sm:flex-initial tabular-nums px-2.5 sm:px-3 py-1.5 sm:min-w-[168px] ${spotlightClass}`}
            >
              <div className="text-[10px] sm:text-[10.5px] font-bold tracking-wide flex items-center sm:justify-end gap-1 leading-tight">
                {visualState === 'overdue' ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                ) : visualState === 'missed_reminder' ? (
                  <Clock className="w-3 h-3 shrink-0" />
                ) : (
                  hasRem && <BellRing className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{getDeadlineCountdownLabel(task)}</span>
              </div>
              <div className="text-[11px] sm:text-xs font-bold mt-0.5 leading-tight truncate">
                {hasDl
                  ? formatDisplayDate(task.dueDate, task.dueTime)
                  : hasRem
                  ? `${formatDisplayDate(task.reminderDate, task.reminderTime)} · Pengingat`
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
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer flex items-center justify-center"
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
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer flex items-center justify-center"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              )}
              {onSaveAsTemplate && (
                <button
                  type="button"
                  onClick={() => onSaveAsTemplate(task)}
                  title="Jadikan template tugas"
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer flex items-center justify-center"
                >
                  <BookmarkPlus className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onDelete(task.id)}
                title="Hapus tugas (ke Tempat Sampah)"
                className="w-9 h-9 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        )}

        {/* Subtask Section (full in normal list density) */}
        {variant !== 'kanban' && !isCompact && (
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
                ref={quickSubRef}
                type="text"
                value={quickSub}
                onFocus={() => setQuickSubFocused(true)}
                onBlur={() => setQuickSubFocused(false)}
                onChange={(e) => setQuickSub(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setQuickSub('');
                    setQuickSubFocused(false);
                    e.currentTarget.blur();
                    return;
                  }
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
        )}
      </article>
    </div>
  );

  if (selectable && onToggleSelect) {
    return (
      <div
        className={`flex gap-2 sm:gap-2.5 ${
          isCompact && variant !== 'kanban' ? 'items-center' : 'items-start'
        }`}
      >
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={`Pilih ${task.title}`}
          title={selected ? 'Batalkan pilihan tugas' : 'Pilih tugas ini'}
          onClick={() => onToggleSelect(task.id)}
          className={`w-6 h-6 sm:w-5.5 sm:h-5.5 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all cursor-pointer shadow-xs ${
            !isCompact || variant === 'kanban' ? 'mt-3' : ''
          } ${
            selected
              ? 'bg-indigo-600 border-indigo-600 text-white ring-2 ring-indigo-500/25'
              : 'border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 hover:border-indigo-500'
          }`}
        >
          {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </button>
        {cardElement}
      </div>
    );
  }

  return cardElement;
};
