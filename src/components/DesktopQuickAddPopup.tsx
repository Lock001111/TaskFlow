import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  Clock,
  Hash,
  Info,
  Plus,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { CategoryGroup, Priority } from '../types/taskflow';
import type { QuickAddSubmitPayload } from './QuickAddBar';
import { parseQuickTaskInput, QUICK_PARSE_CATALOG } from '../lib/quickParse';
import { loadLocalState } from '../lib/storage';
import {
  addDays,
  formatDisplayDate,
  getPriorityMeta,
  getRecurrenceLabel,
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
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('none');
  const [dateValue, setDateValue] = useState(() => toDateStr(new Date()));
  const [timeValue, setTimeValue] = useState('09:00');
  const [category, setCategory] = useState('Umum');
  const [subcategory, setSubcategory] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [manualScheduleTouched, setManualScheduleTouched] = useState(false);
  const [manualCategoryTouched, setManualCategoryTouched] = useState(false);
  const [manualSubcategoryTouched, setManualSubcategoryTouched] = useState(false);
  const [manualPriorityTouched, setManualPriorityTouched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);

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
    setScheduleMode('none');
    const resolved = resolveQuickAddDefaultDateTime(defaultTimeConfig);
    setDateValue(resolved.date);
    setTimeValue(resolved.time);
    setSubcategory('');
    setPriority('medium');
    setManualScheduleTouched(false);
    setManualCategoryTouched(false);
    setManualSubcategoryTouched(false);
    setManualPriorityTouched(false);
    setErrorMsg(null);
    setSubmitting(false);
    setCatalogOpen(false);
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
        if (catalogOpen) {
          setCatalogOpen(false);
        } else {
          void hideQuickAddWindow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [catalogOpen]);

  const parsed = useMemo(
    () => parseQuickTaskInput(title, categories, knownTags, defaultTimeConfig),
    [title, categories, knownTags, defaultTimeConfig]
  );

  // Follow parsed category/subcategory unless manually overridden
  const activeCategoryName = manualCategoryTouched
    ? category
    : parsed.category || category || categories[0]?.name || 'Umum';

  const selectedCategoryObj = useMemo(
    () => categories.find((c) => c.name === activeCategoryName),
    [categories, activeCategoryName]
  );

  const rawActiveSubcategory = manualSubcategoryTouched
    ? subcategory
    : parsed.subcategory || '';

  const matchedExistingSub =
    selectedCategoryObj?.subcategories?.find(
      (s) => s.toLowerCase() === rawActiveSubcategory.toLowerCase()
    ) || '';

  const activeSubcategory =
    matchedExistingSub || (!manualSubcategoryTouched && parsed.subcategory ? parsed.subcategory : '');

  const activePriority: Priority = manualPriorityTouched
    ? priority
    : parsed.priority || priority;

  // Default stays 'none' until natural parsing detects a schedule or user manually switches mode
  const parsedScheduleMode: ScheduleMode =
    parsed.explicitSchedule === 'reminder' || parsed.hasReminder
      ? 'reminder'
      : parsed.explicitSchedule === 'deadline' || parsed.hasDeadline
      ? 'deadline'
      : 'none';

  const activeScheduleMode: ScheduleMode = manualScheduleTouched
    ? scheduleMode
    : parsedScheduleMode;

  const activeDate = manualScheduleTouched
    ? dateValue
    : parsed.dueDate || parsed.reminderDate || dateValue;

  const activeTime = manualScheduleTouched
    ? timeValue
    : parsed.dueTime || parsed.reminderTime || timeValue;

  const hasDeadline = activeScheduleMode === 'deadline';
  const hasReminder = activeScheduleMode === 'reminder';
  const cleanPreviewTitle = (parsed.title || title).trim() || 'Tugas Baru';
  const prioMeta = getPriorityMeta(activePriority);
  const recurrence = parsed.recurrence || 'none';
  const tags = sanitizeTagList(parsed.tags);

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

    const payload: QuickAddSubmitPayload = {
      title: cleanTitle,
      description: description.trim(),
      category: activeCategoryName || categories[0]?.name || 'Umum',
      subcategory: activeSubcategory,
      priority: activePriority,
      hasDeadline,
      dueDate: hasDeadline ? activeDate || toDateStr(new Date()) : null,
      dueTime: hasDeadline ? activeTime || '09:00' : null,
      hasReminder,
      reminderDate: hasReminder ? activeDate || toDateStr(new Date()) : null,
      reminderTime: hasReminder ? activeTime || '09:00' : null,
      recurrence: hasDeadline || hasReminder ? recurrence : 'none',
      customIntervalValue: parsed.customIntervalValue || 1,
      customIntervalUnit: parsed.customIntervalUnit || 'days',
      tags,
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
  const showDateRow = activeScheduleMode !== 'none';

  return (
    <div className="h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col select-none">
      {/* Compact Header (no duplicate X button — uses native Windows titlebar close) */}
      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0">
        <div className="w-6.5 h-6.5 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
          <Zap className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-xs font-extrabold tracking-tight leading-tight truncate">
            Catat Cepat Tugas Baru
          </h1>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-tight truncate">
            Dukung parsing otomatis tanggal, jam, kategori/subkategori, #tag, &amp; !prioritas
          </p>
        </div>
      </div>

      {/* Form — designed to fit in one clean view without vertical scroll */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex-1 min-h-0 flex flex-col p-3 gap-2.5"
      >
        {/* Title / Smart Input */}
        <div className="relative shrink-0">
          <input
            ref={titleInputRef}
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder='Ketik cepat: "Kirim laporan besok 14:00 #Kerja !tinggi"'
            autoFocus
            className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            title="Katalog Perintah Catat Cepat"
            aria-label="Katalog Perintah Catat Cepat"
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>

        {/* Full Live Parsing Preview (mirrors QuickAddBar) */}
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10.5px] bg-indigo-50/75 dark:bg-indigo-950/35 border border-indigo-200/75 dark:border-indigo-900/60 rounded-lg px-2.5 py-1.5 min-h-[44px] content-center shrink-0">
          <span className="inline-flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
            <Sparkles className="w-3 h-3" />
            Hasil:
          </span>
          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[180px]">
            &ldquo;{cleanPreviewTitle}&rdquo;
          </span>
          <span className="text-slate-400">·</span>
          {hasDeadline && activeDate ? (
            <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-semibold tabular-nums">
              <CalendarClock className="w-3 h-3 shrink-0" />
              Deadline: {formatDisplayDate(activeDate, activeTime)}
            </span>
          ) : hasReminder && activeDate ? (
            <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-semibold tabular-nums">
              <BellRing className="w-3 h-3 shrink-0" />
              Reminder: {formatDisplayDate(activeDate, activeTime)}
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Tanpa Jadwal
            </span>
          )}
          <span className="text-slate-400">·</span>
          <span className="text-slate-700 dark:text-slate-200 font-medium truncate max-w-[165px]">
            {activeCategoryName}
            {activeSubcategory ? ` / ${activeSubcategory}` : ''}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold leading-none ${prioMeta.badgeClass}`}
          >
            {prioMeta.label}
          </span>
          {recurrence !== 'none' && (
            <span className="text-[10px] font-semibold text-sky-700 dark:text-sky-300">
              ·{' '}
              {getRecurrenceLabel(
                recurrence,
                parsed.customIntervalValue,
                parsed.customIntervalUnit
              )}
            </span>
          )}
          {tags.map((tg) => (
            <span
              key={tg}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <Hash className="w-2.5 h-2.5" />
              {tg}
            </span>
          ))}
        </div>

        {/* Optional Note */}
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="Catatan tambahan (opsional)..."
          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500 shrink-0"
        />

        {/* Schedule Mode Toggle */}
        <div className="space-y-1.5 shrink-0">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            {(
              [
                { id: 'none', label: 'Tanpa Jadwal', Icon: Clock },
                { id: 'deadline', label: 'Deadline', Icon: CalendarClock },
                { id: 'reminder', label: 'Pengingat', Icon: BellRing },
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
                      ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>

          {showDateRow && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={activeDate}
                onChange={(e) => {
                  setManualScheduleTouched(true);
                  setDateValue(e.target.value);
                }}
                className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="time"
                value={activeTime}
                onChange={(e) => {
                  setManualScheduleTouched(true);
                  setTimeValue(e.target.value);
                }}
                className="w-[96px] shrink-0 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={() => {
                  setManualScheduleTouched(true);
                  setDateValue(todayStr);
                }}
                className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer shrink-0 ${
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
                className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer shrink-0 ${
                  activeDate === tomorrowStr
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                Besok
              </button>
            </div>
          )}
        </div>

        {/* Category, Subcategory, and Priority on one compact row */}
        <div className="grid grid-cols-3 gap-2 shrink-0">
          <div className="space-y-0.5 min-w-0">
            <label className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              Kategori
            </label>
            <select
              value={activeCategoryName}
              onChange={(e) => {
                setManualCategoryTouched(true);
                setManualSubcategoryTouched(true);
                setCategory(e.target.value);
                setSubcategory('');
              }}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {categories.map((c) => (
                <option key={c.id || c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-0.5 min-w-0">
            <label className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              Subkategori
            </label>
            <select
              value={activeSubcategory}
              disabled={!selectedCategoryObj || selectedCategoryObj.subcategories.length === 0}
              onChange={(e) => {
                setManualSubcategoryTouched(true);
                setSubcategory(e.target.value);
              }}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs disabled:opacity-55 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">
                {selectedCategoryObj && selectedCategoryObj.subcategories.length > 0
                  ? 'Tanpa subkategori'
                  : 'Tidak ada'}
              </option>
              {activeSubcategory &&
                !(selectedCategoryObj?.subcategories || []).includes(activeSubcategory) && (
                  <option value={activeSubcategory}>{activeSubcategory}</option>
                )}
              {(selectedCategoryObj?.subcategories || []).map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-0.5 min-w-0">
            <label className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              Prioritas
            </label>
            <select
              value={activePriority}
              onChange={(e) => {
                setManualPriorityTouched(true);
                setPriority(e.target.value as Priority);
              }}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="low">Rendah</option>
              <option value="medium">Sedang</option>
              <option value="high">Tinggi</option>
              <option value="critical">Kritis</option>
            </select>
          </div>
        </div>

        {errorMsg && (
          <div className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-[11px] font-medium text-rose-700 dark:text-rose-300 shrink-0">
            {errorMsg}
          </div>
        )}

        {/* Footer */}
        <div className="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
            Esc batal · Enter simpan
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void hideQuickAddWindow()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-55 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {submitting ? 'Menyimpan...' : 'Simpan Tugas'}
            </button>
          </div>
        </div>
      </form>

      {catalogOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex flex-col p-3"
          onClick={() => setCatalogOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-h-0 flex flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          >
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Info className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  Katalog Parsing Catat Cepat
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                className="p-1 rounded text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Tutup katalog"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
              {QUICK_PARSE_CATALOG.map((group) => (
                <div
                  key={group.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/35 p-2 space-y-1.5"
                >
                  <div className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300">
                    {group.title}
                  </div>
                  <div className="space-y-1">
                    {group.entries.map((entry, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900/90 px-2 py-1.5 space-y-0.5"
                      >
                        <div className="font-mono text-[10px] font-semibold text-slate-800 dark:text-slate-100">
                          {entry.syntax}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {entry.description}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTitle(entry.example);
                            setCatalogOpen(false);
                            window.setTimeout(() => titleInputRef.current?.focus(), 30);
                          }}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
                        >
                          <Zap className="w-2.5 h-2.5 shrink-0" />
                          <span>Coba: &ldquo;{entry.example}&rdquo;</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
