import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  Check,
  Columns3,
  Copy,
  Edit2,
  Filter,
  Hash,
  LayoutList,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_CATEGORY_LEN,
  MAX_QUICK_CAT_FILTERS,
  type CategoryGroup,
  type QuickCategoryFilterItem,
  type RecurrenceType,
  type TaskGroupByMode,
  type TaskViewMode,
} from '../types/taskflow';
import { getCategoryColor, sanitizeId, sortSubcategoriesAlpha, uid } from '../lib/utils';
import { QUICK_FILTER_ICON_OPTIONS, QuickFilterIcon } from '../lib/quickFilterIcons';

export interface ActiveFilterPresetSnapshot {
  category: string;
  subcategory: string;
  status: string;
  priority: string;
  tag: string;
  period: 'all' | RecurrenceType;
  needsDetails: boolean;
  sortBy: string;
  groupBy: TaskGroupByMode;
  viewMode: TaskViewMode;
}

interface QuickCategoryFilterModalProps {
  open: boolean;
  categories: CategoryGroup[];
  filters: QuickCategoryFilterItem[];
  onClose: () => void;
  onSave: (nextFilters: QuickCategoryFilterItem[]) => void;
  zIndex?: number;
  currentActiveFilters?: ActiveFilterPresetSnapshot;
  knownTags?: string[];
}

