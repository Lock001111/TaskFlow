import React, { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownAZ,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpAZ,
  Bell,
  BookMarked,
  Calendar,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronsDown,
  ChevronsUp,
  Clock,
  Cloud,
  Columns3,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  GripVertical,
  Hash,
  ListOrdered,
  LogOut,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  Settings2,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';

const CATEGORY_COLOR_PRESETS = [
  '#4f46e5',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
  '#64748b',
];

const FLOATING_ACTION_ICONS: Record<FloatingBarActionId, React.ComponentType<{ className?: string }>> = {
  bulk: CheckSquare,
  density: Rows3,
  viewMode: Columns3,
  filterPanel: SlidersHorizontal,
  overdue: AlertTriangle,
  today: Sun,
  tomorrow: CalendarClock,
  dayAfterTomorrow: CalendarDays,
  inbox: Sparkles,
  quickAdd: Zap,
  reset: RotateCcw,
  pagination: ArrowLeftRight,
  scrollTop: ArrowUp,
};
import {
  ALL_FLOATING_BAR_ACTIONS,
  APP_VERSION,
  DEFAULT_FLOATING_BAR_ACTIONS,
  MAX_CATEGORIES,
  MAX_CATEGORY_LEN,
  MAX_NOTIF_TEMPLATES,
  type CategoryGroup,
  type CompletedHistoryItem,
  type FloatingBarActionId,
  type GoogleCalendarInfo,
  type InternalBackupEntry,
  type NotificationTemplate,
  type QuickAddDefaultTimeMode,
  type SettingsTab,
  type TaskItem,
  type WorkspaceSettings,
} from '../types/taskflow';
import type { ExportScope } from '../lib/exportImport';
import {
  formatDisplayDate,
  formatSnoozeLabel,
  getPriorityMeta,
  hasValidDeadline,
  hasValidReminder,
  resolveQuickAddDefaultDateTime,
  sortSubcategoriesAlpha,
} from '../lib/utils';
import {
  detectAppRuntimeMode,
  getStoredWidgetSnapshot,
} from '../lib/nativeBridge';
import {
  getDefaultConfiguredGithubRepo,
  getEffectiveInstalledVersion,
  normalizeGithubRepo,
  type AppUpdateInfo,
} from '../lib/appUpdater';
import { isCapacitorNativeRuntime } from '../lib/notifications';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';
import { HashtagManagerPanel } from './HashtagManagerModal';

interface SettingsViewProps {
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  pinned: boolean;
  onTogglePin: () => void;
  user: User | null;
  isSigningIn: boolean;
  isCalendarConnected: boolean;
  calendars: GoogleCalendarInfo[];
  settings: WorkspaceSettings;
  tasks: TaskItem[];
  completedHistory?: CompletedHistoryItem[];
  archivedHistory?: CompletedHistoryItem[];
  knownTags?: string[];
  internalBackups: InternalBackupEntry[];
  pushPermission: NotificationPermission | 'unsupported';
  onGoogleSignIn: () => void;
  onConnectGoogleCalendar: () => void;
  onGoogleSignOut: () => void;
  onForceCloudSync: () => void;
  onToggleCalendarSelection: (calId: string) => void;
  onSetTargetCalendar: (calId: string) => void;
  onRefreshCalendars: () => void;
  onAddCategory: (name: string, color: string) => void;
  onRenameCategory: (catId: string, newName: string) => void;
  onUpdateCategoryColor: (catId: string, color: string) => void;
  onDeleteCategory: (catId: string) => void;
  onReorderCategories?: (categories: CategoryGroup[]) => void;
  onAddSubcategory: (catId: string, subName: string) => void;
  onRenameSubcategory: (catId: string, oldSub: string, newSub: string) => void;
  onDeleteSubcategory: (catId: string, subName: string) => void;
  onUpdateCategorySnooze?: (catId: string, minutes: number | null) => void;
  onUpdateSubcategorySnooze?: (catId: string, subName: string, minutes: number | null) => void;
  onAddCategoryTag: (catId: string, tag: string) => void;
  onDeleteCategoryTag: (catId: string, tag: string) => void;
  onAddManagedTag?: (rawTag: string) => void;
  onRenameManagedTag?: (oldTag: string, newRawTag: string) => void;
  onDeleteManagedTag?: (tag: string) => void;
  onFilterByTagInTasks?: (tag: string) => void;
  onAddNotifTemplate: (val: number, unit: 'days' | 'hours' | 'minutes') => void;
  onToggleNotifTemplateFlag: (
    id: string,
    field: 'enabled' | 'defaultChecked',
    val: boolean
  ) => void;
  onDeleteNotifTemplate: (id: string) => void;
  onUpdateSettings: (partial: Partial<WorkspaceSettings>) => void;
  onRequestPushPermission: () => void;
  onTestUrgentPush: () => void;
  onTestReminderPush?: () => void;
  bgPushStatus?: {
    periodicSyncRegistered: boolean;
    fcmSupported: boolean;
    fcmToken: string | null;
    error?: string;
  } | null;
  onActivateBackgroundPush: () => void;
  onOpenTemplateModal: () => void;
  onOpenQuickPresetModal: () => void;
  onOpenQuickCategoryFilterModal?: () => void;
  detailCategoryName?: string | null;
  detailCategoryZIndex?: number;
  onDetailCategoryNameChange?: (name: string | null) => void;
  registerInlineCancel?: (id: string, onCancel: () => void) => () => void;
  onOpenExportPreview: (
    type: 'excel' | 'pdf',
    title: string,
    scope: ExportScope,
    author: string
  ) => void;
  onDownloadExcelTemplate: () => void;
  onImportExcelFile: (file: File) => void;
  onRunFullBackup: (trigger: string, writeLocal: boolean) => void;
  onPickBackupFolder: () => void;
  onClearBackupFolder: () => void;
  onRestoreInternalBackup: (id: string) => void;
  onDownloadInternalBackup: (id: string) => void;
  onDeleteInternalBackup: (id: string) => void;
  onImportJsonBackup: (file: File) => void;
  onEditTask?: (taskId: string) => void;
  trashedCount?: number;
  onOpenTrash?: () => void;
  onRunAutoArchiveNow?: () => void;
  apkUpdateChecking?: boolean;
  availableApkUpdate?: AppUpdateInfo | null;
  apkUpdateLastCheckedAt?: string | null;
  apkUpdateError?: string | null;
  webSwUpdateAvailable?: boolean;
  dismissedWebVersion?: string;
  onClearDismissedWebVersion?: () => void;
  onCheckApkUpdate?: (manual?: boolean) => void;
  onOpenApkUpdateModal?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  activeTab,
  onTabChange,
  pinned,
  onTogglePin,
  user,
  isSigningIn,
  isCalendarConnected,
  calendars,
  settings,
  tasks,
  completedHistory = [],
  archivedHistory = [],
  knownTags = [],
  internalBackups,
  pushPermission,
  onGoogleSignIn,
  onConnectGoogleCalendar,
  onGoogleSignOut,
  onForceCloudSync,
  onToggleCalendarSelection,
  onSetTargetCalendar,
  onRefreshCalendars,
  onAddCategory,
  onRenameCategory,
  onUpdateCategoryColor,
  onDeleteCategory,
  onReorderCategories,
  onAddSubcategory,
  onRenameSubcategory,
  onDeleteSubcategory,
  onUpdateCategorySnooze,
  onUpdateSubcategorySnooze,
  onAddCategoryTag,
  onDeleteCategoryTag,
  onAddManagedTag,
  onRenameManagedTag,
  onDeleteManagedTag,
  onFilterByTagInTasks,
  onAddNotifTemplate,
  onToggleNotifTemplateFlag,
  onDeleteNotifTemplate,
  onUpdateSettings,
  onRequestPushPermission,
  onTestUrgentPush,
  onTestReminderPush,
  bgPushStatus,
  onActivateBackgroundPush,
  onOpenTemplateModal,
  onOpenQuickPresetModal,
  onOpenQuickCategoryFilterModal,
  detailCategoryName: controlledDetailCategoryName,
  detailCategoryZIndex,
  onDetailCategoryNameChange,
  registerInlineCancel,
  onOpenExportPreview,
  onDownloadExcelTemplate,
  onImportExcelFile,
  onRunFullBackup,
  onPickBackupFolder,
  onClearBackupFolder,
  onRestoreInternalBackup,
  onDownloadInternalBackup,
  onDeleteInternalBackup,
  onImportJsonBackup,
  onEditTask,
  trashedCount = 0,
  onOpenTrash,
  onRunAutoArchiveNow,
  apkUpdateChecking = false,
  availableApkUpdate = null,
  apkUpdateLastCheckedAt = null,
  apkUpdateError = null,
  webSwUpdateAvailable = false,
  dismissedWebVersion = '',
  onClearDismissedWebVersion,
  onCheckApkUpdate,
  onOpenApkUpdateModal,
}) => {
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#4f46e5');
  const [subInputs, setSubInputs] = useState<Record<string, string>>({});
  const [tagInputs, setTagInputs] = useState<Record<string, string>>({});
  const [localDetailCategoryName, setLocalDetailCategoryName] = useState<string | null>(null);
  const detailCategoryName =
    controlledDetailCategoryName !== undefined ? controlledDetailCategoryName : localDetailCategoryName;
  const setDetailCategoryName = (name: string | null) => {
    if (onDetailCategoryNameChange) onDetailCategoryNameChange(name);
    else setLocalDetailCategoryName(name);
  };
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null);
  const [renamingText, setRenamingText] = useState('');
  const [editingColorCatId, setEditingColorCatId] = useState<string | null>(null);
  const [editingColorValue, setEditingColorValue] = useState('#4f46e5');
  const [renamingSub, setRenamingSub] = useState<{ catId: string; oldSub: string } | null>(null);
  const [renamingSubText, setRenamingSubText] = useState('');
  const [snoozeTargetCatId, setSnoozeTargetCatId] = useState<string>(
    () => settings.categories[0]?.id || ''
  );
  const [snoozeTargetSub, setSnoozeTargetSub] = useState<string>('');
  const [snoozeRuleMinutes, setSnoozeRuleMinutes] = useState<number>(30);
  const [catReorderMode, setCatReorderMode] = useState(false);
  const [draggingCatId, setDraggingCatId] = useState<string | null>(null);
  const [dragOverCatId, setDragOverCatId] = useState<string | null>(null);

  useEffect(() => {
    if (
      settings.categories.length > 0 &&
      !settings.categories.some((c) => c.id === snoozeTargetCatId)
    ) {
      setSnoozeTargetCatId(settings.categories[0].id);
      setSnoozeTargetSub('');
    }
  }, [settings.categories, snoozeTargetCatId]);

  useEffect(() => {
    if (activeTab !== 'categories') {
      setRenamingCatId(null);
      setEditingColorCatId(null);
      setRenamingSub(null);
      setCatReorderMode(false);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!renamingCatId || !registerInlineCancel) return;
    return registerInlineCancel('settings_rename_cat', () => {
      setRenamingCatId(null);
      setRenamingText('');
    });
  }, [renamingCatId, registerInlineCancel]);

  useEffect(() => {
    if (!editingColorCatId || !registerInlineCancel) return;
    return registerInlineCancel('settings_edit_cat_color', () => {
      setEditingColorCatId(null);
    });
  }, [editingColorCatId, registerInlineCancel]);

  useEffect(() => {
    if (!renamingSub || !registerInlineCancel) return;
    return registerInlineCancel('settings_rename_sub', () => {
      setRenamingSub(null);
      setRenamingSubText('');
    });
  }, [renamingSub, registerInlineCancel]);

  const [newTplVal, setNewTplVal] = useState(5);
  const [newTplUnit, setNewTplUnit] = useState<'days' | 'hours' | 'minutes'>('days');

  const defaultAuthor = user?.displayName || user?.email || 'Pengguna TaskFlow Pro';
  const lastAutoAuthorRef = useRef<string>(defaultAuthor);
  const [exportTitle, setExportTitle] = useState('Laporan Jadwal & Tugas TaskFlow Pro');
  const [exportScope, setExportScope] = useState<ExportScope>('all_with_history');
  const [exportAuthor, setExportAuthor] = useState(defaultAuthor);

  useEffect(() => {
    const nextAuto = user?.displayName || user?.email || 'Pengguna TaskFlow Pro';
    setExportAuthor((prev) =>
      !prev || prev === lastAutoAuthorRef.current || prev === 'Pengguna TaskFlow Pro'
        ? nextAuto
        : prev
    );
    lastAutoAuthorRef.current = nextAuto;
  }, [user?.uid, user?.displayName, user?.email]);

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: 'General', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'categories', label: 'Kategori & Tunda', icon: <Tag className="w-3.5 h-3.5" /> },
    { id: 'sync', label: 'Cloud Sync & PWA', icon: <Cloud className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: 'Google Calendar', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'notifications', label: 'Push Notifikasi', icon: <Bell className="w-3.5 h-3.5" /> },
    { id: 'export', label: 'Ekspor & Impor', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
    { id: 'backup', label: 'Backup & Restore', icon: <Database className="w-3.5 h-3.5" /> },
  ];

  const handleSortCategoriesAlpha = (direction: 'asc' | 'desc') => {
    if (!onReorderCategories || settings.categories.length < 2) return;
    const sorted = [...settings.categories].sort((a, b) => {
      const cmp = a.name.trim().localeCompare(b.name.trim(), 'id', { sensitivity: 'base' });
      return direction === 'asc' ? cmp : -cmp;
    });
    onReorderCategories(sorted);
  };

  const handleMoveCategory = (catId: string, direction: 'top' | 'up' | 'down' | 'bottom') => {
    if (!onReorderCategories) return;
    const idx = settings.categories.findIndex((c) => c.id === catId);
    if (idx < 0) return;
    const next = [...settings.categories];
    const [moved] = next.splice(idx, 1);
    if (direction === 'top') {
      if (idx === 0) return;
      next.unshift(moved);
    } else if (direction === 'bottom') {
      if (idx === settings.categories.length - 1) return;
      next.push(moved);
    } else if (direction === 'up') {
      if (idx <= 0) return;
      next.splice(idx - 1, 0, moved);
    } else if (direction === 'down') {
      if (idx >= settings.categories.length - 1) return;
      next.splice(idx + 1, 0, moved);
    }
    onReorderCategories(next);
  };

  const handleDropCategory = (targetCatId: string) => {
    if (!onReorderCategories || !draggingCatId || draggingCatId === targetCatId) {
      setDraggingCatId(null);
      setDragOverCatId(null);
      return;
    }
    const fromIdx = settings.categories.findIndex((c) => c.id === draggingCatId);
    const toIdx = settings.categories.findIndex((c) => c.id === targetCatId);
    if (fromIdx < 0 || toIdx < 0) {
      setDraggingCatId(null);
      setDragOverCatId(null);
      return;
    }
    const next = [...settings.categories];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onReorderCategories(next);
    setDraggingCatId(null);
    setDragOverCatId(null);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
      {/* Grid-Wrapped Tabs Bar (no horizontal scroll on mobile) */}
      <div
        className={`px-3 sm:px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 rounded-t-xl ${
          pinned ? 'lg:sticky lg:top-16 z-20 shadow-md' : ''
        }`}
      >
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-1 flex-1 min-w-0">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                activeTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 bg-white/50 sm:bg-transparent dark:bg-slate-900/40 sm:dark:bg-transparent border border-slate-200/60 sm:border-transparent dark:border-slate-800/60 sm:dark:border-transparent hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="shrink-0">{t.icon}</span>
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onTogglePin}
          title={pinned ? 'Lepas sematan header' : 'Sematkan header'}
          className={`hidden lg:inline-flex p-2 rounded-lg border cursor-pointer transition-colors shrink-0 ${
            pinned
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          <Pin className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3.5 sm:p-5 space-y-4 sm:space-y-5">
        {/* TAB 1: CLOUD SYNC & PWA */}
        {activeTab === 'sync' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Sinkronisasi Cloud Real-Time
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Masuk dengan akun Google Anda agar seluruh tugas, riwayat, kategori, dan pengaturan langsung tersinkron otomatis antar PC dan HP secara real-time.
                  </p>
                </div>
                {user ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onForceCloudSync}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Sync Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={onGoogleSignOut}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer min-h-[36px]"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Keluar
                    </button>
                  </div>
                ) : (
                  <GoogleSignInButton onClick={onGoogleSignIn} disabled={isSigningIn} />
                )}
              </div>

              <div className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                <div>
                  Status:{' '}
                  {user ? (
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      Terhubung sebagai {user.email || user.displayName}
                    </strong>
                  ) : (
                    <strong className="text-slate-600 dark:text-slate-400">
                      Penyimpanan Lokal (Offline-First)
                    </strong>
                  )}
                </div>
                <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                  Terakhir sync:{' '}
                  {settings.lastSyncAt
                    ? new Date(settings.lastSyncAt).toLocaleString('id-ID')
                    : '-'}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Instalasi Aplikasi Mandiri (PWA)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Pasang TaskFlow Pro di Windows, Mac, Android, atau iOS agar dapat diakses cepat dan tetap bekerja saat offline.
                  </p>
                </div>
                <PWAInstallButton variant="settings" />
              </div>
            </div>

            {/* Native Companion & Android Widget Bridge Readiness */}
            {(() => {
              const runtimeMode = detectAppRuntimeMode();
              const snap = getStoredWidgetSnapshot();
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        Kesiapan Native Companion & Widget Android
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {runtimeMode === 'capacitor-native'
                          ? 'Aplikasi berjalan di mode Android Hybrid (Capacitor). Tersedia 3 pilihan Widget Layar Utama (Daftar Tugas, Fokus Ringkas, & Catat Cepat) dengan opsi filter, tema terang/gelap, dan tombol + Catat Cepat.'
                          : 'Bridge snapshot fokus harian & antrean quick-capture sudah aktif untuk 3 pilihan Widget Android (Daftar Tugas, Fokus Ringkas, & Catat Cepat).'}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                      Mode:{' '}
                      {runtimeMode === 'capacitor-native'
                        ? 'Android Native (Capacitor)'
                        : runtimeMode === 'pwa-standalone'
                        ? 'PWA Standalone'
                        : 'PWA Browser'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500">Fokus Hari Ini</div>
                      <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {snap ? snap.todayActiveCount : 0} tugas
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500">Terlambat</div>
                      <div className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                        {snap ? snap.overdueCount : 0} tugas
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500">Inbox Cepat</div>
                      <div className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                        {snap ? snap.inboxPendingCount : 0} tugas
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-800 dark:text-slate-100">
                  Versi Aplikasi TaskFlow Pro
                </span>
                <span className="px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                  v{getEffectiveInstalledVersion()}
                </span>
                {availableApkUpdate?.hasUpdate && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold tabular-nums">
                    Baru: v{availableApkUpdate.latestVersion}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {availableApkUpdate?.hasUpdate && onOpenApkUpdateModal ? (
                  <button
                    type="button"
                    onClick={onOpenApkUpdateModal}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Update v{availableApkUpdate.latestVersion}
                  </button>
                ) : (
                  onCheckApkUpdate && (
                    <button
                      type="button"
                      disabled={apkUpdateChecking}
                      onClick={() => onCheckApkUpdate(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${apkUpdateChecking ? 'animate-spin' : ''}`} />
                      Cek Update
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: GOOGLE CALENDAR */}
        {activeTab === 'calendar' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Integrasi Google Calendar
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Tampilkan agenda Google Calendar di Kalender TaskFlow Pro, kirim tugas berbatas waktu ke kalender Anda, atau ubah acara kalender menjadi tugas.
                  </p>
                </div>
                {isCalendarConnected ? (
                  <button
                    type="button"
                    onClick={onRefreshCalendars}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Muat Ulang Kalender
                  </button>
                ) : (
                  <GoogleSignInButton
                    onClick={onConnectGoogleCalendar}
                    disabled={isSigningIn}
                    label="Hubungkan Google Calendar"
                  />
                )}
              </div>

              {isCalendarConnected && (
                <div className="space-y-3 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Kalender Tujuan Saat Mengirim Tugas
                    </label>
                    <select
                      value={settings.targetCalendarId || 'primary'}
                      onChange={(e) => onSetTargetCalendar(e.target.value)}
                      className="w-full max-w-md px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
                    >
                      {calendars
                        .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.summary} {c.primary ? '(Utama)' : ''}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                      Kalender yang Ditampilkan di Tampilan Jadwal:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {calendars.map((c) => {
                        const checked = (settings.selectedCalendarIds || ['primary']).includes(
                          c.id
                        );
                        return (
                          <label
                            key={c.id}
                            className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer text-xs"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => onToggleCalendarSelection(c.id)}
                              className="rounded border-slate-300 text-indigo-600"
                            />
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: c.backgroundColor || '#4f46e5' }}
                            />
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {c.summary} {c.primary ? '(Utama)' : ''}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Two-Way Sync & Per-Category Calendar Mapping */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.twoWayCalendarSync !== false}
                        onChange={(e) =>
                          onUpdateSettings({ twoWayCalendarSync: e.target.checked })
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>
                        Aktifkan mode perbandingan sinkronisasi 2 arah (deteksi perubahan tanggal/judul dari Google Calendar)
                      </span>
                    </label>

                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Pemetaan Kalender Target per Kategori (Opsional):
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {settings.categories.map((cat) => (
                          <div
                            key={cat.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                          >
                            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 truncate">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: cat.color }}
                              />
                              {cat.name}
                            </span>
                            <select
                              value={settings.categoryCalendarMap?.[cat.name] || ''}
                              onChange={(e) => {
                                const nextMap = { ...(settings.categoryCalendarMap || {}) };
                                if (e.target.value) nextMap[cat.name] = e.target.value;
                                else delete nextMap[cat.name];
                                onUpdateSettings({ categoryCalendarMap: nextMap });
                              }}
                              className="w-full sm:w-auto sm:max-w-[180px] px-2.5 py-1.5 sm:py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-[11px]"
                            >
                              <option value="">Default Target</option>
                              {calendars
                                .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
                                .map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.summary}
                                  </option>
                                ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: GENERAL (PRODUCTIVITY TOOLS, QUICK ADD, FLOATING TOOLBAR & APK UPDATE) */}
        {activeTab === 'general' && (
          <div className="space-y-6">
            {/* Subjudul 1: Alat Produktivitas & Template */}
            <section className="space-y-3">
              <div className="pb-2 border-b border-slate-200/80 dark:border-slate-800">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  1. Alat Produktivitas &amp; Template
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                  <BookMarked className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Template Tugas, Catat Cepat &amp; Preset Filter
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Kelola template checklist, kata pemicu catat cepat, dan tombol preset filter satu-klik.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <BookMarked className="w-4 h-4 text-indigo-600" />
                    Template Tugas ({settings.taskTemplates?.length || 0})
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Checklist siap pakai agar tugas rutin dapat dibuat dalam 1 klik.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenTemplateModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <BookMarked className="w-3.5 h-3.5" />
                  Kelola Template
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Settings2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    Tombol Catat Cepat ({(settings.quickAddPresets || []).filter((p) => p.enabled).length} aktif)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Susun urutan, atur kata pemicu, dan bedakan Deadline vs Pengingat.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenQuickPresetModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Atur Tombol Cepat
                </button>
              </div>

              {onOpenQuickCategoryFilterModal && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Tag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Preset Tombol Filter Cepat ({(settings.quickCategoryFilters || []).filter((q) => q.enabled).length} aktif)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Tombol kustom satu-klik untuk memfilter kombinasi kategori, status, prioritas, hashtag, periode, inbox, sorting, atau tampilan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenQuickCategoryFilterModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5" />
                    Atur Preset Filter
                  </button>
                </div>
              )}
              </div>
            </section>

            {/* Subjudul 2: Pengaturan Catat Cepat */}
            <section className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div className="pb-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  2. Pengaturan Catat Cepat
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-500" />
                  Jadwal &amp; Jam Default Input Cepat
                </h2>
              </div>

              {/* Quick-Add Default Time Settings */}
              {(() => {
                const mode: QuickAddDefaultTimeMode = settings.quickAddDefaultTimeMode || 'fixed';
                const fixedVal = settings.quickAddDefaultTimeFixed || '09:00';
                const offsetVal = Math.max(1, Math.min(1440, settings.quickAddDefaultTimeOffsetMinutes || 60));
                const preview = resolveQuickAddDefaultDateTime({
                  quickAddDefaultTimeMode: mode,
                  quickAddDefaultTimeFixed: fixedVal,
                  quickAddDefaultTimeOffsetMinutes: offsetVal,
                });
                const modeOptions: { id: QuickAddDefaultTimeMode; label: string; desc: string }[] = [
                  { id: 'fixed', label: 'Jam Tetap', desc: 'Misal 09:00' },
                  { id: 'now', label: 'Saat Ditulis', desc: 'Jam saat ini' },
                  { id: 'plus_1h', label: '+1 Jam', desc: '1 jam lagi' },
                  { id: 'plus_2h', label: '+2 Jam', desc: '2 jam lagi' },
                  { id: 'plus_3h', label: '+3 Jam', desc: '3 jam lagi' },
                  { id: 'custom_offset', label: 'Kustom Menit', desc: '+N menit' },
                ];
                return (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          Jam Default Catat Cepat (Deadline &amp; Reminder)
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Menentukan jam otomatis saat Anda menulis tanggal tanpa menyebutkan jam (berlaku juga di Widget Android &amp; Form Tambah Tugas).
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums shrink-0">
                        Preview: {formatDisplayDate(preview.date, preview.time)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                      {modeOptions.map((opt) => {
                        const active = mode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdateSettings({ quickAddDefaultTimeMode: opt.id })}
                            className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                            }`}
                          >
                            <div className="text-[11px] font-bold leading-tight">{opt.label}</div>
                            <div className={`text-[10px] mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-400 dark:text-slate-500'}`}>
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {mode === 'fixed' && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Pilih Jam Tetap:
                        </label>
                        <input
                          type="time"
                          value={fixedVal}
                          onChange={(e) =>
                            onUpdateSettings({ quickAddDefaultTimeFixed: e.target.value || '09:00' })
                          }
                          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                      </div>
                    )}

                    {mode === 'custom_offset' && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Tambah menit dari saat ditulis:
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          value={offsetVal}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(1440, Math.round(Number(e.target.value) || 60)));
                            onUpdateSettings({ quickAddDefaultTimeOffsetMinutes: v });
                          }}
                          className="w-24 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          menit (maks. 1440)
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>

            {/* Subjudul 3: Toolbar Navigasi Melayang */}
            <section className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div className="pb-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  3. Toolbar Navigasi Melayang
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Aksi Cepat Saat Halaman Di-Scroll
                </h2>
              </div>
            {(() => {
              const fbEnabled = settings.floatingBarEnabled !== false;
              const fbShowLabels = settings.floatingBarShowLabels !== false;
              const fbQuickFilterIds = Array.isArray(settings.floatingBarQuickFilterIds)
                ? settings.floatingBarQuickFilterIds
                : [];
              const activeQuickFilters = (settings.quickCategoryFilters || [])
                .filter((q) => q.enabled)
                .sort((a, b) => a.order - b.order);
              const hasActiveQuickFilters = fbQuickFilterIds.some((id) =>
                activeQuickFilters.some((q) => q.id === id)
              );
              const fbActions: FloatingBarActionId[] = Array.isArray(settings.floatingBarActions)
                ? settings.floatingBarActions.length > 0 || hasActiveQuickFilters
                  ? settings.floatingBarActions
                  : [...DEFAULT_FLOATING_BAR_ACTIONS]
                : [...DEFAULT_FLOATING_BAR_ACTIONS];

              const toggleAction = (id: FloatingBarActionId) => {
                const exists = fbActions.includes(id);
                const next = exists
                  ? fbActions.filter((a) => a !== id)
                  : [...fbActions, id];
                if (next.length === 0 && !hasActiveQuickFilters) return;
                onUpdateSettings({ floatingBarActions: next });
              };

              const toggleQuickFilterInBar = (filterId: string) => {
                const exists = fbQuickFilterIds.includes(filterId);
                const next = exists
                  ? fbQuickFilterIds.filter((id) => id !== filterId)
                  : [...fbQuickFilterIds, filterId];
                const nextHasQuick = next.some((id) =>
                  activeQuickFilters.some((q) => q.id === id)
                );
                if (!nextHasQuick && fbActions.length === 0) {
                  onUpdateSettings({
                    floatingBarQuickFilterIds: next,
                    floatingBarActions: [...DEFAULT_FLOATING_BAR_ACTIONS],
                  });
                  return;
                }
                onUpdateSettings({ floatingBarQuickFilterIds: next });
              };

              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                        Toolbar Navigasi Melayang (Saat Scroll ke Bawah)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Menampilkan tombol cepat di Daftar Tugas dan Fokus Hari Ini saat halaman di-scroll. Urutan tombol selalu tetap rapi.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer min-h-[36px]">
                      <input
                        type="checkbox"
                        checked={fbEnabled}
                        onChange={(e) => onUpdateSettings({ floatingBarEnabled: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>{fbEnabled ? 'Aktif' : 'Nonaktif'}</span>
                    </label>
                  </div>

                  {fbEnabled && (
                    <div className="space-y-3 pt-1 border-t border-slate-200/80 dark:border-slate-700/70">
                      {/* Display Mode */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                          Gaya Tampilan Tombol Melayang:
                        </span>
                        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateSettings({ floatingBarShowLabels: true })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                              fbShowLabels
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            Icon + Teks
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateSettings({ floatingBarShowLabels: false })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                              !fbShowLabels
                                ? 'bg-indigo-600 text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            Icon saja
                          </button>
                        </div>
                      </div>

                      {/* Core Floating Actions Grid with Icons */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Tombol Navigasi &amp; Aksi Utama
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {ALL_FLOATING_BAR_ACTIONS.map((act) => {
                            const checked = fbActions.includes(act.id);
                            const IconComp = FLOATING_ACTION_ICONS[act.id];
                            return (
                              <button
                                key={act.id}
                                type="button"
                                onClick={() => toggleAction(act.id)}
                                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs font-semibold cursor-pointer transition-colors min-h-[40px] ${
                                  checked
                                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                                      checked
                                        ? 'bg-white/20 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <IconComp className="w-3.5 h-3.5" />
                                  </span>
                                  <span className="truncate">{act.label}</span>
                                </span>
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                    checked
                                      ? 'bg-white text-indigo-600 border-white'
                                      : 'border-slate-300 dark:border-slate-600'
                                  }`}
                                >
                                  {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Enabled Quick Category Filters Selector */}
                      {activeQuickFilters.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/70">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            Tombol Preset Filter Cepat di Toolbar Melayang ({fbQuickFilterIds.filter((id) => activeQuickFilters.some((q) => q.id === id)).length} dipilih)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {activeQuickFilters.map((qf) => {
                              const checked = fbQuickFilterIds.includes(qf.id);
                              const qColor =
                                qf.color ||
                                settings.categories.find((c) => c.name.toLowerCase() === qf.category?.toLowerCase())?.color ||
                                '#10b981';
                              return (
                                <button
                                  key={qf.id}
                                  type="button"
                                  onClick={() => toggleQuickFilterInBar(qf.id)}
                                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs font-semibold cursor-pointer transition-colors min-h-[40px] ${
                                    checked
                                      ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                                        checked
                                          ? 'bg-white/20 text-white'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      <Tag className="w-3.5 h-3.5" />
                                    </span>
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                                      style={{ backgroundColor: qColor }}
                                    />
                                    <span className="truncate">{qf.label}</span>
                                  </span>
                                  <span
                                    className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                                      checked
                                        ? 'bg-white text-emerald-600 border-white'
                                        : 'border-slate-300 dark:border-slate-600'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            </section>

            {/* Subjudul 4: Aplikasi & Pembaruan Versi */}
            <section className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div className="pb-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  4. {isCapacitorNativeRuntime() ? 'Aplikasi & Pembaruan APK' : 'Versi Web App & Pembaruan GitHub'}
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Versi Aplikasi &amp; Cek Update Otomatis
                </h2>
              </div>
            {(() => {
              const isNativeAndroid = isCapacitorNativeRuntime();
              const installedVer = getEffectiveInstalledVersion();
              const defaultRepo = getDefaultConfiguredGithubRepo();
              const configuredRepo = normalizeGithubRepo(settings.githubUpdateRepo) || defaultRepo;
              const autoCheckEnabled = settings.autoCheckApkUpdate !== false;
              const hasUpdate = Boolean(
                availableApkUpdate?.hasUpdate || (!isNativeAndroid && webSwUpdateAvailable)
              );
              const latestVer = availableApkUpdate?.latestVersion || installedVer;

              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          {isNativeAndroid
                            ? 'Pembaruan Aplikasi & APK (GitHub Release)'
                            : 'Pembaruan Web App & Sinkronisasi Versi GitHub'}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                          {isNativeAndroid ? 'Terpasang' : 'Versi Web'}: v{installedVer}
                        </span>
                        {hasUpdate && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold tabular-nums">
                            <Sparkles className="w-3 h-3" />
                            Update v{latestVer} tersedia
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isNativeAndroid
                          ? 'Periksa dan pasang APK versi terbaru langsung dari aplikasi tanpa mengunduh manual lewat browser.'
                          : 'Periksa update versi terbaru dari GitHub atau server web dan pilih apakah ingin memperbarui web sekarang atau menundanya.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onCheckApkUpdate && (
                        <button
                          type="button"
                          disabled={apkUpdateChecking}
                          onClick={() => onCheckApkUpdate(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-indigo-400 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${apkUpdateChecking ? 'animate-spin' : ''}`} />
                          {apkUpdateChecking ? 'Memeriksa...' : 'Cek Update Sekarang'}
                        </button>
                      )}
                      {hasUpdate && onOpenApkUpdateModal && (
                        <button
                          type="button"
                          onClick={onOpenApkUpdateModal}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                        >
                          {isNativeAndroid ? (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              Download &amp; Pasang v{latestVer}
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-3.5 h-3.5" />
                              Pilih Update v{latestVer}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoCheckEnabled}
                        onChange={(e) =>
                          onUpdateSettings({ autoCheckApkUpdate: e.target.checked })
                        }
                        className="mt-0.5 w-4 h-4 accent-indigo-600 rounded shrink-0 cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Cek update otomatis setiap aplikasi dibuka
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isNativeAndroid
                            ? 'Munculkan notifikasi otomatis saat ada versi APK baru di GitHub Release.'
                            : 'Munculkan notifikasi pilihan update saat ada versi baru di GitHub atau build web terbaru.'}
                        </div>
                      </div>
                    </label>

                    <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Repository GitHub Release (owner/repo)
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={settings.githubUpdateRepo || ''}
                        onChange={(e) =>
                          onUpdateSettings({ githubUpdateRepo: e.target.value })
                        }
                        placeholder={
                          defaultRepo
                            ? `Default build: ${defaultRepo}`
                            : 'Contoh: username/taskflow-pro'
                        }
                        className="w-full h-8 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                      />
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-1">
                        <span>
                          {configuredRepo
                            ? `Sumber aktif: ${configuredRepo}`
                            : 'Otomatis terisi saat dibangun lewat GitHub Actions.'}
                        </span>
                        {configuredRepo && (
                          <a
                            href={`https://github.com/${configuredRepo}/releases`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                          >
                            Releases <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {!isNativeAndroid && dismissedWebVersion && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 text-[11px] text-amber-800 dark:text-amber-200">
                      <span>Notifikasi otomatis untuk versi v{dismissedWebVersion} sedang diabaikan.</span>
                      {onClearDismissedWebVersion && (
                        <button
                          type="button"
                          onClick={onClearDismissedWebVersion}
                          className="font-bold underline cursor-pointer hover:text-amber-950 dark:hover:text-white"
                        >
                          Aktifkan lagi
                        </button>
                      )}
                    </div>
                  )}

                  {(apkUpdateLastCheckedAt || apkUpdateError || availableApkUpdate || (!isNativeAndroid && webSwUpdateAvailable)) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                      {apkUpdateError ? (
                        <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {apkUpdateError}
                        </span>
                      ) : hasUpdate ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 dark:text-indigo-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          {isNativeAndroid
                            ? `Versi baru v${latestVer} siap dipasang.`
                            : `Versi baru v${latestVer} tersedia (klik "Pilih Update" untuk memperbarui atau abaikan).`}
                        </span>
                      ) : availableApkUpdate ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Sudah menggunakan versi terbaru (v{installedVer}).
                        </span>
                      ) : (
                        <span />
                      )}
                      {apkUpdateLastCheckedAt && (
                        <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                          Terakhir dicek: {new Date(apkUpdateLastCheckedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            </section>
          </div>
        )}

        {/* TAB 2: KATEGORI, TUNDA NOTIFIKASI & HASHTAG */}
        {activeTab === 'categories' && (
          <div className="space-y-6">
            {/* Section 1: Category & Subcategory Management (Clean, without inline snooze clutter) */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    1. Kategori &amp; Subkategori
                  </span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                    <Tag className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Manajemen Kategori &amp; Subkategori
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Urutan kategori di sini berlaku sebagai urutan pengelompokan default di Daftar Tugas &amp; Fokus.
                  </p>
                </div>

                {onReorderCategories && settings.categories.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSortCategoriesAlpha('asc')}
                      title="Urutkan kategori otomatis sesuai abjad A ke Z"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-400 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                    >
                      <ArrowDownAZ className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Urut A→Z</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSortCategoriesAlpha('desc')}
                      title="Urutkan kategori otomatis sesuai abjad Z ke A"
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-400 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
                    >
                      <ArrowUpAZ className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Urut Z→A</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatReorderMode((v) => !v)}
                      title="Aktifkan mode atur urutan kategori secara manual"
                      className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                        catReorderMode
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                          : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:border-indigo-400'
                      }`}
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span>{catReorderMode ? 'Selesai Atur Urutan' : 'Atur Urutan Manual'}</span>
                    </button>
                  </div>
                )}
              </div>

              {catReorderMode && (
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/80 dark:bg-indigo-950/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-indigo-800 dark:text-indigo-200">
                  <span className="font-semibold">
                    Mode Urutan Manual aktif: gunakan tombol panah naik/turun (atau seret baris di desktop) untuk mengatur posisi prioritas kategori.
                  </span>
                  <button
                    type="button"
                    onClick={() => setCatReorderMode(false)}
                    className="px-2.5 py-1 rounded-md bg-indigo-600 text-white font-semibold cursor-pointer shrink-0"
                  >
                    Selesai
                  </button>
                </div>
              )}

              {/* Add Category Form */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  maxLength={MAX_CATEGORY_LEN}
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && settings.categories.length < MAX_CATEGORIES) {
                      const trimmed = newCatName.trim().slice(0, MAX_CATEGORY_LEN);
                      if (trimmed) {
                        onAddCategory(trimmed, newCatColor);
                        setNewCatName('');
                      }
                    }
                  }}
                  placeholder="Nama kategori baru..."
                  className="flex-1 min-w-[180px] h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="color"
                  value={newCatColor}
                  onChange={(e) => setNewCatColor(e.target.value)}
                  title="Pilih warna kategori baru"
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer p-0.5 shrink-0"
                />
                <button
                  type="button"
                  disabled={settings.categories.length >= MAX_CATEGORIES}
                  onClick={() => {
                    const trimmed = newCatName.trim().slice(0, MAX_CATEGORY_LEN);
                    if (trimmed) {
                      onAddCategory(trimmed, newCatColor);
                      setNewCatName('');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Kategori ({settings.categories.length}/{MAX_CATEGORIES})
                </button>
              </div>

              {/* Mobile & Tablet Card List (< lg) */}
              <div className="lg:hidden space-y-3">
                {settings.categories.map((c: CategoryGroup, catIdx: number) => {
                  const count = tasks.filter(
                    (t) => t.status === 'active' && t.category === c.name
                  ).length;
                  const sortedSubs = sortSubcategoriesAlpha(c.subcategories || []);
                  return (
                    <div
                      key={`m_${c.id}`}
                      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                        catReorderMode
                          ? 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/30 dark:bg-indigo-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                          {catReorderMode && (
                            <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-indigo-600 text-white text-[10.5px] font-bold tabular-nums shrink-0">
                              #{catIdx + 1}
                            </span>
                          )}
                        <button
                          type="button"
                          onClick={() => {
                            if (editingColorCatId === c.id) {
                              setEditingColorCatId(null);
                            } else {
                              setEditingColorCatId(c.id);
                              setEditingColorValue(c.color || '#4f46e5');
                              setRenamingCatId(null);
                              setRenamingSub(null);
                            }
                          }}
                          title="Ubah warna kategori"
                          aria-label={`Ubah warna kategori ${c.name}`}
                          className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 shrink-0 cursor-pointer hover:ring-2 hover:ring-indigo-400"
                          style={{ backgroundColor: c.color }}
                        />
                        {renamingCatId === c.id ? (
                          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[180px]">
                            <input
                              type="text"
                              autoFocus
                              maxLength={MAX_CATEGORY_LEN}
                              value={renamingText}
                              onChange={(e) => setRenamingText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (renamingText.trim()) onRenameCategory(c.id, renamingText.trim());
                                  setRenamingCatId(null);
                                }
                              }}
                              className="flex-1 min-w-[120px] h-8 px-2.5 rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (renamingText.trim()) onRenameCategory(c.id, renamingText.trim());
                                setRenamingCatId(null);
                              }}
                              className="h-8 px-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingCatId(null)}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                              {c.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDetailCategoryName(c.name)}
                              title="Lihat detail ringkas tugas aktif"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums hover:border-indigo-400 cursor-pointer shrink-0"
                            >
                              {count} aktif
                            </button>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {catReorderMode && onReorderCategories ? (
                          <>
                            <button
                              type="button"
                              disabled={catIdx === 0}
                              onClick={() => handleMoveCategory(c.id, 'top')}
                              title="Pindahkan ke paling atas"
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                            >
                              <ChevronsUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={catIdx === 0}
                              onClick={() => handleMoveCategory(c.id, 'up')}
                              title="Naikkan urutan"
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={catIdx === settings.categories.length - 1}
                              onClick={() => handleMoveCategory(c.id, 'down')}
                              title="Turunkan urutan"
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={catIdx === settings.categories.length - 1}
                              onClick={() => handleMoveCategory(c.id, 'bottom')}
                              title="Pindahkan ke paling bawah"
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                            >
                              <ChevronsDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              title="Edit nama kategori"
                              onClick={() => {
                                setRenamingCatId(c.id);
                                setRenamingText(c.name);
                                setEditingColorCatId(null);
                                setRenamingSub(null);
                              }}
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Hapus kategori"
                              onClick={() => onDeleteCategory(c.id)}
                              className="w-8 h-8 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {editingColorCatId === c.id && (
                      <div className="p-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          Warna:
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {CATEGORY_COLOR_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setEditingColorValue(preset)}
                              aria-label={`Pilih warna ${preset}`}
                              className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                                editingColorValue.toLowerCase() === preset.toLowerCase()
                                  ? 'border-slate-900 dark:border-white scale-110'
                                  : 'border-transparent'
                              }`}
                              style={{ backgroundColor: preset }}
                            />
                          ))}
                          <input
                            type="color"
                            value={editingColorValue}
                            onChange={(e) => setEditingColorValue(e.target.value)}
                            className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                          />
                        </div>
                        <div className="flex items-center gap-1.5 ml-auto">
                          <button
                            type="button"
                            onClick={() => setEditingColorCatId(null)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateCategoryColor(c.id, editingColorValue);
                              setEditingColorCatId(null);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Simpan
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                      <div className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">
                        Subkategori (Urut Abjad)
                      </div>
                      {sortedSubs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {sortedSubs.map((sn) => {
                            const isEditingThisSub =
                              renamingSub?.catId === c.id && renamingSub.oldSub === sn;
                            if (isEditingThisSub) {
                              return (
                                <div
                                  key={sn}
                                  className="inline-flex items-center gap-1 p-1 rounded-lg border border-indigo-400 bg-white dark:bg-slate-900"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    maxLength={MAX_CATEGORY_LEN}
                                    value={renamingSubText}
                                    onChange={(e) => setRenamingSubText(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        if (renamingSubText.trim()) {
                                          onRenameSubcategory(c.id, sn, renamingSubText.trim());
                                        }
                                        setRenamingSub(null);
                                      }
                                    }}
                                    className="w-28 h-7 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (renamingSubText.trim()) {
                                        onRenameSubcategory(c.id, sn, renamingSubText.trim());
                                      }
                                      setRenamingSub(null);
                                    }}
                                    className="h-7 px-2 rounded bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    OK
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingSub(null)}
                                    className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              );
                            }
                            return (
                              <span
                                key={sn}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                              >
                                <span>{sn}</span>
                                <button
                                  type="button"
                                  title="Edit subkategori"
                                  onClick={() => {
                                    setRenamingSub({ catId: c.id, oldSub: sn });
                                    setRenamingSubText(sn);
                                    setRenamingCatId(null);
                                    setEditingColorCatId(null);
                                  }}
                                  className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Hapus subkategori"
                                  onClick={() => onDeleteSubcategory(c.id, sn)}
                                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex gap-1.5 pt-0.5">
                        <input
                          type="text"
                          value={subInputs[c.id] || ''}
                          onChange={(e) =>
                            setSubInputs((p) => ({ ...p, [c.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (subInputs[c.id] || '').trim()) {
                              onAddSubcategory(c.id, subInputs[c.id].trim());
                              setSubInputs((p) => ({ ...p, [c.id]: '' }));
                            }
                          }}
                          placeholder="+ Tambah subkategori..."
                          className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if ((subInputs[c.id] || '').trim()) {
                              onAddSubcategory(c.id, subInputs[c.id].trim());
                              setSubInputs((p) => ({ ...p, [c.id]: '' }));
                            }
                          }}
                          className="h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                        >
                          + Sub
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                      <div className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wide">
                        Hashtag Default (#)
                      </div>
                      {(c.tags || []).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {(c.tags || []).map((tg) => (
                            <span
                              key={tg}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-700 dark:text-emerald-300"
                            >
                              <Hash className="w-2.5 h-2.5" />
                              {tg}
                              <button
                                type="button"
                                onClick={() => onDeleteCategoryTag(c.id, tg)}
                                className="text-rose-500 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-1.5 pt-0.5">
                        <input
                          type="text"
                          value={tagInputs[c.id] || ''}
                          onChange={(e) =>
                            setTagInputs((p) => ({ ...p, [c.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && (tagInputs[c.id] || '').trim()) {
                              onAddCategoryTag(c.id, tagInputs[c.id].trim());
                              setTagInputs((p) => ({ ...p, [c.id]: '' }));
                            }
                          }}
                          placeholder="+ #tag default..."
                          className="flex-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if ((tagInputs[c.id] || '').trim()) {
                              onAddCategoryTag(c.id, tagInputs[c.id].trim());
                              setTagInputs((p) => ({ ...p, [c.id]: '' }));
                            }
                          }}
                          className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                        >
                          + #Tag
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= lg) */}
            <div className="hidden lg:block rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-900/40">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    {catReorderMode && <th className="py-2.5 px-3 text-left w-36">Urutan</th>}
                    <th className="py-2.5 px-3 text-left w-16">Warna</th>
                    <th className="py-2.5 px-3 text-left min-w-[150px]">Nama Kategori</th>
                    <th className="py-2.5 px-3 text-left min-w-[240px]">Subkategori (Urut Abjad)</th>
                    <th className="py-2.5 px-3 text-left min-w-[200px]">Hashtag Default</th>
                    <th className="py-2.5 px-3 text-left w-24">Aktif</th>
                    <th className="py-2.5 px-3 text-right w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {settings.categories.map((c: CategoryGroup, catIdx: number) => {
                    const count = tasks.filter(
                      (t) => t.status === 'active' && t.category === c.name
                    ).length;
                    const sortedSubs = sortSubcategoriesAlpha(c.subcategories || []);
                    const isDragTarget = dragOverCatId === c.id && draggingCatId !== c.id;
                    return (
                      <tr
                        key={c.id}
                        draggable={catReorderMode}
                        onDragStart={() => setDraggingCatId(c.id)}
                        onDragOver={(e) => {
                          if (!catReorderMode) return;
                          e.preventDefault();
                          if (dragOverCatId !== c.id) setDragOverCatId(c.id);
                        }}
                        onDrop={(e) => {
                          if (!catReorderMode) return;
                          e.preventDefault();
                          handleDropCategory(c.id);
                        }}
                        onDragEnd={() => {
                          setDraggingCatId(null);
                          setDragOverCatId(null);
                        }}
                        className={`align-top transition-colors ${
                          isDragTarget
                            ? 'bg-indigo-50 dark:bg-indigo-950/50 outline-2 outline-indigo-500'
                            : draggingCatId === c.id
                              ? 'opacity-50'
                              : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/20'
                        }`}
                      >
                        {catReorderMode && (
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <span
                                title="Seret baris untuk memindahkan"
                                className="text-slate-400 cursor-grab active:cursor-grabbing p-1"
                              >
                                <GripVertical className="w-3.5 h-3.5" />
                              </span>
                              <span className="inline-flex items-center justify-center min-w-[22px] h-6 px-1 rounded bg-indigo-600 text-white text-[10px] font-bold tabular-nums mr-0.5">
                                {catIdx + 1}
                              </span>
                              <button
                                type="button"
                                disabled={catIdx === 0}
                                onClick={() => handleMoveCategory(c.id, 'up')}
                                title="Naikkan"
                                className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={catIdx === settings.categories.length - 1}
                                onClick={() => handleMoveCategory(c.id, 'down')}
                                title="Turunkan"
                                className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-35 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        )}
                        <td className="py-3 px-3">
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (editingColorCatId === c.id) {
                                  setEditingColorCatId(null);
                                } else {
                                  setEditingColorCatId(c.id);
                                  setEditingColorValue(c.color || '#4f46e5');
                                  setRenamingCatId(null);
                                  setRenamingSub(null);
                                }
                              }}
                              title="Klik untuk ubah warna kategori"
                              className="w-6 h-6 rounded-md border border-slate-300 dark:border-slate-600 cursor-pointer hover:ring-2 hover:ring-indigo-400 block"
                              style={{ backgroundColor: c.color }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {renamingCatId === c.id ? (
                            <div className="space-y-1.5">
                              <input
                                type="text"
                                autoFocus
                                maxLength={MAX_CATEGORY_LEN}
                                value={renamingText}
                                onChange={(e) => setRenamingText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    if (renamingText.trim()) {
                                      onRenameCategory(c.id, renamingText.trim());
                                    }
                                    setRenamingCatId(null);
                                  }
                                }}
                                className="w-full h-8 px-2.5 rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (renamingText.trim()) {
                                      onRenameCategory(c.id, renamingText.trim());
                                    }
                                    setRenamingCatId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingCatId(null)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <span className="block py-1">{c.name}</span>
                              {editingColorCatId === c.id && (
                                <div className="p-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-slate-50 dark:bg-slate-900 space-y-2">
                                  <div className="flex flex-wrap items-center gap-1">
                                    {CATEGORY_COLOR_PRESETS.map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() => setEditingColorValue(preset)}
                                        aria-label={`Pilih warna ${preset}`}
                                        className={`w-4 h-4 rounded-full border-2 cursor-pointer ${
                                          editingColorValue.toLowerCase() === preset.toLowerCase()
                                            ? 'border-slate-900 dark:border-white scale-110'
                                            : 'border-transparent'
                                        }`}
                                        style={{ backgroundColor: preset }}
                                      />
                                    ))}
                                    <input
                                      type="color"
                                      value={editingColorValue}
                                      onChange={(e) => setEditingColorValue(e.target.value)}
                                      className="w-6 h-6 rounded border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onUpdateCategoryColor(c.id, editingColorValue);
                                        setEditingColorCatId(null);
                                      }}
                                      className="px-2 py-1 rounded bg-indigo-600 text-white text-[10.5px] font-semibold cursor-pointer"
                                    >
                                      Simpan
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingColorCatId(null)}
                                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 space-y-2">
                          {sortedSubs.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {sortedSubs.map((sn) => {
                                const isEditingThisSub =
                                  renamingSub?.catId === c.id && renamingSub.oldSub === sn;
                                if (isEditingThisSub) {
                                  return (
                                    <div
                                      key={sn}
                                      className="inline-flex items-center gap-1 p-1 rounded-md border border-indigo-400 bg-white dark:bg-slate-900"
                                    >
                                      <input
                                        type="text"
                                        autoFocus
                                        maxLength={MAX_CATEGORY_LEN}
                                        value={renamingSubText}
                                        onChange={(e) => setRenamingSubText(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            if (renamingSubText.trim()) {
                                              onRenameSubcategory(c.id, sn, renamingSubText.trim());
                                            }
                                            setRenamingSub(null);
                                          }
                                        }}
                                        className="w-28 h-6 px-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (renamingSubText.trim()) {
                                            onRenameSubcategory(c.id, sn, renamingSubText.trim());
                                          }
                                          setRenamingSub(null);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10.5px] font-semibold cursor-pointer"
                                      >
                                        OK
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setRenamingSub(null)}
                                        className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                      >
                                        Batal
                                      </button>
                                    </div>
                                  );
                                }
                                return (
                                  <span
                                    key={sn}
                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium"
                                  >
                                    <span>{sn}</span>
                                    <button
                                      type="button"
                                      title="Edit subkategori"
                                      onClick={() => {
                                        setRenamingSub({ catId: c.id, oldSub: sn });
                                        setRenamingSubText(sn);
                                        setRenamingCatId(null);
                                        setEditingColorCatId(null);
                                      }}
                                      className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      title="Hapus subkategori"
                                      onClick={() => onDeleteSubcategory(c.id, sn)}
                                      className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={subInputs[c.id] || ''}
                              onChange={(e) =>
                                setSubInputs((p) => ({ ...p, [c.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && (subInputs[c.id] || '').trim()) {
                                  onAddSubcategory(c.id, subInputs[c.id].trim());
                                  setSubInputs((p) => ({ ...p, [c.id]: '' }));
                                }
                              }}
                              placeholder="+ Subkategori..."
                              className="flex-1 min-w-[120px] h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if ((subInputs[c.id] || '').trim()) {
                                  onAddSubcategory(c.id, subInputs[c.id].trim());
                                  setSubInputs((p) => ({ ...p, [c.id]: '' }));
                                }
                              }}
                              className="h-8 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              + Sub
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 space-y-2">
                          {(c.tags || []).length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {(c.tags || []).map((tg) => (
                                <span
                                  key={tg}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                                >
                                  <Hash className="w-2.5 h-2.5" />
                                  {tg}
                                  <button
                                    type="button"
                                    onClick={() => onDeleteCategoryTag(c.id, tg)}
                                    className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={tagInputs[c.id] || ''}
                              onChange={(e) =>
                                setTagInputs((p) => ({ ...p, [c.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && (tagInputs[c.id] || '').trim()) {
                                  onAddCategoryTag(c.id, tagInputs[c.id].trim());
                                  setTagInputs((p) => ({ ...p, [c.id]: '' }));
                                }
                              }}
                              placeholder="+ #hashtag..."
                              className="flex-1 min-w-[110px] h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if ((tagInputs[c.id] || '').trim()) {
                                  onAddCategoryTag(c.id, tagInputs[c.id].trim());
                                  setTagInputs((p) => ({ ...p, [c.id]: '' }));
                                }
                              }}
                              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                            >
                              + #Tag
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 tabular-nums whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setDetailCategoryName(c.name)}
                            title="Klik untuk melihat detail ringkas tugas aktif kategori ini"
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:border-indigo-400 cursor-pointer"
                          >
                            {count} tugas
                          </button>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              title="Edit nama kategori"
                              onClick={() => {
                                setRenamingCatId(c.id);
                                setRenamingText(c.name);
                                setEditingColorCatId(null);
                                setRenamingSub(null);
                              }}
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Hapus kategori"
                              onClick={() => onDeleteCategory(c.id)}
                              className="w-8 h-8 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </section>

            {/* Section 2: Dedicated Notification Snooze Settings (Global + Custom Category/Subcategory Rules) */}
            <section className="space-y-3.5 pt-3 border-t-2 border-slate-200/80 dark:border-slate-800">
              <div className="pb-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  2. Pengaturan Tunda Notifikasi (Snooze)
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Default Global &amp; Aturan Kustom per Kategori / Subkategori
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pilih hanya kategori atau subkategori tertentu yang memerlukan waktu tunda berbeda dari pengaturan default global.
                </p>
              </div>

              {/* Global Snooze Defaults */}
              {(() => {
                const dlSnooze = settings.deadlineSnoozeMinutes ?? 15;
                const remSnooze = settings.reminderSnoozeMinutes ?? 60;
                const quickSnoozeOpts = [
                  { mins: 5, label: '5m' },
                  { mins: 10, label: '10m' },
                  { mins: 15, label: '15m' },
                  { mins: 30, label: '30m' },
                  { mins: 60, label: '1 Jam' },
                  { mins: 180, label: '3 Jam' },
                  { mins: 1440, label: 'Besok (24j)' },
                ];
                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-slate-50 dark:bg-slate-800/40 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                          Default Tunda Deadline
                        </span>
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          {formatSnoozeLabel(dlSnooze)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickSnoozeOpts.map((p) => (
                          <button
                            key={`cat_tab_dl_${p.mins}`}
                            type="button"
                            onClick={() => onUpdateSettings({ deadlineSnoozeMinutes: p.mins })}
                            className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                              dlSnooze === p.mins
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          Kustom (menit):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10080}
                          value={dlSnooze}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(10080, Math.round(Number(e.target.value) || 15)));
                            onUpdateSettings({ deadlineSnoozeMinutes: v });
                          }}
                          className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-teal-200/80 dark:border-teal-900/60 bg-slate-50 dark:bg-slate-800/40 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-teal-700 dark:text-teal-300">
                          Default Tunda Reminder
                        </span>
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          {formatSnoozeLabel(remSnooze)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickSnoozeOpts.map((p) => (
                          <button
                            key={`cat_tab_rem_${p.mins}`}
                            type="button"
                            onClick={() => onUpdateSettings({ reminderSnoozeMinutes: p.mins })}
                            className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                              remSnooze === p.mins
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-400'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          Kustom (menit):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10080}
                          value={remSnooze}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(10080, Math.round(Number(e.target.value) || 60)));
                            onUpdateSettings({ reminderSnoozeMinutes: v });
                          }}
                          className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Custom Rule Picker & Active Overrides List */}
              {(onUpdateCategorySnooze || onUpdateSubcategorySnooze) && (() => {
                const selectedCat =
                  settings.categories.find((c) => c.id === snoozeTargetCatId) ||
                  settings.categories[0] ||
                  null;
                const availableSubs = selectedCat
                  ? sortSubcategoriesAlpha(selectedCat.subcategories || [])
                  : [];

                const customRules: {
                  key: string;
                  catId: string;
                  catName: string;
                  catColor: string;
                  subName: string | null;
                  minutes: number;
                }[] = [];

                settings.categories.forEach((cat) => {
                  if (typeof cat.snoozeMinutes === 'number' && cat.snoozeMinutes > 0) {
                    customRules.push({
                      key: `cat_${cat.id}`,
                      catId: cat.id,
                      catName: cat.name,
                      catColor: cat.color || '#64748b',
                      subName: null,
                      minutes: cat.snoozeMinutes,
                    });
                  }
                  if (cat.subcategorySnoozeMinutes) {
                    Object.entries(cat.subcategorySnoozeMinutes).forEach(([sub, mins]) => {
                      if (typeof mins === 'number' && mins > 0) {
                        customRules.push({
                          key: `sub_${cat.id}_${sub}`,
                          catId: cat.id,
                          catName: cat.name,
                          catColor: cat.color || '#64748b',
                          subName: sub,
                          minutes: mins,
                        });
                      }
                    });
                  }
                });

                const rulePresets = [5, 10, 15, 30, 60, 120, 180, 1440];

                const handleSaveCustomSnoozeRule = () => {
                  if (!selectedCat) return;
                  const safeMins = Math.max(1, Math.min(10080, Math.round(snoozeRuleMinutes || 15)));
                  if (snoozeTargetSub && onUpdateSubcategorySnooze) {
                    onUpdateSubcategorySnooze(selectedCat.id, snoozeTargetSub, safeMins);
                  } else if (onUpdateCategorySnooze) {
                    onUpdateCategorySnooze(selectedCat.id, safeMins);
                  }
                };

                return (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                          Atur Tunda Kustom (Pilih Kategori / Subkategori)
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Hanya kategori/subkategori yang ditambahkan di sini yang memakai durasi khusus; selebihnya otomatis mengikuti default global.
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                        {customRules.length} aturan aktif
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      <label className="flex flex-col gap-1 min-w-0">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          1. Pilih Kategori
                        </span>
                        <select
                          value={selectedCat?.id || ''}
                          onChange={(e) => {
                            setSnoozeTargetCatId(e.target.value);
                            setSnoozeTargetSub('');
                          }}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                        >
                          {settings.categories.map((c) => (
                            <option key={`snz_pick_${c.id}`} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 min-w-0">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          2. Pilih Subkategori (Opsional)
                        </span>
                        <select
                          value={snoozeTargetSub}
                          onChange={(e) => setSnoozeTargetSub(e.target.value)}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100"
                        >
                          <option value="">Seluruh Kategori Ini</option>
                          {availableSubs.map((s) => (
                            <option key={`snz_sub_${s}`} value={s}>
                              Sub: {s}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex flex-col gap-1 min-w-0 sm:col-span-2 lg:col-span-1">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          3. Durasi Menit &amp; Simpan
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={10080}
                            value={snoozeRuleMinutes}
                            onChange={(e) =>
                              setSnoozeRuleMinutes(
                                Math.max(1, Math.min(10080, Math.round(Number(e.target.value) || 1)))
                              )
                            }
                            className="w-24 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={!selectedCat}
                            onClick={handleSaveCustomSnoozeRule}
                            className="flex-1 h-9 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Terapkan ({formatSnoozeLabel(snoozeRuleMinutes)})
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                        Pilih cepat:
                      </span>
                      {rulePresets.map((mins) => (
                        <button
                          key={`rule_preset_${mins}`}
                          type="button"
                          onClick={() => setSnoozeRuleMinutes(mins)}
                          className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                            snoozeRuleMinutes === mins
                              ? 'bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                          }`}
                        >
                          {formatSnoozeLabel(mins)}
                        </button>
                      ))}
                    </div>

                    {/* List of Active Custom Overrides */}
                    <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-700/70 space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Daftar Kategori / Subkategori dengan Tunda Kustom
                      </div>
                      {customRules.length === 0 ? (
                        <div className="px-3 py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 text-xs text-slate-500 dark:text-slate-400">
                          Belum ada aturan tunda kustom. Semua kategori dan subkategori saat ini memakai pengaturan Default Global.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {customRules.map((rule) => (
                            <div
                              key={rule.key}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: rule.catColor }}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {rule.catName}
                                    {rule.subName ? ` · ${rule.subName}` : ''}
                                  </div>
                                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                                    {rule.subName ? 'Khusus Subkategori' : 'Seluruh Kategori'}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                                  {formatSnoozeLabel(rule.minutes)}
                                </span>
                                <button
                                  type="button"
                                  title="Ubah durasi"
                                  onClick={() => {
                                    setSnoozeTargetCatId(rule.catId);
                                    setSnoozeTargetSub(rule.subName || '');
                                    setSnoozeRuleMinutes(rule.minutes);
                                  }}
                                  className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  title="Hapus aturan kustom (kembali ke default)"
                                  onClick={() => {
                                    if (rule.subName && onUpdateSubcategorySnooze) {
                                      onUpdateSubcategorySnooze(rule.catId, rule.subName, null);
                                    } else if (onUpdateCategorySnooze) {
                                      onUpdateCategorySnooze(rule.catId, null);
                                    }
                                  }}
                                  className="w-7 h-7 rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </section>

            {/* Section 3: Hashtag Management */}
            {onAddManagedTag && onRenameManagedTag && onDeleteManagedTag && (
              <section className="space-y-3 pt-3 border-t-2 border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    3. Daftar Hashtag
                  </span>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-2">
                    <Hash className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Manajemen #Hashtag
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Tambahkan, ubah nama, atau hapus hashtag secara terpusat. Hashtag di daftar ini otomatis terdeteksi di Catat Cepat tanpa menghapus kata dari judul tugas.
                  </p>
                </div>
                <HashtagManagerPanel
                  knownTags={knownTags}
                  tasks={tasks}
                  completedHistory={completedHistory}
                  archivedHistory={archivedHistory}
                  categories={settings.categories}
                  onAddTag={onAddManagedTag}
                  onRenameTag={onRenameManagedTag}
                  onDeleteTag={onDeleteManagedTag}
                  onFilterByTagInTasks={onFilterByTagInTasks}
                  variant="embedded"
                />
              </section>
            )}
            {detailCategoryName && (() => {
              const catObj = settings.categories.find((x) => x.name === detailCategoryName);
              const catTasks = tasks.filter(
                (t) => t.status === 'active' && t.category === detailCategoryName
              );
              return (
                <div
                  style={detailCategoryZIndex ? { zIndex: detailCategoryZIndex } : undefined}
                  className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setDetailCategoryName(null);
                  }}
                >
                  <div className="w-full sm:max-w-lg max-h-[85vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: catObj?.color || '#64748b' }}
                        />
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            Tugas Aktif · {detailCategoryName}
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {catTasks.length} tugas aktif dalam kategori ini
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailCategoryName(null)}
                        aria-label="Tutup"
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-4 overflow-y-auto space-y-2">
                      {catTasks.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                          Tidak ada tugas aktif dalam kategori {detailCategoryName}.
                        </div>
                      ) : (
                        catTasks.map((t) => {
                          const prio = getPriorityMeta(t.priority);
                          const hasDl = hasValidDeadline(t);
                          const hasRem = !hasDl && hasValidReminder(t);
                          return (
                            <div
                              key={t.id}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 break-words">
                                    {t.title}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}
                                  >
                                    {prio.label}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  {t.subcategory && (
                                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                                      Sub: {t.subcategory}
                                    </span>
                                  )}
                                  <span>
                                    {hasDl
                                      ? `Deadline: ${formatDisplayDate(t.dueDate, t.dueTime)}`
                                      : hasRem
                                      ? `Reminder: ${formatDisplayDate(t.reminderDate, t.reminderTime)}`
                                      : 'Tanpa Deadline'}
                                  </span>
                                </div>
                                {(t.tags || []).length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {(t.tags || []).map((tg) => (
                                      <span
                                        key={tg}
                                        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                      >
                                        <Hash className="w-2.5 h-2.5" />
                                        {tg}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                              {onEditTask && (
                                <button
                                  type="button"
                                  onClick={() => onEditTask(t.id)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer shrink-0"
                                >
                                  Edit
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* TAB 4: PUSH NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Sistem Push Notifikasi Tugas Mendesak
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Status izin browser:{' '}
                  <strong>
                    {pushPermission === 'granted'
                      ? 'Aktif'
                      : pushPermission === 'denied'
                      ? 'Diblokir'
                      : 'Belum Diaktifkan'}
                  </strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onRequestPushPermission}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Aktifkan Notifikasi Browser
                </button>
                <button
                  type="button"
                  onClick={onTestUrgentPush}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                >
                  Uji Push Deadline
                </button>
                {onTestReminderPush && (
                  <button
                    type="button"
                    onClick={onTestReminderPush}
                    className="px-3 py-1.5 rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 text-xs font-semibold cursor-pointer"
                  >
                    Uji Push Reminder
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.pushEnabled !== false}
                  onChange={(e) => onUpdateSettings({ pushEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Kirim notifikasi push sistem untuk pengingat & tugas mendesak</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.soundEnabled !== false}
                  onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Bunyikan nada notifikasi berbeda untuk Deadline & Reminder</span>
              </label>
            </div>

            {/* Custom Snooze Duration Settings (Deadline vs Reminder) */}
            {(() => {
              const dlSnooze = settings.deadlineSnoozeMinutes ?? 15;
              const remSnooze = settings.reminderSnoozeMinutes ?? 60;
              const snoozePresets = [
                { mins: 5, label: '5m' },
                { mins: 10, label: '10m' },
                { mins: 15, label: '15m' },
                { mins: 30, label: '30m' },
                { mins: 60, label: '1 Jam' },
                { mins: 180, label: '3 Jam' },
                { mins: 1440, label: 'Besok (24j)' },
              ];
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Durasi Tombol Tunda (Snooze Kustom)
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Atur lama waktu tunda secara terpisah untuk notifikasi <strong>Deadline</strong> dan <strong>Reminder</strong>. Berlaku di Pusat Notifikasi, Browser, maupun Android.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* Deadline Snooze */}
                    <div className="p-3 rounded-lg border border-indigo-200/80 dark:border-indigo-900/60 bg-white dark:bg-slate-900 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                          Tunda Notifikasi Deadline
                        </span>
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {formatSnoozeLabel(dlSnooze)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {snoozePresets.map((p) => (
                          <button
                            key={`dl_snz_${p.mins}`}
                            type="button"
                            onClick={() => onUpdateSettings({ deadlineSnoozeMinutes: p.mins })}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                              dlSnooze === p.mins
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          Kustom (menit):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10080}
                          value={dlSnooze}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(10080, Math.round(Number(e.target.value) || 15)));
                            onUpdateSettings({ deadlineSnoozeMinutes: v });
                          }}
                          className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    {/* Reminder Snooze */}
                    <div className="p-3 rounded-lg border border-teal-200/80 dark:border-teal-900/60 bg-white dark:bg-slate-900 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-teal-700 dark:text-teal-300">
                          Tunda Notifikasi Reminder
                        </span>
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {formatSnoozeLabel(remSnooze)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {snoozePresets.map((p) => (
                          <button
                            key={`rem_snz_${p.mins}`}
                            type="button"
                            onClick={() => onUpdateSettings({ reminderSnoozeMinutes: p.mins })}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                              remSnooze === p.mins
                                ? 'bg-teal-600 border-teal-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-400'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 pt-0.5">
                        <label className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          Kustom (menit):
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10080}
                          value={remSnooze}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(10080, Math.round(Number(e.target.value) || 60)));
                            onUpdateSettings({ reminderSnoozeMinutes: v });
                          }}
                          className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Background Push & Native Alarm Registration */}
            {(() => {
              const isNativeAndroid = detectAppRuntimeMode() === 'capacitor-native';
              return (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Smartphone className="w-4 h-4 text-indigo-600" />
                        {isNativeAndroid
                          ? 'Notifikasi Pengingat Native Android (Terjadwal Otomatis)'
                          : 'Background Push Notifikasi (Service Worker & FCM)'}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {isNativeAndroid
                          ? `Seluruh jadwal pengingat dan deadline otomatis dijadwalkan ke Alarm Android dengan suara berbeda untuk Deadline vs Reminder, lengkap dengan tombol Tandai Selesai & Tunda (${formatSnoozeLabel(settings.deadlineSnoozeMinutes ?? 15)} / ${formatSnoozeLabel(settings.reminderSnoozeMinutes ?? 60)}).`
                          : `Daftarkan Service Worker Periodic Sync & perangkat Firebase Cloud Messaging (FCM) agar pengingat tetap aktif dengan tombol aksi Tandai Selesai & Tunda (${formatSnoozeLabel(settings.deadlineSnoozeMinutes ?? 15)} / ${formatSnoozeLabel(settings.reminderSnoozeMinutes ?? 60)}).`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onActivateBackgroundPush}
                      className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer shrink-0"
                    >
                      {isNativeAndroid ? 'Aktifkan Izin Notifikasi Android' : 'Aktifkan Background Push & FCM'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Izin OS / Browser</div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                        {pushPermission === 'granted'
                          ? 'Diizinkan'
                          : pushPermission === 'denied'
                          ? 'Diblokir'
                          : 'Belum Diminta'}
                      </div>
                    </div>
                    <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isNativeAndroid ? 'Penjadwal Alarm OS' : 'Periodic Sync SW'}
                      </div>
                      <div className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                        {isNativeAndroid
                          ? pushPermission === 'granted'
                            ? 'Aktif (LocalNotifications)'
                            : 'Menunggu Izin OS'
                          : bgPushStatus?.periodicSyncRegistered
                          ? 'Terdaftar (15m)'
                          : 'Mode Fallback Aktif'}
                      </div>
                    </div>
                <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Token Perangkat FCM</div>
                  <div className="font-bold text-slate-800 dark:text-slate-100 mt-0.5 truncate">
                    {settings.fcmToken || bgPushStatus?.fcmToken
                      ? `Aktif (${(settings.fcmToken || bgPushStatus?.fcmToken || '').slice(0, 12)}...)`
                      : 'Belum terdaftar'}
                  </div>
                </div>
              </div>

              {!isNativeAndroid && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Web Push VAPID Public Key Firebase (Opsional untuk FCM Server Push)
                  </label>
                  <input
                    type="text"
                    value={settings.fcmVapidKey || ''}
                    onChange={(e) => onUpdateSettings({ fcmVapidKey: e.target.value.trim() })}
                    placeholder="Tempel public VAPID key dari Firebase Console → Cloud Messaging → Web Push certificates..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100 font-mono"
                  />
                  {bgPushStatus?.error && (
                    <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                      {bgPushStatus.error}
                    </p>
                  )}
                </div>
              )}
            </div>
              );
            })()}

            <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 w-full sm:w-auto">
                Tambah Template Pengingat:
              </span>
              <input
                type="number"
                min={1}
                max={3650}
                value={newTplVal}
                onChange={(e) =>
                  setNewTplVal(Math.max(1, Math.min(3650, Math.round(Number(e.target.value) || 1))))
                }
                className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[38px] sm:min-h-[34px]"
              />
              <select
                value={newTplUnit}
                onChange={(e) =>
                  setNewTplUnit(e.target.value as 'days' | 'hours' | 'minutes')
                }
                className="flex-1 sm:flex-initial px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[38px] sm:min-h-[34px]"
              >
                <option value="days">Hari Sebelum</option>
                <option value="hours">Jam Sebelum</option>
                <option value="minutes">Menit Sebelum</option>
              </select>
              <button
                type="button"
                disabled={settings.notificationTemplates.length >= MAX_NOTIF_TEMPLATES}
                onClick={() => onAddNotifTemplate(newTplVal, newTplUnit)}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer min-h-[38px] sm:min-h-[34px]"
              >
                + Tambah
              </button>
            </div>

            {/* Mobile Template Cards (< md) */}
            <div className="md:hidden space-y-2">
              {settings.notificationTemplates.map((tpl: NotificationTemplate) => {
                const unitName =
                  tpl.unit === 'days' ? 'Hari' : tpl.unit === 'hours' ? 'Jam' : 'Menit';
                return (
                  <div
                    key={`mtpl_${tpl.id}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {tpl.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {tpl.value === 0
                            ? 'Saat Deadline'
                            : `${tpl.value} ${unitName} Sebelum`}
                        </div>
                      </div>
                      {tpl.system ? (
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10.5px] font-semibold text-slate-500">
                          Bawaan
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDeleteNotifTemplate(tpl.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 text-[11px] font-semibold cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-xs text-slate-700 dark:text-slate-200">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tpl.enabled}
                          onChange={(e) =>
                            onToggleNotifTemplateFlag(tpl.id, 'enabled', e.target.checked)
                          }
                        />
                        <span>Tampilkan ({tpl.enabled ? 'Aktif' : 'Sembunyi'})</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tpl.defaultChecked}
                          onChange={(e) =>
                            onToggleNotifTemplateFlag(
                              tpl.id,
                              'defaultChecked',
                              e.target.checked
                            )
                          }
                        />
                        <span>Default ({tpl.defaultChecked ? 'Ya' : 'Tidak'})</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Template Table (>= md) */}
            <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3 text-left">Label Pengingat</th>
                    <th className="py-2.5 px-3 text-left">Waktu</th>
                    <th className="py-2.5 px-3 text-left">Tampilkan di Tugas</th>
                    <th className="py-2.5 px-3 text-left">Centang Default</th>
                    <th className="py-2.5 px-3 text-left">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {settings.notificationTemplates.map((tpl: NotificationTemplate) => {
                    const unitName =
                      tpl.unit === 'days' ? 'Hari' : tpl.unit === 'hours' ? 'Jam' : 'Menit';
                    return (
                      <tr key={tpl.id}>
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {tpl.label}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-400">
                          {tpl.value === 0
                            ? 'Saat Deadline'
                            : `${tpl.value} ${unitName} Sebelum`}
                        </td>
                        <td className="py-2.5 px-3">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={tpl.enabled}
                              onChange={(e) =>
                                onToggleNotifTemplateFlag(tpl.id, 'enabled', e.target.checked)
                              }
                            />
                            <span>{tpl.enabled ? 'Aktif' : 'Sembunyi'}</span>
                          </label>
                        </td>
                        <td className="py-2.5 px-3">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={tpl.defaultChecked}
                              onChange={(e) =>
                                onToggleNotifTemplateFlag(
                                  tpl.id,
                                  'defaultChecked',
                                  e.target.checked
                                )
                              }
                            />
                            <span>{tpl.defaultChecked ? 'Ya' : 'Tidak'}</span>
                          </label>
                        </td>
                        <td className="py-2.5 px-3">
                          {tpl.system ? (
                            <span className="text-slate-400">Bawaan</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onDeleteNotifTemplate(tpl.id)}
                              className="px-2 py-1 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-semibold cursor-pointer"
                            >
                              Hapus
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: EXPORT & IMPORT */}
        {activeTab === 'export' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Ekspor Excel (.xlsx) & PDF
              </h3>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Judul Laporan
                </label>
                <input
                  type="text"
                  value={exportTitle}
                  onChange={(e) => setExportTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Cakupan Data
                </label>
                <select
                  value={exportScope}
                  onChange={(e) => setExportScope(e.target.value as ExportScope)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
                >
                  <option value="all_with_history">Semua Tugas + Riwayat Selesai</option>
                  <option value="active_only">Hanya Tugas Aktif</option>
                  <option value="filtered">Sesuai Filter Saat Ini</option>
                  <option value="history_only">Hanya Riwayat Selesai</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Nama Pembuat
                </label>
                <input
                  type="text"
                  value={exportAuthor}
                  onChange={(e) => setExportAuthor(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onOpenExportPreview('excel', exportTitle, exportScope, exportAuthor)
                  }
                  className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Preview & Ekspor Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenExportPreview('pdf', exportTitle, exportScope, exportAuthor)
                  }
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Preview & Ekspor PDF
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Impor Tugas dari Excel (.xlsx)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Impor daftar tugas secara massal dari file Excel hasil ekspor TaskFlow Pro atau menggunakan template resmi.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onDownloadExcelTemplate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Template
                </button>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Pilih File Excel (.xlsx)
                  <input
                    type="file"
                    accept=".xlsx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) onImportExcelFile(f);
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: BACKUP & RESTORE */}
        {activeTab === 'backup' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Backup Otomatis & File Lokal (.json)
                </h3>
                <button
                  type="button"
                  onClick={() => onRunFullBackup('Manual', true)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Backup Sekarang (Internal + File)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Penjadwalan Otomatis
                  </label>
                  <select
                    value={settings.autoBackupEnabled ? 'true' : 'false'}
                    onChange={(e) =>
                      onUpdateSettings({
                        autoBackupEnabled: e.target.value === 'true',
                        lastAutoBackupAt:
                          e.target.value === 'true' && !settings.lastAutoBackupAt
                            ? new Date().toISOString()
                            : settings.lastAutoBackupAt,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
                  >
                    <option value="false">Nonaktif</option>
                    <option value="true">Aktif (Terjadwal)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Interval Backup
                  </label>
                  <select
                    value={settings.autoBackupIntervalMinutes || 60}
                    onChange={(e) =>
                      onUpdateSettings({
                        autoBackupIntervalMinutes: Number(e.target.value) || 60,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
                  >
                    <option value={15}>Setiap 15 Menit</option>
                    <option value={60}>Setiap 1 Jam</option>
                    <option value={360}>Setiap 6 Jam</option>
                    <option value={1440}>Harian (24 Jam)</option>
                    <option value={10080}>Mingguan (7 Hari)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
                <div>
                  <div className="font-bold">Folder Backup Lokal</div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {settings.backupFolderName
                      ? `Folder: "${settings.backupFolderName}"`
                      : 'Default: Folder Downloads'}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onPickBackupFolder}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer min-h-[36px]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Pilih Folder
                  </button>
                  <button
                    type="button"
                    onClick={onClearBackupFolder}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer min-h-[36px]"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoBackupWriteLocal !== false}
                    onChange={(e) =>
                      onUpdateSettings({ autoBackupWriteLocal: e.target.checked })
                    }
                  />
                  <span>Simpan file .json lokal saat jadwal otomatis berjalan</span>
                </label>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Restore dari File JSON
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) onImportJsonBackup(f);
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Auto-Archive & Trash Shortcut */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Pengarsipan Otomatis Riwayat & Tempat Sampah
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pindahkan riwayat selesai yang sudah lama ke tab Arsip agar aplikasi tetap ringan.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={settings.autoArchiveDays ?? 180}
                  onChange={(e) =>
                    onUpdateSettings({ autoArchiveDays: Number(e.target.value) })
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[36px]"
                >
                  <option value={0}>Arsip Otomatis: Nonaktif</option>
                  <option value={90}>Arsipkan &gt; 90 Hari</option>
                  <option value={180}>Arsipkan &gt; 180 Hari</option>
                  <option value={365}>Arsipkan &gt; 365 Hari</option>
                </select>
                {onRunAutoArchiveNow && (
                  <button
                    type="button"
                    onClick={onRunAutoArchiveNow}
                    className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer min-h-[36px]"
                  >
                    Arsipkan Sekarang
                  </button>
                )}
                {onOpenTrash && (
                  <button
                    type="button"
                    onClick={onOpenTrash}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer min-h-[36px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Tempat Sampah ({trashedCount})
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Snapshot Backup Internal ({internalBackups.length}/10)
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Simpan salinan cadangan otomatis di penyimpanan aplikasi tanpa mengunduh file berulang kali.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRunFullBackup('Snapshot Cepat', false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold cursor-pointer min-h-[36px]"
                >
                  + Buat Snapshot
                </button>
              </div>

              {/* Pengaturan Snapshot Otomatis Internal */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Snapshot Otomatis Internal
                    </label>
                    <select
                      value={settings.autoSnapshotEnabled ? 'true' : 'false'}
                      onChange={(e) =>
                        onUpdateSettings({
                          autoSnapshotEnabled: e.target.value === 'true',
                          lastAutoSnapshotAt:
                            e.target.value === 'true' && !settings.lastAutoSnapshotAt
                              ? new Date().toISOString()
                              : settings.lastAutoSnapshotAt,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
                    >
                      <option value="false">Nonaktif</option>
                      <option value="true">Aktif (Otomatis Terjadwal)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                      Periode Snapshot Otomatis
                    </label>
                    <select
                      value={settings.autoSnapshotIntervalMinutes || 1440}
                      onChange={(e) =>
                        onUpdateSettings({
                          autoSnapshotIntervalMinutes: Number(e.target.value) || 1440,
                        })
                      }
                      disabled={!settings.autoSnapshotEnabled}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs disabled:opacity-60"
                    >
                      <option value={15}>Setiap 15 Menit</option>
                      <option value={30}>Setiap 30 Menit</option>
                      <option value={60}>Setiap 1 Jam</option>
                      <option value={360}>Setiap 6 Jam</option>
                      <option value={720}>Setiap 12 Jam</option>
                      <option value={1440}>Harian (24 Jam)</option>
                      <option value={10080}>Mingguan (7 Hari)</option>
                    </select>
                  </div>
                </div>
                {settings.autoSnapshotEnabled && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {settings.lastAutoSnapshotAt
                      ? `Snapshot otomatis terakhir: ${new Date(settings.lastAutoSnapshotAt).toLocaleString('id-ID')}`
                      : 'Menunggu jadwal snapshot otomatis pertama.'}
                  </div>
                )}
              </div>

              {/* Mobile Snapshot Cards (< md) */}
              <div className="md:hidden space-y-2">
                {internalBackups.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500">
                    Belum ada snapshot backup.
                  </div>
                ) : (
                  internalBackups.map((b, i) => (
                    <div
                      key={`mb_${b.id}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            #{i + 1} · {b.trigger}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {new Date(b.createdAt).toLocaleString('id-ID')}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold tabular-nums shrink-0">
                          {b.sizeLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                        <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                          {b.taskCount} Tugas, {b.historyCount} Riwayat
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onRestoreInternalBackup(b.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer min-h-[34px]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownloadInternalBackup(b.id)}
                            aria-label="Unduh Snapshot"
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteInternalBackup(b.id)}
                            aria-label="Hapus Snapshot"
                            className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-3 text-left">#</th>
                      <th className="py-2 px-3 text-left">Waktu Backup</th>
                      <th className="py-2 px-3 text-left">Pemicu</th>
                      <th className="py-2 px-3 text-left">Isi Data</th>
                      <th className="py-2 px-3 text-left">Ukuran</th>
                      <th className="py-2 px-3 text-left">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {internalBackups.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          Belum ada snapshot backup.
                        </td>
                      </tr>
                    ) : (
                      internalBackups.map((b, i) => (
                        <tr key={b.id}>
                          <td className="py-2 px-3 font-bold tabular-nums">#{i + 1}</td>
                          <td className="py-2 px-3 tabular-nums">
                            {new Date(b.createdAt).toLocaleString('id-ID')}
                          </td>
                          <td className="py-2 px-3 font-semibold text-indigo-600 dark:text-indigo-400">
                            {b.trigger}
                          </td>
                          <td className="py-2 px-3 tabular-nums">
                            {b.taskCount} Tugas, {b.historyCount} Riwayat
                          </td>
                          <td className="py-2 px-3 tabular-nums">{b.sizeLabel}</td>
                          <td className="py-2 px-3">
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => onRestoreInternalBackup(b.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restore
                              </button>
                              <button
                                type="button"
                                onClick={() => onDownloadInternalBackup(b.id)}
                                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteInternalBackup(b.id)}
                                className="p-1.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
