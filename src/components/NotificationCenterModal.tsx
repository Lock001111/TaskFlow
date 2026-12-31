import React, { useEffect, useState } from 'react';
import { AlarmClock, Bell, BellRing, BrushCleaning, CalendarClock, Check, Clock, Plus, X } from 'lucide-react';
import type { ActiveSnoozeItem, CategoryGroup, InAppNotification, TaskItem } from '../types/taskflow';
import { formatSnoozeLabel, resolveTaskSnoozeMinutes } from '../lib/utils';
import { isTauriDesktopRuntime } from '../lib/desktopBridge';
import { isCapacitorNativeRuntime } from '../lib/notifications';

interface NotificationCenterModalProps {
  open: boolean;
  notifications: InAppNotification[];
  activeSnoozes?: ActiveSnoozeItem[];
  tasks?: TaskItem[];
  categories?: CategoryGroup[];
  permissionStatus: NotificationPermission | 'unsupported';
  deadlineSnoozeMinutes?: number;
  reminderSnoozeMinutes?: number;
  onClose: () => void;
  onRequestPermission: () => void;
  onTestUrgentPush: () => void;
  onTestReminderPush?: () => void;
  onClearAll: () => void;
  onCompleteTaskFromNotif: (taskId: string) => void;
  onSnoozeNotification: (notifId: string, minutes: number) => void;
  onExtendSnooze?: (snoozeId: string, addMinutes: number) => void;
  onCancelSnooze?: (snoozeId: string) => void;
  onOpenAppUpdate?: () => void;
  zIndex?: number;
}

