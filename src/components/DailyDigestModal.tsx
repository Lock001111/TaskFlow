import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BrushCleaning,
  Calendar,
  CheckSquare,
  Clock,
  Sparkles,
  SunMedium,
  X,
} from 'lucide-react';
import type { CategoryGroup, TaskItem } from '../types/taskflow';
import {
  addDays,
  formatDisplayDate,
  formatOverdueBreakdown,
  getCategoryColor,
  getPriorityMeta,
  getTaskOverdueKind,
  hasValidDeadline,
  hasValidReminder,
  toDateStr,
} from '../lib/utils';

interface DailyDigestModalProps {
  open: boolean;
  onClose: () => void;
  tasks: TaskItem[];
  categories: CategoryGroup[];
  onEditTask: (id: string) => void;
  onSmartReschedule: (updates: { taskId: string; targetDate: string }[], label: string) => void;
  zIndex?: number;
}

export const DailyDigestModal: React.FC<DailyDigestModalProps> = ({
  open,
  onClose,
  tasks,
  categories,
  onEditTask,
  onSmartReschedule,
  zIndex,
}) => {
  const todayStr = toDateStr(new Date());
  const tomorrowStr = toDateStr(addDays(new Date(), 1));

  const { overdueTasks, overdueDeadlineCount, overdueReminderCount, todayTasks, next7Count } = useMemo(() => {
    const nowMs = Date.now();
    const active = tasks.filter((t) => t.status === 'active');
    const overdue: TaskItem[] = [];
    const today: TaskItem[] = [];
    const next7End = toDateStr(addDays(new Date(), 7));
    let n7 = 0;
    let dlCount = 0;
    let remCount = 0;

    active.forEach((t) => {
      const hasDl = hasValidDeadline(t);
      const kind = getTaskOverdueKind(t, nowMs, todayStr);
      if (kind) {
        overdue.push(t);
        if (kind === 'deadline') dlCount += 1;
        else remCount += 1;
      } else if (
        (hasDl && t.dueDate === todayStr) ||
        (hasValidReminder(t) && t.reminderDate === todayStr)
      ) {
        today.push(t);
      }
      const d = hasDl ? t.dueDate : hasValidReminder(t) ? t.reminderDate || null : null;
      if (d && d >= todayStr && d <= next7End) n7 += 1;
    });

    return {
      overdueTasks: overdue,
      overdueDeadlineCount: dlCount,
      overdueReminderCount: remCount,
      todayTasks: today,
      next7Count: n7,
    };
  }, [tasks, todayStr, open]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      // Pre-select overdue tasks once when modal opens
      setSelectedIds(overdueTasks.map((t) => t.id));
    }
    wasOpenRef.current = open;
  }, [open, overdueTasks]);

  if (!open) return null;

  const allDigestTasks = [...overdueTasks, ...todayTasks];
  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const applyFixedDate = (targetDate: string, label: string) => {
    if (selectedIds.length === 0) return;
    onSmartReschedule(
      selectedIds.map((taskId) => ({ taskId, targetDate })),
      label
    );
    onClose();
  };

  const applyBalancedSpread = () => {
    if (selectedIds.length === 0) return;
    // Count existing load across next 5 days excluding selected tasks
    const selectedSet = new Set(selectedIds);
    const candidateDays = [1, 2, 3, 4, 5].map((offset) => toDateStr(addDays(new Date(), offset)));
    const loadMap = new Map<string, number>();
    candidateDays.forEach((d) => loadMap.set(d, 0));

    tasks
      .filter((t) => t.status === 'active' && !selectedSet.has(t.id))
      .forEach((t) => {
        const d = hasValidDeadline(t) ? t.dueDate : hasValidReminder(t) ? t.reminderDate || null : null;
        if (d && loadMap.has(d)) {
          loadMap.set(d, (loadMap.get(d) || 0) + 1);
        }
      });

    const updates: { taskId: string; targetDate: string }[] = [];
    selectedIds.forEach((taskId) => {
      let bestDay = candidateDays[0];
      let minLoad = Infinity;
      for (const d of candidateDays) {
        const c = loadMap.get(d) || 0;
        if (c < minLoad) {
          minLoad = c;
          bestDay = d;
        }
      }
      loadMap.set(bestDay, (loadMap.get(bestDay) || 0) + 1);
      updates.push({ taskId, targetDate: bestDay });
    });

    onSmartReschedule(updates, 'Sebarkan otomatis ke hari ringan (5 hari)');
    onClose();
  };

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Ringkasan Harian &amp; Smart Reschedule
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                {formatDisplayDate(todayStr)} · Atur ulang tugas terlambat atau padat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Summary KPI Row */}
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1 truncate">
                <SunMedium className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Hari Ini</span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {todayTasks.length}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 p-2.5 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1 truncate">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Terlambat/Terlewat</span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                <span className="text-lg sm:text-xl font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                  {overdueTasks.length}
                </span>
                {overdueTasks.length > 0 && (
                  <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {formatOverdueBreakdown(overdueDeadlineCount, overdueReminderCount)}
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 sm:p-3">
              <div className="text-[10.5px] sm:text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1 truncate">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">7 Hari Depan</span>
              </div>
              <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {next7Count}
              </div>
            </div>
          </div>

          {allDigestTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-6 text-center">
              <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                Jadwal hari ini sangat rapi!
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Tidak ada tugas terlambat atau menumpuk yang perlu dijadwalkan ulang saat ini.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Pilih tugas untuk dijadwalkan ulang ({selectedIds.length} dipilih):
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(allDigestTasks.map((t) => t.id))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(overdueTasks.map((t) => t.id))}
                    className="px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    Hanya Terlambat/Terlewat
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    title="Kosongkan pilihan"
                    aria-label="Kosongkan pilihan"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0 transition-colors"
                  >
                    <BrushCleaning className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-[34vh] overflow-y-auto pr-1">
                {allDigestTasks.map((t) => {
                  const overdueKind = getTaskOverdueKind(t, Date.now(), todayStr);
                  const isOverDeadline = overdueKind === 'deadline';
                  const isMissedRem = overdueKind === 'reminder';
                  const checked = selectedIds.includes(t.id);
                  const prio = getPriorityMeta(t.priority);
                  const catColor = getCategoryColor(categories, t.category);
                  const schedDate = hasValidDeadline(t) ? t.dueDate : t.reminderDate || null;
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors ${
                        checked
                          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/30'
                          : isMissedRem
                          ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/15'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleId(t.id)}
                          className="rounded border-slate-300 dark:border-slate-600 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: catColor }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {t.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap tabular-nums">
                            <span>{t.category}</span>
                            <span>·</span>
                            {isOverDeadline ? (
                              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-300 font-semibold">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                Terlambat ({schedDate})
                              </span>
                            ) : isMissedRem ? (
                              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                                <Clock className="w-3 h-3 shrink-0" />
                                Terlewat ({schedDate})
                              </span>
                            ) : (
                              <span>Hari Ini ({schedDate})</span>
                            )}
                          </div>
                        </div>
                      </label>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}>
                          {prio.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => onEditTask(t.id)}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Smart Reschedule Action Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-indigo-500" />
                  Aksi Smart Reschedule ({selectedIds.length} tugas)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => applyFixedDate(todayStr, 'Geser ke Hari Ini')}
                    className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Semua ke Hari Ini
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={() => applyFixedDate(tomorrowStr, 'Geser ke Besok')}
                    className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Semua ke Besok
                  </button>
                  <button
                    type="button"
                    disabled={selectedIds.length === 0}
                    onClick={applyBalancedSpread}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Sebarkan ke Hari Ringan
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
