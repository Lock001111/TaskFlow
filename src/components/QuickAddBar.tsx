import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock,
  Hash,
  Info,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_QUICK_PRESETS,
  type CategoryGroup,
  type CustomIntervalUnit,
  type Priority,
  type QuickPresetItem,
  type RecurrenceType,
} from '../types/taskflow';
import { parseQuickTaskInput, QUICK_PARSE_CATALOG } from '../lib/quickParse';
import { isCapacitorNativeRuntime } from '../lib/notifications';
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
  KIND_GROUP_ORDER,
  getPresetKindMeta,
  sortPresetsByKindGroup,
} from './QuickPresetModal';

export interface QuickAddSubmitPayload {
  id?: string;
  title: string;
  description: string;
  category: string;
  subcategory: string;
  priority: Priority;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  hasReminder: boolean;
  reminderDate: string | null;
  reminderTime: string | null;
  recurrence: RecurrenceType;
  customIntervalValue?: number;
  customIntervalUnit?: CustomIntervalUnit;
  tags: string[];
  needsDetails: boolean;
  skipCloudCreate?: boolean;
}

interface QuickAddBarProps {
  variant?: 'inline' | 'sheet';
  open?: boolean;
  onClose?: () => void;
  initialText?: string;
  initialDescription?: string;
  defaultDatePreset?: 'today' | 'tomorrow' | 'none';
  categories: CategoryGroup[];
  knownTags?: string[];
  quickPresets?: QuickPresetItem[];
  defaultTimeConfig?: QuickAddDefaultTimeConfig | null;
  onQuickCreate: (payload: QuickAddSubmitPayload) => void;
  onOpenFullModal: (prefill: QuickAddSubmitPayload) => void;
  onOpenPresetModal?: () => void;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
  zIndex?: number;
}

