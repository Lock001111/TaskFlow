export type Priority = 'low' | 'medium' | 'high' | 'critical';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type CustomIntervalUnit = 'days' | 'weeks' | 'months' | 'years';
export type TaskStatus = 'active' | 'completed';
export type ThemeMode = 'light' | 'dark';
export type AppView = 'myday' | 'tasks' | 'calendar' | 'history' | 'settings';
export type SettingsTab = 'general' | 'sync' | 'calendar' | 'categories' | 'notifications' | 'export' | 'backup';
export type TaskDensity = 'normal' | 'compact';
export type TaskViewMode = 'list' | 'kanban';
export type KanbanGroupMode = 'schedule' | 'priority';
export type QuickAddDefaultTimeMode =
  | 'fixed'
  | 'now'
  | 'plus_1h'
  | 'plus_2h'
  | 'plus_3h'
  | 'custom_offset';

export type QuickPresetKind =
  | 'deadline'
  | 'reminder'
  | 'priority'
  | 'category'
  | 'recurrence'
  | 'tag';

export interface QuickPresetItem {
  id: string;
  label: string;
  trigger: string;
  kind: QuickPresetKind;
  enabled: boolean;
  order: number;
  system?: boolean;
}

export const APP_VERSION =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_VERSION) || '1.2.42';

export type FloatingBarActionId =
  | 'bulk'
  | 'density'
  | 'viewMode'
  | 'filterPanel'
  | 'overdue'
  | 'today'
  | 'tomorrow'
  | 'dayAfterTomorrow'
  | 'inbox'
  | 'reset'
  | 'quickAdd'
  | 'pagination'
  | 'scrollTop';

export const DEFAULT_FLOATING_BAR_ACTIONS: FloatingBarActionId[] = [
  'bulk',
  'density',
  'viewMode',
  'filterPanel',
  'overdue',
  'reset',
  'pagination',
  'scrollTop',
];

export const ALL_FLOATING_BAR_ACTIONS: { id: FloatingBarActionId; label: string; shortLabel: string }[] = [
  { id: 'bulk', label: 'Pilih Banyak (Bulk)', shortLabel: 'Pilih' },
  { id: 'density', label: 'Mode Padat / Normal', shortLabel: 'Padat' },
  { id: 'viewMode', label: 'Tampilan Daftar / Kanban', shortLabel: 'Kanban' },
  { id: 'filterPanel', label: 'Buka / Tutup Panel Filter', shortLabel: 'Filter' },
  { id: 'overdue', label: 'Filter Cepat Terlambat/Terlewat', shortLabel: 'Terlambat/Terlewat' },
  { id: 'today', label: 'Filter Cepat Hari Ini', shortLabel: 'Hari Ini' },
  { id: 'tomorrow', label: 'Filter Cepat Besok', shortLabel: 'Besok' },
  { id: 'dayAfterTomorrow', label: 'Filter Cepat Lusa', shortLabel: 'Lusa' },
  { id: 'inbox', label: 'Filter Cepat Input Cepat', shortLabel: 'Input Cepat' },
  { id: 'reset', label: 'Reset Semua Filter', shortLabel: 'Reset' },
  { id: 'quickAdd', label: 'Buka Catat Cepat', shortLabel: 'Catat Cepat' },
  { id: 'pagination', label: 'Paginasi Halaman (Prev / Next)', shortLabel: 'Halaman' },
  { id: 'scrollTop', label: 'Gulir ke Atas', shortLabel: 'Ke Atas' },
];

export type TaskGroupByMode =
  | 'category_sub'
  | 'category'
  | 'priority'
  | 'deadline'
  | 'tag'
  | 'recurrence'
  | 'none';

export interface QuickCategoryFilterItem {
  id: string;
  label: string;
  category?: string;
  subcategory?: string;
  status?: string;
  priority?: string;
  tag?: string;
  period?: 'all' | RecurrenceType;
  needsDetails?: boolean;
  sortBy?: string;
  groupBy?: TaskGroupByMode;
  viewMode?: TaskViewMode;
  color?: string;
  icon?: string;
  enabled: boolean;
  order: number;
}

export const MAX_TITLE_LEN = 300;
export const MAX_DESC_LEN = 4000;
export const MAX_CATEGORY_LEN = 80;
export const MAX_SUBTASKS = 100;
export const MAX_TAGS = 20;
export const MAX_TAG_LEN = 40;
export const MAX_TASK_TEMPLATES = 30;
export const MAX_NOTIF_TEMPLATES = 40;
export const MAX_CATEGORIES = 50;
export const MAX_QUICK_PRESETS = 40;
export const MAX_QUICK_CAT_FILTERS = 30;
export const MAX_MANAGED_TAGS = 100;

