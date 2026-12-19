import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, CalendarClock, Clock, Plus, Sparkles, Tag, X } from 'lucide-react';
import type { CategoryGroup, Priority } from '../types/taskflow';
import type { QuickAddSubmitPayload } from './QuickAddBar';
import { parseQuickTaskInput } from '../lib/quickParse';
import { loadLocalState } from '../lib/storage';
import {
  addDays,
  formatDisplayDate,
  resolveQuickAddDefaultDateTime,
  sanitizeTagList,
  toDateStr,
  type QuickAddDefaultTimeConfig,
} from '../lib/utils';
import {
  hideQuickAddWindow,
  submitQuickAddTask,
  subscribeDesktopQuickAddReset,
} from '../lib/desktopBridge';

type ScheduleMode = 'deadline' | 'reminder' | 'none';

const DEFAULT_CATEGORIES: CategoryGroup[] = [
  { id: 'cat_default', name: 'Umum', color: '#4f46e5', subcategories: [] },
];

export const DesktopQuickAddPopup: React.FC = () => {
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [categories, setCategories] = useState<CategoryGroup[]>(DEFAULT_CATEGORIES);
  const [knownTags, setKnownTags] = useState<string[]>([]);
  const [defaultTimeConfig, setDefaultTimeConfig] = useState<QuickAddDefaultTimeConfig>({
    quickAddDefaultTimeMode: 'fixed',
    quickAddDefaultTimeFixed: '09:00',
    quickAddDefaultTimeOffsetMinutes: 60,
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('deadline');
  const [dateValue, setDateValue] = useState(() => toDateStr(new Date()));
  const [timeValue, setTimeValue] = useState('09:00');
  const [category, setCategory] = useState('Umum');
  const [subcategory, setSubcategory] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [manualScheduleTouched, setManualScheduleTouched] = useState(false);
  const [manualCategoryTouched, setManualCategoryTouched] = useState(false);
  const [manualPriorityTouched, setManualPriorityTouched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const applyThemeFromValue = useCallback((theme: string | null) => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  const hydrateFromLocalState = useCallback(async () => {
    try {
      const { payload } = await loadLocalState();
      applyThemeFromValue(payload.settings.theme);
      const cats =
        Array.isArray(payload.settings.categories) && payload.settings.categories.length > 0
          ? payload.settings.categories
          : DEFAULT_CATEGORIES;
      setCategories(cats);
      setCategory((prev) => (cats.some((c) => c.name === prev) ? prev : cats[0].name));

      const tagSet = new Set<string>();
      for (const t of payload.tasks || []) {
        for (const tag of t.tags || []) {
          if (tag) tagSet.add(tag);
        }
      }
      setKnownTags(Array.from(tagSet));

      const cfg: QuickAddDefaultTimeConfig = {
        quickAddDefaultTimeMode: payload.settings.quickAddDefaultTimeMode || 'fixed',
        quickAddDefaultTimeFixed: payload.settings.quickAddDefaultTimeFixed || '09:00',
        quickAddDefaultTimeOffsetMinutes: payload.settings.quickAddDefaultTimeOffsetMinutes ?? 60,
      };
      setDefaultTimeConfig(cfg);
      const resolved = resolveQuickAddDefaultDateTime(cfg);
      setTimeValue(resolved.time);
      setDateValue(resolved.date);
    } catch {
      // Keep safe defaults
    }
  }, [applyThemeFromValue]);

  const resetForm = useCallback(() => {
    setTitle('');
    setDescription('');
    setScheduleMode('deadline');
    const resolved = resolveQuickAddDefaultDateTime(defaultTimeConfig);
    setDateValue(resolved.date);
    setTimeValue(resolved.time);
    setSubcategory('');
    setPriority('medium');
    setManualScheduleTouched(false);
    setManualCategoryTouched(false);
    setManualPriorityTouched(false);
    setErrorMsg(null);
    setSubmitting(false);
    window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 30);
  }, [defaultTimeConfig]);

  useEffect(() => {
    try {
      applyThemeFromValue(window.localStorage.getItem('TaskFlowPro_Theme_v5'));
    } catch {
      // Ignore storage read error
    }
    void hydrateFromLocalState();
    window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);
  }, [applyThemeFromValue, hydrateFromLocalState]);

  useEffect(() => {
    let unsub: (() => void) | null = null;
    void subscribeDesktopQuickAddReset(() => {
      void hydrateFromLocalState();
      resetForm();
    }).then((cleanup) => {
      unsub = cleanup;
    });
    return () => {
      if (unsub) unsub();
    };
  }, [hydrateFromLocalState, resetForm]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void hideQuickAddWindow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const parsed = useMemo(
    () => parseQuickTaskInput(title, categories, knownTags, defaultTimeConfig),
    [title, categories, knownTags, defaultTimeConfig]
  );

  const selectedCategoryObj = useMemo(
    () => categories.find((c) => c.name === (manualCategoryTouched ? category : parsed.category || category)),
    [categories, category, manualCategoryTouched, parsed.category]
  );

  const activeCategoryName = manualCategoryTouched ? category : parsed.category || category;
  const activePriority: Priority = manualPriorityTouched ? priority : parsed.priority || priority;
  const activeScheduleMode: ScheduleMode = manualScheduleTouched
    ? scheduleMode
    : parsed.hasReminder
    ? 'reminder'
    : parsed.hasDeadline
    ? 'deadline'
    : parsed.explicitSchedule === 'none'
    ? 'none'
    : scheduleMode;

  const activeDate = manualScheduleTouched
    ? dateValue
    : parsed.dueDate || parsed.reminderDate || dateValue;
  const activeTime = manualScheduleTouched
    ? timeValue
    : parsed.dueTime || parsed.reminderTime || timeValue;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanTitle = (parsed.title || title).trim();
    if (!cleanTitle) {
      setErrorMsg('Isi judul tugas terlebih dahulu.');
      titleInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    const hasDeadline = activeScheduleMode === 'deadline';
    const hasReminder = activeScheduleMode === 'reminder';

    const payload: QuickAddSubmitPayload = {
      title: cleanTitle,
      description: description.trim(),
      category: activeCategoryName || categories[0]?.name || 'Umum',
      subcategory: selectedCategoryObj?.subcategories?.includes(subcategory) ? subcategory : '',
      priority: activePriority,
      hasDeadline,
      dueDate: hasDeadline ? activeDate || toDateStr(new Date()) : null,
      dueTime: hasDeadline ? activeTime || '09:00' : null,
      hasReminder,
      reminderDate: hasReminder ? activeDate || toDateStr(new Date()) : null,
      reminderTime: hasReminder ? activeTime || '09:00' : null,
      recurrence: parsed.recurrence || 'none',
      tags: sanitizeTagList(parsed.tags),
      needsDetails: false,
    };

    const ok = await submitQuickAddTask(JSON.stringify(payload));
    if (ok) {
      resetForm();
    } else {
      setSubmitting(false);
      setErrorMsg('Gagal mengirim tugas ke aplikasi utama.');
    }
  };

  const todayStr = toDateStr(new Date());
  const tomorrowStr = toDateStr(addDays(new Date(), 1));

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col select-none">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Plus className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold leading-tight truncate">Catat Tugas Baru</h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight truncate">
              Simpan cepat tanpa membuka jendela utama
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void hideQuickAddWindow()}
          aria-label="Tutup"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 flex flex-col p-4 gap-3">
        <div className="space-y-1.5">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Judul Tugas
          </label>
          <input
            ref={titleInputRef}
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Contoh: Kirim laporan besok 14:00 #kerja !tinggi"
            autoFocus
            className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {parsed.tokensDetected.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px] text-indigo-700 dark:text-indigo-300">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="font-medium">
                Terdeteksi: {parsed.tokensDetected.join(' · ')}
              </span>
              {parsed.tags.length > 0 && (
                <span className="inline-flex items-center gap-0.5 text-slate-600 dark:text-slate-300">
                  <Tag className="w-2.5 h-2.5" />
                  {parsed.tags.map((t) => `#${t}`).join(' ')}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Catatan (opsional)
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Detail singkat tugas..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {/* Schedule Mode */}
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            {(
              [
                { id: 'deadline', label: 'Deadline', Icon: CalendarClock },
                { id: 'reminder', label: 'Pengingat', Icon: BellRing },
                { id: 'none', label: 'Tanpa Jadwal', Icon: Clock },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = activeScheduleMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setManualScheduleTouched(true);
                    setScheduleMode(id);
                  }}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {activeScheduleMode !== 'none' && (
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={activeDate}
                  onChange={(e) => {
                    setManualScheduleTouched(true);
                    setDateValue(e.target.value);
                  }}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="time"
                  value={activeTime}
                  onChange={(e) => {
                    setManualScheduleTouched(true);
                    setTimeValue(e.target.value);
                  }}
                  className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setManualScheduleTouched(true);
                      setDateValue(todayStr);
                    }}
                    className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                      activeDate === todayStr
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Hari Ini
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManualScheduleTouched(true);
                      setDateValue(tomorrowStr);
                    }}
                    className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                      activeDate === tomorrowStr
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Besok
                  </button>
                </div>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                  {formatDisplayDate(activeDate, activeTime)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Category & Priority */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Kategori
            </label>
            <select
              value={activeCategoryName}
              onChange={(e) => {
                setManualCategoryTouched(true);
                setCategory(e.target.value);
                setSubcategory('');
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {categories.map((c) => (
                <option key={c.id || c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Prioritas
            </label>
            <select
              value={activePriority}
              onChange={(e) => {
                setManualPriorityTouched(true);
                setPriority(e.target.value as Priority);
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="low">Rendah</option>
              <option value="medium">Sedang</option>
              <option value="high">Tinggi</option>
              <option value="critical">Kritis</option>
            </select>
          </div>
        </div>

        {selectedCategoryObj && selectedCategoryObj.subcategories.length > 0 && (
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Subkategori (opsional)
            </label>
            <select
              value={subcategory}
              onChange={(e) => setSubcategory(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Tanpa subkategori</option>
              {selectedCategoryObj.subcategories.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>
        )}

        {errorMsg && (
          <div className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Footer */}
        <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800">
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
            Esc batal · Enter simpan
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void hideQuickAddWindow()}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {submitting ? 'Menyimpan...' : 'Simpan Tugas'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
