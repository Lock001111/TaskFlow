import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BookMarked,
  BookmarkCheck,
  BrushCleaning,
  Calendar as CalendarIcon,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  Columns3,
  Command,
  CornerDownRight,
  Download,
  Filter,
  FolderInput,
  GripVertical,
  Hash,
  History,
  Inbox,
  Layers,
  LayoutList,
  LogIn,
  Menu,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Tag,
  Trash2,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import {
  APP_VERSION,
  DEFAULT_FLOATING_BAR_ACTIONS,
  MAX_CATEGORIES,
  MAX_CATEGORY_LEN,
  MAX_CLOUD_LOGS,
  MAX_MANAGED_TAGS,
  MAX_NOTIF_TEMPLATES,
  MAX_TASK_TEMPLATES,
  type ActiveSnoozeItem,
  type ActivityLogItem,
  type AppView,
  type CompletedHistoryItem,
  type FloatingBarActionId,
  type GoogleCalendarEvent,
  type GoogleCalendarInfo,
  type InAppNotification,
  type InternalBackupEntry,
  type KanbanGroupMode,
  type PersistedAppPayload,
  type Priority,
  type QuickCategoryFilterItem,
  type RecurrenceType,
  type SettingsTab,
  type TaskDensity,
  type TaskItem,
  type TaskTemplate,
  type TaskViewMode,
  type TrashedTaskItem,
  type WorkspaceSettings,
} from './types/taskflow';
import {
  auth,
  buildNativeCloudAuthSessionJson,
  connectGoogleCalendar,
  googleSignIn,
  googleSignOut,
  refreshFirestoreConnection,
  subscribeAuthState,
  subscribeCloudAuthBridge,
  testFirestoreConnection,
} from './lib/firebase';
import {
  addActivityLogToCloud,
  addArchivedHistoryToCloud,
  addCompletedHistoryToCloud,
  createTaskInCloud,
  deleteArchivedHistoryFromCloud,
  deleteCompletedHistoryFromCloud,
  deleteTrashedTaskFromCloud,
  flushPendingCloudWrites,
  migrateLocalDataToCloud,
  moveTaskToTrashInCloud,
  pullUserCloudSnapshot,
  pullUserCloudSnapshotFromServer,
  registerPushDeviceInCloud,
  reopenTaskInCloud,
  resetFirestoreSyncSessionCache,
  restoreTaskFromTrashInCloud,
  subscribeToUserCloudData,
  syncNotificationsToCloud,
  syncRestoredWorkspaceToCloud,
  syncWorkspaceSettingsToCloud,
  updateTaskCalendarLinkInCloud,
  updateTaskCycleOrCompleteInCloud,
  updateTaskDetailsInCloud,
  type MigrationResult,
  type PulledCloudSnapshot,
} from './lib/firestoreSync';
import { mergePendingWithCloudTasks } from './lib/syncConflict';
import {
  analyzeTwoWayCalendarSync,
  createCalendarEventFromTask,
  createStandaloneCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarEventsForMonth,
  fetchCalendarList,
  resolveTargetCalendarForTask,
  updateCalendarEventFromTask,
  type TwoWaySyncPlan,
} from './lib/googleCalendar';
import {
  checkNativeNotificationPermission,
  dispatchSystemPushNotification,
  evaluateDueAndUrgentNotifications,
  initNativeNotificationChannelsAndActions,
  isCapacitorNativeRuntime,
  refreshNativeNotificationActionTypes,
  registerBackgroundPushAndFcm,
  requestPushNotificationPermission,
  subscribeForegroundFcm,
  subscribeNativeNotificationEvents,
  syncNativeScheduledNotifications,
} from './lib/notifications';
import {
  exitNativeApp,
  hideNativeSplashScreen,
  setupCapacitorAppListeners,
  setupNativeStatusBar,
} from './lib/capacitorLifecycle';
import {
  createCleanGuestPayload,
  createDefaultSettings,
  loadLocalState,
  MAX_INTERNAL_BACKUPS,
  purgeExpiredTrashedTasks,
  sanitizeImportedPayload,
  saveBackupDirHandle,
  saveLocalBackups,
  saveLocalState,
} from './lib/storage';
import { parseQuickTaskInput } from './lib/quickParse';
import { useCategoryPointerDrag } from './hooks/useCategoryPointerDrag';
import {
  clearNativeBridgeData,
  consumePendingNativeQuickAdds,
  consumePendingNativeWidgetCompletions,
  consumePendingNativeWidgetTasks,
  publishWidgetFocusSnapshot,
  registerNativeBridgeGlobals,
  saveNativeCloudAuthSession,
  type NativePendingWidgetCompletion,
} from './lib/nativeBridge';
import {
  getCachedDesktopVersion,
  getDesktopInfo,
  getStoredMinimizeToTrayPreference,
  isTauriDesktopRuntime,
  sendDesktopNotification,
  setDesktopMinimizeToTray,
  subscribeDesktopNotificationAction,
  subscribeDesktopQuickAddSubmit,
  subscribeDesktopTrayActions,
  subscribeDesktopWindowShown,
} from './lib/desktopBridge';
import {
  collectSuppressedKeysOnUserReschedule,
  evaluateNotificationSyncGate,
} from './lib/notificationLogic';
import {
  loadVersionInstallHistory,
  recordInstalledVersionHistory,
  type VersionInstallRecord,
} from './data/changelog';
import {
  addDays,
  collectKnownTags,
  computeNextDueDate,
  downloadBlob,
  formatOverdueBreakdown,
  formatSnoozeLabel,
  getCategoryColor,
  getPriorityMeta,
  getRecurrenceLabel,
  getTaskOverdueKind,
  groupItemsByCategoryAndSubcategory,
  hasValidDeadline,
  hasValidReminder,
  isValidDateStr,
  normalizeTag,
  parseDueTimestamp,
  parseEffectiveScheduleTimestamp,
  playChime,
  resolveQuickAddDefaultDateTime,
  resolveTaskSnoozeMinutes,
  sanitizeTagList,
  smartTitleCase,
  sortSubcategoriesAlpha,
  toDateStr,
  uid,
  type QuickAddDefaultTimeConfig,
  type TaskGroupByMode,
} from './lib/utils';
import {
  applyWebAppUpdateReload,
  clearDismissedWebUpdateVersion,
  compareSemver,
  dismissWebUpdateVersion,
  getEffectiveInstalledVersion,
  subscribeInstalledVersionChange,
} from './lib/appUpdater';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useEdgeDrawerSwipe } from './hooks/useEdgeDrawerSwipe';
import { usePersistentSnoozes } from './hooks/usePersistentSnoozes';
import { QuickFilterIcon } from './lib/quickFilterIcons';
import {
  downloadExcelImportTemplate,
  exportTasksToExcel,
  exportTasksToPdf,
  parseExcelImportFile,
  type ExportScope,
} from './lib/exportImport';
import { CalendarSyncPlanModal } from './components/CalendarSyncPlanModal';
import { CalendarView, type CalendarCardFilter } from './components/CalendarView';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { ConfirmModal, type ConfirmDialogState } from './components/ConfirmModal';
import { DailyDigestModal } from './components/DailyDigestModal';
import { ExportPreviewModal } from './components/ExportPreviewModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { HashtagProgressView } from './components/HashtagProgressView';
import {
  HistoryView,
  PaginationFooter,
  type HistoryCardFilter,
} from './components/HistoryView';
import { MyDayView, type MyDayFocusScope } from './components/MyDayView';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickAddBar, type QuickAddSubmitPayload } from './components/QuickAddBar';
import { QuickCategoryFilterModal, type ActiveFilterPresetSnapshot } from './components/QuickCategoryFilterModal';
import { QuickPresetModal } from './components/QuickPresetModal';
import { SettingsView } from './components/SettingsView';
import { TaskCard } from './components/TaskCard';
import { TaskModal } from './components/TaskModal';
import { TemplateModal } from './components/TemplateModal';
import { TrashModal } from './components/TrashModal';
import { ApkUpdateModal } from './components/ApkUpdateModal';
import { ChangelogModal } from './components/ChangelogModal';
import { DailySyncGateOverlay } from './components/DailySyncGateOverlay';
import { HashtagManagerModal } from './components/HashtagManagerModal';

type OverlayKey =
  | 'confirm'
  | 'exportPreview'
  | 'twoWaySync'
  | 'commandPalette'
  | 'quickCatFilterModal'
  | 'presetModal'
  | 'templateModal'
  | 'taskModal'
  | 'quickSheet'
  | 'notifModal'
  | 'apkUpdateModal'
  | 'changelogModal'
  | 'digestModal'
  | 'hashtagProgress'
  | 'hashtagManager'
  | 'trashModal'
  | 'settingsDetailCategory'
  | 'sidebar';

interface ToastItem {
  id: string;
  title: string;
  msg?: string;
  type: 'info' | 'success' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
}

export default function App() {
  // Core App Data
  const [hydrated, setHydrated] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [trashedTasks, setTrashedTasks] = useState<TrashedTaskItem[]>([]);
  const [completedHistory, setCompletedHistory] = useState<CompletedHistoryItem[]>([]);
  const [archivedHistory, setArchivedHistory] = useState<CompletedHistoryItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [deletedIds, setDeletedIds] = useState<Record<string, string>>({});
  const [sentNotifications, setSentNotifications] = useState<Record<string, string>>({});
  const [inAppNotifications, setInAppNotifications] = useState<InAppNotification[]>([]);
  const [notificationsClearedAt, setNotificationsClearedAt] = useState<string | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettings>(createDefaultSettings);
  const [internalBackups, setInternalBackups] = useState<InternalBackupEntry[]>([]);
  const [backupDirHandle, setBackupDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // Auth & Cloud Sync
  const [user, setUser] = useState<User | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [calendarAccessToken, setCalendarAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [authDisconnectedBanner, setAuthDisconnectedBanner] = useState<{
    at: string;
    lastEmail: string | null;
  } | null>(null);
  const [pendingMigrationCount, setPendingMigrationCount] = useState(0);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [dailySyncGateSettled, setDailySyncGateSettled] = useState(false);
  const [dailySyncOverlay, setDailySyncOverlay] = useState<{
    open: boolean;
    phase: 'checking_auth' | 'syncing' | 'retrying' | 'offline' | 'ready';
    attempt: number;
    maxAttempts: number;
    message: string;
  }>({
    open: false,
    phase: 'checking_auth',
    attempt: 1,
    maxAttempts: 3,
    message: 'Memeriksa sesi sinkronisasi cloud...',
  });

  // Google Calendar
  const [calendars, setCalendars] = useState<GoogleCalendarInfo[]>([]);
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>([]);
  const [isLoadingCalendar, setIsLoadingCalendar] = useState(false);
  const [twoWaySyncPlan, setTwoWaySyncPlan] = useState<TwoWaySyncPlan | null>(null);

  // Navigation & Filters
  const [currentView, setCurrentView] = useState<AppView>('tasks');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [recPeriodFilter, setRecPeriodFilter] = useState<'all' | RecurrenceType>('all');
  const [recCustomOnly, setRecCustomOnly] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('active');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterSubcategory, setFilterSubcategory] = useState<string>('all');
  const [filterTag, setFilterTag] = useState<string>('all');
  const [groupBy, setGroupBy] = useState<TaskGroupByMode>('category_sub');
  const [myDayFocusScope, setMyDayFocusScope] = useState<MyDayFocusScope>('all');
  const [calendarCardFilter, setCalendarCardFilter] = useState<CalendarCardFilter>('none');
  const [historyCardFilter, setHistoryCardFilter] = useState<HistoryCardFilter>('all');
  const [collapsedTaskGroups, setCollapsedTaskGroups] = useState<Record<string, boolean>>({});
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const pendingExpandScrollRef = useRef<{
    key: string;
    prevTop: number;
    mode: 'expand' | 'collapse';
  } | null>(null);
  const [filterSectionOpen, setFilterSectionOpen] = useState(false);
  const [groupSortSectionOpen, setGroupSortSectionOpen] = useState(false);
  const [mobilePeriodExpanded, setMobilePeriodExpanded] = useState(false);
  const [mobileTagExpanded, setMobileTagExpanded] = useState(false);
  const [sortBy, setSortBy] = useState<string>('dueAsc');
  const [taskPage, setTaskPage] = useState(1);
  const [taskPageSize, setTaskPageSize] = useState(25);

  // View Modes, Density, Bulk Actions & Drag-Drop
  const [taskViewMode, setTaskViewMode] = useState<TaskViewMode>('list');
  const [kanbanMode, setKanbanMode] = useState<KanbanGroupMode>('schedule');
  const [taskDensity, setTaskDensity] = useState<TaskDensity>('compact');
  const [myDayDensity, setMyDayDensity] = useState<TaskDensity>('compact');
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [bulkMoveDate, setBulkMoveDate] = useState(() => toDateStr(addDays(new Date(), 1)));
  const [bulkMoveCategory, setBulkMoveCategory] = useState('');
  const [bulkMoveSubcategory, setBulkMoveSubcategory] = useState('');
  const [bulkAddTag, setBulkAddTag] = useState('');
  const [dragOverKanbanCol, setDragOverKanbanCol] = useState<string | null>(null);

  // Calendar & reactive day-rollover state
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calSelectedDate, setCalSelectedDate] = useState(toDateStr(new Date()));
  const [currentDateKey, setCurrentDateKey] = useState<string>(() => toDateStr(new Date()));
  const currentDateKeyRef = useRef(currentDateKey);
  currentDateKeyRef.current = currentDateKey;
  const [clockTick, setClockTick] = useState(0);
  const syncClockAndDateRef = useRef<() => void>(() => {});

  // Modals & Toasts
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [taskPrefillDraft, setTaskPrefillDraft] = useState<Partial<TaskItem> | null>(null);
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [quickSheetInitial, setQuickSheetInitial] = useState({ title: '', description: '' });
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [quickCatFilterModalOpen, setQuickCatFilterModalOpen] = useState(false);
  const [settingsDetailCategoryName, setSettingsDetailCategoryName] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [digestModalOpen, setDigestModalOpen] = useState(false);
  const [hashtagProgressOpen, setHashtagProgressOpen] = useState(false);
  const [hashtagManagerOpen, setHashtagManagerOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [changelogModalOpen, setChangelogModalOpen] = useState(false);
  const [versionInstallHistory, setVersionInstallHistory] = useState<VersionInstallRecord[]>(() =>
    loadVersionInstallHistory()
  );
  const [installedAppVersion, setInstalledAppVersion] = useState<string>(() =>
    getEffectiveInstalledVersion()
  );
  const [filterNeedsDetails, setFilterNeedsDetails] = useState(false);
  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [scrolledPastTasksHeader, setScrolledPastTasksHeader] = useState(false);
  const [exportPreview, setExportPreview] = useState<{
    open: boolean;
    type: 'excel' | 'pdf' | null;
    title: string;
    scope: ExportScope;
    author: string;
  }>({
    open: false,
    type: null,
    title: '',
    scope: 'all_with_history',
    author: '',
  });
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [bgPushStatus, setBgPushStatus] = useState<{
    periodicSyncRegistered: boolean;
    fcmSupported: boolean;
    fcmToken: string | null;
    error?: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const topHeaderRef = useRef<HTMLElement>(null);
  const tasksControlBarRef = useRef<HTMLDivElement>(null);
  const taskListTopAnchorRef = useRef<HTMLDivElement>(null);
  const confirmDialogRef = useRef<ConfirmDialogState | null>(null);
  confirmDialogRef.current = confirmDialog;
  const lastExitBackAtRef = useRef<number>(0);
  const migratedUidRef = useRef<string | null>(null);
  const lastOwnerUidRef = useRef<string | null>(null);
  const handledUrlParamsRef = useRef(false);
  const pendingUrlActionsRef = useRef<{
    completeTaskId?: string | null;
    snoozeTaskId?: string | null;
    openTaskId?: string | null;
    openUpdateModal?: boolean;
  }>({});
  const autoArchivedOnceRef = useRef(false);
  const initBackupTriggeredRef = useRef(false);
  const activeSnoozesRefProxy = useRef<ActiveSnoozeItem[]>([]);
  const pendingWidgetCompletionsRef = useRef<NativePendingWidgetCompletion[]>([]);
  const tasksRef = useRef<TaskItem[]>(tasks);
  tasksRef.current = tasks;
  const trashedTasksRef = useRef<TrashedTaskItem[]>(trashedTasks);
  trashedTasksRef.current = trashedTasks;
  const completedHistoryRef = useRef<CompletedHistoryItem[]>(completedHistory);
  completedHistoryRef.current = completedHistory;
  const archivedHistoryRef = useRef<CompletedHistoryItem[]>(archivedHistory);
  archivedHistoryRef.current = archivedHistory;
  const deletedIdsRef = useRef<Record<string, string>>(deletedIds);
  deletedIdsRef.current = deletedIds;
  const manualSignOutRef = useRef<boolean>(false);
  const prevAuthUidRef = useRef<string | null>(null);
  const prevAuthEmailRef = useRef<string | null>(null);
  const prevCalendarConnectedRef = useRef<boolean>(false);
  const calendarDisconnectNotifiedUidRef = useRef<string | null>(null);
  const lastSystemSyncAlertAtRef = useRef<number>(0);
  const migrationInFlightRef = useRef<boolean>(false);
  const pendingMigrationRef = useRef<{
    tasks: TaskItem[];
    trashedTasks: TrashedTaskItem[];
    completedHistory: CompletedHistoryItem[];
    archivedHistory: CompletedHistoryItem[];
  }>({
    tasks: [],
    trashedTasks: [],
    completedHistory: [],
    archivedHistory: [],
  });
  const lastCloudErrorToastRef = useRef<number>(0);
  const runUrgentCheckRef = useRef<() => Promise<void>>(async () => {});
  const urgentCheckInFlightRef = useRef<boolean>(false);
  const urgentCheckRerunRef = useRef<boolean>(false);
  const handleCheckApkUpdateRef = useRef<
    (isManual?: boolean, options?: { fromTray?: boolean }) => Promise<void>
  >(async () => {});
  const sentNotificationsRef = useRef<Record<string, string>>(sentNotifications);
  sentNotificationsRef.current = sentNotifications;
  const inAppNotificationsRef = useRef<InAppNotification[]>(inAppNotifications);
  inAppNotificationsRef.current = inAppNotifications;
  const notificationsClearedAtRef = useRef<string | null>(notificationsClearedAt);
  notificationsClearedAtRef.current = notificationsClearedAt;
  const settingsRef = useRef<WorkspaceSettings>(settings);
  settingsRef.current = settings;
  const lastCollapseEditAtRef = useRef<number>(0);
  const lastCategoriesEditAtRef = useRef<number>(0);
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const hydratedRef = useRef<boolean>(hydrated);
  hydratedRef.current = hydrated;
  const dailySyncGateSettledRef = useRef<boolean>(dailySyncGateSettled);
  dailySyncGateSettledRef.current = dailySyncGateSettled;
  const lastDailySyncDateRef = useRef<string | null>(
    typeof window !== 'undefined'
      ? (() => {
          try {
            return window.localStorage.getItem('TaskFlowPro_LastDailySyncDate_v1');
          } catch {
            return null;
          }
        })()
      : null
  );
  const dailyGateClearedDateRef = useRef<string | null>(null);
  const pendingOnlineAutoSyncRef = useRef<boolean>(
    typeof window !== 'undefined'
      ? (() => {
          try {
            return window.localStorage.getItem('TaskFlowPro_PendingOnlineSync_v1') === '1';
          } catch {
            return false;
          }
        })()
      : false
  );
  const cloudWaitStartedAtMsRef = useRef<number | null>(
    typeof window !== 'undefined'
      ? (() => {
          try {
            const raw = Number(window.localStorage.getItem('TaskFlowPro_CloudWaitStartedAt_v1'));
            return Number.isFinite(raw) && raw > 0 ? raw : null;
          } catch {
            return null;
          }
        })()
      : null
  );
  const lastCloudReconnectAttemptAtRef = useRef<number>(0);
  const dailySyncInFlightRef = useRef<Promise<boolean> | null>(null);
  const dailySyncBlockingRef = useRef<boolean>(false);
  const dailySyncOverlayOpenRef = useRef<boolean>(false);
  dailySyncOverlayOpenRef.current = dailySyncOverlay.open;
  const lastHeartbeatMsRef = useRef<number>(Date.now());
  const lastNotifCheckWallMsRef = useRef<number>(Date.now());
  const runDailyFirstSyncRef = useRef<
    (
      uid: string,
      opts: {
        blocking: boolean;
        reason: 'startup' | 'wake' | 'rollover' | 'online_reconnect' | 'tray_sync';
      }
    ) => Promise<boolean>
  >(async () => false);

  // Mobile floating navigation bar drag-and-drop (top <-> bottom)
  const [floatingBarMobilePos, setFloatingBarMobilePos] = useState<'bottom' | 'top'>(() => {
    if (typeof window === 'undefined') return 'bottom';
    try {
      return window.localStorage.getItem('TaskFlowPro_FloatingPos_v5') === 'top' ? 'top' : 'bottom';
    } catch {
      return 'bottom';
    }
  });
  const [floatingDragY, setFloatingDragY] = useState(0);
  const [isFloatingDragging, setIsFloatingDragging] = useState(false);
  const [floatingDropPreview, setFloatingDropPreview] = useState<'top' | 'bottom' | null>(null);
  const floatingDragRef = useRef<{
    pointerId: number;
    startY: number;
    startPos: 'bottom' | 'top';
    engaged: boolean;
    holdTimer: number | null;
  } | null>(null);
  const suppressNextFloatingClickRef = useRef(false);

  // LIFO overlay + inline-edit cancel stacks + Anti-dead-loop mobile Back sentinel + Left-edge swipe refs
  const overlayStackRef = useRef<OverlayKey[]>([]);
  const [overlayStack, setOverlayStack] = useState<OverlayKey[]>([]);
  const inlineCancelStackRef = useRef<{ id: string; onCancel: () => void }[]>([]);
  const [inlineCancelCount, setInlineCancelCount] = useState(0);
  const hasBackSentinelRef = useRef(false);
  const ignoreNextPopstateRef = useRef(false);
  const currentViewRef = useRef<AppView>(currentView);
  currentViewRef.current = currentView;
  const launchedFromWidgetRef = useRef<'quickSheet' | 'taskModal' | null>(null);

  const showToast = useCallback(
    (
      title: string,
      msg = '',
      type: ToastItem['type'] = 'info',
      options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }
    ) => {
      const id = uid('tst');
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          title,
          msg,
          type,
          actionLabel: options?.actionLabel,
          onAction: options?.onAction,
        },
      ]);
      const delay = options?.durationMs ?? (options?.onAction ? 6500 : 4000);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, delay);
    },
    []
  );

  const pushSyncInAppNotification = useCallback(
    (entry: {
      taskId: 'auth_disconnected' | 'calendar_disconnected' | 'sync_alert';
      title: string;
      body: string;
      urgent: boolean;
    }) => {
      const nowIso = new Date().toISOString();
      const newEntry: InAppNotification = {
        id: uid('notif'),
        title: entry.title,
        body: entry.body,
        taskId: entry.taskId,
        urgent: entry.urgent,
        createdAt: nowIso,
        read: false,
        kind: 'sync_alert',
      };
      setInAppNotifications((prev) => {
        const filtered = prev.filter((n) => !(n.taskId === entry.taskId && !n.read));
        return [newEntry, ...filtered].slice(0, 60);
      });
    },
    []
  );

  const notifySyncIssueSystem = useCallback(
    (title: string, body: string, tag: string, force = false) => {
      const now = Date.now();
      const isHiddenOrDesktop =
        isTauriDesktopRuntime() ||
        (typeof document !== 'undefined' && document.visibilityState !== 'visible');
      if (!force && !isHiddenOrDesktop) return;
      if (!force && now - lastSystemSyncAlertAtRef.current < 5 * 60_000) return;
      lastSystemSyncAlertAtRef.current = now;
      if (isTauriDesktopRuntime()) {
        void sendDesktopNotification(title, body, { kind: 'reminder', tag });
      } else {
        void dispatchSystemPushNotification(
          title,
          body,
          tag,
          force,
          tag,
          undefined,
          'reminder',
          undefined,
          { dedupeTag: true }
        );
      }
    },
    []
  );

  const updatePendingMigrationState = useCallback(
    (next: {
      tasks: TaskItem[];
      trashedTasks: TrashedTaskItem[];
      completedHistory: CompletedHistoryItem[];
      archivedHistory: CompletedHistoryItem[];
    }) => {
      pendingMigrationRef.current = next;
      const total =
        next.tasks.length +
        next.trashedTasks.length +
        next.completedHistory.length +
        next.archivedHistory.length;
      setPendingMigrationCount(total);
    },
    []
  );

  const applyMigrationOutcome = useCallback(
    (userId: string, res: MigrationResult, opts?: { quietIfEmpty?: boolean }) => {
      updatePendingMigrationState({
        tasks: res.pendingTasks,
        trashedTasks: res.pendingTrash,
        completedHistory: res.pendingHistory,
        archivedHistory: res.pendingArchive,
      });

      const pendingTotal =
        res.pendingTasks.length +
        res.pendingTrash.length +
        res.pendingHistory.length +
        res.pendingArchive.length;
      const failedTotal =
        res.failedTaskIds.length +
        res.failedTrashIds.length +
        res.failedHistoryIds.length +
        res.failedArchiveIds.length;
      const mergedTotal =
        res.uploadedTasks +
        res.updatedTasks +
        res.uploadedTrash +
        res.uploadedHistory +
        res.uploadedArchive;

      if (!res.listFailed && pendingTotal === 0) {
        migratedUidRef.current = userId;
      }

      if (res.listFailed || failedTotal > 0 || pendingTotal > 0) {
        const pendingParts: string[] = [];
        if (res.pendingTasks.length > 0) pendingParts.push(`${res.pendingTasks.length} tugas`);
        if (res.pendingTrash.length > 0) pendingParts.push(`${res.pendingTrash.length} sampah`);
        if (res.pendingHistory.length > 0) pendingParts.push(`${res.pendingHistory.length} riwayat`);
        if (res.pendingArchive.length > 0) pendingParts.push(`${res.pendingArchive.length} arsip`);
        const pendingDesc =
          pendingParts.length > 0
            ? `${pendingParts.join(', ')} disimpan lokal sementara dan tidak akan tertimpa. Sistem akan mengunggah ulang saat koneksi pulih.`
            : 'Sebagian data lokal belum selesai diunggah. Data tetap aman di perangkat ini.';
        showToast('Data Lokal Menunggu Sinkronisasi', pendingDesc, 'warning', { durationMs: 6000 });
        pushSyncInAppNotification({
          taskId: 'sync_alert',
          title: 'Data Lokal Belum Terunggah',
          body: pendingDesc,
          urgent: true,
        });
        setCloudStatus('error');
        pendingOnlineAutoSyncRef.current = true;
        try {
          window.localStorage.setItem('TaskFlowPro_PendingOnlineSync_v1', '1');
        } catch {
          // Ignore storage errors
        }
        return;
      }

      if (mergedTotal > 0 && !opts?.quietIfEmpty) {
        const parts: string[] = [];
        if (res.uploadedTasks > 0) parts.push(`${res.uploadedTasks} tugas baru`);
        if (res.updatedTasks > 0) parts.push(`${res.updatedTasks} tugas diperbarui`);
        if (res.uploadedTrash > 0) parts.push(`${res.uploadedTrash} sampah`);
        if (res.uploadedHistory > 0) parts.push(`${res.uploadedHistory} riwayat`);
        if (res.uploadedArchive > 0) parts.push(`${res.uploadedArchive} arsip`);
        const summary = `Berhasil menggabungkan ${parts.join(', ')} dari perangkat ini ke cloud tanpa menghapus data perangkat lain.`;
        showToast('Data Lokal Digabung ke Cloud', summary, 'success', { durationMs: 5500 });
        pushSyncInAppNotification({
          taskId: 'sync_alert',
          title: 'Data Lokal Digabung ke Cloud',
          body: summary,
          urgent: false,
        });
      }
    },
    [pushSyncInAppNotification, showToast, updatePendingMigrationState]
  );

  const runPendingMigrationRetry = useCallback(
    async (userId: string, opts?: { quietIfEmpty?: boolean }): Promise<boolean> => {
      const pending = pendingMigrationRef.current;
      const hasPending =
        pending.tasks.length > 0 ||
        pending.trashedTasks.length > 0 ||
        pending.completedHistory.length > 0 ||
        pending.archivedHistory.length > 0;
      if (!hasPending && migratedUidRef.current === userId) return true;
      if (migrationInFlightRef.current) return false;
      migrationInFlightRef.current = true;
      try {
        const sourceTasks = hasPending ? pending.tasks : tasksRef.current;
        const sourceHistory = hasPending ? pending.completedHistory : completedHistoryRef.current;
        const sourceTrash = hasPending ? pending.trashedTasks : trashedTasksRef.current;
        const sourceArchive = hasPending ? pending.archivedHistory : archivedHistoryRef.current;
        const res = await migrateLocalDataToCloud(
          userId,
          sourceTasks,
          sourceHistory,
          settingsRef.current,
          deletedIdsRef.current,
          sourceTrash,
          sourceArchive
        );
        applyMigrationOutcome(userId, res, opts);
        return (
          !res.listFailed &&
          res.pendingTasks.length === 0 &&
          res.pendingTrash.length === 0 &&
          res.pendingHistory.length === 0 &&
          res.pendingArchive.length === 0
        );
      } catch (err) {
        console.error('Retry migration failed:', err);
        setCloudStatus('error');
        return false;
      } finally {
        migrationInFlightRef.current = false;
      }
    },
    [applyMigrationOutcome]
  );

  const runPendingMigrationRetryRef = useRef(runPendingMigrationRetry);
  runPendingMigrationRetryRef.current = runPendingMigrationRetry;

  const trackCloudWrite = useCallback(
    (promise: Promise<unknown>, context = 'Sinkronisasi Cloud') => {
      promise
        .then(() => {
          setCloudStatus((cur) => (cur === 'error' ? 'synced' : cur));
        })
        .catch((err) => {
          console.error(`${context}:`, err);
          setCloudStatus('error');
          const errMsg = err instanceof Error ? err.message : String(err || '');
          const lowerErr = errMsg.toLowerCase();
          const isOffline =
            (typeof navigator !== 'undefined' && !navigator.onLine) ||
            lowerErr.includes('offline') ||
            lowerErr.includes('unavailable') ||
            lowerErr.includes('network');
          if (isOffline) {
            pendingOnlineAutoSyncRef.current = true;
            try {
              window.localStorage.setItem('TaskFlowPro_PendingOnlineSync_v1', '1');
            } catch {
              // Ignore storage errors
            }
          }
          const isPermission =
            lowerErr.includes('permission') || lowerErr.includes('insufficient');
          const isQuota = lowerErr.includes('quota') || lowerErr.includes('resource-exhausted');
          const detail = isOffline
            ? 'Koneksi offline. Perubahan tersimpan lokal dan akan disinkronkan saat online.'
            : isPermission
            ? 'Izin tulis Firestore ditolak sementara. Perubahan tetap tersimpan lokal.'
            : isQuota
            ? 'Kuota harian Firestore tercapai. Perubahan tetap tersimpan lokal.'
            : 'Perubahan tetap tersimpan lokal dan akan disinkronkan saat koneksi & izin pulih.';
          const now = Date.now();
          if (now - lastCloudErrorToastRef.current > 8000) {
            lastCloudErrorToastRef.current = now;
            showToast('Sinkronisasi Cloud Tertunda', detail, 'warning');
          }
          notifySyncIssueSystem('Sinkronisasi Cloud Tertunda', detail, 'cloud_sync_error');
        });
    },
    [notifySyncIssueSystem, showToast]
  );

  const syncNotifStateToCloud = useCallback(
    (
      nextNotifs: InAppNotification[],
      nextClearedAt: string | null = notificationsClearedAtRef.current,
      nextSentMap: Record<string, string> = sentNotificationsRef.current,
      nextActiveSnoozes: ActiveSnoozeItem[] = activeSnoozesRefProxy.current
    ) => {
      if (!user) return;
      const cloudSafeNotifs = nextNotifs
        .filter(
          (n) =>
            n.kind !== 'app_update' &&
            n.taskId !== 'app_update' &&
            n.kind !== 'sync_alert'
        )
        .slice(0, 40);
      trackCloudWrite(
        syncNotificationsToCloud(
          user.uid,
          settingsRef.current,
          cloudSafeNotifs,
          nextClearedAt,
          nextSentMap,
          nextActiveSnoozes
        ),
        'Sinkronisasi pusat notifikasi'
      );
    },
    [user, trackCloudWrite]
  );

  const {
    apkUpdateModalOpen,
    setApkUpdateModalOpen,
    availableApkUpdate,
    apkUpdateChecking,
    apkUpdateLastCheckedAt,
    apkUpdateError,
    webSwUpdateAvailable,
    dismissedWebVersion,
    setDismissedWebVersion,
    handleCheckApkUpdate,
  } = useAppUpdater({
    hydrated,
    autoCheckApkUpdate: settings.autoCheckApkUpdate,
    githubUpdateRepo: settings.githubUpdateRepo,
    pushEnabled: settings.pushEnabled,
    setInAppNotifications,
    showToast,
  });
  handleCheckApkUpdateRef.current = handleCheckApkUpdate;

  const {
    activeSnoozes,
    activeSnoozesRef,
    evaluateDueSnoozesRef,
    replaceActiveSnoozes,
    hydrateActiveSnoozes,
    clearActiveSnoozes,
    applyCloudSnoozes,
    pruneSnoozeForTask,
    pruneSnoozeById,
    handleScheduleSnooze,
    handleExtendSnooze,
    handleCancelSnooze,
    handleSnoozeNotification,
  } = usePersistentSnoozes({
    hydrated,
    pushEnabled: settings.pushEnabled !== false,
    soundEnabled: settings.soundEnabled !== false,
    pushPermission,
    deadlineSnoozeMinutes: settings.deadlineSnoozeMinutes ?? 15,
    reminderSnoozeMinutes: settings.reminderSnoozeMinutes ?? 60,
    categories: settings.categories,
    tasks,
    tasksRef,
    trashedTasksRef,
    inAppNotifications,
    inAppNotificationsRef,
    sentNotificationsRef,
    notificationsClearedAtRef,
    setInAppNotifications,
    setSentNotifications,
    syncNotifStateToCloud,
    showToast,
  });
  activeSnoozesRefProxy.current = activeSnoozes;

  const buildPayload = useCallback(
    (overrides?: Partial<PersistedAppPayload>): PersistedAppPayload => ({
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      lastOwnerUid: user?.uid ?? lastOwnerUidRef.current ?? null,
      tasks,
      trashedTasks,
      completedHistory,
      archivedHistory,
      activityLogs: activityLogs.slice(0, MAX_CLOUD_LOGS),
      deletedIds,
      sentNotifications,
      inAppNotifications: inAppNotifications.slice(0, 80),
      activeSnoozes: activeSnoozes.slice(0, 40),
      notificationsClearedAt,
      settings,
      ...overrides,
    }),
    [
      user?.uid,
      tasks,
      trashedTasks,
      completedHistory,
      archivedHistory,
      activityLogs,
      deletedIds,
      sentNotifications,
      inAppNotifications,
      activeSnoozes,
      notificationsClearedAt,
      settings,
    ]
  );

  const addLog = useCallback(
    (action: string, description: string) => {
      const entry: ActivityLogItem = {
        id: uid('log'),
        ...(user ? { ownerId: user.uid } : {}),
        timestamp: new Date().toISOString(),
        action,
        description,
      };
      setActivityLogs((prev) => [entry, ...prev].slice(0, MAX_CLOUD_LOGS));
      if (user) {
        trackCloudWrite(addActivityLogToCloud(user.uid, entry), 'Log aktivitas cloud');
      }
    },
    [user, trackCloudWrite]
  );

  // 1. Initial Load (Local IndexedDB + Connection Check)
  useEffect(() => {
    let active = true;
    (async () => {
      testFirestoreConnection();
      const { payload, backups, dirHandle } = await loadLocalState();
      if (!active) return;
      lastOwnerUidRef.current = payload.lastOwnerUid ?? null;
      setTasks(payload.tasks);
      setTrashedTasks(purgeExpiredTrashedTasks(payload.trashedTasks || []));
      setCompletedHistory(payload.completedHistory);
      setArchivedHistory(payload.archivedHistory || []);
      setActivityLogs(payload.activityLogs);
      setDeletedIds(payload.deletedIds);
      setSentNotifications(payload.sentNotifications);
      const installedVerOnLoad = getEffectiveInstalledVersion();
      setInstalledAppVersion(installedVerOnLoad);
      const isNativeOnLoad = isCapacitorNativeRuntime();
      const isDesktopOnLoad = !isNativeOnLoad && isTauriDesktopRuntime();
      const bootPlatform = isNativeOnLoad
        ? 'android'
        : isDesktopOnLoad
        ? 'windows'
        : 'web';
      if (!isDesktopOnLoad || getCachedDesktopVersion()) {
        setVersionInstallHistory(recordInstalledVersionHistory(installedVerOnLoad, bootPlatform));
      }
      setInAppNotifications(
        (payload.inAppNotifications || []).filter((n) => {
          if (n.kind !== 'app_update' && n.taskId !== 'app_update') return true;
          if (!isNativeOnLoad && /apk/i.test(`${n.title} ${n.body}`)) return false;
          const verMatch = /^app_update_(.+)$/.exec(n.id);
          if (verMatch && compareSemver(verMatch[1], installedVerOnLoad) <= 0) return false;
          return true;
        })
      );
      setNotificationsClearedAt(payload.notificationsClearedAt ?? null);
      hydrateActiveSnoozes(payload.activeSnoozes);
      let mergedSettings = payload.settings;
      try {
        const rawCollapse = window.localStorage.getItem('TaskFlowPro_TasksCollapse_v1');
        if (rawCollapse) {
          const parsed = JSON.parse(rawCollapse) as {
            tasksCollapseQuickAdd?: boolean;
            tasksCollapseControls?: boolean;
            pinnedHeaders?: Partial<WorkspaceSettings['pinnedHeaders']>;
          };
          mergedSettings = {
            ...mergedSettings,
            ...(typeof parsed.tasksCollapseQuickAdd === 'boolean'
              ? { tasksCollapseQuickAdd: parsed.tasksCollapseQuickAdd }
              : {}),
            ...(typeof parsed.tasksCollapseControls === 'boolean'
              ? { tasksCollapseControls: parsed.tasksCollapseControls }
              : {}),
            ...(parsed.pinnedHeaders && typeof parsed.pinnedHeaders === 'object'
              ? {
                  pinnedHeaders: {
                    ...mergedSettings.pinnedHeaders,
                    ...parsed.pinnedHeaders,
                  },
                }
              : {}),
          };
        }
      } catch {
        // Ignore storage errors
      }
      setSettings(mergedSettings);
      setTaskDensity('compact');
      setTaskViewMode(mergedSettings.defaultTaskViewMode === 'kanban' ? 'kanban' : 'list');
      setInternalBackups(backups);
      setBackupDirHandle(dirHandle);
      setHydrated(true);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          void hideNativeSplashScreen();
          try {
            (
              window as unknown as {
                AndroidBridge?: { notifyAppReady?: () => void };
              }
            ).AndroidBridge?.notifyAppReady?.();
          } catch {
            // Ignore outside Android native WebView
          }
        });
      });
      if (isCapacitorNativeRuntime()) {
        void initNativeNotificationChannelsAndActions(
          payload.settings.deadlineSnoozeMinutes ?? 15,
          payload.settings.reminderSnoozeMinutes ?? 60
        );
        void checkNativeNotificationPermission().then((perm) => {
          if (active) setPushPermission(perm);
        });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // 2. Persist Local State & Publish Native Widget Snapshot whenever data changes
  useEffect(() => {
    if (!hydrated) return;
    saveLocalState(buildPayload()).catch(console.error);
  }, [hydrated, buildPayload]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('TaskFlowPro_FloatingPos_v5', floatingBarMobilePos);
    } catch {
      // Ignore storage errors
    }
  }, [floatingBarMobilePos]);

  // Native widget snapshot publishing is handled below after knownTags memo is computed.

  // 3. Apply Dark Mode class on <html> & native Android StatusBar
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('TaskFlowPro_Theme_v5', settings.theme);
    } catch {
      // Ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0f172a' : '#4f46e5');
    }
    void setupNativeStatusBar(isDark);
  }, [settings.theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const headerEl = topHeaderRef.current;
    if (!headerEl) return;
    const syncTopbarVar = () => {
      const h = Math.ceil(headerEl.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--tf-topbar-h', `${h}px`);
      }
    };
    syncTopbarVar();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncTopbarVar) : null;
    ro?.observe(headerEl);
    window.addEventListener('resize', syncTopbarVar);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncTopbarVar);
    };
  }, [hydrated]);

  const resetWorkspaceForAccountSwitch = useCallback(
    (nextOwnerUid: string | null) => {
      clearNativeBridgeData();
      resetFirestoreSyncSessionCache();
      clearActiveSnoozes();

      const cleanPayload = createCleanGuestPayload(settings.theme);
      cleanPayload.lastOwnerUid = nextOwnerUid;
      cleanPayload.activeSnoozes = [];
      lastOwnerUidRef.current = nextOwnerUid;
      autoArchivedOnceRef.current = false;
      initBackupTriggeredRef.current = false;
      sentNotificationsRef.current = {};
      notificationsClearedAtRef.current = null;

      setTasks([]);
      setTrashedTasks([]);
      setCompletedHistory([]);
      setArchivedHistory([]);
      setActivityLogs([]);
      setDeletedIds({});
      setSentNotifications({});
      setInAppNotifications([]);
      setNotificationsClearedAt(null);
      setSelectedTaskIds([]);
      setFilterCategory('all');
      setFilterSubcategory('all');
      setFilterTag('all');
      setTaskDensity('compact');
      setSettings(cleanPayload.settings);
      setInternalBackups([]);
      saveLocalState(cleanPayload).catch(console.error);
      saveLocalBackups([]).catch(console.error);
      return cleanPayload;
    },
    [clearActiveSnoozes, settings.theme]
  );

  const applySuppressedKeys = useCallback(
    (suppressedInput: Record<string, string> | string[]) => {
      const keys = Array.isArray(suppressedInput)
        ? suppressedInput
        : Object.keys(suppressedInput);
      if (keys.length === 0) return;
      const nowIso = new Date().toISOString();
      const nextSent = { ...sentNotificationsRef.current };
      let changed = false;
      for (const key of keys) {
        if (!nextSent[key]) {
          nextSent[key] = Array.isArray(suppressedInput)
            ? nowIso
            : suppressedInput[key] || nowIso;
          changed = true;
        }
      }
      if (!changed) return;
      sentNotificationsRef.current = nextSent;
      setSentNotifications(nextSent);
      syncNotifStateToCloud(
        inAppNotificationsRef.current,
        notificationsClearedAtRef.current,
        nextSent,
        activeSnoozesRefProxy.current
      );
    },
    [syncNotifStateToCloud]
  );

  const applyCloudWorkspacePartial = useCallback((partial: Partial<WorkspaceSettings>) => {
    const recentlyToggledCollapse = Date.now() - lastCollapseEditAtRef.current < 15000;
    const recentlyEditedCategories = Date.now() - lastCategoriesEditAtRef.current < 15000;
    setSettings((prev) => {
      const nextSettings: WorkspaceSettings = {
        ...prev,
        ...partial,
        tasksCollapseQuickAdd: recentlyToggledCollapse
          ? prev.tasksCollapseQuickAdd
          : typeof partial.tasksCollapseQuickAdd === 'boolean'
          ? partial.tasksCollapseQuickAdd
          : prev.tasksCollapseQuickAdd,
        tasksCollapseControls: recentlyToggledCollapse
          ? prev.tasksCollapseControls
          : typeof partial.tasksCollapseControls === 'boolean'
          ? partial.tasksCollapseControls
          : prev.tasksCollapseControls,
        tasksCollapseFilters: recentlyToggledCollapse
          ? prev.tasksCollapseFilters
          : typeof partial.tasksCollapseFilters === 'boolean'
          ? partial.tasksCollapseFilters
          : prev.tasksCollapseFilters,
        tasksCollapsePeriod: recentlyToggledCollapse
          ? prev.tasksCollapsePeriod
          : typeof partial.tasksCollapsePeriod === 'boolean'
          ? partial.tasksCollapsePeriod
          : prev.tasksCollapsePeriod,
        tasksCollapseQuickPresets: recentlyToggledCollapse
          ? prev.tasksCollapseQuickPresets
          : typeof partial.tasksCollapseQuickPresets === 'boolean'
          ? partial.tasksCollapseQuickPresets
          : prev.tasksCollapseQuickPresets,
        categories: recentlyEditedCategories
          ? prev.categories
          : partial.categories?.length
          ? partial.categories
          : prev.categories,
        notificationTemplates: partial.notificationTemplates?.length
          ? partial.notificationTemplates
          : prev.notificationTemplates,
        quickAddPresets: partial.quickAddPresets?.length
          ? partial.quickAddPresets
          : prev.quickAddPresets,
        pinnedHeaders: recentlyToggledCollapse
          ? prev.pinnedHeaders
          : partial.pinnedHeaders
          ? { ...prev.pinnedHeaders, ...partial.pinnedHeaders }
          : prev.pinnedHeaders,
      };
      try {
        window.localStorage.setItem(
          'TaskFlowPro_TasksCollapse_v1',
          JSON.stringify({
            tasksCollapseQuickAdd: Boolean(nextSettings.tasksCollapseQuickAdd),
            tasksCollapseControls: Boolean(nextSettings.tasksCollapseControls),
            pinnedHeaders: nextSettings.pinnedHeaders,
          })
        );
      } catch {
        // Ignore storage errors
      }
      return nextSettings;
    });
  }, []);

  const applyCloudNotificationsPayload = useCallback(
    ({
      notifications: cloudNotifs,
      clearedAt,
      sentKeys,
      activeSnoozes: cloudSnoozes,
      hasNotificationsField,
      hasSentKeysField,
      hasActiveSnoozesField,
    }: NonNullable<PulledCloudSnapshot['notifications']>) => {
      if (hasSentKeysField && sentKeys.length > 0) {
        const mergedSent = { ...sentNotificationsRef.current };
        let addedSent = false;
        const nowIso = new Date().toISOString();
        for (const k of sentKeys) {
          if (!mergedSent[k]) {
            mergedSent[k] = nowIso;
            addedSent = true;
          }
        }
        if (addedSent) {
          sentNotificationsRef.current = mergedSent;
          setSentNotifications(mergedSent);
        }
      }
      if (hasActiveSnoozesField) {
        applyCloudSnoozes(cloudSnoozes);
      }
      if (!hasNotificationsField) return;
      const localCleared = notificationsClearedAtRef.current;
      const effectiveCleared =
        clearedAt && (!localCleared || clearedAt >= localCleared) ? clearedAt : localCleared;
      if (effectiveCleared && effectiveCleared !== localCleared) {
        notificationsClearedAtRef.current = effectiveCleared;
        setNotificationsClearedAt(effectiveCleared);
      }
      setInAppNotifications((prev) => {
        const currentInstalledVer = getEffectiveInstalledVersion();
        const isStaleAppUpdate = (n: InAppNotification) => {
          if (n.kind !== 'app_update' && n.taskId !== 'app_update') return false;
          const verMatch = /^app_update_(.+)$/.exec(n.id);
          if (!verMatch) return false;
          return compareSemver(verMatch[1], currentInstalledVer) <= 0;
        };
        const localAppUpdates = prev.filter(
          (n) =>
            (n.kind === 'app_update' || n.taskId === 'app_update') &&
            !isStaleAppUpdate(n) &&
            (!effectiveCleared || n.createdAt > effectiveCleared)
        );
        const byId = new Map<string, InAppNotification>();
        for (const n of cloudNotifs) {
          if (n.kind === 'app_update' || n.taskId === 'app_update') continue;
          if (effectiveCleared && n.createdAt <= effectiveCleared) continue;
          byId.set(n.id, n);
        }
        for (const u of localAppUpdates) {
          if (!byId.has(u.id)) {
            byId.set(u.id, u);
          }
        }
        const next = Array.from(byId.values())
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 80);
        if (
          next.length === prev.length &&
          next.every((m, idx) => m.id === prev[idx]?.id && m.read === prev[idx]?.read)
        ) {
          return prev;
        }
        return next;
      });
    },
    [applyCloudSnoozes]
  );

  const applyPulledCloudSnapshot = useCallback(
    (uid: string, snap: PulledCloudSnapshot) => {
      if (snap.workspace) {
        applyCloudWorkspacePartial(snap.workspace);
      }
      if (snap.notifications) {
        applyCloudNotificationsPayload(snap.notifications);
      }
      const mergedTasks = mergePendingWithCloudTasks(
        snap.tasks,
        pendingMigrationRef.current.tasks,
        deletedIdsRef.current
      );
      tasksRef.current = mergedTasks;
      setTasks(mergedTasks);
      const validTrash = purgeExpiredTrashedTasks(snap.trashedTasks);
      const validIds = new Set(validTrash.map((item) => item.id));
      snap.trashedTasks.forEach((item) => {
        if (!validIds.has(item.id)) {
          trackCloudWrite(
            deleteTrashedTaskFromCloud(uid, item.id),
            'Bersihkan sampah kedaluwarsa'
          );
        }
      });
      setTrashedTasks(validTrash);
      setCompletedHistory(snap.completedHistory);
      setArchivedHistory(snap.archivedHistory);
      if (snap.activityLogs.length > 0) {
        setActivityLogs(snap.activityLogs);
      }
    },
    [applyCloudWorkspacePartial, applyCloudNotificationsPayload, trackCloudWrite]
  );

  const runDailyFirstSync = useCallback(
    async (
      uid: string,
      opts: {
        blocking: boolean;
        reason: 'startup' | 'wake' | 'rollover' | 'online_reconnect' | 'tray_sync';
      }
    ): Promise<boolean> => {
      if (dailySyncInFlightRef.current) {
        if (opts.blocking && !dailySyncOverlayOpenRef.current) {
          dailySyncBlockingRef.current = true;
          setDailySyncGateSettled(false);
          setDailySyncOverlay({
            open: true,
            phase: 'syncing',
            attempt: 1,
            maxAttempts: opts.reason === 'wake' ? 4 : 3,
            message:
              opts.reason === 'wake'
                ? 'Perangkat baru aktif kembali hari ini. Mengambil pembaruan data cloud terbaru...'
                : opts.reason === 'rollover'
                ? 'Hari baru dimulai. Menyinkronkan data dan jadwal terbaru dari cloud...'
                : 'Menyinkronkan data tugas, pengaturan, dan notifikasi hari ini sebelum membuka aplikasi...',
          });
        }
        return dailySyncInFlightRef.current;
      }

      dailySyncBlockingRef.current = opts.blocking;
      const shouldPauseNotifications =
        opts.blocking ||
        opts.reason === 'wake' ||
        opts.reason === 'startup' ||
        opts.reason === 'rollover';
      if (shouldPauseNotifications) {
        dailySyncGateSettledRef.current = false;
      }

      const taskPromise = (async () => {
        const retryDelays =
          opts.reason === 'wake'
            ? [0, 2000, 3500, 5000]
            : opts.reason === 'online_reconnect'
              ? [0]
              : [0, 2200, 3000];
        const pullTimeoutMs = opts.reason === 'wake' ? 9000 : 7000;
        const maxAttempts = retryDelays.length;

        if (opts.blocking || dailySyncBlockingRef.current) {
          dailySyncGateSettledRef.current = false;
          setDailySyncGateSettled(false);
          setDailySyncOverlay({
            open: true,
            phase: 'syncing',
            attempt: 1,
            maxAttempts,
            message:
              opts.reason === 'wake'
                ? 'Perangkat baru aktif kembali hari ini. Mengambil pembaruan data cloud terbaru...'
                : opts.reason === 'rollover'
                ? 'Hari baru dimulai. Menyinkronkan data dan jadwal terbaru dari cloud...'
                : 'Menyinkronkan data tugas, pengaturan, dan notifikasi hari ini sebelum membuka aplikasi...',
          });
        }
        setCloudStatus('syncing');

        for (let idx = 0; idx < maxAttempts; idx++) {
          const attemptNum = idx + 1;
          const waitMs = retryDelays[idx];
          if (waitMs > 0) {
            if (opts.blocking || dailySyncBlockingRef.current) {
              setDailySyncOverlay({
                open: true,
                phase: 'retrying',
                attempt: attemptNum,
                maxAttempts,
                message: `Koneksi internet belum stabil. Mencoba menyambung ulang (${attemptNum}/${maxAttempts})...`,
              });
            }
            await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
          } else if (opts.blocking || dailySyncBlockingRef.current) {
            setDailySyncOverlay((prev) => ({
              ...prev,
              open: true,
              phase: 'syncing',
              attempt: attemptNum,
              maxAttempts,
            }));
          }

          try {
            await refreshFirestoreConnection();
            await flushPendingCloudWrites(2000);
            if (
              pendingMigrationRef.current.tasks.length > 0 ||
              pendingMigrationRef.current.trashedTasks.length > 0 ||
              pendingMigrationRef.current.completedHistory.length > 0 ||
              pendingMigrationRef.current.archivedHistory.length > 0
            ) {
              await runPendingMigrationRetryRef.current(uid, { quietIfEmpty: false });
            }
            const snap = await pullUserCloudSnapshotFromServer(uid, pullTimeoutMs);
            applyPulledCloudSnapshot(uid, snap);
            const syncedNowMs = Date.now();
            const syncedDay = toDateStr(new Date(syncedNowMs));
            lastDailySyncDateRef.current = syncedDay;
            dailyGateClearedDateRef.current = syncedDay;
            lastHeartbeatMsRef.current = syncedNowMs;
            lastNotifCheckWallMsRef.current = syncedNowMs;
            pendingOnlineAutoSyncRef.current = false;
            cloudWaitStartedAtMsRef.current = null;
            lastCloudReconnectAttemptAtRef.current = syncedNowMs;
            try {
              window.localStorage.setItem('TaskFlowPro_LastDailySyncDate_v1', syncedDay);
              window.localStorage.removeItem('TaskFlowPro_PendingOnlineSync_v1');
              window.localStorage.removeItem('TaskFlowPro_CloudWaitStartedAt_v1');
            } catch {
              // Ignore storage errors
            }
            setCloudStatus('synced');
            if (opts.blocking || dailySyncBlockingRef.current) {
              setDailySyncOverlay({
                open: false,
                phase: 'ready',
                attempt: attemptNum,
                maxAttempts,
                message: 'Sinkronisasi berhasil.',
              });
            } else if (opts.reason === 'online_reconnect') {
              showToast('Koneksi Pulih', 'Data cloud berhasil disinkronkan otomatis.', 'success');
            } else if (opts.reason === 'tray_sync') {
              showToast('Sinkronisasi Selesai', 'Data cloud & pengingat berhasil diperbarui.', 'success');
              if (isTauriDesktopRuntime()) {
                void sendDesktopNotification(
                  'Sinkronisasi Selesai',
                  'Data cloud dan jadwal pengingat berhasil diperbarui.',
                  { kind: 'reminder', tag: 'tray_sync_ok' }
                );
              }
            }
            dailySyncGateSettledRef.current = true;
            setDailySyncGateSettled(true);
            window.setTimeout(() => {
              void runUrgentCheckRef.current();
            }, 150);
            return true;
          } catch (err) {
            console.warn(
              `Daily sync attempt ${attemptNum}/${maxAttempts} failed:`,
              err instanceof Error ? err.message : err
            );
          }
        }

        const fallbackNowMs = Date.now();
        lastHeartbeatMsRef.current = fallbackNowMs;
        lastNotifCheckWallMsRef.current = fallbackNowMs;
        lastCloudReconnectAttemptAtRef.current = fallbackNowMs;
        pendingOnlineAutoSyncRef.current = true;
        if (
          !cloudWaitStartedAtMsRef.current ||
          opts.reason === 'startup' ||
          opts.reason === 'wake' ||
          opts.reason === 'rollover' ||
          opts.reason === 'tray_sync'
        ) {
          cloudWaitStartedAtMsRef.current = fallbackNowMs;
        }
        try {
          window.localStorage.setItem('TaskFlowPro_PendingOnlineSync_v1', '1');
          window.localStorage.setItem(
            'TaskFlowPro_CloudWaitStartedAt_v1',
            String(cloudWaitStartedAtMsRef.current)
          );
        } catch {
          // Ignore storage errors
        }
        setCloudStatus('error');

        if (opts.blocking || dailySyncBlockingRef.current) {
          setDailySyncOverlay({
            open: true,
            phase: 'offline',
            attempt: maxAttempts,
            maxAttempts,
            message:
              'Belum ada koneksi internet. Notifikasi ditahan hingga 15 menit sambil menunggu sinkronisasi cloud.',
          });
          await new Promise<void>((resolve) => window.setTimeout(resolve, 950));
          setDailySyncOverlay((prev) => ({ ...prev, open: false }));
          dailySyncGateSettledRef.current = true;
          setDailySyncGateSettled(true);
          showToast(
            'Mode Offline Aktif',
            'Data lokal ditampilkan sementara. Notifikasi otomatis menunggu koneksi internet hingga 15 menit.',
            'warning'
          );
        } else {
          dailySyncGateSettledRef.current = true;
          setDailySyncGateSettled(true);
          if (opts.reason === 'tray_sync') {
            showToast(
              'Mode Offline Aktif',
              'Data lokal ditampilkan sementara. Notifikasi otomatis menunggu koneksi internet hingga 15 menit.',
              'warning'
            );
            if (isTauriDesktopRuntime()) {
              void sendDesktopNotification(
                'Sinkronisasi Tertunda (Offline)',
                'Menunggu koneksi internet untuk memperbarui jadwal notifikasi terbaru (maks. 15 menit).',
                { kind: 'reminder', tag: 'tray_sync_offline' }
              );
            }
          } else {
            notifySyncIssueSystem(
              'TaskFlow Pro Belum Sinkron',
              'Tidak dapat menghubungi cloud. Data lokal tetap aman dan akan disinkronkan ulang otomatis.',
              'cloud_sync_offline'
            );
          }
        }

        window.setTimeout(() => {
          void runUrgentCheckRef.current();
        }, 150);
        return false;
      })().finally(() => {
        dailySyncInFlightRef.current = null;
        dailySyncBlockingRef.current = false;
      });

      dailySyncInFlightRef.current = taskPromise;
      return taskPromise;
    },
    [applyPulledCloudSnapshot, showToast]
  );

  runDailyFirstSyncRef.current = runDailyFirstSync;

  // 4. Subscribe to Firebase Auth & Real-time Firestore Listeners
  useEffect(() => {
    const authFallbackTimer = window.setTimeout(() => {
      setAuthResolved(true);
    }, 3500);

    const unsubAuth = subscribeAuthState((authUser, token) => {
      window.clearTimeout(authFallbackTimer);
      const prevUid = prevAuthUidRef.current;
      const prevEmail = prevAuthEmailRef.current;
      const prevCalConnected = prevCalendarConnectedRef.current;

      setUser(authUser);
      setCalendarAccessToken(token);
      setAuthResolved(true);

      if (authUser) {
        manualSignOutRef.current = false;
        setAuthDisconnectedBanner(null);
        if (
          prevUid === authUser.uid &&
          prevCalConnected &&
          !token &&
          calendarDisconnectNotifiedUidRef.current !== authUser.uid
        ) {
          calendarDisconnectNotifiedUidRef.current = authUser.uid;
          showToast(
            'Koneksi Google Calendar Terputus',
            'Sesi kalender habis. Klik "Hubungkan GCal" di menu samping untuk menyambungkan ulang.',
            'warning',
            { durationMs: 6500 }
          );
          pushSyncInAppNotification({
            taskId: 'calendar_disconnected',
            title: 'Google Calendar Perlu Dihubungkan Ulang',
            body: 'Sesi akses Google Calendar telah berakhir. Sinkronisasi tugas cloud tetap berjalan normal.',
            urgent: false,
          });
        }
        if (token) {
          calendarDisconnectNotifiedUidRef.current = null;
        }
        prevAuthUidRef.current = authUser.uid;
        prevAuthEmailRef.current = authUser.email || authUser.displayName || null;
        prevCalendarConnectedRef.current = Boolean(token);
        try {
          window.localStorage.setItem(
            'TaskFlowPro_LastActiveAuth_v1',
            JSON.stringify({
              uid: authUser.uid,
              email: prevAuthEmailRef.current,
            })
          );
        } catch {
          // Ignore storage errors
        }
      } else {
        let persistedLastEmail: string | null = null;
        let hadPersistedAuth = false;
        try {
          const rawLastAuth = window.localStorage.getItem('TaskFlowPro_LastActiveAuth_v1');
          if (rawLastAuth) {
            const parsed = JSON.parse(rawLastAuth) as { uid?: string; email?: string | null };
            if (parsed && typeof parsed.uid === 'string' && parsed.uid.length > 0) {
              hadPersistedAuth = true;
              persistedLastEmail = typeof parsed.email === 'string' ? parsed.email : null;
            }
          }
          if (manualSignOutRef.current) {
            window.localStorage.removeItem('TaskFlowPro_LastActiveAuth_v1');
          }
        } catch {
          // Ignore storage errors
        }
        const wasUnexpectedDisconnect = Boolean(
          (prevUid || hadPersistedAuth) && !manualSignOutRef.current
        );
        const disconnectedEmail = prevEmail || persistedLastEmail;
        prevAuthUidRef.current = null;
        prevAuthEmailRef.current = null;
        prevCalendarConnectedRef.current = false;
        calendarDisconnectNotifiedUidRef.current = null;
        manualSignOutRef.current = false;

        migratedUidRef.current = null;
        resetFirestoreSyncSessionCache();
        setCloudStatus('local');
        setCalendars([]);
        setGoogleEvents([]);
        pendingOnlineAutoSyncRef.current = false;
        cloudWaitStartedAtMsRef.current = null;
        dailyGateClearedDateRef.current = null;
        setDailySyncOverlay((prev) => (prev.open ? { ...prev, open: false } : prev));
        dailySyncGateSettledRef.current = true;
        setDailySyncGateSettled(true);

        if (wasUnexpectedDisconnect) {
          const emailLabel = disconnectedEmail ? ` (${disconnectedEmail})` : '';
          const msg = `Sesi login Google${emailLabel} terputus atau berakhir. Perubahan baru sementara disimpan lokal — silakan login ulang untuk melanjutkan sinkronisasi cloud.`;
          setAuthDisconnectedBanner({ at: new Date().toISOString(), lastEmail: disconnectedEmail });
          showToast('Sesi Google Terputus', msg, 'warning', { durationMs: 7500 });
          pushSyncInAppNotification({
            taskId: 'auth_disconnected',
            title: 'Sesi Login Google Terputus',
            body: msg,
            urgent: true,
          });
          notifySyncIssueSystem('Sesi Login Google Terputus', msg, 'auth_disconnected', true);
          try {
            window.localStorage.removeItem('TaskFlowPro_LastActiveAuth_v1');
          } catch {
            // Ignore storage errors
          }
        }
      }
    });
    const unsubTokenBridge = subscribeCloudAuthBridge((sessionJson) => {
      saveNativeCloudAuthSession(sessionJson);
    });
    return () => {
      window.clearTimeout(authFallbackTimer);
      unsubAuth();
      unsubTokenBridge();
    };
  }, [notifySyncIssueSystem, pushSyncInAppNotification, showToast]);

  useEffect(() => {
    if (!hydrated || !authResolved) return;
    if (!user) {
      dailySyncGateSettledRef.current = true;
      setDailySyncGateSettled(true);
      setDailySyncOverlay((prev) => (prev.open ? { ...prev, open: false } : prev));
      return;
    }

    let unsubCloud: (() => void) | null = null;
    let cancelled = false;

    const isCrossAccountSwitch = Boolean(
      lastOwnerUidRef.current && lastOwnerUidRef.current !== user.uid
    );
    const activePayloadForMigration = isCrossAccountSwitch
      ? resetWorkspaceForAccountSwitch(user.uid)
      : null;

    if (!isCrossAccountSwitch) {
      lastOwnerUidRef.current = user.uid;
    }

    (async () => {
      setCloudStatus('syncing');
      if (migratedUidRef.current !== user.uid && !migrationInFlightRef.current) {
        migrationInFlightRef.current = true;
        try {
          let migRes: MigrationResult;
          if (isCrossAccountSwitch && activePayloadForMigration) {
            migRes = await migrateLocalDataToCloud(
              user.uid,
              [],
              [],
              activePayloadForMigration.settings,
              {},
              [],
              []
            );
          } else {
            migRes = await migrateLocalDataToCloud(
              user.uid,
              tasksRef.current,
              completedHistoryRef.current,
              settingsRef.current,
              deletedIdsRef.current,
              trashedTasksRef.current,
              archivedHistoryRef.current
            );
          }
          if (!cancelled) {
            applyMigrationOutcome(user.uid, migRes);
          }
        } catch (migErr) {
          console.error('Cloud migration warning:', migErr);
          if (!cancelled) {
            updatePendingMigrationState({
              tasks: isCrossAccountSwitch ? [] : [...tasksRef.current],
              trashedTasks: isCrossAccountSwitch ? [] : [...trashedTasksRef.current],
              completedHistory: isCrossAccountSwitch ? [] : [...completedHistoryRef.current],
              archivedHistory: isCrossAccountSwitch ? [] : [...archivedHistoryRef.current],
            });
            setCloudStatus('error');
            const errMsg =
              'Gagal memeriksa/menggabungkan data lokal ke cloud. Tugas lokal tetap aman dan akan dicoba ulang saat koneksi pulih.';
            showToast('Migrasi Cloud Tertunda', errMsg, 'warning', { durationMs: 6500 });
            pushSyncInAppNotification({
              taskId: 'sync_alert',
              title: 'Migrasi Cloud Tertunda',
              body: errMsg,
              urgent: true,
            });
          }
        } finally {
          migrationInFlightRef.current = false;
        }
      }
      if (cancelled) return;

      const todayStr = toDateStr(new Date());
      const needsFirstSyncToday =
        lastDailySyncDateRef.current !== todayStr &&
        dailyGateClearedDateRef.current !== todayStr;

      await runDailyFirstSyncRef.current(user.uid, {
        blocking: needsFirstSyncToday,
        reason: 'startup',
      });
      if (cancelled) return;

      try {
        unsubCloud = subscribeToUserCloudData(user.uid, {
          onWorkspaceUpdate: (partial) => {
            applyCloudWorkspacePartial(partial);
            setCloudStatus((cur) => (pendingMigrationRef.current.tasks.length > 0 ? cur : 'synced'));
          },
          onNotificationsSync: (notifPayload) => {
            applyCloudNotificationsPayload(notifPayload);
          },
          onTasksUpdate: (cloudTasks) => {
            const mergedTasks = mergePendingWithCloudTasks(
              cloudTasks,
              pendingMigrationRef.current.tasks,
              deletedIdsRef.current
            );
            tasksRef.current = mergedTasks;
            setTasks(mergedTasks);
            setCloudStatus((cur) => (pendingMigrationRef.current.tasks.length > 0 ? cur : 'synced'));
          },
          onTrashUpdate: (cloudTrash) => {
            const validTrash = purgeExpiredTrashedTasks(cloudTrash);
            const validIds = new Set(validTrash.map((item) => item.id));
            cloudTrash.forEach((item) => {
              if (!validIds.has(item.id)) {
                trackCloudWrite(
                  deleteTrashedTaskFromCloud(user.uid, item.id),
                  'Bersihkan sampah kedaluwarsa'
                );
              }
            });
            setTrashedTasks(validTrash);
          },
          onHistoryUpdate: (cloudHistory) => {
            setCompletedHistory(cloudHistory);
          },
          onArchiveUpdate: (cloudArchive) => {
            setArchivedHistory(cloudArchive);
          },
          onLogsUpdate: (cloudLogs) => {
            if (cloudLogs.length > 0) {
              setActivityLogs(cloudLogs);
            }
          },
          onError: (err) => {
            console.error('Cloud listener error:', err);
            setCloudStatus('error');
            const errMsg = err instanceof Error ? err.message : String(err || '');
            const lowerErr = errMsg.toLowerCase();
            if (
              (typeof navigator !== 'undefined' && !navigator.onLine) ||
              lowerErr.includes('offline') ||
              lowerErr.includes('unavailable') ||
              lowerErr.includes('network')
            ) {
              pendingOnlineAutoSyncRef.current = true;
              try {
                window.localStorage.setItem('TaskFlowPro_PendingOnlineSync_v1', '1');
              } catch {
                // Ignore storage errors
              }
            }
            const now = Date.now();
            const msg =
              err instanceof Error ? err.message : 'Gagal mengambil data terbaru dari server.';
            if (
              (typeof navigator === 'undefined' || navigator.onLine) &&
              now - lastCloudErrorToastRef.current > 20000
            ) {
              lastCloudErrorToastRef.current = now;
              showToast('Sinkronisasi Cloud Terganggu', msg, 'warning');
            }
            notifySyncIssueSystem('Sinkronisasi Cloud Terganggu', msg, 'cloud_listener_error');
          },
        });
      } catch (err) {
        console.error('Cloud setup error:', err);
        setCloudStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      if (unsubCloud) unsubCloud();
    };
    // Only re-subscribe when authenticated uid, auth resolution, or hydration changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, authResolved, user?.uid]);

  // 5. Load Google Calendar List & Month Events when Calendar access token is active
  const refreshGoogleCalendarData = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? calendarAccessToken;
      if (!token) return;
      setIsLoadingCalendar(true);
      try {
        const calList = await fetchCalendarList(token);
        setCalendars(calList);
        const selIds =
          settings.selectedCalendarIds && settings.selectedCalendarIds.length > 0
            ? settings.selectedCalendarIds
            : ['primary'];
        const events = await fetchCalendarEventsForMonth(
          token,
          calList,
          selIds,
          calYear,
          calMonth
        );
        setGoogleEvents(events);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memuat Google Calendar';
        showToast('Google Calendar', message, 'warning');
        if (message.includes('401')) {
          setCalendarAccessToken(null);
          if (userRef.current && calendarDisconnectNotifiedUidRef.current !== userRef.current.uid) {
            calendarDisconnectNotifiedUidRef.current = userRef.current.uid;
            pushSyncInAppNotification({
              taskId: 'calendar_disconnected',
              title: 'Google Calendar Perlu Dihubungkan Ulang',
              body: 'Sesi Google Calendar kedaluwarsa (401). Silakan hubungkan ulang akun Google Calendar.',
              urgent: false,
            });
          }
        }
      } finally {
        setIsLoadingCalendar(false);
      }
    },
    [calendarAccessToken, settings.selectedCalendarIds, calYear, calMonth, showToast]
  );

  useEffect(() => {
    if (calendarAccessToken) {
      refreshGoogleCalendarData(calendarAccessToken);
    }
  }, [calendarAccessToken, calYear, calMonth, settings.selectedCalendarIds, refreshGoogleCalendarData]);

  // 6. Urgent & Reminder Push Notification Evaluator Interval (15s) — Gated until Daily First-Sync Settles
  useEffect(() => {
    if (!hydrated || !dailySyncGateSettled) return;
    const runCheck = async () => {
      const nowMs = Date.now();
      const todayKey = toDateStr(new Date(nowMs));
      const activeUser = userRef.current;
      const gateDecision = evaluateNotificationSyncGate({
        hasCloudUser: Boolean(activeUser),
        dailyGateSettled: dailySyncGateSettledRef.current,
        syncInFlight: Boolean(dailySyncInFlightRef.current),
        todayKey,
        lastDailySyncDate: lastDailySyncDateRef.current,
        dailyGateClearedDate: dailyGateClearedDateRef.current,
        nowMs,
        lastCheckWallMs: lastNotifCheckWallMsRef.current,
        awaitingCloudReconnect: pendingOnlineAutoSyncRef.current,
        cloudWaitStartedAtMs: cloudWaitStartedAtMsRef.current,
      });

      if (!gateDecision.allow) {
        if (gateDecision.reason === 'wake_gap' && activeUser) {
          dailySyncGateSettledRef.current = false;
          lastNotifCheckWallMsRef.current = nowMs;
          lastHeartbeatMsRef.current = nowMs;
          const needsDaily =
            lastDailySyncDateRef.current !== todayKey &&
            dailyGateClearedDateRef.current !== todayKey;
          syncClockAndDateRef.current();
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: needsDaily,
            reason: 'wake',
          });
        } else if (gateDecision.reason === 'needs_daily_sync' && activeUser) {
          dailySyncGateSettledRef.current = false;
          lastNotifCheckWallMsRef.current = nowMs;
          syncClockAndDateRef.current();
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: true,
            reason: 'rollover',
          });
        } else if (
          gateDecision.reason === 'awaiting_cloud_grace' ||
          gateDecision.reason === 'sync_in_flight'
        ) {
          lastNotifCheckWallMsRef.current = nowMs;
          lastHeartbeatMsRef.current = nowMs;
        }
        return;
      }

      if (pendingOnlineAutoSyncRef.current && activeUser) {
        dailyGateClearedDateRef.current = todayKey;
      }

      lastNotifCheckWallMsRef.current = nowMs;
      if (urgentCheckInFlightRef.current) {
        urgentCheckRerunRef.current = true;
        return;
      }
      urgentCheckInFlightRef.current = true;
      try {
        evaluateDueSnoozesRef.current();
        const latestSettings = settingsRef.current;
        const res = await evaluateDueAndUrgentNotifications({
          tasks: tasksRef.current,
          templates: latestSettings.notificationTemplates,
          sentNotifications: sentNotificationsRef.current,
          soundEnabled: latestSettings.soundEnabled !== false,
          pushEnabled: latestSettings.pushEnabled !== false,
          deadlineSnoozeMinutes: latestSettings.deadlineSnoozeMinutes ?? 15,
          reminderSnoozeMinutes: latestSettings.reminderSnoozeMinutes ?? 60,
          categories: latestSettings.categories,
          onReserveSentKeys: (keys) => {
            const nextSent = { ...sentNotificationsRef.current, ...keys };
            sentNotificationsRef.current = nextSent;
            setSentNotifications(nextSent);
          },
        });

        const hasNewSentKeys = Object.keys(res.newSentKeys).length > 0;
        if (res.newInApp.length > 0 || hasNewSentKeys) {
          const nextSentMap = { ...sentNotificationsRef.current, ...res.newSentKeys };
          sentNotificationsRef.current = nextSentMap;
          setSentNotifications(nextSentMap);
          const clearedCutoff = notificationsClearedAtRef.current;
          const cutoffMs = clearedCutoff ? Date.parse(clearedCutoff) : NaN;
          const mergedNotifs =
            res.newInApp.length > 0
              ? [...res.newInApp, ...inAppNotificationsRef.current]
                  .filter((n) => {
                    if (!clearedCutoff) return true;
                    const nMs = Date.parse(n.createdAt);
                    return Number.isFinite(nMs) && Number.isFinite(cutoffMs)
                      ? nMs > cutoffMs
                      : n.createdAt > clearedCutoff;
                  })
                  .slice(0, 80)
              : inAppNotificationsRef.current;
          if (res.newInApp.length > 0) {
            setInAppNotifications(mergedNotifs);
            res.urgentLogs.forEach((l) => addLog(l.action, l.description));
            const first = res.newInApp[0];
            showToast(first.title, first.body, first.urgent ? 'danger' : 'warning');
          }
          syncNotifStateToCloud(mergedNotifs, clearedCutoff, nextSentMap);
        }
      } finally {
        urgentCheckInFlightRef.current = false;
        if (urgentCheckRerunRef.current) {
          urgentCheckRerunRef.current = false;
          void runUrgentCheckRef.current();
        }
      }
    };

    runUrgentCheckRef.current = runCheck;
    void runCheck();
    const timer = setInterval(runCheck, 15000);
    return () => clearInterval(timer);
  }, [
    hydrated,
    dailySyncGateSettled,
    tasks,
    settings.notificationTemplates,
    settings.soundEnabled,
    settings.pushEnabled,
    settings.deadlineSnoozeMinutes,
    settings.reminderSnoozeMinutes,
    settings.categories,
    addLog,
    showToast,
    syncNotifStateToCloud,
  ]);

  // 6b. Sync Upcoming Task Reminders & Snooze Action Labels to Android OS AlarmManager
  useEffect(() => {
    if (!hydrated || !dailySyncGateSettled || !isCapacitorNativeRuntime()) return;
    const dlMins = settings.deadlineSnoozeMinutes ?? 15;
    const remMins = settings.reminderSnoozeMinutes ?? 60;
    const extraSpecs: { kind: 'deadline' | 'reminder'; minutes: number }[] = [];
    tasks.forEach((t) => {
      if (t.status !== 'active') return;
      const isRem = !hasValidDeadline(t) && hasValidReminder(t);
      const kind: 'deadline' | 'reminder' = isRem ? 'reminder' : 'deadline';
      const mins = resolveTaskSnoozeMinutes(
        t,
        settings.categories,
        { deadlineSnoozeMinutes: dlMins, reminderSnoozeMinutes: remMins },
        kind
      );
      extraSpecs.push({ kind, minutes: mins });
    });
    const timer = window.setTimeout(() => {
      void refreshNativeNotificationActionTypes(dlMins, remMins, extraSpecs);
      void syncNativeScheduledNotifications({
        tasks,
        templates: settings.notificationTemplates,
        pushEnabled: settings.pushEnabled !== false,
        sentNotifications: sentNotificationsRef.current,
        deadlineSnoozeMinutes: dlMins,
        reminderSnoozeMinutes: remMins,
        categories: settings.categories,
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    dailySyncGateSettled,
    tasks,
    sentNotifications,
    settings.notificationTemplates,
    settings.pushEnabled,
    settings.deadlineSnoozeMinutes,
    settings.reminderSnoozeMinutes,
    settings.categories,
    pushPermission,
  ]);

  // 7. Auto Backup & Auto Snapshot Internal Scheduler
  const runFullBackup = useCallback(
    async (trigger = 'Manual', writeLocal = false, silentToast = false) => {
      const snap = JSON.parse(JSON.stringify(buildPayload())) as PersistedAppPayload;
      const json = JSON.stringify(snap, null, 2);
      const entry: InternalBackupEntry = {
        id: uid('bkp'),
        createdAt: new Date().toISOString(),
        trigger,
        taskCount: snap.tasks.length,
        historyCount: snap.completedHistory.length,
        sizeLabel: `${(new Blob([json]).size / 1024).toFixed(1)} KB`,
        snapshot: snap,
      };
      let slotCount = 1;
      setInternalBackups((prev) => {
        const updated = [entry, ...prev].slice(0, MAX_INTERNAL_BACKUPS);
        slotCount = updated.length;
        saveLocalBackups(updated).catch(console.error);
        return updated;
      });

      if (writeLocal) {
        const fn = `TaskFlow_Backup_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16)}.json`;
        let savedToDir = false;
        if (backupDirHandle) {
          try {
            const permHandle = backupDirHandle as FileSystemDirectoryHandle & {
              queryPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
              requestPermission?: (desc: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
            };
            const p = permHandle.queryPermission
              ? await permHandle.queryPermission({ mode: 'readwrite' })
              : 'granted';
            if (
              p === 'granted' ||
              (permHandle.requestPermission &&
                (await permHandle.requestPermission({ mode: 'readwrite' })) === 'granted')
            ) {
              const fh = await backupDirHandle.getFileHandle(fn, { create: true });
              const w = await fh.createWritable();
              await w.write(json);
              await w.close();
              savedToDir = true;
            }
          } catch {
            savedToDir = false;
          }
        }
        if (!savedToDir) {
          downloadBlob(new Blob([json], { type: 'application/json' }), fn);
        }
      }

      addLog('Backup', `Snapshot backup (${trigger}) tersimpan.`);
      if (!silentToast) {
        showToast('Backup Berhasil', `Slot internal: ${slotCount}/${MAX_INTERNAL_BACKUPS}`, 'success');
      }
    },
    [buildPayload, backupDirHandle, addLog, showToast]
  );

  const runFullBackupRef = useRef(runFullBackup);
  runFullBackupRef.current = runFullBackup;

  useEffect(() => {
    if (!hydrated) return;
    if (internalBackups.length === 0 && !initBackupTriggeredRef.current) {
      initBackupTriggeredRef.current = true;
      runFullBackupRef.current('Inisialisasi Awal', false, true);
    }
    const timer = window.setInterval(() => {
      const nowMs = Date.now();
      if (settings.autoBackupEnabled) {
        const intervalMs = (Number(settings.autoBackupIntervalMinutes) || 60) * 60000;
        const lastMs = settings.lastAutoBackupAt
          ? new Date(settings.lastAutoBackupAt).getTime()
          : 0;
        if (nowMs - lastMs >= intervalMs) {
          setSettings((prev) => ({ ...prev, lastAutoBackupAt: new Date().toISOString() }));
          runFullBackupRef.current('Otomatis Terjadwal', settings.autoBackupWriteLocal !== false);
        }
      }
      if (settings.autoSnapshotEnabled) {
        const snapIntervalMs = (Number(settings.autoSnapshotIntervalMinutes) || 1440) * 60000;
        const lastSnapMs = settings.lastAutoSnapshotAt
          ? new Date(settings.lastAutoSnapshotAt).getTime()
          : 0;
        if (nowMs - lastSnapMs >= snapIntervalMs) {
          setSettings((prev) => ({ ...prev, lastAutoSnapshotAt: new Date().toISOString() }));
          runFullBackupRef.current('Snapshot Otomatis', false, true);
        }
      }
    }, 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hydrated,
    settings.autoBackupEnabled,
    settings.autoBackupIntervalMinutes,
    settings.lastAutoBackupAt,
    settings.autoSnapshotEnabled,
    settings.autoSnapshotIntervalMinutes,
    settings.lastAutoSnapshotAt,
  ]);

  // 8. LIFO Overlay Stack, Keyboard Shortcuts (Ctrl+K & 1-by-1 Esc), Mobile Back (popstate), Scroll Floating Bar, & Left-Edge Swipe
  const closeOverlayByKey = useCallback((key: OverlayKey) => {
    switch (key) {
      case 'confirm':
        lastExitBackAtRef.current = 0;
        setConfirmDialog(null);
        break;
      case 'exportPreview':
        setExportPreview((p) => ({ ...p, open: false }));
        break;
      case 'twoWaySync':
        setTwoWaySyncPlan(null);
        break;
      case 'commandPalette':
        setCommandPaletteOpen(false);
        break;
      case 'quickCatFilterModal':
        setQuickCatFilterModalOpen(false);
        break;
      case 'presetModal':
        setPresetModalOpen(false);
        break;
      case 'templateModal':
        setTemplateModalOpen(false);
        break;
      case 'taskModal':
        setTaskModalOpen(false);
        setTaskPrefillDraft(null);
        break;
      case 'quickSheet':
        setQuickSheetOpen(false);
        break;
      case 'notifModal':
        setNotifModalOpen(false);
        break;
      case 'apkUpdateModal':
        setApkUpdateModalOpen(false);
        break;
      case 'changelogModal':
        setChangelogModalOpen(false);
        break;
      case 'digestModal':
        setDigestModalOpen(false);
        break;
      case 'hashtagProgress':
        setHashtagProgressOpen(false);
        break;
      case 'hashtagManager':
        setHashtagManagerOpen(false);
        break;
      case 'trashModal':
        setTrashModalOpen(false);
        break;
      case 'settingsDetailCategory':
        setSettingsDetailCategoryName(null);
        break;
      case 'sidebar':
        setSidebarOpen(false);
        break;
    }
  }, []);

  const registerInlineCancel = useCallback((id: string, onCancel: () => void) => {
    inlineCancelStackRef.current = [
      ...inlineCancelStackRef.current.filter((item) => item.id !== id),
      { id, onCancel },
    ];
    setInlineCancelCount(inlineCancelStackRef.current.length);
    return () => {
      const before = inlineCancelStackRef.current.length;
      const next = inlineCancelStackRef.current.filter((item) => item.id !== id);
      if (next.length !== before) {
        inlineCancelStackRef.current = next;
        setInlineCancelCount(next.length);
      }
    };
  }, []);

  const popTopInlineCancel = useCallback((): boolean => {
    const stack = inlineCancelStackRef.current;
    if (stack.length === 0) return false;
    const top = stack[stack.length - 1];
    inlineCancelStackRef.current = stack.slice(0, -1);
    setInlineCancelCount(inlineCancelStackRef.current.length);
    top.onCancel();
    return true;
  }, []);

  const closeTopmostOverlay = useCallback((): boolean => {
    const stack = overlayStackRef.current;
    if (stack.length === 0) return false;
    const top = stack[stack.length - 1];
    overlayStackRef.current = stack.slice(0, -1);
    setOverlayStack(overlayStackRef.current);
    closeOverlayByKey(top);
    return true;
  }, [closeOverlayByKey]);

  const getOverlayZIndex = (key: OverlayKey) => {
    const idx = overlayStack.indexOf(key);
    return idx >= 0 ? 50 + idx * 2 : 50;
  };

  const activeOverlayFlags: [OverlayKey, boolean][] = [
    ['sidebar', sidebarOpen],
    ['settingsDetailCategory', settingsDetailCategoryName !== null],
    ['trashModal', trashModalOpen],
    ['hashtagProgress', hashtagProgressOpen],
    ['hashtagManager', hashtagManagerOpen],
    ['digestModal', digestModalOpen],
    ['notifModal', notifModalOpen],
    ['apkUpdateModal', apkUpdateModalOpen],
    ['changelogModal', changelogModalOpen],
    ['quickSheet', quickSheetOpen],
    ['taskModal', taskModalOpen],
    ['templateModal', templateModalOpen],
    ['presetModal', presetModalOpen],
    ['quickCatFilterModal', quickCatFilterModalOpen],
    ['commandPalette', commandPaletteOpen],
    ['twoWaySync', twoWaySyncPlan !== null],
    ['exportPreview', exportPreview.open],
    ['confirm', confirmDialog !== null],
  ];
  const activeOverlayCount = activeOverlayFlags.filter(([, isOpen]) => isOpen).length;

  useEffect(() => {
    const activeSet = new Set<OverlayKey>(
      activeOverlayFlags.filter(([, isOpen]) => isOpen).map(([k]) => k)
    );
    const nextStack = overlayStackRef.current.filter((k) => activeSet.has(k));
    activeSet.forEach((k) => {
      if (!nextStack.includes(k)) {
        nextStack.push(k);
      }
    });
    const prevStack = overlayStackRef.current;
    const changed =
      prevStack.length !== nextStack.length ||
      prevStack.some((item, idx) => item !== nextStack[idx]);
    overlayStackRef.current = nextStack;
    if (changed) {
      setOverlayStack(nextStack);
    }

    if (!isCapacitorNativeRuntime() && !isTauriDesktopRuntime()) {
      const isHome =
        nextStack.length === 0 && inlineCancelCount === 0 && currentView === 'tasks';
      if (!isHome) {
        if (!hasBackSentinelRef.current) {
          try {
            window.history.pushState({ taskflowGuard: true }, '');
            hasBackSentinelRef.current = true;
          } catch {
            // Ignore restricted history contexts
          }
        }
      } else if (hasBackSentinelRef.current) {
        ignoreNextPopstateRef.current = true;
        hasBackSentinelRef.current = false;
        try {
          window.history.back();
        } catch {
          ignoreNextPopstateRef.current = false;
        }
        window.setTimeout(() => {
          ignoreNextPopstateRef.current = false;
        }, 150);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeOverlayCount,
    inlineCancelCount,
    currentView,
    sidebarOpen,
    settingsDetailCategoryName,
    trashModalOpen,
    hashtagProgressOpen,
    hashtagManagerOpen,
    digestModalOpen,
    notifModalOpen,
    apkUpdateModalOpen,
    changelogModalOpen,
    quickSheetOpen,
    taskModalOpen,
    templateModalOpen,
    presetModalOpen,
    quickCatFilterModalOpen,
    commandPaletteOpen,
    twoWaySyncPlan,
    exportPreview.open,
    confirmDialog,
  ]);

  // Lock document & inactive popup scroll so only the topmost active overlay scrolls
  useEffect(() => {
    const findOverlays = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>('.fixed.inset-0, [data-active-sidebar="true"]')
      );

    const getTopOverlay = (): HTMLElement | null => {
      const overlays = findOverlays();
      let top: HTMLElement | null = null;
      let topZ = -Infinity;
      for (const el of overlays) {
        const zRaw = window.getComputedStyle(el).zIndex;
        const z = zRaw === 'auto' ? 0 : Number(zRaw) || 0;
        if (z >= topZ) {
          topZ = z;
          top = el;
        }
      }
      return top;
    };

    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtmlOverflow = htmlEl.style.overflow;
    const prevBodyOverflow = bodyEl.style.overflow;
    const prevHtmlOverscroll = htmlEl.style.overscrollBehavior;
    const prevBodyOverscroll = bodyEl.style.overscrollBehavior;
    const prevBodyPaddingRight = bodyEl.style.paddingRight;
    let locked = false;
    let listenersAttached = false;
    let rafId: number | null = null;
    let lastTouchX = 0;
    let lastTouchY = 0;

    const canScrollWithinTopOverlay = (
      target: EventTarget | null,
      dx: number,
      dy: number
    ): boolean => {
      const topOverlay = getTopOverlay();
      if (!topOverlay) return true;
      const el =
        target instanceof HTMLElement
          ? target
          : target instanceof Node
          ? target.parentElement
          : null;
      if (!el || !topOverlay.contains(el)) return false;

      const isHorizontal = Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 0;
      let cur: HTMLElement | null = el;
      while (cur && topOverlay.contains(cur)) {
        const style = window.getComputedStyle(cur);
        if (isHorizontal) {
          const ox = style.overflowX;
          if ((ox === 'auto' || ox === 'scroll') && cur.scrollWidth > cur.clientWidth + 1) {
            const atLeft = dx < 0 && cur.scrollLeft <= 0;
            const atRight = dx > 0 && cur.scrollLeft + cur.clientWidth >= cur.scrollWidth - 1;
            if (!atLeft && !atRight) return true;
          }
        } else {
          const oy = style.overflowY;
          if (
            (cur.tagName === 'TEXTAREA' || oy === 'auto' || oy === 'scroll') &&
            cur.scrollHeight > cur.clientHeight + 1
          ) {
            const atTop = dy < 0 && cur.scrollTop <= 0;
            const atBottom = dy > 0 && cur.scrollTop + cur.clientHeight >= cur.scrollHeight - 1;
            if (!atTop && !atBottom) return true;
          }
        }
        if (cur === topOverlay) break;
        cur = cur.parentElement;
      }
      return false;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !locked) return;
      if (!canScrollWithinTopOverlay(e.target, e.deltaX, e.deltaY)) {
        e.preventDefault();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        lastTouchX = e.touches[0].clientX;
        lastTouchY = e.touches[0].clientY;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!locked || e.touches.length !== 1) return;
      const dx = lastTouchX - e.touches[0].clientX;
      const dy = lastTouchY - e.touches[0].clientY;
      lastTouchX = e.touches[0].clientX;
      lastTouchY = e.touches[0].clientY;
      if (dx === 0 && dy === 0) return;
      if (!canScrollWithinTopOverlay(e.target, dx, dy)) {
        e.preventDefault();
      }
    };

    const attachLockListeners = () => {
      if (listenersAttached) return;
      document.addEventListener('wheel', onWheel, { passive: false });
      document.addEventListener('touchstart', onTouchStart, { passive: true });
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      listenersAttached = true;
    };

    const detachLockListeners = () => {
      if (!listenersAttached) return;
      document.removeEventListener('wheel', onWheel);
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      listenersAttached = false;
    };

    const syncBodyLock = () => {
      const hasOverlay = activeOverlayCount > 0 || findOverlays().length > 0;
      if (hasOverlay && !locked) {
        const scrollbarW = Math.max(0, window.innerWidth - htmlEl.clientWidth);
        htmlEl.style.overflow = 'hidden';
        bodyEl.style.overflow = 'hidden';
        htmlEl.style.overscrollBehavior = 'none';
        bodyEl.style.overscrollBehavior = 'none';
        if (scrollbarW > 0) {
          bodyEl.style.paddingRight = `${scrollbarW}px`;
        }
        locked = true;
        attachLockListeners();
      } else if (!hasOverlay && locked) {
        htmlEl.style.overflow = prevHtmlOverflow;
        bodyEl.style.overflow = prevBodyOverflow;
        htmlEl.style.overscrollBehavior = prevHtmlOverscroll;
        bodyEl.style.overscrollBehavior = prevBodyOverscroll;
        bodyEl.style.paddingRight = prevBodyPaddingRight;
        locked = false;
        detachLockListeners();
      }
    };

    syncBodyLock();

    const observer = new MutationObserver((mutations) => {
      let hasElementDelta = false;
      for (const m of mutations) {
        if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
          hasElementDelta = true;
          break;
        }
      }
      if (!hasElementDelta || rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncBodyLock();
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      detachLockListeners();
      if (locked) {
        htmlEl.style.overflow = prevHtmlOverflow;
        bodyEl.style.overflow = prevBodyOverflow;
        htmlEl.style.overscrollBehavior = prevHtmlOverscroll;
        bodyEl.style.overscrollBehavior = prevBodyOverscroll;
        bodyEl.style.paddingRight = prevBodyPaddingRight;
      }
    };
  }, [activeOverlayCount]);

  useEffect(() => {
    const onPopState = () => {
      if (ignoreNextPopstateRef.current) {
        ignoreNextPopstateRef.current = false;
        return;
      }
      // Browser already consumed our sentinel when Back triggered popstate
      hasBackSentinelRef.current = false;
      if (popTopInlineCancel()) {
        return;
      }
      if (closeTopmostOverlay()) {
        return;
      }
      if (currentViewRef.current !== 'tasks') {
        setCurrentView('tasks');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [closeTopmostOverlay, popTopInlineCancel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (popTopInlineCancel()) {
          e.preventDefault();
          return;
        }
        if (closeTopmostOverlay()) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeTopmostOverlay, popTopInlineCancel]);

  useEffect(() => {
    let rafId: number | null = null;
    const checkScroll = () => {
      rafId = null;
      setScrolledPastTasksHeader(window.scrollY > 240);
    };
    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(checkScroll);
    };
    checkScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Handlers
  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      manualSignOutRef.current = false;
      const res = await googleSignIn();
      setAuthDisconnectedBanner(null);
      setUser(res.user);
      if (res.accessToken) {
        calendarDisconnectNotifiedUidRef.current = null;
        setCalendarAccessToken(res.accessToken);
        refreshGoogleCalendarData(res.accessToken);
      }
      showToast(
        'Terhubung ke Cloud Sync',
        res.user.email || res.user.displayName || '',
        'success'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal masuk dengan Google';
      showToast('Login Google Gagal', message, 'danger');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleConnectGoogleCalendar = async () => {
    setIsSigningIn(true);
    try {
      const res = await connectGoogleCalendar();
      calendarDisconnectNotifiedUidRef.current = null;
      setCalendarAccessToken(res.accessToken);
      showToast(
        'Google Calendar Terhubung',
        res.user.email || res.user.displayName || 'Akses kalender aktif',
        'success'
      );
      refreshGoogleCalendarData(res.accessToken);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungkan Google Calendar';
      showToast('Koneksi Calendar Gagal', message, 'danger');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    manualSignOutRef.current = true;
    setAuthDisconnectedBanner(null);
    try {
      window.localStorage.removeItem('TaskFlowPro_LastActiveAuth_v1');
    } catch {
      // Ignore storage errors
    }
    updatePendingMigrationState({
      tasks: [],
      trashedTasks: [],
      completedHistory: [],
      archivedHistory: [],
    });
    try {
      await googleSignOut();
    } catch (err) {
      manualSignOutRef.current = false;
      const message = err instanceof Error ? err.message : 'Gagal keluar dari akun Google';
      showToast('Gagal Keluar Akun', message, 'danger');
      return;
    }
    setUser(null);
    setCalendarAccessToken(null);
    setCalendars([]);
    setGoogleEvents([]);
    setCloudStatus('local');
    resetWorkspaceForAccountSwitch(null);
    showToast(
      'Keluar dari Akun Cloud',
      'Sesi lokal telah dibersihkan agar data akun sebelumnya tetap aman.',
      'info'
    );
  };

  const handleUpdateSettings = (partial: Partial<WorkspaceSettings>) => {
    const hasCollapseOrPinUpdate =
      partial.tasksCollapseQuickAdd !== undefined ||
      partial.tasksCollapseControls !== undefined ||
      partial.tasksCollapseFilters !== undefined ||
      partial.tasksCollapsePeriod !== undefined ||
      partial.tasksCollapseQuickPresets !== undefined ||
      partial.pinnedHeaders !== undefined;
    const next = { ...settingsRef.current, ...partial };
    settingsRef.current = next;
    if (partial.categories !== undefined) {
      lastCategoriesEditAtRef.current = Date.now();
    }
    if (hasCollapseOrPinUpdate) {
      lastCollapseEditAtRef.current = Date.now();
      try {
        window.localStorage.setItem(
          'TaskFlowPro_TasksCollapse_v1',
          JSON.stringify({
            tasksCollapseQuickAdd: Boolean(next.tasksCollapseQuickAdd),
            tasksCollapseControls: Boolean(next.tasksCollapseControls),
            pinnedHeaders: next.pinnedHeaders,
          })
        );
      } catch {
        // Ignore storage errors
      }
    }
    setSettings(next);
    if (user) {
      const changedKeys = Object.keys(partial) as (keyof WorkspaceSettings)[];
      trackCloudWrite(
        syncWorkspaceSettingsToCloud(user.uid, next, changedKeys),
        'Sinkronisasi pengaturan'
      );
    }
  };

  const handleReorderCategoryByKey = (srcKey: string, targetKey: string) => {
    if (!srcKey || !targetKey || srcKey === targetKey) return;
    const cats = settingsRef.current.categories;
    const fromIdx = cats.findIndex((c) => c.name.trim().toLowerCase() === srcKey);
    const toIdx = cats.findIndex((c) => c.name.trim().toLowerCase() === targetKey);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const nextCats = [...cats];
    const [moved] = nextCats.splice(fromIdx, 1);
    nextCats.splice(toIdx, 0, moved);
    handleUpdateSettings({ categories: nextCats });
    showToast('Urutan Kategori Diperbarui', `"${moved.name}" dipindahkan`, 'info');
  };

  const {
    draggingCatKey: draggingCatGroupKey,
    dragOverCatKey: dragOverCatGroupKey,
    activeDragPreview: activeCatDragPreview,
    startHeaderPointerDown: startTasksCatHeaderPointerDown,
    shouldSuppressClick: shouldSuppressTasksCatClick,
  } = useCategoryPointerDrag({
    onReorderByKey: handleReorderCategoryByKey,
  });

  const toggleTheme = () => {
    handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  const toggleViewPin = (view: AppView) => {
    const nextPinned = !settings.pinnedHeaders[view];
    handleUpdateSettings({
      pinnedHeaders: { ...settings.pinnedHeaders, [view]: nextPinned },
    });
    showToast(nextPinned ? 'Header Disematkan' : 'Pin Header Dilepas', '', 'info');
  };

  const handleSaveTask = (
    data: Omit<TaskItem, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'cycleCount' | 'completedAt'>,
    editingId: string | null
  ) => {
    const nowIso = new Date().toISOString();
    if (editingId) {
      const target = tasks.find((t) => t.id === editingId);
      if (!target) return;
      if (target.status === 'completed') {
        showToast('Tugas Sudah Selesai', 'Aktifkan kembali tugas sebelum mengubah detailnya.', 'warning');
        return;
      }
      const updatedTask: TaskItem = {
        ...target,
        ...data,
        ...(user ? { ownerId: target.ownerId || user.uid } : {}),
        updatedAt: nowIso,
      };
      setTasks((prev) => prev.map((t) => (t.id === editingId ? updatedTask : t)));
      applySuppressedKeys(
        collectSuppressedKeysOnUserReschedule(target, updatedTask, settings.notificationTemplates)
      );
      if (user) {
        trackCloudWrite(updateTaskDetailsInCloud(user.uid, updatedTask), 'Perbarui tugas');
      }
      addLog('Edit Tugas', `Memperbarui "${data.title}"`);
      showToast('Tugas diperbarui', data.title, 'success');
    } else {
      const newTask: TaskItem = {
        id: uid('tsk'),
        ...(user ? { ownerId: user.uid } : {}),
        ...data,
        status: 'active',
        cycleCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      };
      setTasks((prev) => [newTask, ...prev]);
      if (user) {
        trackCloudWrite(createTaskInCloud(user.uid, newTask), 'Simpan tugas baru');
      }
      addLog('Tugas Baru', `Menambahkan "${data.title}"`);
      showToast('Tugas ditambahkan', data.title, 'success');
    }
  };

  const handleToggleTaskComplete = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const prevSnapshot: TaskItem = JSON.parse(JSON.stringify(target));
    const now = new Date();
    const nowIso = now.toISOString();

    if (target.status === 'completed') {
      const reopened: TaskItem = {
        ...target,
        status: 'active',
        completedAt: null,
        updatedAt: nowIso,
      };
      setTasks((prev) => prev.map((t) => (t.id === taskId ? reopened : t)));
      if (user) {
        trackCloudWrite(reopenTaskInCloud(user.uid, taskId), 'Aktifkan ulang tugas');
      }
      addLog('Aktifkan Ulang', target.title);
      showToast('Tugas Diaktifkan Kembali', target.title, 'info', {
        actionLabel: 'Urungkan',
        onAction: () => {
          setTasks((prev) => prev.map((t) => (t.id === taskId ? prevSnapshot : t)));
          if (user) {
            trackCloudWrite(
              updateTaskCycleOrCompleteInCloud(user.uid, prevSnapshot),
              'Urungkan aktifkan ulang'
            );
          }
        },
      });
      return;
    }

    const hasDl = hasValidDeadline(target);
    const hasRem = !hasDl && hasValidReminder(target);
    const dueMs = parseDueTimestamp(target);
    const wasOnTime = !hasDl || dueMs === null || now.getTime() <= dueMs;
    const doneCount = (target.subtasks || []).filter((s) => s.done).length;

    const historyEntry: CompletedHistoryItem = {
      id: uid('hist'),
      ...(user ? { ownerId: user.uid } : {}),
      taskId: target.id,
      title: target.title,
      category: target.category,
      subcategory: target.subcategory || '',
      priority: target.priority,
      hasDeadline: hasDl,
      dueDate: target.dueDate,
      dueTime: target.dueTime,
      tags: sanitizeTagList(target.tags),
      recurrence: target.recurrence,
      customIntervalValue: target.customIntervalValue || 1,
      customIntervalUnit: target.customIntervalUnit || 'days',
      cycleCount: target.cycleCount || 1,
      subtasksSummary: `${doneCount}/${(target.subtasks || []).length}`,
      subtasksSnapshot: JSON.parse(JSON.stringify(target.subtasks || [])),
      completedAt: nowIso,
      wasOnTime,
    };

    setCompletedHistory((prev) => [historyEntry, ...prev]);
    if (user) {
      trackCloudWrite(addCompletedHistoryToCloud(user.uid, historyEntry), 'Simpan riwayat selesai');
    }

    let updatedTask: TaskItem;
    const isRegen = (hasDl || hasRem) && target.recurrence !== 'none' && target.autoRegenerate;
    let nextDate: string | null = null;
    if (isRegen) {
      const baseDate = hasDl ? target.dueDate : target.reminderDate || null;
      nextDate = computeNextDueDate(
        baseDate,
        target.recurrence,
        target.customIntervalValue || 1,
        target.customIntervalUnit || 'days'
      );
      updatedTask = {
        ...target,
        dueDate: hasDl ? nextDate : target.dueDate,
        reminderDate: hasRem ? nextDate : target.reminderDate,
        cycleCount: (target.cycleCount || 1) + 1,
        subtasks:
          target.resetSubtasksOnRepeat && Array.isArray(target.subtasks)
            ? target.subtasks.map((s) => ({ ...s, done: false, completedAt: null }))
            : target.subtasks,
        updatedAt: nowIso,
      };
      addLog('Selesai & Regenerasi', `"${target.title}" → siklus berikutnya ${nextDate}`);
    } else {
      updatedTask = {
        ...target,
        status: 'completed',
        completedAt: nowIso,
        updatedAt: nowIso,
      };
      addLog('Tugas Selesai', target.title);
    }

    setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    if (user) {
      trackCloudWrite(updateTaskCycleOrCompleteInCloud(user.uid, updatedTask), 'Selesaikan tugas');
    }
    const hasNotifMatch = inAppNotificationsRef.current.some((n) => n.taskId === taskId);
    const { nextSnoozes, pruned: hasSnoozeMatch } = pruneSnoozeForTask(taskId);
    if (hasNotifMatch || hasSnoozeMatch) {
      const nextNotifs = hasNotifMatch
        ? inAppNotificationsRef.current.filter((n) => n.taskId !== taskId)
        : inAppNotificationsRef.current;
      if (hasNotifMatch) setInAppNotifications(nextNotifs);
      syncNotifStateToCloud(
        nextNotifs,
        notificationsClearedAtRef.current,
        sentNotificationsRef.current,
        nextSnoozes
      );
    }

    showToast(
      isRegen ? 'Selesai & Ter-generate Ulang' : 'Tugas Selesai',
      isRegen ? `Jadwal berikutnya: ${nextDate}` : target.title,
      'success',
      {
        actionLabel: 'Urungkan',
        onAction: () => {
          setTasks((prev) => prev.map((t) => (t.id === taskId ? prevSnapshot : t)));
          setCompletedHistory((prev) => prev.filter((h) => h.id !== historyEntry.id));
          if (user) {
            if (isRegen) {
              trackCloudWrite(
                updateTaskCycleOrCompleteInCloud(user.uid, prevSnapshot),
                'Urungkan regenerasi tugas'
              );
            } else {
              trackCloudWrite(reopenTaskInCloud(user.uid, taskId), 'Urungkan selesai tugas');
            }
            trackCloudWrite(
              deleteCompletedHistoryFromCloud(user.uid, historyEntry.id),
              'Hapus riwayat urungkan'
            );
          }
          addLog('Urungkan Selesai', target.title);
        },
      }
    );
  };

  const handleRestoreFromTrash = (taskId: string, silent = false) => {
    const trashed = trashedTasks.find((t) => t.id === taskId);
    if (!trashed) return;
    const { deletedAt: _omit, ...restored } = trashed;
    const nextTask: TaskItem = { ...restored, updatedAt: new Date().toISOString() };
    setTrashedTasks((prev) => prev.filter((t) => t.id !== taskId));
    setTasks((prev) => [nextTask, ...prev.filter((t) => t.id !== taskId)]);
    if (user) {
      trackCloudWrite(restoreTaskFromTrashInCloud(user.uid, nextTask), 'Pulihkan tugas');
    }
    addLog('Pulihkan Tugas', nextTask.title);
    if (!silent) {
      showToast('Tugas Dipulihkan', nextTask.title, 'success');
    }
  };

  const handlePermanentDeleteFromTrash = (taskId: string) => {
    const trashed = trashedTasks.find((t) => t.id === taskId);
    setTrashedTasks((prev) => prev.filter((t) => t.id !== taskId));
    setDeletedIds((prev) => ({ ...prev, [taskId]: new Date().toISOString() }));
    if (user) {
      trackCloudWrite(deleteTrashedTaskFromCloud(user.uid, taskId), 'Hapus permanen sampah');
    }
    if (trashed) {
      addLog('Hapus Permanen', trashed.title);
      showToast('Dihapus Permanen', trashed.title, 'warning');
    }
  };

  const handleEmptyTrash = () => {
    if (trashedTasks.length === 0) return;
    const snapshotList = [...trashedTasks];
    setConfirmDialog({
      open: true,
      title: 'Kosongkan Tempat Sampah?',
      description: `${snapshotList.length} tugas di Tempat Sampah akan dihapus permanen dan tidak bisa dipulihkan kembali.`,
      confirmLabel: 'Kosongkan Permanen',
      danger: true,
      onConfirm: async () => {
        const nowIso = new Date().toISOString();
        setTrashedTasks([]);
        setDeletedIds((prev) => {
          const next = { ...prev };
          snapshotList.forEach((t) => {
            next[t.id] = nowIso;
          });
          return next;
        });
        if (user) {
          for (const item of snapshotList) {
            trackCloudWrite(deleteTrashedTaskFromCloud(user.uid, item.id), 'Kosongkan sampah');
          }
        }
        addLog('Kosongkan Sampah', `${snapshotList.length} tugas dihapus permanen`);
        showToast('Tempat Sampah Dikosongkan', `${snapshotList.length} tugas dihapus`, 'warning');
      },
    });
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const trashedItem: TrashedTaskItem = {
      ...JSON.parse(JSON.stringify(target)),
      deletedAt: new Date().toISOString(),
    };
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setSelectedTaskIds((prev) => prev.filter((id) => id !== taskId));
    setTrashedTasks((prev) => [trashedItem, ...prev.filter((t) => t.id !== taskId)]);
    const { nextSnoozes, pruned: snoozePruned } = pruneSnoozeForTask(taskId);
    if (snoozePruned) {
      syncNotifStateToCloud(
        inAppNotificationsRef.current,
        notificationsClearedAtRef.current,
        sentNotificationsRef.current,
        nextSnoozes
      );
    }
    if (user) {
      trackCloudWrite(moveTaskToTrashInCloud(user.uid, trashedItem), 'Pindah ke tempat sampah');
    }
    addLog('Ke Tempat Sampah', target.title);
    showToast('Dipindah ke Tempat Sampah', target.title, 'warning', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTrashedTasks((prev) => prev.filter((t) => t.id !== taskId));
        setTasks((prev) => [target, ...prev.filter((t) => t.id !== taskId)]);
        if (user) {
          trackCloudWrite(restoreTaskFromTrashInCloud(user.uid, target), 'Urungkan hapus tugas');
        }
        addLog('Urungkan Hapus', target.title);
      },
    });
  };

  const handleToggleSubtask = (taskId: string, subId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'completed') return;
    const nowIso = new Date().toISOString();
    const updated: TaskItem = {
      ...target,
      subtasks: (target.subtasks || []).map((s) =>
        s.id === subId
          ? { ...s, done: !s.done, completedAt: !s.done ? nowIso : null }
          : s
      ),
      updatedAt: nowIso,
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, updated), 'Update subtask');
    }
  };

  const handleAddSubtask = (taskId: string, subTitle: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'completed') return;
    const cleanTitle = subTitle.trim().slice(0, 300);
    if (!cleanTitle) return;
    const nowIso = new Date().toISOString();
    const updated: TaskItem = {
      ...target,
      subtasks: [
        ...(target.subtasks || []),
        { id: uid('sub'), title: cleanTitle, done: false, completedAt: null },
      ],
      updatedAt: nowIso,
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, updated), 'Tambah subtask');
    }
  };

  const handleDeleteSubtask = (taskId: string, subId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'completed') return;
    const nowIso = new Date().toISOString();
    const updated: TaskItem = {
      ...target,
      subtasks: (target.subtasks || []).filter((s) => s.id !== subId),
      updatedAt: nowIso,
    };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, updated), 'Hapus subtask');
    }
  };

  // Google Calendar Mutations (ALL guarded by explicit ConfirmModal or CalendarSyncPlanModal)
  const handleSyncTaskToCalendar = (task: TaskItem) => {
    if (task.status === 'completed') {
      showToast('Tugas Sudah Selesai', 'Aktifkan kembali tugas sebelum sinkronisasi ke Google Calendar.', 'warning');
      return;
    }
    if (!calendarAccessToken) {
      showToast('Perlu Izin Google Calendar', 'Silakan masuk / hubungkan Google Calendar terlebih dahulu.', 'warning');
      return;
    }
    const targetCal = resolveTargetCalendarForTask(
      task,
      settings.targetCalendarId,
      settings.categoryCalendarMap
    );
    const isUpdate = Boolean(task.googleCalendarEventId);

    setConfirmDialog({
      open: true,
      title: isUpdate
        ? 'Perbarui Acara Google Calendar?'
        : 'Kirim Tugas ke Google Calendar?',
      description: isUpdate
        ? `Acara Google Calendar untuk tugas "${task.title}" (${task.dueDate || task.reminderDate || 'hari ini'} ${task.dueTime || task.reminderTime || '09:00'}) akan diperbarui sesuai jadwal terbaru.`
        : `Tugas "${task.title}" pada tanggal ${task.dueDate || task.reminderDate || 'hari ini'} pukul ${task.dueTime || task.reminderTime || '09:00'} akan ditambahkan sebagai acara baru di Google Calendar (${targetCal === 'primary' ? 'Utama' : targetCal}).`,
      confirmLabel: isUpdate ? 'Perbarui di Google Calendar' : 'Kirim ke Google Calendar',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          if (isUpdate && task.googleCalendarEventId) {
            const upd = await updateCalendarEventFromTask(
              calendarAccessToken,
              targetCal,
              task.googleCalendarEventId,
              task
            );
            setTasks((prev) =>
              prev.map((t) =>
                t.id === task.id
                  ? {
                      ...t,
                      googleCalendarUpdatedAt: upd.updated || new Date().toISOString(),
                    }
                  : t
              )
            );
            if (user) {
              trackCloudWrite(
                updateTaskCalendarLinkInCloud(
                  user.uid,
                  task.id,
                  task.googleCalendarEventId,
                  targetCal,
                  upd.updated
                ),
                'Perbarui tautan Google Calendar'
              );
            }
            addLog('Google Calendar', `Memperbarui acara "${task.title}"`);
            showToast('Google Calendar Diperbarui', task.title, 'success');
          } else {
            const res = await createCalendarEventFromTask(
              calendarAccessToken,
              targetCal,
              task
            );
            setTasks((prev) =>
              prev.map((t) =>
                t.id === task.id
                  ? {
                      ...t,
                      googleCalendarEventId: res.eventId,
                      googleCalendarId: targetCal,
                      googleCalendarUpdatedAt: res.updated || new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                    }
                  : t
              )
            );
            if (user) {
              trackCloudWrite(
                updateTaskCalendarLinkInCloud(
                  user.uid,
                  task.id,
                  res.eventId,
                  targetCal,
                  res.updated
                ),
                'Simpan tautan Google Calendar'
              );
            }
            addLog('Google Calendar', `Menambahkan acara "${task.title}"`);
            showToast('Terkirim ke Google Calendar', task.title, 'success');
          }
          await refreshGoogleCalendarData();
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Gagal sinkronisasi Calendar';
          showToast('Gagal Sinkronisasi Calendar', message, 'danger');
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleOpenTwoWaySync = () => {
    if (!calendarAccessToken) {
      showToast(
        'Hubungkan Google Calendar',
        'Masuk & izinkan Google Calendar terlebih dahulu untuk sinkronisasi 2 arah.',
        'warning'
      );
      return;
    }
    const plan = analyzeTwoWayCalendarSync(
      tasks,
      googleEvents,
      settings.targetCalendarId,
      settings.categoryCalendarMap
    );
    setTwoWaySyncPlan(plan);
  };

  const handleExecuteTwoWaySync = async (selection: {
    googleToTaskIds: string[];
    taskToGoogleIds: string[];
    unlinkedCreateIds: string[];
  }) => {
    if (!calendarAccessToken || !twoWaySyncPlan) return;
    const plan = twoWaySyncPlan;
    setTwoWaySyncPlan(null);
    let updatedLocalCount = 0;
    let updatedGoogleCount = 0;
    let createdGoogleCount = 0;

    try {
      // 1. Google Calendar -> TaskFlow local & Firestore updates
      const g2tMap = new Map(
        plan.fromGoogleToTask
          .filter((i) => selection.googleToTaskIds.includes(i.task.id))
          .map((i) => [i.task.id, i])
      );
      if (g2tMap.size > 0) {
        const nowIso = new Date().toISOString();
        const changedTasks: TaskItem[] = tasks
          .filter((t) => g2tMap.has(t.id))
          .map((t) => {
            const item = g2tMap.get(t.id)!;
            const useReminder = !hasValidDeadline(t) && hasValidReminder(t);
            return {
              ...t,
              title: item.nextTitle,
              hasDeadline: !useReminder,
              dueDate: !useReminder ? item.nextDate : t.dueDate,
              dueTime: !useReminder ? item.nextTime || t.dueTime || '09:00' : t.dueTime,
              reminderDate: useReminder ? item.nextDate : t.reminderDate,
              reminderTime: useReminder
                ? item.nextTime || t.reminderTime || '09:00'
                : t.reminderTime,
              googleCalendarUpdatedAt: item.event.updated || nowIso,
              updatedAt: nowIso,
            };
          });
        const changedMap = new Map(changedTasks.map((nt) => [nt.id, nt]));
        const suppressedFromGcal: Record<string, string> = {};
        changedTasks.forEach((nt) => {
          const prevTask = tasks.find((p) => p.id === nt.id);
          if (prevTask) {
            Object.assign(
              suppressedFromGcal,
              collectSuppressedKeysOnUserReschedule(prevTask, nt, settings.notificationTemplates)
            );
          }
        });
        applySuppressedKeys(suppressedFromGcal);
        setTasks((prev) => prev.map((t) => changedMap.get(t.id) || t));
        if (user) {
          for (const nt of changedTasks) {
            trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Sync GCal ke TaskFlow');
            trackCloudWrite(
              updateTaskCalendarLinkInCloud(
                user.uid,
                nt.id,
                nt.googleCalendarEventId || '',
                nt.googleCalendarId || 'primary',
                nt.googleCalendarUpdatedAt
              ),
              'Sync tautan GCal ke TaskFlow'
            );
          }
        }
        updatedLocalCount = changedTasks.length;
      }

      // 2. TaskFlow -> Google Calendar updates
      for (const item of plan.fromTaskToGoogle) {
        if (!selection.taskToGoogleIds.includes(item.task.id)) continue;
        const upd = await updateCalendarEventFromTask(
          calendarAccessToken,
          item.calendarId,
          item.event.id,
          item.task
        );
        setTasks((prev) =>
          prev.map((t) =>
            t.id === item.task.id
              ? { ...t, googleCalendarUpdatedAt: upd.updated || new Date().toISOString() }
              : t
          )
        );
        if (user) {
          trackCloudWrite(
            updateTaskCalendarLinkInCloud(
              user.uid,
              item.task.id,
              item.event.id,
              item.calendarId,
              upd.updated
            ),
            'Update tautan GCal'
          );
        }
        updatedGoogleCount += 1;
      }

      // 3. Create new Google Calendar events for unlinked tasks
      for (const item of plan.unlinkedCreates) {
        if (!selection.unlinkedCreateIds.includes(item.task.id)) continue;
        const res = await createCalendarEventFromTask(
          calendarAccessToken,
          item.calendarId,
          item.task
        );
        setTasks((prev) =>
          prev.map((t) =>
            t.id === item.task.id
              ? {
                  ...t,
                  googleCalendarEventId: res.eventId,
                  googleCalendarId: item.calendarId,
                  googleCalendarUpdatedAt: res.updated || new Date().toISOString(),
                }
              : t
          )
        );
        if (user) {
          trackCloudWrite(
            updateTaskCalendarLinkInCloud(
              user.uid,
              item.task.id,
              res.eventId,
              item.calendarId,
              res.updated
            ),
            'Tautan baru GCal'
          );
        }
        createdGoogleCount += 1;
      }

      await refreshGoogleCalendarData();
      const summary = `${updatedLocalCount} ke TaskFlow, ${updatedGoogleCount} diperbarui di GCal, ${createdGoogleCount} baru di GCal`;
      addLog('Sync 2 Arah GCal', summary);
      showToast('Sinkronisasi 2 Arah Selesai', summary, 'success');
    } catch (err) {
      showToast(
        'Sebagian Sinkronisasi Gagal',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat sync.',
        'danger'
      );
    }
  };

  const handleRequestCreateGoogleEvent = (payload: {
    calendarId: string;
    summary: string;
    description: string;
    date: string;
    startTime: string;
    durationMinutes: number;
  }) => {
    if (!calendarAccessToken) return;
    setConfirmDialog({
      open: true,
      title: 'Buat Acara Baru di Google Calendar?',
      description: `Acara "${payload.summary}" akan dibuat pada ${payload.date} pukul ${payload.startTime} (${payload.durationMinutes} menit) di Google Calendar Anda.`,
      confirmLabel: 'Buat Acara',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await createStandaloneCalendarEvent(calendarAccessToken, payload.calendarId, payload);
          addLog('Google Calendar', `Membuat acara baru "${payload.summary}"`);
          showToast('Acara Google Calendar Dibuat', payload.summary, 'success');
          await refreshGoogleCalendarData();
        } catch (err) {
          showToast(
            'Gagal Membuat Acara',
            err instanceof Error ? err.message : '',
            'danger'
          );
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleRequestDeleteGoogleEvent = (ev: GoogleCalendarEvent) => {
    if (!calendarAccessToken) return;
    setConfirmDialog({
      open: true,
      title: 'Hapus Acara Google Calendar?',
      description: `Acara "${ev.summary}" (${ev.startDate}${ev.startTime ? ` ${ev.startTime}` : ''}) akan dihapus secara permanen dari Google Calendar Anda. Tindakan ini tidak dapat dibatalkan.`,
      confirmLabel: 'Hapus dari Google Calendar',
      danger: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteCalendarEvent(calendarAccessToken, ev.calendarId, ev.id);
          addLog('Google Calendar', `Menghapus acara "${ev.summary}"`);
          showToast('Acara Dihapus dari Google Calendar', ev.summary, 'warning');
          await refreshGoogleCalendarData();
        } catch (err) {
          showToast(
            'Gagal Menghapus Acara',
            err instanceof Error ? err.message : '',
            'danger'
          );
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  };

  const handleImportGoogleEventAsTask = (ev: GoogleCalendarEvent) => {
    const nowIso = new Date().toISOString();
    const newTask: TaskItem = {
      id: uid('tsk'),
      ...(user ? { ownerId: user.uid } : {}),
      title: ev.summary.replace(/^\[TaskFlow\]\s*/i, ''),
      description: ev.description || (ev.location ? `Lokasi: ${ev.location}` : ''),
      category: settings.categories[0]?.name || 'Umum',
      subcategory: '',
      priority: 'medium',
      hasDeadline: true,
      dueDate: ev.startDate,
      dueTime: ev.startTime || '09:00',
      hasReminder: false,
      reminderDate: null,
      reminderTime: null,
      tags: [],
      recurrence: 'none',
      customIntervalValue: 1,
      customIntervalUnit: 'days',
      autoRegenerate: false,
      resetSubtasksOnRepeat: true,
      notifyOffsets: ['H-1', 'on_time'],
      customNotifs: [],
      subtasks: [],
      status: 'active',
      cycleCount: 1,
      googleCalendarEventId: ev.id,
      googleCalendarId: ev.calendarId,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: null,
    };
    setTasks((prev) => [newTask, ...prev]);
    if (user) {
      trackCloudWrite(createTaskInCloud(user.uid, newTask), 'Impor acara GCal');
    }
    addLog('Impor Calendar', `Mengimpor "${newTask.title}" sebagai tugas`);
    showToast('Acara Diimpor ke Daftar Tugas', newTask.title, 'success');
  };

  // Push Notification Actions
  const handleRequestPushPermission = async () => {
    const perm = await requestPushNotificationPermission();
    setPushPermission(perm);
    if (perm === 'granted') {
      showToast('Push Notifikasi Aktif', 'Pengingat tugas mendesak akan dikirim ke perangkat.', 'success');
    } else if (perm === 'unsupported') {
      showToast('Tidak Didukung', 'Browser ini tidak mendukung Push Notification.', 'warning');
    } else {
      showToast('Izin Ditolak', 'Aktifkan izin notifikasi di pengaturan browser.', 'warning');
    }
  };

  const handleTestUrgentPush = async () => {
    let perm = pushPermission;
    if (perm === 'default') {
      perm = await requestPushNotificationPermission();
      setPushPermission(perm);
    }
    const title = 'Uji Deadline · TaskFlow Pro';
    const body = 'Nada & notifikasi tugas Deadline bekerja dengan baik.';
    playChime(settings.soundEnabled !== false, 'deadline');
    const sent = await dispatchSystemPushNotification(
      title,
      body,
      `test_dl_${Date.now()}`,
      true,
      undefined,
      undefined,
      'deadline',
      settings.deadlineSnoozeMinutes ?? 15
    );
    const createdEntry: InAppNotification = {
      id: uid('ntf'),
      title,
      body,
      taskId: 'test',
      urgent: true,
      kind: 'deadline',
      createdAt: new Date().toISOString(),
      read: false,
    };
    const nextUrgentNotifs = [createdEntry, ...inAppNotificationsRef.current].slice(0, 80);
    setInAppNotifications(nextUrgentNotifs);
    syncNotifStateToCloud(
      nextUrgentNotifs,
      notificationsClearedAtRef.current,
      sentNotificationsRef.current
    );
    showToast(
      sent ? 'Push Deadline Terkirim' : 'Notifikasi Deadline In-App Terkirim',
      sent ? 'Cek notifikasi & nada Deadline pada perangkat Anda.' : 'Izinkan notifikasi untuk push OS.',
      'success'
    );
  };

  const handleTestReminderPush = async () => {
    let perm = pushPermission;
    if (perm === 'default') {
      perm = await requestPushNotificationPermission();
      setPushPermission(perm);
    }
    const title = 'Pengingat: Uji Reminder · TaskFlow Pro';
    const body = 'Nada lembut & notifikasi tugas Reminder bekerja dengan baik.';
    playChime(settings.soundEnabled !== false, 'reminder');
    const sent = await dispatchSystemPushNotification(
      title,
      body,
      `test_rem_${Date.now()}`,
      false,
      undefined,
      undefined,
      'reminder',
      settings.reminderSnoozeMinutes ?? 60
    );
    const createdEntry: InAppNotification = {
      id: uid('ntf'),
      title,
      body,
      taskId: 'test',
      urgent: false,
      kind: 'reminder',
      createdAt: new Date().toISOString(),
      read: false,
    };
    const nextReminderNotifs = [createdEntry, ...inAppNotificationsRef.current].slice(0, 80);
    setInAppNotifications(nextReminderNotifs);
    syncNotifStateToCloud(
      nextReminderNotifs,
      notificationsClearedAtRef.current,
      sentNotificationsRef.current
    );
    showToast(
      sent ? 'Push Reminder Terkirim' : 'Notifikasi Reminder In-App Terkirim',
      sent ? 'Cek notifikasi & nada Reminder pada perangkat Anda.' : 'Izinkan notifikasi untuk push OS.',
      'success'
    );
  };

  const handleClearAllNotifications = () => {
    const nowIso = new Date().toISOString();
    notificationsClearedAtRef.current = nowIso;
    setNotificationsClearedAt(nowIso);
    setInAppNotifications([]);
    syncNotifStateToCloud([], nowIso, sentNotificationsRef.current);
  };

  const handleActivateBackgroundPush = async () => {
    const res = await registerBackgroundPushAndFcm(settings.fcmVapidKey);
    setPushPermission(res.permission);
    setBgPushStatus({
      periodicSyncRegistered: res.periodicSyncRegistered,
      fcmSupported: res.fcmSupported,
      fcmToken: res.fcmToken,
      error: res.error,
    });

    if (res.permission === 'granted') {
      const deviceId = settings.fcmDeviceId || uid('dev');
      const updates: Partial<WorkspaceSettings> = {
        fcmEnabled: true,
        fcmDeviceId: deviceId,
      };
      if (res.fcmToken) {
        updates.fcmToken = res.fcmToken;
      }
      handleUpdateSettings(updates);

      if (res.fcmToken && user) {
        trackCloudWrite(
          registerPushDeviceInCloud(user.uid, deviceId, res.fcmToken, navigator.userAgent.slice(0, 32)),
          'Daftarkan perangkat push'
        );
      }
      showToast(
        res.fcmToken ? 'Background Push & FCM Aktif' : 'Service Worker Push Aktif',
        res.fcmToken
          ? 'Perangkat terdaftar ke FCM dan siap menerima notifikasi background.'
          : 'Izin notifikasi & SW aktif. Isi VAPID key jika ingin menerima FCM server push.',
        'success'
      );
    } else {
      showToast(
        'Aktivasi Push Tertunda',
        res.error || 'Izinkan notifikasi browser untuk mengaktifkan pengingat background.',
        'warning'
      );
    }
  };

  // Quick Add, My Day, & Template Handlers
  const quickAddDefaultTimeConfig = useMemo<QuickAddDefaultTimeConfig>(
    () => ({
      quickAddDefaultTimeMode: settings.quickAddDefaultTimeMode || 'fixed',
      quickAddDefaultTimeFixed: settings.quickAddDefaultTimeFixed || '09:00',
      quickAddDefaultTimeOffsetMinutes: settings.quickAddDefaultTimeOffsetMinutes ?? 60,
    }),
    [
      settings.quickAddDefaultTimeMode,
      settings.quickAddDefaultTimeFixed,
      settings.quickAddDefaultTimeOffsetMinutes,
    ]
  );

  const handleQuickCreate = (payload: QuickAddSubmitPayload) => {
    const nowIso = new Date().toISOString();
    const hasAnySchedule = payload.hasDeadline || payload.hasReminder;
    const resolvedDefaultTime = resolveQuickAddDefaultDateTime(quickAddDefaultTimeConfig).time;
    const rawDefaultNotify = hasAnySchedule
      ? settings.notificationTemplates
          .filter((t) => t.enabled && t.defaultChecked)
          .map((t) => t.key)
      : [];
    const defaultNotify =
      hasAnySchedule && rawDefaultNotify.length === 0 ? ['on_time'] : rawDefaultNotify;

    const smartTitle = smartTitleCase(payload.title) || payload.title.trim();

    const newTask: TaskItem = {
      id: payload.id || uid('tsk'),
      ...(user ? { ownerId: user.uid } : {}),
      title: smartTitle,
      description: payload.description || '',
      category: payload.category || settings.categories[0]?.name || 'Umum',
      subcategory: payload.subcategory || '',
      priority: payload.priority || 'medium',
      hasDeadline: payload.hasDeadline,
      dueDate: payload.hasDeadline ? payload.dueDate : null,
      dueTime: payload.hasDeadline ? payload.dueTime || resolvedDefaultTime : null,
      hasReminder: !payload.hasDeadline && payload.hasReminder,
      reminderDate: !payload.hasDeadline && payload.hasReminder ? payload.reminderDate : null,
      reminderTime:
        !payload.hasDeadline && payload.hasReminder
          ? payload.reminderTime || resolvedDefaultTime
          : null,
      tags: sanitizeTagList(payload.tags),
      recurrence: hasAnySchedule ? payload.recurrence || 'none' : 'none',
      customIntervalValue:
        hasAnySchedule && payload.recurrence === 'custom'
          ? Math.max(1, Math.min(3650, Number(payload.customIntervalValue) || 1))
          : 1,
      customIntervalUnit:
        hasAnySchedule && payload.recurrence === 'custom' && payload.customIntervalUnit
          ? payload.customIntervalUnit
          : 'days',
      autoRegenerate: hasAnySchedule && payload.recurrence !== 'none',
      resetSubtasksOnRepeat: true,
      notifyOffsets: defaultNotify,
      customNotifs: [],
      subtasks: [],
      status: 'active',
      cycleCount: 1,
      needsDetails: payload.needsDetails,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: null,
    };
    setTasks((prev) => (prev.some((t) => t.id === newTask.id) ? prev : [newTask, ...prev]));
    if (user && !payload.skipCloudCreate) {
      trackCloudWrite(createTaskInCloud(user.uid, newTask), 'Simpan tugas cepat');
    }
    addLog('Catat Cepat', `Menambahkan "${newTask.title}"`);
    showToast(
      payload.needsDetails ? 'Disimpan ke Inbox Cepat' : 'Tugas Cepat Ditambahkan',
      newTask.title,
      'success'
    );
  };

  const handleOpenFullModalFromQuick = (prefill: QuickAddSubmitPayload) => {
    setEditingTaskId(null);
    setPrefillDate(prefill.hasDeadline ? prefill.dueDate : null);
    setTaskPrefillDraft({
      title: prefill.title,
      description: prefill.description,
      category: prefill.category,
      subcategory: prefill.subcategory,
      priority: prefill.priority,
      hasDeadline: prefill.hasDeadline,
      dueDate: prefill.dueDate,
      dueTime: prefill.dueTime,
      hasReminder: prefill.hasReminder,
      reminderDate: prefill.reminderDate,
      reminderTime: prefill.reminderTime,
      recurrence: prefill.recurrence,
      customIntervalValue: prefill.customIntervalValue || 1,
      customIntervalUnit: prefill.customIntervalUnit || 'days',
      tags: prefill.tags,
    });
    setTaskModalOpen(true);
  };

  const handleMoveToTomorrow = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const prevSnapshot: TaskItem = JSON.parse(JSON.stringify(target));
    const tomorrowStr = toDateStr(addDays(new Date(), 1));
    const nowIso = new Date().toISOString();
    const isRemOnly = !hasValidDeadline(target) && hasValidReminder(target);
    const updated: TaskItem = isRemOnly
      ? {
          ...target,
          hasReminder: true,
          reminderDate: tomorrowStr,
          reminderTime: target.reminderTime || '09:00',
          updatedAt: nowIso,
        }
      : {
          ...target,
          hasDeadline: true,
          dueDate: tomorrowStr,
          dueTime: target.dueTime || '09:00',
          updatedAt: nowIso,
        };

    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    applySuppressedKeys(
      collectSuppressedKeysOnUserReschedule(target, updated, settings.notificationTemplates)
    );
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, updated), 'Geser ke besok');
    }
    addLog('Geser Jadwal', `"${updated.title}" digeser ke ${tomorrowStr}`);
    showToast('Digeser ke Besok', updated.title, 'info', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? prevSnapshot : t)));
        if (user) {
          trackCloudWrite(updateTaskDetailsInCloud(user.uid, prevSnapshot), 'Urungkan geser jadwal');
        }
      },
    });
  };

  const handleRescheduleTaskDate = (taskId: string, targetDateStr: string, isReminder = false) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const prevSnapshot: TaskItem = JSON.parse(JSON.stringify(target));
    const nowIso = new Date().toISOString();
    const useRem = isReminder || (!hasValidDeadline(target) && hasValidReminder(target));
    const updated: TaskItem = useRem
      ? {
          ...target,
          hasReminder: true,
          reminderDate: targetDateStr,
          reminderTime: target.reminderTime || '09:00',
          updatedAt: nowIso,
        }
      : {
          ...target,
          hasDeadline: true,
          dueDate: targetDateStr,
          dueTime: target.dueTime || '09:00',
          updatedAt: nowIso,
        };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    applySuppressedKeys(
      collectSuppressedKeysOnUserReschedule(target, updated, settings.notificationTemplates)
    );
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, updated), 'Pindah tanggal tugas');
    }
    addLog('Pindah Tanggal', `"${updated.title}" -> ${targetDateStr}`);
    showToast('Jadwal Diperbarui', `${updated.title} -> ${targetDateStr}`, 'success', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? prevSnapshot : t)));
        if (user) {
          trackCloudWrite(updateTaskDetailsInCloud(user.uid, prevSnapshot), 'Urungkan pindah tanggal');
        }
      },
    });
  };

  const handleSmartReschedule = (
    updates: { taskId: string; targetDate: string }[],
    label: string
  ) => {
    if (updates.length === 0) return;
    const updateMap = new Map(
      updates
        .filter((u) => isValidDateStr(u.targetDate))
        .map((u) => [u.taskId, u.targetDate])
    );
    if (updateMap.size === 0) return;
    const prevMap = new Map<string, TaskItem>();
    const changed: TaskItem[] = [];
    const nowIso = new Date().toISOString();

    for (const t of tasks) {
      const nextDate = updateMap.get(t.id);
      if (!nextDate) continue;
      prevMap.set(t.id, JSON.parse(JSON.stringify(t)));
      const useRem = !hasValidDeadline(t) && hasValidReminder(t);
      const updated: TaskItem = useRem
        ? {
            ...t,
            hasReminder: true,
            reminderDate: nextDate,
            reminderTime: t.reminderTime || '09:00',
            updatedAt: nowIso,
          }
        : {
            ...t,
            hasDeadline: true,
            dueDate: nextDate,
            dueTime: t.dueTime || '09:00',
            updatedAt: nowIso,
          };
      changed.push(updated);
    }

    if (changed.length === 0) return;
    const changedMap = new Map(changed.map((nt) => [nt.id, nt]));
    setTasks((prev) => prev.map((t) => changedMap.get(t.id) || t));
    const bulkSuppressed: Record<string, string> = {};
    changed.forEach((nt) => {
      const prevTask = prevMap.get(nt.id);
      if (prevTask) {
        Object.assign(
          bulkSuppressed,
          collectSuppressedKeysOnUserReschedule(prevTask, nt, settings.notificationTemplates)
        );
      }
    });
    applySuppressedKeys(bulkSuppressed);

    if (user) {
      changed.forEach((nt) => trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Smart reschedule'));
    }
    addLog('Smart Reschedule', `${changed.length} tugas (${label})`);
    showToast('Jadwal Ulang Diterapkan', `${changed.length} tugas -> ${label}`, 'success', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => prevMap.get(t.id) || t));
        if (user) {
          prevMap.forEach((pt) =>
            trackCloudWrite(updateTaskDetailsInCloud(user.uid, pt), 'Urungkan reschedule')
          );
        }
      },
    });
  };

  const handleKanbanDropTask = (taskId: string, colKey: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const prevSnapshot: TaskItem = JSON.parse(JSON.stringify(target));
    const nowIso = new Date().toISOString();
    let updated: TaskItem | null = null;
    let actionMsg = '';

    if (kanbanMode === 'schedule') {
      if (colKey === 'flexible') {
        updated = {
          ...target,
          hasDeadline: false,
          dueDate: null,
          hasReminder: false,
          reminderDate: null,
          updatedAt: nowIso,
        };
        actionMsg = 'Dipindah ke Fleksibel (Tanpa Jadwal)';
      } else {
        const nextDate =
          colKey === 'overdue'
            ? toDateStr(addDays(new Date(), -1))
            : colKey === 'today'
            ? toDateStr(new Date())
            : toDateStr(addDays(new Date(), 2));
        const useRem =
          colKey !== 'overdue' && !hasValidDeadline(target) && hasValidReminder(target);
        updated = useRem
          ? {
              ...target,
              hasReminder: true,
              reminderDate: nextDate,
              reminderTime: target.reminderTime || '09:00',
              updatedAt: nowIso,
            }
          : {
              ...target,
              hasDeadline: true,
              dueDate: nextDate,
              dueTime: target.dueTime || '09:00',
              updatedAt: nowIso,
            };
        actionMsg = `Jadwal diubah ke ${nextDate}`;
      }
    } else if (['critical', 'high', 'medium', 'low'].includes(colKey)) {
      updated = {
        ...target,
        priority: colKey as Priority,
        updatedAt: nowIso,
      };
      actionMsg = `Prioritas -> ${getPriorityMeta(colKey).label}`;
    }

    if (!updated) return;
    const finalUpdated = updated;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? finalUpdated : t)));
    if (kanbanMode === 'schedule') {
      applySuppressedKeys(
        collectSuppressedKeysOnUserReschedule(target, finalUpdated, settings.notificationTemplates)
      );
    }
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, finalUpdated), 'Pindah kartu Kanban');
    }
    addLog('Kanban Pindah', `"${finalUpdated.title}": ${actionMsg}`);
    showToast(actionMsg, finalUpdated.title, 'info', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => (t.id === taskId ? prevSnapshot : t)));
        if (user) {
          trackCloudWrite(updateTaskDetailsInCloud(user.uid, prevSnapshot), 'Urungkan Kanban');
        }
      },
    });
  };

  // Bulk Action Handlers
  const toggleSelectTask = (taskId: string) => {
    setSelectedTaskIds((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };

  const handleBulkComplete = () => {
    const activeSelected = tasks.filter(
      (t) => selectedTaskIds.includes(t.id) && t.status === 'active'
    );
    if (activeSelected.length === 0) return;

    const now = new Date();
    const nowIso = now.toISOString();
    const prevSnapshots = new Map<string, TaskItem>();
    const createdHistories: CompletedHistoryItem[] = [];
    const updatedTasks: TaskItem[] = [];

    activeSelected.forEach((target) => {
      prevSnapshots.set(target.id, JSON.parse(JSON.stringify(target)));
      const hasDl = hasValidDeadline(target);
      const hasRem = !hasDl && hasValidReminder(target);
      const dueMs = parseDueTimestamp(target);
      const wasOnTime = !hasDl || dueMs === null || now.getTime() <= dueMs;
      const doneCount = (target.subtasks || []).filter((s) => s.done).length;
      const hist: CompletedHistoryItem = {
        id: uid('hist'),
        ...(user ? { ownerId: user.uid } : {}),
        taskId: target.id,
        title: target.title,
        category: target.category,
        subcategory: target.subcategory || '',
        priority: target.priority,
        hasDeadline: hasDl,
        dueDate: target.dueDate,
        dueTime: target.dueTime,
        tags: sanitizeTagList(target.tags),
        recurrence: target.recurrence,
        customIntervalValue: target.customIntervalValue || 1,
        customIntervalUnit: target.customIntervalUnit || 'days',
        cycleCount: target.cycleCount || 1,
        subtasksSummary: `${doneCount}/${(target.subtasks || []).length}`,
        subtasksSnapshot: JSON.parse(JSON.stringify(target.subtasks || [])),
        completedAt: nowIso,
        wasOnTime,
      };
      createdHistories.push(hist);

      if ((hasDl || hasRem) && target.recurrence !== 'none' && target.autoRegenerate) {
        const baseDate = hasDl ? target.dueDate : target.reminderDate || null;
        const nextDate = computeNextDueDate(
          baseDate,
          target.recurrence,
          target.customIntervalValue || 1,
          target.customIntervalUnit || 'days'
        );
        updatedTasks.push({
          ...target,
          dueDate: hasDl ? nextDate : target.dueDate,
          reminderDate: hasRem ? nextDate : target.reminderDate,
          cycleCount: (target.cycleCount || 1) + 1,
          subtasks:
            target.resetSubtasksOnRepeat && Array.isArray(target.subtasks)
              ? target.subtasks.map((s) => ({ ...s, done: false, completedAt: null }))
              : target.subtasks,
          updatedAt: nowIso,
        });
      } else {
        updatedTasks.push({
          ...target,
          status: 'completed',
          completedAt: nowIso,
          updatedAt: nowIso,
        });
      }
    });

    const updatedMap = new Map(updatedTasks.map((t) => [t.id, t]));
    const histIds = new Set(createdHistories.map((h) => h.id));
    setCompletedHistory((prev) => [...createdHistories, ...prev]);
    setTasks((prev) => prev.map((t) => updatedMap.get(t.id) || t));
    setSelectedTaskIds([]);
    if (user) {
      createdHistories.forEach((h) =>
        trackCloudWrite(addCompletedHistoryToCloud(user.uid, h), 'Riwayat selesai massal')
      );
      updatedTasks.forEach((t) =>
        trackCloudWrite(updateTaskCycleOrCompleteInCloud(user.uid, t), 'Selesai tugas massal')
      );
    }
    addLog('Aksi Massal', `Menyelesaikan ${updatedTasks.length} tugas`);
    showToast(`${updatedTasks.length} Tugas Diselesaikan`, '', 'success', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => prevSnapshots.get(t.id) || t));
        setCompletedHistory((prev) => prev.filter((h) => !histIds.has(h.id)));
        if (user) {
          prevSnapshots.forEach((pt) => {
            const wasMarkedCompleted = updatedMap.get(pt.id)?.status === 'completed';
            if (wasMarkedCompleted) {
              trackCloudWrite(reopenTaskInCloud(user.uid, pt.id), 'Urungkan selesai massal');
            } else {
              trackCloudWrite(
                updateTaskCycleOrCompleteInCloud(user.uid, pt),
                'Urungkan regenerasi massal'
              );
            }
          });
          createdHistories.forEach((h) =>
            trackCloudWrite(
              deleteCompletedHistoryFromCloud(user.uid, h.id),
              'Hapus riwayat selesai massal'
            )
          );
        }
      },
    });
  };

  const handleBulkMoveDate = (dateStr: string) => {
    if (!dateStr || selectedTaskIds.length === 0) return;
    handleSmartReschedule(
      selectedTaskIds.map((taskId) => ({ taskId, targetDate: dateStr })),
      dateStr
    );
    setSelectedTaskIds([]);
  };

  const handleBulkChangeCategory = (catName: string, subName: string) => {
    if (!catName || selectedTaskIds.length === 0) return;
    const selectedSet = new Set(selectedTaskIds);
    const prevMap = new Map<string, TaskItem>();
    const changed: TaskItem[] = [];
    const nowIso = new Date().toISOString();

    for (const t of tasks) {
      if (!selectedSet.has(t.id)) continue;
      prevMap.set(t.id, JSON.parse(JSON.stringify(t)));
      changed.push({
        ...t,
        category: catName,
        subcategory: subName.trim(),
        updatedAt: nowIso,
      });
    }
    if (changed.length === 0) return;
    const changedMap = new Map(changed.map((nt) => [nt.id, nt]));
    setTasks((prev) => prev.map((t) => changedMap.get(t.id) || t));
    setSelectedTaskIds([]);
    if (user) {
      changed.forEach((nt) => trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Ubah kategori massal'));
    }
    addLog('Aksi Massal', `${changed.length} tugas dipindah ke ${catName}`);
    showToast('Kategori Diperbarui', `${changed.length} tugas -> ${catName}`, 'success', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => prevMap.get(t.id) || t));
        if (user) {
          prevMap.forEach((pt) =>
            trackCloudWrite(updateTaskDetailsInCloud(user.uid, pt), 'Urungkan kategori massal')
          );
        }
      },
    });
  };

  const handleBulkAddTag = (rawTag: string) => {
    const clean = normalizeTag(rawTag);
    if (!clean || selectedTaskIds.length === 0) return;
    const selectedSet = new Set(selectedTaskIds);
    const prevMap = new Map<string, TaskItem>();
    const changed: TaskItem[] = [];
    const nowIso = new Date().toISOString();

    for (const t of tasks) {
      if (!selectedSet.has(t.id)) continue;
      prevMap.set(t.id, JSON.parse(JSON.stringify(t)));
      changed.push({
        ...t,
        tags: sanitizeTagList([...(t.tags || []), clean]),
        updatedAt: nowIso,
      });
    }
    if (changed.length === 0) return;
    const changedMap = new Map(changed.map((nt) => [nt.id, nt]));
    setTasks((prev) => prev.map((t) => changedMap.get(t.id) || t));
    setBulkAddTag('');
    setSelectedTaskIds([]);
    if (user) {
      changed.forEach((nt) => trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Tambah tag massal'));
    }
    addLog('Aksi Massal', `Menambahkan #${clean} ke ${changed.length} tugas`);
    showToast(`#${clean} Ditambahkan`, `Ke ${changed.length} tugas`, 'success', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTasks((prev) => prev.map((t) => prevMap.get(t.id) || t));
        if (user) {
          prevMap.forEach((pt) =>
            trackCloudWrite(updateTaskDetailsInCloud(user.uid, pt), 'Urungkan tag massal')
          );
        }
      },
    });
  };

  const handleBulkDeleteToTrash = () => {
    const targets = tasks.filter((t) => selectedTaskIds.includes(t.id));
    if (targets.length === 0) return;
    const nowIso = new Date().toISOString();
    const trashedBatch: TrashedTaskItem[] = targets.map((t) => ({
      ...JSON.parse(JSON.stringify(t)),
      deletedAt: nowIso,
    }));
    const idSet = new Set(targets.map((t) => t.id));
    setTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
    setTrashedTasks((prev) => [...trashedBatch, ...prev.filter((t) => !idSet.has(t.id))]);
    setSelectedTaskIds([]);
    if (user) {
      trashedBatch.forEach((tr) =>
        trackCloudWrite(moveTaskToTrashInCloud(user.uid, tr), 'Hapus massal ke sampah')
      );
    }
    addLog('Aksi Massal Sampah', `${targets.length} tugas dipindah ke Tempat Sampah`);
    showToast(`${targets.length} Tugas ke Tempat Sampah`, '', 'warning', {
      actionLabel: 'Urungkan',
      onAction: () => {
        setTrashedTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
        setTasks((prev) => [...targets, ...prev.filter((t) => !idSet.has(t.id))]);
        if (user) {
          targets.forEach((t) =>
            trackCloudWrite(restoreTaskFromTrashInCloud(user.uid, t), 'Urungkan hapus massal')
          );
        }
      },
    });
  };

  const handleUnarchiveItem = (id: string) => {
    const item = archivedHistory.find((h) => h.id === id);
    if (!item) return;
    setArchivedHistory((prev) => prev.filter((h) => h.id !== id));
    setCompletedHistory((prev) => [item, ...prev.filter((h) => h.id !== id)]);
    if (user) {
      trackCloudWrite(addCompletedHistoryToCloud(user.uid, item), 'Keluarkan dari arsip');
      trackCloudWrite(deleteArchivedHistoryFromCloud(user.uid, id), 'Hapus arsip lama');
    }
    showToast('Dikeluarkan dari Arsip', item.title, 'info');
  };

  const runAutoArchive = useCallback(
    (silent = false) => {
      const days = typeof settings.autoArchiveDays === 'number' ? settings.autoArchiveDays : 180;
      if (days <= 0) {
        if (!silent) {
          showToast('Pengarsipan Otomatis Nonaktif', 'Atur batas hari di Pengaturan > Backup.', 'info');
        }
        return;
      }
      const cutoffMs = Date.now() - days * 86400000;
      const toArchive = completedHistory.filter((h) => {
        const ms = new Date(h.completedAt).getTime();
        return !Number.isNaN(ms) && ms < cutoffMs;
      });
      if (toArchive.length === 0) {
        if (!silent) {
          showToast('Belum Ada yang Perlu Diarsip', `Semua riwayat selesai masih < ${days} hari.`, 'info');
        }
        return;
      }
      const moveIds = new Set(toArchive.map((h) => h.id));
      setCompletedHistory((prev) => prev.filter((h) => !moveIds.has(h.id)));
      setArchivedHistory((prev) => [...toArchive, ...prev.filter((h) => !moveIds.has(h.id))]);
      if (user) {
        toArchive.forEach((h) => {
          trackCloudWrite(addArchivedHistoryToCloud(user.uid, h), 'Auto-arsip riwayat');
          trackCloudWrite(deleteCompletedHistoryFromCloud(user.uid, h.id), 'Hapus riwayat terarsip');
        });
      }
      addLog('Auto-Arsip', `${toArchive.length} riwayat (> ${days} hari) dipindah ke Arsip`);
      showToast('Arsip Otomatis Selesai', `${toArchive.length} riwayat lama dipindah ke Arsip.`, 'success');
    },
    [settings.autoArchiveDays, completedHistory, user, addLog, showToast, trackCloudWrite]
  );

  const handleMarkDetailsReady = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const updated: TaskItem = { ...target, needsDetails: false, updatedAt: nowIso };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    if (user) {
      trackCloudWrite(updateTaskDetailsInCloud(user.uid, updated), 'Tandai detail siap');
    }
    showToast('Detail Tugas Siap', 'Dikeluarkan dari antrean Inbox Cepat.', 'success');
  };

  const handleSaveAsTemplate = (task: TaskItem) => {
    const newTpl: TaskTemplate = {
      id: uid('tpl'),
      name: task.title.slice(0, 160),
      description: task.description || '',
      category: task.category || 'Umum',
      subcategory: task.subcategory || '',
      priority: task.priority || 'medium',
      hasDeadline: task.hasDeadline !== false,
      defaultTime: task.dueTime || '09:00',
      recurrence: task.recurrence || 'none',
      customIntervalValue: task.customIntervalValue || 1,
      customIntervalUnit: task.customIntervalUnit || 'days',
      autoRegenerate: task.autoRegenerate !== false,
      notifyOffsets: [...(task.notifyOffsets || ['H-1', 'on_time'])],
      subtasks: (task.subtasks || []).map((s) => s.title),
      tags: sanitizeTagList(task.tags),
    };
    handleUpdateSettings({
      taskTemplates: [newTpl, ...(settings.taskTemplates || [])].slice(0, MAX_TASK_TEMPLATES),
    });
    addLog('Template Tugas', `Menyimpan template "${newTpl.name}"`);
    showToast('Disimpan sebagai Template', newTpl.name, 'success');
  };

  const handleUseTemplateInstant = (tpl: TaskTemplate) => {
    const nowIso = new Date().toISOString();
    const todayStr = toDateStr(new Date());
    const newTask: TaskItem = {
      id: uid('tsk'),
      ...(user ? { ownerId: user.uid } : {}),
      title: tpl.name,
      description: tpl.description || '',
      category: tpl.category || settings.categories[0]?.name || 'Umum',
      subcategory: tpl.subcategory || '',
      priority: tpl.priority || 'medium',
      hasDeadline: tpl.hasDeadline !== false,
      dueDate: tpl.hasDeadline !== false ? todayStr : null,
      dueTime: tpl.hasDeadline !== false ? tpl.defaultTime || '09:00' : null,
      hasReminder: false,
      reminderDate: null,
      reminderTime: null,
      tags: sanitizeTagList(tpl.tags),
      recurrence: tpl.hasDeadline !== false ? tpl.recurrence || 'none' : 'none',
      customIntervalValue: tpl.customIntervalValue || 1,
      customIntervalUnit: tpl.customIntervalUnit || 'days',
      autoRegenerate: Boolean(tpl.autoRegenerate),
      resetSubtasksOnRepeat: true,
      notifyOffsets: tpl.notifyOffsets?.length ? [...tpl.notifyOffsets] : ['H-1', 'on_time'],
      customNotifs: [],
      subtasks: (tpl.subtasks || []).map((st) => ({
        id: uid('sub'),
        title: st,
        done: false,
        completedAt: null,
      })),
      status: 'active',
      cycleCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: null,
    };
    setTasks((prev) => [newTask, ...prev]);
    if (user) {
      trackCloudWrite(createTaskInCloud(user.uid, newTask), 'Buat tugas dari template');
    }
    addLog('Pakai Template', `Membuat "${newTask.title}" dari template`);
    showToast('Tugas Dibuat dari Template', newTask.title, 'success');
  };

  const handleUseTemplateInEditor = (tpl: TaskTemplate) => {
    const todayStr = toDateStr(new Date());
    setEditingTaskId(null);
    setPrefillDate(tpl.hasDeadline !== false ? todayStr : null);
    setTaskPrefillDraft({
      title: tpl.name,
      description: tpl.description || '',
      category: tpl.category,
      subcategory: tpl.subcategory || '',
      priority: tpl.priority,
      hasDeadline: tpl.hasDeadline !== false,
      dueDate: tpl.hasDeadline !== false ? todayStr : null,
      dueTime: tpl.hasDeadline !== false ? tpl.defaultTime || '09:00' : null,
      tags: sanitizeTagList(tpl.tags),
      recurrence: tpl.recurrence || 'none',
      customIntervalValue: tpl.customIntervalValue || 1,
      customIntervalUnit: tpl.customIntervalUnit || 'days',
      autoRegenerate: Boolean(tpl.autoRegenerate),
      notifyOffsets: tpl.notifyOffsets?.length ? [...tpl.notifyOffsets] : ['H-1', 'on_time'],
      subtasks: (tpl.subtasks || []).map((st) => ({
        id: uid('sub'),
        title: st,
        done: false,
        completedAt: null,
      })),
    });
    setTaskModalOpen(true);
  };

  // Refs for SW & URL deep-link handlers
  const runtimeHandlersRef = useRef({
    handleToggleTaskComplete,
    handleQuickCreate,
    scheduleSnooze: handleScheduleSnooze,
    tasks,
    categories: settings.categories,
    knownTags: [] as string[],
    defaultNotifyOffsets: [] as string[],
    soundEnabled: settings.soundEnabled !== false,
    deadlineSnoozeMinutes: settings.deadlineSnoozeMinutes ?? 15,
    reminderSnoozeMinutes: settings.reminderSnoozeMinutes ?? 60,
    defaultTimeConfig: quickAddDefaultTimeConfig,
    showToast,
    setInAppNotifications,
    syncNotifStateToCloud,
  });
  runtimeHandlersRef.current = {
    handleToggleTaskComplete,
    handleQuickCreate,
    scheduleSnooze: handleScheduleSnooze,
    tasks,
    categories: settings.categories,
    knownTags: runtimeHandlersRef.current.knownTags,
    defaultNotifyOffsets: runtimeHandlersRef.current.defaultNotifyOffsets,
    soundEnabled: settings.soundEnabled !== false,
    deadlineSnoozeMinutes: settings.deadlineSnoozeMinutes ?? 15,
    reminderSnoozeMinutes: settings.reminderSnoozeMinutes ?? 60,
    defaultTimeConfig: quickAddDefaultTimeConfig,
    showToast,
    setInAppNotifications,
    syncNotifStateToCloud,
  };

  // 9. Handle PWA Shortcuts, Web Share Target, & Notification Action Query Params
  useEffect(() => {
    if (!hydrated || handledUrlParamsRef.current) return;
    handledUrlParamsRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view') as AppView | null;
    const actionParam = params.get('action');
    const completeTaskId = params.get('completeTaskId');
    const snoozeTaskId = params.get('snoozeTaskId');
    const snoozeMinsParam = Number(params.get('snoozeMinutes'));
    const snoozeKindParam = params.get('snoozeKind') === 'reminder' ? 'reminder' : undefined;
    let touched = false;

    if (
      viewParam &&
      ['myday', 'tasks', 'calendar', 'history', 'settings'].includes(viewParam)
    ) {
      setCurrentView(viewParam);
      touched = true;
    }

    if (actionParam === 'quick-add') {
      setQuickSheetInitial({ title: '', description: '' });
      setQuickSheetOpen(true);
      touched = true;
    } else if (actionParam === 'check-update') {
      setApkUpdateModalOpen(true);
      void handleCheckApkUpdateRef.current(true);
      touched = true;
    } else if (actionParam === 'share') {
      const sTitle = params.get('title') || '';
      const sText = params.get('text') || '';
      const sUrl = params.get('url') || '';
      const inferredTitle = (sTitle || sText.split('\n')[0] || 'Tugas dari Share').slice(0, 180);
      const combinedDesc = [sText !== inferredTitle ? sText : '', sUrl].filter(Boolean).join('\n');
      setQuickSheetInitial({ title: inferredTitle, description: combinedDesc });
      setQuickSheetOpen(true);
      touched = true;
    }

    if (completeTaskId) {
      const target = tasks.find((t) => t.id === completeTaskId && t.status === 'active');
      if (target) {
        handleToggleTaskComplete(completeTaskId);
      } else {
        pendingUrlActionsRef.current.completeTaskId = completeTaskId;
      }
      touched = true;
    }

    if (snoozeTaskId) {
      const target = tasks.find((t) => t.id === snoozeTaskId);
      if (target) {
        const isRem = snoozeKindParam
          ? snoozeKindParam === 'reminder'
          : !hasValidDeadline(target) && hasValidReminder(target);
        const kind: 'deadline' | 'reminder' = isRem ? 'reminder' : 'deadline';
        const mins =
          !Number.isNaN(snoozeMinsParam) && snoozeMinsParam > 0
            ? Math.max(1, Math.min(10080, Math.round(snoozeMinsParam)))
            : resolveTaskSnoozeMinutes(
                target,
                settings.categories,
                {
                  deadlineSnoozeMinutes: settings.deadlineSnoozeMinutes ?? 15,
                  reminderSnoozeMinutes: settings.reminderSnoozeMinutes ?? 60,
                },
                kind
              );
        runtimeHandlersRef.current.scheduleSnooze({
          taskId: target.id,
          title: target.title,
          body: `Jadwal: ${(isRem ? target.reminderDate : target.dueDate) || 'Fleksibel'} ${(isRem ? target.reminderTime : target.dueTime) || ''}`,
          urgent: !isRem,
          kind,
          minutes: mins,
        });
      } else {
        pendingUrlActionsRef.current.snoozeTaskId = snoozeTaskId;
      }
      touched = true;
    }

    if (touched) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Execute deferred deep-link notification actions once hydrated / cloud tasks arrive
  useEffect(() => {
    if (!hydrated) return;
    if (pendingUrlActionsRef.current.openUpdateModal) {
      pendingUrlActionsRef.current.openUpdateModal = false;
      setApkUpdateModalOpen(true);
      void handleCheckApkUpdateRef.current(true);
    }
    if (tasks.length === 0) return;
    const pendingCompleteId = pendingUrlActionsRef.current.completeTaskId;
    if (pendingCompleteId) {
      const target = tasks.find((t) => t.id === pendingCompleteId && t.status === 'active');
      if (target) {
        pendingUrlActionsRef.current.completeTaskId = null;
        handleToggleTaskComplete(pendingCompleteId);
      }
    }
    const pendingSnoozeId = pendingUrlActionsRef.current.snoozeTaskId;
    if (pendingSnoozeId) {
      const target = tasks.find((t) => t.id === pendingSnoozeId);
      if (target) {
        pendingUrlActionsRef.current.snoozeTaskId = null;
        const isRem = !hasValidDeadline(target) && hasValidReminder(target);
        const kind: 'deadline' | 'reminder' = isRem ? 'reminder' : 'deadline';
        const mins = resolveTaskSnoozeMinutes(
          target,
          runtimeHandlersRef.current.categories,
          {
            deadlineSnoozeMinutes: runtimeHandlersRef.current.deadlineSnoozeMinutes,
            reminderSnoozeMinutes: runtimeHandlersRef.current.reminderSnoozeMinutes,
          },
          kind
        );
        runtimeHandlersRef.current.scheduleSnooze({
          taskId: target.id,
          title: target.title,
          body: `Jadwal: ${(isRem ? target.reminderDate : target.dueDate) || 'Fleksibel'} ${(isRem ? target.reminderTime : target.dueTime) || ''}`,
          urgent: !isRem,
          kind,
          minutes: mins,
        });
      }
    }
    const pendingOpenId = pendingUrlActionsRef.current.openTaskId;
    if (pendingOpenId) {
      const target = tasks.find((t) => t.id === pendingOpenId);
      if (target) {
        pendingUrlActionsRef.current.openTaskId = null;
        setCurrentView('tasks');
        setPrefillDate(null);
        setTaskPrefillDraft(null);
        setEditingTaskId(target.id);
        setTaskModalOpen(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, tasks]);

  // 10. Service Worker Action Messages & Foreground FCM Subscription
  useEffect(() => {
    const handleIncomingNotifAction = (data: {
      action?: string;
      taskId?: string;
      kind?: 'deadline' | 'reminder';
      snoozeMinutes?: number;
    }) => {
      if (!data.taskId) return;
      const {
        handleToggleTaskComplete: toggleFn,
        scheduleSnooze: scheduleSnoozeFn,
        tasks: currentTasks,
        deadlineSnoozeMinutes: dlMins,
        reminderSnoozeMinutes: remMins,
      } = runtimeHandlersRef.current;

      if (data.action === 'complete') {
        const target = currentTasks.find((t) => t.id === data.taskId && t.status === 'active');
        if (target) toggleFn(data.taskId);
      } else if (data.action === 'snooze') {
        const target = currentTasks.find((t) => t.id === data.taskId);
        if (target) {
          const isRem =
            data.kind === 'reminder' ||
            (!data.kind && !hasValidDeadline(target) && hasValidReminder(target));
          const kind: 'deadline' | 'reminder' = isRem ? 'reminder' : 'deadline';
          const mins =
            typeof data.snoozeMinutes === 'number' && !Number.isNaN(data.snoozeMinutes)
              ? Math.max(1, Math.min(10080, Math.round(data.snoozeMinutes)))
              : resolveTaskSnoozeMinutes(
                  target,
                  runtimeHandlersRef.current.categories,
                  { deadlineSnoozeMinutes: dlMins, reminderSnoozeMinutes: remMins },
                  kind
                );
          scheduleSnoozeFn({
            taskId: target.id,
            title: target.title,
            body: `Jadwal: ${(isRem ? target.reminderDate : target.dueDate) || 'Fleksibel'} ${(isRem ? target.reminderTime : target.dueTime) || ''}`,
            urgent: !isRem,
            kind,
            minutes: mins,
          });
        }
      } else if (data.action === 'open') {
        const target = currentTasks.find((t) => t.id === data.taskId);
        if (target) {
          setCurrentView('tasks');
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setEditingTaskId(target.id);
          setTaskModalOpen(true);
        }
      }
    };

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        action?: string;
        taskId?: string;
        kind?: 'deadline' | 'reminder';
        snoozeMinutes?: number;
      } | null;
      if (!data || data.type !== 'TASKFLOW_NOTIF_ACTION' || !data.taskId) return;
      handleIncomingNotifAction(data);
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    let unsubFcm: (() => void) | null = null;
    subscribeForegroundFcm((title, body, taskId) => {
      const {
        soundEnabled,
        showToast: toastFn,
        setInAppNotifications: setNotifs,
        syncNotifStateToCloud: syncCloudNotifs,
      } = runtimeHandlersRef.current;
      playChime(soundEnabled, title.startsWith('Pengingat') ? 'reminder' : 'deadline');
      const clearedCutoff = notificationsClearedAtRef.current;
      const newEntry: InAppNotification = {
        id: uid('ntf'),
        title,
        body,
        taskId: taskId || 'fcm',
        urgent: true,
        kind: title.startsWith('Pengingat') ? 'reminder' : 'deadline',
        createdAt: new Date().toISOString(),
        read: false,
      };
      const merged = [newEntry, ...inAppNotificationsRef.current]
        .filter((n) => !clearedCutoff || n.createdAt > clearedCutoff)
        .slice(0, 80);
      setNotifs(merged);
      syncCloudNotifs(merged, clearedCutoff, sentNotificationsRef.current);
      toastFn(title, body, 'warning');
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    let unsubNativeNotifs: (() => Promise<void>) | null = null;
    void subscribeNativeNotificationEvents({
      onAction: (actionId, taskId, notifTitle, notifBody, kindArg, snoozeMinsArg) => {
        const {
          handleToggleTaskComplete: toggleFn,
          scheduleSnooze: scheduleSnoozeFn,
          tasks: currentTasks,
          deadlineSnoozeMinutes: dlMins,
          reminderSnoozeMinutes: remMins,
        } = runtimeHandlersRef.current;
        const target = currentTasks.find((t) => t.id === taskId);
        if (actionId === 'complete') {
          if (target && target.status === 'active') {
            toggleFn(taskId);
          }
        } else if (actionId === 'snooze') {
          const isRem =
            kindArg === 'reminder' ||
            (!kindArg && target ? !hasValidDeadline(target) && hasValidReminder(target) : false);
          const kind: 'deadline' | 'reminder' = isRem ? 'reminder' : 'deadline';
          const mins =
            typeof snoozeMinsArg === 'number' && !Number.isNaN(snoozeMinsArg)
              ? Math.max(1, Math.min(10080, Math.round(snoozeMinsArg)))
              : resolveTaskSnoozeMinutes(
                  target,
                  runtimeHandlersRef.current.categories,
                  { deadlineSnoozeMinutes: dlMins, reminderSnoozeMinutes: remMins },
                  kind
                );
          const titleText = target?.title || notifTitle || 'Pengingat Tugas';
          const snoozeBody =
            notifBody ||
            `Jadwal: ${(isRem ? target?.reminderDate : target?.dueDate) || 'Fleksibel'} ${(isRem ? target?.reminderTime : target?.dueTime) || ''}`;
          scheduleSnoozeFn({
            taskId,
            title: titleText,
            body: snoozeBody,
            urgent: !isRem,
            kind,
            minutes: mins,
          });
        } else if (target) {
          setCurrentView('tasks');
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setEditingTaskId(target.id);
          setTaskModalOpen(true);
        }
      },
      onReceived: (tag, title, body, taskId, urgent, kindArg, snoozeId) => {
        const { nextSnoozes, pruned: snoozePruned } = snoozeId
          ? pruneSnoozeById(snoozeId)
          : { nextSnoozes: activeSnoozesRef.current, pruned: false };
        if (!sentNotificationsRef.current[tag]) {
          const nowIso = new Date().toISOString();
          const nextSentMap = { ...sentNotificationsRef.current, [tag]: nowIso };
          sentNotificationsRef.current = nextSentMap;
          setSentNotifications(nextSentMap);
          const clearedCutoff = notificationsClearedAtRef.current;
          const newEntry: InAppNotification = {
            id: snoozeId ? `snz_wake_${snoozeId}` : uid('ntf'),
            title,
            body,
            taskId: taskId || 'native',
            urgent: Boolean(urgent),
            kind: kindArg || (title.startsWith('Pengingat') ? 'reminder' : 'deadline'),
            createdAt: nowIso,
            read: false,
          };
          const existingIds = new Set(inAppNotificationsRef.current.map((n) => n.id));
          const merged = existingIds.has(newEntry.id)
            ? inAppNotificationsRef.current
            : [newEntry, ...inAppNotificationsRef.current]
                .filter((n) => !clearedCutoff || n.createdAt > clearedCutoff)
                .slice(0, 80);
          runtimeHandlersRef.current.setInAppNotifications(merged);
          runtimeHandlersRef.current.syncNotifStateToCloud(
            merged,
            clearedCutoff,
            nextSentMap,
            nextSnoozes
          );
        } else if (snoozePruned) {
          runtimeHandlersRef.current.syncNotifStateToCloud(
            inAppNotificationsRef.current,
            notificationsClearedAtRef.current,
            sentNotificationsRef.current,
            nextSnoozes
          );
        }
      },
    }).then((cleanup) => {
      unsubNativeNotifs = cleanup;
    });

    let unsubCapacitorLifecycle: (() => Promise<void>) | null = null;
    void setupCapacitorAppListeners({
      onHardwareBack: () => {
        if (popTopInlineCancel()) return true;
        const topOverlay = overlayStackRef.current[overlayStackRef.current.length - 1];
        if (launchedFromWidgetRef.current && topOverlay === launchedFromWidgetRef.current) {
          closeTopmostOverlay();
          launchedFromWidgetRef.current = null;
          return false;
        }
        const now = Date.now();
        if (
          confirmDialogRef.current?.id === 'exit_app' &&
          now - lastExitBackAtRef.current <= 1600
        ) {
          lastExitBackAtRef.current = 0;
          setConfirmDialog(null);
          void exitNativeApp();
          return true;
        }
        if (closeTopmostOverlay()) return true;
        if (launchedFromWidgetRef.current) {
          launchedFromWidgetRef.current = null;
          return false;
        }
        if (currentViewRef.current !== 'tasks') {
          setCurrentView('tasks');
          return true;
        }
        lastExitBackAtRef.current = now;
        setConfirmDialog({
          id: 'exit_app',
          open: true,
          title: 'Keluar dari aplikasi?',
          description: 'Apakah Anda ingin menutup TaskFlow Pro sekarang?',
          confirmLabel: 'Keluar',
          cancelLabel: 'Batal',
          danger: true,
          onConfirm: () => {
            lastExitBackAtRef.current = 0;
            void exitNativeApp();
          },
        });
        return true;
      },
      onForegroundResume: () => {
        syncClockAndDateRef.current();
        if (auth.currentUser) {
          void refreshFirestoreConnection();
          void buildNativeCloudAuthSessionJson(auth.currentUser).then((json) => {
            if (json) saveNativeCloudAuthSession(json);
          });
        }
        void checkNativeNotificationPermission().then(setPushPermission);
        if (dailySyncGateSettledRef.current) {
          void runUrgentCheckRef.current();
        }
        window.dispatchEvent(new CustomEvent('taskflow:native-quick-capture'));
        publishWidgetFocusSnapshot(
          runtimeHandlersRef.current.tasks,
          toDateStr(new Date()),
          runtimeHandlersRef.current.categories,
          runtimeHandlersRef.current.knownTags,
          runtimeHandlersRef.current.defaultTimeConfig,
          runtimeHandlersRef.current.defaultNotifyOffsets
        );
      },
      onOpenView: (view) => {
        launchedFromWidgetRef.current = null;
        setCurrentView(view);
      },
      onOpenQuickSheet: (fromWidget) => {
        launchedFromWidgetRef.current = fromWidget ? 'quickSheet' : null;
        setQuickSheetInitial({ title: '', description: '' });
        setQuickSheetOpen(true);
      },
      onOpenTaskId: (taskId, fromWidget) => {
        launchedFromWidgetRef.current = fromWidget ? 'taskModal' : null;
        setCurrentView('tasks');
        const found = runtimeHandlersRef.current.tasks.find((t) => t.id === taskId);
        if (found) {
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setEditingTaskId(found.id);
          setTaskModalOpen(true);
        } else {
          pendingUrlActionsRef.current.openTaskId = taskId;
        }
      },
      onOpenUpdateModal: () => {
        launchedFromWidgetRef.current = null;
        setApkUpdateModalOpen(true);
        if (hydratedRef.current) {
          void handleCheckApkUpdateRef.current(true);
        } else {
          pendingUrlActionsRef.current.openUpdateModal = true;
        }
      },
      onOpenRelogin: () => {
        launchedFromWidgetRef.current = null;
        setCurrentView('settings');
        setSettingsTab('sync');
        if (!userRef.current) {
          setAuthDisconnectedBanner((prev) =>
            prev || { at: new Date().toISOString(), lastEmail: prevAuthEmailRef.current }
          );
          showToast(
            'Perlu Login Ulang',
            'Silakan masuk kembali dengan akun Google agar data HP dan PC sinkron.',
            'warning',
            { durationMs: 6500 }
          );
        }
      },
    }).then((cleanup) => {
      unsubCapacitorLifecycle = cleanup;
    });

    let unsubDesktopTray: (() => void) | null = null;
    let unsubDesktopQuickAdd: (() => void) | null = null;
    let unsubDesktopNotifAction: (() => void) | null = null;
    let unsubDesktopWindowShown: (() => void) | null = null;
    let unsubDesktopVersion: (() => void) | null = null;
    if (isTauriDesktopRuntime()) {
      unsubDesktopVersion = subscribeInstalledVersionChange((resolvedVer) => {
        setInstalledAppVersion(resolvedVer);
      });
      void getDesktopInfo().then((info) => {
        if (!info?.version) return;
        const resolvedVer = getEffectiveInstalledVersion();
        setInstalledAppVersion(resolvedVer);
        setVersionInstallHistory(recordInstalledVersionHistory(resolvedVer, 'windows'));
        setInAppNotifications((prev) =>
          prev.filter((n) => {
            if (n.kind !== 'app_update' && n.taskId !== 'app_update') return true;
            const verMatch = /^app_update_(.+)$/.exec(n.id);
            if (verMatch && compareSemver(verMatch[1], resolvedVer) <= 0) return false;
            return true;
          })
        );
      });
      void setDesktopMinimizeToTray(getStoredMinimizeToTrayPreference());
      void subscribeDesktopWindowShown(() => {
        syncClockAndDateRef.current();
        const activeUser = userRef.current;
        if (!activeUser) return;
        const todayStr = toDateStr(new Date());
        const needsDaily =
          lastDailySyncDateRef.current !== todayStr &&
          dailyGateClearedDateRef.current !== todayStr;
        if (needsDaily) {
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: true,
            reason: 'wake',
          });
        } else if (
          pendingOnlineAutoSyncRef.current &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: false,
            reason: 'online_reconnect',
          });
        }
      }).then((cleanup) => {
        unsubDesktopWindowShown = cleanup;
      });
      void subscribeDesktopTrayActions((action) => {
        if (action === 'quick-add') {
          launchedFromWidgetRef.current = null;
          setQuickSheetInitial({ title: '', description: '' });
          setQuickSheetOpen(true);
        } else if (action === 'myday') {
          setCurrentView('myday');
        } else if (action === 'calendar') {
          setCurrentView('calendar');
        } else if (action === 'sync') {
          const activeUser = userRef.current;
          if (activeUser) {
            void runDailyFirstSyncRef.current(activeUser.uid, {
              blocking: false,
              reason: 'tray_sync',
            });
          } else {
            void runUrgentCheckRef.current();
            void sendDesktopNotification(
              'Sinkronisasi Lokal Selesai',
              'Jadwal pengingat diperiksa. Masuk ke akun cloud untuk sinkronisasi online.',
              { kind: 'reminder', tag: 'tray_sync_local' }
            );
          }
        } else if (action === 'check-update') {
          void handleCheckApkUpdateRef.current(true, { fromTray: true });
        }
      }).then((cleanup) => {
        unsubDesktopTray = cleanup;
      });
      void subscribeDesktopQuickAddSubmit((payloadJson) => {
        try {
          const parsedPayload = JSON.parse(payloadJson) as QuickAddSubmitPayload;
          if (parsedPayload && typeof parsedPayload.title === 'string' && parsedPayload.title.trim()) {
            runtimeHandlersRef.current.handleQuickCreate(parsedPayload);
            void dispatchSystemPushNotification(
              'Tugas Baru Ditambahkan',
              parsedPayload.title.trim(),
              `tray_quick_add_${Date.now()}`,
              false,
              undefined,
              undefined,
              'reminder'
            );
          }
        } catch {
          // Ignore malformed quick-add payload
        }
      }).then((cleanup) => {
        unsubDesktopQuickAdd = cleanup;
      });
      void subscribeDesktopNotificationAction((payload) => {
        handleIncomingNotifAction(payload);
      }).then((cleanup) => {
        unsubDesktopNotifAction = cleanup;
      });
    }

    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
      if (unsubFcm) unsubFcm();
      if (unsubNativeNotifs) void unsubNativeNotifs();
      if (unsubCapacitorLifecycle) void unsubCapacitorLifecycle();
      if (unsubDesktopWindowShown) unsubDesktopWindowShown();
      if (unsubDesktopTray) unsubDesktopTray();
      if (unsubDesktopQuickAdd) unsubDesktopQuickAdd();
      if (unsubDesktopNotifAction) unsubDesktopNotifAction();
      if (unsubDesktopVersion) unsubDesktopVersion();
    };
  }, [closeTopmostOverlay, popTopInlineCancel]);

  // 11. Auto-Archive Scheduler (once after hydration) & Native Companion Bridge
  useEffect(() => {
    if (!hydrated || autoArchivedOnceRef.current) return;
    const t = setTimeout(() => {
      if (!autoArchivedOnceRef.current) {
        autoArchivedOnceRef.current = true;
        runAutoArchive(true);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [hydrated, runAutoArchive]);

  useEffect(() => {
    if (!hydrated) return;
    registerNativeBridgeGlobals();

    const drainNativeQueue = () => {
      const liveCats = runtimeHandlersRef.current.categories;
      const liveKnownTags = runtimeHandlersRef.current.knownTags;
      const quickCreateFn = runtimeHandlersRef.current.handleQuickCreate;
      const liveDefaultTimeCfg = runtimeHandlersRef.current.defaultTimeConfig;
      const resolvedFallbackTime = resolveQuickAddDefaultDateTime(liveDefaultTimeCfg).time;

      const queued = consumePendingNativeQuickAdds();
      queued.forEach((item) => {
        const parsed = parseQuickTaskInput(
          item.rawText,
          liveCats,
          liveKnownTags,
          liveDefaultTimeCfg
        );
        const hasSchedule = parsed.hasDeadline || parsed.hasReminder;
        quickCreateFn({
          title: parsed.title || item.rawText,
          description: '',
          category: parsed.category || liveCats[0]?.name || 'Umum',
          subcategory: parsed.subcategory || '',
          priority: parsed.priority || 'medium',
          hasDeadline: parsed.hasDeadline,
          dueDate: parsed.dueDate,
          dueTime: parsed.dueTime,
          hasReminder: parsed.hasReminder,
          reminderDate: parsed.reminderDate,
          reminderTime: parsed.reminderTime,
          recurrence: parsed.recurrence || 'none',
          customIntervalValue: parsed.customIntervalValue,
          customIntervalUnit: parsed.customIntervalUnit,
          tags: parsed.tags,
          needsDetails: !hasSchedule || !parsed.category,
        });
      });

      const widgetTasks = consumePendingNativeWidgetTasks();
      widgetTasks.forEach((wt) => {
        const parsed = parseQuickTaskInput(
          wt.rawText || wt.title,
          liveCats,
          liveKnownTags,
          liveDefaultTimeCfg
        );
        const scheduleLocked = Boolean(wt.scheduleOverridden);
        const finalHasDeadline = scheduleLocked
          ? Boolean(wt.hasDeadline && wt.dueDate)
          : wt.hasDeadline || (!wt.hasReminder && parsed.hasDeadline);
        const finalHasReminder = scheduleLocked
          ? !finalHasDeadline && Boolean(wt.hasReminder && wt.reminderDate)
          : !finalHasDeadline && (wt.hasReminder || parsed.hasReminder);
        const finalDueDate = finalHasDeadline
          ? wt.dueDate || (scheduleLocked ? null : parsed.dueDate)
          : null;
        const finalDueTime = finalHasDeadline
          ? wt.dueTime || (scheduleLocked ? resolvedFallbackTime : parsed.dueTime || resolvedFallbackTime)
          : null;
        const finalRemDate = finalHasReminder
          ? wt.reminderDate || (scheduleLocked ? null : parsed.reminderDate)
          : null;
        const finalRemTime = finalHasReminder
          ? wt.reminderTime ||
            (scheduleLocked ? resolvedFallbackTime : parsed.reminderTime || resolvedFallbackTime)
          : null;
        const hasAnySchedule = finalHasDeadline || finalHasReminder;
        const finalPriority = wt.priority || parsed.priority || 'medium';
        const finalCategory = wt.category || parsed.category || liveCats[0]?.name || 'Umum';
        const finalSubcategory = wt.subcategory || parsed.subcategory || '';
        const finalRecurrence = !hasAnySchedule
          ? 'none'
          : wt.recurrence && wt.recurrence !== 'none'
            ? wt.recurrence
            : parsed.recurrence || 'none';
        const finalCustomVal =
          finalRecurrence === 'custom'
            ? wt.recurrence === 'custom'
              ? wt.customIntervalValue || 1
              : parsed.customIntervalValue || 1
            : 1;
        const finalCustomUnit =
          finalRecurrence === 'custom'
            ? wt.recurrence === 'custom'
              ? wt.customIntervalUnit || 'days'
              : parsed.customIntervalUnit || 'days'
            : 'days';
        const mergedTags = Array.from(new Set([...(wt.tags || []), ...parsed.tags]));

        quickCreateFn({
          id: wt.id,
          title: wt.title || parsed.title,
          description: '',
          category: finalCategory,
          subcategory: finalSubcategory,
          priority: finalPriority,
          hasDeadline: finalHasDeadline,
          dueDate: finalDueDate,
          dueTime: finalDueTime,
          hasReminder: finalHasReminder,
          reminderDate: finalRemDate,
          reminderTime: finalRemTime,
          recurrence: finalRecurrence,
          customIntervalValue: finalCustomVal,
          customIntervalUnit: finalCustomUnit,
          tags: mergedTags,
          needsDetails: !hasAnySchedule || !(wt.category || parsed.category),
          skipCloudCreate: Boolean(wt.syncedToCloud),
        });
      });

      const widgetCompletions = consumePendingNativeWidgetCompletions();
      if (widgetCompletions.length > 0) {
        const seen = new Set(pendingWidgetCompletionsRef.current.map((c) => c.id));
        widgetCompletions.forEach((wc) => {
          if (!seen.has(wc.id)) {
            pendingWidgetCompletionsRef.current.push(wc);
            seen.add(wc.id);
          }
        });
        reconcileWidgetCompletionsRef.current();
      }
    };

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        drainNativeQueue();
        evaluateDueSnoozesRef.current();
      }
    };

    drainNativeQueue();
    window.addEventListener('taskflow:native-quick-capture', drainNativeQueue);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('taskflow:native-quick-capture', drainNativeQueue);
      document.removeEventListener('visibilitychange', onVisChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, user?.uid]);

  const reconcileWidgetCompletions = useCallback(() => {
    const queue = pendingWidgetCompletionsRef.current;
    if (queue.length === 0) return;

    const currentTasks = tasksRef.current;
    const currentHist = completedHistoryRef.current;
    const remaining: NativePendingWidgetCompletion[] = [];
    const nowMs = Date.now();

    for (const item of queue) {
      const target = currentTasks.find((t) => t.id === item.id);
      if (!target) {
        const ageMs = nowMs - (Date.parse(item.completedAt) || nowMs);
        if (ageMs < 120000) {
          remaining.push(item);
        }
        continue;
      }

      if (!item.syncedToCloud) {
        if (target.status === 'active') {
          runtimeHandlersRef.current.handleToggleTaskComplete(target.id);
        }
        continue;
      }

      // If Firestore already showed this task as completed (historyId empty & historyWrittenInCloud false),
      // skip creating a duplicate history entry from this stale widget tap.
      const alreadyCompletedRemotely =
        Boolean(item.syncedToCloud) && !item.historyWrittenInCloud && !item.historyId;
      const itemMs = Date.parse(item.completedAt) || nowMs;
      const alreadyHasHistory =
        alreadyCompletedRemotely ||
        currentHist.some((h) => {
          if (item.historyId && h.id === item.historyId) return true;
          if (h.taskId !== target.id) return false;
          const hMs = Date.parse(h.completedAt) || 0;
          return Math.abs(itemMs - hMs) < 120000;
        });

      if (!alreadyHasHistory) {
        const hasDl = hasValidDeadline(target);
        const dueMs = parseDueTimestamp(target);
        const wasOnTime = !hasDl || dueMs === null || itemMs <= dueMs;
        const doneCount = (target.subtasks || []).filter((s) => s.done).length;
        const historyEntry: CompletedHistoryItem = {
          id: item.historyId || uid('hist'),
          ...(user ? { ownerId: user.uid } : {}),
          taskId: target.id,
          title: target.title,
          category: target.category,
          subcategory: target.subcategory || '',
          priority: target.priority,
          hasDeadline: hasDl,
          dueDate: target.dueDate,
          dueTime: target.dueTime,
          tags: sanitizeTagList(target.tags),
          recurrence: target.recurrence,
          customIntervalValue: target.customIntervalValue || 1,
          customIntervalUnit: target.customIntervalUnit || 'days',
          cycleCount: Math.max(
            1,
            item.regeneratedInCloud ? Math.max(1, (target.cycleCount || 2) - 1) : target.cycleCount || 1
          ),
          subtasksSummary: `${doneCount}/${(target.subtasks || []).length}`,
          subtasksSnapshot: JSON.parse(JSON.stringify(target.subtasks || [])),
          completedAt: item.completedAt || new Date().toISOString(),
          wasOnTime,
        };
        setCompletedHistory((prev) => [historyEntry, ...prev]);
        if (user && !item.historyWrittenInCloud) {
          trackCloudWrite(addCompletedHistoryToCloud(user.uid, historyEntry), 'Simpan riwayat widget');
        }
      }

      if (!item.regeneratedInCloud && target.status === 'active') {
        const completedAtIso = item.completedAt || new Date().toISOString();
        setTasks((prev) =>
          prev.map((t) =>
            t.id === target.id
              ? { ...t, status: 'completed', completedAt: completedAtIso, updatedAt: completedAtIso }
              : t
          )
        );
      }

      const hasNotifMatch = inAppNotificationsRef.current.some((n) => n.taskId === target.id);
      const { nextSnoozes, pruned: hasSnoozeMatch } = pruneSnoozeForTask(target.id);
      if (hasNotifMatch || hasSnoozeMatch) {
        const nextNotifs = hasNotifMatch
          ? inAppNotificationsRef.current.filter((n) => n.taskId !== target.id)
          : inAppNotificationsRef.current;
        if (hasNotifMatch) setInAppNotifications(nextNotifs);
        syncNotifStateToCloud(
          nextNotifs,
          notificationsClearedAtRef.current,
          sentNotificationsRef.current,
          nextSnoozes
        );
      }

      addLog('Selesai (Widget)', target.title);
      showToast('Tugas Diselesaikan dari Widget', target.title, 'success');
    }

    pendingWidgetCompletionsRef.current = remaining;
  }, [user, trackCloudWrite, pruneSnoozeForTask, syncNotifStateToCloud, addLog, showToast]);

  const reconcileWidgetCompletionsRef = useRef(reconcileWidgetCompletions);
  reconcileWidgetCompletionsRef.current = reconcileWidgetCompletions;

  useEffect(() => {
    if (!hydrated || pendingWidgetCompletionsRef.current.length === 0) return;
    reconcileWidgetCompletions();
  }, [hydrated, tasks, reconcileWidgetCompletions]);

  const knownTags = useMemo(
    () => collectKnownTags(tasks, settings.categories, settings.managedTags || []),
    [tasks, settings.categories, settings.managedTags]
  );
  runtimeHandlersRef.current.knownTags = knownTags;

  const defaultNotifyOffsets = useMemo(() => {
    const checked = (settings.notificationTemplates || [])
      .filter((t) => t.enabled && t.defaultChecked && t.key)
      .map((t) => t.key);
    return checked.length > 0 ? checked : ['on_time'];
  }, [settings.notificationTemplates]);
  runtimeHandlersRef.current.defaultNotifyOffsets = defaultNotifyOffsets;

  useEffect(() => {
    if (!hydrated) return;
    publishWidgetFocusSnapshot(
      tasks,
      currentDateKey,
      settings.categories,
      knownTags,
      quickAddDefaultTimeConfig,
      defaultNotifyOffsets
    );
  }, [hydrated, tasks, settings.categories, knownTags, currentDateKey, quickAddDefaultTimeConfig, defaultNotifyOffsets]);

  const syncClockAndDate = useCallback(() => {
    const now = new Date();
    const nextDay = toDateStr(now);
    const prevDay = currentDateKeyRef.current;
    const activeUser = userRef.current;

    if (nextDay !== prevDay) {
      currentDateKeyRef.current = nextDay;
      setCurrentDateKey(nextDay);
      setCalSelectedDate((prev) => (prev === prevDay ? nextDay : prev));
      const prevYear = Number(prevDay.slice(0, 4));
      const prevMonthIdx = Number(prevDay.slice(5, 7)) - 1;
      if (now.getFullYear() !== prevYear || now.getMonth() !== prevMonthIdx) {
        setCalYear((y) => (y === prevYear ? now.getFullYear() : y));
        setCalMonth((m) => (m === prevMonthIdx ? now.getMonth() : m));
      }

      if (
        activeUser &&
        lastDailySyncDateRef.current !== nextDay &&
        dailyGateClearedDateRef.current !== nextDay
      ) {
        dailySyncGateSettledRef.current = false;
        setDailySyncGateSettled(false);
        void runDailyFirstSyncRef.current(activeUser.uid, {
          blocking: true,
          reason: 'rollover',
        });
      } else {
        void runUrgentCheckRef.current();
      }

      if (hydrated) {
        publishWidgetFocusSnapshot(
          runtimeHandlersRef.current.tasks,
          nextDay,
          runtimeHandlersRef.current.categories,
          runtimeHandlersRef.current.knownTags,
          runtimeHandlersRef.current.defaultTimeConfig,
          runtimeHandlersRef.current.defaultNotifyOffsets
        );
      }
    } else if (
      activeUser &&
      lastDailySyncDateRef.current !== nextDay &&
      dailyGateClearedDateRef.current !== nextDay
    ) {
      void runDailyFirstSyncRef.current(activeUser.uid, {
        blocking: true,
        reason: 'wake',
      });
    }
    setClockTick((t) => (t + 1) % 1000000);
  }, [hydrated]);

  syncClockAndDateRef.current = syncClockAndDate;

  useEffect(() => {
    let midnightTimer: number | null = null;
    let onlineDebounceTimer: number | null = null;
    const scheduleMidnightRollover = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        150
      );
      const delay = Math.max(1000, Math.min(86400000, nextMidnight.getTime() - now.getTime()));
      midnightTimer = window.setTimeout(() => {
        syncClockAndDateRef.current();
        scheduleMidnightRollover();
      }, delay);
    };
    scheduleMidnightRollover();

    // Heartbeat setiap 15 detik: deteksi PC wake dari sleep/hibernate & retry sinkronisasi adaptif saat offline/tray
    const heartbeatTimer = window.setInterval(() => {
      const nowMs = Date.now();
      const gapMs = nowMs - lastHeartbeatMsRef.current;
      lastHeartbeatMsRef.current = nowMs;
      const activeUser = userRef.current;
      if (gapMs > 60_000) {
        lastNotifCheckWallMsRef.current = nowMs;
        if (activeUser) {
          dailySyncGateSettledRef.current = false;
          const todayStr = toDateStr(new Date(nowMs));
          const needsDaily =
            lastDailySyncDateRef.current !== todayStr &&
            dailyGateClearedDateRef.current !== todayStr;
          syncClockAndDateRef.current();
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: needsDaily,
            reason: 'wake',
          });
        } else {
          syncClockAndDateRef.current();
        }
      } else if (
        pendingOnlineAutoSyncRef.current &&
        activeUser &&
        !dailySyncInFlightRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        const waitStart = cloudWaitStartedAtMsRef.current || nowMs;
        const waitElapsed = Math.max(0, nowMs - waitStart);
        const retryIntervalMs =
          waitElapsed < 120_000 ? 14_000 : waitElapsed < 900_000 ? 29_000 : 59_000;
        if (nowMs - lastCloudReconnectAttemptAtRef.current >= retryIntervalMs) {
          lastCloudReconnectAttemptAtRef.current = nowMs;
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: false,
            reason: 'online_reconnect',
          });
        }
      }
    }, 15000);

    const minuteTimer = window.setInterval(() => {
      if (
        document.visibilityState === 'visible' ||
        toDateStr(new Date()) !== currentDateKeyRef.current
      ) {
        syncClockAndDateRef.current();
      }
      if (
        pendingOnlineAutoSyncRef.current &&
        userRef.current &&
        !dailySyncInFlightRef.current &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        lastCloudReconnectAttemptAtRef.current = Date.now();
        void runDailyFirstSyncRef.current(userRef.current.uid, {
          blocking: false,
          reason: 'online_reconnect',
        });
      }
    }, 60000);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncClockAndDateRef.current();
      }
    };
    const onWindowFocus = () => {
      syncClockAndDateRef.current();
    };
    const onOnlineReconnect = () => {
      if (onlineDebounceTimer !== null) {
        window.clearTimeout(onlineDebounceTimer);
      }
      onlineDebounceTimer = window.setTimeout(() => {
        const activeUser = userRef.current;
        if (!activeUser) return;
        const todayStr = toDateStr(new Date());
        const needsSync =
          pendingOnlineAutoSyncRef.current ||
          (lastDailySyncDateRef.current !== todayStr &&
            dailyGateClearedDateRef.current !== todayStr);
        if (needsSync) {
          lastCloudReconnectAttemptAtRef.current = Date.now();
          void runDailyFirstSyncRef.current(activeUser.uid, {
            blocking: false,
            reason: 'online_reconnect',
          });
        }
      }, 800);
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('online', onOnlineReconnect);
    return () => {
      if (midnightTimer !== null) window.clearTimeout(midnightTimer);
      if (onlineDebounceTimer !== null) window.clearTimeout(onlineDebounceTimer);
      window.clearInterval(heartbeatTimer);
      window.clearInterval(minuteTimer);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('online', onOnlineReconnect);
    };
  }, []);

  const handleAddManagedTag = (rawTag: string) => {
    const clean = normalizeTag(rawTag);
    if (!clean) {
      showToast('Hashtag Tidak Valid', 'Gunakan huruf, angka, "_" atau "-".', 'warning');
      return;
    }
    if (knownTags.includes(clean)) {
      showToast('Hashtag Sudah Ada', `#${clean} sudah tersedia di daftar.`, 'info');
      return;
    }
    const currentManaged = settings.managedTags || [];
    if (currentManaged.length >= MAX_MANAGED_TAGS) {
      showToast('Batas Hashtag Tercapai', `Maksimal ${MAX_MANAGED_TAGS} hashtag tersimpan.`, 'warning');
      return;
    }
    const nextManaged = Array.from(new Set([...currentManaged, clean])).sort((a, b) =>
      a.localeCompare(b, 'id')
    );
    handleUpdateSettings({ managedTags: nextManaged });
    addLog('Hashtag', `Tambah hashtag #${clean}`);
    showToast('Hashtag Ditambahkan', `#${clean}`, 'success');
  };

  const handleRenameManagedTag = (oldTag: string, newRawTag: string) => {
    const oldNorm = normalizeTag(oldTag);
    const newNorm = normalizeTag(newRawTag);
    if (!oldNorm || !newNorm) {
      showToast('Hashtag Tidak Valid', 'Masukkan nama hashtag yang valid.', 'warning');
      return;
    }
    if (oldNorm === newNorm) return;

    const replaceInTags = (list?: string[]): string[] =>
      sanitizeTagList((list || []).map((tg) => (normalizeTag(tg) === oldNorm ? newNorm : tg)));

    const currentManaged = settings.managedTags || [];
    const replacedManaged = currentManaged.map((tg) => (normalizeTag(tg) === oldNorm ? newNorm : tg));
    const nextManaged = Array.from(new Set([...replacedManaged, newNorm]))
      .slice(0, MAX_MANAGED_TAGS)
      .sort((a, b) => a.localeCompare(b, 'id'));

    const nextCategories = settings.categories.map((c) => {
      const had = (c.tags || []).some((tg) => normalizeTag(tg) === oldNorm);
      return had ? { ...c, tags: replaceInTags(c.tags) } : c;
    });

    const nextTemplates = (settings.taskTemplates || []).map((tpl) => {
      const had = (tpl.tags || []).some((tg) => normalizeTag(tg) === oldNorm);
      return had ? { ...tpl, tags: replaceInTags(tpl.tags) } : tpl;
    });

    const nextQuickFilters = (settings.quickCategoryFilters || []).map((qf) =>
      qf.tag && normalizeTag(qf.tag) === oldNorm ? { ...qf, tag: newNorm } : qf
    );

    handleUpdateSettings({
      managedTags: nextManaged,
      categories: nextCategories,
      taskTemplates: nextTemplates,
      quickCategoryFilters: nextQuickFilters,
    });

    const nowIso = new Date().toISOString();
    const affectedTasks = tasks
      .filter((t) => (t.tags || []).some((tg) => normalizeTag(tg) === oldNorm))
      .map((t) => ({ ...t, tags: replaceInTags(t.tags), updatedAt: nowIso }));
    if (affectedTasks.length > 0) {
      const affectedMap = new Map(affectedTasks.map((t) => [t.id, t]));
      setTasks((prev) => prev.map((t) => affectedMap.get(t.id) || t));
      if (user) {
        affectedTasks.forEach((nt) =>
          trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Ubah hashtag tugas')
        );
      }
    }

    setTrashedTasks((prev) =>
      prev.map((tr) =>
        (tr.tags || []).some((tg) => normalizeTag(tg) === oldNorm)
          ? { ...tr, tags: replaceInTags(tr.tags) }
          : tr
      )
    );
    setCompletedHistory((prev) =>
      prev.map((h) =>
        (h.tags || []).some((tg) => normalizeTag(tg) === oldNorm)
          ? { ...h, tags: replaceInTags(h.tags) }
          : h
      )
    );
    setArchivedHistory((prev) =>
      prev.map((h) =>
        (h.tags || []).some((tg) => normalizeTag(tg) === oldNorm)
          ? { ...h, tags: replaceInTags(h.tags) }
          : h
      )
    );

    if (normalizeTag(filterTag) === oldNorm) {
      setFilterTag(newNorm);
    }

    addLog('Hashtag', `Ubah hashtag #${oldNorm} → #${newNorm}`);
    showToast('Hashtag Diperbarui', `#${oldNorm} menjadi #${newNorm}`, 'success');
  };

  const handleDeleteManagedTag = (tag: string) => {
    const target = normalizeTag(tag);
    if (!target) return;

    const affectedTasksCount = tasks.filter((t) =>
      (t.tags || []).some((tg) => normalizeTag(tg) === target)
    ).length;
    const affectedCatsCount = settings.categories.filter((c) =>
      (c.tags || []).some((tg) => normalizeTag(tg) === target)
    ).length;

    const impactNotes: string[] = [];
    if (affectedTasksCount > 0) impactNotes.push(`${affectedTasksCount} tugas`);
    if (affectedCatsCount > 0) impactNotes.push(`${affectedCatsCount} kategori`);
    const desc =
      impactNotes.length > 0
        ? `Hashtag #${target} akan dihapus dari daftar terkelola serta dilepas dari ${impactNotes.join(' dan ')}.`
        : `Hashtag #${target} akan dihapus dari daftar hashtag.`;

    setConfirmDialog({
      open: true,
      title: `Hapus #${target}?`,
      description: desc,
      confirmLabel: 'Hapus Hashtag',
      danger: true,
      onConfirm: () => {
        const removeFromTags = (list?: string[]): string[] =>
          (list || []).filter((tg) => normalizeTag(tg) !== target);

        handleUpdateSettings({
          managedTags: (settings.managedTags || []).filter((tg) => normalizeTag(tg) !== target),
          categories: settings.categories.map((c) => ({ ...c, tags: removeFromTags(c.tags) })),
          taskTemplates: (settings.taskTemplates || []).map((tpl) => ({
            ...tpl,
            tags: removeFromTags(tpl.tags),
          })),
          quickCategoryFilters: (settings.quickCategoryFilters || []).map((qf) =>
            qf.tag && normalizeTag(qf.tag) === target ? { ...qf, tag: undefined } : qf
          ),
        });

        const nowIso = new Date().toISOString();
        const affectedTasks = tasks
          .filter((t) => (t.tags || []).some((tg) => normalizeTag(tg) === target))
          .map((t) => ({ ...t, tags: removeFromTags(t.tags), updatedAt: nowIso }));
        if (affectedTasks.length > 0) {
          const affectedMap = new Map(affectedTasks.map((t) => [t.id, t]));
          setTasks((prev) => prev.map((t) => affectedMap.get(t.id) || t));
          if (user) {
            affectedTasks.forEach((nt) =>
              trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Hapus hashtag tugas')
            );
          }
        }

        setTrashedTasks((prev) =>
          prev.map((tr) =>
            (tr.tags || []).some((tg) => normalizeTag(tg) === target)
              ? { ...tr, tags: removeFromTags(tr.tags) }
              : tr
          )
        );
        setCompletedHistory((prev) =>
          prev.map((h) =>
            (h.tags || []).some((tg) => normalizeTag(tg) === target)
              ? { ...h, tags: removeFromTags(h.tags) }
              : h
          )
        );
        setArchivedHistory((prev) =>
          prev.map((h) =>
            (h.tags || []).some((tg) => normalizeTag(tg) === target)
              ? { ...h, tags: removeFromTags(h.tags) }
              : h
          )
        );

        if (normalizeTag(filterTag) === target) {
          setFilterTag('all');
        }

        addLog('Hashtag', `Hapus hashtag #${target}`);
        showToast('Hashtag Dihapus', `#${target}`, 'info');
      },
    });
  };

  // Filtered & Sorted Tasks
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qTag = q.replace(/^#+/, '');
    const nowMs = Date.now();
    const sevenDaysMs = nowMs + 7 * 86400000;
    const todayDateObj = new Date();
    const todayStr = toDateStr(todayDateObj);
    const tomorrowStr = toDateStr(addDays(todayDateObj, 1));
    const lusaStr = toDateStr(addDays(todayDateObj, 2));
    const unitMap: Record<string, string> = {
      daily: 'days',
      weekly: 'weeks',
      monthly: 'months',
      yearly: 'years',
    };

    const list = tasks.filter((t) => {
      if (recCustomOnly) {
        if (t.recurrence !== 'custom') return false;
        if (recPeriodFilter !== 'all' && t.customIntervalUnit !== unitMap[recPeriodFilter]) {
          return false;
        }
      } else if (recPeriodFilter !== 'all' && t.recurrence !== recPeriodFilter) {
        return false;
      }

      if (filterNeedsDetails && !(t.needsDetails && t.status === 'active')) return false;

      if (filterPriority !== 'all' && t.priority !== filterPriority) return false;
      if (
        filterCategory !== 'all' &&
        (t.category || '').trim().toLowerCase() !== filterCategory.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        filterSubcategory !== 'all' &&
        (t.subcategory || '').trim().toLowerCase() !== filterSubcategory.trim().toLowerCase()
      ) {
        return false;
      }
      if (filterTag !== 'all' && !(t.tags || []).includes(filterTag)) return false;

      const hasDl = hasValidDeadline(t);
      const hasRem = !hasDl && hasValidReminder(t);
      const dueMs = parseDueTimestamp(t);
      const effectiveDate = hasDl ? t.dueDate : hasRem ? t.reminderDate : null;
      if (filterStatus === 'active' && t.status !== 'active') return false;
      if (filterStatus === 'completed' && t.status !== 'completed') return false;
      if (filterStatus === 'no_deadline' && !(t.status === 'active' && !hasDl)) return false;
      if (filterStatus === 'with_reminder' && !(t.status === 'active' && hasRem)) return false;
      if (
        filterStatus === 'overdue' &&
        getTaskOverdueKind(t, nowMs, todayStr) === null
      ) {
        return false;
      }
      if (
        filterStatus === 'today' &&
        !(t.status === 'active' && effectiveDate === todayStr)
      ) {
        return false;
      }
      if (
        filterStatus === 'tomorrow' &&
        !(t.status === 'active' && effectiveDate === tomorrowStr)
      ) {
        return false;
      }
      if (
        filterStatus === 'day_after_tomorrow' &&
        !(t.status === 'active' && effectiveDate === lusaStr)
      ) {
        return false;
      }
      if (
        filterStatus === 'upcoming' &&
        !(t.status === 'active' && hasDl && dueMs !== null && dueMs >= nowMs && dueMs <= sevenDaysMs)
      ) {
        return false;
      }

      if (q) {
        const inSub = (t.subtasks || []).some((s) => s.title.toLowerCase().includes(q));
        const inTags = Boolean(qTag) && (t.tags || []).some((tg) => tg.toLowerCase().includes(qTag));
        if (
          !(
            (t.title || '').toLowerCase().includes(q) ||
            (t.description || '').toLowerCase().includes(q) ||
            (t.category || '').toLowerCase().includes(q) ||
            (t.subcategory || '').toLowerCase().includes(q) ||
            inSub ||
            inTags
          )
        ) {
          return false;
        }
      }
      return true;
    });

    list.sort((a, b) => {
      const da = parseEffectiveScheduleTimestamp(a);
      const db = parseEffectiveScheduleTimestamp(b);
      if (sortBy === 'dueAsc') return (da ?? Infinity) - (db ?? Infinity);
      if (sortBy === 'dueDesc') {
        return da === null && db === null ? 0 : da === null ? 1 : db === null ? -1 : db - da;
      }
      if (sortBy === 'priorityDesc') {
        return getPriorityMeta(b.priority).weight - getPriorityMeta(a.priority).weight;
      }
      if (sortBy === 'createdDesc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sortBy === 'titleAsc') return a.title.localeCompare(b.title);
      return 0;
    });

    return list;
  }, [
    tasks,
    searchQuery,
    recPeriodFilter,
    recCustomOnly,
    filterStatus,
    filterPriority,
    filterCategory,
    filterSubcategory,
    filterTag,
    filterNeedsDetails,
    sortBy,
    currentDateKey,
    clockTick,
  ]);

  // Dashboard Stats
  const stats = useMemo(() => {
    const nowMs = Date.now();
    const sevenMs = nowMs + 7 * 86400000;
    const sevenAgoMs = nowMs - 7 * 86400000;
    const todayStr = currentDateKey;
    const active = tasks.filter((t) => t.status === 'active');
    const mPref = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
    const startStr = toDateStr(new Date(calYear, calMonth, 1));
    const endStr = toDateStr(new Date(calYear, calMonth + 1, 0));

    let calActiveCount = 0;
    let calOverdueCount = 0;
    let calOverdueDeadlineCount = 0;
    let calOverdueReminderCount = 0;
    let calUpcomingCount = 0;

    active.forEach((t) => {
      const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
      const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
      if (!hasDl && !hasRem) return;
      const baseDate = hasDl ? t.dueDate! : t.reminderDate!;
      const ms = parseDueTimestamp(t);

      if (baseDate >= startStr && baseDate <= endStr) {
        calActiveCount += 1;
        const overdueKind = getTaskOverdueKind(t, nowMs, todayStr);
        if (overdueKind) {
          calOverdueCount += 1;
          if (overdueKind === 'deadline') calOverdueDeadlineCount += 1;
          else calOverdueReminderCount += 1;
        }
        if (hasDl && ms !== null && ms >= nowMs && ms <= sevenMs) calUpcomingCount += 1;
      }
      if (t.recurrence !== 'none' && t.autoRegenerate) {
        let cur: string | null = baseDate;
        let g = 0;
        while (cur && cur <= endStr && g < 45) {
          cur = computeNextDueDate(
            cur,
            t.recurrence,
            t.customIntervalValue || 1,
            t.customIntervalUnit || 'days'
          );
          if (cur && cur >= startStr && cur <= endStr && cur !== baseDate) {
            calActiveCount += 1;
            if (hasDl) {
              const projMs = new Date(`${cur}T${t.dueTime || '09:00'}:00`).getTime();
              if (!Number.isNaN(projMs) && projMs >= nowMs && projMs <= sevenMs) {
                calUpcomingCount += 1;
              }
            }
          }
          g++;
        }
      }
    });

    const calCompletedCount = completedHistory.filter((h) => {
      const ds =
        h.dueDate && h.dueDate >= startStr && h.dueDate <= endStr
          ? h.dueDate
          : h.completedAt
          ? h.completedAt.slice(0, 10)
          : '';
      return Boolean(ds && ds >= startStr && ds <= endStr);
    }).length;

    let overdueDeadlineCount = 0;
    let overdueReminderCount = 0;
    for (const t of active) {
      const kind = getTaskOverdueKind(t, nowMs, todayStr);
      if (kind === 'deadline') overdueDeadlineCount += 1;
      else if (kind === 'reminder') overdueReminderCount += 1;
    }

    return {
      active: active.length,
      overdue: overdueDeadlineCount + overdueReminderCount,
      overdueDeadlineCount,
      overdueReminderCount,
      upcoming: active.filter((t) => {
        const ms = parseDueTimestamp(t);
        return hasValidDeadline(t) && ms !== null && ms >= nowMs && ms <= sevenMs;
      }).length,
      completed: completedHistory.length,
      todayActiveCount: active.filter((t) => {
        if (getTaskOverdueKind(t, nowMs, todayStr) !== null) return false;
        return (
          (hasValidDeadline(t) && t.dueDate === todayStr) ||
          (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate === todayStr)
        );
      }).length,
      monthTasks: active.filter(
        (t) =>
          (hasValidDeadline(t) && t.dueDate?.startsWith(mPref)) ||
          (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate?.startsWith(mPref))
      ).length,
      calActive: calActiveCount,
      calOverdue: calOverdueCount,
      calOverdueDeadlineCount,
      calOverdueReminderCount,
      calUpcoming: calUpcomingCount,
      calCompleted: calCompletedCount,
      historyOnTime: completedHistory.filter((h) => Boolean(h.dueDate) && h.wasOnTime).length,
      historyLate: completedHistory.filter((h) => Boolean(h.dueDate) && !h.wasOnTime).length,
      historyLast7: completedHistory.filter(
        (h) => h.completedAt && new Date(h.completedAt).getTime() >= sevenAgoMs
      ).length,
      todayFocus: active.filter((t) => {
        const isOverdue = getTaskOverdueKind(t, nowMs, todayStr) !== null;
        const isToday =
          (hasValidDeadline(t) && t.dueDate === todayStr) ||
          (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate === todayStr);
        const isCriticalNow =
          t.priority === 'critical' && (!hasValidDeadline(t) || (t.dueDate || '') <= todayStr);
        return isOverdue || isToday || isCriticalNow;
      }).length,
      inboxCount: active.filter((t) => t.needsDetails).length,
    };
  }, [tasks, completedHistory, calYear, calMonth, currentDateKey, clockTick]);

  const unreadNotifCount = inAppNotifications.filter((n) => !n.read).length;
  const urgentUnreadCount = inAppNotifications.filter((n) => !n.read && n.urgent).length;

  const allCategoryNames = useMemo(() => {
    const map = new Map<string, string>();
    settings.categories.forEach((c) => {
      const trimmed = (c.name || '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!map.has(key)) map.set(key, trimmed);
    });
    tasks.forEach((t) => {
      const trimmed = (t.category || '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!map.has(key)) map.set(key, trimmed);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [settings.categories, tasks]);

  const availableFilterSubs = useMemo(() => {
    const map = new Map<string, string>();
    const addSub = (raw: string) => {
      const trimmed = (raw || '').trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!map.has(key)) map.set(key, trimmed);
    };
    if (filterCategory === 'all') {
      settings.categories.forEach((c) => (c.subcategories || []).forEach(addSub));
      tasks.forEach((t) => {
        if (t.subcategory) addSub(t.subcategory);
      });
    } else {
      const filterCatKey = filterCategory.trim().toLowerCase();
      const found = settings.categories.find(
        (c) => (c.name || '').trim().toLowerCase() === filterCatKey
      );
      if (found) (found.subcategories || []).forEach(addSub);
      tasks.forEach((t) => {
        if ((t.category || '').trim().toLowerCase() === filterCatKey && t.subcategory) {
          addSub(t.subcategory);
        }
      });
    }
    return sortSubcategoriesAlpha(Array.from(map.values()));
  }, [filterCategory, settings.categories, tasks]);

  const GROUP_PREVIEW_LIMIT = 5;

  const buildGroupedTaskSections = useCallback(
    (sourceTasks: TaskItem[]) => {
      if (groupBy === 'none' || groupBy === 'category_sub') return null;
      const map = new Map<
        string,
        {
          key: string;
          label: string;
          color?: string;
          isTag?: boolean;
          order?: number;
          items: TaskItem[];
        }
      >();

      if (groupBy === 'tag') {
        sourceTasks.forEach((t) => {
          const tTags = t.tags || [];
          if (tTags.length === 0) {
            const g = map.get('__untagged') || {
              key: '__untagged',
              label: 'Tanpa Hashtag',
              isTag: false,
              order: 9999,
              items: [],
            };
            g.items.push(t);
            map.set('__untagged', g);
          } else {
            tTags.forEach((tg) => {
              const g = map.get(tg) || {
                key: tg,
                label: tg,
                isTag: true,
                items: [],
              };
              g.items.push(t);
              map.set(tg, g);
            });
          }
        });
        return Array.from(map.values()).sort((a, b) => {
          if (a.key === '__untagged') return 1;
          if (b.key === '__untagged') return -1;
          return a.label.localeCompare(b.label, 'id');
        });
      }

      if (groupBy === 'priority') {
        const prioOrder: Record<string, { label: string; color: string; order: number }> = {
          critical: { label: 'Prioritas Kritis', color: '#e11d48', order: 0 },
          high: { label: 'Prioritas Tinggi', color: '#d97706', order: 1 },
          medium: { label: 'Prioritas Sedang', color: '#0284c7', order: 2 },
          low: { label: 'Prioritas Rendah', color: '#64748b', order: 3 },
        };
        sourceTasks.forEach((t) => {
          const meta = prioOrder[t.priority] || prioOrder.medium;
          const g = map.get(t.priority) || {
            key: t.priority,
            label: meta.label,
            color: meta.color,
            order: meta.order,
            items: [],
          };
          g.items.push(t);
          map.set(t.priority, g);
        });
        return Array.from(map.values()).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
      }

      if (groupBy === 'deadline') {
        const nowMs = Date.now();
        const todayStr = toDateStr(new Date());
        const tomorrowStr = toDateStr(addDays(new Date(), 1));
        const sevenStr = toDateStr(addDays(new Date(), 7));
        sourceTasks.forEach((t) => {
          const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
          const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
          const dueMs = parseDueTimestamp(t);
          let key = 'unscheduled';
          let label = 'Tanpa Jadwal / Batas Waktu';
          let color = '#64748b';
          let order = 5;

          if (getTaskOverdueKind(t, nowMs, todayStr) !== null) {
            key = 'overdue';
            label = 'Terlambat/Terlewat';
            color = '#e11d48';
            order = 0;
          } else if (hasDl || hasRem) {
            const targetDate = hasDl ? t.dueDate! : t.reminderDate!;
            if (targetDate <= todayStr) {
              key = 'today';
              label = 'Hari Ini';
              color = '#d97706';
              order = 1;
            } else if (targetDate === tomorrowStr) {
              key = 'tomorrow';
              label = 'Besok';
              color = '#4f46e5';
              order = 2;
            } else if (targetDate <= sevenStr) {
              key = 'week';
              label = '7 Hari Kedepan';
              color = '#0284c7';
              order = 3;
            } else {
              key = 'later';
              label = 'Mendatang (> 7 Hari)';
              color = '#0d9488';
              order = 4;
            }
          }

          const g = map.get(key) || { key, label, color, order, items: [] };
          g.items.push(t);
          map.set(key, g);
        });
        return Array.from(map.values()).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
      }

      if (groupBy === 'recurrence') {
        const recOrder: Record<string, number> = {
          daily: 0,
          weekly: 1,
          monthly: 2,
          yearly: 3,
          custom: 4,
          none: 5,
        };
        sourceTasks.forEach((t) => {
          const recKey = t.recurrence || 'none';
          const label =
            recKey === 'custom'
              ? 'Pengulangan Kustom'
              : recKey === 'none'
              ? 'Sekali Saja'
              : `Rutin ${getRecurrenceLabel(recKey)}`;
          const g = map.get(recKey) || {
            key: recKey,
            label,
            order: recOrder[recKey] ?? 9,
            items: [],
          };
          g.items.push(t);
          map.set(recKey, g);
        });
        return Array.from(map.values()).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
      }

      // groupBy === 'category'
      const catOrder = new Map<string, number>();
      settings.categories.forEach((c, idx) => catOrder.set(c.name.trim().toLowerCase(), idx));
      sourceTasks.forEach((t) => {
        const cat = (t.category || '').trim() || 'Umum';
        const catKey = cat.toLowerCase();
        const catColor = settings.categories.find(
          (c) => c.name.trim().toLowerCase() === catKey
        )?.color;
        const g = map.get(catKey) || {
          key: catKey,
          label: cat,
          color: catColor,
          order: catOrder.get(catKey) ?? 999,
          items: [],
        };
        g.items.push(t);
        map.set(catKey, g);
      });
      return Array.from(map.values()).sort((a, b) => {
        const oa = a.order ?? 999;
        const ob = b.order ?? 999;
        if (oa !== ob) return oa - ob;
        return a.label.localeCompare(b.label, 'id');
      });
    },
    [groupBy, settings.categories, currentDateKey, clockTick]
  );

  const allCategorySubSections = useMemo(() => {
    if (groupBy !== 'category_sub') return null;
    return groupItemsByCategoryAndSubcategory(filteredTasks, settings.categories);
  }, [filteredTasks, groupBy, settings.categories]);

  const allTaskSections = useMemo(() => {
    return buildGroupedTaskSections(filteredTasks);
  }, [filteredTasks, buildGroupedTaskSections]);

  // Pagination only applies when tasks are ungrouped OR effectively contain at most 1 group/subcategory.
  const shouldUsePagination = useMemo(() => {
    if (taskViewMode === 'kanban') return false;
    if (groupBy === 'none') return true;
    if (groupBy === 'category_sub') {
      return Boolean(
        allCategorySubSections &&
          allCategorySubSections.length === 1 &&
          allCategorySubSections[0].subgroups.length <= 1
      );
    }
    return Boolean(allTaskSections && allTaskSections.length <= 1);
  }, [taskViewMode, groupBy, allCategorySubSections, allTaskSections]);

  const effectiveTaskPageSize =
    taskPageSize === 0 ? Math.max(1, filteredTasks.length) : taskPageSize;
  const totalTaskPages = shouldUsePagination
    ? Math.max(1, Math.ceil(filteredTasks.length / effectiveTaskPageSize))
    : 1;
  const safeTaskPage = Math.min(taskPage, totalTaskPages);

  const scrollToTaskListTop = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const anchor = taskListTopAnchorRef.current;
      if (!anchor) {
        window.scrollTo({ top: 0, behavior });
        return;
      }
      const isDesktopMd = window.innerWidth >= 768;
      const topBarH = topHeaderRef.current
        ? Math.ceil(topHeaderRef.current.getBoundingClientRect().height) + 8
        : 64;
      const stickyControlHeight =
        isDesktopMd && settings.pinnedHeaders.tasks && tasksControlBarRef.current
          ? tasksControlBarRef.current.getBoundingClientRect().height + 12
          : 0;
      const topHeaderOffset = topBarH + stickyControlHeight;
      const targetY = Math.max(
        0,
        anchor.getBoundingClientRect().top + window.scrollY - topHeaderOffset
      );
      window.scrollTo({ top: targetY, behavior });
    },
    [settings.pinnedHeaders.tasks]
  );

  const handleTaskPageChange = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalTaskPages, nextPage));
      setTaskPage(clamped);
      window.requestAnimationFrame(() => {
        scrollToTaskListTop('smooth');
      });
    },
    [totalTaskPages, scrollToTaskListTop]
  );
  const pagedTasks = useMemo(
    () =>
      shouldUsePagination
        ? filteredTasks.slice(
            (safeTaskPage - 1) * effectiveTaskPageSize,
            safeTaskPage * effectiveTaskPageSize
          )
        : filteredTasks,
    [shouldUsePagination, filteredTasks, safeTaskPage, effectiveTaskPageSize]
  );

  const groupedCategorySubSections = useMemo(() => {
    if (groupBy !== 'category_sub') return null;
    return shouldUsePagination
      ? groupItemsByCategoryAndSubcategory(pagedTasks, settings.categories)
      : allCategorySubSections;
  }, [groupBy, shouldUsePagination, pagedTasks, settings.categories, allCategorySubSections]);

  const groupedTaskSections = useMemo(() => {
    if (groupBy === 'none' || groupBy === 'category_sub') return null;
    return shouldUsePagination ? buildGroupedTaskSections(pagedTasks) : allTaskSections;
  }, [groupBy, shouldUsePagination, pagedTasks, buildGroupedTaskSections, allTaskSections]);

  useEffect(() => {
    setExpandedGroupKey(null);
  }, [groupBy]);

  useLayoutEffect(() => {
    const pending = pendingExpandScrollRef.current;
    if (!pending) return;
    pendingExpandScrollRef.current = null;
    const containers = document.querySelectorAll('[data-group-container]');
    let targetEl: HTMLElement | null = null;
    containers.forEach((node) => {
      if (node.getAttribute('data-group-container') === pending.key) {
        targetEl = node as HTMLElement;
      }
    });
    if (!targetEl) return;
    const newTop = (targetEl as HTMLElement).getBoundingClientRect().top;
    if (pending.mode === 'expand') {
      const delta = newTop - pending.prevTop;
      if (Math.abs(delta) > 4) {
        window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
      }
    } else if (newTop < 80) {
      window.scrollBy({ top: newTop - 96, behavior: 'instant' as ScrollBehavior });
    }
  }, [expandedGroupKey]);

  const handleToggleGroupExpand = useCallback(
    (groupKey: string, triggerEl?: HTMLElement | null) => {
      const containerEl = triggerEl?.closest('[data-group-container]') as HTMLElement | null;
      const prevTop = containerEl ? containerEl.getBoundingClientRect().top : null;
      const isCollapsing = expandedGroupKey === groupKey;
      if (prevTop !== null) {
        pendingExpandScrollRef.current = {
          key: groupKey,
          prevTop,
          mode: isCollapsing ? 'collapse' : 'expand',
        };
      }
      setExpandedGroupKey(isCollapsing ? null : groupKey);
    },
    [expandedGroupKey]
  );

  const getGroupUrgencyCounts = useCallback((items: TaskItem[]) => {
    const nowMs = Date.now();
    const todayStr = toDateStr(new Date(nowMs));
    let overdueCount = 0;
    let overdueDeadlineCount = 0;
    let overdueReminderCount = 0;
    let todayCount = 0;
    for (const t of items) {
      if (t.status !== 'active') continue;
      const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
      const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
      const overdueKind = getTaskOverdueKind(t, nowMs, todayStr);
      if (overdueKind) {
        overdueCount += 1;
        if (overdueKind === 'deadline') overdueDeadlineCount += 1;
        else overdueReminderCount += 1;
      } else if (
        (hasDl && t.dueDate === todayStr) ||
        (hasRem && t.reminderDate === todayStr)
      ) {
        todayCount += 1;
      }
    }
    return { overdueCount, overdueDeadlineCount, overdueReminderCount, todayCount };
  }, [currentDateKey, clockTick]);

  const activeFilterCount =
    (filterStatus !== 'active' ? 1 : 0) +
    (filterPriority !== 'all' ? 1 : 0) +
    (filterCategory !== 'all' ? 1 : 0) +
    (filterSubcategory !== 'all' ? 1 : 0) +
    (filterTag !== 'all' ? 1 : 0) +
    (filterNeedsDetails ? 1 : 0) +
    (recPeriodFilter !== 'all' || recCustomOnly ? 1 : 0) +
    (groupBy !== 'category_sub' ? 1 : 0) +
    (sortBy !== 'dueAsc' ? 1 : 0);

  const resetFilters = () => {
    setSearchQuery('');
    setFilterStatus('active');
    setFilterPriority('all');
    setFilterCategory('all');
    setFilterSubcategory('all');
    setFilterTag('all');
    setGroupBy('category_sub');
    setFilterNeedsDetails(false);
    setSortBy('dueAsc');
    setRecPeriodFilter('all');
    setRecCustomOnly(false);
    setTaskPage(1);
    showToast('Filter & Tampilan Direset', '', 'info');
  };

  const currentActiveFiltersSnapshot: ActiveFilterPresetSnapshot = useMemo(
    () => ({
      category: filterCategory,
      subcategory: filterSubcategory,
      status: filterStatus,
      priority: filterPriority,
      tag: filterTag,
      period: recPeriodFilter,
      needsDetails: filterNeedsDetails,
      sortBy,
      groupBy,
      viewMode: taskViewMode,
    }),
    [
      filterCategory,
      filterSubcategory,
      filterStatus,
      filterPriority,
      filterTag,
      recPeriodFilter,
      filterNeedsDetails,
      sortBy,
      groupBy,
      taskViewMode,
    ]
  );

  const isQuickFilterActive = useCallback(
    (item: QuickCategoryFilterItem) => {
      // Category check
      if (item.category && item.category !== 'all') {
        if (filterCategory.toLowerCase() !== item.category.toLowerCase()) return false;
      } else if (item.category === 'all') {
        if (filterCategory !== 'all') return false;
      }

      // Subcategory check
      if (item.subcategory && item.subcategory !== 'all') {
        if (filterSubcategory.toLowerCase() !== item.subcategory.toLowerCase()) return false;
      } else if (item.subcategory === 'all') {
        if (filterSubcategory !== 'all') return false;
      }

      // Status check
      if (item.status && item.status !== 'all') {
        if (filterStatus !== item.status) return false;
      } else if (item.status === 'all') {
        if (filterStatus !== 'all') return false;
      }

      // Priority check
      if (item.priority && item.priority !== 'all') {
        if (filterPriority !== item.priority) return false;
      } else if (item.priority === 'all') {
        if (filterPriority !== 'all') return false;
      }

      // Hashtag / Tag check
      if (item.tag && item.tag !== 'all') {
        if (filterTag.toLowerCase() !== item.tag.toLowerCase()) return false;
      } else if (item.tag === 'all') {
        if (filterTag !== 'all') return false;
      }

      // Recurrence Period check
      if (item.period && item.period !== 'all') {
        if (recPeriodFilter !== item.period) return false;
      } else if (item.period === 'all') {
        if (recPeriodFilter !== 'all' || recCustomOnly) return false;
      }

      // NeedsDetails (Input Cepat / Inbox) check
      if (item.needsDetails !== undefined) {
        if (filterNeedsDetails !== item.needsDetails) return false;
      }

      // SortBy check
      if (item.sortBy) {
        if (sortBy !== item.sortBy) return false;
      }

      // GroupBy check
      if (item.groupBy) {
        if (groupBy !== item.groupBy) return false;
      }

      // ViewMode check
      if (item.viewMode) {
        if (taskViewMode !== item.viewMode) return false;
      }

      return true;
    },
    [
      filterCategory,
      filterSubcategory,
      filterStatus,
      filterPriority,
      filterTag,
      recPeriodFilter,
      recCustomOnly,
      filterNeedsDetails,
      sortBy,
      groupBy,
      taskViewMode,
    ]
  );

  const handleApplyQuickFilter = useCallback(
    (item: QuickCategoryFilterItem) => {
      const active = isQuickFilterActive(item);
      if (active) {
        // Toggle OFF: revert all filters to clean default baseline
        setFilterCategory('all');
        setFilterSubcategory('all');
        setFilterStatus('active');
        setFilterPriority('all');
        setFilterTag('all');
        setRecPeriodFilter('all');
        setRecCustomOnly(false);
        setFilterNeedsDetails(false);
        setSortBy('dueAsc');
        setGroupBy('category_sub');
      } else {
        // Toggle ON: apply defined preset parameters
        if (item.category !== undefined) {
          setFilterCategory(item.category);
        } else {
          setFilterCategory('all');
        }

        if (item.subcategory !== undefined) {
          setFilterSubcategory(item.subcategory);
        } else {
          setFilterSubcategory('all');
        }

        if (item.status !== undefined) {
          setFilterStatus(item.status);
        } else {
          setFilterStatus('active');
        }

        if (item.priority !== undefined) {
          setFilterPriority(item.priority);
        } else {
          setFilterPriority('all');
        }

        if (item.tag !== undefined) {
          setFilterTag(item.tag);
        } else {
          setFilterTag('all');
        }

        if (item.period !== undefined) {
          setRecPeriodFilter(item.period);
          setRecCustomOnly(false);
        } else {
          setRecPeriodFilter('all');
          setRecCustomOnly(false);
        }

        if (item.needsDetails !== undefined) {
          setFilterNeedsDetails(item.needsDetails);
        } else {
          setFilterNeedsDetails(false);
        }

        if (item.sortBy) {
          setSortBy(item.sortBy);
        }

        if (item.groupBy) {
          setGroupBy(item.groupBy);
        }

        if (item.viewMode) {
          setTaskViewMode(item.viewMode);
        }
      }
      setTaskPage(1);
    },
    [isQuickFilterActive]
  );

  const getExportTasks = (scope: ExportScope) => {
    if (scope === 'active_only') return tasks.filter((t) => t.status === 'active');
    if (scope === 'filtered') return filteredTasks;
    if (scope === 'all_with_history') return tasks;
    return [];
  };

  const editingTask = editingTaskId
    ? tasks.find((t) => t.id === editingTaskId) || null
    : null;

  const handleQuickCreateCategory = (name: string, color = '#4f46e5'): boolean => {
    const cleanName = name.trim().slice(0, MAX_CATEGORY_LEN);
    if (!cleanName) return false;
    if (settings.categories.length >= MAX_CATEGORIES) {
      showToast('Batas Kategori Tercapai', `Maksimal ${MAX_CATEGORIES} kategori.`, 'warning');
      return false;
    }
    if (settings.categories.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
      return false;
    }
    handleUpdateSettings({
      categories: [
        ...settings.categories,
        { id: uid('cat'), name: cleanName, color, subcategories: [], tags: [] },
      ],
    });
    addLog('Kategori', `Tambah "${cleanName}"`);
    showToast('Kategori ditambahkan', cleanName, 'success');
    return true;
  };

  const handleQuickCreateSubcategory = (categoryName: string, subName: string): boolean => {
    const cleanSub = subName.trim().slice(0, MAX_CATEGORY_LEN);
    if (!cleanSub) return false;
    const cat = settings.categories.find(
      (c) => c.name.toLowerCase() === categoryName.toLowerCase()
    );
    if (!cat) return false;
    if ((cat.subcategories || []).some((s) => s.toLowerCase() === cleanSub.toLowerCase())) {
      return false;
    }
    handleUpdateSettings({
      categories: settings.categories.map((c) =>
        c.id === cat.id
          ? {
              ...c,
              subcategories: sortSubcategoriesAlpha(
                Array.from(new Set([...(c.subcategories || []), cleanSub]))
              ).slice(0, 50),
            }
          : c
      ),
    });
    addLog('Subkategori', `Tambah "${cleanSub}" di ${cat.name}`);
    showToast('Subkategori ditambahkan', `${cat.name} / ${cleanSub}`, 'success');
    return true;
  };

  const { handleRootTouchStart, handleRootTouchMove, handleRootTouchEnd } = useEdgeDrawerSwipe({
    sidebarOpen,
    setSidebarOpen,
    overlayStackRef,
  });

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt="TaskFlow Pro"
            className="w-16 h-16 rounded-2xl shadow-lg animate-pulse"
          />
          <span className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            TaskFlow Pro
          </span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Menyiapkan ruang kerja...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors tf-app-reveal"
      onTouchStart={handleRootTouchStart}
      onTouchMove={handleRootTouchMove}
      onTouchEnd={handleRootTouchEnd}
      onTouchCancel={handleRootTouchEnd}
    >
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[256px_1fr] min-h-screen">
        {/* Sidebar */}
        <aside
          data-active-sidebar={sidebarOpen ? 'true' : undefined}
          className={`fixed lg:sticky top-0 left-0 z-[45] lg:z-20 h-screen w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 px-3 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex flex-col gap-2 overflow-y-auto transition-transform duration-200 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Brand */}
          <button
            type="button"
            onClick={() => {
              setCurrentView('tasks');
              setSidebarOpen(false);
            }}
            className="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors text-left cursor-pointer shrink-0"
          >
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="TaskFlow Pro"
              className="w-9 h-9 rounded-xl shrink-0 shadow-xs"
            />
            <div className="min-w-0">
              <div className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                TaskFlow Pro
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-tight truncate">
                Smart Reminder &amp; Sync · v{installedAppVersion}
              </div>
            </div>
          </button>

          {/* Navigation */}
          <nav className="space-y-0.5 shrink-0">
            <div className="px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Menu Utama
            </div>
            {[
              {
                id: 'myday' as AppView,
                label: 'Fokus Hari Ini',
                icon: <Sun className="w-[18px] h-[18px]" />,
                count: stats.todayFocus,
              },
              {
                id: 'tasks' as AppView,
                label: 'Daftar Tugas',
                icon: <ClipboardList className="w-[18px] h-[18px]" />,
                count: stats.active,
              },
              {
                id: 'calendar' as AppView,
                label: 'Kalender Jadwal',
                icon: <CalendarIcon className="w-[18px] h-[18px]" />,
                count: stats.monthTasks,
              },
              {
                id: 'history' as AppView,
                label: 'Riwayat & Analitik',
                icon: <History className="w-[18px] h-[18px]" />,
                count: stats.completed,
              },
              {
                id: 'settings' as AppView,
                label: 'Pengaturan',
                icon: <Settings className="w-[18px] h-[18px]" />,
              },
            ].map((item) => {
              const active = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'myday') setMyDayFocusScope('all');
                    setCurrentView(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-md leading-none ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Workspace Quick Tools */}
          <div className="space-y-0.5 shrink-0">
            <div className="px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Alat Produktivitas
            </div>
            <button
              type="button"
              onClick={() => {
                setHashtagProgressOpen(true);
                setSidebarOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 cursor-pointer whitespace-nowrap"
            >
              <span className="flex items-center gap-2.5">
                <Hash className="w-[18px] h-[18px] text-emerald-600 dark:text-emerald-400" />
                <span>Progress #Hashtag</span>
              </span>
              <span className="text-xs font-bold tabular-nums text-slate-400">
                {knownTags.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDigestModalOpen(true);
                setSidebarOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 cursor-pointer whitespace-nowrap"
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="w-[18px] h-[18px] text-indigo-600 dark:text-indigo-400" />
                <span>Ringkasan Harian</span>
              </span>
              {stats.overdue > 0 && (
                <span className="text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 leading-none">
                  {stats.overdue}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setTrashModalOpen(true);
                setSidebarOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13.5px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 cursor-pointer whitespace-nowrap"
            >
              <span className="flex items-center gap-2.5">
                <Trash2 className="w-[18px] h-[18px] text-rose-500" />
                <span>Tempat Sampah</span>
              </span>
              {trashedTasks.length > 0 && (
                <span className="text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 leading-none">
                  {trashedTasks.length}
                </span>
              )}
            </button>
          </div>

          {/* Backup Mini Info */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 space-y-0.5 text-xs shrink-0">
            <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Backup Internal
              </span>
              <span className="tabular-nums text-slate-500 dark:text-slate-400 text-[11px]">
                {internalBackups.length}/{MAX_INTERNAL_BACKUPS}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              {settings.autoSnapshotEnabled
                ? `Snapshot: ${
                    (settings.autoSnapshotIntervalMinutes || 1440) >= 1440
                      ? `${Math.round((settings.autoSnapshotIntervalMinutes || 1440) / 1440)}h`
                      : (settings.autoSnapshotIntervalMinutes || 1440) >= 60
                      ? `${Math.round((settings.autoSnapshotIntervalMinutes || 1440) / 60)}j`
                      : `${settings.autoSnapshotIntervalMinutes}m`
                  }`
                : 'Snapshot: Off'}{' '}
              ·{' '}
              {settings.autoBackupEnabled
                ? `File: ${settings.autoBackupIntervalMinutes}m`
                : 'File: Off'}
            </div>
          </div>

          {/* Cloud & Calendar Status Card */}
          <div className="mt-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-2.5 space-y-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              {cloudStatus === 'synced' ? (
                <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : cloudStatus === 'syncing' ? (
                <RefreshCw className="w-4 h-4 text-sky-600 dark:text-sky-400 animate-spin shrink-0" />
              ) : (
                <CloudOff className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className="truncate">
                {user
                  ? cloudStatus === 'syncing'
                    ? 'Menyinkronkan...'
                    : cloudStatus === 'error'
                    ? 'Gangguan Sync'
                    : `Cloud: ${user.email?.split('@')[0] || 'Aktif'}`
                  : 'Mode Lokal'}
              </span>
            </div>

            {user ? (
              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {calendarAccessToken
                    ? 'Google Calendar: Terhubung'
                    : 'Calendar: Klik hubungkan ulang'}
                </div>
                <div className="flex gap-1.5">
                  {!calendarAccessToken && (
                    <button
                      type="button"
                      onClick={handleConnectGoogleCalendar}
                      disabled={isSigningIn}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Hubungkan GCal
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentView('settings');
                      setSettingsTab('sync');
                      setSidebarOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Kelola
                  </button>
                </div>
              </div>
            ) : (
              <GoogleSignInButton
                compact
                label="Sign in with Google"
                onClick={handleGoogleSignIn}
                disabled={isSigningIn}
              />
            )}
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex flex-col min-w-0">
          {/* Top Bar */}
          <header
            ref={topHeaderRef}
            className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 pt-[env(safe-area-inset-top)] min-h-[calc(3.5rem+env(safe-area-inset-top))] flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Buka menu"
                className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              >
                <Menu className="w-4.5 h-4.5" />
              </button>

              {/* Brand label on mobile so header stays airy */}
              <div className="sm:hidden flex items-center gap-2 min-w-0">
                <img
                  src={`${import.meta.env.BASE_URL}icon.svg`}
                  alt="TaskFlow Pro"
                  className="w-7 h-7 rounded-lg shrink-0 shadow-xs"
                />
                <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
                  TaskFlow Pro
                </span>
              </div>

              {/* Desktop / Tablet inline search */}
              <div className="hidden sm:block relative flex-1 max-w-md min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setTaskPage(1);
                  }}
                  placeholder="Cari tugas, #tag, kategori..."
                  className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setTaskPage(1);
                    }}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:block">
                <PWAInstallButton variant="topbar" />
              </div>

              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                title="Command Palette (Ctrl+K / Cmd+K)"
                aria-label="Command Palette"
                className="hidden md:inline-flex p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[40px] min-w-[40px] items-center justify-center"
              >
                <Command className="w-4 h-4 text-indigo-500" />
              </button>

              <button
                type="button"
                onClick={() => setDigestModalOpen(true)}
                title="Ringkasan Harian & Smart Reschedule"
                aria-label="Ringkasan Harian"
                className="hidden sm:inline-flex p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer min-h-[40px] min-w-[40px] items-center justify-center"
              >
                <Sparkles className="w-4 h-4" />
              </button>

              {/* Quick-Add Incomplete Inbox Button + Badge */}
              <button
                type="button"
                onClick={() => {
                  if (currentView === 'myday') {
                    setFilterNeedsDetails((v) => !v);
                  } else if (currentView === 'tasks') {
                    setFilterNeedsDetails((v) => {
                      const next = !v;
                      if (next) setFilterStatus('active');
                      return next;
                    });
                    setTaskPage(1);
                  } else {
                    setCurrentView('tasks');
                    setFilterStatus('active');
                    setFilterNeedsDetails(true);
                    setTaskPage(1);
                  }
                }}
                title={
                  stats.inboxCount > 0
                    ? `Inbox Input Cepat: ${stats.inboxCount} tugas belum dilengkapi`
                    : 'Inbox Input Cepat (Semua sudah lengkap)'
                }
                aria-label="Inbox Input Cepat"
                aria-pressed={filterNeedsDetails && (currentView === 'tasks' || currentView === 'myday')}
                className={`relative p-2 rounded-lg border transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center ${
                  filterNeedsDetails && (currentView === 'tasks' || currentView === 'myday')
                    ? 'bg-amber-600 border-amber-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Inbox className="w-4 h-4" />
                {stats.inboxCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                    {stats.inboxCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setInAppNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                  setNotifModalOpen(true);
                }}
                aria-label="Pusat Notifikasi"
                title={
                  activeSnoozes.length > 0
                    ? `Pusat Notifikasi (${activeSnoozes.length} alarm tunda aktif)`
                    : 'Pusat Notifikasi'
                }
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 ? (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadNotifCount}
                  </span>
                ) : activeSnoozes.length > 0 ? (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {activeSnoozes.length}
                  </span>
                ) : null}
              </button>

              {(((isCapacitorNativeRuntime() || isTauriDesktopRuntime()) &&
                availableApkUpdate?.hasUpdate &&
                (!isTauriDesktopRuntime() ||
                  dismissedWebVersion !== availableApkUpdate.latestVersion)) ||
                (!isCapacitorNativeRuntime() &&
                  !isTauriDesktopRuntime() &&
                  (webSwUpdateAvailable ||
                    (availableApkUpdate?.hasUpdate &&
                      dismissedWebVersion !== availableApkUpdate.latestVersion)))) && (
                <button
                  type="button"
                  onClick={() => setApkUpdateModalOpen(true)}
                  title={
                    isCapacitorNativeRuntime()
                      ? `Update APK v${availableApkUpdate?.latestVersion} tersedia`
                      : isTauriDesktopRuntime()
                      ? `Update Desktop v${availableApkUpdate?.latestVersion} tersedia`
                      : availableApkUpdate?.latestVersion
                      ? `Update Web v${availableApkUpdate.latestVersion} tersedia — klik untuk memilih perbarui atau abaikan`
                      : 'Update Web tersedia — klik untuk memilih perbarui atau abaikan'
                  }
                  aria-label={
                    isCapacitorNativeRuntime()
                      ? `Update APK v${availableApkUpdate?.latestVersion} tersedia`
                      : isTauriDesktopRuntime()
                      ? `Update Desktop v${availableApkUpdate?.latestVersion} tersedia`
                      : availableApkUpdate?.latestVersion
                      ? `Update Web v${availableApkUpdate.latestVersion} tersedia`
                      : 'Update Web tersedia'
                  }
                  className="relative inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-bold cursor-pointer min-h-[40px]"
                >
                  {isCapacitorNativeRuntime() || isTauriDesktopRuntime() ? (
                    <Download className="w-4 h-4 shrink-0" />
                  ) : (
                    <Sparkles className="w-4 h-4 shrink-0" />
                  )}
                  <span className="hidden md:inline tabular-nums">
                    {isCapacitorNativeRuntime() || isTauriDesktopRuntime()
                      ? `v${availableApkUpdate?.latestVersion}`
                      : `Update${availableApkUpdate?.latestVersion ? ` v${availableApkUpdate.latestVersion}` : ''}`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Ganti mode gelap atau terang"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                {settings.theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-700" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setTemplateModalOpen(true)}
                title="Template Tugas & Checklist"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                <BookMarked className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden md:inline">Template</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingTaskId(null);
                  setPrefillDate(null);
                  setTaskPrefillDraft(null);
                  setTaskModalOpen(true);
                }}
                aria-label="Tambah Tugas Baru"
                title="Tambah Tugas Baru"
                className="inline-flex items-center justify-center gap-1.5 w-10 h-10 sm:w-auto sm:h-auto sm:px-4 sm:py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                <Plus className="w-4.5 h-4.5 sm:w-4 sm:h-4" />
                <span className="hidden sm:inline">Tugas Baru</span>
              </button>
            </div>
          </header>

          {/* Content Container */}
          <main className="p-3 pb-[calc(8.25rem+env(safe-area-inset-bottom))] sm:p-5 sm:pb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:pb-6 max-w-[1400px] w-full mx-auto space-y-3 sm:space-y-4">
            {/* Mobile Full-Width Search Input (scrolls cleanly with content) */}
            <div className="sm:hidden relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setTaskPage(1);
                }}
                placeholder="Cari tugas, #tag, atau kategori..."
                className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 shadow-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setTaskPage(1);
                  }}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Auth Disconnect Banner (visible even when sidebar is closed) */}
            {!user && authDisconnectedBanner && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/45 px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start sm:items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-200 min-w-0 flex-1">
                  <CloudOff className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
                  <span className="leading-snug">
                    Sesi login Google
                    {authDisconnectedBanner.lastEmail ? ` (${authDisconnectedBanner.lastEmail})` : ''}{' '}
                    terputus. Perubahan baru disimpan lokal — login ulang agar tetap sinkron.
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={isSigningIn}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    {isSigningIn ? 'Masuk...' : 'Login Ulang'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthDisconnectedBanner(null)}
                    aria-label="Tutup peringatan sesi terputus"
                    className="p-1.5 rounded-lg text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Cloud Sync Issue / Pending Local Merge Banner */}
            {user && (cloudStatus === 'error' || pendingMigrationCount > 0) && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start sm:items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200 min-w-0 flex-1">
                  <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                  <span className="leading-snug">
                    {pendingMigrationCount > 0
                      ? `${pendingMigrationCount} data lokal belum terunggah ke cloud (aman di perangkat ini, tidak akan tertimpa).`
                      : 'Sedang tidak sinkron dengan cloud. Perubahan tersimpan lokal hingga koneksi pulih.'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isRetryingSync}
                  onClick={async () => {
                    if (!user) return;
                    setIsRetryingSync(true);
                    setCloudStatus('syncing');
                    try {
                      await refreshFirestoreConnection();
                      await flushPendingCloudWrites(2000);
                      const ok = await runPendingMigrationRetry(user.uid, { quietIfEmpty: false });
                      if (ok) {
                        const pulled = await pullUserCloudSnapshotFromServer(user.uid, 8500);
                        applyPulledCloudSnapshot(user.uid, pulled);
                        setCloudStatus('synced');
                        showToast('Sinkronisasi Pulih', 'Semua data lokal & cloud sudah sinkron.', 'success');
                      } else {
                        setCloudStatus('error');
                      }
                    } catch (err) {
                      setCloudStatus('error');
                      showToast(
                        'Sinkronisasi Masih Gagal',
                        err instanceof Error ? err.message : 'Periksa koneksi internet Anda.',
                        'warning'
                      );
                    } finally {
                      setIsRetryingSync(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                  {isRetryingSync ? 'Menyinkron...' : 'Sinkron Ulang'}
                </button>
              </div>
            )}

            {/* Urgent Push Notification Banner */}
            {urgentUnreadCount > 0 && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-800 dark:text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>
                    Ada {urgentUnreadCount} pengingat tugas mendesak yang memerlukan perhatian segera.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInAppNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                    setNotifModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Lihat Pengingat
                </button>
              </div>
            )}

            {/* View-Adaptive Summary Cards */}
            {currentView === 'myday' && (
              <section className="grid grid-cols-2 gap-2.5 sm:gap-3 items-stretch">
                <button
                  type="button"
                  onClick={() =>
                    setMyDayFocusScope((cur) => (cur === 'today' ? 'all' : 'today'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    myDayFocusScope === 'today'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight">
                      Aktif Hari Ini
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums leading-none">
                      {stats.todayActiveCount}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMyDayFocusScope((cur) => (cur === 'overdue' ? 'all' : 'overdue'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    myDayFocusScope === 'overdue'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Terlambat/Terlewat
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-1 flex-wrap">
                      <span className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums leading-none">
                        {stats.overdue}
                      </span>
                      {stats.overdue > 0 && (
                        <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums leading-none whitespace-nowrap">
                          {formatOverdueBreakdown(
                            stats.overdueDeadlineCount,
                            stats.overdueReminderCount
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>
              </section>
            )}

            {currentView === 'tasks' && (
              <section className="grid grid-cols-4 gap-1.5 sm:gap-3 items-stretch">
                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('active');
                    setFilterNeedsDetails(false);
                    setTaskPage(1);
                  }}
                  className={`rounded-xl border p-2 sm:p-3.5 flex items-center justify-between gap-1 sm:gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full min-w-0 ${
                    filterStatus === 'active' && !filterNeedsDetails
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div className="min-w-0 w-full">
                    <div className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      <span className="sm:hidden">Aktif</span>
                      <span className="hidden sm:inline">Tugas Aktif</span>
                    </div>
                    <div className="text-base sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 sm:mt-1 tabular-nums leading-none">
                      {stats.active}
                    </div>
                  </div>
                  <div className="hidden sm:flex w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 items-center justify-center shrink-0">
                    <ClipboardList className="w-4.5 h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('overdue');
                    setFilterNeedsDetails(false);
                    setTaskPage(1);
                  }}
                  className={`rounded-xl border p-2 sm:p-3.5 flex items-center justify-between gap-1 sm:gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full min-w-0 ${
                    filterStatus === 'overdue'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div className="min-w-0 w-full">
                    <div className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      <span className="sm:hidden">Telat/Lewat</span>
                      <span className="hidden sm:inline">Terlambat/Terlewat</span>
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-0.5 sm:mt-1 flex-wrap">
                      <span className="text-base sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums leading-none">
                        {stats.overdue}
                      </span>
                      {stats.overdue > 0 && (
                        <span className="hidden sm:inline text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums leading-none whitespace-nowrap">
                          {formatOverdueBreakdown(
                            stats.overdueDeadlineCount,
                            stats.overdueReminderCount
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="hidden sm:flex w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 items-center justify-center shrink-0">
                    <AlertTriangle className="w-4.5 h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('upcoming');
                    setFilterNeedsDetails(false);
                    setTaskPage(1);
                  }}
                  className={`rounded-xl border p-2 sm:p-3.5 flex items-center justify-between gap-1 sm:gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full min-w-0 ${
                    filterStatus === 'upcoming'
                      ? 'border-amber-500 ring-2 ring-amber-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-amber-400'
                  }`}
                >
                  <div className="min-w-0 w-full">
                    <div className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      <span className="sm:hidden">7 Hari</span>
                      <span className="hidden sm:inline">7 Hari Kedepan</span>
                    </div>
                    <div className="text-base sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 sm:mt-1 tabular-nums leading-none">
                      {stats.upcoming}
                    </div>
                  </div>
                  <div className="hidden sm:flex w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 items-center justify-center shrink-0">
                    <Clock className="w-4.5 h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentView('history')}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 p-2 sm:p-3.5 flex items-center justify-between gap-1 sm:gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full min-w-0"
                >
                  <div className="min-w-0 w-full">
                    <div className="text-[10px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      <span className="sm:hidden">Selesai</span>
                      <span className="hidden sm:inline">Total Selesai</span>
                    </div>
                    <div className="text-base sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 sm:mt-1 tabular-nums leading-none">
                      {stats.completed}
                    </div>
                  </div>
                  <div className="hidden sm:flex w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4.5 h-4.5" />
                  </div>
                </button>
              </section>
            )}

            {currentView === 'calendar' && (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 items-stretch">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarCardFilter((cur) => (cur === 'active' ? 'none' : 'active'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    calendarCardFilter === 'active'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Tugas Aktif
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums leading-none">
                      {stats.calActive}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCalendarCardFilter((cur) => (cur === 'overdue' ? 'none' : 'overdue'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    calendarCardFilter === 'overdue'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Terlambat/Terlewat
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-1 flex-wrap">
                      <span className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums leading-none">
                        {stats.calOverdue}
                      </span>
                      {stats.calOverdue > 0 && (
                        <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums leading-none whitespace-nowrap">
                          {formatOverdueBreakdown(
                            stats.calOverdueDeadlineCount,
                            stats.calOverdueReminderCount
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCalendarCardFilter((cur) => (cur === 'upcoming' ? 'none' : 'upcoming'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    calendarCardFilter === 'upcoming'
                      ? 'border-amber-500 ring-2 ring-amber-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-amber-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      7 Hari Kedepan
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1 tabular-nums leading-none">
                      {stats.calUpcoming}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setCalendarCardFilter((cur) => (cur === 'completed' ? 'none' : 'completed'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    calendarCardFilter === 'completed'
                      ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Total Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums leading-none">
                      {stats.calCompleted}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>
              </section>
            )}

            {currentView === 'history' && (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 items-stretch">
                <button
                  type="button"
                  onClick={() =>
                    setHistoryCardFilter((cur) => (cur === 'ontime' ? 'all' : 'ontime'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    historyCardFilter === 'ontime'
                      ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Tepat Waktu
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums leading-none">
                      {stats.historyOnTime}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setHistoryCardFilter((cur) => (cur === 'late' ? 'all' : 'late'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    historyCardFilter === 'late'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Terlambat Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1 tabular-nums leading-none">
                      {stats.historyLate}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setHistoryCardFilter((cur) => (cur === 'last7' ? 'all' : 'last7'))
                  }
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    historyCardFilter === 'last7'
                      ? 'border-amber-500 ring-2 ring-amber-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-amber-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      7 Hari Terakhir
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1 tabular-nums leading-none">
                      {stats.historyLast7}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setHistoryCardFilter('all')}
                  className={`rounded-xl border p-3 sm:p-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 h-full ${
                    historyCardFilter === 'all'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate">
                      Total Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums leading-none">
                      {stats.completed}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>
              </section>
            )}

            {/* VIEW 0: MY DAY / FOKUS HARI INI */}
            {currentView === 'myday' && (
              <MyDayView
                tasks={tasks}
                completedHistory={completedHistory}
                categories={settings.categories}
                knownTags={knownTags}
                todayKey={currentDateKey}
                templates={settings.notificationTemplates}
                quickPresets={settings.quickAddPresets}
                defaultTimeConfig={quickAddDefaultTimeConfig}
                showQuickInbox={filterNeedsDetails}
                pinned={Boolean(settings.pinnedHeaders.myday)}
                focusScope={myDayFocusScope}
                onResetFocusScope={() => setMyDayFocusScope('all')}
                onTogglePin={() => toggleViewPin('myday')}
                density={myDayDensity}
                onToggleDensity={() => setMyDayDensity((d) => (d === 'normal' ? 'compact' : 'normal'))}
                onQuickCreate={handleQuickCreate}
                onOpenFullModal={handleOpenFullModalFromQuick}
                onOpenPresetModal={() => setPresetModalOpen(true)}
                registerInlineCancel={registerInlineCancel}
                onToggleComplete={handleToggleTaskComplete}
                onEditTask={(id) => {
                  setEditingTaskId(id);
                  setPrefillDate(null);
                  setTaskPrefillDraft(null);
                  setTaskModalOpen(true);
                }}
                onMoveToTomorrow={handleMoveToTomorrow}
                onMarkDetailsReady={handleMarkDetailsReady}
                onReorderCategories={(nextCats) => handleUpdateSettings({ categories: nextCats })}
              />
            )}

            {/* VIEW 1: TASK LIST */}
            {currentView === 'tasks' && (
              <section className="space-y-3">
                {/* Collapsible Inline Quick Add Bar */}
                {settings.tasksCollapseQuickAdd ? (
                  <button
                    type="button"
                    onClick={() => handleUpdateSettings({ tasksCollapseQuickAdd: false })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-indigo-400 cursor-pointer shadow-xs transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>Ketik Cepat (Terlipat) — Ketuk untuk membuka</span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <button
                        type="button"
                        onClick={() => handleUpdateSettings({ tasksCollapseQuickAdd: true })}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Lipat Ketik Cepat</span>
                      </button>
                    </div>
                    <QuickAddBar
                      variant="inline"
                      defaultDatePreset="none"
                      categories={settings.categories}
                      knownTags={knownTags}
                      quickPresets={settings.quickAddPresets}
                      defaultTimeConfig={quickAddDefaultTimeConfig}
                      onQuickCreate={handleQuickCreate}
                      onOpenFullModal={handleOpenFullModalFromQuick}
                      onOpenPresetModal={() => setPresetModalOpen(true)}
                      registerInlineCancel={registerInlineCancel}
                    />
                  </div>
                )}

                {/* Unified Collapsible Filter & Controls Container */}
                {(() => {
                  const isToolbarCollapsed = Boolean(settings.tasksCollapseControls);
                  const customQuickPresets = (settings.quickCategoryFilters || [])
                    .filter((q) => q.enabled)
                    .sort((a, b) => a.order - b.order);
                  const anyPresetActive = customQuickPresets.some((p) => isQuickFilterActive(p));
                  const filterOnlyCount =
                    (filterStatus !== 'active' ? 1 : 0) +
                    (filterPriority !== 'all' ? 1 : 0) +
                    (filterCategory !== 'all' ? 1 : 0) +
                    (filterSubcategory !== 'all' ? 1 : 0) +
                    (filterTag !== 'all' ? 1 : 0);
                  const groupSortChangedCount =
                    (groupBy !== 'category_sub' ? 1 : 0) + (sortBy !== 'dueAsc' ? 1 : 0);

                  return (
                    <div
                      ref={tasksControlBarRef}
                      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
                        isToolbarCollapsed ? 'px-3.5 py-2.5' : 'p-3.5 sm:p-4 space-y-3'
                      } ${
                        settings.pinnedHeaders.tasks
                          ? 'md:sticky md:top-[var(--tf-topbar-h,56px)] z-20 shadow-md'
                          : 'shadow-xs'
                      }`}
                    >
                      {/* Row 1: Summary, Controls (when expanded) & Single Corner Collapse Arrow */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 dark:text-white leading-tight">
                            Daftar Tugas
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                            {filteredTasks.length} tugas
                          </span>
                          {isToolbarCollapsed && activeFilterCount > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                              {activeFilterCount} filter aktif
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-end gap-1.5 flex-wrap shrink-0">
                          {!isToolbarCollapsed && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setBulkSelectMode((v) => {
                                    if (v) setSelectedTaskIds([]);
                                    return !v;
                                  });
                                }}
                                title="Mode Pilih Banyak (Aksi Massal)"
                                className={`inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                  bulkSelectMode || selectedTaskIds.length > 0
                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                                }`}
                              >
                                <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden sm:inline">Pilih</span>
                                {selectedTaskIds.length > 0 && (
                                  <span className="tabular-nums">({selectedTaskIds.length})</span>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setTaskDensity((d) => (d === 'normal' ? 'compact' : 'normal'))
                                }
                                title={
                                  taskDensity === 'compact'
                                    ? 'Mode Padat Aktif (Klik untuk Normal)'
                                    : 'Ganti ke Mode Padat (Compact)'
                                }
                                className={`inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                  taskDensity === 'compact'
                                    ? 'bg-sky-600 border-sky-600 text-white'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400'
                                }`}
                              >
                                <Rows3 className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden md:inline">
                                  {taskDensity === 'compact' ? 'Padat' : 'Normal'}
                                </span>
                              </button>

                              <div className="hidden md:inline-flex items-stretch h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
                                <button
                                  type="button"
                                  onClick={() => setTaskViewMode('list')}
                                  title="Tampilan Daftar"
                                  className={`inline-flex items-center justify-center gap-1.5 h-full px-2.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                                    taskViewMode === 'list'
                                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  <LayoutList className="w-3.5 h-3.5 shrink-0" />
                                  <span>Daftar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTaskViewMode('kanban')}
                                  title="Papan Kanban (Drag & Drop)"
                                  className={`inline-flex items-center justify-center gap-1.5 h-full px-2.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                                    taskViewMode === 'kanban'
                                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                                      : 'text-slate-600 dark:text-slate-400'
                                  }`}
                                >
                                  <Columns3 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Kanban</span>
                                </button>
                              </div>

                              {taskViewMode === 'kanban' && (
                                <select
                                  value={kanbanMode}
                                  onChange={(e) => setKanbanMode(e.target.value as KanbanGroupMode)}
                                  aria-label="Kolom Kanban"
                                  className="hidden md:block h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                                >
                                  <option value="schedule">Kolom: Jadwal</option>
                                  <option value="priority">Kolom: Prioritas</option>
                                </select>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  const anyOpen = filterSectionOpen || groupSortSectionOpen;
                                  setFilterSectionOpen(!anyOpen);
                                  setGroupSortSectionOpen(!anyOpen);
                                }}
                                className={`sm:hidden inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                  filterSectionOpen || groupSortSectionOpen || activeFilterCount > 0
                                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                                <span>Filter</span>
                                {activeFilterCount > 0 && (
                                  <span className="tabular-nums">({activeFilterCount})</span>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={resetFilters}
                                title="Reset semua filter, pengelompokan, dan urutan"
                                className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 cursor-pointer transition-colors"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden sm:inline">Reset</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleViewPin('tasks')}
                                title={
                                  settings.pinnedHeaders.tasks ? 'Lepas sematan header' : 'Sematkan header'
                                }
                                className={`hidden md:inline-flex h-8 w-8 rounded-lg border cursor-pointer transition-colors items-center justify-center shrink-0 ${
                                  settings.pinnedHeaders.tasks
                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSettings({ tasksCollapseControls: !isToolbarCollapsed })
                            }
                            title={
                              isToolbarCollapsed
                                ? 'Buka kontrol, preset, periode & filter'
                                : 'Lipat kontrol, preset, periode & filter'
                            }
                            aria-label={
                              isToolbarCollapsed ? 'Buka panel kontrol & filter' : 'Lipat panel kontrol & filter'
                            }
                            aria-expanded={!isToolbarCollapsed}
                            className="inline-flex items-center justify-center h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer transition-colors shrink-0"
                          >
                            {isToolbarCollapsed ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronUp className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {!isToolbarCollapsed && (
                        <>
                          {/* Preset Filter Cepat */}
                          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <SlidersHorizontal className="w-3 h-3 text-indigo-500" />
                                Preset Cepat
                                {anyPresetActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-semibold normal-case tracking-normal">
                                    Aktif
                                  </span>
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  resetFilters();
                                }}
                                className={`h-7 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                                  !anyPresetActive && activeFilterCount === 0
                                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                                }`}
                              >
                                Semua
                              </button>
                              {customQuickPresets.map((item) => {
                                const dotColor =
                                  item.color ||
                                  (item.category && item.category !== 'all'
                                    ? getCategoryColor(settings.categories, item.category)
                                    : '#6366f1');
                                const isActive = isQuickFilterActive(item);
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleApplyQuickFilter(item)}
                                    title={`Preset: ${item.label}`}
                                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                                      isActive
                                        ? 'bg-slate-900 dark:bg-indigo-600 border-slate-900 dark:border-indigo-600 text-white shadow-xs ring-1 ring-slate-900/10'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                                    }`}
                                  >
                                    {item.icon ? (
                                      <QuickFilterIcon
                                        name={item.icon}
                                        className="w-3.5 h-3.5 shrink-0"
                                        style={{ color: isActive ? '#ffffff' : dotColor }}
                                      />
                                    ) : (
                                      <span
                                        className="w-2 h-2 rounded-full shrink-0"
                                        style={{ backgroundColor: dotColor }}
                                      />
                                    )}
                                    <span>{item.label}</span>
                                  </button>
                                );
                              })}

                              <div className="inline-flex items-center gap-1 ml-auto shrink-0">
                                {activeFilterCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setQuickCatFilterModalOpen(true)}
                                    title="Simpan kombinasi filter aktif saat ini sebagai tombol preset baru"
                                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer shrink-0 transition-colors"
                                  >
                                    <BookmarkCheck className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                                    <span className="hidden sm:inline">Simpan Filter</span>
                                    <span className="sm:hidden">Simpan</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setQuickCatFilterModalOpen(true)}
                                  title="Atur atau tambahkan tombol preset filter cepat"
                                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0 transition-colors"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span className="hidden sm:inline">Atur Preset</span>
                                  <span className="sm:hidden">Atur</span>
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Periode */}
                          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <CalendarClock className="w-3 h-3 text-indigo-500" />
                                Periode
                                {(recPeriodFilter !== 'all' || recCustomOnly || filterNeedsDetails) && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-semibold normal-case tracking-normal">
                                    Aktif
                                  </span>
                                )}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {(
                                [
                                  { id: 'all', label: 'Semua', mobilePrimary: true },
                                  { id: 'none', label: 'Sekali', mobilePrimary: false },
                                  { id: 'daily', label: 'Harian', mobilePrimary: true },
                                  { id: 'weekly', label: 'Mingguan', mobilePrimary: true },
                                  { id: 'monthly', label: 'Bulanan', mobilePrimary: false },
                                  { id: 'yearly', label: 'Tahunan', mobilePrimary: false },
                                ] as { id: 'all' | RecurrenceType; label: string; mobilePrimary: boolean }[]
                              ).map((chip) => {
                                const active =
                                  chip.id === 'all'
                                    ? !recCustomOnly && recPeriodFilter === 'all'
                                    : recPeriodFilter === chip.id;
                                const visibleOnMobile =
                                  mobilePeriodExpanded || chip.mobilePrimary || active;
                                return (
                                  <button
                                    key={chip.id}
                                    type="button"
                                    onClick={() => {
                                      if (chip.id === 'all') {
                                        setRecPeriodFilter('all');
                                        setRecCustomOnly(false);
                                      } else if (chip.id === 'none') {
                                        setRecCustomOnly(false);
                                        setRecPeriodFilter((p) => (p === 'none' ? 'all' : 'none'));
                                      } else {
                                        setRecPeriodFilter((p) => (p === chip.id ? 'all' : chip.id));
                                      }
                                      setTaskPage(1);
                                    }}
                                    className={`${
                                      visibleOnMobile ? 'inline-flex' : 'hidden sm:inline-flex'
                                    } items-center h-7 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                      active
                                        ? 'bg-indigo-600 border-indigo-600 text-white'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400'
                                    }`}
                                  >
                                    {chip.label}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                onClick={() => {
                                  setRecCustomOnly((v) => !v);
                                  if (recPeriodFilter === 'none') setRecPeriodFilter('all');
                                  setTaskPage(1);
                                }}
                                className={`${
                                  mobilePeriodExpanded || recCustomOnly
                                    ? 'inline-flex'
                                    : 'hidden sm:inline-flex'
                                } items-center h-7 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                  recCustomOnly
                                    ? 'bg-violet-600 border-violet-600 text-white'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-violet-400'
                                }`}
                              >
                                Kustom
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setFilterNeedsDetails((v) => !v);
                                  setTaskPage(1);
                                }}
                                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                  filterNeedsDetails
                                    ? 'bg-amber-600 border-amber-600 text-white'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-amber-400'
                                }`}
                              >
                                <Sparkles className="w-3 h-3" />
                                Input Cepat ({stats.inboxCount})
                              </button>

                              <button
                                type="button"
                                onClick={() => setMobilePeriodExpanded((v) => !v)}
                                className="sm:hidden inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {mobilePeriodExpanded ? (
                                  <>
                                    <span>Ringkas</span>
                                    <ChevronUp className="w-3.5 h-3.5" />
                                  </>
                                ) : (
                                  <>
                                    <span>Lainnya</span>
                                    <ChevronDown className="w-3.5 h-3.5" />
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Filter Tugas, Pengelompokan, Urutan & #Tag */}
                          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <Filter className="w-3 h-3 text-indigo-500" />
                                Filter &amp; Pengelompokan
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setFilterSectionOpen((v) => !v)}
                                aria-expanded={filterSectionOpen}
                                className={`flex items-center justify-between gap-2 h-9 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                  filterSectionOpen || filterOnlyCount > 0
                                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-300'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5 min-w-0">
                                  <Filter className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                  <span>Filter Tugas</span>
                                  {filterOnlyCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-semibold tabular-nums">
                                      {filterOnlyCount}
                                    </span>
                                  )}
                                </span>
                                {filterSectionOpen ? (
                                  <ChevronUp className="w-4 h-4 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 shrink-0" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => setGroupSortSectionOpen((v) => !v)}
                                aria-expanded={groupSortSectionOpen}
                                className={`flex items-center justify-between gap-2 h-9 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                                  groupSortSectionOpen || groupSortChangedCount > 0
                                    ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-300'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5 min-w-0">
                                  <ArrowUpDown className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                  <span>Pengelompokan &amp; Urutan</span>
                                  {groupSortChangedCount > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-semibold tabular-nums">
                                      {groupSortChangedCount}
                                    </span>
                                  )}
                                </span>
                                {groupSortSectionOpen ? (
                                  <ChevronUp className="w-4 h-4 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 shrink-0" />
                                )}
                              </button>
                            </div>

                            {filterSectionOpen && (
                              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30">
                                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                                  <label className="flex flex-col gap-1 min-w-0">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Status
                                    </span>
                                    <select
                                      value={filterStatus}
                                      onChange={(e) => {
                                        setFilterStatus(e.target.value);
                                        setTaskPage(1);
                                      }}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="active">Aktif</option>
                                      <option value="all">Semua Status</option>
                                      <option value="overdue">Terlambat/Terlewat</option>
                                      <option value="today">Hari Ini</option>
                                      <option value="tomorrow">Besok</option>
                                      <option value="day_after_tomorrow">Lusa</option>
                                      <option value="upcoming">7 Hari Kedepan</option>
                                      <option value="with_reminder">Pengingat Saja</option>
                                      <option value="no_deadline">Tanpa Deadline</option>
                                      <option value="completed">Selesai</option>
                                    </select>
                                  </label>

                                  <label className="flex flex-col gap-1 min-w-0">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Prioritas
                                    </span>
                                    <select
                                      value={filterPriority}
                                      onChange={(e) => {
                                        setFilterPriority(e.target.value);
                                        setTaskPage(1);
                                      }}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="all">Semua</option>
                                      <option value="critical">Kritis</option>
                                      <option value="high">Tinggi</option>
                                      <option value="medium">Sedang</option>
                                      <option value="low">Rendah</option>
                                    </select>
                                  </label>

                                  <label className="flex flex-col gap-1 min-w-0">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Kategori
                                    </span>
                                    <select
                                      value={filterCategory}
                                      onChange={(e) => {
                                        setFilterCategory(e.target.value);
                                        setFilterSubcategory('all');
                                        setTaskPage(1);
                                      }}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="all">Semua</option>
                                      {allCategoryNames.map((c) => (
                                        <option key={c} value={c}>
                                          {c}
                                        </option>
                                      ))}
                                    </select>
                                  </label>

                                  <label className="flex flex-col gap-1 min-w-0">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Subkategori
                                    </span>
                                    <select
                                      value={filterSubcategory}
                                      onChange={(e) => {
                                        setFilterSubcategory(e.target.value);
                                        setTaskPage(1);
                                      }}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="all">Semua</option>
                                      {availableFilterSubs.map((s) => (
                                        <option key={s} value={s}>
                                          {s}
                                        </option>
                                      ))}
                                    </select>
                                  </label>

                                  <label className="flex flex-col gap-1 min-w-0 col-span-2 sm:col-span-1">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Hashtag (#)
                                    </span>
                                    <select
                                      value={filterTag}
                                      onChange={(e) => {
                                        setFilterTag(e.target.value);
                                        setTaskPage(1);
                                      }}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="all">Semua Tag</option>
                                      {knownTags.map((tg) => (
                                        <option key={tg} value={tg}>
                                          #{tg}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                </div>
                              </div>
                            )}

                            {groupSortSectionOpen && (
                              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <label className="flex flex-col gap-1 min-w-0">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Kelompokkan (Grouping)
                                    </span>
                                    <select
                                      value={groupBy}
                                      onChange={(e) => setGroupBy(e.target.value as TaskGroupByMode)}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="category_sub">Kategori &amp; Subkategori (Default)</option>
                                      <option value="category">Kategori Saja</option>
                                      <option value="priority">Prioritas</option>
                                      <option value="deadline">Jadwal / Batas Waktu</option>
                                      <option value="tag">#Hashtag</option>
                                      <option value="recurrence">Periode Pengulangan</option>
                                      <option value="none">Tanpa Grup (Daftar Rata)</option>
                                    </select>
                                  </label>

                                  <label className="flex flex-col gap-1 min-w-0">
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      Urutkan (Sorting)
                                    </span>
                                    <select
                                      value={sortBy}
                                      onChange={(e) => {
                                        setSortBy(e.target.value);
                                        setTaskPage(1);
                                      }}
                                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                                    >
                                      <option value="dueAsc">Jadwal Terdekat</option>
                                      <option value="dueDesc">Jadwal Terjauh</option>
                                      <option value="priorityDesc">Prioritas Tertinggi</option>
                                      <option value="createdDesc">Terbaru Dibuat</option>
                                      <option value="titleAsc">Judul (A-Z)</option>
                                    </select>
                                  </label>
                                </div>
                              </div>
                            )}

                            {knownTags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1 shrink-0 mr-0.5">
                                  <Hash className="w-3 h-3" />
                                  Tag
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFilterTag('all');
                                    setTaskPage(1);
                                  }}
                                  className={`h-7 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                    filterTag === 'all'
                                      ? 'bg-emerald-600 border-emerald-600 text-white'
                                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  Semua
                                </button>
                                {knownTags.map((tg, idx) => {
                                  const active = filterTag === tg;
                                  const visibleOnMobile = mobileTagExpanded || idx < 5 || active;
                                  return (
                                    <button
                                      key={tg}
                                      type="button"
                                      onClick={() => {
                                        setFilterTag(active ? 'all' : tg);
                                        setTaskPage(1);
                                      }}
                                      className={`${
                                        visibleOnMobile ? 'inline-flex' : 'hidden sm:inline-flex'
                                      } items-center gap-0.5 h-7 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                        active
                                          ? 'bg-emerald-600 border-emerald-600 text-white'
                                          : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:border-emerald-400'
                                      }`}
                                    >
                                      #{tg}
                                    </button>
                                  );
                                })}
                                {knownTags.length > 5 && (
                                  <button
                                    type="button"
                                    onClick={() => setMobileTagExpanded((v) => !v)}
                                    className="sm:hidden inline-flex items-center gap-0.5 h-7 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    {mobileTagExpanded ? 'Ringkas' : `+${knownTags.length - 5} Tag`}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setHashtagManagerOpen(true)}
                                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-400 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0 ml-auto"
                                  title="Kelola daftar #Hashtag"
                                >
                                  <Settings className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  Kelola #Tag
                                </button>
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}

                {/* Bulk Action Toolbar */}
                {(bulkSelectMode || selectedTaskIds.length > 0) && (
                  <div className="rounded-xl border border-indigo-300 dark:border-indigo-800 bg-indigo-50/90 dark:bg-indigo-950/40 p-3 space-y-2.5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-indigo-800 dark:text-indigo-200 tabular-nums">
                          {selectedTaskIds.length} tugas dipilih
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedTaskIds(pagedTasks.map((t) => t.id))}
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer"
                        >
                          {shouldUsePagination
                            ? `Pilih Halaman (${pagedTasks.length})`
                            : `Pilih Semua (${pagedTasks.length})`}
                        </button>
                        {selectedTaskIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedTaskIds([])}
                            title="Bersihkan pilihan"
                            aria-label="Bersihkan pilihan"
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0 transition-colors"
                          >
                            <BrushCleaning className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {selectedTaskIds.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleBulkComplete}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Selesai</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkMoveDate(toDateStr(addDays(new Date(), 1)))}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>Geser Besok</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleBulkDeleteToTrash}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer min-h-[36px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Ke Sampah</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedTaskIds.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-indigo-200/80 dark:border-indigo-800/60">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            value={bulkMoveDate}
                            onChange={(e) => setBulkMoveDate(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[38px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleBulkMoveDate(bulkMoveDate)}
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer shrink-0 min-h-[38px]"
                          >
                            Pindah Tgl
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={bulkMoveCategory}
                            onChange={(e) => {
                              setBulkMoveCategory(e.target.value);
                              setBulkMoveSubcategory('');
                            }}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[38px]"
                          >
                            <option value="">Pindah Kategori...</option>
                            {settings.categories.map((c) => (
                              <option key={c.id} value={c.name}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                          {bulkMoveCategory && (
                            <select
                              value={bulkMoveSubcategory}
                              onChange={(e) => setBulkMoveSubcategory(e.target.value)}
                              className="w-24 px-1.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[38px]"
                            >
                              <option value="">Sub...</option>
                              {sortSubcategoriesAlpha(
                                settings.categories.find((c) => c.name === bulkMoveCategory)
                                  ?.subcategories || []
                              ).map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            disabled={!bulkMoveCategory}
                            onClick={() =>
                              handleBulkChangeCategory(bulkMoveCategory, bulkMoveSubcategory)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer disabled:opacity-50 shrink-0 min-h-[38px]"
                          >
                            <FolderInput className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={bulkAddTag}
                            onChange={(e) => setBulkAddTag(e.target.value)}
                            placeholder="Tambah #hashtag..."
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[38px]"
                          />
                          <button
                            type="button"
                            disabled={!bulkAddTag.trim()}
                            onClick={() => handleBulkAddTag(bulkAddTag)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50 shrink-0 min-h-[38px]"
                          >
                            + #Tag
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div ref={taskListTopAnchorRef} aria-hidden="true" className="h-0 w-0 pointer-events-none" />

                {/* Task Cards / Kanban Board */}
                {filteredTasks.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-2">
                    <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      Tidak ada tugas ditemukan
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Ubah filter pencarian atau tambahkan tugas baru untuk mulai mengatur jadwal Anda.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTaskId(null);
                        setPrefillDate(null);
                        setTaskPrefillDraft(null);
                        setTaskModalOpen(true);
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Buat Tugas Baru
                    </button>
                  </div>
                ) : taskViewMode === 'kanban' ? (
                  (() => {
                    const todayStr = toDateStr(new Date());
                    const nowMs = Date.now();
                    const kanbanCols =
                      kanbanMode === 'schedule'
                        ? [
                            { key: 'overdue', label: 'Terlambat/Terlewat', accent: 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20' },
                            { key: 'today', label: 'Hari Ini', accent: 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20' },
                            { key: 'upcoming', label: 'Mendatang', accent: 'border-sky-300 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20' },
                            { key: 'flexible', label: 'Fleksibel / Tanpa Jadwal', accent: 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60' },
                          ]
                        : [
                            { key: 'critical', label: 'Kritis', accent: 'border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20' },
                            { key: 'high', label: 'Tinggi', accent: 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20' },
                            { key: 'medium', label: 'Sedang', accent: 'border-sky-300 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20' },
                            { key: 'low', label: 'Rendah', accent: 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60' },
                          ];

                    const colItemsMap = new Map<string, TaskItem[]>();
                    kanbanCols.forEach((c) => colItemsMap.set(c.key, []));
                    filteredTasks.forEach((t) => {
                      if (kanbanMode === 'priority') {
                        const pk = colItemsMap.has(t.priority) ? t.priority : 'medium';
                        colItemsMap.get(pk)?.push(t);
                        return;
                      }
                      const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
                      const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
                      if (getTaskOverdueKind(t, nowMs, todayStr) !== null) {
                        colItemsMap.get('overdue')?.push(t);
                      } else if (
                        (hasDl && t.dueDate && t.dueDate <= todayStr) ||
                        (hasRem && t.reminderDate && t.reminderDate <= todayStr)
                      ) {
                        colItemsMap.get('today')?.push(t);
                      } else if (hasDl || hasRem) {
                        colItemsMap.get('upcoming')?.push(t);
                      } else {
                        colItemsMap.get('flexible')?.push(t);
                      }
                    });

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:flex lg:overflow-x-auto 2xl:grid 2xl:grid-cols-4 gap-3.5 items-start pb-2">
                        {kanbanCols.map((col) => {
                          const colTasks = colItemsMap.get(col.key) || [];
                          const isOver = dragOverKanbanCol === col.key;
                          return (
                            <div
                              key={col.key}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setDragOverKanbanCol(col.key);
                              }}
                              onDragLeave={() => setDragOverKanbanCol(null)}
                              onDrop={(e) => {
                                e.preventDefault();
                                setDragOverKanbanCol(null);
                                const draggedId = e.dataTransfer.getData('text/task-id');
                                if (draggedId) {
                                  handleKanbanDropTask(draggedId, col.key);
                                }
                              }}
                              className={`rounded-xl border p-3 space-y-2.5 min-h-[260px] lg:min-w-[295px] lg:flex-1 2xl:min-w-0 transition-all ${col.accent} ${
                                isOver ? 'ring-2 ring-indigo-500 border-indigo-500' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between px-1">
                                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                                  {col.label}
                                </span>
                                <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 tabular-nums">
                                  {colTasks.length}
                                </span>
                              </div>
                              <div className="space-y-2.5">
                                {colTasks.length === 0 ? (
                                  <div className="py-8 text-center text-[11px] text-slate-400 border border-dashed border-slate-300/70 dark:border-slate-700 rounded-lg">
                                    Seret tugas ke sini
                                  </div>
                                ) : (
                                  colTasks.map((t) => (
                                    <TaskCard
                                      key={`kb_${col.key}_${t.id}`}
                                      task={t}
                                      categories={settings.categories}
                                      templates={settings.notificationTemplates}
                                      isCalendarConnected={Boolean(calendarAccessToken)}
                                      variant="kanban"
                                      registerInlineCancel={registerInlineCancel}
                                      draggableCard={true}
                                      selectable={bulkSelectMode}
                                      selected={selectedTaskIds.includes(t.id)}
                                      onToggleSelect={toggleSelectTask}
                                      onDragStartCard={(e, dragged) => {
                                        e.dataTransfer.setData('text/task-id', dragged.id);
                                      }}
                                      onToggleComplete={handleToggleTaskComplete}
                                      onEdit={(id) => {
                                        setEditingTaskId(id);
                                        setPrefillDate(null);
                                        setTaskPrefillDraft(null);
                                        setTaskModalOpen(true);
                                      }}
                                      onDelete={handleDeleteTask}
                                      onToggleSubtask={handleToggleSubtask}
                                      onAddSubtask={handleAddSubtask}
                                      onDeleteSubtask={handleDeleteSubtask}
                                      onSyncCalendar={handleSyncTaskToCalendar}
                                      onSaveAsTemplate={handleSaveAsTemplate}
                                      onMoveToTomorrow={handleMoveToTomorrow}
                                      onTagClick={(tg) => {
                                        setFilterTag((cur) => (cur === tg ? 'all' : tg));
                                        setTaskPage(1);
                                      }}
                                    />
                                  ))
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : groupedCategorySubSections ? (
                  <div className="space-y-3.5">
                    {!shouldUsePagination && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {groupedCategorySubSections.length > 1
                            ? `${groupedCategorySubSections.length} kategori · ${filteredTasks.length} tugas`
                            : `${groupedCategorySubSections[0]?.subgroups.length || 0} subkategori · ${filteredTasks.length} tugas`}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {expandedGroupKey && (
                            <button
                              type="button"
                              onClick={() => setExpandedGroupKey(null)}
                              className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer whitespace-nowrap"
                            >
                              Ringkas kembali
                            </button>
                          )}
                          {(() => {
                            const allKeys = groupedCategorySubSections.map((b) => `cat_${b.key}`);
                            const allCollapsed =
                              allKeys.length > 0 && allKeys.every((k) => Boolean(collapsedTaskGroups[k]));
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  if (allCollapsed) {
                                    setCollapsedTaskGroups({});
                                  } else {
                                    const next: Record<string, boolean> = {};
                                    allKeys.forEach((k) => {
                                      next[k] = true;
                                    });
                                    setCollapsedTaskGroups(next);
                                    setExpandedGroupKey(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              >
                                {allCollapsed ? 'Buka semua' : 'Tutup semua'}
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {groupedCategorySubSections.map((catBucket) => {
                      const cKey = `cat_${catBucket.key}`;
                      const isCollapsed = Boolean(collapsedTaskGroups[cKey]);
                      const hasNamedSubgroups =
                        catBucket.subgroups.length > 1 ||
                        (catBucket.subgroups.length === 1 &&
                          !catBucket.subgroups[0].isUncategorizedSub);
                      const useSubgroupLevelPreview =
                        !shouldUsePagination &&
                        groupedCategorySubSections.length === 1 &&
                        catBucket.subgroups.length > 1;
                      const useCategoryLevelPreview =
                        !shouldUsePagination && groupedCategorySubSections.length > 1;
                      const isCategoryExpanded =
                        !useCategoryLevelPreview || expandedGroupKey === cKey;

                      const allCategoryItems = catBucket.subgroups.flatMap((s) => s.items);
                      const catUrgency = getGroupUrgencyCounts(allCategoryItems);

                      let visibleSubgroups = catBucket.subgroups.map((sub) => ({
                        ...sub,
                        totalSubCount: sub.items.length,
                        visibleItems: sub.items,
                        hiddenItems: [] as TaskItem[],
                      }));
                      const categoryHiddenItems: TaskItem[] = [];
                      let hiddenSubgroupCount = 0;

                      if (useCategoryLevelPreview && !isCategoryExpanded) {
                        let remainingBudget = GROUP_PREVIEW_LIMIT;
                        const sliced: typeof visibleSubgroups = [];
                        for (const sub of catBucket.subgroups) {
                          if (remainingBudget <= 0) {
                            categoryHiddenItems.push(...sub.items);
                            hiddenSubgroupCount += 1;
                            continue;
                          }
                          const take = sub.items.slice(0, remainingBudget);
                          const rest = sub.items.slice(remainingBudget);
                          if (take.length > 0) {
                            sliced.push({
                              ...sub,
                              totalSubCount: sub.items.length,
                              visibleItems: take,
                              hiddenItems: rest,
                            });
                          }
                          if (rest.length > 0) {
                            categoryHiddenItems.push(...rest);
                          }
                          remainingBudget -= take.length;
                        }
                        visibleSubgroups = sliced;
                      }

                      const categoryHiddenUrgency = getGroupUrgencyCounts(categoryHiddenItems);

                      const isKnownCat = settings.categories.some(
                        (c) => c.name.trim().toLowerCase() === catBucket.key
                      );
                      const isDraggingThisCat = draggingCatGroupKey === catBucket.key;
                      const isDropTargetCat =
                        dragOverCatGroupKey === catBucket.key &&
                        draggingCatGroupKey !== catBucket.key;

                      return (
                        <div
                          key={cKey}
                          data-group-container={useCategoryLevelPreview ? cKey : undefined}
                          data-cat-drop-key={isKnownCat ? catBucket.key : undefined}
                          data-cat-drop-section="tasks_cat_sub"
                          style={{ borderColor: `${catBucket.color}88` }}
                          className={`rounded-xl border-2 bg-white/80 dark:bg-slate-900/50 overflow-hidden shadow-xs transition-all ${
                            isDraggingThisCat ? 'opacity-55 scale-[0.99]' : ''
                          } ${
                            isDropTargetCat
                              ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950'
                              : ''
                          }`}
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            onPointerDown={(e) =>
                              startTasksCatHeaderPointerDown(e, {
                                canDrag: isKnownCat,
                                key: catBucket.key,
                                label: catBucket.label,
                                color: catBucket.color,
                                sectionScope: 'tasks_cat_sub',
                              })
                            }
                            onClick={() => {
                              if (shouldSuppressTasksCatClick()) return;
                              setCollapsedTaskGroups((prev) => ({
                                ...prev,
                                [cKey]: !prev[cKey],
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setCollapsedTaskGroups((prev) => ({
                                  ...prev,
                                  [cKey]: !prev[cKey],
                                }));
                              }
                            }}
                            style={{ backgroundColor: `${catBucket.color}12` }}
                            title={
                              isKnownCat
                                ? 'Klik untuk buka/tutup · Seret untuk ubah urutan pengelompokan kategori'
                                : undefined
                            }
                            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200/70 dark:border-slate-800/80 hover:brightness-95 text-left cursor-pointer transition-all select-none"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {isKnownCat && (
                                <span
                                  data-cat-drag-handle="true"
                                  className="inline-flex items-center p-0.5 -ml-1 rounded text-slate-400 dark:text-slate-500 shrink-0 cursor-grab active:cursor-grabbing touch-none"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                              )}
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                              )}
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-slate-100 truncate"
                                style={{
                                  backgroundColor: `${catBucket.color}20`,
                                  borderColor: `${catBucket.color}45`,
                                }}
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: catBucket.color }}
                                />
                                <span className="truncate">{catBucket.label}</span>
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0">
                              {catUrgency.overdueCount > 0 && (
                                <span className="text-rose-600 dark:text-rose-400">
                                  {catUrgency.overdueCount}{' '}
                                  <span className="hidden sm:inline">
                                    {catUrgency.overdueDeadlineCount > 0 && catUrgency.overdueReminderCount > 0
                                      ? `(${formatOverdueBreakdown(catUrgency.overdueDeadlineCount, catUrgency.overdueReminderCount)})`
                                      : catUrgency.overdueReminderCount > 0
                                      ? 'terlewat'
                                      : 'terlambat'}
                                  </span>
                                  <span className="sm:hidden">
                                    {catUrgency.overdueDeadlineCount > 0 && catUrgency.overdueReminderCount > 0
                                      ? 'telat/lewat'
                                      : catUrgency.overdueReminderCount > 0
                                      ? 'lewat'
                                      : 'telat'}
                                  </span>
                                </span>
                              )}
                              {catUrgency.todayCount > 0 && (
                                <span className="text-amber-600 dark:text-amber-400">
                                  {catUrgency.todayCount}{' '}
                                  <span className="hidden sm:inline">hari ini</span>
                                  <span className="sm:hidden">hr ini</span>
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 font-bold text-slate-600 dark:text-slate-300">
                                {catBucket.totalCount} tugas
                              </span>
                            </span>
                          </div>

                          {!isCollapsed && (
                            <div className="p-2.5 sm:p-3 space-y-3">
                              {visibleSubgroups.map((sub, subIdx) => {
                                const subExpandKey = `${cKey}_${sub.key}`;
                                const isSubExpanded =
                                  !useSubgroupLevelPreview || expandedGroupKey === subExpandKey;
                                const subDisplayedItems =
                                  useSubgroupLevelPreview && !isSubExpanded
                                    ? sub.items.slice(0, GROUP_PREVIEW_LIMIT)
                                    : sub.visibleItems;
                                const subHiddenItems =
                                  useSubgroupLevelPreview && !isSubExpanded
                                    ? sub.items.slice(GROUP_PREVIEW_LIMIT)
                                    : [];
                                const subUrgency = getGroupUrgencyCounts(sub.items);
                                const subHiddenUrgency = getGroupUrgencyCounts(subHiddenItems);

                                return (
                                  <div
                                    key={subExpandKey}
                                    data-group-container={
                                      useSubgroupLevelPreview ? subExpandKey : undefined
                                    }
                                    className={`space-y-2 ${
                                      subIdx > 0
                                        ? 'pt-2.5 border-t border-slate-200/70 dark:border-slate-800'
                                        : ''
                                    }`}
                                  >
                                    {hasNamedSubgroups && (
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-xs font-bold text-slate-700 dark:text-slate-200">
                                          <CornerDownRight className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                          <span>{sub.label}</span>
                                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                            (
                                            {subDisplayedItems.length < sub.totalSubCount
                                              ? `${subDisplayedItems.length}/${sub.totalSubCount}`
                                              : sub.totalSubCount}
                                            )
                                          </span>
                                        </div>
                                        {(subUrgency.overdueCount > 0 || subUrgency.todayCount > 0) && (
                                          <span className="inline-flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                                            {subUrgency.overdueCount > 0 && (
                                              <span className="text-rose-600 dark:text-rose-400">
                                                {subUrgency.overdueCount}{' '}
                                                {subUrgency.overdueDeadlineCount > 0 && subUrgency.overdueReminderCount > 0
                                                  ? `(${formatOverdueBreakdown(subUrgency.overdueDeadlineCount, subUrgency.overdueReminderCount)})`
                                                  : subUrgency.overdueReminderCount > 0
                                                  ? 'terlewat'
                                                  : 'terlambat'}
                                              </span>
                                            )}
                                            {subUrgency.todayCount > 0 && (
                                              <span className="text-amber-600 dark:text-amber-400">
                                                {subUrgency.todayCount} hari ini
                                              </span>
                                            )}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                    <div
                                      className={
                                        taskDensity === 'compact' ? 'space-y-1' : 'space-y-2.5'
                                      }
                                    >
                                      {subDisplayedItems.map((t) => (
                                        <TaskCard
                                          key={`${subExpandKey}_${t.id}`}
                                          task={t}
                                          categories={settings.categories}
                                          templates={settings.notificationTemplates}
                                          isCalendarConnected={Boolean(calendarAccessToken)}
                                          density={taskDensity}
                                          registerInlineCancel={registerInlineCancel}
                                          selectable={bulkSelectMode}
                                          selected={selectedTaskIds.includes(t.id)}
                                          onToggleSelect={toggleSelectTask}
                                          onToggleComplete={handleToggleTaskComplete}
                                          onEdit={(id) => {
                                            setEditingTaskId(id);
                                            setPrefillDate(null);
                                            setTaskPrefillDraft(null);
                                            setTaskModalOpen(true);
                                          }}
                                          onDelete={handleDeleteTask}
                                          onToggleSubtask={handleToggleSubtask}
                                          onAddSubtask={handleAddSubtask}
                                          onDeleteSubtask={handleDeleteSubtask}
                                          onSyncCalendar={handleSyncTaskToCalendar}
                                          onSaveAsTemplate={handleSaveAsTemplate}
                                          onMoveToTomorrow={handleMoveToTomorrow}
                                          onTagClick={(tg) => {
                                            setFilterTag((cur) => (cur === tg ? 'all' : tg));
                                            setTaskPage(1);
                                          }}
                                        />
                                      ))}
                                    </div>
                                    {useSubgroupLevelPreview &&
                                      sub.items.length > GROUP_PREVIEW_LIMIT && (
                                        <button
                                          type="button"
                                          onClick={(e) =>
                                            handleToggleGroupExpand(subExpandKey, e.currentTarget)
                                          }
                                          className="w-full min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer transition-colors"
                                        >
                                          {isSubExpanded ? (
                                            <>
                                              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                              <span>
                                                Ringkas kembali (tampilkan {GROUP_PREVIEW_LIMIT}{' '}
                                                teratas)
                                              </span>
                                            </>
                                          ) : (
                                            <>
                                              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                              <span className="tabular-nums">
                                                Lihat {subHiddenItems.length} tugas lainnya
                                                {subHiddenUrgency.overdueCount > 0
                                                  ? ` · ${subHiddenUrgency.overdueCount} ${
                                                      subHiddenUrgency.overdueDeadlineCount > 0 && subHiddenUrgency.overdueReminderCount > 0
                                                        ? 'terlambat/terlewat'
                                                        : subHiddenUrgency.overdueReminderCount > 0
                                                        ? 'terlewat'
                                                        : 'terlambat'
                                                    }`
                                                  : subHiddenUrgency.todayCount > 0
                                                  ? ` · ${subHiddenUrgency.todayCount} hari ini`
                                                  : ''}
                                              </span>
                                            </>
                                          )}
                                        </button>
                                      )}
                                  </div>
                                );
                              })}

                              {useCategoryLevelPreview &&
                                catBucket.totalCount > GROUP_PREVIEW_LIMIT && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleGroupExpand(cKey, e.currentTarget)}
                                    className="w-full min-h-[38px] flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer transition-colors"
                                  >
                                    {isCategoryExpanded ? (
                                      <>
                                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                        <span>
                                          Ringkas kembali (tampilkan {GROUP_PREVIEW_LIMIT} teratas)
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                        <span className="tabular-nums">
                                          Lihat {categoryHiddenItems.length} tugas lainnya
                                          {hiddenSubgroupCount > 0
                                            ? ` (${hiddenSubgroupCount} subkategori)`
                                            : ''}
                                          {categoryHiddenUrgency.overdueCount > 0
                                            ? ` · ${categoryHiddenUrgency.overdueCount} ${
                                                categoryHiddenUrgency.overdueDeadlineCount > 0 && categoryHiddenUrgency.overdueReminderCount > 0
                                                  ? 'terlambat/terlewat'
                                                  : categoryHiddenUrgency.overdueReminderCount > 0
                                                  ? 'terlewat'
                                                  : 'terlambat'
                                              }`
                                            : categoryHiddenUrgency.todayCount > 0
                                            ? ` · ${categoryHiddenUrgency.todayCount} hari ini`
                                            : ''}
                                        </span>
                                      </>
                                    )}
                                  </button>
                                )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : groupedTaskSections ? (
                  <div className="space-y-3.5">
                    {!shouldUsePagination && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                          {groupedTaskSections.length} grup · {filteredTasks.length} tugas
                        </div>
                        <div className="flex items-center gap-1.5">
                          {expandedGroupKey && (
                            <button
                              type="button"
                              onClick={() => setExpandedGroupKey(null)}
                              className="px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 cursor-pointer whitespace-nowrap"
                            >
                              Ringkas kembali
                            </button>
                          )}
                          {(() => {
                            const allKeys = groupedTaskSections.map(
                              (s) => `sec_${groupBy}_${s.key}`
                            );
                            const allCollapsed =
                              allKeys.length > 0 && allKeys.every((k) => Boolean(collapsedTaskGroups[k]));
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  if (allCollapsed) {
                                    setCollapsedTaskGroups({});
                                  } else {
                                    const next: Record<string, boolean> = {};
                                    allKeys.forEach((k) => {
                                      next[k] = true;
                                    });
                                    setCollapsedTaskGroups(next);
                                    setExpandedGroupKey(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              >
                                {allCollapsed ? 'Buka semua' : 'Tutup semua'}
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {groupedTaskSections.map((sec) => {
                      const sKey = `sec_${groupBy}_${sec.key}`;
                      const isCollapsed = Boolean(collapsedTaskGroups[sKey]);
                      const useSectionPreview = !shouldUsePagination;
                      const isSectionExpanded = !useSectionPreview || expandedGroupKey === sKey;
                      const displayedItems =
                        useSectionPreview && !isSectionExpanded
                          ? sec.items.slice(0, GROUP_PREVIEW_LIMIT)
                          : sec.items;
                      const hiddenItems =
                        useSectionPreview && !isSectionExpanded
                          ? sec.items.slice(GROUP_PREVIEW_LIMIT)
                          : [];
                      const secUrgency = getGroupUrgencyCounts(sec.items);
                      const hiddenUrgency = getGroupUrgencyCounts(hiddenItems);

                      const canDragSectionCat =
                        groupBy === 'category' &&
                        settings.categories.some(
                          (c) => c.name.trim().toLowerCase() === sec.key
                        );
                      const isDraggingThisSec =
                        canDragSectionCat && draggingCatGroupKey === sec.key;
                      const isDropTargetSec =
                        canDragSectionCat &&
                        dragOverCatGroupKey === sec.key &&
                        draggingCatGroupKey !== sec.key;

                      return (
                        <div
                          key={sKey}
                          data-group-container={useSectionPreview ? sKey : undefined}
                          data-cat-drop-key={canDragSectionCat ? sec.key : undefined}
                          data-cat-drop-section="tasks_cat_sec"
                          style={sec.color ? { borderColor: `${sec.color}88` } : undefined}
                          className={`rounded-xl border-2 bg-white/80 dark:bg-slate-900/50 overflow-hidden shadow-xs transition-all ${
                            sec.color ? '' : 'border-slate-300 dark:border-slate-700'
                          } ${isDraggingThisSec ? 'opacity-55 scale-[0.99]' : ''} ${
                            isDropTargetSec
                              ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950'
                              : ''
                          }`}
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            onPointerDown={(e) =>
                              startTasksCatHeaderPointerDown(e, {
                                canDrag: canDragSectionCat,
                                key: sec.key,
                                label: sec.label,
                                color: sec.color || '#64748b',
                                sectionScope: 'tasks_cat_sec',
                              })
                            }
                            onClick={() => {
                              if (shouldSuppressTasksCatClick()) return;
                              setCollapsedTaskGroups((prev) => ({
                                ...prev,
                                [sKey]: !prev[sKey],
                              }));
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setCollapsedTaskGroups((prev) => ({
                                  ...prev,
                                  [sKey]: !prev[sKey],
                                }));
                              }
                            }}
                            style={sec.color ? { backgroundColor: `${sec.color}12` } : undefined}
                            title={
                              canDragSectionCat
                                ? 'Klik untuk buka/tutup · Seret untuk ubah urutan pengelompokan kategori'
                                : undefined
                            }
                            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-100/80 dark:bg-slate-800/60 border-b border-slate-200/70 dark:border-slate-800/80 hover:brightness-95 text-left cursor-pointer transition-all select-none"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {canDragSectionCat && (
                                <span
                                  data-cat-drag-handle="true"
                                  className="inline-flex items-center p-0.5 -ml-1 rounded text-slate-400 dark:text-slate-500 shrink-0 cursor-grab active:cursor-grabbing touch-none"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </span>
                              )}
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                              )}
                              {sec.isTag ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                  <Hash className="w-3 h-3" />
                                  {sec.label}
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-slate-100 truncate"
                                  style={
                                    sec.color
                                      ? {
                                          backgroundColor: `${sec.color}20`,
                                          borderColor: `${sec.color}45`,
                                        }
                                      : undefined
                                  }
                                >
                                  {sec.color ? (
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: sec.color }}
                                    />
                                  ) : (
                                    <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  <span className="truncate">{sec.label}</span>
                                </span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0">
                              {secUrgency.overdueCount > 0 && (
                                <span className="text-rose-600 dark:text-rose-400">
                                  {secUrgency.overdueCount}{' '}
                                  <span className="hidden sm:inline">
                                    {secUrgency.overdueDeadlineCount > 0 && secUrgency.overdueReminderCount > 0
                                      ? `(${formatOverdueBreakdown(secUrgency.overdueDeadlineCount, secUrgency.overdueReminderCount)})`
                                      : secUrgency.overdueReminderCount > 0
                                      ? 'terlewat'
                                      : 'terlambat'}
                                  </span>
                                  <span className="sm:hidden">
                                    {secUrgency.overdueDeadlineCount > 0 && secUrgency.overdueReminderCount > 0
                                      ? 'telat/lewat'
                                      : secUrgency.overdueReminderCount > 0
                                      ? 'lewat'
                                      : 'telat'}
                                  </span>
                                </span>
                              )}
                              {secUrgency.todayCount > 0 && (
                                <span className="text-amber-600 dark:text-amber-400">
                                  {secUrgency.todayCount}{' '}
                                  <span className="hidden sm:inline">hari ini</span>
                                  <span className="sm:hidden">hr ini</span>
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/85 font-bold text-slate-600 dark:text-slate-300">
                                {sec.items.length} tugas
                              </span>
                            </span>
                          </div>

                          {!isCollapsed && (
                            <div
                              className={`p-2.5 sm:p-3 ${
                                taskDensity === 'compact' ? 'space-y-1' : 'space-y-2.5'
                              }`}
                            >
                              {displayedItems.map((t) => (
                                <TaskCard
                                  key={`${sKey}_${t.id}`}
                                  task={t}
                                  categories={settings.categories}
                                  templates={settings.notificationTemplates}
                                  isCalendarConnected={Boolean(calendarAccessToken)}
                                  density={taskDensity}
                                  registerInlineCancel={registerInlineCancel}
                                  selectable={bulkSelectMode}
                                  selected={selectedTaskIds.includes(t.id)}
                                  onToggleSelect={toggleSelectTask}
                                  onToggleComplete={handleToggleTaskComplete}
                                  onEdit={(id) => {
                                    setEditingTaskId(id);
                                    setPrefillDate(null);
                                    setTaskPrefillDraft(null);
                                    setTaskModalOpen(true);
                                  }}
                                  onDelete={handleDeleteTask}
                                  onToggleSubtask={handleToggleSubtask}
                                  onAddSubtask={handleAddSubtask}
                                  onDeleteSubtask={handleDeleteSubtask}
                                  onSyncCalendar={handleSyncTaskToCalendar}
                                  onSaveAsTemplate={handleSaveAsTemplate}
                                  onMoveToTomorrow={handleMoveToTomorrow}
                                  onTagClick={(tg) => {
                                    setFilterTag((cur) => (cur === tg ? 'all' : tg));
                                    setTaskPage(1);
                                  }}
                                />
                              ))}

                              {useSectionPreview && sec.items.length > GROUP_PREVIEW_LIMIT && (
                                <button
                                  type="button"
                                  onClick={(e) => handleToggleGroupExpand(sKey, e.currentTarget)}
                                  className="w-full min-h-[38px] mt-1.5 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer transition-colors"
                                >
                                  {isSectionExpanded ? (
                                    <>
                                      <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        Ringkas kembali (tampilkan {GROUP_PREVIEW_LIMIT} teratas)
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                                      <span className="tabular-nums">
                                        Lihat {hiddenItems.length} tugas lainnya
                                        {hiddenUrgency.overdueCount > 0
                                          ? ` · ${hiddenUrgency.overdueCount} ${
                                              hiddenUrgency.overdueDeadlineCount > 0 && hiddenUrgency.overdueReminderCount > 0
                                                ? 'terlambat/terlewat'
                                                : hiddenUrgency.overdueReminderCount > 0
                                                ? 'terlewat'
                                                : 'terlambat'
                                            }`
                                          : hiddenUrgency.todayCount > 0
                                          ? ` · ${hiddenUrgency.todayCount} hari ini`
                                          : ''}
                                      </span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className={taskDensity === 'compact' ? 'space-y-1' : 'space-y-3'}>
                    {pagedTasks.map((t) => (
                      <TaskCard
                        key={t.id}
                        task={t}
                        categories={settings.categories}
                        templates={settings.notificationTemplates}
                        isCalendarConnected={Boolean(calendarAccessToken)}
                        density={taskDensity}
                        registerInlineCancel={registerInlineCancel}
                        selectable={bulkSelectMode}
                        selected={selectedTaskIds.includes(t.id)}
                        onToggleSelect={toggleSelectTask}
                        onToggleComplete={handleToggleTaskComplete}
                        onEdit={(id) => {
                          setEditingTaskId(id);
                          setPrefillDate(null);
                          setTaskPrefillDraft(null);
                          setTaskModalOpen(true);
                        }}
                        onDelete={handleDeleteTask}
                        onToggleSubtask={handleToggleSubtask}
                        onAddSubtask={handleAddSubtask}
                        onDeleteSubtask={handleDeleteSubtask}
                        onSyncCalendar={handleSyncTaskToCalendar}
                        onSaveAsTemplate={handleSaveAsTemplate}
                        onMoveToTomorrow={handleMoveToTomorrow}
                        onTagClick={(tg) => {
                          setFilterTag((cur) => (cur === tg ? 'all' : tg));
                          setTaskPage(1);
                        }}
                      />
                    ))}
                  </div>
                )}

                {filteredTasks.length > 0 && taskViewMode !== 'kanban' && shouldUsePagination && (
                  <PaginationFooter
                    page={safeTaskPage}
                    totalPages={totalTaskPages}
                    totalItems={filteredTasks.length}
                    pageSize={taskPageSize}
                    allowShowAll={true}
                    onPageChange={handleTaskPageChange}
                    onPageSizeChange={(sz) => {
                      setTaskPageSize(sz);
                      setTaskPage(1);
                      window.requestAnimationFrame(() => {
                        scrollToTaskListTop('smooth');
                      });
                    }}
                  />
                )}
              </section>
            )}

            {/* VIEW 2: CALENDAR */}
            {currentView === 'calendar' && (
              <CalendarView
                tasks={tasks}
                completedHistory={completedHistory}
                activeCardFilter={calendarCardFilter}
                onClearCardFilter={() => setCalendarCardFilter('none')}
                calYear={calYear}
                calMonth={calMonth}
                selectedDate={calSelectedDate}
                pinned={settings.pinnedHeaders.calendar}
                hasStatsAbove={true}
                isCalendarConnected={Boolean(calendarAccessToken)}
                isLoadingCalendar={isLoadingCalendar}
                calendars={calendars}
                targetCalendarId={settings.targetCalendarId}
                googleEvents={googleEvents}
                registerInlineCancel={registerInlineCancel}
                onChangeMonth={(d) => {
                  let m = calMonth + d;
                  let y = calYear;
                  if (m < 0) {
                    m = 11;
                    y--;
                  } else if (m > 11) {
                    m = 0;
                    y++;
                  }
                  setCalMonth(m);
                  setCalYear(y);
                }}
                onGoToday={() => {
                  const n = new Date();
                  setCalYear(n.getFullYear());
                  setCalMonth(n.getMonth());
                  setCalSelectedDate(toDateStr(n));
                }}
                onSelectDate={setCalSelectedDate}
                onTogglePin={() => toggleViewPin('calendar')}
                onAddTaskForDate={(ds) => {
                  setEditingTaskId(null);
                  setPrefillDate(ds);
                  setTaskPrefillDraft(null);
                  setTaskModalOpen(true);
                }}
                onEditTask={(id) => {
                  setEditingTaskId(id);
                  setPrefillDate(null);
                  setTaskPrefillDraft(null);
                  setTaskModalOpen(true);
                }}
                onToggleComplete={handleToggleTaskComplete}
                onSyncTaskToCalendar={handleSyncTaskToCalendar}
                onConnectGoogleCalendar={handleConnectGoogleCalendar}
                onRefreshGoogleCalendar={() => refreshGoogleCalendarData()}
                onRequestCreateGoogleEvent={handleRequestCreateGoogleEvent}
                onRequestDeleteGoogleEvent={handleRequestDeleteGoogleEvent}
                onImportGoogleEventAsTask={handleImportGoogleEventAsTask}
                onRescheduleTaskDate={handleRescheduleTaskDate}
                onOpenTwoWaySync={handleOpenTwoWaySync}
              />
            )}

            {/* VIEW 3: HISTORY & LOGS */}
            {currentView === 'history' && (
              <HistoryView
                completedHistory={completedHistory}
                archivedHistory={archivedHistory}
                activeTasks={tasks.filter((t) => t.status === 'active')}
                autoArchiveDays={settings.autoArchiveDays ?? 180}
                activityLogs={activityLogs}
                categories={settings.categories}
                searchQuery={searchQuery}
                pinned={settings.pinnedHeaders.history}
                cardFilter={historyCardFilter}
                onResetCardFilter={() => setHistoryCardFilter('all')}
                onTogglePin={() => toggleViewPin('history')}
                onUnarchiveItem={handleUnarchiveItem}
                onRunAutoArchiveNow={() => runAutoArchive(false)}
                onOpenHashtagProgress={() => setHashtagProgressOpen(true)}
                onDuplicateFromHistory={(h) => {
                  const hasDl = h.hasDeadline !== false && Boolean(h.dueDate);
                  const nowIso = new Date().toISOString();
                  const newTask: TaskItem = {
                    id: uid('tsk'),
                    ...(user ? { ownerId: user.uid } : {}),
                    title: h.title,
                    description: 'Dibuat ulang dari riwayat.',
                    category: h.category || 'Umum',
                    subcategory: h.subcategory || '',
                    priority: h.priority || 'medium',
                    hasDeadline: hasDl,
                    dueDate: hasDl ? toDateStr(new Date(Date.now() + 86400000)) : null,
                    dueTime: hasDl ? h.dueTime || '09:00' : null,
                    hasReminder: false,
                    reminderDate: null,
                    reminderTime: null,
                    tags: sanitizeTagList(h.tags),
                    recurrence: hasDl ? (h.recurrence as RecurrenceType) || 'none' : 'none',
                    customIntervalValue: h.customIntervalValue || 1,
                    customIntervalUnit:
                      (h.customIntervalUnit as TaskItem['customIntervalUnit']) || 'days',
                    autoRegenerate: hasDl,
                    resetSubtasksOnRepeat: true,
                    notifyOffsets: hasDl ? ['H-1', 'on_time'] : [],
                    customNotifs: [],
                    subtasks: (h.subtasksSnapshot || []).map((s) => ({
                      id: uid('sub'),
                      title: s.title,
                      done: false,
                      completedAt: null,
                    })),
                    status: 'active',
                    cycleCount: 1,
                    createdAt: nowIso,
                    updatedAt: nowIso,
                    completedAt: null,
                  };
                  setTasks((prev) => [newTask, ...prev]);
                  if (user) {
                    trackCloudWrite(createTaskInCloud(user.uid, newTask), 'Duplikasi dari riwayat');
                  }
                  setCurrentView('tasks');
                  showToast('Tugas dibuat ulang', h.title, 'success');
                }}
              />
            )}

            {/* VIEW 4: SETTINGS */}
            {currentView === 'settings' && (
              <SettingsView
                activeTab={settingsTab}
                onTabChange={setSettingsTab}
                pinned={settings.pinnedHeaders.settings}
                onTogglePin={() => toggleViewPin('settings')}
                user={user}
                isSigningIn={isSigningIn}
                isCalendarConnected={Boolean(calendarAccessToken)}
                calendars={calendars}
                settings={settings}
                tasks={tasks}
                completedHistory={completedHistory}
                archivedHistory={archivedHistory}
                internalBackups={internalBackups}
                pushPermission={pushPermission}
                trashedCount={trashedTasks.length}
                activityLogsCount={activityLogs.length}
                onOpenTrash={() => setTrashModalOpen(true)}
                onRunAutoArchiveNow={() => runAutoArchive(false)}
                onEditTask={(id) => {
                  setEditingTaskId(id);
                  setPrefillDate(null);
                  setTaskPrefillDraft(null);
                  setTaskModalOpen(true);
                }}
                onGoogleSignIn={handleGoogleSignIn}
                onConnectGoogleCalendar={handleConnectGoogleCalendar}
                onGoogleSignOut={handleGoogleSignOut}
                onForceCloudSync={async () => {
                  if (!user) return;
                  try {
                    setCloudStatus('syncing');
                    await refreshFirestoreConnection();
                    const migRes = await migrateLocalDataToCloud(
                      user.uid,
                      tasksRef.current,
                      completedHistoryRef.current,
                      settingsRef.current,
                      deletedIdsRef.current,
                      trashedTasksRef.current,
                      archivedHistoryRef.current
                    );
                    applyMigrationOutcome(user.uid, migRes, { quietIfEmpty: true });
                    const pulled = await pullUserCloudSnapshot(user.uid);
                    if (pulled.workspace) {
                      const partial = pulled.workspace;
                      setSettings((prev) => ({
                        ...prev,
                        ...partial,
                        categories: partial.categories?.length ? partial.categories : prev.categories,
                        notificationTemplates: partial.notificationTemplates?.length
                          ? partial.notificationTemplates
                          : prev.notificationTemplates,
                        quickAddPresets: partial.quickAddPresets?.length
                          ? partial.quickAddPresets
                          : prev.quickAddPresets,
                        pinnedHeaders: partial.pinnedHeaders || prev.pinnedHeaders,
                      }));
                    } else {
                      await syncWorkspaceSettingsToCloud(user.uid, settingsRef.current);
                    }
                    const mergedTasks = mergePendingWithCloudTasks(
                      pulled.tasks,
                      pendingMigrationRef.current.tasks,
                      deletedIdsRef.current
                    );
                    tasksRef.current = mergedTasks;
                    setTasks(mergedTasks);
                    setTrashedTasks(purgeExpiredTrashedTasks(pulled.trashedTasks));
                    setCompletedHistory(pulled.completedHistory);
                    setArchivedHistory(pulled.archivedHistory);
                    if (pulled.activityLogs.length > 0) {
                      setActivityLogs(pulled.activityLogs);
                    }
                    const hasPending =
                      migRes.listFailed ||
                      migRes.pendingTasks.length > 0 ||
                      migRes.pendingTrash.length > 0 ||
                      migRes.pendingHistory.length > 0 ||
                      migRes.pendingArchive.length > 0;
                    setCloudStatus(hasPending ? 'error' : 'synced');
                    if (!hasPending) {
                      const mergeNotes: string[] = [];
                      if (migRes.uploadedTasks > 0) mergeNotes.push(`+${migRes.uploadedTasks} baru`);
                      if (migRes.updatedTasks > 0) mergeNotes.push(`${migRes.updatedTasks} diperbarui`);
                      const mergeSuffix = mergeNotes.length > 0 ? ` (${mergeNotes.join(', ')})` : '';
                      showToast(
                        'Sinkronisasi Cloud Selesai',
                        `${mergedTasks.length} tugas tersinkron${mergeSuffix}.`,
                        'success'
                      );
                    }
                  } catch (err) {
                    setCloudStatus('error');
                    showToast(
                      'Gagal Sinkronisasi Cloud',
                      err instanceof Error ? err.message : 'Cek koneksi internet Anda.',
                      'danger'
                    );
                  }
                }}
                onToggleCalendarSelection={(calId) => {
                  const cur = settings.selectedCalendarIds || ['primary'];
                  const next = cur.includes(calId)
                    ? cur.filter((id) => id !== calId)
                    : [...cur, calId];
                  handleUpdateSettings({
                    selectedCalendarIds: next.length > 0 ? next : ['primary'],
                  });
                }}
                onSetTargetCalendar={(calId) =>
                  handleUpdateSettings({ targetCalendarId: calId })
                }
                onRefreshCalendars={() => refreshGoogleCalendarData()}
                onAddCategory={(name, color) => {
                  const cleanName = name.trim().slice(0, MAX_CATEGORY_LEN);
                  if (!cleanName) return;
                  if (settings.categories.length >= MAX_CATEGORIES) {
                    showToast('Batas Kategori Tercapai', `Maksimal ${MAX_CATEGORIES} kategori.`, 'warning');
                    return;
                  }
                  if (
                    settings.categories.some(
                      (c) => c.name.toLowerCase() === cleanName.toLowerCase()
                    )
                  ) {
                    showToast('Kategori sudah ada', cleanName, 'warning');
                    return;
                  }
                  handleUpdateSettings({
                    categories: [
                      ...settings.categories,
                      { id: uid('cat'), name: cleanName, color, subcategories: [], tags: [] },
                    ],
                  });
                  addLog('Kategori', `Tambah "${cleanName}"`);
                  showToast('Kategori ditambahkan', cleanName, 'success');
                }}
                onRenameCategory={(catId, newName) => {
                  const cleanNew = newName.trim().slice(0, MAX_CATEGORY_LEN);
                  if (!cleanNew) {
                    showToast('Nama kategori tidak boleh kosong', '', 'warning');
                    return;
                  }
                  const target = settings.categories.find((c) => c.id === catId);
                  if (!target) return;
                  const oldName = target.name;
                  if (cleanNew === oldName) return;
                  if (
                    settings.categories.some(
                      (c) => c.id !== catId && c.name.toLowerCase() === cleanNew.toLowerCase()
                    )
                  ) {
                    showToast('Nama Kategori Duplikat', cleanNew, 'warning');
                    return;
                  }
                  const nextCalMap = { ...(settings.categoryCalendarMap || {}) };
                  if (nextCalMap[oldName]) {
                    nextCalMap[cleanNew] = nextCalMap[oldName];
                    delete nextCalMap[oldName];
                  }
                  const nextQuickFilters = (settings.quickCategoryFilters || []).map((qf) =>
                    (qf.category || '').toLowerCase() === oldName.toLowerCase()
                      ? { ...qf, category: cleanNew }
                      : qf
                  );
                  const nextTemplates = (settings.taskTemplates || []).map((tpl) =>
                    tpl.category.toLowerCase() === oldName.toLowerCase()
                      ? { ...tpl, category: cleanNew }
                      : tpl
                  );
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId ? { ...c, name: cleanNew } : c
                    ),
                    categoryCalendarMap: nextCalMap,
                    quickCategoryFilters: nextQuickFilters,
                    taskTemplates: nextTemplates,
                  });
                  if (filterCategory.toLowerCase() === oldName.toLowerCase()) {
                    setFilterCategory(cleanNew);
                  }
                  setTrashedTasks((prev) =>
                    prev.map((tr) =>
                      tr.category.toLowerCase() === oldName.toLowerCase()
                        ? { ...tr, category: cleanNew }
                        : tr
                    )
                  );
                  const nowIso = new Date().toISOString();
                  const affected = tasks
                    .filter((t) => t.category === oldName)
                    .map((t) => ({ ...t, category: cleanNew, updatedAt: nowIso }));
                  if (affected.length > 0) {
                    const affectedMap = new Map(affected.map((t) => [t.id, t]));
                    setTasks((prev) => prev.map((t) => affectedMap.get(t.id) || t));
                    if (user) {
                      affected.forEach((nt) =>
                        trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Update kategori tugas')
                      );
                    }
                  }
                  addLog('Kategori', `Ubah "${oldName}" menjadi "${cleanNew}"`);
                  showToast('Kategori Diperbarui', `${oldName} -> ${cleanNew}`, 'success');
                }}
                onUpdateCategoryColor={(catId, color) => {
                  const cleanColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#4f46e5';
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId ? { ...c, color: cleanColor } : c
                    ),
                  });
                  showToast('Warna Kategori Diperbarui', '', 'success');
                }}
                onDeleteCategory={(catId) => {
                  if (settings.categories.length <= 1) {
                    showToast('Minimal 1 kategori', '', 'warning');
                    return;
                  }
                  const target = settings.categories.find((c) => c.id === catId);
                  if (!target) return;
                  setConfirmDialog({
                    open: true,
                    title: 'Hapus Kategori',
                    description: `Hapus kategori "${target.name}"? Tugas terkait akan dipindahkan ke kategori pertama.`,
                    confirmLabel: 'Hapus Kategori',
                    danger: true,
                    onConfirm: () => {
                      const remaining = settings.categories.filter((c) => c.id !== catId);
                      const fallback = remaining[0].name;
                      const nextCalMap = { ...(settings.categoryCalendarMap || {}) };
                      delete nextCalMap[target.name];
                      const nextQuickFilters = (settings.quickCategoryFilters || []).filter(
                        (qf) => (qf.category || '').toLowerCase() !== target.name.toLowerCase()
                      );
                      const validQuickIds = new Set(
                        nextQuickFilters.filter((q) => q.enabled).map((q) => q.id)
                      );
                      const nextFloatingQuickIds = (settings.floatingBarQuickFilterIds || []).filter(
                        (id) => validQuickIds.has(id)
                      );
                      const nextFloatingActions =
                        (settings.floatingBarActions || []).length === 0 &&
                        nextFloatingQuickIds.length === 0
                          ? [...DEFAULT_FLOATING_BAR_ACTIONS]
                          : settings.floatingBarActions;
                      const nextTemplates = (settings.taskTemplates || []).map((tpl) =>
                        tpl.category.toLowerCase() === target.name.toLowerCase()
                          ? { ...tpl, category: fallback, subcategory: '' }
                          : tpl
                      );
                      handleUpdateSettings({
                        categories: remaining,
                        categoryCalendarMap: nextCalMap,
                        quickCategoryFilters: nextQuickFilters,
                        floatingBarQuickFilterIds: nextFloatingQuickIds,
                        floatingBarActions: nextFloatingActions,
                        taskTemplates: nextTemplates,
                      });
                      if (filterCategory.toLowerCase() === target.name.toLowerCase()) {
                        setFilterCategory('all');
                        setFilterSubcategory('all');
                      }
                      setTrashedTasks((prev) =>
                        prev.map((tr) =>
                          tr.category.toLowerCase() === target.name.toLowerCase()
                            ? { ...tr, category: fallback, subcategory: '' }
                            : tr
                        )
                      );
                      const nowIso = new Date().toISOString();
                      const affected = tasks
                        .filter((t) => t.category === target.name)
                        .map((t) => ({
                          ...t,
                          category: fallback,
                          subcategory: '',
                          updatedAt: nowIso,
                        }));
                      if (affected.length > 0) {
                        const affectedMap = new Map(affected.map((t) => [t.id, t]));
                        setTasks((prev) => prev.map((t) => affectedMap.get(t.id) || t));
                        if (user) {
                          affected.forEach((nt) =>
                            trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Pindah kategori hapus')
                          );
                        }
                      }
                      addLog('Kategori', `Hapus "${target.name}" (tugas dipindah ke ${fallback})`);
                      showToast('Kategori Dihapus', target.name, 'info');
                    },
                  });
                }}
                onReorderCategories={(reorderedCats) => {
                  handleUpdateSettings({ categories: reorderedCats });
                  showToast('Urutan Kategori Diperbarui', 'Urutan baru aktif di Daftar Tugas & Fokus.', 'success');
                }}
                onAddSubcategory={(catId, subName) => {
                  const cleanSub = subName.trim().slice(0, MAX_CATEGORY_LEN);
                  if (!cleanSub) return;
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId
                        ? {
                            ...c,
                            subcategories: sortSubcategoriesAlpha(
                              Array.from(new Set([...(c.subcategories || []), cleanSub]))
                            ).slice(0, 50),
                          }
                        : c
                    ),
                  });
                }}
                onRenameSubcategory={(catId, oldSub, newSub) => {
                  const cleanNew = newSub.trim().slice(0, MAX_CATEGORY_LEN);
                  if (!cleanNew) {
                    showToast('Nama subkategori tidak boleh kosong', '', 'warning');
                    return;
                  }
                  const cat = settings.categories.find((c) => c.id === catId);
                  if (!cat || cleanNew === oldSub) return;
                  if (
                    (cat.subcategories || []).some(
                      (s) => s !== oldSub && s.toLowerCase() === cleanNew.toLowerCase()
                    )
                  ) {
                    showToast('Subkategori Duplikat', cleanNew, 'warning');
                    return;
                  }
                  const nextQuickFilters = (settings.quickCategoryFilters || []).map((qf) =>
                    (qf.category || '').toLowerCase() === cat.name.toLowerCase() &&
                    (qf.subcategory || '').toLowerCase() === oldSub.toLowerCase()
                      ? { ...qf, subcategory: cleanNew }
                      : qf
                  );
                  const nextTemplates = (settings.taskTemplates || []).map((tpl) =>
                    tpl.category.toLowerCase() === cat.name.toLowerCase() &&
                    (tpl.subcategory || '').toLowerCase() === oldSub.toLowerCase()
                      ? { ...tpl, subcategory: cleanNew }
                      : tpl
                  );
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId
                        ? {
                            ...c,
                            subcategories: sortSubcategoriesAlpha(
                              Array.from(
                                new Set(
                                  (c.subcategories || []).map((s) =>
                                    s === oldSub ? cleanNew : s
                                  )
                                )
                              )
                            ).slice(0, 50),
                          }
                        : c
                    ),
                    quickCategoryFilters: nextQuickFilters,
                    taskTemplates: nextTemplates,
                  });
                  if (
                    (filterCategory === 'all' ||
                      filterCategory.toLowerCase() === cat.name.toLowerCase()) &&
                    filterSubcategory.toLowerCase() === oldSub.toLowerCase()
                  ) {
                    setFilterSubcategory(cleanNew);
                  }
                  setTrashedTasks((prev) =>
                    prev.map((tr) =>
                      tr.category.toLowerCase() === cat.name.toLowerCase() &&
                      (tr.subcategory || '').toLowerCase() === oldSub.toLowerCase()
                        ? { ...tr, subcategory: cleanNew }
                        : tr
                    )
                  );
                  const nowIso = new Date().toISOString();
                  const affected = tasks
                    .filter((t) => t.category === cat.name && t.subcategory === oldSub)
                    .map((t) => ({ ...t, subcategory: cleanNew, updatedAt: nowIso }));
                  if (affected.length > 0) {
                    const affectedMap = new Map(affected.map((t) => [t.id, t]));
                    setTasks((prev) => prev.map((t) => affectedMap.get(t.id) || t));
                    if (user) {
                      affected.forEach((nt) =>
                        trackCloudWrite(
                          updateTaskDetailsInCloud(user.uid, nt),
                          'Ubah subkategori tugas'
                        )
                      );
                    }
                  }
                  addLog('Subkategori', `Ubah "${oldSub}" menjadi "${cleanNew}"`);
                  showToast('Subkategori Diperbarui', `${oldSub} -> ${cleanNew}`, 'success');
                }}
                onDeleteSubcategory={(catId, subName) => {
                  const cat = settings.categories.find((c) => c.id === catId);
                  const nextQuickFilters = cat
                    ? (settings.quickCategoryFilters || []).filter(
                        (qf) =>
                          !(
                            (qf.category || '').toLowerCase() === cat.name.toLowerCase() &&
                            (qf.subcategory || '').toLowerCase() === subName.toLowerCase()
                          )
                      )
                    : settings.quickCategoryFilters || [];
                  const validQuickIds = new Set(
                    nextQuickFilters.filter((q) => q.enabled).map((q) => q.id)
                  );
                  const nextFloatingQuickIds = (settings.floatingBarQuickFilterIds || []).filter(
                    (id) => validQuickIds.has(id)
                  );
                  const nextFloatingActions =
                    (settings.floatingBarActions || []).length === 0 &&
                    nextFloatingQuickIds.length === 0
                      ? [...DEFAULT_FLOATING_BAR_ACTIONS]
                      : settings.floatingBarActions;
                  const nextTemplates = cat
                    ? (settings.taskTemplates || []).map((tpl) =>
                        tpl.category.toLowerCase() === cat.name.toLowerCase() &&
                        (tpl.subcategory || '').toLowerCase() === subName.toLowerCase()
                          ? { ...tpl, subcategory: '' }
                          : tpl
                      )
                    : settings.taskTemplates;
                  handleUpdateSettings({
                    categories: settings.categories.map((c) => {
                      if (c.id !== catId) return c;
                      const nextSubSnooze = { ...(c.subcategorySnoozeMinutes || {}) };
                      delete nextSubSnooze[subName];
                      return {
                        ...c,
                        subcategories: (c.subcategories || []).filter((s) => s !== subName),
                        subcategorySnoozeMinutes: nextSubSnooze,
                      };
                    }),
                    quickCategoryFilters: nextQuickFilters,
                    floatingBarQuickFilterIds: nextFloatingQuickIds,
                    floatingBarActions: nextFloatingActions,
                    taskTemplates: nextTemplates,
                  });
                  if (cat) {
                    if (
                      (filterCategory === 'all' ||
                        filterCategory.toLowerCase() === cat.name.toLowerCase()) &&
                      filterSubcategory.toLowerCase() === subName.toLowerCase()
                    ) {
                      setFilterSubcategory('all');
                    }
                    setTrashedTasks((prev) =>
                      prev.map((tr) =>
                        tr.category.toLowerCase() === cat.name.toLowerCase() &&
                        (tr.subcategory || '').toLowerCase() === subName.toLowerCase()
                          ? { ...tr, subcategory: '' }
                          : tr
                      )
                    );
                    const nowIso = new Date().toISOString();
                    const affected = tasks
                      .filter((t) => t.category === cat.name && t.subcategory === subName)
                      .map((t) => ({ ...t, subcategory: '', updatedAt: nowIso }));
                    if (affected.length > 0) {
                      const affectedMap = new Map(affected.map((t) => [t.id, t]));
                      setTasks((prev) => prev.map((t) => affectedMap.get(t.id) || t));
                      if (user) {
                        affected.forEach((nt) =>
                          trackCloudWrite(updateTaskDetailsInCloud(user.uid, nt), 'Hapus subkategori')
                        );
                      }
                    }
                  }
                }}
                onUpdateCategorySnooze={(catId, minutes) => {
                  handleUpdateSettings({
                    categories: settings.categories.map((c) => {
                      if (c.id !== catId) return c;
                      const nextCat = { ...c };
                      if (minutes && minutes > 0) {
                        nextCat.snoozeMinutes = Math.max(1, Math.min(10080, Math.round(minutes)));
                      } else {
                        delete nextCat.snoozeMinutes;
                      }
                      return nextCat;
                    }),
                  });
                  showToast(
                    'Waktu Tunda Kategori Disimpan',
                    minutes ? formatSnoozeLabel(minutes) : 'Mengikuti pengaturan global',
                    'success'
                  );
                }}
                onUpdateSubcategorySnooze={(catId, subName, minutes) => {
                  handleUpdateSettings({
                    categories: settings.categories.map((c) => {
                      if (c.id !== catId) return c;
                      const nextMap = { ...(c.subcategorySnoozeMinutes || {}) };
                      if (minutes && minutes > 0) {
                        nextMap[subName] = Math.max(1, Math.min(10080, Math.round(minutes)));
                      } else {
                        delete nextMap[subName];
                      }
                      return { ...c, subcategorySnoozeMinutes: nextMap };
                    }),
                  });
                  showToast(
                    `Waktu Tunda "${subName}" Disimpan`,
                    minutes ? formatSnoozeLabel(minutes) : 'Mengikuti kategori/global',
                    'success'
                  );
                }}
                onAddCategoryTag={(catId, rawTag) => {
                  const clean = normalizeTag(rawTag);
                  if (!clean) return;
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId
                        ? { ...c, tags: sanitizeTagList([...(c.tags || []), clean]) }
                        : c
                    ),
                  });
                  showToast('Hashtag Ditambahkan', `#${clean}`, 'success');
                }}
                onDeleteCategoryTag={(catId, tag) => {
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId
                        ? { ...c, tags: (c.tags || []).filter((t) => t !== tag) }
                        : c
                    ),
                  });
                }}
                knownTags={knownTags}
                onAddManagedTag={handleAddManagedTag}
                onRenameManagedTag={handleRenameManagedTag}
                onDeleteManagedTag={handleDeleteManagedTag}
                onFilterByTagInTasks={(tag) => {
                  setCurrentView('tasks');
                  setFilterTag(tag);
                  setTaskPage(1);
                }}
                onAddNotifTemplate={(val, unit) => {
                  if (settings.notificationTemplates.length >= MAX_NOTIF_TEMPLATES) {
                    showToast('Batas Template Pengingat', `Maksimal ${MAX_NOTIF_TEMPLATES} template.`, 'warning');
                    return;
                  }
                  const safeVal = Math.max(1, Math.min(3650, Math.round(val || 1)));
                  const key = `${unit === 'days' ? 'H-' : ''}${safeVal}${
                    unit === 'days' ? '' : unit === 'hours' ? 'h' : 'm'
                  }`;
                  const label =
                    unit === 'days'
                      ? `H-${safeVal} (${safeVal} Hari Sebelum)`
                      : `${safeVal} ${unit === 'hours' ? 'Jam' : 'Menit'} Sebelum`;
                  if (settings.notificationTemplates.some((t) => t.key === key)) {
                    showToast('Template sudah ada', label, 'warning');
                    return;
                  }
                  handleUpdateSettings({
                    notificationTemplates: [
                      ...settings.notificationTemplates,
                      {
                        id: uid('nt'),
                        key,
                        label,
                        unit,
                        value: safeVal,
                        enabled: true,
                        defaultChecked: false,
                        system: false,
                      },
                    ],
                  });
                  showToast('Template Ditambahkan', label, 'success');
                }}
                onToggleNotifTemplateFlag={(id, field, val) => {
                  handleUpdateSettings({
                    notificationTemplates: settings.notificationTemplates.map((t) =>
                      t.id === id ? { ...t, [field]: val } : t
                    ),
                  });
                }}
                onDeleteNotifTemplate={(id) => {
                  handleUpdateSettings({
                    notificationTemplates: settings.notificationTemplates.filter(
                      (t) => t.id !== id
                    ),
                  });
                }}
                onUpdateSettings={handleUpdateSettings}
                apkUpdateChecking={apkUpdateChecking}
                availableApkUpdate={availableApkUpdate}
                apkUpdateLastCheckedAt={apkUpdateLastCheckedAt}
                apkUpdateError={apkUpdateError}
                webSwUpdateAvailable={webSwUpdateAvailable}
                dismissedWebVersion={dismissedWebVersion}
                onClearDismissedWebVersion={() => {
                  clearDismissedWebUpdateVersion();
                  setDismissedWebVersion('');
                }}
                onCheckApkUpdate={handleCheckApkUpdate}
                onOpenApkUpdateModal={() => setApkUpdateModalOpen(true)}
                onOpenChangelogModal={() => setChangelogModalOpen(true)}
                onRequestPushPermission={handleRequestPushPermission}
                onTestUrgentPush={handleTestUrgentPush}
                onTestReminderPush={handleTestReminderPush}
                bgPushStatus={bgPushStatus}
                onActivateBackgroundPush={handleActivateBackgroundPush}
                onOpenTemplateModal={() => setTemplateModalOpen(true)}
                onOpenQuickPresetModal={() => setPresetModalOpen(true)}
                onOpenQuickCategoryFilterModal={() => setQuickCatFilterModalOpen(true)}
                detailCategoryName={settingsDetailCategoryName}
                onDetailCategoryNameChange={setSettingsDetailCategoryName}
                detailCategoryZIndex={getOverlayZIndex('settingsDetailCategory')}
                registerInlineCancel={registerInlineCancel}
                onOpenExportPreview={(type, title, scope, author) =>
                  setExportPreview({ open: true, type, title, scope, author })
                }
                onDownloadExcelTemplate={downloadExcelImportTemplate}
                onImportExcelFile={async (file) => {
                  try {
                    const parsedTasks = await parseExcelImportFile(file);
                    const imported = user
                      ? parsedTasks.map((t) => ({ ...t, ownerId: user.uid }))
                      : parsedTasks;
                    setTasks((prev) => [...imported, ...prev]);
                    if (user) {
                      for (const t of imported) {
                        await createTaskInCloud(user.uid, t).catch((err) =>
                          trackCloudWrite(Promise.reject(err), 'Impor Excel ke Cloud')
                        );
                      }
                    }
                    showToast('Impor Excel Berhasil', `${imported.length} tugas ditambahkan.`, 'success');
                  } catch (err) {
                    showToast(
                      'Gagal Impor Excel',
                      err instanceof Error ? err.message : '',
                      'danger'
                    );
                  }
                }}
                onRunFullBackup={runFullBackup}
                onPickBackupFolder={async () => {
                  const win = window as unknown as {
                    showDirectoryPicker?: (opts: {
                      mode: string;
                    }) => Promise<FileSystemDirectoryHandle>;
                  };
                  if (!win.showDirectoryPicker) {
                    showToast('Info', 'Browser ini mengunduh backup ke folder Downloads.', 'info');
                    return;
                  }
                  try {
                    const h = await win.showDirectoryPicker({ mode: 'readwrite' });
                    setBackupDirHandle(h);
                    await saveBackupDirHandle(h);
                    handleUpdateSettings({ backupFolderName: h.name || 'Folder Terpilih' });
                  } catch {
                    // User cancelled picker
                  }
                }}
                onClearBackupFolder={async () => {
                  setBackupDirHandle(null);
                  await saveBackupDirHandle(null);
                  handleUpdateSettings({ backupFolderName: '' });
                }}
                onRestoreInternalBackup={(id) => {
                  const b = internalBackups.find((x) => x.id === id);
                  if (!b) return;
                  setConfirmDialog({
                    open: true,
                    title: 'Pulihkan Backup Internal?',
                    description: `Pulihkan data dari snapshot ${new Date(
                      b.createdAt
                    ).toLocaleString('id-ID')} (${b.taskCount} tugas)?`,
                    confirmLabel: 'Restore Data',
                    onConfirm: async () => {
                      await runFullBackup('Sebelum Restore', false);
                      const sanitized = sanitizeImportedPayload(b.snapshot, user?.uid ?? null);
                      setTasks(sanitized.tasks);
                      setTrashedTasks(sanitized.trashedTasks || []);
                      setCompletedHistory(sanitized.completedHistory);
                      setArchivedHistory(sanitized.archivedHistory || []);
                      setActivityLogs(sanitized.activityLogs);
                      setDeletedIds(sanitized.deletedIds);
                      setSentNotifications(sanitized.sentNotifications);
                      setInAppNotifications(sanitized.inAppNotifications);
                      const restoredSnoozes = sanitized.activeSnoozes || [];
                      replaceActiveSnoozes(restoredSnoozes, true);
                      setSettings(sanitized.settings);
                      let cloudSyncOk = true;
                      if (user) {
                        setCloudStatus('syncing');
                        try {
                          await syncRestoredWorkspaceToCloud(
                            user.uid,
                            sanitized,
                            sanitized.settings
                          );
                          await syncNotificationsToCloud(
                            user.uid,
                            sanitized.settings,
                            sanitized.inAppNotifications,
                            sanitized.notificationsClearedAt ?? null,
                            sanitized.sentNotifications,
                            restoredSnoozes
                          );
                          setCloudStatus('synced');
                        } catch (err) {
                          cloudSyncOk = false;
                          trackCloudWrite(Promise.reject(err), 'Restore ke Cloud');
                        }
                      }
                      if (cloudSyncOk) {
                        showToast('Restore Berhasil', '', 'success');
                      } else {
                        showToast(
                          'Restore Lokal Berhasil',
                          'Data lokal dipulihkan, tetapi sinkronisasi ke cloud gagal. Coba sinkronkan ulang.',
                          'warning'
                        );
                      }
                    },
                  });
                }}
                onDownloadInternalBackup={(id) => {
                  const b = internalBackups.find((x) => x.id === id);
                  if (!b) return;
                  downloadBlob(
                    new Blob([JSON.stringify(b.snapshot, null, 2)], {
                      type: 'application/json',
                    }),
                    `TaskFlow_Snapshot_${b.createdAt.slice(0, 16).replace(/[:]/g, '-')}.json`
                  );
                }}
                onDeleteInternalBackup={async (id) => {
                  const next = internalBackups.filter((x) => x.id !== id);
                  setInternalBackups(next);
                  await saveLocalBackups(next);
                }}
                onImportJsonBackup={async (file) => {
                  try {
                    if (file.size > 10 * 1024 * 1024) {
                      throw new Error('Ukuran file JSON melebihi batas maksimal 10 MB.');
                    }
                    const rawParsed = JSON.parse(await file.text()) as unknown;
                    const sanitized = sanitizeImportedPayload(rawParsed, user?.uid ?? null);
                    setConfirmDialog({
                      open: true,
                      title: 'Pulihkan dari File Backup JSON?',
                      description: `Data saat ini akan diganti dengan ${sanitized.tasks.length} tugas dan ${sanitized.completedHistory.length} riwayat selesai dari file JSON. Snapshot data saat ini akan disimpan otomatis sebelum restore.`,
                      confirmLabel: 'Restore File JSON',
                      onConfirm: async () => {
                        await runFullBackup('Sebelum Restore File', false);
                        setTasks(sanitized.tasks);
                        setTrashedTasks(sanitized.trashedTasks || []);
                        setCompletedHistory(sanitized.completedHistory);
                        setArchivedHistory(sanitized.archivedHistory || []);
                        setActivityLogs(sanitized.activityLogs);
                        setDeletedIds(sanitized.deletedIds);
                        setSentNotifications(sanitized.sentNotifications);
                        setInAppNotifications(sanitized.inAppNotifications);
                        const restoredSnoozes = sanitized.activeSnoozes || [];
                        replaceActiveSnoozes(restoredSnoozes, true);
                        setSettings(sanitized.settings);
                        let cloudSyncOk = true;
                        if (user) {
                          setCloudStatus('syncing');
                          try {
                            await syncRestoredWorkspaceToCloud(
                              user.uid,
                              sanitized,
                              sanitized.settings
                            );
                            await syncNotificationsToCloud(
                              user.uid,
                              sanitized.settings,
                              sanitized.inAppNotifications,
                              sanitized.notificationsClearedAt ?? null,
                              sanitized.sentNotifications,
                              restoredSnoozes
                            );
                            setCloudStatus('synced');
                          } catch (err) {
                            cloudSyncOk = false;
                            trackCloudWrite(Promise.reject(err), 'Restore JSON ke Cloud');
                          }
                        }
                        if (cloudSyncOk) {
                          showToast('Restore File Berhasil', '', 'success');
                        } else {
                          showToast(
                            'Restore Lokal Berhasil',
                            'File JSON dipulihkan di lokal, tetapi sinkronisasi ke cloud gagal.',
                            'warning'
                          );
                        }
                      },
                    });
                  } catch (err) {
                    showToast(
                      'Gagal Restore File',
                      err instanceof Error ? err.message : 'Format JSON tidak valid.',
                      'danger'
                    );
                  }
                }}
              />
            )}
          </main>
        </div>
      </div>

      {/* Modals */}
      <TaskModal
        open={taskModalOpen}
        editingTask={editingTask}
        prefillDate={prefillDate}
        prefillDraft={taskPrefillDraft}
        categories={settings.categories}
        templates={settings.notificationTemplates}
        knownTags={knownTags}
        defaultTimeConfig={quickAddDefaultTimeConfig}
        deadlineSnoozeMinutes={settings.deadlineSnoozeMinutes ?? 15}
        reminderSnoozeMinutes={settings.reminderSnoozeMinutes ?? 60}
        onQuickCreateCategory={handleQuickCreateCategory}
        onQuickCreateSubcategory={handleQuickCreateSubcategory}
        zIndex={getOverlayZIndex('taskModal')}
        registerInlineCancel={registerInlineCancel}
        onClose={() => {
          launchedFromWidgetRef.current = null;
          setTaskModalOpen(false);
          setTaskPrefillDraft(null);
        }}
        onSave={handleSaveTask}
      />

      <QuickAddBar
        variant="sheet"
        open={quickSheetOpen}
        onClose={() => {
          launchedFromWidgetRef.current = null;
          setQuickSheetOpen(false);
        }}
        initialText={quickSheetInitial.title}
        initialDescription={quickSheetInitial.description}
        defaultDatePreset="none"
        categories={settings.categories}
        knownTags={knownTags}
        quickPresets={settings.quickAddPresets}
        defaultTimeConfig={quickAddDefaultTimeConfig}
        zIndex={getOverlayZIndex('quickSheet')}
        onQuickCreate={handleQuickCreate}
        onOpenFullModal={handleOpenFullModalFromQuick}
        onOpenPresetModal={() => {
          setPresetModalOpen(true);
        }}
      />

      <QuickPresetModal
        open={presetModalOpen}
        presets={settings.quickAddPresets}
        categories={settings.categories}
        knownTags={knownTags}
        zIndex={getOverlayZIndex('presetModal')}
        onClose={() => setPresetModalOpen(false)}
        onSavePresets={(nextPresets) => {
          handleUpdateSettings({ quickAddPresets: nextPresets });
          showToast('Tombol Catat Cepat Disimpan', 'Susunan kustom aktif.', 'success');
        }}
      />

      <QuickCategoryFilterModal
        open={quickCatFilterModalOpen}
        categories={settings.categories}
        filters={settings.quickCategoryFilters || []}
        zIndex={getOverlayZIndex('quickCatFilterModal')}
        currentActiveFilters={currentActiveFiltersSnapshot}
        knownTags={knownTags}
        onClose={() => setQuickCatFilterModalOpen(false)}
        onSave={(nextFilters) => {
          const validEnabledIds = new Set(
            nextFilters.filter((q) => q.enabled).map((q) => q.id)
          );
          const nextFloatingQuickIds = (settings.floatingBarQuickFilterIds || []).filter((id) =>
            validEnabledIds.has(id)
          );
          const nextFloatingActions =
            (settings.floatingBarActions || []).length === 0 &&
            nextFloatingQuickIds.length === 0
              ? [...DEFAULT_FLOATING_BAR_ACTIONS]
              : settings.floatingBarActions;
          handleUpdateSettings({
            quickCategoryFilters: nextFilters,
            floatingBarQuickFilterIds: nextFloatingQuickIds,
            floatingBarActions: nextFloatingActions,
          });
          showToast('Preset Tombol Filter Disimpan', '', 'success');
        }}
      />

      <TemplateModal
        open={templateModalOpen}
        templates={settings.taskTemplates || []}
        categories={settings.categories}
        zIndex={getOverlayZIndex('templateModal')}
        registerInlineCancel={registerInlineCancel}
        onClose={() => setTemplateModalOpen(false)}
        onUseTemplateInstant={handleUseTemplateInstant}
        onUseTemplateInEditor={handleUseTemplateInEditor}
        onSaveTemplate={(tpl) => {
          handleUpdateSettings({
            taskTemplates: [tpl, ...(settings.taskTemplates || [])].slice(0, MAX_TASK_TEMPLATES),
          });
          showToast('Template Disimpan', tpl.name, 'success');
        }}
        onDeleteTemplate={(tplId) => {
          handleUpdateSettings({
            taskTemplates: (settings.taskTemplates || []).filter((t) => t.id !== tplId),
          });
          showToast('Template Dihapus', '', 'info');
        }}
      />

      <NotificationCenterModal
        open={notifModalOpen}
        notifications={inAppNotifications}
        activeSnoozes={activeSnoozes}
        tasks={tasks}
        categories={settings.categories}
        permissionStatus={pushPermission}
        deadlineSnoozeMinutes={settings.deadlineSnoozeMinutes ?? 15}
        reminderSnoozeMinutes={settings.reminderSnoozeMinutes ?? 60}
        zIndex={getOverlayZIndex('notifModal')}
        onClose={() => setNotifModalOpen(false)}
        onRequestPermission={handleRequestPushPermission}
        onTestUrgentPush={handleTestUrgentPush}
        onTestReminderPush={handleTestReminderPush}
        onClearAll={handleClearAllNotifications}
        onCompleteTaskFromNotif={(taskId) => {
          handleToggleTaskComplete(taskId);
          setNotifModalOpen(false);
        }}
        onSnoozeNotification={handleSnoozeNotification}
        onExtendSnooze={handleExtendSnooze}
        onCancelSnooze={handleCancelSnooze}
        onOpenAppUpdate={() => setApkUpdateModalOpen(true)}
      />

      <ApkUpdateModal
        open={apkUpdateModalOpen}
        updateInfo={availableApkUpdate}
        checking={apkUpdateChecking}
        errorMsg={apkUpdateError}
        webSwUpdateAvailable={webSwUpdateAvailable}
        dismissedWebVersion={dismissedWebVersion}
        zIndex={getOverlayZIndex('apkUpdateModal')}
        onClose={() => setApkUpdateModalOpen(false)}
        onRecheck={() => void handleCheckApkUpdate(true)}
        onApplyWebUpdate={() => void applyWebAppUpdateReload()}
        onDismissWebVersion={(ver) => {
          dismissWebUpdateVersion(ver);
          setDismissedWebVersion(ver);
          showToast('Notifikasi Versi Diabaikan', `Versi v${ver} tidak akan diingatkan otomatis lagi.`, 'info');
        }}
      />

      <ExportPreviewModal
        open={exportPreview.open}
        type={exportPreview.type}
        title={exportPreview.title}
        scope={exportPreview.scope}
        author={exportPreview.author}
        tasksToPrint={getExportTasks(exportPreview.scope)}
        completedHistory={completedHistory}
        zIndex={getOverlayZIndex('exportPreview')}
        onClose={() => setExportPreview((p) => ({ ...p, open: false }))}
        onConfirmDownload={async () => {
          if (exportPreview.type === 'excel') {
            await exportTasksToExcel({
              title: exportPreview.title,
              scope: exportPreview.scope,
              tasksToPrint: getExportTasks(exportPreview.scope),
              completedHistory,
            });
            showToast('Ekspor Excel Berhasil', '', 'success');
          } else if (exportPreview.type === 'pdf') {
            exportTasksToPdf({
              title: exportPreview.title,
              scope: exportPreview.scope,
              author: exportPreview.author,
              tasksToPrint: getExportTasks(exportPreview.scope),
              completedHistory,
            });
            showToast('Ekspor PDF Berhasil', '', 'success');
          }
          setExportPreview((p) => ({ ...p, open: false }));
        }}
      />

      <CommandPaletteModal
        open={commandPaletteOpen}
        zIndex={getOverlayZIndex('commandPalette')}
        onClose={() => setCommandPaletteOpen(false)}
        tasks={tasks}
        categories={settings.categories}
        managedTags={settings.managedTags || []}
        trashedCount={trashedTasks.length}
        theme={settings.theme}
        isCalendarConnected={Boolean(calendarAccessToken)}
        onNavigate={(view) => {
          if (view === 'myday') setMyDayFocusScope('all');
          setCurrentView(view);
        }}
        onOpenNewTask={() => {
          setEditingTaskId(null);
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setTaskModalOpen(true);
        }}
        onOpenQuickAdd={() => {
          setQuickSheetInitial({ title: '', description: '' });
          setQuickSheetOpen(true);
        }}
        onOpenDigest={() => setDigestModalOpen(true)}
        onOpenHashtagProgress={() => setHashtagProgressOpen(true)}
        onOpenHashtagManager={() => setHashtagManagerOpen(true)}
        onOpenTrash={() => setTrashModalOpen(true)}
        onToggleTheme={toggleTheme}
        onRunCalendarSync={handleOpenTwoWaySync}
        onSelectTagFilter={(tag) => {
          setCurrentView('tasks');
          setFilterTag(tag);
          setTaskPage(1);
        }}
        onEditTask={(id) => {
          setEditingTaskId(id);
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setTaskModalOpen(true);
        }}
        onToggleCompleteTask={handleToggleTaskComplete}
        onMoveTaskTomorrow={handleMoveToTomorrow}
      />

      <DailyDigestModal
        open={digestModalOpen}
        zIndex={getOverlayZIndex('digestModal')}
        onClose={() => setDigestModalOpen(false)}
        tasks={tasks}
        categories={settings.categories}
        onEditTask={(id) => {
          setEditingTaskId(id);
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setTaskModalOpen(true);
        }}
        onSmartReschedule={handleSmartReschedule}
      />

      <HashtagProgressView
        open={hashtagProgressOpen}
        zIndex={getOverlayZIndex('hashtagProgress')}
        onClose={() => setHashtagProgressOpen(false)}
        tasks={tasks}
        completedHistory={completedHistory}
        archivedHistory={archivedHistory}
        categories={settings.categories}
        onOpenManager={() => setHashtagManagerOpen(true)}
        onFilterByTagInTasks={(tag) => {
          setCurrentView('tasks');
          setFilterTag(tag);
          setTaskPage(1);
          setHashtagProgressOpen(false);
        }}
        onToggleCompleteTask={handleToggleTaskComplete}
        onEditTask={(id) => {
          setEditingTaskId(id);
          setPrefillDate(null);
          setTaskPrefillDraft(null);
          setTaskModalOpen(true);
        }}
      />

      <HashtagManagerModal
        open={hashtagManagerOpen}
        zIndex={getOverlayZIndex('hashtagManager')}
        onClose={() => setHashtagManagerOpen(false)}
        knownTags={knownTags}
        tasks={tasks}
        completedHistory={completedHistory}
        archivedHistory={archivedHistory}
        categories={settings.categories}
        onAddTag={handleAddManagedTag}
        onRenameTag={handleRenameManagedTag}
        onDeleteTag={handleDeleteManagedTag}
        onFilterByTagInTasks={(tag) => {
          setCurrentView('tasks');
          setFilterTag(tag);
          setTaskPage(1);
          setHashtagManagerOpen(false);
          setHashtagProgressOpen(false);
        }}
      />

      <TrashModal
        open={trashModalOpen}
        zIndex={getOverlayZIndex('trashModal')}
        onClose={() => setTrashModalOpen(false)}
        trashedTasks={trashedTasks}
        categories={settings.categories}
        onRestoreTask={(id) => handleRestoreFromTrash(id)}
        onPermanentDeleteTask={handlePermanentDeleteFromTrash}
        onEmptyTrash={handleEmptyTrash}
      />

      <CalendarSyncPlanModal
        plan={twoWaySyncPlan}
        calendars={calendars}
        zIndex={getOverlayZIndex('twoWaySync')}
        onClose={() => setTwoWaySyncPlan(null)}
        onExecute={handleExecuteTwoWaySync}
      />

      <ConfirmModal
        dialog={confirmDialog}
        busy={confirmBusy}
        zIndex={getOverlayZIndex('confirm')}
        onClose={() => {
          lastExitBackAtRef.current = 0;
          setConfirmDialog(null);
        }}
      />

      <ChangelogModal
        open={changelogModalOpen}
        zIndex={getOverlayZIndex('changelogModal')}
        installHistory={versionInstallHistory}
        latestRemoteRelease={
          availableApkUpdate
            ? {
                version: availableApkUpdate.latestVersion,
                releaseNotes: availableApkUpdate.releaseNotes,
                publishedAt: availableApkUpdate.publishedAt,
              }
            : null
        }
        onClose={() => setChangelogModalOpen(false)}
      />

      <DailySyncGateOverlay
        open={
          dailySyncOverlay.open ||
          (hydrated &&
            !authResolved &&
            Boolean(lastOwnerUidRef.current) &&
            lastDailySyncDateRef.current !== currentDateKey)
        }
        phase={dailySyncOverlay.open ? dailySyncOverlay.phase : 'checking_auth'}
        attempt={dailySyncOverlay.attempt}
        maxAttempts={dailySyncOverlay.maxAttempts}
        statusMessage={
          dailySyncOverlay.open
            ? dailySyncOverlay.message
            : 'Memverifikasi sesi akun untuk sinkronisasi harian...'
        }
      />

      <OfflineIndicator />

      {/* Customizable Scroll Floating Navigation Bar (Daftar Tugas & Fokus Hari Ini) */}
      {(currentView === 'tasks' || currentView === 'myday') &&
        scrolledPastTasksHeader &&
        settings.floatingBarEnabled !== false &&
        activeOverlayCount === 0 &&
        (() => {
          const CANONICAL_FLOATING_BAR_ORDER: FloatingBarActionId[] = [
            'bulk',
            'density',
            'viewMode',
            'filterPanel',
            'overdue',
            'today',
            'tomorrow',
            'dayAfterTomorrow',
            'inbox',
            'quickAdd',
            'reset',
            'pagination',
            'scrollTop',
          ];
          const quickFilterSelectedIds = new Set(settings.floatingBarQuickFilterIds || []);
          const quickFilterButtons = (settings.quickCategoryFilters || [])
            .filter((q) => q.enabled && quickFilterSelectedIds.has(q.id))
            .sort((a, b) => a.order - b.order);

          const enabledSet = new Set<FloatingBarActionId>(
            Array.isArray(settings.floatingBarActions)
              ? settings.floatingBarActions.length > 0 || quickFilterButtons.length > 0
                ? settings.floatingBarActions
                : DEFAULT_FLOATING_BAR_ACTIONS
              : DEFAULT_FLOATING_BAR_ACTIONS
          );
          const tasksOnlyIds = new Set<FloatingBarActionId>([
            'bulk',
            'viewMode',
            'filterPanel',
            'inbox',
            'pagination',
          ]);
          const hasActiveTaskPagination =
            currentView === 'tasks' &&
            taskViewMode !== 'kanban' &&
            filteredTasks.length > 0 &&
            shouldUsePagination &&
            taskPageSize !== 0 &&
            totalTaskPages > 1;
          const actions = CANONICAL_FLOATING_BAR_ORDER.filter(
            (id) =>
              enabledSet.has(id) &&
              (currentView === 'tasks' || !tasksOnlyIds.has(id)) &&
              (id !== 'pagination' || hasActiveTaskPagination)
          );

          const showLabels = settings.floatingBarShowLabels !== false;
          const btnBasePad = showLabels
            ? 'h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs justify-center'
            : 'h-8 sm:h-9 px-2.5 text-[11px] sm:text-xs justify-center';

          const renderActionButton = (actionId: FloatingBarActionId) => {
            switch (actionId) {
              case 'bulk':
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() =>
                      setBulkSelectMode((v) => {
                        if (v) setSelectedTaskIds([]);
                        return !v;
                      })
                    }
                    title="Pilih Banyak (Bulk)"
                    aria-label="Pilih Banyak"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      bulkSelectMode || selectedTaskIds.length > 0
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Pilih</span>
                  </button>
                );
              case 'density': {
                const activeDensity = currentView === 'myday' ? myDayDensity : taskDensity;
                const toggleActiveDensity = () => {
                  if (currentView === 'myday') {
                    setMyDayDensity((d) => (d === 'normal' ? 'compact' : 'normal'));
                  } else {
                    setTaskDensity((d) => (d === 'normal' ? 'compact' : 'normal'));
                  }
                };
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={toggleActiveDensity}
                    title={activeDensity === 'compact' ? 'Ubah ke Mode Normal' : 'Ubah ke Mode Padat'}
                    aria-label={activeDensity === 'compact' ? 'Mode Normal' : 'Mode Padat'}
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      activeDensity === 'compact'
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400'
                    }`}
                  >
                    <Rows3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>
                      {activeDensity === 'compact' ? 'Padat' : 'Normal'}
                    </span>
                  </button>
                );
              }
              case 'viewMode':
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() =>
                      setTaskViewMode((m) => (m === 'list' ? 'kanban' : 'list'))
                    }
                    title={taskViewMode === 'kanban' ? 'Tampilan Daftar' : 'Tampilan Kanban'}
                    aria-label={taskViewMode === 'kanban' ? 'Tampilan Daftar' : 'Tampilan Kanban'}
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      taskViewMode === 'kanban'
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    {taskViewMode === 'kanban' ? (
                      <LayoutList className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    ) : (
                      <Columns3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    )}
                    <span className={showLabels ? '' : 'sr-only'}>
                      {taskViewMode === 'kanban' ? 'Daftar' : 'Kanban'}
                    </span>
                  </button>
                );
              case 'filterPanel':
                return (
                  <button
                    key={actionId}
                    type="button"
                      onClick={() => {
                        setFilterSectionOpen(true);
                        tasksControlBarRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                    title="Buka Panel Filter"
                    aria-label="Filter"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400 font-semibold cursor-pointer transition-colors`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Filter</span>
                  </button>
                );
              case 'overdue': {
                const isOverdueOn =
                  currentView === 'myday'
                    ? myDayFocusScope === 'overdue'
                    : filterStatus === 'overdue';
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      if (currentView === 'myday') {
                        setMyDayFocusScope((s) => (s === 'overdue' ? 'all' : 'overdue'));
                      } else {
                        setFilterStatus((s) => (s === 'overdue' ? 'active' : 'overdue'));
                        setTaskPage(1);
                      }
                    }}
                    title="Filter Cepat Tugas Terlambat/Terlewat"
                    aria-label="Filter Terlambat/Terlewat"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      isOverdueOn
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-400'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Terlambat/Terlewat</span>
                  </button>
                );
              }
              case 'today': {
                const isTodayOn =
                  currentView === 'myday'
                    ? myDayFocusScope === 'today'
                    : filterStatus === 'today';
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      if (currentView === 'myday') {
                        setMyDayFocusScope((s) => (s === 'today' ? 'all' : 'today'));
                      } else {
                        setFilterStatus((s) => (s === 'today' ? 'active' : 'today'));
                        setTaskPage(1);
                      }
                    }}
                    title="Filter Tugas Hari Ini"
                    aria-label="Hari Ini"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      isTodayOn
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Hari Ini</span>
                  </button>
                );
              }
              case 'tomorrow': {
                const isTomorrowOn = currentView === 'tasks' && filterStatus === 'tomorrow';
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      if (currentView === 'myday') {
                        setCurrentView('tasks');
                        setFilterStatus('tomorrow');
                      } else {
                        setFilterStatus((s) => (s === 'tomorrow' ? 'active' : 'tomorrow'));
                      }
                      setTaskPage(1);
                    }}
                    title="Filter Tugas Besok"
                    aria-label="Besok"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      isTomorrowOn
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400'
                    }`}
                  >
                    <CalendarClock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Besok</span>
                  </button>
                );
              }
              case 'dayAfterTomorrow': {
                const isLusaOn =
                  currentView === 'tasks' && filterStatus === 'day_after_tomorrow';
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      if (currentView === 'myday') {
                        setCurrentView('tasks');
                        setFilterStatus('day_after_tomorrow');
                      } else {
                        setFilterStatus((s) =>
                          s === 'day_after_tomorrow' ? 'active' : 'day_after_tomorrow'
                        );
                      }
                      setTaskPage(1);
                    }}
                    title="Filter Tugas Lusa"
                    aria-label="Lusa"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      isLusaOn
                        ? 'bg-violet-600 border-violet-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-violet-400'
                    }`}
                  >
                    <CalendarDays className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Lusa</span>
                  </button>
                );
              }
              case 'inbox':
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      setFilterNeedsDetails((v) => !v);
                      setTaskPage(1);
                    }}
                    title="Filter Cepat Input Cepat"
                    aria-label="Filter Input Cepat"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                      filterNeedsDetails
                        ? 'bg-amber-600 border-amber-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-400'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Input Cepat</span>
                  </button>
                );
              case 'quickAdd':
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      setQuickSheetInitial({ title: '', description: '' });
                      setQuickSheetOpen(true);
                    }}
                    title="Buka Catat Cepat"
                    aria-label="Catat Cepat"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border border-indigo-600 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer transition-colors`}
                  >
                    <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Catat</span>
                  </button>
                );
              case 'reset':
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => {
                      if (currentView === 'myday') {
                        setMyDayFocusScope('all');
                      } else {
                        resetFilters();
                      }
                    }}
                    title="Reset Filter"
                    aria-label="Reset Filter"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 font-semibold cursor-pointer transition-colors`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? '' : 'sr-only'}>Reset</span>
                  </button>
                );
              case 'pagination':
                return (
                  <div
                    key={actionId}
                    className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden"
                  >
                    <button
                      type="button"
                      disabled={safeTaskPage <= 1}
                      onClick={() => handleTaskPageChange(safeTaskPage - 1)}
                      title="Halaman Sebelumnya"
                      aria-label="Halaman Sebelumnya"
                      className={`inline-flex items-center gap-1 ${btnBasePad} font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors`}
                    >
                      <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                      <span className={showLabels ? 'hidden sm:inline' : 'sr-only'}>Prev</span>
                    </button>
                    <span className="h-8 sm:h-9 px-2 border-x border-slate-200 dark:border-slate-700 inline-flex items-center text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      {safeTaskPage}/{totalTaskPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeTaskPage >= totalTaskPages}
                      onClick={() => handleTaskPageChange(safeTaskPage + 1)}
                      title="Halaman Berikutnya"
                      aria-label="Halaman Berikutnya"
                      className={`inline-flex items-center gap-1 ${btnBasePad} font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/70 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-colors`}
                    >
                      <span className={showLabels ? 'hidden sm:inline' : 'sr-only'}>Next</span>
                      <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    </button>
                  </div>
                );
              case 'scrollTop':
                return (
                  <button
                    key={actionId}
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    title="Gulir ke Atas"
                    aria-label="Gulir ke Atas"
                    className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400 font-semibold cursor-pointer transition-colors`}
                  >
                    <ArrowUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className={showLabels ? 'hidden sm:inline' : 'sr-only'}>Atas</span>
                  </button>
                );
            }
          };

          const isMobileTop = floatingBarMobilePos === 'top';
          const positionClasses = isMobileTop
            ? 'top-[calc(4rem+env(safe-area-inset-top))] bottom-auto'
            : 'bottom-[calc(7.85rem+env(safe-area-inset-bottom))]';

          const handleFloatingPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
            if (typeof window === 'undefined' || window.innerWidth >= 640 || e.button > 0) return;
            const targetEl = e.target as HTMLElement | null;
            const onGrip = Boolean(targetEl?.closest('[data-floating-grip="true"]'));
            const pointerId = e.pointerId;
            const startY = e.clientY;
            const holdDelay = onGrip ? 70 : 210;
            const el = e.currentTarget;
            const timer = window.setTimeout(() => {
              const cur = floatingDragRef.current;
              if (!cur || cur.pointerId !== pointerId) return;
              cur.engaged = true;
              setIsFloatingDragging(true);
              setFloatingDropPreview(cur.startPos);
              try {
                el.setPointerCapture(pointerId);
              } catch {
                // Ignore pointer capture restriction
              }
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(12);
              }
            }, holdDelay);
            floatingDragRef.current = {
              pointerId,
              startY,
              startPos: floatingBarMobilePos,
              engaged: false,
              holdTimer: timer,
            };
          };

          const handleFloatingPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
            const st = floatingDragRef.current;
            if (!st || st.pointerId !== e.pointerId) return;
            const rawDelta = e.clientY - st.startY;
            if (!st.engaged) {
              if (Math.abs(rawDelta) > 10) {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl?.closest('[data-floating-grip="true"]')) {
                  if (st.holdTimer !== null) {
                    window.clearTimeout(st.holdTimer);
                    st.holdTimer = null;
                  }
                  st.engaged = true;
                  setIsFloatingDragging(true);
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                } else {
                  if (st.holdTimer !== null) {
                    window.clearTimeout(st.holdTimer);
                    st.holdTimer = null;
                  }
                  floatingDragRef.current = null;
                  return;
                }
              } else {
                return;
              }
            }
            const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
            const maxUp = st.startPos === 'top' ? -28 : -(vh * 0.65);
            const maxDown = st.startPos === 'bottom' ? 28 : vh * 0.65;
            const clampedDelta = Math.max(maxUp, Math.min(maxDown, rawDelta));
            setFloatingDragY(clampedDelta);
            const nextZone: 'top' | 'bottom' =
              st.startPos === 'bottom'
                ? clampedDelta < -64
                  ? 'top'
                  : 'bottom'
                : clampedDelta > 64
                ? 'bottom'
                : 'top';
            setFloatingDropPreview(nextZone);
          };

          const finishFloatingDrag = (e: React.PointerEvent<HTMLDivElement>) => {
            const st = floatingDragRef.current;
            if (!st || st.pointerId !== e.pointerId) return;
            if (st.holdTimer !== null) {
              window.clearTimeout(st.holdTimer);
            }
            if (st.engaged) {
              suppressNextFloatingClickRef.current = true;
              window.setTimeout(() => {
                suppressNextFloatingClickRef.current = false;
              }, 160);
              const nextZone: 'top' | 'bottom' =
                floatingDropPreview ||
                (st.startPos === 'bottom' && e.clientY - st.startY < -64
                  ? 'top'
                  : st.startPos === 'top' && e.clientY - st.startY > 64
                  ? 'bottom'
                  : st.startPos);
              if (nextZone !== st.startPos) {
                setFloatingBarMobilePos(nextZone);
              }
            }
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // Ignore
            }
            floatingDragRef.current = null;
            setIsFloatingDragging(false);
            setFloatingDragY(0);
            setFloatingDropPreview(null);
          };

          return (
            <>
              {isFloatingDragging && (
                <>
                  <div
                    aria-hidden="true"
                    className={`fixed top-[calc(4rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-20 sm:hidden px-3 py-1 rounded-full border-2 border-dashed text-[11px] font-bold transition-all pointer-events-none ${
                      floatingDropPreview === 'top'
                        ? 'border-indigo-500 bg-indigo-50/95 dark:bg-indigo-950/90 text-indigo-700 dark:text-indigo-200 scale-105 shadow-md'
                        : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-400'
                    }`}
                  >
                    Lepas di Atas
                  </div>
                  <div
                    aria-hidden="true"
                    className={`fixed bottom-[calc(8.1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 sm:hidden px-3 py-1 rounded-full border-2 border-dashed text-[11px] font-bold transition-all pointer-events-none ${
                      floatingDropPreview === 'bottom'
                        ? 'border-indigo-500 bg-indigo-50/95 dark:bg-indigo-950/90 text-indigo-700 dark:text-indigo-200 scale-105 shadow-md'
                        : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 text-slate-400'
                    }`}
                  >
                    Lepas di Bawah
                  </div>
                </>
              )}
              <div
                className={`fixed ${positionClasses} left-3 right-3 sm:bottom-auto sm:top-[calc(4rem+env(safe-area-inset-top))] sm:left-1/2 lg:left-[calc(50%+8rem)] sm:right-auto sm:-translate-x-1/2 z-30 pointer-events-none flex justify-center sm:max-w-[calc(100vw-2rem)] lg:max-w-[calc(100vw-18rem)] transition-all duration-200`}
              >
                <div
                  onPointerDown={handleFloatingPointerDown}
                  onPointerMove={handleFloatingPointerMove}
                  onPointerUp={finishFloatingDrag}
                  onPointerCancel={finishFloatingDrag}
                  onClickCapture={(e) => {
                    if (suppressNextFloatingClickRef.current) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                  style={
                    floatingDragY !== 0
                      ? { transform: `translate3d(0, ${floatingDragY}px, 0) scale(1.02)` }
                      : isFloatingDragging
                      ? { transform: 'scale(1.02)' }
                      : undefined
                  }
                  className={`pointer-events-auto inline-flex flex-col items-center rounded-2xl border border-slate-300 dark:border-slate-600 ring-1 ring-slate-900/10 dark:ring-white/15 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xl max-w-full select-none ${
                    isFloatingDragging
                      ? 'touch-none ring-2 ring-indigo-500/70 shadow-2xl'
                      : 'transition-transform duration-200'
                  }`}
                >
                  <div
                    data-floating-grip="true"
                    title="Tahan & geser ke atas atau bawah untuk memindah posisi"
                    className="sm:hidden w-full flex items-center justify-center pt-1.5 pb-0.5 cursor-grab active:cursor-grabbing touch-none"
                  >
                    <span className="w-8 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
                  </div>
                  <div className="inline-flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-2.5 pb-2 pt-1 sm:px-3.5 sm:py-2 max-w-full">
                    {actions.map(renderActionButton)}
                    {quickFilterButtons.length > 0 && (
                      <>
                        <span
                          aria-hidden="true"
                          className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:inline-block"
                        />
                        {quickFilterButtons.map((qf) => {
                          const dotColor =
                            qf.color ||
                            (qf.category && qf.category !== 'all'
                              ? getCategoryColor(settings.categories, qf.category)
                              : '#6366f1');
                          const isActive = currentView === 'tasks' && isQuickFilterActive(qf);
                          return (
                            <button
                              key={`float_qf_${qf.id}`}
                              type="button"
                              onClick={() => {
                                if (currentView !== 'tasks') {
                                  setCurrentView('tasks');
                                }
                                handleApplyQuickFilter(qf);
                              }}
                              title={`Preset: ${qf.label}`}
                              aria-label={`Preset: ${qf.label}`}
                              className={`inline-flex items-center gap-1.5 ${btnBasePad} rounded-lg border font-semibold cursor-pointer transition-colors ${
                                isActive
                                  ? 'bg-slate-900 dark:bg-indigo-600 border-slate-900 dark:border-indigo-600 text-white shadow-xs ring-1 ring-slate-900/10'
                                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: dotColor }}
                              />
                              {qf.icon ? (
                                <QuickFilterIcon
                                  name={qf.icon}
                                  className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0"
                                />
                              ) : (
                                <Tag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                              )}
                              <span className={showLabels ? '' : 'sr-only'}>{qf.label}</span>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          );
        })()}

      {/* Mobile Floating Action Button (Thumb Zone Quick Capture) */}
      <button
        type="button"
        onClick={() => {
          setQuickSheetInitial({ title: '', description: '' });
          setQuickSheetOpen(true);
        }}
        aria-label="Catat Tugas Cepat"
        className="fixed bottom-[calc(4.45rem+env(safe-area-inset-bottom))] right-3 sm:right-5 z-30 lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold shadow-lg transition-all cursor-pointer min-h-[42px]"
      >
        <Zap className="w-4 h-4 shrink-0" />
        <span>Catat Cepat</span>
      </button>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Navigasi Utama HP"
        className="fixed bottom-0 left-0 right-0 z-30 lg:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(15,23,42,0.06)] dark:shadow-[0_-4px_18px_rgba(0,0,0,0.35)]"
      >
        <div className="grid grid-cols-5 items-center h-[58px] px-1 max-w-2xl mx-auto">
          {(
            [
              {
                id: 'myday',
                label: 'Fokus',
                icon: <Sun className="w-[19px] h-[19px] shrink-0" />,
                count: stats.todayFocus,
              },
              {
                id: 'tasks',
                label: 'Tugas',
                icon: <ClipboardList className="w-[19px] h-[19px] shrink-0" />,
                count: stats.active,
              },
              {
                id: 'calendar',
                label: 'Kalender',
                icon: <CalendarIcon className="w-[19px] h-[19px] shrink-0" />,
                count: stats.monthTasks,
              },
              {
                id: 'history',
                label: 'Riwayat',
                icon: <History className="w-[19px] h-[19px] shrink-0" />,
              },
              {
                id: 'settings',
                label: 'Setelan',
                icon: <Settings className="w-[19px] h-[19px] shrink-0" />,
              },
            ] as { id: AppView; label: string; icon: React.ReactNode; count?: number }[]
          ).map((nv) => {
            const active = currentView === nv.id;
            return (
              <button
                key={nv.id}
                type="button"
                onClick={() => {
                  if (nv.id === 'myday') setMyDayFocusScope('all');
                  setCurrentView(nv.id);
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] px-1 py-1 rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {nv.icon}
                  {nv.count !== undefined && nv.count > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold tabular-nums leading-none flex items-center justify-center ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {nv.count > 99 ? '99+' : nv.count}
                    </span>
                  )}
                </span>
                <span className="text-[10px] leading-tight font-semibold tracking-tight truncate max-w-full">
                  {nv.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toasts */}
      <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-[calc(1rem+env(safe-area-inset-bottom))] left-3 right-3 sm:left-auto sm:right-4 z-[90] flex flex-col gap-2 sm:w-full sm:max-w-sm pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl border px-3.5 py-2.5 shadow-lg bg-white dark:bg-slate-900 text-xs flex items-center justify-between gap-3 ${
              t.type === 'danger'
                ? 'border-rose-300 dark:border-rose-800'
                : t.type === 'warning'
                ? 'border-amber-300 dark:border-amber-800'
                : t.type === 'success'
                ? 'border-emerald-300 dark:border-emerald-800'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="font-bold text-slate-900 dark:text-slate-100">{t.title}</div>
              {t.msg && (
                <div
                  className={`text-slate-500 dark:text-slate-400 mt-0.5 ${
                    t.type === 'danger' || t.type === 'warning' ? 'break-words' : 'truncate'
                  }`}
                >
                  {t.msg}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {t.actionLabel && t.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const act = t.onAction;
                    setToasts((prev) => prev.filter((x) => x.id !== t.id));
                    act?.();
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-bold text-[11px] hover:bg-indigo-100 cursor-pointer"
                >
                  {t.actionLabel.toLowerCase().includes('update') ? (
                    <Download className="w-3 h-3" />
                  ) : (
                    <Undo2 className="w-3 h-3" />
                  )}
                  <span>{t.actionLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {activeCatDragPreview && (
        <div
          className="fixed z-[90] pointer-events-none inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border-2 border-indigo-500 bg-white/95 dark:bg-slate-900/95 shadow-xl text-xs font-extrabold text-slate-900 dark:text-white"
          style={{
            left: activeCatDragPreview.pointerX + 14,
            top: activeCatDragPreview.pointerY - 14,
          }}
        >
          <GripVertical className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: activeCatDragPreview.color }}
          />
          <span>{activeCatDragPreview.label}</span>
        </div>
      )}
    </div>
  );
}
