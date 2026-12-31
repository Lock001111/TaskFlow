import React, { useMemo, useState } from 'react';
import { BrushCleaning, RotateCcw, Search, Trash2, X } from 'lucide-react';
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
  zIndex?: number;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  open,
  onClose,
  trashedTasks,
  categories,
  onRestoreTask,
  onPermanentDeleteTask,
  onEmptyTrash,
  zIndex,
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
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Tempat Sampah ({trashedTasks.length})
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                Disimpan {TRASH_RETENTION_DAYS} hari sebelum dihapus otomatis
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {trashedTasks.length > 0 && (
              <button
                type="button"
                onClick={onEmptyTrash}
                title="Kosongkan tempat sampah"
                aria-label="Kosongkan tempat sampah"
                className="w-9 h-9 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 cursor-pointer flex items-center justify-center transition-colors shrink-0"
              >
                <BrushCleaning className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
          {trashedTasks.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari tugas di tempat sampah..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}

          <div className="space-y-2">
            {filtered.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                {trashedTasks.length === 0
                  ? 'Tempat sampah kosong.'
                  : 'Tidak ada tugas yang cocok dengan pencarian.'}
              </div>
            ) : (
              filtered.map((item) => {
                const deletedMs = Date.parse(item.deletedAt);
                const daysElapsed = Number.isFinite(deletedMs)
                  ? Math.max(0, Math.floor((nowMs - deletedMs) / 86400000))
                  : 0;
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
                        <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 break-words sm:truncate">
                          {item.title}
                        </h3>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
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

                    <div className="flex items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t border-slate-200/70 dark:border-slate-700/70 sm:border-t-0">
                      <button
                        type="button"
                        onClick={() => onRestoreTask(item.id)}
                        className="px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Pulihkan
                      </button>
                      <button
                        type="button"
                        onClick={() => onPermanentDeleteTask(item.id)}
                        title="Hapus permanen"
                        aria-label="Hapus permanen"
                        className="p-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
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
