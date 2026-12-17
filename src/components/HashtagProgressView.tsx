import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Hash, Layers, Search, SlidersHorizontal, X } from 'lucide-react';
import type { CategoryGroup, CompletedHistoryItem, TaskItem } from '../types/taskflow';
import { getCategoryColor, hasValidDeadline, toDateStr } from '../lib/utils';

interface HashtagProgressViewProps {
  open: boolean;
  onClose: () => void;
  tasks: TaskItem[];
  completedHistory: CompletedHistoryItem[];
  archivedHistory: CompletedHistoryItem[];
  categories: CategoryGroup[];
  onFilterByTagInTasks: (tag: string) => void;
  onToggleCompleteTask: (id: string) => void;
  onEditTask: (id: string) => void;
  onOpenManager?: () => void;
  zIndex?: number;
}

interface TagProgressBucket {
  tag: string;
  activeTasks: TaskItem[];
  completedCount: number;
  overdueCount: number;
  totalCount: number;
  progressPct: number;
  categories: string[];
}

export const HashtagProgressView: React.FC<HashtagProgressViewProps> = ({
  open,
  onClose,
  tasks,
  completedHistory,
  archivedHistory,
  categories,
  onFilterByTagInTasks,
  onToggleCompleteTask,
  onEditTask,
  onOpenManager,
  zIndex,
}) => {
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const buckets = useMemo<TagProgressBucket[]>(() => {
    const todayStr = toDateStr(new Date());
    const map = new Map<
      string,
      {
        activeTasks: TaskItem[];
        completedCount: number;
        overdueCount: number;
        catSet: Set<string>;
      }
    >();

    const ensure = (tag: string) => {
      let b = map.get(tag);
      if (!b) {
        b = { activeTasks: [], completedCount: 0, overdueCount: 0, catSet: new Set() };
        map.set(tag, b);
      }
      return b;
    };

    tasks.forEach((t) => {
      (t.tags || []).forEach((rawTag) => {
        const tg = rawTag.trim().toLowerCase();
        if (!tg) return;
        const b = ensure(tg);
        b.catSet.add(t.category || 'Umum');
        if (t.status === 'completed') {
          b.completedCount += 1;
        } else {
          b.activeTasks.push(t);
          if (hasValidDeadline(t) && t.dueDate && t.dueDate < todayStr) {
            b.overdueCount += 1;
          }
        }
      });
    });

    [...completedHistory, ...archivedHistory].forEach((h) => {
      (h.tags || []).forEach((rawTag) => {
        const tg = rawTag.trim().toLowerCase();
        if (!tg) return;
        const b = ensure(tg);
        b.catSet.add(h.category || 'Umum');
        b.completedCount += 1;
      });
    });

    return Array.from(map.entries())
      .map(([tag, info]) => {
        const total = info.activeTasks.length + info.completedCount;
        const pct = total > 0 ? Math.round((info.completedCount / total) * 100) : 0;
        return {
          tag,
          activeTasks: info.activeTasks,
          completedCount: info.completedCount,
          overdueCount: info.overdueCount,
          totalCount: total,
          progressPct: pct,
          categories: Array.from(info.catSet),
        };
      })
      .sort((a, b) => b.activeTasks.length - a.activeTasks.length || b.totalCount - a.totalCount);
  }, [tasks, completedHistory, archivedHistory]);

  const filteredBuckets = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return buckets;
    return buckets.filter((b) => b.tag.includes(q));
  }, [buckets, search]);

  const activeBucket = useMemo(() => {
    if (!filteredBuckets.length) return null;
    if (selectedTag) {
      const found = filteredBuckets.find((b) => b.tag === selectedTag);
      if (found) return found;
    }
    return filteredBuckets[0];
  }, [filteredBuckets, selectedTag]);

  if (!open) return null;

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-4xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Hash className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Progress Proyek #Hashtag Lintas Kategori
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                Pantau ketercapaian proyek atau topik yang tersebar di berbagai kategori
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenManager && (
              <button
                type="button"
                onClick={onOpenManager}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-emerald-400 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Kelola #Tag</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari #hashtag proyek..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {filteredBuckets.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada tugas dengan #hashtag. Tambahkan tag seperti #proyek-a pada tugas untuk melihat progressnya di sini.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4">
              {/* Left: Hashtag list */}
              <div className="lg:col-span-5 space-y-2 max-h-60 lg:max-h-[55vh] overflow-y-auto pr-1">
                {filteredBuckets.map((b) => {
                  const isSel = activeBucket?.tag === b.tag;
                  return (
                    <button
                      key={b.tag}
                      type="button"
                      onClick={() => setSelectedTag(b.tag)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        isSel
                          ? 'border-emerald-400 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                          <Hash className="w-3.5 h-3.5" />
                          {b.tag}
                        </span>
                        <span className="text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
                          {b.completedCount}/{b.totalCount} ({b.progressPct}%)
                        </span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${b.progressPct}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {b.activeTasks.length} aktif
                          {b.overdueCount > 0 ? ` · ${b.overdueCount} terlambat` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Layers className="w-3 h-3" />
                          {b.categories.length} kategori
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right: Active Bucket Details */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 sm:p-4 flex flex-col max-h-[55vh]">
                {activeBucket && (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Hash className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">{activeBucket.tag}</span>
                        </h3>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {activeBucket.categories.map((cat) => (
                            <span
                              key={cat}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-700 dark:text-slate-300"
                            >
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: getCategoryColor(categories, cat) }}
                              />
                              {cat}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onFilterByTagInTasks(activeBucket.tag);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer min-h-[34px]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Buka di Daftar Tugas
                      </button>
                    </div>

                    <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                      {activeBucket.activeTasks.length === 0 ? (
                        <div className="py-8 text-center text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                          Semua tugas untuk #{activeBucket.tag} sudah selesai!
                        </div>
                      ) : (
                        activeBucket.activeTasks.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                          >
                            <button
                              type="button"
                              onClick={() => onToggleCompleteTask(t.id)}
                              title="Tandai selesai"
                              className="w-5 h-5 rounded-md border-2 border-slate-300 dark:border-slate-600 hover:border-emerald-500 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Check className="w-3 h-3 opacity-0 hover:opacity-100 text-emerald-600" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditTask(t.id)}
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                {t.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {t.category}
                                {t.subcategory ? ` / ${t.subcategory}` : ''}
                                {hasValidDeadline(t) && t.dueDate ? ` · ${t.dueDate}` : ''}
                              </div>
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
