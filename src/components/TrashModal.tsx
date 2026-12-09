import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { CategoryGroup, TrashedTaskItem } from '../types/taskflow';
import { TRASH_RETENTION_DAYS } from '../lib/storage';
import { formatShortDateTime, getCategoryColor } from '../lib/utils';

interface TrashModalProps {
  open: boolean;
  onClose: () => void;
  trashedTasks: TrashedTaskItem[];
  categories: CategoryGroup[];
  onRestoreTask: (taskId: string) => void;
  onPermanentDeleteTask: (taskId: string) => void;
  onEmptyTrash: () => void;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  open,
  onClose,
  trashedTasks,
  categories,
  onRestoreTask,
  onPermanentDeleteTask,
  onEmptyTrash,
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trashedTasks;
    return trashedTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.subcategory || '').toLowerCase().includes(q)
    );
  }, [trashedTasks, search]);

  if (!open) return null;

  const nowMs = Date.now();

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Trash2 className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Tempat Sampah ({trashedTasks.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tugas terhapus disimpan selama {TRASH_RETENTION_DAYS} hari sebelum dihapus otomatis
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {trashedTasks.length > 0 && (
              <button
                type="button"
                onClick={onEmptyTrash}
                className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
              >
                Kosongkan
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          {trashedTasks.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari tugas di tempat sampah..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}

          <div className="max-h-[56vh] overflow-y-auto space-y-2 pr-1">
            {filtered.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                {trashedTasks.length === 0
                  ? 'Tempat sampah kosong.'
                  : 'Tidak ada tugas yang cocok dengan pencarian.'}
              </div>
            ) : (
              filtered.map((item) => {
                const daysElapsed = Math.max(
                  0,
                  Math.floor((nowMs - new Date(item.deletedAt).getTime()) / 86400000)
                );
                const daysLeft = Math.max(0, TRASH_RETENTION_DAYS - daysElapsed);
                const catColor = getCategoryColor(categories, item.category);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: catColor }}
                        />
                        <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                          {item.title}
                        </h3>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          {item.category}
                          {item.subcategory ? ` / ${item.subcategory}` : ''}
                        </span>
                        <span>·</span>
                        <span>Dihapus {formatShortDateTime(item.deletedAt)}</span>
                        <span>·</span>
                        <span className="font-semibold text-amber-700 dark:text-amber-300">
                          Sisa {daysLeft} hari
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRestoreTask(item.id)}
                        className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Pulihkan
                      </button>
                      <button
                        type="button"
                        onClick={() => onPermanentDeleteTask(item.id)}
                        title="Hapus permanen"
                        className="p-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