export const QuickAddBar: React.FC<QuickAddBarProps> = ({
  variant = 'inline',
  open = true,
  onClose,
  initialText = '',
  initialDescription = '',
  defaultDatePreset = 'none',
  categories,
  knownTags = [],
  quickPresets,
  defaultTimeConfig,
  onQuickCreate,
  onOpenFullModal,
  onOpenPresetModal,
  registerInlineCancel,
  zIndex,
}) => {
  const [rawInput, setRawInput] = useState(initialText);
  const [extraDesc, setExtraDesc] = useState(initialDescription);
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [manualTime, setManualTime] = useState<string | null>(null);
  const [manualCategory, setManualCategory] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(variant === 'sheet');
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [panelDismissed, setPanelDismissed] = useState(false);
  const [showAllPresets, setShowAllPresets] = useState(false);
  const [showAllQuickCats, setShowAllQuickCats] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const showDesktopCatalogButton = !isCapacitorNativeRuntime();

  const showQuickPanel =
    variant === 'sheet' || (!panelDismissed && (Boolean(rawInput.trim()) || expanded || isInputFocused));

  useEffect(() => {
    if (!registerInlineCancel || !catalogOpen) return;
    return registerInlineCancel('quick-parse-catalog', () => {
      setCatalogOpen(false);
    });
  }, [registerInlineCancel, catalogOpen]);

  useEffect(() => {
    if (!registerInlineCancel || variant !== 'inline' || !showQuickPanel) return;
    return registerInlineCancel('inline-quick-add', () => {
      setExpanded(false);
      setIsInputFocused(false);
      setPanelDismissed(true);
      setShowAllPresets(false);
      setShowAllQuickCats(false);
      inputRef.current?.blur();
    });
  }, [registerInlineCancel, variant, showQuickPanel]);

  useEffect(() => {
    if (variant !== 'inline') return;
    if (initialText) setRawInput(initialText);
  }, [variant, initialText]);

  useEffect(() => {
    if (variant !== 'inline') return;
    if (initialDescription) setExtraDesc(initialDescription);
  }, [variant, initialDescription]);

  useEffect(() => {
    if (variant !== 'sheet') return;
    if (open) {
      setRawInput(initialText || '');
      setExtraDesc(initialDescription || '');
      setSelectedPresetIds([]);
      setManualTime(null);
      setManualCategory(null);
      setShowAllPresets(false);
      setShowAllQuickCats(false);
      setPanelDismissed(false);
      setExpanded(true);
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      setRawInput('');
      setExtraDesc('');
      setSelectedPresetIds([]);
      setManualTime(null);
      setManualCategory(null);
      setShowAllPresets(false);
      setShowAllQuickCats(false);
      setIsInputFocused(false);
    }
  }, [variant, open, initialText, initialDescription]);

  const activePresets = useMemo(() => {
    const base = quickPresets && quickPresets.length > 0 ? quickPresets : DEFAULT_QUICK_PRESETS;
    return sortPresetsByKindGroup(base.filter((p) => p.enabled));
  }, [quickPresets]);

  const groupedActivePresets = useMemo(
    () =>
      KIND_GROUP_ORDER.map((k) => ({
        kind: k,
        meta: getPresetKindMeta(k),
        items: activePresets.filter((p) => p.kind === k),
      })).filter((g) => g.items.length > 0),
    [activePresets]
  );

  const parsed = useMemo(
    () => parseQuickTaskInput(rawInput, categories, knownTags, defaultTimeConfig),
    [rawInput, categories, knownTags, defaultTimeConfig]
  );

  const selectedPresets = useMemo(
    () => activePresets.filter((p) => selectedPresetIds.includes(p.id)),
    [activePresets, selectedPresetIds]
  );

  const resolved = useMemo<QuickAddSubmitPayload>(() => {
    const defaultResolvedDt = resolveQuickAddDefaultDateTime(defaultTimeConfig);
    const todayStr = defaultResolvedDt.date || toDateStr(new Date());
    const tomorrowStr = toDateStr(addDays(new Date(), 1));

    let hasDeadline = parsed.hasDeadline;
    let dueDate = parsed.dueDate;
    let dueTime = parsed.dueTime;
    let hasReminder = parsed.hasReminder;
    let reminderDate = parsed.reminderDate;
    let reminderTime = parsed.reminderTime;
    let priority: Priority = parsed.priority || 'medium';
    let category: string | null = parsed.category;
    let subcategory = parsed.subcategory || '';
    let recurrence: RecurrenceType = parsed.recurrence || 'none';
    let customIntervalValue = parsed.customIntervalValue || 1;
    let customIntervalUnit: CustomIntervalUnit = parsed.customIntervalUnit || 'days';
    const tagBag: string[] = [...parsed.tags];
    let hasExplicitScheduleFromPreset = false;

    for (const preset of selectedPresets) {
      const p = parseQuickTaskInput(preset.trigger, categories, knownTags, defaultTimeConfig);
      if (preset.kind === 'reminder' || p.explicitSchedule === 'reminder') {
        hasExplicitScheduleFromPreset = true;
        hasDeadline = false;
        dueDate = null;
        dueTime = null;
        hasReminder = true;
        reminderDate = p.reminderDate || todayStr;
        reminderTime = p.reminderTime || defaultResolvedDt.time;
      } else if (preset.kind === 'deadline' || p.explicitSchedule === 'deadline' || p.explicitSchedule === 'none') {
        hasExplicitScheduleFromPreset = true;
        if (p.explicitSchedule === 'none') {
          hasDeadline = false;
          dueDate = null;
          dueTime = null;
          hasReminder = false;
          reminderDate = null;
          reminderTime = null;
        } else {
          hasReminder = false;
          reminderDate = null;
          reminderTime = null;
          hasDeadline = true;
          dueDate = p.dueDate || todayStr;
          dueTime = p.dueTime || dueTime || defaultResolvedDt.time;
        }
      }
      if (p.priority) priority = p.priority;
      if (p.recurrence) {
        recurrence = p.recurrence;
        customIntervalValue = p.customIntervalValue || 1;
        customIntervalUnit = p.customIntervalUnit || 'days';
      }
      if (p.category) {
        category = p.category;
        subcategory = p.subcategory || '';
      }
      if (p.tags.length > 0) tagBag.push(...p.tags);
    }

    // Fallback defaultDatePreset ONLY if user did not specify date/reminder in text or preset
    if (!hasExplicitScheduleFromPreset && parsed.explicitSchedule === 'unspecified') {
      if (defaultDatePreset === 'today') {
        hasDeadline = true;
        dueDate = todayStr;
        dueTime = manualTime || defaultResolvedDt.time;
      } else if (defaultDatePreset === 'tomorrow') {
        hasDeadline = true;
        dueDate = tomorrowStr;
        dueTime = manualTime || defaultResolvedDt.time;
      } else {
        hasDeadline = false;
        dueDate = null;
        dueTime = null;
      }
    }

    if (manualTime) {
      if (hasDeadline) dueTime = manualTime;
      else if (hasReminder) reminderTime = manualTime;
      else {
        hasDeadline = true;
        dueDate = todayStr;
        dueTime = manualTime;
      }
    }

    const finalCat = manualCategory || category || categories[0]?.name || 'Umum';
    const finalSub = manualCategory ? '' : subcategory;
    const catObj = categories.find((c) => c.name === finalCat);
    if (catObj?.tags?.length) {
      tagBag.push(...catObj.tags);
    }

    return {
      title: parsed.title,
      description: extraDesc.trim(),
      category: finalCat,
      subcategory: finalSub,
      priority,
      hasDeadline,
      dueDate: hasDeadline ? dueDate : null,
      dueTime: hasDeadline ? dueTime || defaultResolvedDt.time : null,
      hasReminder: !hasDeadline && hasReminder,
      reminderDate: !hasDeadline && hasReminder ? reminderDate : null,
      reminderTime: !hasDeadline && hasReminder ? reminderTime || defaultResolvedDt.time : null,
      recurrence: hasDeadline || hasReminder ? recurrence : 'none',
      customIntervalValue,
      customIntervalUnit,
      tags: sanitizeTagList(tagBag),
      needsDetails: !extraDesc.trim(),
    };
  }, [parsed, selectedPresets, manualTime, manualCategory, extraDesc, categories, knownTags, defaultDatePreset, defaultTimeConfig]);

  const togglePreset = (preset: QuickPresetItem) => {
    setSelectedPresetIds((prev) => {
      if (prev.includes(preset.id)) {
        return prev.filter((id) => id !== preset.id);
      }
      // Single-select within schedule ('deadline' | 'reminder'), 'priority', 'category', 'recurrence'
      const isSchedule = preset.kind === 'deadline' || preset.kind === 'reminder';
      const filtered = prev.filter((existingId) => {
        const existing = activePresets.find((a) => a.id === existingId);
        if (!existing) return false;
        if (isSchedule && (existing.kind === 'deadline' || existing.kind === 'reminder')) {
          return false;
        }
        if (preset.kind !== 'tag' && existing.kind === preset.kind) {
          return false;
        }
        return true;
      });
      return [...filtered, preset.id];
    });
  };

  const resetForm = () => {
    setRawInput('');
    setExtraDesc('');
    setSelectedPresetIds([]);
    setManualTime(null);
    setManualCategory(null);
    if (variant === 'inline') {
      setExpanded(false);
      setIsInputFocused(false);
      setPanelDismissed(false);
      setShowAllPresets(false);
      setShowAllQuickCats(false);
      inputRef.current?.blur();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolved.title.trim()) return;
    onQuickCreate(resolved);
    resetForm();
    if (variant === 'sheet' && onClose) {
      onClose();
    }
  };

  const handleOpenDetail = () => {
    onOpenFullModal({
      ...resolved,
      needsDetails: false,
    });
    resetForm();
    if (variant === 'sheet' && onClose) {
      onClose();
    }
  };

  if (variant === 'sheet' && !open) return null;

  const prioMeta = getPriorityMeta(resolved.priority);

  const formInner = (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Zap className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={rawInput}
            onFocus={() => {
              setPanelDismissed(false);
              setIsInputFocused(true);
              setExpanded(true);
            }}
            onBlur={() => setIsInputFocused(false)}
            onChange={(e) => {
              setPanelDismissed(false);
              setRawInput(e.target.value);
            }}
            placeholder='Ketik cepat: "Rapat besok 10:00 #Kerja !tinggi"'
            className={`w-full pl-9 ${
              showDesktopCatalogButton ? 'pr-3 md:pr-9' : 'pr-3'
            } py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500`}
          />
          {showDesktopCatalogButton && (
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              title="Katalog Kata Kunci Parsing Catat Cepat"
              aria-label="Katalog Kata Kunci Parsing Catat Cepat"
              className="hidden md:inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
            >
              <Info className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={!rawInput.trim()}
          className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors min-h-[42px]"
        >
          <span className="hidden sm:inline">Simpan Cepat</span>
          <span className="sm:hidden">Simpan</span>
        </button>
        <button
          type="button"
          onClick={handleOpenDetail}
          title="Lanjutkan ke form detail lengkap"
          aria-label="Lanjutkan ke form detail lengkap"
          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0 cursor-pointer min-h-[42px] min-w-[42px] flex items-center justify-center"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Live Smart-Parse Preview + Structured Quick Controls */}
      {showQuickPanel && (
        <div className="space-y-3 pt-1">
          {(rawInput.trim() ||
            selectedPresetIds.length > 0 ||
            manualTime ||
            manualCategory) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 rounded-xl px-3 py-2">
              <span className="inline-flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                <Sparkles className="w-3 h-3" />
                Hasil:
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                “{resolved.title || 'Tugas Baru'}”
              </span>
              <span className="text-slate-400">·</span>
              {resolved.hasDeadline && resolved.dueDate ? (
                <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-semibold tabular-nums">
                  <CalendarClock className="w-3 h-3 shrink-0" />
                  Deadline: {formatDisplayDate(resolved.dueDate, resolved.dueTime)}
                </span>
              ) : resolved.hasReminder && resolved.reminderDate ? (
                <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 font-semibold tabular-nums">
                  <BellRing className="w-3 h-3 shrink-0" />
                  Reminder: {formatDisplayDate(resolved.reminderDate, resolved.reminderTime)}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">Tanpa Deadline</span>
              )}
              <span className="text-slate-400">·</span>
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                {resolved.category}
                {resolved.subcategory ? ` / ${resolved.subcategory}` : ''}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${prioMeta.badgeClass}`}
              >
                {prioMeta.label}
              </span>
              {resolved.recurrence !== 'none' && (
                <span className="text-[10.5px] font-semibold text-sky-700 dark:text-sky-300">
                  ·{' '}
                  {getRecurrenceLabel(
                    resolved.recurrence,
                    resolved.customIntervalValue,
                    resolved.customIntervalUnit
                  )}
                </span>
              )}
              {resolved.tags.map((tg) => (
                <span
                  key={tg}
                  className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  <Hash className="w-2.5 h-2.5" />
                  {tg}
                </span>
              ))}
            </div>
          )}

          {/* Section 1: Grouped Tombol Cepat */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tombol Cepat
              </span>
              <div className="flex items-center gap-1.5">
                {variant === 'inline' && activePresets.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllPresets((v) => !v)}
                    className="sm:hidden inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
                  >
                    {showAllPresets ? (
                      <>
                        <span>Ringkas</span>
                        <ChevronUp className="w-3 h-3" />
                      </>
                    ) : (
                      <>
                        <span>+{activePresets.length - 4} Lainnya</span>
                        <ChevronDown className="w-3 h-3" />
                      </>
                    )}
                  </button>
                )}
                {onOpenPresetModal && (
                  <button
                    type="button"
                    onClick={onOpenPresetModal}
                    title="Atur susunan & kustom tombol catat cepat"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-indigo-400 cursor-pointer whitespace-nowrap"
                  >
                    <Settings2 className="w-3 h-3" />
                    <span>Atur</span>
                  </button>
                )}
              </div>
            </div>

            {variant === 'sheet' ? (
              <div className="space-y-2.5">
                {groupedActivePresets.map((grp) => (
                  <div key={grp.kind} className="space-y-1.5">
                    <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wide">
                      {grp.meta.label}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {grp.items.map((preset) => {
                        const active = selectedPresetIds.includes(preset.id);
                        const Icon = grp.meta.icon;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => togglePreset(preset)}
                            title={`${grp.meta.label}: ${preset.trigger}`}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                              active
                                ? preset.kind === 'reminder'
                                  ? 'bg-teal-600 border-teal-600 text-white'
                                  : preset.kind === 'priority'
                                  ? 'bg-amber-600 border-amber-600 text-white'
                                  : 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                            }`}
                          >
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                active
                                  ? 'text-white'
                                  : preset.kind === 'reminder'
                                  ? 'text-teal-600 dark:text-teal-400'
                                  : preset.kind === 'deadline'
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : preset.kind === 'priority'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : preset.kind === 'tag'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {activePresets.map((preset, idx) => {
                  const active = selectedPresetIds.includes(preset.id);
                  const meta = getPresetKindMeta(preset.kind);
                  const Icon = meta.icon;
                  const visibleOnMobile = showAllPresets || idx < 4 || active;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => togglePreset(preset)}
                      title={`${meta.label}: ${preset.trigger}`}
                      className={`${
                        visibleOnMobile ? 'inline-flex' : 'hidden sm:inline-flex'
                      } items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[32px] ${
                        active
                          ? preset.kind === 'reminder'
                            ? 'bg-teal-600 border-teal-600 text-white'
                            : preset.kind === 'priority'
                            ? 'bg-amber-600 border-amber-600 text-white'
                            : 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <Icon
                        className={`w-3 h-3 shrink-0 ${
                          active
                            ? 'text-white'
                            : preset.kind === 'reminder'
                            ? 'text-teal-600 dark:text-teal-400'
                            : preset.kind === 'deadline'
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : preset.kind === 'priority'
                            ? 'text-amber-600 dark:text-amber-400'
                            : preset.kind === 'tag'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Jam Cepat & Kategori separated cleanly */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Jam Cepat
                </span>
                {manualTime && (
                  <button
                    type="button"
                    onClick={() => setManualTime(null)}
                    className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Reset Jam
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['09:00', '13:00', '19:00'].map((tm) => {
                  const active = manualTime === tm;
                  return (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => setManualTime(active ? null : tm)}
                      className={`px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-semibold border tabular-nums cursor-pointer shrink-0 min-h-[32px] ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {tm}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Tag className="w-3 h-3" />
                  Kategori
                </span>
                {categories.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllQuickCats((v) => !v)}
                    className="sm:hidden text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer"
                  >
                    {showAllQuickCats ? 'Ringkas' : `+${Math.min(categories.length, 6) - 3} Lainnya`}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {categories.slice(0, 6).map((c, idx) => {
                  const active = (manualCategory || parsed.category) === c.name;
                  const visibleOnMobile =
                    variant === 'sheet' || showAllQuickCats || idx < 3 || active;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setManualCategory(manualCategory === c.name ? null : c.name)}
                      className={`${
                        visibleOnMobile ? 'inline-flex' : 'hidden sm:inline-flex'
                      } items-center gap-1.5 px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 min-h-[32px] ${
                        active
                          ? 'bg-slate-900 dark:bg-indigo-600 border-slate-900 dark:border-indigo-600 text-white'
                          : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: c.color }}
                      />
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {variant === 'sheet' && (
            <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <label className="block text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Catatan Tambahan (Opsional)
              </label>
              <textarea
                rows={2}
                value={extraDesc}
                onChange={(e) => setExtraDesc(e.target.value)}
                placeholder="Tulis catatan atau tautan tambahan..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}
        </div>
      )}
    </form>
  );

  const catalogModal = catalogOpen ? (
    <div
      style={zIndex ? { zIndex: zIndex + 5 } : undefined}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => setCatalogOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[82vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50/80 dark:bg-slate-950/60">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Info className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Katalog Parsing Catat Cepat
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Klik contoh kalimat untuk langsung mencoba di kolom catat cepat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCatalogOpen(false)}
            aria-label="Tutup Katalog"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3">
          {QUICK_PARSE_CATALOG.map((group) => (
            <div
              key={group.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/35 p-3 space-y-2"
            >
              <div>
                <h4 className="text-xs font-extrabold text-indigo-700 dark:text-indigo-300">
                  {group.title}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                  {group.subtitle}
                </p>
              </div>
              <div className="space-y-1.5">
                {group.entries.map((entry, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900/85 p-2 space-y-1"
                  >
                    <div className="font-mono text-[10.5px] font-semibold text-slate-800 dark:text-slate-100 break-words">
                      {entry.syntax}
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
                      {entry.description}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPanelDismissed(false);
                        setExpanded(true);
                        setRawInput(entry.example);
                        setCatalogOpen(false);
                        window.setTimeout(() => inputRef.current?.focus(), 40);
                      }}
                      title="Coba contoh ini di kolom catat cepat"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/40 text-[10.5px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer transition-colors"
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
  ) : null;

  if (variant === 'sheet') {
    return (
      <>
        <div
          style={zIndex ? { zIndex } : undefined}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && onClose) onClose();
          }}
        >
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-indigo-600" />
                  Catat Tugas Cepat
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ketik alami pakai waktu, nama kategori/subkategori (dengan atau tanpa <code className="font-mono">#</code>),{' '}
                  <code className="font-mono">#hashtag</code>, atau <code className="font-mono">!tinggi</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {formInner}
          </div>
        </div>
        {catalogModal}
      </>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 shadow-xs">
        {formInner}
      </div>
      {catalogModal}
    </>
  );
};
