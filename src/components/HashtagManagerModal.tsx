import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Hash,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_MANAGED_TAGS,
  MAX_TAG_LEN,
  type CategoryGroup,
  type CompletedHistoryItem,
  type TaskItem,
} from '../types/taskflow';
import { normalizeTag } from '../lib/utils';

export interface HashtagManagerPanelProps {
  knownTags: string[];
  tasks: TaskItem[];
  completedHistory: CompletedHistoryItem[];
  archivedHistory: CompletedHistoryItem[];
  categories: CategoryGroup[];
  onAddTag: (rawTag: string) => void;
  onRenameTag: (oldTag: string, newRawTag: string) => void;
  onDeleteTag: (tag: string) => void;
  onFilterByTagInTasks?: (tag: string) => void;
  onCloseParent?: () => void;
  variant?: 'modal' | 'embedded';
}

interface TagUsageInfo {
  tag: string;
  activeCount: number;
  completedCount: number;
  categoryNames: string[];
}

export const HashtagManagerPanel: React.FC<HashtagManagerPanelProps> = ({
  knownTags,
  tasks,
  completedHistory,
  archivedHistory,
  categories,
  onAddTag,
  onRenameTag,
  onDeleteTag,
  onFilterByTagInTasks,
  onCloseParent,
  variant = 'modal',
}) => {
  const [newTagInput, setNewTagInput] = useState('');
  const [search, setSearch] = useState('');
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const usageMap = useMemo(() => {
    const map = new Map<string, TagUsageInfo>();
    const ensure = (tg: string): TagUsageInfo => {
      let entry = map.get(tg);
      if (!entry) {
        entry = { tag: tg, activeCount: 0, completedCount: 0, categoryNames: [] };
        map.set(tg, entry);
      }
      return entry;
    };

    knownTags.forEach((tg) => {
      const clean = normalizeTag(tg);
      if (clean) ensure(clean);
    });

    categories.forEach((c) => {
      (c.tags || []).forEach((raw) => {
        const clean = normalizeTag(raw);
        if (!clean) return;
        const entry = ensure(clean);
        if (!entry.categoryNames.includes(c.name)) {
          entry.categoryNames.push(c.name);
        }
      });
    });

    tasks.forEach((t) => {
      (t.tags || []).forEach((raw) => {
        const clean = normalizeTag(raw);
        if (!clean) return;
        const entry = ensure(clean);
        if (t.status === 'active') entry.activeCount += 1;
        else entry.completedCount += 1;
      });
    });

    [...completedHistory, ...archivedHistory].forEach((h) => {
      (h.tags || []).forEach((raw) => {
        const clean = normalizeTag(raw);
        if (!clean) return;
        const entry = ensure(clean);
        entry.completedCount += 1;
      });
    });

    return map;
  }, [knownTags, categories, tasks, completedHistory, archivedHistory]);

  const allTagItems = useMemo(() => {
    const list = Array.from(usageMap.values());
    list.sort((a, b) => a.tag.localeCompare(b.tag, 'id'));
    const q = search.trim().toLowerCase().replace(/^#+/, '');
    if (!q) return list;
    return list.filter((item) => item.tag.includes(q));
  }, [usageMap, search]);

  const normalizedPreview = normalizeTag(newTagInput);
  const editNormalized = normalizeTag(editValue);
  const editWillMerge = Boolean(
    editingTag &&
      editNormalized &&
      editNormalized !== editingTag &&
      usageMap.has(editNormalized)
  );

  const handleAddSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!normalizedPreview) return;
    onAddTag(normalizedPreview);
    setNewTagInput('');
  };

  const handleStartEdit = (tag: string) => {
    setEditingTag(tag);
    setEditValue(tag);
  };

  const handleConfirmEdit = () => {
    if (!editingTag) return;
    const target = normalizeTag(editValue);
    if (!target) return;
    if (target !== editingTag) {
      onRenameTag(editingTag, target);
    }
    setEditingTag(null);
    setEditValue('');
  };

  const handleCancelEdit = () => {
    setEditingTag(null);
    setEditValue('');
  };

  return (
    <div className="space-y-3">
      {/* Add Hashtag Form */}
      <form
        onSubmit={handleAddSubmit}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Hash className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              maxLength={MAX_TAG_LEN}
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
              placeholder="Tambah hashtag baru (misal: proyek-a, pajak)..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={!normalizedPreview || usageMap.size >= MAX_MANAGED_TAGS}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Hashtag</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {normalizedPreview ? (
              <>
                Akan disimpan sebagai{' '}
                <span className="font-bold text-emerald-700 dark:text-emerald-300">
                  #{normalizedPreview}
                </span>
              </>
            ) : (
              'Kata yang cocok dengan daftar hashtag otomatis ter-tag saat Catat Cepat tanpa menghapus katanya dari judul.'
            )}
          </span>
          <span className="tabular-nums font-semibold shrink-0">
            {usageMap.size}/{MAX_MANAGED_TAGS}
          </span>
        </div>
      </form>

      {/* Search when tags exist */}
      {usageMap.size > 0 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari hashtag..."
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
          />
        </div>
      )}

      {/* Hashtag List */}
      {allTagItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {search.trim()
            ? `Tidak ada hashtag yang cocok dengan "${search.trim()}".`
            : 'Belum ada hashtag terdaftar. Tambahkan hashtag baru di atas atau gunakan #tag pada tugas.'}
        </div>
      ) : (
        <div
          className={`space-y-1.5 ${
            variant === 'embedded' ? 'max-h-80 overflow-y-auto pr-0.5' : ''
          }`}
        >
          {allTagItems.map((item) => {
            const isEditing = editingTag === item.tag;
            const totalTasks = item.activeCount + item.completedCount;
            return (
              <div
                key={item.tag}
                className={`rounded-xl border px-3 py-2.5 transition-colors ${
                  isEditing
                    ? 'border-indigo-400 dark:border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                {isEditing ? (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="relative flex-1 min-w-[160px]">
                        <Hash className="w-3.5 h-3.5 text-indigo-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          autoFocus
                          maxLength={MAX_TAG_LEN}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleConfirmEdit();
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              handleCancelEdit();
                            }
                          }}
                          className="w-full h-8 pl-7 pr-2.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-base sm:text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={!editNormalized}
                        onClick={handleConfirmEdit}
                        title="Simpan perubahan hashtag"
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Simpan</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        title="Batal"
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {editWillMerge ? (
                        <span className="text-amber-700 dark:text-amber-300 font-semibold">
                          Hashtag #{editNormalized} sudah ada — semua tugas &amp; kategori akan digabung ke #{editNormalized}.
                        </span>
                      ) : editNormalized && editNormalized !== item.tag ? (
                        <span>
                          Akan diperbarui ke{' '}
                          <strong className="text-indigo-700 dark:text-indigo-300">
                            #{editNormalized}
                          </strong>{' '}
                          di seluruh tugas &amp; kategori.
                        </span>
                      ) : (
                        <span>Tekan Enter untuk menyimpan atau Esc untuk batal.</span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <Hash className="w-3 h-3 shrink-0" />
                          {item.tag}
                        </span>
                        {totalTasks > 0 ? (
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.activeCount > 0 ? `${item.activeCount} aktif` : ''}
                            {item.activeCount > 0 && item.completedCount > 0 ? ' · ' : ''}
                            {item.completedCount > 0 ? `${item.completedCount} selesai` : ''}
                          </span>
                        ) : item.categoryNames.length === 0 ? (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500">
                            Siap pakai di Catat Cepat
                          </span>
                        ) : null}
                      </div>
                      {item.categoryNames.length > 0 && (
                        <div className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          Default kategori: {item.categoryNames.join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onFilterByTagInTasks && (
                        <button
                          type="button"
                          onClick={() => {
                            onFilterByTagInTasks(item.tag);
                            if (onCloseParent) onCloseParent();
                          }}
                          title={`Filter tugas dengan #${item.tag}`}
                          aria-label={`Filter tugas dengan #${item.tag}`}
                          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-indigo-400 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item.tag)}
                        title={`Edit hashtag #${item.tag}`}
                        aria-label={`Edit hashtag #${item.tag}`}
                        className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-indigo-400 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTag(item.tag)}
                        title={`Hapus hashtag #${item.tag}`}
                        aria-label={`Hapus hashtag #${item.tag}`}
                        className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 text-slate-500 dark:text-slate-400 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface HashtagManagerModalProps extends Omit<HashtagManagerPanelProps, 'variant' | 'onCloseParent'> {
  open: boolean;
  onClose: () => void;
  zIndex?: number;
}

export const HashtagManagerModal: React.FC<HashtagManagerModalProps> = ({
  open,
  onClose,
  zIndex,
  ...panelProps
}) => {
  if (!open) return null;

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
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Hash className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                Kelola #Hashtag
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                Tambah, ubah nama, atau hapus hashtag secara menyeluruh di seluruh tugas &amp; kategori
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1">
          <HashtagManagerPanel
            {...panelProps}
            variant="modal"
            onCloseParent={onClose}
          />
        </div>
      </div>
    </div>
  );
};
