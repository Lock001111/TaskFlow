import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Clock,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import type { CategoryGroup, Priority } from '../types/taskflow';
import { parseQuickTaskInput } from '../lib/quickParse';
import { addDays, formatDisplayDate, getPriorityMeta, toDateStr } from '../lib/utils';

export interface QuickAddSubmitPayload {
  title: string;
  description: string;
  category: string;
  subcategory: string;
  priority: Priority;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  needsDetails: boolean;
}

interface QuickAddBarProps {
  variant?: 'inline' | 'sheet';
  open?: boolean;
  onClose?: () => void;
  initialText?: string;
  initialDescription?: string;
  defaultDatePreset?: 'today' | 'tomorrow' | 'none';
  categories: CategoryGroup[];
  onQuickCreate: (payload: QuickAddSubmitPayload) => void;
  onOpenFullModal: (prefill: QuickAddSubmitPayload) => void;
}

type DatePreset = 'auto' | 'today' | 'tomorrow' | 'next_monday' | 'none';

function getNextMondayStr(): string {
  const now = new Date();
  const diff = (1 - now.getDay() + 7) % 7 || 7;
  return toDateStr(addDays(now, diff));
}

export const QuickAddBar: React.FC<QuickAddBarProps> = ({
  variant = 'inline',
  open = true,
  onClose,
  initialText = '',
  initialDescription = '',
  defaultDatePreset = 'today',
  categories,
  onQuickCreate,
  onOpenFullModal,
}) => {
  const [rawInput, setRawInput] = useState(initialText);
  const [extraDesc, setExtraDesc] = useState(initialDescription);
  const [datePreset, setDatePreset] = useState<DatePreset>('auto');
  const [manualTime, setManualTime] = useState<string | null>(null);
  const [manualPriority, setManualPriority] = useState<Priority | null>(null);
  const [manualCategory, setManualCategory] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(variant === 'sheet');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialText) setRawInput(initialText);
  }, [initialText]);

  useEffect(() => {
    if (initialDescription) setExtraDesc(initialDescription);
  }, [initialDescription]);

  useEffect(() => {
    if (variant === 'sheet' && open) {
      setExpanded(true);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [variant, open]);

  const parsed = useMemo(
    () => parseQuickTaskInput(rawInput, categories),
    [rawInput, categories]
  );

  const resolved = useMemo<QuickAddSubmitPayload>(() => {
    const todayStr = toDateStr(new Date());
    const tomorrowStr = toDateStr(addDays(new Date(), 1));

    let hasDeadline = parsed.hasDeadline;
    let dueDate = parsed.dueDate;

    if (datePreset === 'today') {
      hasDeadline = true;
      dueDate = todayStr;
    } else if (datePreset === 'tomorrow') {
      hasDeadline = true;
      dueDate = tomorrowStr;
    } else if (datePreset === 'next_monday') {
      hasDeadline = true;
      dueDate = getNextMondayStr();
    } else if (datePreset === 'none') {
      hasDeadline = false;
      dueDate = null;
    } else {
      // 'auto': prefer parsed date; otherwise fall back to defaultDatePreset
      if (hasDeadline && !dueDate) {
        if (defaultDatePreset === 'none') {
          hasDeadline = false;
          dueDate = null;
        } else if (defaultDatePreset === 'tomorrow') {
          hasDeadline = true;
          dueDate = tomorrowStr;
        } else {
          hasDeadline = true;
          dueDate = todayStr;
        }
      }
    }

    const dueTime = hasDeadline ? manualTime || parsed.dueTime || '09:00' : null;
    const priority: Priority = manualPriority || parsed.priority || 'medium';
    const category = manualCategory || parsed.category || categories[0]?.name || 'Umum';
    const subcategory = manualCategory ? '' : parsed.subcategory || '';

    return {
      title: parsed.title,
      description: extraDesc.trim(),
      category,
      subcategory,
      priority,
      hasDeadline,
      dueDate,
      dueTime,
      needsDetails: !extraDesc.trim(),
    };
  }, [parsed, datePreset, manualTime, manualPriority, manualCategory, extraDesc, categories, defaultDatePreset]);

  const resetForm = () => {
    setRawInput('');
    setExtraDesc('');
    setDatePreset('auto');
    setManualTime(null);
    setManualPriority(null);
    setManualCategory(null);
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
    <form onSubmit={handleSubmit} className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Zap className="w-4 h-4 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={rawInput}
            onFocus={() => setExpanded(true)}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder='Catat cepat: "Bayar tagihan besok 19:00 #Keuangan !tinggi"'
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>
        <button
          type="submit"
          disabled={!rawInput.trim()}
          className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
        >
          Simpan Cepat
        </button>
        <button
          type="button"
          onClick={handleOpenDetail}
          title="Lanjutkan ke form detail lengkap"
          className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Live Smart-Parse Preview Strip */}
      {(rawInput.trim() || expanded) && (
        <div className="space-y-2 pt-0.5">
          {rawInput.trim() && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/50 rounded-lg px-2.5 py-1.5">
              <span className="inline-flex items-center gap-1 font-bold text-indigo-700 dark:text-indigo-300">
                <Sparkles className="w-3 h-3" />
                Hasil Baca:
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[220px]">
                “{resolved.title}”
              </span>
              <span className="text-slate-400">·</span>
              <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300 tabular-nums">
                <Calendar className="w-3 h-3 text-indigo-500" />
                {resolved.hasDeadline && resolved.dueDate
                  ? formatDisplayDate(resolved.dueDate, resolved.dueTime)
                  : 'Tanpa Deadline'}
              </span>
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
            </div>
          )}

          {/* One-Tap Preset Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 mr-0.5">
              Tanggal:
            </span>
            {(
              [
                { id: 'today', label: 'Hari Ini' },
                { id: 'tomorrow', label: 'Besok' },
                { id: 'next_monday', label: 'Senin Depan' },
                { id: 'none', label: 'Tanpa Batas' },
              ] as { id: DatePreset; label: string }[]
            ).map((chip) => {
              const active = datePreset === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setDatePreset(active ? 'auto' : chip.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}

            {resolved.hasDeadline && (
              <>
                <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 ml-1 mr-0.5 inline-flex items-center gap-0.5">
                  <Clock className="w-3 h-3" />
                  Jam:
                </span>
                {['09:00', '13:00', '19:00'].map((tm) => {
                  const active = manualTime === tm;
                  return (
                    <button
                      key={tm}
                      type="button"
                      onClick={() => setManualTime(active ? null : tm)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border tabular-nums cursor-pointer ${
                        active
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {tm}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 mr-0.5">
              Urgensi:
            </span>
            {(
              [
                { id: 'critical', label: 'Kritis' },
                { id: 'high', label: 'Tinggi' },
                { id: 'medium', label: 'Sedang' },
              ] as { id: Priority; label: string }[]
            ).map((p) => {
              const active = (manualPriority || parsed.priority) === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setManualPriority(manualPriority === p.id ? null : p.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    active
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}

            <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400 ml-1 mr-0.5 inline-flex items-center gap-0.5">
              <Tag className="w-3 h-3" />
              Kategori:
            </span>
            {categories.slice(0, 6).map((c) => {
              const active = (manualCategory || parsed.category) === c.name;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setManualCategory(manualCategory === c.name ? null : c.name)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-indigo-600 border-slate-900 dark:border-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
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

          {variant === 'sheet' && (
            <textarea
              rows={2}
              value={extraDesc}
              onChange={(e) => setExtraDesc(e.target.value)}
              placeholder="Catatan atau tautan tambahan (opsional)..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
            />
          )}
        </div>
      )}
    </form>
  );

  if (variant === 'sheet') {
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
      >
        <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-indigo-600" />
                Catat Tugas Cepat (Mobile & Inbox)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ketik alami pakai kata waktu, <code className="font-mono">#Kategori</code>, atau{' '}
                <code className="font-mono">!tinggi</code>. Bisa dirapikan nanti di PC.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {formInner}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs">
      {formInner}
    </div>
  );
};