function formatRemainingSnooze(wakeAtIso: string, nowMs: number): string {
  const wakeMs = Date.parse(wakeAtIso);
  if (Number.isNaN(wakeMs)) return '';
  const diffMin = Math.ceil((wakeMs - nowMs) / 60000);
  if (diffMin <= 0) return 'Segera berbunyi';
  if (diffMin < 60) return `${diffMin}m lagi`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  if (h < 24) return m > 0 ? `${h}j ${m}m lagi` : `${h}j lagi`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d}h ${rh}j lagi` : `${d}h lagi`;
}

function formatWakeClock(wakeAtIso: string): string {
  const dt = new Date(wakeAtIso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const hm = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Pukul ${hm}`;
  return `${dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} · ${hm}`;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  open,
  notifications,
  activeSnoozes = [],
  tasks = [],
  categories = [],
  permissionStatus,
  deadlineSnoozeMinutes = 15,
  reminderSnoozeMinutes = 60,
  onClose,
  onRequestPermission,
  onTestUrgentPush,
  onTestReminderPush,
  onClearAll,
  onCompleteTaskFromNotif,
  onSnoozeNotification,
  onExtendSnooze,
  onCancelSnooze,
  onOpenAppUpdate,
  zIndex,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open || activeSnoozes.length === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [open, activeSnoozes.length]);

  if (!open) return null;

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Pusat Notifikasi &amp; Pengingat
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {permissionStatus !== 'granted' && permissionStatus !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestPermission}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Aktifkan Push Browser
                </button>
              )}
              <button
                type="button"
                onClick={onTestUrgentPush}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                Uji Push Deadline
              </button>
              {onTestReminderPush && (
                <button
                  type="button"
                  onClick={onTestReminderPush}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 text-xs font-semibold hover:bg-teal-100 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Uji Push Reminder
                </button>
              )}
            </div>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                title="Bersihkan semua notifikasi"
                aria-label="Bersihkan semua notifikasi"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0 transition-colors"
              >
                <BrushCleaning className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Status izin browser:{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {permissionStatus === 'granted'
                ? 'Aktif (Push diizinkan)'
                : permissionStatus === 'denied'
                ? 'Diblokir browser'
                : permissionStatus === 'unsupported'
                ? 'Tidak didukung'
                : 'Belum diaktifkan'}
            </strong>
          </div>

          {activeSnoozes.length > 0 && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <AlarmClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>Alarm Ditunda Aktif ({activeSnoozes.length})</span>
                </div>
                <span className="text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
                  Persisten lintas restart
                </span>
              </div>
              <div className="space-y-1.5">
                {activeSnoozes.map((s) => {
                  const cleanTitle = s.title.replace(/^Tunda\s+[^:]+:\s*/i, '').trim() || s.title;
                  const remainLabel = formatRemainingSnooze(s.wakeAt, nowMs);
                  const wakeClock = formatWakeClock(s.wakeAt);
                  const hasActiveTask = tasks.some((t) => t.id === s.taskId && t.status === 'active');

                  return (
                    <div
                      key={s.id}
                      className="rounded-lg border border-amber-200/90 dark:border-amber-800/70 bg-white dark:bg-slate-900/90 px-3 py-2 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {cleanTitle}
                        </div>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            s.kind === 'reminder'
                              ? 'bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300'
                              : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {s.kind === 'reminder' ? 'REMINDER' : 'DEADLINE'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{wakeClock}</span>
                          {remainLabel && (
                            <span className="text-amber-600 dark:text-amber-400">
                              ({remainLabel})
                            </span>
                          )}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {onExtendSnooze && (
                            <button
                              type="button"
                              onClick={() => onExtendSnooze(s.id, 15)}
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-[11px] font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100 cursor-pointer min-h-[28px]"
                            >
                              <Plus className="w-3 h-3" />
                              15m
                            </button>
                          )}
                          {onCancelSnooze && (
                            <button
                              type="button"
                              onClick={() => onCancelSnooze(s.id)}
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer min-h-[28px]"
                            >
                              <X className="w-3 h-3" />
                              Batalkan
                            </button>
                          )}
                          {hasActiveTask && (
                            <button
                              type="button"
                              onClick={() => onCompleteTaskFromNotif(s.taskId)}
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer min-h-[28px]"
                            >
                              <Check className="w-3 h-3" />
                              Selesai
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              Belum ada notifikasi pengingat.
            </div>
          ) : (
            <div className="space-y-2">
              {notifications.map((n) => {
                const isAppUpdate = n.kind === 'app_update' || n.taskId === 'app_update';
                const isSyncAlert =
                  n.kind === 'sync_alert' ||
                  n.taskId === 'auth_disconnected' ||
                  n.taskId === 'calendar_disconnected' ||
                  n.taskId === 'sync_alert';
                const notifKind: 'deadline' | 'reminder' | 'app_update' | 'sync_alert' = isAppUpdate
                  ? 'app_update'
                  : isSyncAlert
                  ? 'sync_alert'
                  : n.kind || (n.title.startsWith('Pengingat') ? 'reminder' : 'deadline');
                const matchedTask =
                  n.taskId && !isAppUpdate && !isSyncAlert
                    ? tasks.find((t) => t.id === n.taskId)
                    : undefined;
                const snoozeMins =
                  notifKind === 'app_update' || notifKind === 'sync_alert'
                    ? deadlineSnoozeMinutes
                    : resolveTaskSnoozeMinutes(
                        matchedTask,
                        categories,
                        { deadlineSnoozeMinutes, reminderSnoozeMinutes },
                        notifKind === 'reminder' ? 'reminder' : 'deadline'
                      );
                const snoozeLabel = formatSnoozeLabel(snoozeMins);

                return (
                  <div
                    key={n.id}
                    className={`p-3 rounded-lg border space-y-1.5 ${
                      isAppUpdate
                        ? 'bg-indigo-50/80 dark:bg-indigo-950/35 border-indigo-200 dark:border-indigo-800/80'
                        : isSyncAlert
                        ? n.urgent
                          ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800/80'
                          : 'bg-sky-50/70 dark:bg-sky-950/30 border-sky-200 dark:border-sky-800/80'
                        : n.urgent
                        ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/80'
                        : notifKind === 'reminder'
                        ? 'bg-teal-50/60 dark:bg-teal-950/25 border-teal-200 dark:border-teal-800/70'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            isAppUpdate
                              ? 'bg-indigo-600 text-white'
                              : isSyncAlert
                              ? n.urgent
                                ? 'bg-amber-600 text-white'
                                : 'bg-sky-600 text-white'
                              : notifKind === 'reminder'
                              ? 'bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300'
                              : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {isAppUpdate
                            ? isCapacitorNativeRuntime()
                              ? 'UPDATE APK'
                              : isTauriDesktopRuntime()
                              ? 'UPDATE DESKTOP'
                              : 'UPDATE WEB'
                            : isSyncAlert
                            ? 'AKUN / SYNC'
                            : notifKind === 'reminder'
                            ? 'REMINDER'
                            : 'DEADLINE'}
                        </span>
                        {n.urgent && !isAppUpdate && !isSyncAlert && (
                          <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            MENDESAK
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11.5px] text-slate-600 dark:text-slate-300">{n.body}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[10.5px] text-slate-400 dark:text-slate-500 tabular-nums">
                        {new Date(n.createdAt).toLocaleString('id-ID')}
                      </span>
                      {isAppUpdate && onOpenAppUpdate ? (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAppUpdate();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer min-h-[32px]"
                        >
                          {isCapacitorNativeRuntime()
                            ? 'Lihat & Pasang Update'
                            : isTauriDesktopRuntime()
                            ? 'Lihat & Unduh Update'
                            : 'Pilih Update'}
                        </button>
                      ) : (
                        n.taskId &&
                        n.taskId !== 'test' &&
                        !isAppUpdate &&
                        !isSyncAlert && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSnoozeNotification(n.id, snoozeMins)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[32px]"
                            >
                              <Clock className="w-3 h-3" />
                              Tunda {snoozeLabel}
                            </button>
                            <button
                              type="button"
                              onClick={() => onCompleteTaskFromNotif(n.taskId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer min-h-[32px]"
                            >
                              <Check className="w-3 h-3" />
                              Selesaikan
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