// Kapasitas penyimpanan cloud & lokal (subkoleksi dokumen terpisah, tanpa batas 1 MB per dokumen)
export const MAX_CLOUD_TASKS = 5000;
export const MAX_CLOUD_TRASH = 1000;
export const MAX_CLOUD_HISTORY = 10000;
export const MAX_CLOUD_ARCHIVE = 10000;
export const MAX_CLOUD_LOGS = 2000;
export const MAX_DELETED_IDS = 10000;
export const MAX_SENT_NOTIFS = 5000;
export const CLOUD_CAPACITY_WARN_RATIO = 0.8;
export const CLOUD_CAPACITY_CRITICAL_RATIO = 0.95;

export interface SubtaskItem {
  id: string;
  title: string;
  done: boolean;
  completedAt: string | null;
}

export interface CustomNotifItem {
  value: number;
  unit: 'days' | 'hours';
}

export interface TaskItem {
  id: string;
  ownerId?: string;
  title: string;
  description: string;
  category: string;
  subcategory: string;
  priority: Priority;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  hasReminder?: boolean;
  reminderDate?: string | null;
  reminderTime?: string | null;
  tags?: string[];
  recurrence: RecurrenceType;
  customIntervalValue: number;
  customIntervalUnit: CustomIntervalUnit;
  autoRegenerate: boolean;
  resetSubtasksOnRepeat: boolean;
  notifyOffsets: string[];
  customNotifs: CustomNotifItem[];
  snoozeMinutes?: number | null;
  subtasks: SubtaskItem[];
  status: TaskStatus;
  cycleCount: number;
  googleCalendarEventId?: string;
  googleCalendarId?: string;
  googleCalendarUpdatedAt?: string;
  needsDetails?: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TrashedTaskItem extends TaskItem {
  deletedAt: string;
}

export interface TaskTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  subcategory: string;
  priority: Priority;
  hasDeadline: boolean;
  defaultTime: string;
  recurrence: RecurrenceType;
  customIntervalValue: number;
  customIntervalUnit: CustomIntervalUnit;
  autoRegenerate: boolean;
  notifyOffsets: string[];
  subtasks: string[];
  tags?: string[];
}

export interface CategoryGroup {
  id: string;
  name: string;
  color: string;
  subcategories: string[];
  tags?: string[];
  snoozeMinutes?: number | null;
  subcategorySnoozeMinutes?: Record<string, number>;
}

export interface NotificationTemplate {
  id: string;
  key: string;
  label: string;
  unit: 'days' | 'hours' | 'minutes';
  value: number;
  enabled: boolean;
  defaultChecked: boolean;
  system: boolean;
}

export interface CompletedHistoryItem {
  id: string;
  ownerId?: string;
  taskId: string;
  title: string;
  category: string;
  subcategory: string;
  priority: Priority;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  tags?: string[];
  recurrence: string;
  customIntervalValue: number;
  customIntervalUnit: string;
  cycleCount: number;
  subtasksSummary: string;
  subtasksSnapshot: SubtaskItem[];
  completedAt: string;
  wasOnTime: boolean;
}

export interface ActivityLogItem {
  id: string;
  ownerId?: string;
  timestamp: string;
  action: string;
  description: string;
}

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  taskId: string;
  urgent: boolean;
  createdAt: string;
  read: boolean;
  snoozedUntil?: string | null;
  kind?: 'deadline' | 'reminder' | 'app_update' | 'sync_alert';
}

export interface ActiveSnoozeItem {
  id: string;
  taskId: string;
  title: string;
  body: string;
  urgent: boolean;
  kind: 'deadline' | 'reminder';
  minutes: number;
  snoozedAt: string;
  wakeAt: string;
}

export interface PinnedHeaders {
  myday: boolean;
  tasks: boolean;
  calendar: boolean;
  history: boolean;
  settings: boolean;
}

