import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Hash,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_QUICK_PRESETS,
  type CategoryGroup,
  type QuickPresetItem,
  type QuickPresetKind,
} from '../types/taskflow';
import {
  getQuickPresetSuggestions,
  validateQuickPresetTrigger,
} from '../lib/quickParse';
import { uid } from '../lib/utils';

interface QuickPresetModalProps {
  open: boolean;
  presets: QuickPresetItem[];
  categories: CategoryGroup[];
  knownTags: string[];
  onClose: () => void;
  onSavePresets: (nextPresets: QuickPresetItem[]) => void;
  zIndex?: number;
}

export function getPresetKindMeta(kind: QuickPresetKind) {
  switch (kind) {
    case 'deadline':
      return {
        label: 'Deadline',
        icon: CalendarClock,
        badgeClass:
          'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800',
      };
    case 'reminder':
      return {
        label: 'Pengingat',
        icon: BellRing,
        badgeClass:
          'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800',
      };
    case 'priority':
      return {
        label: 'Prioritas',
        icon: Flame,
        badgeClass:
          'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800',
      };
    case 'category':
      return {
        label: 'Kategori',
        icon: Tag,
        badgeClass:
          'text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/50 border-violet-200 dark:border-violet-800',
      };
    case 'recurrence':
      return {
        label: 'Pengulangan',
        icon: Repeat,
        badgeClass:
          'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800',
      };
    case 'tag':
      return {
        label: 'Hashtag',
        icon: Hash,
        badgeClass:
          'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800',
      };
  }
}

export const KIND_GROUP_ORDER: QuickPresetKind[] = [
  'deadline',
  'reminder',
  'priority',
  'recurrence',
  'category',
  'tag',
];

export function sortPresetsByKindGroup(items: QuickPresetItem[]): QuickPresetItem[] {
  const rankMap: Record<QuickPresetKind, number> = {
    deadline: 0,
    reminder: 1,
    priority: 2,
    recurrence: 3,
    category: 4,
    tag: 5,
  };
  return [...items]
    .sort((a, b) => {
      const ra = rankMap[a.kind] ?? 99;
      const rb = rankMap[b.kind] ?? 99;
      if (ra !== rb) return ra - rb;
      return (a.order ?? 0) - (b.order ?? 0);
    })
    .map((it, idx) => ({ ...it, order: idx }));
}

