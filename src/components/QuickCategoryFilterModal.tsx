import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Filter, Plus, Trash2, X } from 'lucide-react';
import {
  MAX_QUICK_CAT_FILTERS,
  type CategoryGroup,
  type QuickCategoryFilterItem,
} from '../types/taskflow';
import { getCategoryColor, sortSubcategoriesAlpha, uid } from '../lib/utils';

interface QuickCategoryFilterModalProps {
  open: boolean;
  categories: CategoryGroup[];
  filters: QuickCategoryFilterItem[];
  onClose: () => void;
  onSave: (nextFilters: QuickCategoryFilterItem[]) => void;
  zIndex?: number;
}

export const QuickCategoryFilterModal: React.FC<QuickCategoryFilterModalProps> = ({
  open,
  categories,
  filters,
  onClose,
  onSave,
  zIndex,
}) => {
  const sortedInitial = useMemo(
    () => [...filters].sort((a, b) => a.order - b.order),
    [filters]
  );

  const [selectedCat, setSelectedCat] = useState(categories[0]?.name || 'Umum');
  const [selectedSub, setSelectedSub] = useState('');
  const [customLabel, setCustomLabel] = useState('');

  useEffect(() => {
    if (!open) return;
    const catObj = categories.find((c) => c.name === selectedCat);
    if (!catObj) {
      setSelectedCat(categories[0]?.name || 'Umum');
      setSelectedSub('');
    } else if (selectedSub && !(catObj.subcategories || []).includes(selectedSub)) {
      setSelectedSub('');
    }
  }, [open, categories, selectedCat, selectedSub]);

  if (!open) return null;

  const activeCatObj = categories.find((c) => c.name === selectedCat) || categories[0];
  const sortedSubs = sortSubcategoriesAlpha(activeCatObj?.subcategories || []);

  const persistList = (list: QuickCategoryFilterItem[]) => {
    onSave(list.map((item, idx) => ({ ...item, order: idx })));
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCat || sortedInitial.length >= MAX_QUICK_CAT_FILTERS) return;
    const exists = sortedInitial.some(
      (f) =>
        f.category.toLowerCase() === selectedCat.toLowerCase() &&
        (f.subcategory || '').toLowerCase() === selectedSub.toLowerCase()
    );
    if (exists) return;
    const defaultLabel = selectedSub ? `${selectedCat} · ${selectedSub}` : selectedCat;
    const nextItem: QuickCategoryFilterItem = {
      id: uid('qcf'),
      label: customLabel.trim().slice(0, 60) || defaultLabel,
      category: selectedCat,
      ...(selectedSub ? { subcategory: selectedSub } : {}),
      enabled: true,
      order: sortedInitial.length,
    };
    persistList([...sortedInitial, nextItem]);
    setCustomLabel('');
  };

  const handleToggle = (id: string) => {
    persistList(
      sortedInitial.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f))
    );
  };

  const handleDelete = (id: string) => {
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

  const handleQuickPresetAdd = (category: string, subcategory?: string) => {
    if (sortedInitial.length >= MAX_QUICK_CAT_FILTERS) return;
    const exists = sortedInitial.some(
      (f) =>
        f.category.toLowerCase() === category.toLowerCase() &&
        (f.subcategory || '').toLowerCase() === (subcategory || '').toLowerCase()
    );
    if (exists) return;
    persistList([
      ...sortedInitial,
      {
        id: uid('qcf'),
        label: subcategory ? `${category} · ${subcategory}` : category,
        category,
        ...(subcategory ? { subcategory } : {}),
        enabled: true,
        order: sortedInitial.length,
      },
    ]);
  };

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
              <Filter className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Tombol Filter Kategori Cepat (Kustom)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Buat tombol pintas di Daftar Tugas untuk langsung memfilter kategori/subkategori favorit.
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
          {/* Add Form */}
          <form
            onSubmit={handleAdd}
            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-2.5"
          >
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Tambah Tombol Filter Baru
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={selectedCat}
                onChange={(e) => {
                  setSelectedCat(e.target.value);
                  setSelectedSub('');
                }}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={selectedSub}
                onChange={(e) => setSelectedSub(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">Semua Subkategori</option>
                {sortedSubs.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>

              <input
                type="text"
                maxLength={60}
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder={
                  selectedSub ? `Label (${selectedCat} · ${selectedSub})` : `Label (${selectedCat})`
                }
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Maksimal {MAX_QUICK_CAT_FILTERS} tombol ({sortedInitial.length}/{MAX_QUICK_CAT_FILTERS})
              </span>
              <button
                type="submit"
                disabled={sortedInitial.length >= MAX_QUICK_CAT_FILTERS}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Tombol
              </button>
            </div>
          </form>

          {/* 1-Click Suggestions (Grouped cleanly per Category) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tambah Cepat dari Kategori Anda
              </span>
              <span className="text-[10.5px] text-slate-400 dark:text-slate-500">
                Klik 1x untuk langsung pasang
              </span>
            </div>
            <div className="max-h-56 overflow-y-auto pr-1 space-y-2">
              {categories.map((c) => {
                const addedCat = sortedInitial.some(
                  (f) => f.category.toLowerCase() === c.name.toLowerCase() && !f.subcategory
                );
                const catSubs = sortSubcategoriesAlpha(c.subcategories || []);
                return (
                  <div
                    key={c.id}
                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {c.name}
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={addedCat || sortedInitial.length >= MAX_QUICK_CAT_FILTERS}
                        onClick={() => handleQuickPresetAdd(c.name)}
                        className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 transition-colors ${
                          addedCat
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 cursor-default'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer disabled:opacity-50'
                        }`}
                      >
                        {addedCat ? (
                          <>
                            <Check className="w-3 h-3 shrink-0" />
                            <span>Terpasang</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3 shrink-0" />
                            <span>Kategori</span>
                          </>
                        )}
                      </button>
                    </div>

                    {catSubs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/60">
                        {catSubs.map((sub) => {
                          const addedSub = sortedInitial.some(
                            (f) =>
                              f.category.toLowerCase() === c.name.toLowerCase() &&
                              (f.subcategory || '').toLowerCase() === sub.toLowerCase()
                          );
                          return (
                            <button
                              key={`${c.id}-${sub}`}
                              type="button"
                              disabled={addedSub || sortedInitial.length >= MAX_QUICK_CAT_FILTERS}
                              onClick={() => handleQuickPresetAdd(c.name, sub)}
                              className={`inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-semibold transition-colors ${
                                addedSub
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 cursor-default'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 cursor-pointer disabled:opacity-50'
                              }`}
                            >
                              {addedSub ? (
                                <Check className="w-3 h-3 shrink-0" />
                              ) : (
                                <Plus className="w-3 h-3 shrink-0" />
                              )}
                              <span>{sub}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Configured List */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Daftar Tombol Terpasang ({sortedInitial.length})
            </div>
            {sortedInitial.length === 0 ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                Belum ada tombol filter kategori cepat. Tambahkan di atas atau klik kategori cepat.
              </div>
            ) : (
              <div className="space-y-1.5">
                {sortedInitial.map((item, idx) => {
                  const color = getCategoryColor(categories, item.category);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.label}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                            Target: {item.category}
                            {item.subcategory ? ` → ${item.subcategory}` : ' (Semua sub)'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggle(item.id)}
                          className={`px-2 py-1 rounded-md text-[10.5px] font-semibold border cursor-pointer ${
                            item.enabled
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          {item.enabled ? 'Aktif' : 'Nonaktif'}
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