export interface WorkspaceSettings {
  theme: ThemeMode;
  soundEnabled: boolean;
  pushEnabled: boolean;
  deadlineSnoozeMinutes?: number;
  reminderSnoozeMinutes?: number;
  quickAddDefaultTimeMode?: QuickAddDefaultTimeMode;
  quickAddDefaultTimeFixed?: string;
  quickAddDefaultTimeOffsetMinutes?: number;
  tasksCollapseQuickAdd?: boolean;
  tasksCollapseControls?: boolean;
  tasksCollapseFilters?: boolean;
  tasksCollapsePeriod?: boolean;
  tasksCollapseQuickPresets?: boolean;
  autoCheckApkUpdate?: boolean;
  githubUpdateRepo?: string;
  fcmEnabled: boolean;
  fcmVapidKey?: string;
  fcmToken?: string;
  fcmDeviceId?: string;
  lastSyncAt: string | null;
  categories: CategoryGroup[];
  managedTags?: string[];
  notificationTemplates: NotificationTemplate[];
  taskTemplates: TaskTemplate[];
  quickAddPresets: QuickPresetItem[];
  selectedCalendarIds: string[];
  targetCalendarId: string;
  categoryCalendarMap?: Record<string, string>;
  twoWayCalendarSync?: boolean;
  autoArchiveDays?: number;
  defaultTaskDensity?: TaskDensity;
  defaultTaskViewMode?: TaskViewMode;
  floatingBarEnabled?: boolean;
  floatingBarActions?: FloatingBarActionId[];
  floatingBarQuickFilterIds?: string[];
  floatingBarShowLabels?: boolean;
  quickCategoryFilters?: QuickCategoryFilterItem[];
  autoBackupEnabled: boolean;
  autoBackupIntervalMinutes: number;
  autoBackupWriteLocal: boolean;
  lastAutoBackupAt: string | null;
  backupFolderName: string;
  autoSnapshotEnabled?: boolean;
  autoSnapshotIntervalMinutes?: number;
  lastAutoSnapshotAt?: string | null;
  pinnedHeaders: PinnedHeaders;
}

export interface PersistedAppPayload {
  appVersion: string;
  exportedAt: string;
  lastOwnerUid?: string | null;
  tasks: TaskItem[];
  trashedTasks?: TrashedTaskItem[];
  completedHistory: CompletedHistoryItem[];
  archivedHistory?: CompletedHistoryItem[];
  activityLogs: ActivityLogItem[];
  deletedIds: Record<string, string>;
  sentNotifications: Record<string, string>;
  inAppNotifications: InAppNotification[];
  activeSnoozes?: ActiveSnoozeItem[];
  notificationsClearedAt?: string | null;
  settings: WorkspaceSettings;
}

export interface InternalBackupEntry {
  id: string;
  createdAt: string;
  trigger: string;
  taskCount: number;
  historyCount: number;
  sizeLabel: string;
  snapshot: PersistedAppPayload;
}

export interface GoogleCalendarInfo {
  id: string;
  summary: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  calendarId: string;
  calendarSummary?: string;
  calendarColor?: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  updated?: string;
  startDate: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM or null if all-day
  endDate: string;
  endTime: string | null;
  isAllDay: boolean;
}

export const DEFAULT_CATEGORIES: CategoryGroup[] = [
  { id: 'cat_kerja', name: 'Kerja', color: '#4f46e5', subcategories: ['Meeting', 'Laporan', 'Proyek'], tags: [] },
  { id: 'cat_pribadi', name: 'Pribadi', color: '#0ea5e9', subcategories: ['Rumah', 'Belanja'], tags: [] },
  { id: 'cat_keuangan', name: 'Keuangan', color: '#10b981', subcategories: ['Tagihan', 'Investasi', 'Pajak'], tags: [] },
  { id: 'cat_kesehatan', name: 'Kesehatan', color: '#ef4444', subcategories: ['Olahraga', 'Medis'], tags: [] },
  { id: 'cat_belajar', name: 'Belajar', color: '#f59e0b', subcategories: ['Kursus', 'Membaca'], tags: [] },
  { id: 'cat_umum', name: 'Umum', color: '#64748b', subcategories: [], tags: [] },
];

export const DEFAULT_NOTIF_TEMPLATES: NotificationTemplate[] = [
  { id: 'nt_h7', key: 'H-7', label: 'H-7 (7 Hari Sebelum)', unit: 'days', value: 7, enabled: true, defaultChecked: false, system: true },
  { id: 'nt_h3', key: 'H-3', label: 'H-3 (3 Hari Sebelum)', unit: 'days', value: 3, enabled: true, defaultChecked: false, system: true },
  { id: 'nt_h2', key: 'H-2', label: 'H-2 (2 Hari Sebelum)', unit: 'days', value: 2, enabled: true, defaultChecked: false, system: true },
  { id: 'nt_h1', key: 'H-1', label: 'H-1 (1 Hari Sebelum)', unit: 'days', value: 1, enabled: true, defaultChecked: true, system: true },
  { id: 'nt_2h', key: '2h', label: '2 Jam Sebelum', unit: 'hours', value: 2, enabled: true, defaultChecked: false, system: true },
  { id: 'nt_1h', key: '1h', label: '1 Jam Sebelum', unit: 'hours', value: 1, enabled: true, defaultChecked: false, system: true },
  { id: 'nt_30m', key: '30m', label: '30 Menit Sebelum', unit: 'minutes', value: 30, enabled: true, defaultChecked: false, system: true },
  { id: 'nt_0', key: 'on_time', label: 'Tepat Waktu (Hari-H)', unit: 'minutes', value: 0, enabled: true, defaultChecked: true, system: true },
];