export const QuickPresetModal: React.FC<QuickPresetModalProps> = ({
  open,
  presets,
  categories,
  knownTags,
  onClose,
  onSavePresets,
  zIndex,
}) => {
  const [draft, setDraft] = useState<QuickPresetItem[]>(() =>
    sortPresetsByKindGroup(presets)
  );
  const [label, setLabel] = useState('');
  const [trigger, setTrigger] = useState('');
  const [kind, setKind] = useState<QuickPresetKind>('deadline');
  const [suggestionGroup, setSuggestionGroup] = useState<string>('Semua');

  React.useEffect(() => {
    if (open) {
      setDraft(sortPresetsByKindGroup(presets));
      setLabel('');
      setTrigger('');
      setKind('deadline');
      setSuggestionGroup('Semua');
    }
  }, [open, presets]);

  const suggestions = useMemo(
    () => getQuickPresetSuggestions(categories, knownTags),
    [categories, knownTags]
  );

  const suggestionGroups = useMemo(
    () => ['Semua', ...Array.from(new Set(suggestions.map((s) => s.group)))],
    [suggestions]
  );

  const visibleSuggestions = useMemo(
    () =>
      suggestionGroup === 'Semua'
        ? suggestions
        : suggestions.filter((s) => s.group === suggestionGroup),
    [suggestions, suggestionGroup]
  );

  const validation = useMemo(
    () => validateQuickPresetTrigger(trigger, kind, categories, knownTags),
    [trigger, kind, categories, knownTags]
  );

  const groupedDraft = useMemo(() => {
    return KIND_GROUP_ORDER.map((k) => ({
      kind: k,
      meta: getPresetKindMeta(k),
      items: draft.filter((d) => d.kind === k),
    })).filter((g) => g.items.length > 0);
  }, [draft]);

  if (!open) return null;

  const normalizeOrders = (items: QuickPresetItem[]): QuickPresetItem[] =>
    sortPresetsByKindGroup(items);

  const handleAddPreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.valid) return;
    const cleanLabel = label.trim() || validation.normalizedTrigger;
    const newItem: QuickPresetItem = {
      id: uid('qp'),
      label: cleanLabel.slice(0, 40),
      trigger: validation.normalizedTrigger.slice(0, 80),
      kind: validation.detectedKind,
      enabled: true,
      order: draft.length,
      system: false,
    };
    setDraft((prev) => normalizeOrders([...prev, newItem]));
    setLabel('');
    setTrigger('');
  };

  const handleMoveWithinGroup = (id: string, delta: -1 | 1) => {
    const targetItem = draft.find((d) => d.id === id);
    if (!targetItem) return;
    const sameKind = draft.filter((d) => d.kind === targetItem.kind);
    const localIdx = sameKind.findIndex((d) => d.id === id);
    const nextLocalIdx = localIdx + delta;
    if (nextLocalIdx < 0 || nextLocalIdx >= sameKind.length) return;

    const reorderedGroup = [...sameKind];
    const [moved] = reorderedGroup.splice(localIdx, 1);
    reorderedGroup.splice(nextLocalIdx, 0, moved);

    const nextAll: QuickPresetItem[] = [];
    for (const k of KIND_GROUP_ORDER) {
      if (k === targetItem.kind) {
        nextAll.push(...reorderedGroup);
      } else {
        nextAll.push(...draft.filter((d) => d.kind === k));
      }
    }
    setDraft(nextAll.map((it, idx) => ({ ...it, order: idx })));
  };

  const handleToggleEnabled = (id: string) => {
    setDraft((prev) =>
      prev.map((it) => (it.id === id ? { ...it, enabled: !it.enabled } : it))
    );
  };

  const handleToggleScheduleKind = (id: string) => {
    setDraft((prev) =>
      normalizeOrders(
        prev.map((it) => {
          if (it.id !== id) return it;
          if (it.kind === 'deadline') {
            const nextTrig = /^ingatkan\s+/i.test(it.trigger)
              ? it.trigger
              : `ingatkan ${it.trigger.replace(/^(tanpa deadline|tanpa batas)$/i, 'hari ini 09:00')}`;
            return { ...it, kind: 'reminder', trigger: nextTrig };
          }
          if (it.kind === 'reminder') {
            const nextTrig = it.trigger.replace(/^(ingatkan|ingatin|reminder|pengingat|remind)\s+/i, '');
            return { ...it, kind: 'deadline', trigger: nextTrig || 'hari ini' };
          }
          return it;
        })
      )
    );
  };

  const handleDelete = (id: string) => {
    setDraft((prev) => normalizeOrders(prev.filter((it) => it.id !== id)));
  };

  const handleApplySuggestion = (s: (typeof suggestions)[number]) => {
    setLabel(s.label);
    setTrigger(s.trigger);
    setKind(s.kind);
  };

  const handleSaveAndClose = () => {
    onSavePresets(normalizeOrders(draft).slice(0, 40));
    onClose();
  };

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Atur Tombol Catat Cepat (Kustom)
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih, urutkan, dan bedakan tombol <strong>Deadline</strong> (<CalendarClock className="w-3 h-3 inline text-indigo-500" />) vs <strong>Pengingat tanpa deadline</strong> (<BellRing className="w-3 h-3 inline text-teal-500" />).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Add New Preset Form */}
          <form
            onSubmit={handleAddPreset}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 space-y-3"
          >
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Tambah Tombol Cepat Baru
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Jenis Tombol
                </label>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as QuickPresetKind)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="deadline">Deadline (Batas Waktu)</option>
                  <option value="reminder">Pengingat (Tanpa Deadline)</option>
                  <option value="priority">Prioritas</option>
                  <option value="recurrence">Pengulangan</option>
                  <option value="category">Kategori / Subkategori</option>
                  <option value="tag">Hashtag (#tag)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Label di Tombol
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Misal: Kamis Depan"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Kata Kunci Pemicu *
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={trigger}
                  onChange={(e) => setTrigger(e.target.value)}
                  placeholder={
                    kind === 'reminder'
                      ? 'mis. kamis depan 09:00'
                      : kind === 'tag'
                      ? 'mis. #pergi'
                      : 'mis. kamis depan'
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Live Trigger Validation Feedback */}
            {trigger.trim() && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2 ${
                  validation.valid
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                }`}
              >
                {validation.valid ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                )}
                <div className="min-w-0 flex-1">{validation.reason}</div>
              </div>
            )}

            {/* Suggestions Picker */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  Saran Parameter yang Dipahami Sistem (Klik untuk isi):
                </span>
                <div className="flex flex-wrap items-center gap-1 max-w-full">
                  {suggestionGroups.map((grp) => (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setSuggestionGroup(grp)}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-semibold whitespace-nowrap border cursor-pointer ${
                        suggestionGroup === grp
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {grp}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                {visibleSuggestions.map((s, idx) => {
                  const meta = getPresetKindMeta(s.kind);
                  const Icon = meta.icon;
                  return (
                    <button
                      key={`${s.trigger}_${idx}`}
                      type="button"
                      onClick={() => handleApplySuggestion(s)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer hover:opacity-85 ${meta.badgeClass}`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!validation.valid || draft.length >= 40}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Tombol ke Daftar
              </button>
            </div>
          </form>

          {/* Active Order & Customization List (Grouped by Type) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Susunan Tombol Cepat ({draft.filter((d) => d.enabled).length} aktif / {draft.length} total)
                </h3>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Tombol dikelompokkan otomatis sesuai tipe yang sama.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft(sortPresetsByKindGroup(JSON.parse(JSON.stringify(DEFAULT_QUICK_PRESETS))))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Bawaan
              </button>
            </div>

            <div className="space-y-3">
              {groupedDraft.map((group) => {
                const GroupIcon = group.meta.icon;
                return (
                  <div
                    key={group.kind}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-bold ${group.meta.badgeClass}`}
                      >
                        <GroupIcon className="w-3.5 h-3.5" />
                        <span>Grup {group.meta.label}</span>
                      </span>
                      <span className="text-[10.5px] font-semibold text-slate-400 tabular-nums">
                        {group.items.filter((i) => i.enabled).length}/{group.items.length} aktif
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {group.items.map((item, localIdx) => {
                        const meta = group.meta;
                        const Icon = meta.icon;
                        const canToggleScheduleMode =
                          item.kind === 'deadline' || item.kind === 'reminder';

                        return (
                          <div
                            key={item.id}
                            className={`rounded-xl border p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                              item.enabled
                                ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                                : 'border-dashed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 opacity-65'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {item.label}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                  {item.trigger}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-1 shrink-0 pt-2 sm:pt-0 border-t border-slate-100 dark:border-slate-800 sm:border-t-0">
                              {canToggleScheduleMode && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleScheduleKind(item.id)}
                                  title="Ubah mode antara Deadline dan Pengingat tanpa deadline"
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap min-h-[34px]"
                                >
                                  {item.kind === 'deadline' ? '→ Pengingat' : '→ Deadline'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleMoveWithinGroup(item.id, -1)}
                                disabled={localIdx === 0}
                                aria-label="Naikkan urutan"
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 cursor-pointer text-slate-600 dark:text-slate-300 min-w-[34px] min-h-[34px] flex items-center justify-center"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveWithinGroup(item.id, 1)}
                                disabled={localIdx === group.items.length - 1}
                                aria-label="Turunkan urutan"
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-35 cursor-pointer text-slate-600 dark:text-slate-300 min-w-[34px] min-h-[34px] flex items-center justify-center"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleEnabled(item.id)}
                                aria-label={item.enabled ? 'Sembunyikan tombol' : 'Tampilkan tombol'}
                                className={`p-1.5 rounded-lg border cursor-pointer min-w-[34px] min-h-[34px] flex items-center justify-center ${
                                  item.enabled
                                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-400'
                                }`}
                              >
                                {item.enabled ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                aria-label="Hapus tombol"
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer min-w-[34px] min-h-[34px] flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[38px]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSaveAndClose}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[38px]"
          >
            Simpan Susunan
          </button>
        </div>
      </div>
    </div>
  );
};
