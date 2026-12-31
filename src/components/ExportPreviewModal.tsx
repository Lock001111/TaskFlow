import React from 'react';
import { Download, X } from 'lucide-react';
import type { CompletedHistoryItem, TaskItem } from '../types/taskflow';
import type { ExportScope } from '../lib/exportImport';
import {
  formatTaskNotifySummary,
  getPriorityMeta,
  getRecurrenceLabel,
  getTaskOverdueKind,
  hasValidDeadline,
  hasValidReminder,
} from '../lib/utils';

interface ExportPreviewModalProps {
  open: boolean;
  type: 'excel' | 'pdf' | null;
  title: string;
  scope: ExportScope;
  author: string;
  tasksToPrint: TaskItem[];
  completedHistory: CompletedHistoryItem[];
  onClose: () => void;
  onConfirmDownload: () => void;
  zIndex?: number;
}

export const ExportPreviewModal: React.FC<ExportPreviewModalProps> = ({
  open,
  type,
  title,
  scope,
  author,
  tasksToPrint,
  completedHistory,
  onClose,
  onConfirmDownload,
  zIndex,
}) => {
  if (!open || !type) return null;

  const nowStr = new Date().toLocaleString('id-ID');
  const nowMs = Date.now();
  const includeHistory = scope === 'all_with_history' || scope === 'history_only';

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {type === 'excel'
              ? 'Pratinjau Output Excel (.xlsx)'
              : 'Pratinjau Output Laporan PDF'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-5 overflow-y-auto flex-1 bg-slate-100 dark:bg-slate-950 space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white text-slate-900 overflow-hidden shadow-xs">
            <div className="bg-indigo-950 text-white px-4 py-3">
              <div className="font-bold text-sm">{title}</div>
              <div className="text-[11px] text-indigo-200">
                TaskFlow Pro · Dicetak: {nowStr} · Pembuat: {author}
              </div>
            </div>

            {scope !== 'history_only' && (
              <div className="p-4 space-y-2">
                <div className="text-xs font-bold text-indigo-950">
                  Bagian 1: Daftar Tugas ({tasksToPrint.length})
                </div>
                <div className="overflow-x-auto max-h-64 border border-slate-200 rounded">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-indigo-700 text-white">
                        <th className="p-2 text-center">No</th>
                        <th className="p-2 text-left">Tugas & Kategori</th>
                        <th className="p-2 text-center">Deadline</th>
                        <th className="p-2 text-center">Prioritas</th>
                        <th className="p-2 text-center">Ulang</th>
                        <th className="p-2 text-left">
                          {type === 'pdf' ? 'Status' : 'Notifikasi'}
                        </th>
                        <th className="p-2 text-left">Subtask</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {tasksToPrint.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-4 text-center text-slate-500">
                            Tidak ada tugas dalam cakupan ini.
                          </td>
                        </tr>
                      ) : (
                        tasksToPrint.map((t, idx) => {
                          const hasDl = hasValidDeadline(t);
                          const hasRem = !hasDl && hasValidReminder(t);
                          const hasSched = hasDl || hasRem;
                          const overdueKind = getTaskOverdueKind(t, nowMs);
                          const st =
                            t.status === 'completed'
                              ? 'SELESAI'
                              : overdueKind === 'deadline'
                              ? 'TERLAMBAT'
                              : overdueKind === 'reminder'
                              ? 'TERLEWAT'
                              : 'AKTIF';
                          return (
                            <tr
                              key={t.id}
                              className={idx % 2 ? 'bg-slate-50' : 'bg-white'}
                            >
                              <td className="p-2 text-center tabular-nums">{idx + 1}</td>
                              <td className="p-2">
                                <div className="font-bold">{t.title}</div>
                                <div className="text-[10px] text-slate-500">
                                  {t.category}
                                  {t.subcategory ? ` > ${t.subcategory}` : ''}
                                </div>
                                {t.tags && t.tags.length > 0 && (
                                  <div className="text-[10px] text-indigo-700 font-medium">
                                    {t.tags.map((tg) => `#${tg}`).join(' ')}
                                  </div>
                                )}
                              </td>
                              <td className="p-2 text-center tabular-nums">
                                {hasDl
                                  ? `${t.dueDate} ${t.dueTime || ''}`
                                  : hasRem
                                  ? `Rem: ${t.reminderDate} ${t.reminderTime || '09:00'}`
                                  : 'Tanpa DL'}
                              </td>
                              <td className="p-2 text-center font-semibold">
                                {getPriorityMeta(t.priority).label}
                              </td>
                              <td className="p-2 text-center">
                                {hasSched
                                  ? getRecurrenceLabel(
                                      t.recurrence,
                                      t.customIntervalValue || 1,
                                      t.customIntervalUnit
                                    )
                                  : '-'}
                              </td>
                              <td className="p-2">
                                {type === 'pdf' ? st : formatTaskNotifySummary(t) || '-'}
                              </td>
                              <td className="p-2">
                                <div className="font-bold">[{st}]</div>
                                {(t.subtasks || []).map((s) => (
                                  <div
                                    key={s.id}
                                    className={s.done ? '' : 'text-rose-700 font-semibold'}
                                  >
                                    [{s.done ? 'v' : '✗'}] {s.title}
                                  </div>
                                ))}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {includeHistory && (
              <div className="p-4 pt-2 space-y-2">
                <div className="text-xs font-bold text-emerald-900">
                  Bagian 2: Riwayat Selesai ({completedHistory.length})
                  {completedHistory.length > 30 && (
                    <span className="font-normal text-slate-500">
                      {' '}
                      · pratinjau menampilkan 30 terbaru (
                      {type === 'pdf'
                        ? 'file PDF memuat maks. 500 terbaru'
                        : 'file Excel memuat seluruh riwayat'}
                      )
                    </span>
                  )}
                </div>
                <div className="overflow-x-auto max-h-48 border border-slate-200 rounded">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-emerald-700 text-white">
                        <th className="p-2 text-center">No</th>
                        <th className="p-2 text-left">Selesai</th>
                        <th className="p-2 text-left">Judul</th>
                        <th className="p-2 text-left">Kategori</th>
                        <th className="p-2 text-center">Deadline</th>
                        <th className="p-2 text-center">Ketepatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {completedHistory.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-slate-500">
                            Belum ada riwayat selesai.
                          </td>
                        </tr>
                      ) : (
                        completedHistory.slice(0, 30).map((h, i) => (
                          <tr key={h.id} className={i % 2 ? 'bg-emerald-50/40' : 'bg-white'}>
                            <td className="p-2 text-center tabular-nums">{i + 1}</td>
                            <td className="p-2 tabular-nums">
                              {new Date(h.completedAt).toLocaleString('id-ID')}
                            </td>
                            <td className="p-2 font-semibold">{h.title}</td>
                            <td className="p-2">{h.category || 'Umum'}</td>
                            <td className="p-2 text-center tabular-nums">
                              {h.dueDate || 'Tanpa DL'}
                            </td>
                            <td className="p-2 text-center font-semibold">
                              {!h.dueDate
                                ? 'Tanpa DL'
                                : h.wasOnTime
                                ? 'Tepat Waktu'
                                : 'Terlambat'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[38px]"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={onConfirmDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" />
            Konfirmasi &amp; Unduh {type === 'excel' ? 'Excel' : 'PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};