export const DEFAULT_QUICK_PRESETS: QuickPresetItem[] = [
  { id: 'qp_dl_today', label: 'Hari Ini', trigger: 'hari ini', kind: 'deadline', enabled: true, order: 0, system: true },
  { id: 'qp_dl_tomorrow', label: 'Besok', trigger: 'besok', kind: 'deadline', enabled: true, order: 1, system: true },
  { id: 'qp_dl_monday', label: 'Senin Depan', trigger: 'senin depan', kind: 'deadline', enabled: true, order: 2, system: true },
  { id: 'qp_no_dl', label: 'Tanpa Batas', trigger: 'tanpa deadline', kind: 'deadline', enabled: true, order: 3, system: true },
  { id: 'qp_rem_today', label: 'Ingatkan Hari Ini', trigger: 'ingatkan hari ini 09:00', kind: 'reminder', enabled: true, order: 4, system: true },
  { id: 'qp_rem_tomorrow', label: 'Ingatkan Besok', trigger: 'ingatkan besok 09:00', kind: 'reminder', enabled: true, order: 5, system: true },
  { id: 'qp_prio_crit', label: 'Kritis', trigger: '!kritis', kind: 'priority', enabled: true, order: 6, system: true },
  { id: 'qp_prio_high', label: 'Tinggi', trigger: '!tinggi', kind: 'priority', enabled: true, order: 7, system: true },
  { id: 'qp_rec_weekly', label: 'Mingguan', trigger: 'mingguan', kind: 'recurrence', enabled: true, order: 8, system: true },
];

export const DEFAULT_TASK_TEMPLATES: TaskTemplate[] = [
  {
    id: 'tpl_monthly_bills',
    name: 'Review Tagihan & Keuangan Bulanan',
    description: 'Checklist rutin pembayaran dan rekonsiliasi tagihan bulanan.',
    category: 'Keuangan',
    subcategory: 'Tagihan',
    priority: 'high',
    hasDeadline: true,
    defaultTime: '09:00',
    recurrence: 'monthly',
    customIntervalValue: 1,
    customIntervalUnit: 'months',
    autoRegenerate: true,
    notifyOffsets: ['H-2', 'H-1', 'on_time'],
    subtasks: ['Cek mutasi rekening', 'Bayar listrik, air & internet', 'Arsip bukti pembayaran'],
  },
  {
    id: 'tpl_meeting_prep',
    name: 'Checklist Persiapan Rapat Klien',
    description: 'Persiapan materi presentasi, konfirmasi jadwal, dan rangkuman hasil rapat.',
    category: 'Kerja',
    subcategory: 'Meeting',
    priority: 'high',
    hasDeadline: true,
    defaultTime: '10:00',
    recurrence: 'none',
    customIntervalValue: 1,
    customIntervalUnit: 'days',
    autoRegenerate: false,
    notifyOffsets: ['H-1', '1h', 'on_time'],
    subtasks: ['Siapkan agenda & slide materi', 'Kirim pengingat peserta', 'Catat & kirim notulen rapat'],
  },
  {
    id: 'tpl_trip_prep',
    name: 'Persiapan Perjalanan / Dinas',
    description: 'Pastikan seluruh dokumen, perlengkapan, dan keamanan rumah siap sebelum berangkat.',
    category: 'Pribadi',
    subcategory: 'Rumah',
    priority: 'medium',
    hasDeadline: true,
    defaultTime: '07:00',
    recurrence: 'none',
    customIntervalValue: 1,
    customIntervalUnit: 'days',
    autoRegenerate: false,
    notifyOffsets: ['H-2', 'H-1', 'on_time'],
    subtasks: ['Cek tiket, hotel & KTP/paspor', 'Siapkan laptop & charger', 'Matikan keran air & cabut listrik'],
  },
];