const COLOR_PALETTE = [
  { name: 'Indigo', hex: '#6366f1' },
  { name: 'Sky', hex: '#0ea5e9' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Rose', hex: '#e11d48' },
  { name: 'Purple', hex: '#8b5cf6' },
  { name: 'Slate', hex: '#64748b' },
];

export const QuickCategoryFilterModal: React.FC<QuickCategoryFilterModalProps> = ({
  open,
  categories,
  filters,
  onClose,
  onSave,
  zIndex,
  currentActiveFilters,
  knownTags = [],
}) => {
  const sortedInitial = useMemo(
    () => [...filters].sort((a, b) => a.order - b.order),
    [filters]
  );

  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [icon, setIcon] = useState<string>('');
  const [category, setCategory] = useState<string>('all');
  const [subcategory, setSubcategory] = useState<string>('all');
  const [status, setStatus] = useState<string>('all');
  const [priority, setPriority] = useState<string>('all');
  const [tag, setTag] = useState<string>('all');
  const [period, setPeriod] = useState<'all' | RecurrenceType>('all');
  const [needsDetails, setNeedsDetails] = useState<'all' | 'needs' | 'ready'>('all');
  const [sortBy, setSortBy] = useState<string>('dueAsc');
  const [groupBy, setGroupBy] = useState<TaskGroupByMode>('category_sub');
  const [viewMode, setViewMode] = useState<TaskViewMode>('list');

  // Subcategories for chosen category
  const activeCatObj = useMemo(
    () => (category && category !== 'all' ? categories.find((c) => c.name === category) : null),
    [categories, category]
  );
  const sortedSubs = useMemo(
    () => (activeCatObj ? sortSubcategoriesAlpha(activeCatObj.subcategories || []) : []),
    [activeCatObj]
  );

  // Reset form to defaults or active screen filters
  const resetForm = () => {
    setEditingId(null);
    setLabel('');
    setColor('#6366f1');
    setIcon('');
    setCategory('all');
    setSubcategory('all');
    setStatus('all');
    setPriority('all');
    setTag('all');
    setPeriod('all');
    setNeedsDetails('all');
    setSortBy('dueAsc');
    setGroupBy('category_sub');
    setViewMode('list');
  };

  const applyActiveFiltersToForm = () => {
    if (!currentActiveFilters) return;
    setCategory(currentActiveFilters.category || 'all');
    setSubcategory(currentActiveFilters.subcategory || 'all');
    setStatus(currentActiveFilters.status || 'all');
    setPriority(currentActiveFilters.priority || 'all');
    setTag(currentActiveFilters.tag || 'all');
    setPeriod(currentActiveFilters.period || 'all');
    setNeedsDetails(currentActiveFilters.needsDetails ? 'needs' : 'all');
    setSortBy(currentActiveFilters.sortBy || 'dueAsc');
    setGroupBy(currentActiveFilters.groupBy || 'category_sub');
    setViewMode(currentActiveFilters.viewMode || 'list');

    // Auto-generate suggested label
    const parts: string[] = [];
    if (currentActiveFilters.category && currentActiveFilters.category !== 'all') {
      parts.push(currentActiveFilters.category);
      if (currentActiveFilters.subcategory && currentActiveFilters.subcategory !== 'all') {
        parts.push(currentActiveFilters.subcategory);
      }
    }
    if (currentActiveFilters.status && currentActiveFilters.status !== 'all' && currentActiveFilters.status !== 'active') {
      const statusMap: Record<string, string> = {
        overdue: 'Terlambat/Terlewat',
        today: 'Hari Ini',
        tomorrow: 'Besok',
        day_after_tomorrow: 'Lusa',
        completed: 'Selesai',
        upcoming: 'Mendatang',
      };
      parts.push(statusMap[currentActiveFilters.status] || currentActiveFilters.status);
    }
    if (currentActiveFilters.priority && currentActiveFilters.priority !== 'all') {
      const prioMap: Record<string, string> = {
        critical: 'Kritis',
        high: 'Tinggi',
        medium: 'Sedang',
        low: 'Rendah',
      };
      parts.push(`Prio ${prioMap[currentActiveFilters.priority] || currentActiveFilters.priority}`);
    }
    if (currentActiveFilters.tag && currentActiveFilters.tag !== 'all') {
      parts.push(currentActiveFilters.tag.startsWith('#') ? currentActiveFilters.tag : `#${currentActiveFilters.tag}`);
    }
    if (currentActiveFilters.needsDetails) {
      parts.push('Input Cepat');
    }

    const suggested = parts.slice(0, 3).join(' · ') || 'Filter Kustom';
    setLabel(suggested);

    // Pick color from category if selected
    if (currentActiveFilters.category && currentActiveFilters.category !== 'all') {
      setColor(getCategoryColor(categories, currentActiveFilters.category));
    }
  };

  useEffect(() => {
    if (!open) {
      resetForm();
    }
  }, [open]);

  if (!open) return null;

  const persistList = (list: QuickCategoryFilterItem[]) => {
    onSave(list.map((item, idx) => ({ ...item, order: idx })));
  };

  const handleStartEdit = (item: QuickCategoryFilterItem) => {
    setEditingId(item.id);
    setLabel(item.label || '');
    setColor(item.color || (item.category ? getCategoryColor(categories, item.category) : '#6366f1'));
    setIcon(item.icon || '');
    setCategory(item.category || 'all');
    setSubcategory(item.subcategory || 'all');
    setStatus(item.status || 'all');
    setPriority(item.priority || 'all');
    setTag(item.tag || 'all');
    setPeriod(item.period || 'all');
    setNeedsDetails(item.needsDetails === true ? 'needs' : item.needsDetails === false ? 'ready' : 'all');
    setSortBy(item.sortBy || 'dueAsc');
    setGroupBy(item.groupBy || 'category_sub');
    setViewMode(item.viewMode || 'list');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (sortedInitial.length >= MAX_QUICK_CAT_FILTERS && !editingId) return;

    let computedLabel = label.trim();
    if (!computedLabel) {
      if (category && category !== 'all') {
        computedLabel = subcategory && subcategory !== 'all' ? `${category} · ${subcategory}` : category;
      } else if (status && status !== 'all') {
        computedLabel = `Status: ${status}`;
      } else if (priority && priority !== 'all') {
        computedLabel = `Prioritas ${priority}`;
      } else if (tag && tag !== 'all') {
        computedLabel = tag;
      } else {
        computedLabel = 'Filter Kustom';
      }
    }

    const itemPayload: QuickCategoryFilterItem = {
      id: editingId || uid('qcf'),
      label: computedLabel.slice(0, 80),
      ...(category && category !== 'all' ? { category } : {}),
      ...(subcategory && subcategory !== 'all' ? { subcategory } : {}),
      ...(status && status !== 'all' ? { status } : {}),
      ...(priority && priority !== 'all' ? { priority } : {}),
      ...(tag && tag !== 'all' ? { tag } : {}),
      ...(period && period !== 'all' ? { period } : {}),
      ...(needsDetails === 'needs'
        ? { needsDetails: true }
        : needsDetails === 'ready'
        ? { needsDetails: false }
        : {}),
      ...(sortBy && sortBy !== 'dueAsc' ? { sortBy } : {}),
      ...(groupBy && groupBy !== 'category_sub' ? { groupBy } : {}),
      ...(viewMode && viewMode !== 'list' ? { viewMode } : {}),
      ...(icon ? { icon } : {}),
      color: color || '#6366f1',
      enabled: true,
      order: editingId
        ? sortedInitial.find((f) => f.id === editingId)?.order ?? sortedInitial.length
        : sortedInitial.length,
    };

    if (editingId) {
      persistList(sortedInitial.map((f) => (f.id === editingId ? itemPayload : f)));
    } else {
      persistList([...sortedInitial, itemPayload]);
    }
    resetForm();
  };

  const handleToggle = (id: string) => {
    persistList(
      sortedInitial.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f))
    );
  };

  const handleDelete = (id: string) => {
    if (editingId === id) resetForm();
    persistList(sortedInitial.filter((f) => f.id !== id));
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sortedInitial.length) return;
    const next = [...sortedInitial];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    persistList(next);
  };

  const handleQuickAddTemplate = (preset: Partial<QuickCategoryFilterItem>) => {
    if (sortedInitial.length >= MAX_QUICK_CAT_FILTERS) return;
    const nextItem: QuickCategoryFilterItem = {
      id: uid('qcf'),
      label: preset.label || 'Filter Kustom',
      category: preset.category,
      subcategory: preset.subcategory,
      status: preset.status,
      priority: preset.priority,
      tag: preset.tag,
      period: preset.period,
      needsDetails: preset.needsDetails,
      sortBy: preset.sortBy,
      groupBy: preset.groupBy,
      viewMode: preset.viewMode,
      ...(preset.icon ? { icon: preset.icon } : {}),
      color: preset.color || (preset.category ? getCategoryColor(categories, preset.category) : '#6366f1'),
      enabled: true,
      order: sortedInitial.length,
    };
    persistList([...sortedInitial, nextItem]);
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
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Preset Tombol Filter Cepat Kustom
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Gabungkan filter kategori, status, prioritas, hashtag, pengelompokan &amp; urutan ke 1 tombol cepat.
              </p>
            </div>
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
          {/* 1-Click Action from Current View */}
          {currentActiveFilters && (
            <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <BookmarkCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>Jadikan Filter yang Sedang Aktif Sebagai Tombol</span>
                </div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300 truncate mt-0.5">
                  Isi otomatis form dengan filter, kategori, status, dan urutan yang saat ini tampil di layar.
                </div>
              </div>
              <button
                type="button"
                onClick={applyActiveFiltersToForm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Salin Filter Aktif</span>
              </button>
            </div>
          )}

          {/* Builder Form */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>{editingId ? 'Edit Preset Tombol Cepat' : 'Buat Tombol Filter Baru'}</span>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            {/* Row 1: Label & Color */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Nama Tombol (Label) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Contoh: Kerja Mendesak, Finansial Hari Ini..."
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Warna Indikator Dot
                </label>
                <div className="flex items-center gap-1.5 py-1">
                  {COLOR_PALETTE.map((cp) => (
                    <button
                      key={cp.hex}
                      type="button"
                      title={cp.name}
                      onClick={() => setColor(cp.hex)}
                      className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                        color === cp.hex
                          ? 'border-slate-900 dark:border-white scale-110 shadow-xs'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: cp.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Row 1b: Icon Picker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Ikon Tombol Filter (Opsional)
                </label>
                {icon && (
                  <button
                    type="button"
                    onClick={() => setIcon('')}
                    className="text-[10.5px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    Pakai Titik Warna Saja
                  </button>
                )}
              </div>
              <div className="grid grid-cols-7 sm:grid-cols-10 gap-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  title="Titik Warna Saja"
                  onClick={() => setIcon('')}
                  className={`h-8 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                    !icon
                      ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 ring-1 ring-indigo-500/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                </button>
                {QUICK_FILTER_ICON_OPTIONS.map((opt) => {
                  const IconComp = opt.Icon;
                  const active = icon === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={opt.label}
                      onClick={() => setIcon(opt.id)}
                      className={`h-8 rounded-md border flex items-center justify-center cursor-pointer transition-colors ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      <IconComp className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Row 2: Category & Subcategory */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Kategori Tugas
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setSubcategory('all');
                  }}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Kategori (Bebas)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Subkategori
                </label>
                <select
                  value={subcategory}
                  disabled={category === 'all' || sortedSubs.length === 0}
                  onChange={(e) => setSubcategory(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="all">Semua Subkategori</option>
                  {sortedSubs.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 3: Status, Priority, Hashtag */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Status Tugas
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Status</option>
                  <option value="active">Hanya Aktif</option>
                  <option value="overdue">Terlambat/Terlewat</option>
                  <option value="today">Hari Ini</option>
                  <option value="tomorrow">Besok</option>
                  <option value="day_after_tomorrow">Lusa</option>
                  <option value="upcoming">Mendatang</option>
                  <option value="completed">Sudah Selesai</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Tingkat Prioritas
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Prioritas</option>
                  <option value="critical">Kritis (Merah)</option>
                  <option value="high">Tinggi (Kuning)</option>
                  <option value="medium">Sedang (Indigo)</option>
                  <option value="low">Rendah (Abu-abu)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  #Hashtag / Label
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  placeholder="Contoh: #kantor (atau 'all')"
                  list="quick-filter-known-tags"
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
                <datalist id="quick-filter-known-tags">
                  <option value="all">Semua Tag</option>
                  {knownTags.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Row 4: Period, Input Cepat, Grouping & Sort */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Periode Pengulangan
                </label>
                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as 'all' | RecurrenceType)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Periode</option>
                  <option value="none">Sekali Saja</option>
                  <option value="daily">Harian</option>
                  <option value="weekly">Mingguan</option>
                  <option value="monthly">Bulanan</option>
                  <option value="yearly">Tahunan</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Inbox Input Cepat
                </label>
                <select
                  value={needsDetails}
                  onChange={(e) => setNeedsDetails(e.target.value as 'all' | 'needs' | 'ready')}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">Semua Tugas</option>
                  <option value="needs">Hanya Input Cepat (Belum Lengkap)</option>
                  <option value="ready">Sudah Lengkap</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Pengelompokan (Group)
                </label>
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as TaskGroupByMode)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="category_sub">Kategori &amp; Subkategori</option>
                  <option value="priority">Tingkat Prioritas</option>
                  <option value="date">Jadwal Tanggal</option>
                  <option value="tags">#Hashtag</option>
                  <option value="none">Tanpa Pengelompokan</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10.5px] font-bold text-slate-600 dark:text-slate-400">
                  Urutan (Sort By)
                </label>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="dueAsc">Jadwal Terdekat</option>
                  <option value="dueDesc">Jadwal Terjauh</option>
                  <option value="priorityDesc">Prioritas Tertinggi</option>
                  <option value="titleAsc">Judul A-Z</option>
                  <option value="createdDesc">Terbaru Dibuat</option>
                </select>
              </div>
            </div>

            {/* Live Button Preview */}
            <div className="p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/60 flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Pratinjau Tombol di Layar:
              </span>
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold shadow-xs">
                {icon ? (
                  <QuickFilterIcon name={icon} className="w-3.5 h-3.5 shrink-0" style={{ color }} />
                ) : (
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                )}
                <span>{label.trim() || 'Label Tombol'}</span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Kapasitas: {sortedInitial.length}/{MAX_QUICK_CAT_FILTERS} tombol
              </span>
              <div className="flex items-center gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-h-[36px]"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={sortedInitial.length >= MAX_QUICK_CAT_FILTERS && !editingId}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer min-h-[36px] shadow-xs transition-colors"
                >
                  {editingId ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{editingId ? 'Simpan Perubahan Tombol' : '+ Tambah Tombol Cepat'}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Preset Template Rekomendasi 1-Klik */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Preset Kombinasi Rekomendasi
              </span>
              <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
                Klik 1x untuk langsung pasang
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                {
                  label: 'Hari Ini & Kritis',
                  status: 'today',
                  priority: 'critical',
                  color: '#e11d48',
                  icon: 'flame',
                },
                {
                  label: 'Terlambat/Terlewat Prioritas',
                  status: 'overdue',
                  priority: 'high',
                  color: '#f59e0b',
                  icon: 'alert',
                },
                {
                  label: 'Inbox Input Cepat',
                  needsDetails: true,
                  color: '#f59e0b',
                  icon: 'sparkles',
                },
                {
                  label: 'Tugas Selesai',
                  status: 'completed',
                  color: '#10b981',
                  icon: 'check',
                },
                {
                  label: 'Kanban Prioritas',
                  groupBy: 'priority' as TaskGroupByMode,
                  viewMode: 'kanban' as TaskViewMode,
                  color: '#6366f1',
                  icon: 'layers',
                },
              ].map((rec) => {
                const alreadyExists = sortedInitial.some((f) => f.label.toLowerCase() === rec.label.toLowerCase());
                return (
                  <button
                    key={rec.label}
                    type="button"
                    disabled={alreadyExists || sortedInitial.length >= MAX_QUICK_CAT_FILTERS}
                    onClick={() => handleQuickAddTemplate(rec)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      alreadyExists
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-default'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600'
                    }`}
                  >
                    {rec.icon ? (
                      <QuickFilterIcon name={rec.icon} className="w-3.5 h-3.5 shrink-0" style={{ color: rec.color }} />
                    ) : (
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: rec.color }} />
                    )}
                    <span>{rec.label}</span>
                    {alreadyExists ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Plus className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick-add per kategori dasar */}
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Filter Cepat Berdasarkan Kategori
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((c) => {
                const alreadyExists = sortedInitial.some(
                  (f) => f.category && f.category.toLowerCase() === c.name.toLowerCase() && !f.subcategory
                );
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={alreadyExists || sortedInitial.length >= MAX_QUICK_CAT_FILTERS}
                    onClick={() =>
                      handleQuickAddTemplate({
                        label: c.name,
                        category: c.name,
                        color: c.color,
                      })
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      alreadyExists
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-default'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                    <span>{c.name}</span>
                    {alreadyExists ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Plus className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Configured List */}
          <div className="space-y-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tombol Filter Terpasang ({sortedInitial.length})
              </span>
              <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
                Dapat diurutkan, diedit, atau dinonaktifkan
              </span>
            </div>

            {sortedInitial.length === 0 ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Belum ada tombol filter cepat. Tambahkan preset di atas atau salin filter aktif.
              </div>
            ) : (
              <div className="space-y-2">
                {sortedInitial.map((item, idx) => {
                  const itemColor =
                    item.color || (item.category ? getCategoryColor(categories, item.category) : '#6366f1');
                  const isEditingThis = editingId === item.id;

                  // Build human-friendly badges of what this preset filters
                  const badges: string[] = [];
                  if (item.category) badges.push(`Kategori: ${item.category}`);
                  if (item.subcategory) badges.push(`Sub: ${item.subcategory}`);
                  if (item.status && item.status !== 'all') {
                    const statusLabels: Record<string, string> = {
                      active: 'Aktif',
                      overdue: 'Terlambat/Terlewat',
                      today: 'Hari Ini',
                      tomorrow: 'Besok',
                      day_after_tomorrow: 'Lusa',
                      upcoming: 'Mendatang',
                      completed: 'Selesai',
                    };
                    badges.push(`Status: ${statusLabels[item.status] || item.status}`);
                  }
                  if (item.priority && item.priority !== 'all') {
                    badges.push(`Prio: ${item.priority}`);
                  }
                  if (item.tag && item.tag !== 'all') {
                    badges.push(`Tag: ${item.tag}`);
                  }
                  if (item.period && item.period !== 'all') {
                    badges.push(`Periode: ${item.period}`);
                  }
                  if (item.needsDetails) {
                    badges.push('Inbox Cepat');
                  }
                  if (item.groupBy && item.groupBy !== 'category_sub') {
                    badges.push(`Group: ${item.groupBy}`);
                  }
                  if (item.sortBy && item.sortBy !== 'dueAsc') {
                    badges.push(`Sort: ${item.sortBy}`);
                  }
                  if (item.viewMode === 'kanban') {
                    badges.push('Kanban');
                  }

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border transition-colors ${
                        isEditingThis
                          ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.icon ? (
                            <QuickFilterIcon
                              name={item.icon}
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: itemColor }}
                            />
                          ) : (
                            <span
                              className="w-3 h-3 rounded-full shrink-0 shadow-xs"
                              style={{ backgroundColor: itemColor }}
                            />
                          )}
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggle(item.id)}
                            className={`px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                              item.enabled
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                            }`}
                          >
                            {item.enabled ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(item)}
                            title="Edit tombol ini"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMove(idx, -1)}
                            aria-label="Naikkan urutan"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === sortedInitial.length - 1}
                            onClick={() => handleMove(idx, 1)}
                            aria-label="Turunkan urutan"
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            aria-label="Hapus tombol"
                            className="p-1.5 rounded-md text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Filter Parameters Summary Chips */}
                      {badges.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-2 mt-2 border-t border-slate-100 dark:border-slate-800/80">
                          {badges.map((b, bIdx) => (
                            <span
                              key={bIdx}
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10.5px] font-medium text-slate-600 dark:text-slate-400"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
