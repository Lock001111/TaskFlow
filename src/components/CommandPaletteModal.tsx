import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  Check,
  Command,
  Hash,
  History,
  ListTodo,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  SunMedium,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { AppView, CategoryGroup, TaskItem, ThemeMode } from '../types/taskflow';
import { collectKnownTags, getCategoryColor, hasValidDeadline, hasValidReminder, toDateStr } from '../lib/utils';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  tasks: TaskItem[];
  categories: CategoryGroup[];
  managedTags?: string[];
  trashedCount: number;
  theme: ThemeMode;
  isCalendarConnected: boolean;
  onNavigate: (view: AppView) => void;
  onOpenNewTask: () => void;
  onOpenQuickAdd: () => void;
  onOpenDigest: () => void;
  onOpenHashtagProgress: () => void;
  onOpenHashtagManager?: () => void;
  onOpenTrash: () => void;
  onToggleTheme: () => void;
  onRunCalendarSync: () => void;
  onSelectTagFilter: (tag: string) => void;
  onEditTask: (id: string) => void;
  onToggleCompleteTask: (id: string) => void;
  onMoveTaskTomorrow: (id: string) => void;
  zIndex?: number;
}

interface PaletteCommand {
  id: string;
  label: string;
  sublabel: string;
  icon: React.ReactNode;
  keywords: string;
  onExecute: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  tasks,
  categories,
  managedTags = [],
  trashedCount,
  theme,
  isCalendarConnected,
  onNavigate,
  onOpenNewTask,
  onOpenQuickAdd,
  onOpenDigest,
  onOpenHashtagProgress,
  onOpenHashtagManager,
  onOpenTrash,
  onToggleTheme,
  onRunCalendarSync,
  onSelectTagFilter,
  onEditTask,
  onToggleCompleteTask,
  onMoveTaskTomorrow,
  zIndex,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  const commands = useMemo<PaletteCommand[]>(() => {
    const base: PaletteCommand[] = [
      {
        id: 'cmd_new_task',
        label: 'Buat Tugas Baru',
        sublabel: 'Buka formulir tugas lengkap',
        icon: <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
        keywords: 'buat tambah tugas baru new task',
        onExecute: () => {
          onClose();
          onOpenNewTask();
        },
      },
      {
        id: 'cmd_quick_add',
        label: 'Catat Cepat (Inbox)',
        sublabel: 'Input 1 baris dengan deteksi jadwal & #hashtag',
        icon: <Zap className="w-4 h-4 text-amber-500" />,
        keywords: 'catat cepat quick add inbox kilat',
        onExecute: () => {
          onClose();
          onOpenQuickAdd();
        },
      },
      {
        id: 'cmd_digest',
        label: 'Ringkasan Harian & Smart Reschedule',
        sublabel: 'Tinjau fokus hari ini & jadwalkan ulang tugas terlambat',
        icon: <Sparkles className="w-4 h-4 text-indigo-500" />,
        keywords: 'ringkasan harian digest reschedule jadwal ulang terlambat',
        onExecute: () => {
          onClose();
          onOpenDigest();
        },
      },
      {
        id: 'cmd_hashtag_progress',
        label: 'Progress Proyek #Hashtag',
        sublabel: 'Pantau kemajuan tag lintas kategori',
        icon: <Hash className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
        keywords: 'hashtag tag progress proyek lintas kategori',
        onExecute: () => {
          onClose();
          onOpenHashtagProgress();
        },
      },
      ...(onOpenHashtagManager
        ? [
            {
              id: 'cmd_hashtag_manager',
              label: 'Kelola #Hashtag',
              sublabel: 'Tambah, ubah nama, atau hapus hashtag',
              icon: <Hash className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
              keywords: 'kelola manage hashtag tag edit tambah hapus',
              onExecute: () => {
                onClose();
                onOpenHashtagManager();
              },
            },
          ]
        : []),
      {
        id: 'cmd_trash',
        label: `Tempat Sampah (${trashedCount})`,
        sublabel: 'Pulihkan atau hapus permanen tugas terhapus',
        icon: <Trash2 className="w-4 h-4 text-rose-500" />,
        keywords: 'tempat sampah trash hapus pulihkan restore',
        onExecute: () => {
          onClose();
          onOpenTrash();
        },
      },
      {
        id: 'cmd_theme',
        label: theme === 'dark' ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap',
        sublabel: 'Ubah tampilan antarmuka aplikasi',
        icon: theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-indigo-500" />,
        keywords: 'tema gelap terang dark light theme',
        onExecute: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'nav_myday',
        label: 'Buka Fokus Hari Ini',
        sublabel: 'Menu Fokus Hari Ini',
        icon: <SunMedium className="w-4 h-4 text-amber-500" />,
        keywords: 'fokus hari ini myday beranda',
        onExecute: () => {
          onNavigate('myday');
          onClose();
        },
      },
      {
        id: 'nav_tasks',
        label: 'Buka Daftar Tugas',
        sublabel: 'Semua tugas, Kanban & filter',
        icon: <ListTodo className="w-4 h-4 text-indigo-500" />,
        keywords: 'daftar tugas list kanban tasks',
        onExecute: () => {
          onNavigate('tasks');
          onClose();
        },
      },
      {
        id: 'nav_calendar',
        label: 'Buka Kalender & Jadwal',
        sublabel: 'Lihat jadwal & Google Calendar',
        icon: <CalendarDays className="w-4 h-4 text-sky-500" />,
        keywords: 'kalender jadwal calendar',
        onExecute: () => {
          onNavigate('calendar');
          onClose();
        },
      },
      {
        id: 'nav_history',
        label: 'Buka Riwayat & Analitik',
        sublabel: 'Statistik selesai, produktivitas & arsip',
        icon: <History className="w-4 h-4 text-emerald-500" />,
        keywords: 'riwayat analitik statistik arsip history',
        onExecute: () => {
          onNavigate('history');
          onClose();
        },
      },
      {
        id: 'nav_settings',
        label: 'Buka Kategori & Pengaturan',
        sublabel: 'Kategori, cloud sync, backup & bridge',
        icon: <Settings className="w-4 h-4 text-slate-500" />,
        keywords: 'kategori pengaturan settings backup cloud',
        onExecute: () => {
          onNavigate('settings');
          onClose();
        },
      },
    ];

    if (isCalendarConnected) {
      base.splice(3, 0, {
        id: 'cmd_sync_gcal',
        label: 'Sinkronisasi Google Calendar 2 Arah',
        sublabel: 'Bandingkan & sinkronkan jadwal tugas dengan Google Calendar',
        icon: <RefreshCw className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
        keywords: 'google calendar sync 2 arah sinkronisasi',
        onExecute: () => {
          onClose();
          onRunCalendarSync();
        },
      });
    }

    return base;
  }, [
    isCalendarConnected,
    onClose,
    onNavigate,
    onOpenDigest,
    onOpenHashtagProgress,
    onOpenNewTask,
    onOpenQuickAdd,
    onOpenTrash,
    onRunCalendarSync,
    onToggleTheme,
    theme,
    trashedCount,
  ]);

