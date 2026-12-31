import React, { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CornerDownLeft,
  Hash,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_CATEGORY_LEN,
  MAX_DESC_LEN,
  MAX_SUBTASKS,
  MAX_TAGS,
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
import {
  formatShortDateTime,
  formatSnoozeLabel,
  normalizeTag,
  resolveQuickAddDefaultDateTime,
  resolveTaskSnoozeMinutes,
  sanitizeTagList,
  smartTitleCase,
  sortSubcategoriesAlpha,
  toDateStr,
  uid,
  type QuickAddDefaultTimeConfig,
} from '../lib/utils';

const INLINE_CAT_COLORS = [
  '#4f46e5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#64748b',
];

interface TaskModalProps {
  open: boolean;
  editingTask: TaskItem | null;
  prefillDate: string | null;
  prefillDraft?: Partial<TaskItem> | null;
  categories: CategoryGroup[];
  templates: NotificationTemplate[];
  knownTags?: string[];
  defaultTimeConfig?: QuickAddDefaultTimeConfig | null;
  deadlineSnoozeMinutes?: number;
  reminderSnoozeMinutes?: number;
  onQuickCreateCategory?: (name: string, color?: string) => boolean;
  onQuickCreateSubcategory?: (categoryName: string, subName: string) => boolean;
  onClose: () => void;
  onSave: (
    data: Omit<
      TaskItem,
      'id' | 'createdAt' | 'updatedAt' | 'status' | 'cycleCount' | 'completedAt'
    >,
    editingId: string | null
  ) => void;
  zIndex?: number;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
}

export const TaskModal: React.FC<TaskModalProps> = ({
  open,
  editingTask,
  prefillDate,
  prefillDraft,
  categories,
  templates,
  knownTags = [],
  defaultTimeConfig,
  deadlineSnoozeMinutes = 15,
  reminderSnoozeMinutes = 60,
  onQuickCreateCategory,
  onQuickCreateSubcategory,
  onClose,
  onSave,
  zIndex,
  registerInlineCancel,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Umum');
  const [subcategory, setSubcategory] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [hasDeadline, setHasDeadline] = useState(false);
  const [dueDate, setDueDate] = useState(toDateStr(new Date()));
  const [dueTime, setDueTime] = useState('09:00');
  const [hasReminder, setHasReminder] = useState(false);
  const [reminderDate, setReminderDate] = useState(toDateStr(new Date()));
  const [reminderTime, setReminderTime] = useState('09:00');
  const [snoozeMinutes, setSnoozeMinutes] = useState<number | null>(null);
  const [customSnoozeInput, setCustomSnoozeInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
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
  const [enterFlowActive, setEnterFlowActive] = useState(false);

  // Inline quick category / subcategory creation UI
  const [addingCatOpen, setAddingCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#4f46e5');
  const [addingSubOpen, setAddingSubOpen] = useState(false);
  const [newSubName, setNewSubName] = useState('');
  const [catSubFeedback, setCatSubFeedback] = useState('');

  // Sequential Enter navigation refs (only for Add Task mode)
  const titleRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const categoryRef = useRef<HTMLSelectElement>(null);
  const subcategoryRef = useRef<HTMLSelectElement>(null);
  const submitBtnRef = useRef<HTMLButtonElement>(null);

  const lastInitSessionRef = useRef<string>('');
  const enterFlowActiveRef = useRef(false);
  const programmaticFocusRef = useRef(false);
  const enterDownAtRef = useRef<number | null>(null);
  const enterHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressInsertedRef = useRef(false);

  const stopEnterFlow = () => {
    if (enterFlowActiveRef.current) {
      enterFlowActiveRef.current = false;
      setEnterFlowActive(false);
    }
    if (enterHoldTimerRef.current) {
      clearTimeout(enterHoldTimerRef.current);
      enterHoldTimerRef.current = null;
    }
    enterDownAtRef.current = null;
    longPressInsertedRef.current = false;
  };

  const advanceFocusTo = (el: HTMLElement | null) => {
    if (!el) return;
    programmaticFocusRef.current = true;
    el.focus();
    setTimeout(() => {
      programmaticFocusRef.current = false;
    }, 30);
  };

  const insertNewlineAtCursor = () => {
    const ta = descRef.current;
    if (!ta) {
      setDescription((prev) => `${prev}\n`);
      return;
    }
    const start = ta.selectionStart ?? description.length;
    const end = ta.selectionEnd ?? description.length;
    const nextVal = `${description.slice(0, start)}\n${description.slice(end)}`;
    if (nextVal.length <= MAX_DESC_LEN) {
      setDescription(nextVal);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 1;
      });
    }
  };

  useEffect(() => {
    const defaultDt = resolveQuickAddDefaultDateTime(defaultTimeConfig);
    if (!open) {
      lastInitSessionRef.current = '';
      setTitle('');
      setDescription('');
      setCategory(categories[0]?.name || 'Umum');
      setSubcategory('');
      setPriority('medium');
      setHasDeadline(false);
      setDueDate(defaultDt.date);
      setDueTime(defaultDt.time);
      setHasReminder(false);
      setReminderDate(defaultDt.date);
      setReminderTime(defaultDt.time);
      setSnoozeMinutes(null);
      setCustomSnoozeInput('');
      setTags([]);
      setTagInput('');
      setRecurrence('none');
      setCustomVal(2);
      setCustomUnit('weeks');
      setAutoRegenerate(true);
      setResetSubtasksOnRepeat(true);
      setNotifyOffsets([]);
      setCustomNotifs([]);
      setCustomNotifVal('');
      setSubtasks([]);
      setSubInput('');
      setErrorMsg('');
      setAddingCatOpen(false);
      setAddingSubOpen(false);
      setNewCatName('');
      setNewSubName('');
      setCatSubFeedback('');
      stopEnterFlow();
      return;
    }

    const sessionKey = editingTask
      ? `edit:${editingTask.id}:${editingTask.updatedAt}`
      : prefillDraft
      ? `draft:${prefillDraft.title || ''}:${prefillDraft.dueDate || ''}:${prefillDraft.reminderDate || ''}:${prefillDraft.category || ''}`
      : `new:${prefillDate || ''}`;

    if (lastInitSessionRef.current === sessionKey) {
      return;
    }
    lastInitSessionRef.current = sessionKey;

    setErrorMsg('');
    setSubInput('');
    setTagInput('');
    setCustomNotifVal('');
    setAddingCatOpen(false);
    setAddingSubOpen(false);
    setNewCatName('');
    setNewSubName('');
    setCatSubFeedback('');

    if (editingTask) {
      enterFlowActiveRef.current = false;
      setEnterFlowActive(false);
      setTitle(editingTask.title);
      setDescription(editingTask.description || '');
      setCategory(editingTask.category || categories[0]?.name || 'Umum');
      setSubcategory(editingTask.subcategory || '');
      setPriority(editingTask.priority || 'medium');
      const hasDl = editingTask.hasDeadline !== false && Boolean(editingTask.dueDate);
      const hasRem = !hasDl && Boolean(editingTask.hasReminder && editingTask.reminderDate);
      setHasDeadline(hasDl);
      setDueDate(editingTask.dueDate || defaultDt.date);
      setDueTime(editingTask.dueTime || defaultDt.time);
      setHasReminder(hasRem);
      setReminderDate(editingTask.reminderDate || defaultDt.date);
      setReminderTime(editingTask.reminderTime || defaultDt.time);
      const taskSnooze =
        typeof editingTask.snoozeMinutes === 'number' && Number.isFinite(editingTask.snoozeMinutes) && editingTask.snoozeMinutes > 0
          ? Math.round(editingTask.snoozeMinutes)
          : null;
      setSnoozeMinutes(taskSnooze);
      setCustomSnoozeInput(taskSnooze ? String(taskSnooze) : '');
      setTags(sanitizeTagList(editingTask.tags));
      setRecurrence(editingTask.recurrence || 'none');
      setCustomVal(editingTask.customIntervalValue || 2);
      setCustomUnit(editingTask.customIntervalUnit || 'days');
      setAutoRegenerate(editingTask.autoRegenerate !== false);
      setResetSubtasksOnRepeat(editingTask.resetSubtasksOnRepeat !== false);
      setNotifyOffsets([...(editingTask.notifyOffsets || [])]);
      setCustomNotifs([...(editingTask.customNotifs || [])]);
      setSubtasks(JSON.parse(JSON.stringify(editingTask.subtasks || [])));
    } else if (prefillDraft) {
      enterFlowActiveRef.current = true;
      setEnterFlowActive(true);
      setTitle(prefillDraft.title || '');
      setDescription(prefillDraft.description || '');
      setCategory(prefillDraft.category || categories[0]?.name || 'Umum');
      setSubcategory(prefillDraft.subcategory || '');
      setPriority(prefillDraft.priority || 'medium');
      const hasDl = Boolean(prefillDraft.hasDeadline);
      const hasRem = !hasDl && Boolean(prefillDraft.hasReminder);
      setHasDeadline(hasDl);
      setDueDate(prefillDraft.dueDate || prefillDate || defaultDt.date);
      setDueTime(prefillDraft.dueTime || defaultDt.time);
      setHasReminder(hasRem);
      setReminderDate(prefillDraft.reminderDate || defaultDt.date);
      setReminderTime(prefillDraft.reminderTime || defaultDt.time);
      const draftSnooze =
        typeof prefillDraft.snoozeMinutes === 'number' && Number.isFinite(prefillDraft.snoozeMinutes) && prefillDraft.snoozeMinutes > 0
          ? Math.round(prefillDraft.snoozeMinutes)
          : null;
      setSnoozeMinutes(draftSnooze);
      setCustomSnoozeInput(draftSnooze ? String(draftSnooze) : '');
      setTags(sanitizeTagList(prefillDraft.tags));
      setRecurrence(prefillDraft.recurrence || 'none');
      setCustomVal(prefillDraft.customIntervalValue || 2);
      setCustomUnit(prefillDraft.customIntervalUnit || 'weeks');
      setAutoRegenerate(prefillDraft.autoRegenerate !== false);
      setResetSubtasksOnRepeat(prefillDraft.resetSubtasksOnRepeat !== false);
      setNotifyOffsets(
        prefillDraft.notifyOffsets && prefillDraft.notifyOffsets.length > 0
          ? [...prefillDraft.notifyOffsets]
          : hasDl || hasRem
          ? templates.filter((t) => t.enabled && t.defaultChecked).map((t) => t.key)
          : []
      );
      setCustomNotifs([...(prefillDraft.customNotifs || [])]);
      setSubtasks(
        prefillDraft.subtasks
          ? JSON.parse(JSON.stringify(prefillDraft.subtasks))
          : []
      );
    } else {
      enterFlowActiveRef.current = true;
      setEnterFlowActive(true);
      setTitle('');
      setDescription('');
      const initialCat = categories[0]?.name || 'Umum';
      setCategory(initialCat);
      setSubcategory('');
      setPriority('medium');
      // Req #1: Default batas waktu adalah OFF! (Except if clicked directly on a specific Calendar date)
      const initHasDl = Boolean(prefillDate);
      setHasDeadline(initHasDl);
      setDueDate(prefillDate || defaultDt.date);
      setDueTime(defaultDt.time);
      setHasReminder(false);
      setReminderDate(defaultDt.date);
      setReminderTime(defaultDt.time);
      setSnoozeMinutes(null);
      setCustomSnoozeInput('');
      const initCatObj = categories.find((c) => c.name === initialCat);
      setTags(sanitizeTagList(initCatObj?.tags));
      setRecurrence('none');
      setCustomVal(2);
      setCustomUnit('weeks');
      setAutoRegenerate(true);
      setResetSubtasksOnRepeat(true);
      setNotifyOffsets(
        initHasDl
          ? templates.filter((t) => t.enabled && t.defaultChecked).map((t) => t.key)
          : []
      );
      setCustomNotifs([]);
      setSubtasks([]);
    }
  }, [open, editingTask, prefillDate, prefillDraft, categories, templates, defaultTimeConfig]);

  useEffect(() => {
    if (open && !editingTask) {
      setTimeout(() => {
        advanceFocusTo(titleRef.current);
      }, 40);
    }
  }, [open, editingTask]);

  useEffect(() => {
    if (!open || !addingCatOpen || !registerInlineCancel) return;
    return registerInlineCancel('taskmodal_add_cat', () => {
      setAddingCatOpen(false);
      setNewCatName('');
    });
  }, [open, addingCatOpen, registerInlineCancel]);

  useEffect(() => {
    if (!open || !addingSubOpen || !registerInlineCancel) return;
    return registerInlineCancel('taskmodal_add_sub', () => {
      setAddingSubOpen(false);
      setNewSubName('');
    });
  }, [open, addingSubOpen, registerInlineCancel]);

  if (!open) return null;

  const selectedCatObj = categories.find((c) => c.name === category);
  const availableSubs = sortSubcategoriesAlpha(
    Array.from(
      new Set([
        ...(selectedCatObj?.subcategories || []),
        ...(subcategory ? [subcategory] : []),
      ])
    )
  );

  const handleSaveInlineCategory = () => {
    const trimmed = newCatName.trim().slice(0, MAX_CATEGORY_LEN);
    if (!trimmed) {
      setCatSubFeedback('Nama kategori wajib diisi.');
      return;
    }
    if (onQuickCreateCategory) {
      const ok = onQuickCreateCategory(trimmed, newCatColor);
      if (ok) {
        setCategory(trimmed);
        setSubcategory('');
        setNewCatName('');
        setAddingCatOpen(false);
        setCatSubFeedback(`Kategori "${trimmed}" ditambahkan.`);
      } else {
        setCatSubFeedback(`Kategori "${trimmed}" sudah ada atau melebihi batas.`);
      }
    }
  };

  const handleSaveInlineSubcategory = () => {
    const trimmed = newSubName.trim().slice(0, MAX_CATEGORY_LEN);
    if (!trimmed) {
      setCatSubFeedback('Nama subkategori wajib diisi.');
      return;
    }
    if (onQuickCreateSubcategory) {
      const ok = onQuickCreateSubcategory(category, trimmed);
      if (ok) {
        setSubcategory(trimmed);
        setNewSubName('');
        setAddingSubOpen(false);
        setCatSubFeedback(`Subkategori "${trimmed}" ditambahkan ke ${category}.`);
      } else {
        setCatSubFeedback(`Subkategori "${trimmed}" sudah ada pada ${category}.`);
      }
    }
  };

  const visibleTemplates = templates.filter(
    (t) => t.enabled || notifyOffsets.includes(t.key)
  );

  const hasAnySchedule = hasDeadline || hasReminder;

  const suggestedTags = Array.from(
    new Set([
      ...knownTags,
      ...(selectedCatObj?.tags || []).map((t) => normalizeTag(t)),
    ])
  )
    .filter((tg) => tg && !tags.includes(tg))
    .slice(0, 10);

  const toggleNotifyOffset = (key: string) => {
    setNotifyOffsets((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleAddTag = (raw?: string) => {
    const clean = normalizeTag(raw ?? tagInput);
    if (!clean) return;
    if (tags.length >= MAX_TAGS) {
      setErrorMsg(`Maksimal ${MAX_TAGS} hashtag per tugas.`);
      return;
    }
    if (!tags.includes(clean)) {
      setTags((prev) => [...prev, clean]);
    }
    if (!raw) setTagInput('');
    setErrorMsg('');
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
    const cleanTitle = smartTitleCase(title);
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
    if (!hasDeadline && hasReminder && !reminderDate) {
      setErrorMsg('Tanggal pengingat wajib diisi jika mengaktifkan jadwal pengingat.');
      return;
    }

    const fallbackTime = resolveQuickAddDefaultDateTime(defaultTimeConfig).time;
    onSave(
      {
        title: cleanTitle,
        description: description.trim().slice(0, MAX_DESC_LEN),
        category: category || 'Umum',
        subcategory: subcategory || '',
        priority,
        hasDeadline,
        dueDate: hasDeadline ? dueDate : null,
        dueTime: hasDeadline ? dueTime || fallbackTime : null,
        hasReminder: !hasDeadline && hasReminder,
        reminderDate: !hasDeadline && hasReminder ? reminderDate : null,
        reminderTime: !hasDeadline && hasReminder ? reminderTime || fallbackTime : null,
        snoozeMinutes: snoozeMinutes && snoozeMinutes > 0 ? Math.round(snoozeMinutes) : null,
        tags: sanitizeTagList(tags),
        recurrence: hasAnySchedule ? recurrence : 'none',
        customIntervalValue: Math.max(1, Math.min(3650, Math.round(customVal || 1))),
        customIntervalUnit: customUnit,
        autoRegenerate: hasAnySchedule ? autoRegenerate : false,
        resetSubtasksOnRepeat,
        notifyOffsets: hasAnySchedule ? notifyOffsets : [],
        customNotifs: hasAnySchedule ? customNotifs : [],
        subtasks: subtasks.slice(0, MAX_SUBTASKS),
        needsDetails: false,
        googleCalendarEventId: editingTask?.googleCalendarEventId,
        googleCalendarId: editingTask?.googleCalendarId,
      },
      editingTask?.id || null
    );
    onClose();
  };

  // Sequential Enter handlers for Add Task mode
  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' || e.key === 'Escape') {
      stopEnterFlow();
      return;
    }
    if (
      enterFlowActiveRef.current &&
      e.key === 'Enter' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey
    ) {
      e.preventDefault();
      advanceFocusTo(descRef.current);
    }
  };

  const handleDescKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' || e.key === 'Escape') {
      stopEnterFlow();
      return;
    }
    if (!enterFlowActiveRef.current || e.key !== 'Enter') return;
    if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) {
      // Shift+Enter inserts newline on desktop!
      return;
    }
    e.preventDefault();
    if (!e.repeat && enterDownAtRef.current === null) {
      enterDownAtRef.current = Date.now();
      longPressInsertedRef.current = false;
      enterHoldTimerRef.current = setTimeout(() => {
        longPressInsertedRef.current = true;
        insertNewlineAtCursor();
      }, 450);
    } else if (
      e.repeat &&
      !longPressInsertedRef.current &&
      enterDownAtRef.current !== null &&
      Date.now() - enterDownAtRef.current >= 420
    ) {
      longPressInsertedRef.current = true;
      if (enterHoldTimerRef.current) clearTimeout(enterHoldTimerRef.current);
      insertNewlineAtCursor();
    }
  };

  const handleDescKeyUp = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || enterDownAtRef.current === null) return;
    if (enterHoldTimerRef.current) {
      clearTimeout(enterHoldTimerRef.current);
      enterHoldTimerRef.current = null;
    }
    const heldMs = Date.now() - enterDownAtRef.current;
    const wasLong = longPressInsertedRef.current || heldMs >= 450;
    enterDownAtRef.current = null;
    longPressInsertedRef.current = false;

    if (!wasLong && enterFlowActiveRef.current && !e.shiftKey) {
      advanceFocusTo(categoryRef.current);
    }
  };

  const handleCategoryKeyDown = (e: React.KeyboardEvent<HTMLSelectElement>) => {
    if (e.key === 'Tab' || e.key === 'Escape') {
      stopEnterFlow();
      return;
    }
    if (enterFlowActiveRef.current && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      advanceFocusTo(subcategoryRef.current);
    }
  };

  const handleSubcategoryKeyDown = (e: React.KeyboardEvent<HTMLSelectElement>) => {
    if (e.key === 'Tab' || e.key === 'Escape') {
      stopEnterFlow();
      return;
    }
    if (enterFlowActiveRef.current && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      advanceFocusTo(submitBtnRef.current);
    }
  };

  const handleFormFocusCapture = (e: React.FocusEvent<HTMLFormElement>) => {
    if (programmaticFocusRef.current || !enterFlowActiveRef.current) return;
    const flowNodes: (HTMLElement | null)[] = [
      titleRef.current,
      descRef.current,
      categoryRef.current,
      subcategoryRef.current,
      submitBtnRef.current,
    ];
    if (!flowNodes.includes(e.target as HTMLElement)) {
      stopEnterFlow();
    }
  };

  return (
    <div
      style={zIndex ? { zIndex } : undefined}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onFocusCapture={handleFormFocusCapture}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[93vh] flex flex-col rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {editingTask ? 'Edit Tugas' : 'Tambah Tugas Baru'}
            </h2>
            {!editingTask && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {enterFlowActive
                  ? 'Enter berurutan: Judul → Deskripsi → Kategori → Subkategori → Simpan'
                  : 'Mode Enter standar'}
              </p>
            )}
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
                ref={titleRef}
                type="text"
                autoFocus
                maxLength={MAX_TITLE_LEN}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => {
                  if (title.trim()) {
                    setTitle((prev) => smartTitleCase(prev));
                  }
                }}
                onKeyDown={handleTitleKeyDown}
                placeholder="Contoh: Bayar Tagihan / Rapat Klien"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Deskripsi / Catatan
                </label>
                <div className="flex items-center gap-2">
                  {!editingTask && enterFlowActive && (
                    <span className="text-[10.5px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                      Shift+Enter = baris baru
                    </span>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={insertNewlineAtCursor}
                    className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer"
                  >
                    <CornerDownLeft className="w-3 h-3" />
                    Baris Baru
                  </button>
                </div>
              </div>
              <textarea
                ref={descRef}
                rows={3}
                maxLength={MAX_DESC_LEN}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onKeyDown={handleDescKeyDown}
                onKeyUp={handleDescKeyUp}
                placeholder="Detail pekerjaan atau catatan tambahan..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
              <div className="min-w-0">
                <div className="min-h-[24px] flex items-center justify-between gap-1.5 mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    Grup Kategori
                  </label>
                  {onQuickCreateCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        stopEnterFlow();
                        setAddingCatOpen((p) => !p);
                        setAddingSubOpen(false);
                        setCatSubFeedback('');
                      }}
                      className="inline-flex items-center gap-0.5 h-6 px-2 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[10.5px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      Baru
                    </button>
                  )}
                </div>
                <select
                  ref={categoryRef}
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setCategory(nextCat);
                    setSubcategory('');
                    const catObj = categories.find((c) => c.name === nextCat);
                    if (catObj?.tags?.length) {
                      setTags((prev) => sanitizeTagList([...prev, ...(catObj.tags || [])]));
                    }
                  }}
                  onKeyDown={handleCategoryKeyDown}
                  className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <div className="min-h-[24px] flex items-center justify-between gap-1.5 mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    Subkategori
                  </label>
                  {onQuickCreateSubcategory && (
                    <button
                      type="button"
                      onClick={() => {
                        stopEnterFlow();
                        setAddingSubOpen((p) => !p);
                        setAddingCatOpen(false);
                        setCatSubFeedback('');
                      }}
                      className="inline-flex items-center gap-0.5 h-6 px-2 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      Baru
                    </button>
                  )}
                </div>
                <select
                  ref={subcategoryRef}
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  onKeyDown={handleSubcategoryKeyDown}
                  className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">-- Tanpa Subkategori --</option>
                  {availableSubs.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <div className="min-h-[24px] flex items-center justify-between gap-1.5 mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    Prioritas
                  </label>
                </div>
                <select
                  value={priority}
                  onChange={(e) => {
                    stopEnterFlow();
                    setPriority(e.target.value as Priority);
                  }}
                  className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                >
                  <option value="low">Rendah</option>
                  <option value="medium">Sedang</option>
                  <option value="high">Tinggi</option>
                  <option value="critical">Kritis (Push Mendesak)</option>
                </select>
              </div>
            </div>

            {addingCatOpen && (
              <div className="sm:col-span-2 p-3 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                    Buat Grup Kategori Baru
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddingCatOpen(false)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    maxLength={MAX_CATEGORY_LEN}
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleSaveInlineCategory();
                      }
                    }}
                    placeholder="Contoh: Proyek Klien, Hobi, Rumah..."
                    className="flex-1 h-9 px-3 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveInlineCategory}
                    className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Simpan Kategori
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                    Warna:
                  </span>
                  {INLINE_CAT_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setNewCatColor(col)}
                      aria-label={`Pilih warna ${col}`}
                      className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                        newCatColor === col
                          ? 'border-slate-900 dark:border-white scale-110'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>
            )}

            {addingSubOpen && (
              <div className="sm:col-span-2 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                    Tambah Subkategori ke &quot;{category}&quot;
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddingSubOpen(false)}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    maxLength={MAX_CATEGORY_LEN}
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleSaveInlineSubcategory();
                      }
                    }}
                    placeholder={`Nama subkategori baru dalam ${category}...`}
                    className="flex-1 h-9 px-3 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveInlineSubcategory}
                    className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Simpan Subkategori
                  </button>
                </div>
              </div>
            )}

            {catSubFeedback && (
              <div className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                {catSubFeedback}
              </div>
            )}

            {/* Schedule Mode Selector: Always display both Deadline & Reminder side-by-side */}
            <div className="sm:col-span-2 space-y-1.5">
              <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                Jenis Jadwal (Opsional)
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <label
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer text-xs font-bold transition-colors ${
                    hasDeadline
                      ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 ring-1 ring-indigo-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-indigo-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={hasDeadline}
                    onChange={(e) => {
                      stopEnterFlow();
                      const checked = e.target.checked;
                      setHasDeadline(checked);
                      if (checked) {
                        if (!dueDate && reminderDate) setDueDate(reminderDate);
                        if (!dueTime && reminderTime) setDueTime(reminderTime);
                        setHasReminder(false);
                        if (notifyOffsets.length === 0 && customNotifs.length === 0) {
                          const defaults = templates
                            .filter((t) => t.enabled && t.defaultChecked)
                            .map((t) => t.key);
                          setNotifyOffsets(defaults.length > 0 ? defaults : ['on_time']);
                        }
                      }
                    }}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <CalendarClock className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span>Deadline</span>
                </label>

                <label
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg border cursor-pointer text-xs font-bold transition-colors ${
                    hasReminder
                      ? 'border-teal-500 bg-teal-50/80 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 ring-1 ring-teal-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-teal-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={hasReminder}
                    onChange={(e) => {
                      stopEnterFlow();
                      const checked = e.target.checked;
                      setHasReminder(checked);
                      if (checked) {
                        if (!reminderDate && dueDate) setReminderDate(dueDate);
                        if (!reminderTime && dueTime) setReminderTime(dueTime);
                        setHasDeadline(false);
                        if (notifyOffsets.length === 0 && customNotifs.length === 0) {
                          const defaults = templates
                            .filter((t) => t.enabled && t.defaultChecked)
                            .map((t) => t.key);
                          setNotifyOffsets(defaults.length > 0 ? defaults : ['on_time']);
                        }
                      }
                    }}
                    className="rounded border-teal-300 text-teal-600 focus:ring-teal-500"
                  />
                  <BellRing className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>Reminder</span>
                </label>
              </div>
            </div>

            {!hasAnySchedule ? (
              <div className="sm:col-span-2 px-3 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400">
                Tugas <strong>Tanpa Batas Waktu</strong> tidak memiliki deadline atau reminder terjadwal. Centang <strong>Deadline</strong> atau <strong>Reminder</strong> di atas jika ingin menambahkan jadwal.
              </div>
            ) : (
              <>
                {hasDeadline ? (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Tanggal Deadline *
                      </label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => {
                          stopEnterFlow();
                          setDueDate(e.target.value);
                        }}
                        className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                        Jam Deadline
                      </label>
                      <input
                        type="time"
                        value={dueTime}
                        onChange={(e) => {
                          stopEnterFlow();
                          setDueTime(e.target.value);
                        }}
                        className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-teal-700 dark:text-teal-300 mb-1.5">
                        Tanggal Reminder *
                      </label>
                      <input
                        type="date"
                        value={reminderDate}
                        onChange={(e) => {
                          stopEnterFlow();
                          setReminderDate(e.target.value);
                        }}
                        className="w-full h-10 sm:h-9 px-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-teal-700 dark:text-teal-300 mb-1.5">
                        Jam Reminder
                      </label>
                      <input
                        type="time"
                        value={reminderTime}
                        onChange={(e) => {
                          stopEnterFlow();
                          setReminderTime(e.target.value);
                        }}
                        className="w-full h-10 sm:h-9 px-3 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                      />
                    </div>
                  </>
                )}

                <div className={recurrence === 'custom' ? '' : 'sm:col-span-2'}>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Pengulangan
                  </label>
                  <select
                    value={recurrence}
                    onChange={(e) => {
                      stopEnterFlow();
                      setRecurrence(e.target.value as RecurrenceType);
                    }}
                    className="w-full h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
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
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                      Interval Kustom
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                        Tiap
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={customVal}
                        onChange={(e) => {
                          stopEnterFlow();
                          setCustomVal(Number(e.target.value) || 1);
                        }}
                        className="w-20 h-10 sm:h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={customUnit}
                        onChange={(e) => {
                          stopEnterFlow();
                          setCustomUnit(e.target.value as CustomIntervalUnit);
                        }}
                        className="flex-1 h-10 sm:h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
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

                <div className="sm:col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                    Pengaturan Pengingat & Notifikasi Push
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {visibleTemplates.map((tpl) => (
                      <label
                        key={tpl.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={notifyOffsets.includes(tpl.key)}
                          onChange={() => {
                            stopEnterFlow();
                            toggleNotifyOffset(tpl.key);
                          }}
                          className="rounded border-slate-300 text-indigo-600 shrink-0"
                        />
                        <span className="truncate">{tpl.label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="mt-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 w-full sm:w-auto shrink-0">
                      Kustom:
                    </span>
                    <input
                      type="number"
                      min={1}
                      value={customNotifVal}
                      onChange={(e) => setCustomNotifVal(e.target.value)}
                      placeholder="Angka"
                      className="w-20 h-10 sm:h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                    />
                    <select
                      value={customNotifUnit}
                      onChange={(e) => setCustomNotifUnit(e.target.value as 'days' | 'hours')}
                      className="flex-1 sm:flex-initial h-10 sm:h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="days">Hari Sebelum</option>
                      <option value="hours">Jam Sebelum</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCustomNotif}
                      className="inline-flex items-center justify-center gap-1 h-10 sm:h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah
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

                  {/* Per-Task Snooze Override */}
                  {(() => {
                    const inheritedMins = resolveTaskSnoozeMinutes(
                      { category, subcategory, snoozeMinutes: null },
                      categories,
                      { deadlineSnoozeMinutes, reminderSnoozeMinutes },
                      hasReminder && !hasDeadline ? 'reminder' : 'deadline'
                    );
                    const snoozeOptions = [5, 10, 15, 30, 60, 120, 1440];
                    return (
                      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            Waktu Tunda Notifikasi (Snooze)
                          </span>
                          <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                            {snoozeMinutes
                              ? `Kustom Tugas: ${formatSnoozeLabel(snoozeMinutes)}`
                              : `Otomatis (${formatSnoozeLabel(inheritedMins)})`}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              stopEnterFlow();
                              setSnoozeMinutes(null);
                              setCustomSnoozeInput('');
                            }}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                              snoozeMinutes === null
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                            }`}
                          >
                            Ikuti Kategori/Default ({formatSnoozeLabel(inheritedMins)})
                          </button>
                          {snoozeOptions.map((mins) => (
                            <button
                              key={`tsk_snz_${mins}`}
                              type="button"
                              onClick={() => {
                                stopEnterFlow();
                                setSnoozeMinutes(mins);
                                setCustomSnoozeInput(String(mins));
                              }}
                              className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                                snoozeMinutes === mins
                                  ? 'bg-indigo-600 border-indigo-600 text-white'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                              }`}
                            >
                              {formatSnoozeLabel(mins)}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                            Kustom (menit):
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={10080}
                            value={customSnoozeInput}
                            onChange={(e) => {
                              stopEnterFlow();
                              const val = e.target.value;
                              setCustomSnoozeInput(val);
                              const num = Math.round(Number(val));
                              if (Number.isFinite(num) && num >= 1) {
                                setSnoozeMinutes(Math.min(10080, num));
                              } else if (!val.trim()) {
                                setSnoozeMinutes(null);
                              }
                            }}
                            placeholder={`Default ${inheritedMins}m`}
                            className="w-28 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </>
            )}

            {/* Hashtags (#tag) Manager */}
            <div className="sm:col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Hashtag Pelacakan Lintas Kategori ({tags.length}/{MAX_TAGS})
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Hash className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Ketik hashtag (mis. proyekA, pergi) lalu Enter..."
                    className="w-full h-10 sm:h-9 pl-7 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleAddTag()}
                  className="inline-flex items-center justify-center gap-1 h-10 sm:h-9 min-w-[92px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tag
                </button>
              </div>

              {tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tags.map((tg) => (
                    <span
                      key={tg}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                    >
                      <Hash className="w-3 h-3" />
                      {tg}
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((x) => x !== tg))}
                        className="hover:text-rose-500 cursor-pointer ml-0.5"
                        aria-label={`Hapus hashtag ${tg}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {suggestedTags.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-semibold text-slate-400">
                    Saran #tag:
                  </span>
                  {suggestedTags.map((tg) => (
                    <button
                      key={tg}
                      type="button"
                      onClick={() => handleAddTag(tg)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-emerald-400 cursor-pointer"
                    >
                      +{tg}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Subtasks */}
            <div className="sm:col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Daftar Subtask ({subtasks.length}/{MAX_SUBTASKS})
              </label>
              <div className="flex items-center gap-2">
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
                  className="flex-1 h-10 sm:h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  className="inline-flex items-center justify-center gap-1 h-10 sm:h-9 min-w-[92px] px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0"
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

        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-w-[100px] h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
          >
            Batal
          </button>
          <button
            ref={submitBtnRef}
            type="submit"
            className="inline-flex items-center justify-center min-w-[120px] h-10 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-400 text-white text-xs font-semibold cursor-pointer"
          >
            Simpan Tugas
          </button>
        </div>
      </form>
    </div>
  );
};
