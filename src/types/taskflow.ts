export type Priority = 'low' | 'medium' | 'high' | 'critical';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type CustomIntervalUnit = 'days' | 'weeks' | 'months' | 'years';
export type TaskStatus = 'active' | 'completed';
export type ThemeMode = 'light' | 'dark';
export type AppView = 'tasks' | 'calendar' | 'history' | 'settings';
export type SettingsTab = 'sync' | 'calendar' | 'categories' | 'notifications' | 'export' | 'backup';

export const MAX_TITLE_LEN = 300;
export const MAX_DESC_LEN = 4000;
export const MAX_CATEGORY_LEN = 80;
export const MAX_SUBTASKS = 100;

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
  recurrence: RecurrenceType;
  customIntervalValue: number;
  customIntervalUnit: CustomIntervalUnit;
  autoRegenerate: boolean;
  resetSubtasksOnRepeat: boolean;
  notifyOffsets: string[];
  customNotifs: CustomNotifItem[];
  subtasks: SubtaskItem[];
  status: TaskStatus;
  cycleCount: number;
  googleCalendarEventId?: string;
  googleCalendarId?: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface CategoryGroup {
  id: string;
  name: string;
  color: string;
  subcategories: string[];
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
}

export interface PinnedHeaders {
  tasks: boolean;
  calendar: boolean;
  history: boolean;
  settings: boolean;
}

export interface WorkspaceSettings {
  theme: ThemeMode;
  soundEnabled: boolean;
  pushEnabled: boolean;
  lastSyncAt: string | null;
  categories: CategoryGroup[];
  notificationTemplates: NotificationTemplate[];
  selectedCalendarIds: string[];
  targetCalendarId: string;
  autoBackupEnabled: boolean;
  autoBackupIntervalMinutes: number;
  autoBackupWriteLocal: boolean;
  lastAutoBackupAt: string | null;
  backupFolderName: string;
  pinnedHeaders: PinnedHeaders;
}

export interface PersistedAppPayload {
  appVersion: string;
  exportedAt: string;
  tasks: TaskItem[];
  completedHistory: CompletedHistoryItem[];
  activityLogs: ActivityLogItem[];
  deletedIds: Record<string, string>;
  sentNotifications: Record<string, string>;
  inAppNotifications: InAppNotification[];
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
  startDate: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM or null if all-day
  endDate: string;
  endTime: string | null;
  isAllDay: boolean;
}

export const DEFAULT_CATEGORIES: CategoryGroup[] = [
  { id: 'cat_kerja', name: 'Kerja', color: '#4f46e5', subcategories: ['Meeting', 'Laporan', 'Proyek'] },
  { id: 'cat_pribadi', name: 'Pribadi', color: '#0ea5e9', subcategories: ['Rumah', 'Belanja'] },
  { id: 'cat_keuangan', name: 'Keuangan', color: '#10b981', subcategories: ['Tagihan', 'Investasi', 'Pajak'] },
  { id: 'cat_kesehatan', name: 'Kesehatan', color: '#ef4444', subcategories: ['Olahraga', 'Medis'] },
  { id: 'cat_belajar', name: 'Belajar', color: '#f59e0b', subcategories: ['Kursus', 'Membaca'] },
  { id: 'cat_umum', name: 'Umum', color: '#64748b', subcategories: [] },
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
