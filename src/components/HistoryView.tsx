import React, { useState } from 'react';
import { Pin, RotateCcw } from 'lucide-react';
import type { ActivityLogItem, CompletedHistoryItem } from '../types/taskflow';
import {
  formatDisplayDate,
  formatShortDateTime,
  getPriorityMeta,
  getRecurrenceLabel,
} from '../lib/utils';

interface HistoryViewProps {
  completedHistory: CompletedHistoryItem[];
  activityLogs: ActivityLogItem[];
  searchQuery: string;
  pinned: boolean;
  onTogglePin: () => void;
  onDuplicateFromHistory: (item: CompletedHistoryItem) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  completedHistory,
  activityLogs,
  searchQuery,
  pinned,
  onTogglePin,
  onDuplicateFromHistory,
}) => {
  const [activeTab, setActiveTab] = useState<'completed' | 'logs'>('completed');
  const [pageHist, setPageHist] = useState(1);
  const [pageLogs, setPageLogs] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const q = searchQuery.trim().toLowerCase();

  const filteredHistory = completedHistory.filter(
    (h) =>
      !q ||
      h.title.toLowerCase().includes(q) ||
      (h.category || '').toLowerCase().includes(q)
  );
  const filteredLogs = activityLogs.filter(
    (l) =>
      !q ||
      l.description.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q)
  );

  const totalHistPages = Math.max(1, Math.ceil(filteredHistory.length / pageSize));
  const safeHistPage = Math.min(pageHist, totalHistPages);
  const pagedHistory = filteredHistory.slice(
    (safeHistPage - 1) * pageSize,
    safeHistPage * pageSize
  );

  const totalLogPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safeLogPage = Math.min(pageLogs, totalLogPages);
  const pagedLogs = filteredLogs.slice(
    (safeLogPage - 1) * pageSize,
    safeLogPage * pageSize
  );

  return (
    <div className="space-y-3.5">
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${
          pinned ? 'sticky top-16 z-20 shadow-md' : 'shadow-xs'
        }`}
      >
        <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'completed'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Riwayat Tugas Selesai ({filteredHistory.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'logs'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Log Aktivitas Sistem ({filteredLogs.length})
          </button>
        </div>

        <button
          type="button"
          onClick={onTogglePin}
          title={pinned ? 'Lepas sematan header' : 'Sematkan header'}
          className={`p-2 rounded-lg border cursor-pointer transition-colors ${
            pinned
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          <Pin className="w-4 h-4" />
        </button>
      </div>

      {activeTab === 'completed' ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 text-left">Waktu Selesai</th>
                  <th className="py-2.5 px-3 text-left">Judul Tugas</th>
                  <th className="py-2.5 px-3 text-left">Kategori & Prioritas</th>
                  <th className="py-2.5 px-3 text-left">Deadline Asal</th>
                  <th className="py-2.5 px-3 text-left">Pengulangan</th>
                  <th className="py-2.5 px-3 text-left">Subtask (Merah = Belum)</th>
                  <th className="py-2.5 px-3 text-left">Ketepatan</th>
                  <th className="py-2.5 px-3 text-left">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada riwayat tugas selesai.
                    </td>
                  </tr>
                ) : (
                  pagedHistory.map((h) => {
                    const prio = getPriorityMeta(h.priority);
                    return (
                      <tr
                        key={h.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-400">
                          {new Date(h.completedAt).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {h.title}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-700 dark:text-slate-300 font-medium">
                            {h.category || 'Umum'}
                            {h.subcategory ? ` / ${h.subcategory}` : ''}
                          </div>
                          <span
                            className={`inline-block mt-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}
                          >
                            {prio.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-400">
                          {h.dueDate ? formatDisplayDate(h.dueDate, h.dueTime) : 'Tanpa Deadline'}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-400">
                          {h.dueDate
                            ? `${getRecurrenceLabel(
                                h.recurrence,
                                h.customIntervalValue || 1,
                                h.customIntervalUnit
                              )} (#${h.cycleCount || 1})`
                            : '-'}
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <div className="font-bold tabular-nums text-slate-800 dark:text-slate-200">
                            {h.subtasksSummary || '0/0'}
                          </div>
                          {(h.subtasksSnapshot || []).map((s) =>
                            s.done ? (
                              <div
                                key={s.id}
                                className="text-[11px] text-slate-500 dark:text-slate-400"
                              >
                                ✓ {s.title}{' '}
                                {s.completedAt && (
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    ({formatShortDateTime(s.completedAt)})
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div
                                key={s.id}
                                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400"
                              >
                                ✗ Belum: {s.title}
                              </div>
                            )
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              !h.dueDate
                                ? 'text-slate-500 dark:text-slate-400'
                                : h.wasOnTime
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {!h.dueDate
                              ? 'Tanpa Deadline'
                              : h.wasOnTime
                              ? 'Tepat Waktu'
                              : 'Terlambat'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => onDuplicateFromHistory(h)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Ulang
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredHistory.length > 0 && (
            <PaginationFooter
              page={safeHistPage}
              totalPages={totalHistPages}
              totalItems={filteredHistory.length}
              pageSize={pageSize}
              onPageChange={setPageHist}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPageHist(1);
              }}
            />
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 text-left">Timestamp</th>
                  <th className="py-2.5 px-3 text-left">Jenis Aksi</th>
                  <th className="py-2.5 px-3 text-left">Deskripsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada log aktivitas.
                    </td>
                  </tr>
                ) : (
                  pagedLogs.map((l) => (
                    <tr
                      key={l.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-500 dark:text-slate-400">
                        {new Date(l.timestamp).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                        {l.action}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        {l.description}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {filteredLogs.length > 0 && (
            <PaginationFooter
              page={safeLogPage}
              totalPages={totalLogPages}
              totalItems={filteredLogs.length}
              pageSize={pageSize}
              onPageChange={setPageLogs}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPageLogs(1);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};

interface PaginationFooterProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (sz: number) => void;
}

export const PaginationFooter: React.FC<PaginationFooterProps> = ({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
}) => {
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="text-slate-600 dark:text-slate-400 font-medium tabular-nums">
        Menampilkan <strong>{start}–{end}</strong> dari <strong>{totalItems}</strong> data
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
          <span>Baris:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </label>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer text-slate-700 dark:text-slate-200"
        >
          Prev
        </button>
        <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer text-slate-700 dark:text-slate-200"
        >
          Next
        </button>
      </div>
    </div>
  );
};
