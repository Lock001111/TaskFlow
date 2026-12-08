import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  MAX_DESC_LEN,
  MAX_SUBTASKS,
  MAX_TITLE_LEN,
  type CategoryGroup,
  type CustomIntervalUnit,
  type CustomNotifItem,
  type NotificationTemplate,
  type Priority,
  type RecurrenceType,
  type SubtaskItem,
  type TaskItem,
} from '../types/taskflow';
import { formatShortDateTime, toDateStr, uid } from '../lib/utils';

interface TaskModalProps {
  open: boolean;
  editingTask: TaskItem | null;
  prefillDate: string | null;
  prefillDraft?: Partial<TaskItem> | null;
  categories: CategoryGroup[];
  templates: NotificationTemplate[];
  onClose: () => void;
  onSave: (data: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'cycleCount' | 'completedAt'>, editingId: string | null) => void;
}

export const TaskModal: React.FC<TaskModalProps> = ({
  open,
  editingTask,
  prefillDate,
  prefillDraft,
  categories,
  templates,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Umum');
  const [subcategory, setSubcategory] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [hasDeadline, setHasDeadline] = useState(true);
  const [dueDate, setDueDate] = useState(toDateStr(new Date()));
  const [dueTime, setDueTime] = useState('09:00');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [customVal, setCustomVal] = useState(2);
  const [customUnit, setCustomUnit] = useState<CustomIntervalUnit>('weeks');
  const [autoRegenerate, setAutoRegenerate] = useState(true);
  const [resetSubtasksOnRepeat, setResetSubtasksOnRepeat] = useState(true);
  const [notifyOffsets, setNotifyOffsets] = useState<string[]>([]);
  const [customNotifs, setCustomNotifs] = useState<CustomNotifItem[]>([]);
  const [customNotifVal, setCustomNotifVal] = useState('');
  const [customNotifUnit, setCustomNotifUnit] = useState<'days' | 'hours'>('days');
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [subInput, setSubInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setSubInput('');
    setCustomNotifVal('');

    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description || '');
      setCategory(editingTask.category || categories[0]?.name || 'Umum');
      setSubcategory(editingTask.subcategory || '');
      setPriority(editingTask.priority || 'medium');
      const hasDl = editingTask.hasDeadline !== false && Boolean(editingTask.dueDate);
      setHasDeadline(hasDl);
      setDueDate(editingTask.dueDate || toDateStr(new Date()));
      setDueTime(editingTask.dueTime || '09:00');
      setRecurrence(editingTask.recurrence || 'none');
      setCustomVal(editingTask.customIntervalValue || 2);
      setCustomUnit(editingTask.customIntervalUnit || 'days');
      setAutoRegenerate(editingTask.autoRegenerate !== false);
      setResetSubtasksOnRepeat(editingTask.resetSubtasksOnRepeat !== false);
      setNotifyOffsets([...(editingTask.notifyOffsets || [])]);
      setCustomNotifs([...(editingTask.customNotifs || [])]);
      setSubtasks(JSON.parse(JSON.stringify(editingTask.subtasks || [])));
    } else if (prefillDraft) {
      setTitle(prefillDraft.title || '');
      setDescription(prefillDraft.description || '');
      setCategory(prefillDraft.category || categories[0]?.name || 'Umum');
      setSubcategory(prefillDraft.subcategory || '');
      setPriority(prefillDraft.priority || 'medium');
      const hasDl = prefillDraft.hasDeadline !== false;
      setHasDeadline(hasDl);
      setDueDate(prefillDraft.dueDate || prefillDate || toDateStr(new Date()));
      setDueTime(prefillDraft.dueTime || '09:00');
      setRecurrence(prefillDraft.recurrence || 'none');
      setCustomVal(prefillDraft.customIntervalValue || 2);
      setCustomUnit(prefillDraft.customIntervalUnit || 'weeks');
      setAutoRegenerate(prefillDraft.autoRegenerate !== false);
      setResetSubtasksOnRepeat(prefillDraft.resetSubtasksOnRepeat !== false);
      setNotifyOffsets(
        prefillDraft.notifyOffsets && prefillDraft.notifyOffsets.length > 0
          ? [...prefillDraft.notifyOffsets]
          : templates.filter((t) => t.enabled && t.defaultChecked).map((t) => t.key)
      );
      setCustomNotifs([...(prefillDraft.customNotifs || [])]);
      setSubtasks(
        prefillDraft.subtasks
          ? JSON.parse(JSON.stringify(prefillDraft.subtasks))
          : []
      );
    } else {
      setTitle('');
      setDescription('');
      setCategory(categories[0]?.name || 'Umum');
      setSubcategory('');
      setPriority('medium');
      setHasDeadline(true);
      setDueDate(prefillDate || toDateStr(new Date()));
      setDueTime('09:00');
      setRecurrence('none');
      setCustomVal(2);
      setCustomUnit('weeks');
      setAutoRegenerate(true);
      setResetSubtasksOnRepeat(true);
      setNotifyOffsets(templates.filter((t) => t.enabled && t.defaultChecked).map((t) => t.key));
      setCustomNotifs([]);
      setSubtasks([]);
    }
  }, [open, editingTask, prefillDate, prefillDraft, categories, templates]);

  if (!open) return null;

  const selectedCatObj = categories.find((c) => c.name === category);
  const availableSubs = Array.from(
    new Set([...(selectedCatObj?.subcategories || []), ...(subcategory ? [subcategory] : [])])
  );

  const visibleTemplates = templates.filter(
    (t) => t.enabled || notifyOffsets.includes(t.key)
  );

  const toggleNotifyOffset = (key: string) => {
    setNotifyOffsets((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleAddCustomNotif = () => {
    const val = Number(customNotifVal);
    if (!val || val < 1) {
      setErrorMsg('Nilai pengingat kustom minimal 1.');
      return;
    }
    if (!customNotifs.some((c) => c.value === val && c.unit === customNotifUnit)) {
      setCustomNotifs((prev) => [...prev, { value: val, unit: customNotifUnit }]);
    }
    setCustomNotifVal('');
    setErrorMsg('');
  };

  const handleAddSubtask = () => {
    const trimmed = subInput.trim();
    if (!trimmed) return;
    if (subtasks.length >= MAX_SUBTASKS) {
      setErrorMsg(`Maksimal ${MAX_SUBTASKS} subtask per tugas.`);
      return;
    }
    setSubtasks((prev) => [
      ...prev,
      { id: uid('sub'), title: trimmed.slice(0, 300), done: false, completedAt: null },
    ]);
    setSubInput('');
    setErrorMsg('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErrorMsg('Judul tugas wajib diisi.');
      return;
    }
    if (cleanTitle.length > MAX_TITLE_LEN) {
      setErrorMsg(`Judul tugas maksimal ${MAX_TITLE_LEN} karakter.`);
      return;
    }
    if (hasDeadline && !dueDate) {
      setErrorMsg('Tanggal deadline wajib diisi jika memiliki batas waktu.');
      return;
    }

    onSave(
      {
        title: cleanTitle,
        description: description.trim().slice(0, MAX_DESC_LEN),
        category: category || 'Umum',
        subcategory: subcategory || '',
        priority,
        hasDeadline,
        dueDate: hasDeadline ? dueDate : null,
        dueTime: hasDeadline ? dueTime || '09:00' : null,
        recurrence: hasDeadline ? recurrence : 'none',
        customIntervalValue: Math.max(1, Math.min(3650, Math.round(customVal || 1))),
        customIntervalUnit: customUnit,
        autoRegenerate: hasDeadline ? autoRegenerate : false,
        resetSubtasksOnRepeat,
        notifyOffsets: hasDeadline ? notifyOffsets : [],
        customNotifs: hasDeadline ? customNotifs : [],
        subtasks: subtasks.slice(0, MAX_SUBTASKS),
        needsDetails: false,
        googleCalendarEventId: editingTask?.googleCalendarEventId,
        googleCalendarId: editingTask?.googleCalendarId,
      },
      editingTask?.id || null
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {editingTask ? 'Edit Tugas' : 'Tambah Tugas Baru'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Judul Tugas / Kegiatan *
              </label>
              <input
                type="text"
                autoFocus
                maxLength={MAX_TITLE_LEN}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Bayar Tagihan / Rapat Klien"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Deskripsi / Catatan
              </label>
              <textarea
                rows={2}
                maxLength={MAX_DESC_LEN}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detail pekerjaan..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Grup Kategori
              </label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setSubcategory('');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Subkategori (Opsional)
              </label>
              <select
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="">-- Tanpa Subkategori --</option>
                {availableSubs.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Prioritas
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="low">Rendah</option>
                <option value="medium">Sedang</option>
                <option value="high">Tinggi</option>
                <option value="critical">Kritis (Push Mendesak)</option>
              </select>
            </div>

            <div className="flex items-end">
              <label className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-100">
                <input
                  type="checkbox"
                  checked={hasDeadline}
                  onChange={(e) => setHasDeadline(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Memiliki Batas Waktu / Deadline</span>
              </label>
            </div>

            {!hasDeadline ? (
              <div className="sm:col-span-2 px-3 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                Tugas <strong>Tanpa Deadline</strong> tidak memiliki jadwal pengulangan atau pengingat waktu.
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Tanggal Deadline *
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Jam Deadline
                  </label>
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Pengulangan
                  </label>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="none">Sekali</option>
                    <option value="daily">Harian</option>
                    <option value="weekly">Mingguan</option>
                    <option value="monthly">Bulanan</option>
                    <option value="yearly">Tahunan</option>
                    <option value="custom">Kustom</option>
                  </select>
                </div>

                {recurrence === 'custom' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Interval Kustom
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Tiap</span>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={customVal}
                        onChange={(e) => setCustomVal(Number(e.target.value) || 1)}
                        className="w-20 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={customUnit}
                        onChange={(e) => setCustomUnit(e.target.value as CustomIntervalUnit)}
                        className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                      >
                        <option value="days">Hari</option>
                        <option value="weeks">Minggu</option>
                        <option value="months">Bulan</option>
                        <option value="years">Tahun</option>
                      </select>
                    </div>
                  </div>
                )}

                {recurrence !== 'none' && (
                  <div className="sm:col-span-2 p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/80 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoRegenerate}
                        onChange={(e) => setAutoRegenerate(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Generate ulang tugas & jadwal notifikasi otomatis saat selesai</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetSubtasksOnRepeat}
                        onChange={(e) => setResetSubtasksOnRepeat(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>Reset status subtask pada siklus berikutnya</span>
                    </label>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Pengaturan Pengingat & Notifikasi Push
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {visibleTemplates.map((tpl) => (
                      <label
                        key={tpl.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={notifyOffsets.includes(tpl.key)}
                          onChange={() => toggleNotifyOffset(tpl.key)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span className="truncate">{tpl.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Kustom:
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={customNotifVal}
                      onChange={(e) => setCustomNotifVal(e.target.value)}
                      placeholder="Angka"
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={customNotifUnit}
                      onChange={(e) => setCustomNotifUnit(e.target.value as 'days' | 'hours')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="days">Hari Sebelum</option>
                      <option value="hours">Jam Sebelum</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCustomNotif}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      + Tambah
                    </button>
                  </div>

                  {customNotifs.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {customNotifs.map((cn, idx) => (
                        <span
                          key={`${cn.unit}_${cn.value}_${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-xs font-semibold text-sky-700 dark:text-sky-300"
                        >
                          {cn.value} {cn.unit === 'days' ? 'Hari' : 'Jam'} Sebelum
                          <button
                            type="button"
                            onClick={() =>
                              setCustomNotifs((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="hover:text-rose-500 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Subtasks */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Daftar Subtask ({subtasks.length}/{MAX_SUBTASKS})
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={subInput}
                  onChange={(e) => setSubInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                  }}
                  placeholder="Ketik subtask lalu Enter..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                {subtasks.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Belum ada subtask.
                  </p>
                ) : (
                  subtasks.map((s, idx) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
                    >
                      <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={s.done}
                          onChange={() =>
                            setSubtasks((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      done: !item.done,
                                      completedAt: !item.done
                                        ? new Date().toISOString()
                                        : null,
                                    }
                                  : item
                              )
                            )
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span className={s.done ? 'line-through text-slate-400' : ''}>
                          {s.title}
                        </span>
                        {s.done && s.completedAt && (
                          <span className="text-[10.5px] text-emerald-600 dark:text-emerald-400">
                            ✓ {formatShortDateTime(s.completedAt)}
                          </span>
                        )}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setSubtasks((prev) => prev.filter((item) => item.id !== s.id))
                        }
                        className="p-1 text-rose-500 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Simpan Tugas
          </button>
        </div>
      </form>
    </div>
  );
};
