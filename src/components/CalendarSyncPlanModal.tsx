import React, { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, CalendarCheck, PlusCircle, RefreshCw, X } from 'lucide-react';
import type { GoogleCalendarInfo } from '../types/taskflow';
import type { TwoWaySyncPlan } from '../lib/googleCalendar';

interface CalendarSyncPlanModalProps {
  plan: TwoWaySyncPlan | null;
  calendars: GoogleCalendarInfo[];
  onClose: () => void;
  onExecute: (selection: {
    googleToTaskIds: string[];
    taskToGoogleIds: string[];
    unlinkedCreateIds: string[];
  }) => void;
  zIndex?: number;
}

export const CalendarSyncPlanModal: React.FC<CalendarSyncPlanModalProps> = ({
  plan,
  calendars,
  onClose,
  onExecute,
  zIndex,
}) => {
  const [g2tIds, setG2tIds] = useState<string[]>([]);
  const [t2gIds, setT2gIds] = useState<string[]>([]);
  const [createIds, setCreateIds] = useState<string[]>([]);

  useEffect(() => {
    if (!plan) return;
    setG2tIds(plan.fromGoogleToTask.map((i) => i.task.id));
    setT2gIds(plan.fromTaskToGoogle.map((i) => i.task.id));
    setCreateIds([]);
  }, [plan]);

  if (!plan) return null;

  const calName = (calId: string) =>
    calendars.find((c) => c.id === calId)?.summary ||
    (calId === 'primary' ? 'Kalender Utama' : calId);

  const toggle = (list: string[], setter: (next: string[]) => void, id: string) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const totalSelected = g2tIds.length + t2gIds.length + createIds.length;
  const hasAnyItem =
    plan.fromGoogleToTask.length > 0 ||
    plan.fromTaskToGoogle.length > 0 ||
    plan.unlinkedCreates.length > 0;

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
            <span className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Pratinjau Sinkronisasi 2 Arah Google Calendar
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                Konfirmasi perubahan sebelum dijalankan ({plan.unchangedCount} tugas sudah sinkron)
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
          {!hasAnyItem ? (
            <div className="py-10 text-center space-y-2">
              <CalendarCheck className="w-10 h-10 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Semua Jadwal Sudah Selaras
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tidak ada perbedaan antara tugas tertaut dan acara di Google Calendar Anda.
              </p>
            </div>
          ) : (
            <>
              {plan.fromGoogleToTask.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Perbarui Tugas dari Google Calendar ({plan.fromGoogleToTask.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {plan.fromGoogleToTask.map((item) => (
                      <label
                        key={item.task.id}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/50 dark:bg-sky-950/20 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={g2tIds.includes(item.task.id)}
                          onChange={() => toggle(g2tIds, setG2tIds, item.task.id)}
                          className="mt-0.5 rounded border-slate-300 text-sky-600"
                        />
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {item.nextTitle}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            {item.reason} · Kalender: {calName(item.event.calendarId)}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {plan.fromTaskToGoogle.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <ArrowUpFromLine className="w-4 h-4" />
                    <span>Perbarui Google Calendar dari TaskFlow ({plan.fromTaskToGoogle.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {plan.fromTaskToGoogle.map((item) => (
                      <label
                        key={item.task.id}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/20 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={t2gIds.includes(item.task.id)}
                          onChange={() => toggle(t2gIds, setT2gIds, item.task.id)}
                          className="mt-0.5 rounded border-slate-300 text-indigo-600"
                        />
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {item.task.title}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            {item.reason} · Target: {calName(item.calendarId)}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {plan.unlinkedCreates.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                      <PlusCircle className="w-4 h-4" />
                      <span>
                        Kirim Tugas Terjadwal Baru ke Google Calendar ({plan.unlinkedCreates.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setCreateIds(
                          createIds.length === plan.unlinkedCreates.length
                            ? []
                            : plan.unlinkedCreates.map((u) => u.task.id)
                        )
                      }
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      {createIds.length === plan.unlinkedCreates.length
                        ? 'Batal Pilih Semua'
                        : 'Pilih Semua'}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {plan.unlinkedCreates.map((item) => (
                      <label
                        key={item.task.id}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={createIds.includes(item.task.id)}
                          onChange={() => toggle(createIds, setCreateIds, item.task.id)}
                          className="mt-0.5 rounded border-slate-300 text-emerald-600"
                        />
                        <div className="min-w-0 flex-1 text-xs">
                          <div className="font-bold text-slate-800 dark:text-slate-100">
                            {item.task.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Kategori: {item.task.category} · Target Kalender: {calName(item.calendarId)}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[38px]"
          >
            Tutup
          </button>
          {hasAnyItem && (
            <button
              type="button"
              disabled={totalSelected === 0}
              onClick={() =>
                onExecute({
                  googleToTaskIds: g2tIds,
                  taskToGoogleIds: t2gIds,
                  unlinkedCreateIds: createIds,
                })
              }
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer min-h-[38px]"
            >
              Jalankan Sinkronisasi ({totalSelected})
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
