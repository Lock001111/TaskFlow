import React, { useEffect, useState } from 'react';
import { BookMarked, CheckSquare, Plus, Trash2, X } from 'lucide-react';
import type { CategoryGroup, Priority, RecurrenceType, TaskTemplate } from '../types/taskflow';
import { getCategoryColor, getPriorityMeta, uid } from '../lib/utils';

interface TemplateModalProps {
  open: boolean;
  templates: TaskTemplate[];
  categories: CategoryGroup[];
  onClose: () => void;
  onUseTemplateInstant: (tpl: TaskTemplate) => void;
  onUseTemplateInEditor: (tpl: TaskTemplate) => void;
  onSaveTemplate: (tpl: TaskTemplate) => void;
  onDeleteTemplate: (tplId: string) => void;
  zIndex?: number;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
}

export const TemplateModal: React.FC<TemplateModalProps> = ({
  open,
  templates,
  categories,
  onClose,
  onUseTemplateInstant,
  onUseTemplateInEditor,
  onSaveTemplate,
  onDeleteTemplate,
  zIndex,
  registerInlineCancel,
}) => {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(categories[0]?.name || 'Kerja');
  const [priority, setPriority] = useState<Priority>('medium');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [defaultTime, setDefaultTime] = useState('09:00');
  const [subtasksText, setSubtasksText] = useState('');

  useEffect(() => {
    if (!open) return;
    if (!categories.some((c) => c.name === category)) {
      setCategory(categories[0]?.name || 'Umum');
    }
  }, [open, categories, category]);

  useEffect(() => {
    if (!open || !creating || !registerInlineCancel) return;
    return registerInlineCancel('templatemodal_create', () => {
      setCreating(false);
    });
  }, [open, creating, registerInlineCancel]);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const subs = subtasksText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    onSaveTemplate({
      id: uid('tpl'),
      name: name.trim().slice(0, 160),
      description: description.trim().slice(0, 1000),
      category,
      subcategory: '',
      priority,
      hasDeadline: true,
      defaultTime,
      recurrence,
      customIntervalValue: 1,
      customIntervalUnit: 'days',
      autoRegenerate: recurrence !== 'none',
      notifyOffsets: ['H-1', 'on_time'],
      subtasks: subs,
    });
    setName('');
    setDescription('');
    setSubtasksText('');
    setCreating(false);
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
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <BookMarked className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 shrink-0" />
              <span className="truncate">Template Tugas &amp; Checklist</span>
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Buat tugas rutin dalam 1 klik, atau simpan pola baru.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
            >
              <Plus className="w-3.5 h-3.5" />
              {creating ? 'Lihat Daftar' : 'Template Baru'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
        {creating ? (
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3"
          >
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Buat Template Checklist Baru
            </div>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama template (mis. Audit Mingguan Proyek)"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deskripsi default tugas (opsional)..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="low">Rendah</option>
                <option value="medium">Sedang</option>
                <option value="high">Tinggi</option>
                <option value="critical">Kritis</option>
              </select>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="none">Sekali</option>
                <option value="daily">Harian</option>
                <option value="weekly">Mingguan</option>
                <option value="monthly">Bulanan</option>
                <option value="yearly">Tahunan</option>
              </select>
              <input
                type="time"
                value={defaultTime}
                onChange={(e) => setDefaultTime(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Daftar Subtask Checklist (1 baris per subtask):
              </label>
              <textarea
                rows={4}
                value={subtasksText}
                onChange={(e) => setSubtasksText(e.target.value)}
                placeholder={'Cek laporan masuk\nVerifikasi angka\nKirim email ringkasan'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
              >
                Simpan Template
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-2.5">
            {templates.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                Belum ada template tersimpan.
              </div>
            ) : (
              templates.map((tpl) => {
                const prio = getPriorityMeta(tpl.priority);
                const catColor = getCategoryColor(categories, tpl.category);
                return (
                  <div
                    key={tpl.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {tpl.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}
                          >
                            {prio.label}
                          </span>
                        </div>
                        {tpl.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                            {tpl.description}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        title="Hapus template"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: catColor }}
                        />
                        {tpl.category}
                      </span>
                      <span>·</span>
                      <span>Jam {tpl.defaultTime || '09:00'}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <CheckSquare className="w-3 h-3" />
                        {tpl.subtasks.length} subtask
                      </span>
                    </div>

                    {tpl.subtasks.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tpl.subtasks.slice(0, 4).map((s, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            ✓ {s}
                          </span>
                        ))}
                        {tpl.subtasks.length > 4 && (
                          <span className="text-[11px] text-slate-400 px-1 py-0.5">
                            +{tpl.subtasks.length - 4} lainnya
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onUseTemplateInEditor(tpl)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[34px]"
                      >
                        Sesuaikan Jadwal
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUseTemplateInstant(tpl);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[34px]"
                      >
                        Pakai Langsung (Hari Ini)
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
