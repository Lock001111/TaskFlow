import React from 'react';
import { Bell, BellRing, Check, Clock, Trash2, X } from 'lucide-react';
import type { InAppNotification } from '../types/taskflow';

interface NotificationCenterModalProps {
  open: boolean;
  notifications: InAppNotification[];
  permissionStatus: NotificationPermission | 'unsupported';
  onClose: () => void;
  onRequestPermission: () => void;
  onTestUrgentPush: () => void;
  onClearAll: () => void;
  onCompleteTaskFromNotif: (taskId: string) => void;
  onSnoozeNotification: (notifId: string, minutes: number) => void;
  zIndex?: number;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  open,
  notifications,
  permissionStatus,
  onClose,
  onRequestPermission,
  onTestUrgentPush,
  onClearAll,
  onCompleteTaskFromNotif,
  onSnoozeNotification,
  zIndex,
}) => {
  if (!open) return null;

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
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
              Pusat Notifikasi &amp; Push Mendesak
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
                <BellRing className="w-3.5 h-3.5" />
                Uji Push Mendesak
              </button>
            </div>
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bersihkan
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

          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              Belum ada notifikasi pengingat.
            </div>
          ) : (
            <div className="space-y-2">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-3 rounded-lg border space-y-1.5 ${
                    n.urgent
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/80'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {n.title}
                    </div>
                    {n.urgent && (
                      <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
                        MENDESAK
                      </span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-slate-600 dark:text-slate-300">{n.body}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[10.5px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {new Date(n.createdAt).toLocaleString('id-ID')}
                    </span>
                    {n.taskId && n.taskId !== 'test' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSnoozeNotification(n.id, 15)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[32px]"
                        >
                          <Clock className="w-3 h-3" />
                          Tunda 15m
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
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