  const q = query.trim().toLowerCase();

  const matchedCommands = useMemo(() => {
    if (!q) return commands.slice(0, 7);
    if (q.startsWith('#')) return [];
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.keywords.toLowerCase().includes(q)
    );
  }, [commands, q]);

  const knownTags = useMemo(
    () => collectKnownTags(tasks, categories, managedTags),
    [tasks, categories, managedTags]
  );

  const matchedTags = useMemo(() => {
    if (!q) return [];
    const cleanQ = q.replace(/^#/, '');
    return knownTags.filter((tg) => tg.includes(cleanQ)).slice(0, 5);
  }, [knownTags, q]);

  const matchedTasks = useMemo(() => {
    const activeTasks = tasks.filter((t) => t.status === 'active');
    if (!q) return activeTasks.slice(0, 5);
    const cleanTag = q.startsWith('#') ? q.slice(1) : '';
    return activeTasks
      .filter((t) => {
        if (cleanTag) {
          return (t.tags || []).some((tg) => tg.toLowerCase().includes(cleanTag));
        }
        return (
          t.title.toLowerCase().includes(q) ||
          (t.description || '').toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.subcategory || '').toLowerCase().includes(q) ||
          (t.tags || []).some((tg) => tg.toLowerCase().includes(q))
        );
      })
      .slice(0, 8);
  }, [tasks, q]);

  type FlatItem =
    | { type: 'command'; cmd: PaletteCommand }
    | { type: 'tag'; tag: string }
    | { type: 'task'; task: TaskItem };

  const flatItems = useMemo<FlatItem[]>(() => {
    const list: FlatItem[] = [];
    matchedCommands.forEach((cmd) => list.push({ type: 'command', cmd }));
    matchedTags.forEach((tag) => list.push({ type: 'tag', tag }));
    matchedTasks.forEach((task) => list.push({ type: 'task', task }));
    return list;
  }, [matchedCommands, matchedTags, matchedTasks]);

  useEffect(() => {
    setActiveIdx(0);
  }, [q]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (flatItems.length ? (prev + 1) % flatItems.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && flatItems[activeIdx]) {
      e.preventDefault();
      const chosen = flatItems[activeIdx];
      if (chosen.type === 'command') chosen.cmd.onExecute();
      else if (chosen.type === 'tag') {
        onSelectTagFilter(chosen.tag);
        onClose();
      } else {
        onEditTask(chosen.task.id);
        onClose();
      }
    }
  };

  let runningIndex = -1;
  const todayStr = toDateStr(new Date());

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-start justify-center p-3 sm:pt-16 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Bar */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari tugas, ketik #hashtag, atau pilih perintah cepat..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-500">
            ESC
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Command Palette"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[65vh] overflow-y-auto p-2 space-y-3">
          {flatItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ditemukan perintah, #hashtag, atau tugas yang cocok.
            </div>
          ) : (
            <>
              {matchedCommands.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Perintah Cepat & Navigasi
                  </div>
                  <div className="space-y-0.5">
                    {matchedCommands.map((cmd) => {
                      runningIndex += 1;
                      const isSel = runningIndex === activeIdx;
                      return (
                        <button
                          key={cmd.id}
                          type="button"
                          onClick={cmd.onExecute}
                          className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                              {cmd.icon}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{cmd.label}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {cmd.sublabel}
                              </div>
                            </div>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedTags.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Filter Hashtag
                  </div>
                  <div className="space-y-0.5">
                    {matchedTags.map((tag) => {
                      runningIndex += 1;
                      const isSel = runningIndex === activeIdx;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => {
                            onSelectTagFilter(tag);
                            onClose();
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left cursor-pointer ${
                            isSel
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 text-xs font-semibold">
                            <Hash className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>#{tag}</span>
                          </span>
                          <span className="text-[11px] text-slate-400">Filter di Daftar Tugas</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {matchedTasks.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                    Tugas Aktif ({matchedTasks.length})
                  </div>
                  <div className="space-y-1">
                    {matchedTasks.map((t) => {
                      runningIndex += 1;
                      const isSel = runningIndex === activeIdx;
                      const catColor = getCategoryColor(categories, t.category);
                      const isOver =
                        hasValidDeadline(t) && t.dueDate && t.dueDate < todayStr;
                      const isRemMissed =
                        !hasValidDeadline(t) &&
                        hasValidReminder(t) &&
                        Boolean(t.reminderDate && t.reminderDate < todayStr);
                      return (
                        <div
                          key={t.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl transition-colors ${
                            isSel
                              ? 'bg-indigo-50 dark:bg-indigo-950/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onEditTask(t.id);
                              onClose();
                            }}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: catColor }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {t.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {t.category}
                                {t.subcategory ? ` / ${t.subcategory}` : ''}
                                {hasValidDeadline(t) && t.dueDate
                                  ? ` · ${t.dueDate}${isOver ? ' (Terlambat)' : ''}`
                                  : hasValidReminder(t) && t.reminderDate
                                  ? ` · Pengingat ${t.reminderDate}${isRemMissed ? ' (Terlewat)' : ''}`
                                  : ''}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onToggleCompleteTask(t.id);
                                onClose();
                              }}
                              title="Tandai selesai"
                              className="px-2 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer flex items-center gap-1"
                            >
                              <Check className="w-3 h-3" />
                              <span className="hidden sm:inline">Selesai</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onMoveTaskTomorrow(t.id);
                                onClose();
                              }}
                              title="Geser jadwal ke besok"
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer flex items-center gap-1"
                            >
                              <Calendar className="w-3 h-3" />
                              <span className="hidden sm:inline">Besok</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Command className="w-3.5 h-3.5" />
            <span>Navigasi: ↑↓ · Buka: Enter · Tutup: Esc</span>
          </span>
          <span className="hidden sm:inline">Shortcut: Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
};
