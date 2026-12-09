import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowUpDown,
  Bell,
  BookMarked,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  CornerDownRight,
  Filter,
  Hash,
  History,
  Inbox,
  Layers,
  Menu,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import {
  type ActivityLogItem,
  type AppView,
  type CompletedHistoryItem,
  type GoogleCalendarEvent,
  type GoogleCalendarInfo,
  type InAppNotification,
  type InternalBackupEntry,
  type PersistedAppPayload,
  type Priority,
  type RecurrenceType,
  type SettingsTab,
  type TaskItem,
  type TaskTemplate,
  type WorkspaceSettings,
} from './types/taskflow';
import {
  connectGoogleCalendar,
  googleSignIn,
  googleSignOut,
  subscribeAuthState,
  testFirestoreConnection,
} from './lib/firebase';
import {
  addActivityLogToCloud,
  addCompletedHistoryToCloud,
  createTaskInCloud,
  deleteTaskFromCloud,
  migrateLocalDataToCloud,
  registerPushDeviceInCloud,
  reopenTaskInCloud,
  subscribeToUserCloudData,
  syncWorkspaceSettingsToCloud,
  updateTaskCalendarLinkInCloud,
  updateTaskCycleOrCompleteInCloud,
  updateTaskDetailsInCloud,
} from './lib/firestoreSync';
import {
  createCalendarEventFromTask,
  createStandaloneCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarEventsForMonth,
  fetchCalendarList,
  updateCalendarEventFromTask,
} from './lib/googleCalendar';
import {
  dispatchSystemPushNotification,
  evaluateDueAndUrgentNotifications,
  registerBackgroundPushAndFcm,
  requestPushNotificationPermission,
  subscribeForegroundFcm,
} from './lib/notifications';
import {
  createDefaultSettings,
  createInitialSeedPayload,
  loadLocalState,
  MAX_INTERNAL_BACKUPS,
  saveBackupDirHandle,
  saveLocalBackups,
  saveLocalState,
} from './lib/storage';
import {
  addDays,
  collectKnownTags,
  computeNextDueDate,
  downloadBlob,
  getPriorityMeta,
  getRecurrenceLabel,
  groupItemsByCategoryAndSubcategory,
  hasValidDeadline,
  hasValidReminder,
  normalizeTag,
  parseDueTimestamp,
  parseEffectiveScheduleTimestamp,
  playChime,
  sanitizeTagList,
  toDateStr,
  uid,
  type TaskGroupByMode,
} from './lib/utils';
import {
  downloadExcelImportTemplate,
  exportTasksToExcel,
  exportTasksToPdf,
  parseExcelImportFile,
  type ExportScope,
} from './lib/exportImport';
import { CalendarView, type CalendarCardFilter } from './components/CalendarView';
import { ConfirmModal, type ConfirmDialogState } from './components/ConfirmModal';
import { ExportPreviewModal } from './components/ExportPreviewModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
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
import { QuickPresetModal } from './components/QuickPresetModal';
import { SettingsView } from './components/SettingsView';
import { TaskCard } from './components/TaskCard';
import { TaskModal } from './components/TaskModal';
import { TemplateModal } from './components/TemplateModal';

interface ToastItem {
  id: string;
  title: string;
  msg?: string;
  type: 'info' | 'success' | 'warning' | 'danger';
}

export default function App() {
  // Core App Data
  const [hydrated, setHydrated] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [completedHistory, setCompletedHistory] = useState<CompletedHistoryItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [deletedIds, setDeletedIds] = useState<Record<string, string>>({});
  const [sentNotifications, setSentNotifications] = useState<Record<string, string>>({});
  const [inAppNotifications, setInAppNotifications] = useState<InAppNotification[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings>(createDefaultSettings);
  const [internalBackups, setInternalBackups] = useState<InternalBackupEntry[]>([]);
  const [backupDirHandle, setBackupDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  // Auth & Cloud Sync
  const [user, setUser] = useState<User | null>(null);
  const [calendarAccessToken, setCalendarAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');

  // Google Calendar
  const [calendars, setCalendars] = useState<GoogleCalendarInfo[]>([]);
  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEvent[]>([]);
  const [isLoadingCalendar, setIsLoadingCalendar] = useState(false);

  // Navigation & Filters
  const [currentView, setCurrentView] = useState<AppView>('tasks');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('sync');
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
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobilePeriodExpanded, setMobilePeriodExpanded] = useState(false);
  const [mobileTagExpanded, setMobileTagExpanded] = useState(false);
  const [sortBy, setSortBy] = useState<string>('dueAsc');
  const [taskPage, setTaskPage] = useState(1);
  const [taskPageSize, setTaskPageSize] = useState(25);

  // Calendar selection state
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [calSelectedDate, setCalSelectedDate] = useState(toDateStr(new Date()));

  // Modals & Toasts
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [taskPrefillDraft, setTaskPrefillDraft] = useState<Partial<TaskItem> | null>(null);
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [quickSheetInitial, setQuickSheetInitial] = useState({ title: '', description: '' });
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [filterNeedsDetails, setFilterNeedsDetails] = useState(false);
  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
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
  const migratedUidRef = useRef<string | null>(null);
  const handledUrlParamsRef = useRef(false);

  const showToast = useCallback(
    (title: string, msg = '', type: ToastItem['type'] = 'info') => {
      const id = uid('tst');
      setToasts((prev) => [...prev.slice(-3), { id, title, msg, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const buildPayload = useCallback(
    (overrides?: Partial<PersistedAppPayload>): PersistedAppPayload => ({
      appVersion: '5.0',
      exportedAt: new Date().toISOString(),
      tasks,
      completedHistory,
      activityLogs: activityLogs.slice(0, 500),
      deletedIds,
      sentNotifications,
      inAppNotifications: inAppNotifications.slice(0, 80),
      settings,
      ...overrides,
    }),
    [
      tasks,
      completedHistory,
      activityLogs,
      deletedIds,
      sentNotifications,
      inAppNotifications,
      settings,
    ]
  );

  const addLog = useCallback(
    (action: string, description: string) => {
      const entry: ActivityLogItem = {
        id: uid('log'),
        timestamp: new Date().toISOString(),
        action,
        description,
      };
      setActivityLogs((prev) => [entry, ...prev].slice(0, 500));
      if (user) {
        addActivityLogToCloud(user.uid, entry).catch(console.error);
      }
    },
    [user]
  );

  // 1. Initial Load (Local IndexedDB + Connection Check)
  useEffect(() => {
    let active = true;
    (async () => {
      testFirestoreConnection();
      const { payload, backups, dirHandle } = await loadLocalState();
      if (!active) return;
      setTasks(payload.tasks);
      setCompletedHistory(payload.completedHistory);
      setActivityLogs(payload.activityLogs);
      setDeletedIds(payload.deletedIds);
      setSentNotifications(payload.sentNotifications);
      setInAppNotifications(payload.inAppNotifications);
      setSettings(payload.settings);
      setInternalBackups(backups);
      setBackupDirHandle(dirHandle);
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // 2. Persist Local State whenever data changes
  useEffect(() => {
    if (!hydrated) return;
    saveLocalState(buildPayload()).catch(console.error);
  }, [hydrated, buildPayload]);

  // 3. Apply Dark Mode class on <html>
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0f172a' : '#4f46e5');
    }
  }, [settings.theme]);

  // 4. Subscribe to Firebase Auth & Real-time Firestore Listeners
  useEffect(() => {
    const unsubAuth = subscribeAuthState((authUser, token) => {
      setUser(authUser);
      setCalendarAccessToken(token);
      if (!authUser) {
        migratedUidRef.current = null;
        setCloudStatus('local');
        setCalendars([]);
        setGoogleEvents([]);
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!hydrated || !user) return;
    let unsubCloud: (() => void) | null = null;
    let cancelled = false;

    (async () => {
      try {
        setCloudStatus('syncing');
        if (migratedUidRef.current !== user.uid) {
          await migrateLocalDataToCloud(user.uid, tasks, completedHistory, settings);
          migratedUidRef.current = user.uid;
        }
        if (cancelled) return;
        unsubCloud = subscribeToUserCloudData(user.uid, {
          onWorkspaceUpdate: (partial) => {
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
            setCloudStatus('synced');
          },
          onTasksUpdate: (cloudTasks) => {
            setTasks(cloudTasks);
            setCloudStatus('synced');
          },
          onHistoryUpdate: (cloudHistory) => {
            setCompletedHistory(cloudHistory);
          },
          onLogsUpdate: (cloudLogs) => {
            if (cloudLogs.length > 0) {
              setActivityLogs(cloudLogs);
            }
          },
          onError: () => {
            setCloudStatus('error');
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
    // Only re-subscribe when authenticated uid or hydration changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, user?.uid]);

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

  // 6. Urgent Push Notification Evaluator Interval (15s)
  useEffect(() => {
    if (!hydrated) return;
    const runCheck = async () => {
      const res = await evaluateDueAndUrgentNotifications({
        tasks,
        templates: settings.notificationTemplates,
        sentNotifications,
        soundEnabled: settings.soundEnabled !== false,
        pushEnabled: settings.pushEnabled !== false,
      });

      if (res.newInApp.length > 0) {
        setSentNotifications((prev) => ({ ...prev, ...res.newSentKeys }));
        setInAppNotifications((prev) => [...res.newInApp, ...prev].slice(0, 80));
        res.urgentLogs.forEach((l) => addLog(l.action, l.description));
        const first = res.newInApp[0];
        showToast(first.title, first.body, first.urgent ? 'danger' : 'warning');
      }
    };

    runCheck();
    const timer = setInterval(runCheck, 15000);
    return () => clearInterval(timer);
  }, [
    hydrated,
    tasks,
    settings.notificationTemplates,
    settings.soundEnabled,
    settings.pushEnabled,
    sentNotifications,
    addLog,
    showToast,
  ]);

  // 7. Auto Backup Scheduler
  const runFullBackup = useCallback(
    async (trigger = 'Manual', writeLocal = false) => {
      const snap = JSON.parse(JSON.stringify(buildPayload())) as PersistedAppPayload;
      const json = JSON.stringify(snap, null, 2);
      const entry: InternalBackupEntry = {
        id: uid('bkp'),
        createdAt: new Date().toISOString(),
        trigger,
        taskCount: tasks.length,
        historyCount: completedHistory.length,
        sizeLabel: `${(new Blob([json]).size / 1024).toFixed(1)} KB`,
        snapshot: snap,
      };
      const updated = [entry, ...internalBackups].slice(0, MAX_INTERNAL_BACKUPS);
      setInternalBackups(updated);
      await saveLocalBackups(updated);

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
      showToast('Backup Berhasil', `Slot internal: ${updated.length}/${MAX_INTERNAL_BACKUPS}`, 'success');
    },
    [buildPayload, tasks.length, completedHistory.length, internalBackups, backupDirHandle, addLog, showToast]
  );

  useEffect(() => {
    if (!hydrated) return;
    if (internalBackups.length === 0) {
      runFullBackup('Inisialisasi Awal', false);
    }
    const timer = setInterval(() => {
      if (!settings.autoBackupEnabled) return;
      const intervalMs = (Number(settings.autoBackupIntervalMinutes) || 60) * 60000;
      const lastMs = settings.lastAutoBackupAt
        ? new Date(settings.lastAutoBackupAt).getTime()
        : 0;
      if (Date.now() - lastMs >= intervalMs) {
        setSettings((prev) => ({ ...prev, lastAutoBackupAt: new Date().toISOString() }));
        runFullBackup('Otomatis Terjadwal', settings.autoBackupWriteLocal !== false);
      }
    }, 30000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, settings.autoBackupEnabled, settings.autoBackupIntervalMinutes, settings.lastAutoBackupAt]);

  // 8. Global Keyboard Shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setTaskModalOpen(false);
        setQuickSheetOpen(false);
        setTemplateModalOpen(false);
        setPresetModalOpen(false);
        setNotifModalOpen(false);
        setExportPreview((p) => ({ ...p, open: false }));
        setConfirmDialog(null);
        setSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Handlers
  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    try {
      const res = await googleSignIn();
      setUser(res.user);
      if (res.accessToken) {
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
    await googleSignOut();
    setUser(null);
    setCalendarAccessToken(null);
    setCalendars([]);
    setGoogleEvents([]);
    setCloudStatus('local');
    showToast('Keluar dari Akun Cloud', 'Aplikasi tetap berjalan dalam mode lokal.', 'info');
  };

  const handleUpdateSettings = (partial: Partial<WorkspaceSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      if (user) {
        syncWorkspaceSettingsToCloud(user.uid, next).catch(console.error);
      }
      return next;
    });
  };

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
      if (target?.status === 'completed') {
        showToast('Tugas Sudah Selesai', 'Aktifkan kembali tugas sebelum mengubah detailnya.', 'warning');
        return;
      }
      let updatedTask: TaskItem | null = null;
      setTasks((prev) =>
        prev.map((t) => {
          if (t.id !== editingId) return t;
          updatedTask = { ...t, ...data, updatedAt: nowIso };
          return updatedTask;
        })
      );
      if (updatedTask && user) {
        updateTaskDetailsInCloud(user.uid, updatedTask).catch(console.error);
      }
      addLog('Edit Tugas', `Memperbarui "${data.title}"`);
      showToast('Tugas diperbarui', data.title, 'success');
    } else {
      const newTask: TaskItem = {
        id: uid('tsk'),
        ...data,
        status: 'active',
        cycleCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: null,
      };
      setTasks((prev) => [newTask, ...prev]);
      if (user) {
        createTaskInCloud(user.uid, newTask).catch(console.error);
      }
      addLog('Tugas Baru', `Menambahkan "${data.title}"`);
      showToast('Tugas ditambahkan', data.title, 'success');
    }
  };

  const handleToggleTaskComplete = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;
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
        reopenTaskInCloud(user.uid, taskId).catch(console.error);
      }
      addLog('Aktifkan Ulang', target.title);
      showToast('Tugas Diaktifkan Kembali', target.title, 'info');
      return;
    }

    const hasDl = hasValidDeadline(target);
    const hasRem = !hasDl && hasValidReminder(target);
    const dueMs = parseDueTimestamp(target);
    const wasOnTime = !hasDl || dueMs === null || now.getTime() <= dueMs;
    const doneCount = (target.subtasks || []).filter((s) => s.done).length;

    const historyEntry: CompletedHistoryItem = {
      id: uid('hist'),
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
      addCompletedHistoryToCloud(user.uid, historyEntry).catch(console.error);
    }

    let updatedTask: TaskItem;
    if ((hasDl || hasRem) && target.recurrence !== 'none' && target.autoRegenerate) {
      const baseDate = hasDl ? target.dueDate : target.reminderDate || null;
      const nextDate = computeNextDueDate(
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
      showToast('Selesai & Ter-generate Ulang', `Jadwal berikutnya: ${nextDate}`, 'success');
    } else {
      updatedTask = {
        ...target,
        status: 'completed',
        completedAt: nowIso,
        updatedAt: nowIso,
      };
      addLog('Tugas Selesai', target.title);
      showToast('Tugas Selesai', target.title, 'success');
    }

    setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    if (user) {
      updateTaskCycleOrCompleteInCloud(user.uid, updatedTask).catch(console.error);
    }
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    setConfirmDialog({
      open: true,
      title: 'Hapus Tugas',
      description: `Apakah Anda yakin ingin menghapus tugas "${target.title}"?`,
      confirmLabel: 'Hapus Tugas',
      danger: true,
      onConfirm: async () => {
        setTasks((prev) => prev.filter((t) => t.id !== taskId));
        setDeletedIds((prev) => ({ ...prev, [taskId]: new Date().toISOString() }));
        if (user) {
          deleteTaskFromCloud(user.uid, taskId).catch(console.error);
        }
        addLog('Hapus Tugas', target.title);
        showToast('Tugas dihapus', target.title, 'warning');
      },
    });
  };

  const handleToggleSubtask = (taskId: string, subId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'completed') return;
    const nowIso = new Date().toISOString();
    let updated: TaskItem | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        updated = {
          ...t,
          subtasks: (t.subtasks || []).map((s) =>
            s.id === subId
              ? { ...s, done: !s.done, completedAt: !s.done ? nowIso : null }
              : s
          ),
          updatedAt: nowIso,
        };
        return updated;
      })
    );
    if (updated && user) {
      updateTaskDetailsInCloud(user.uid, updated).catch(console.error);
    }
  };

  const handleAddSubtask = (taskId: string, subTitle: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'completed') return;
    const nowIso = new Date().toISOString();
    let updated: TaskItem | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        updated = {
          ...t,
          subtasks: [
            ...(t.subtasks || []),
            { id: uid('sub'), title: subTitle.slice(0, 300), done: false, completedAt: null },
          ],
          updatedAt: nowIso,
        };
        return updated;
      })
    );
    if (updated && user) {
      updateTaskDetailsInCloud(user.uid, updated).catch(console.error);
    }
  };

  const handleDeleteSubtask = (taskId: string, subId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === 'completed') return;
    const nowIso = new Date().toISOString();
    let updated: TaskItem | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        updated = {
          ...t,
          subtasks: (t.subtasks || []).filter((s) => s.id !== subId),
          updatedAt: nowIso,
        };
        return updated;
      })
    );
    if (updated && user) {
      updateTaskDetailsInCloud(user.uid, updated).catch(console.error);
    }
  };

  // Google Calendar Mutations (ALL guarded by explicit ConfirmModal per workspace-integration!)
  const handleSyncTaskToCalendar = (task: TaskItem) => {
    if (!calendarAccessToken) {
      showToast('Perlu Izin Google Calendar', 'Silakan masuk / hubungkan Google Calendar terlebih dahulu.', 'warning');
      return;
    }
    const targetCal = task.googleCalendarId || settings.targetCalendarId || 'primary';
    const isUpdate = Boolean(task.googleCalendarEventId);

    setConfirmDialog({
      open: true,
      title: isUpdate
        ? 'Perbarui Acara Google Calendar?'
        : 'Kirim Tugas ke Google Calendar?',
      description: isUpdate
        ? `Acara Google Calendar untuk tugas "${task.title}" (${task.dueDate} ${task.dueTime || '09:00'}) akan diperbarui sesuai jadwal terbaru.`
        : `Tugas "${task.title}" pada tanggal ${task.dueDate} pukul ${task.dueTime || '09:00'} akan ditambahkan sebagai acara baru di Google Calendar Anda.`,
      confirmLabel: isUpdate ? 'Perbarui di Google Calendar' : 'Kirim ke Google Calendar',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          if (isUpdate && task.googleCalendarEventId) {
            await updateCalendarEventFromTask(
              calendarAccessToken,
              targetCal,
              task.googleCalendarEventId,
              task
            );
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
                      updatedAt: new Date().toISOString(),
                    }
                  : t
              )
            );
            if (user) {
              updateTaskCalendarLinkInCloud(user.uid, task.id, res.eventId, targetCal).catch(
                console.error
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
      createTaskInCloud(user.uid, newTask).catch(console.error);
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
    const title = 'Uji Push Mendesak: TaskFlow Pro';
    const body = 'Sistem notifikasi push tugas mendesak bekerja dengan baik.';
    playChime(settings.soundEnabled !== false);
    const sent = await dispatchSystemPushNotification(title, body, `test_${Date.now()}`, true);
    setInAppNotifications((prev) => [
      {
        id: uid('ntf'),
        title,
        body,
        taskId: 'test',
        urgent: true,
        createdAt: new Date().toISOString(),
        read: false,
      },
      ...prev,
    ]);
    showToast(
      sent ? 'Push Mendesak Terkirim' : 'Notifikasi In-App Terkirim',
      sent ? 'Cek notifikasi sistem pada perangkat Anda.' : 'Izinkan notifikasi browser untuk push OS.',
      'success'
    );
  };

  const handleSnoozeNotification = (notifId: string, minutes: number) => {
    const notif = inAppNotifications.find((n) => n.id === notifId);
    if (!notif) return;
    setInAppNotifications((prev) => prev.filter((n) => n.id !== notifId));
    showToast(`Ditunda ${minutes} menit`, notif.title, 'info');
    setTimeout(() => {
      playChime(settings.soundEnabled !== false);
      dispatchSystemPushNotification(`Pengingat Tunda: ${notif.title}`, notif.body, uid('snooze'), true, notif.taskId);
      setInAppNotifications((prev) => [
        { ...notif, id: uid('ntf'), createdAt: new Date().toISOString(), read: false },
        ...prev,
      ]);
      showToast(`Pengingat Tunda`, notif.title, 'warning');
    }, minutes * 60000);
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
        registerPushDeviceInCloud(user.uid, deviceId, res.fcmToken, navigator.userAgent.slice(0, 32)).catch(
          console.error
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
  const handleQuickCreate = (payload: QuickAddSubmitPayload) => {
    const nowIso = new Date().toISOString();
    const hasAnySchedule = payload.hasDeadline || payload.hasReminder;
    const defaultNotify = hasAnySchedule
      ? settings.notificationTemplates
          .filter((t) => t.enabled && t.defaultChecked)
          .map((t) => t.key)
      : [];

    const newTask: TaskItem = {
      id: uid('tsk'),
      title: payload.title,
      description: payload.description || '',
      category: payload.category || settings.categories[0]?.name || 'Umum',
      subcategory: payload.subcategory || '',
      priority: payload.priority || 'medium',
      hasDeadline: payload.hasDeadline,
      dueDate: payload.hasDeadline ? payload.dueDate : null,
      dueTime: payload.hasDeadline ? payload.dueTime || '09:00' : null,
      hasReminder: !payload.hasDeadline && payload.hasReminder,
      reminderDate: !payload.hasDeadline && payload.hasReminder ? payload.reminderDate : null,
      reminderTime:
        !payload.hasDeadline && payload.hasReminder ? payload.reminderTime || '09:00' : null,
      tags: sanitizeTagList(payload.tags),
      recurrence: hasAnySchedule ? payload.recurrence || 'none' : 'none',
      customIntervalValue: 1,
      customIntervalUnit: 'days',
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
    setTasks((prev) => [newTask, ...prev]);
    if (user) {
      createTaskInCloud(user.uid, newTask).catch(console.error);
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
      tags: prefill.tags,
    });
    setTaskModalOpen(true);
  };

  const handleMoveToTomorrow = (taskId: string) => {
    const tomorrowStr = toDateStr(addDays(new Date(), 1));
    const nowIso = new Date().toISOString();
    let updated: TaskItem | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        updated = {
          ...t,
          hasDeadline: true,
          dueDate: tomorrowStr,
          dueTime: t.dueTime || '09:00',
          updatedAt: nowIso,
        };
        return updated;
      })
    );
    if (updated && user) {
      updateTaskDetailsInCloud(user.uid, updated).catch(console.error);
    }
    if (updated) {
      addLog('Geser Jadwal', `"${(updated as TaskItem).title}" digeser ke ${tomorrowStr}`);
      showToast('Digeser ke Besok', (updated as TaskItem).title, 'info');
    }
  };

  const handleMarkDetailsReady = (taskId: string) => {
    const nowIso = new Date().toISOString();
    let updated: TaskItem | null = null;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        updated = { ...t, needsDetails: false, updatedAt: nowIso };
        return updated;
      })
    );
    if (updated && user) {
      updateTaskDetailsInCloud(user.uid, updated).catch(console.error);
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
      taskTemplates: [newTpl, ...(settings.taskTemplates || [])].slice(0, 50),
    });
    addLog('Template Tugas', `Menyimpan template "${newTpl.name}"`);
    showToast('Disimpan sebagai Template', newTpl.name, 'success');
  };

  const handleUseTemplateInstant = (tpl: TaskTemplate) => {
    const nowIso = new Date().toISOString();
    const todayStr = toDateStr(new Date());
    const newTask: TaskItem = {
      id: uid('tsk'),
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
      createTaskInCloud(user.uid, newTask).catch(console.error);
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
    tasks,
    soundEnabled: settings.soundEnabled !== false,
    showToast,
    setInAppNotifications,
  });
  runtimeHandlersRef.current = {
    handleToggleTaskComplete,
    tasks,
    soundEnabled: settings.soundEnabled !== false,
    showToast,
    setInAppNotifications,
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
      }
      touched = true;
    }

    if (snoozeTaskId) {
      const target = tasks.find((t) => t.id === snoozeTaskId);
      if (target) {
        showToast('Pengingat Ditunda 15 Menit', target.title, 'info');
        setTimeout(() => {
          playChime(runtimeHandlersRef.current.soundEnabled);
          dispatchSystemPushNotification(
            `Pengingat Tunda: ${target.title}`,
            `Jadwal: ${target.dueDate || 'Fleksibel'} ${target.dueTime || ''}`,
            uid('snooze'),
            true,
            target.id
          );
        }, 15 * 60000);
      }
      touched = true;
    }

    if (touched) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // 10. Service Worker Action Messages & Foreground FCM Subscription
  useEffect(() => {
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; action?: string; taskId?: string } | null;
      if (!data || data.type !== 'TASKFLOW_NOTIF_ACTION' || !data.taskId) return;
      const { handleToggleTaskComplete: toggleFn, tasks: currentTasks, soundEnabled, showToast: toastFn } =
        runtimeHandlersRef.current;

      if (data.action === 'complete') {
        const target = currentTasks.find((t) => t.id === data.taskId && t.status === 'active');
        if (target) toggleFn(data.taskId);
      } else if (data.action === 'snooze') {
        const target = currentTasks.find((t) => t.id === data.taskId);
        if (target) {
          toastFn('Pengingat Ditunda 15 Menit', target.title, 'info');
          setTimeout(() => {
            playChime(soundEnabled);
            dispatchSystemPushNotification(
              `Pengingat Tunda: ${target.title}`,
              `Jadwal: ${target.dueDate || 'Fleksibel'} ${target.dueTime || ''}`,
              uid('snooze'),
              true,
              target.id
            );
          }, 15 * 60000);
        }
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    let unsubFcm: (() => void) | null = null;
    subscribeForegroundFcm((title, body, taskId) => {
      const { soundEnabled, showToast: toastFn, setInAppNotifications: setNotifs } =
        runtimeHandlersRef.current;
      playChime(soundEnabled);
      setNotifs((prev) => [
        {
          id: uid('ntf'),
          title,
          body,
          taskId: taskId || 'fcm',
          urgent: true,
          createdAt: new Date().toISOString(),
          read: false,
        },
        ...prev,
      ]);
      toastFn(title, body, 'warning');
    }).then((unsub) => {
      unsubFcm = unsub;
    });

    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
      if (unsubFcm) unsubFcm();
    };
  }, []);

  const knownTags = useMemo(
    () => collectKnownTags(tasks, settings.categories),
    [tasks, settings.categories]
  );

  // Filtered & Sorted Tasks
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qTag = q.replace(/^#+/, '');
    const nowMs = Date.now();
    const sevenDaysMs = nowMs + 7 * 86400000;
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
      if (filterCategory !== 'all' && t.category !== filterCategory) return false;
      if (filterSubcategory !== 'all' && (t.subcategory || '') !== filterSubcategory) return false;
      if (filterTag !== 'all' && !(t.tags || []).includes(filterTag)) return false;

      const hasDl = hasValidDeadline(t);
      const hasRem = !hasDl && hasValidReminder(t);
      const dueMs = parseDueTimestamp(t);
      if (filterStatus === 'active' && t.status !== 'active') return false;
      if (filterStatus === 'completed' && t.status !== 'completed') return false;
      if (filterStatus === 'no_deadline' && !(t.status === 'active' && !hasDl)) return false;
      if (filterStatus === 'with_reminder' && !(t.status === 'active' && hasRem)) return false;
      if (
        filterStatus === 'overdue' &&
        !(t.status === 'active' && hasDl && dueMs !== null && dueMs < nowMs)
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
  ]);

  // Dashboard Stats
  const stats = useMemo(() => {
    const nowMs = Date.now();
    const sevenMs = nowMs + 7 * 86400000;
    const sevenAgoMs = nowMs - 7 * 86400000;
    const todayStr = toDateStr(new Date());
    const active = tasks.filter((t) => t.status === 'active');
    const mPref = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
    const startStr = toDateStr(new Date(calYear, calMonth, 1));
    const endStr = toDateStr(new Date(calYear, calMonth + 1, 0));

    let calActiveCount = 0;
    let calOverdueCount = 0;
    let calUpcomingCount = 0;

    active.forEach((t) => {
      const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
      const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
      if (!hasDl && !hasRem) return;
      const baseDate = hasDl ? t.dueDate! : t.reminderDate!;
      const ms = parseDueTimestamp(t);

      if (baseDate >= startStr && baseDate <= endStr) {
        calActiveCount += 1;
        if (hasDl && ms !== null && ms < nowMs) calOverdueCount += 1;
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

    return {
      active: active.length,
      overdue: active.filter((t) => {
        const ms = parseDueTimestamp(t);
        return hasValidDeadline(t) && ms !== null && ms < nowMs;
      }).length,
      upcoming: active.filter((t) => {
        const ms = parseDueTimestamp(t);
        return hasValidDeadline(t) && ms !== null && ms >= nowMs && ms <= sevenMs;
      }).length,
      completed: completedHistory.length,
      todayActiveCount: active.filter((t) => {
        const ms = parseDueTimestamp(t);
        const isOverdue = hasValidDeadline(t) && ms !== null && ms < nowMs;
        if (isOverdue) return false;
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
      calUpcoming: calUpcomingCount,
      calCompleted: calCompletedCount,
      historyOnTime: completedHistory.filter((h) => Boolean(h.dueDate) && h.wasOnTime).length,
      historyLate: completedHistory.filter((h) => Boolean(h.dueDate) && !h.wasOnTime).length,
      historyLast7: completedHistory.filter(
        (h) => h.completedAt && new Date(h.completedAt).getTime() >= sevenAgoMs
      ).length,
      todayFocus: active.filter((t) => {
        const ms = parseDueTimestamp(t);
        const isOverdue = hasValidDeadline(t) && ms !== null && ms < nowMs;
        const isToday =
          (hasValidDeadline(t) && t.dueDate === todayStr) ||
          (!hasValidDeadline(t) && hasValidReminder(t) && t.reminderDate === todayStr);
        const isCriticalNow =
          t.priority === 'critical' && (!hasValidDeadline(t) || (t.dueDate || '') <= todayStr);
        return isOverdue || isToday || isCriticalNow;
      }).length,
      inboxCount: active.filter((t) => t.needsDetails).length,
    };
  }, [tasks, completedHistory, calYear, calMonth]);

  const unreadNotifCount = inAppNotifications.filter((n) => !n.read).length;
  const urgentUnreadCount = inAppNotifications.filter((n) => !n.read && n.urgent).length;

  const allCategoryNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...settings.categories.map((c) => c.name),
          ...tasks.map((t) => t.category).filter(Boolean),
        ])
      ).sort(),
    [settings.categories, tasks]
  );

  const availableFilterSubs = useMemo(() => {
    const subs: string[] = [];
    if (filterCategory === 'all') {
      settings.categories.forEach((c) => subs.push(...(c.subcategories || [])));
      tasks.forEach((t) => {
        if (t.subcategory) subs.push(t.subcategory);
      });
    } else {
      const found = settings.categories.find((c) => c.name === filterCategory);
      if (found) subs.push(...(found.subcategories || []));
      tasks.forEach((t) => {
        if (t.category === filterCategory && t.subcategory) subs.push(t.subcategory);
      });
    }
    return Array.from(new Set(subs.filter(Boolean))).sort();
  }, [filterCategory, settings.categories, tasks]);

  const totalTaskPages = Math.max(1, Math.ceil(filteredTasks.length / taskPageSize));
  const safeTaskPage = Math.min(taskPage, totalTaskPages);
  const pagedTasks = filteredTasks.slice(
    (safeTaskPage - 1) * taskPageSize,
    safeTaskPage * taskPageSize
  );

  const groupedCategorySubSections = useMemo(() => {
    if (groupBy !== 'category_sub') return null;
    return groupItemsByCategoryAndSubcategory(pagedTasks, settings.categories);
  }, [pagedTasks, groupBy, settings.categories]);

  const groupedTaskSections = useMemo(() => {
    if (groupBy === 'none' || groupBy === 'category_sub') return null;
    const map = new Map<
      string,
      { key: string; label: string; color?: string; isTag?: boolean; order?: number; items: TaskItem[] }
    >();

    if (groupBy === 'tag') {
      pagedTasks.forEach((t) => {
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
      pagedTasks.forEach((t) => {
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
      pagedTasks.forEach((t) => {
        const hasDl = hasValidDeadline(t) && Boolean(t.dueDate);
        const hasRem = !hasDl && hasValidReminder(t) && Boolean(t.reminderDate);
        const dueMs = parseDueTimestamp(t);
        let key = 'unscheduled';
        let label = 'Tanpa Jadwal / Batas Waktu';
        let color = '#64748b';
        let order = 5;

        if (hasDl && dueMs !== null && dueMs < nowMs) {
          key = 'overdue';
          label = 'Terlambat';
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
      pagedTasks.forEach((t) => {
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
    settings.categories.forEach((c, idx) => catOrder.set(c.name.toLowerCase(), idx));
    pagedTasks.forEach((t) => {
      const cat = t.category || 'Umum';
      const catColor = settings.categories.find((c) => c.name === cat)?.color;
      const g = map.get(cat) || {
        key: cat,
        label: cat,
        color: catColor,
        order: catOrder.get(cat.toLowerCase()) ?? 999,
        items: [],
      };
      g.items.push(t);
      map.set(cat, g);
    });
    return Array.from(map.values()).sort((a, b) => {
      const oa = a.order ?? 999;
      const ob = b.order ?? 999;
      if (oa !== ob) return oa - ob;
      return a.label.localeCompare(b.label, 'id');
    });
  }, [pagedTasks, groupBy, settings.categories]);

  const activeFilterCount =
    (filterStatus !== 'active' ? 1 : 0) +
    (filterPriority !== 'all' ? 1 : 0) +
    (filterCategory !== 'all' ? 1 : 0) +
    (filterSubcategory !== 'all' ? 1 : 0) +
    (filterTag !== 'all' ? 1 : 0) +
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

  const getExportTasks = (scope: ExportScope) => {
    if (scope === 'active_only') return tasks.filter((t) => t.status === 'active');
    if (scope === 'filtered') return filteredTasks;
    if (scope === 'all_with_history') return tasks;
    return [];
  };

  const editingTask = editingTaskId
    ? tasks.find((t) => t.id === editingTaskId) || null
    : null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[256px_1fr] min-h-screen">
        {/* Sidebar */}
        <aside
          className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-4 overflow-y-auto transition-transform duration-200 ${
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
            className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors text-left cursor-pointer"
          >
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="TaskFlow Pro"
              className="w-9.5 h-9.5 rounded-xl shrink-0 shadow-xs"
            />
            <div>
              <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                TaskFlow Pro
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Smart Reminder & Sync
              </div>
            </div>
          </button>

          {/* Navigation */}
          <nav className="space-y-1">
            <div className="px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Menu Utama
            </div>
            {[
              {
                id: 'myday' as AppView,
                label: 'Fokus Hari Ini',
                icon: <Sun className="w-4 h-4" />,
                count: stats.todayFocus,
              },
              {
                id: 'tasks' as AppView,
                label: 'Daftar Tugas',
                icon: <ClipboardList className="w-4 h-4" />,
                count: stats.active,
              },
              {
                id: 'calendar' as AppView,
                label: 'Kalender Jadwal',
                icon: <CalendarIcon className="w-4 h-4" />,
                count: stats.monthTasks,
              },
              {
                id: 'history' as AppView,
                label: 'Riwayat & Analitik',
                icon: <History className="w-4 h-4" />,
                count: stats.completed,
              },
              {
                id: 'settings' as AppView,
                label: 'Pengaturan',
                icon: <Settings className="w-4 h-4" />,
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
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
                      className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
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

          {/* Backup Mini Info */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-1 text-xs">
            <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Backup Internal
              </span>
              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                {internalBackups.length}/{MAX_INTERNAL_BACKUPS}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {settings.autoBackupEnabled
                ? `Auto-backup: Aktif (${settings.autoBackupIntervalMinutes}m)`
                : 'Auto-backup: Nonaktif'}
            </div>
          </div>

          {/* Cloud & Calendar Status Card */}
          <div className="mt-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 space-y-2.5">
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
          <header className="sticky top-0 z-25 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-2.5 sm:px-5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Buka menu"
                className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              >
                <Menu className="w-4.5 h-4.5" />
              </button>

              <div className="relative flex-1 max-w-md min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setTaskPage(1);
                  }}
                  placeholder="Cari tugas, #tag, kategori..."
                  className="w-full pl-8 sm:pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:block">
                <PWAInstallButton variant="topbar" />
              </div>

              {/* Quick-Add Incomplete Inbox Button + Badge */}
              <button
                type="button"
                onClick={() => {
                  setCurrentView('tasks');
                  setFilterStatus('active');
                  setFilterNeedsDetails((v) => !v);
                  setTaskPage(1);
                }}
                title={
                  stats.inboxCount > 0
                    ? `Inbox Input Cepat: ${stats.inboxCount} tugas belum dilengkapi`
                    : 'Inbox Input Cepat (Semua sudah lengkap)'
                }
                aria-label="Inbox Input Cepat"
                className={`relative p-2 rounded-lg border transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center ${
                  filterNeedsDetails && currentView === 'tasks'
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
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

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
          <main className="p-3 pb-24 sm:p-5 lg:pb-5 max-w-[1400px] w-full mx-auto space-y-3.5 sm:space-y-4">
            {/* Compact Mobile View Switcher (Grid Wrap, zero horizontal scroll) */}
            <nav
              aria-label="Navigasi Cepat"
              className="lg:hidden grid grid-cols-3 sm:grid-cols-5 gap-1.5"
            >
              {(
                [
                  { id: 'myday', label: 'Fokus', icon: <Sun className="w-3.5 h-3.5 shrink-0" />, count: stats.todayFocus },
                  { id: 'tasks', label: 'Tugas', icon: <ClipboardList className="w-3.5 h-3.5 shrink-0" />, count: stats.active },
                  { id: 'calendar', label: 'Kalender', icon: <CalendarIcon className="w-3.5 h-3.5 shrink-0" />, count: stats.monthTasks },
                  { id: 'history', label: 'Riwayat', icon: <History className="w-3.5 h-3.5 shrink-0" /> },
                  { id: 'settings', label: 'Pengaturan', icon: <Settings className="w-3.5 h-3.5 shrink-0" /> },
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
                    className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {nv.icon}
                    <span className="truncate">{nv.label}</span>
                    {nv.count !== undefined && nv.count > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {nv.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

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
              <section className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setMyDayFocusScope((cur) => (cur === 'today' ? 'all' : 'today'))
                  }
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    myDayFocusScope === 'today'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Tugas Aktif Hari Ini
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    myDayFocusScope === 'overdue'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Terlambat
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
                      {stats.overdue}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>
              </section>
            )}

            {currentView === 'tasks' && (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('active');
                    setFilterNeedsDetails(false);
                    setTaskPage(1);
                  }}
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    filterStatus === 'active' && !filterNeedsDetails
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Tugas Aktif
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                      {stats.active}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <ClipboardList className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('overdue');
                    setFilterNeedsDetails(false);
                    setTaskPage(1);
                  }}
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    filterStatus === 'overdue'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Terlambat
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
                      {stats.overdue}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('upcoming');
                    setFilterNeedsDetails(false);
                    setTaskPage(1);
                  }}
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    filterStatus === 'upcoming'
                      ? 'border-amber-500 ring-2 ring-amber-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-amber-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      7 Hari Kedepan
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
                      {stats.upcoming}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentView('history')}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900"
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Total Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                      {stats.completed}
                    </div>
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </div>
                </button>
              </section>
            )}

            {currentView === 'calendar' && (
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarCardFilter((cur) => (cur === 'active' ? 'none' : 'active'))
                  }
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    calendarCardFilter === 'active'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Tugas Aktif
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-0.5 tabular-nums">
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    calendarCardFilter === 'overdue'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Terlambat
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
                      {stats.calOverdue}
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    calendarCardFilter === 'upcoming'
                      ? 'border-amber-500 ring-2 ring-amber-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-amber-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      7 Hari Kedepan
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    calendarCardFilter === 'completed'
                      ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Total Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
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
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setHistoryCardFilter((cur) => (cur === 'ontime' ? 'all' : 'ontime'))
                  }
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    historyCardFilter === 'ontime'
                      ? 'border-emerald-500 ring-2 ring-emerald-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Tepat Waktu
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    historyCardFilter === 'late'
                      ? 'border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-rose-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Terlambat Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-0.5 tabular-nums">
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    historyCardFilter === 'last7'
                      ? 'border-amber-500 ring-2 ring-amber-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-amber-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      7 Hari Terakhir
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums">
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
                  className={`rounded-xl border p-2.5 sm:p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer bg-white dark:bg-slate-900 ${
                    historyCardFilter === 'all'
                      ? 'border-indigo-500 ring-2 ring-indigo-500/15'
                      : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <div>
                    <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Total Selesai
                    </div>
                    <div className="text-xl sm:text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 mt-0.5 tabular-nums">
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
                templates={settings.notificationTemplates}
                quickPresets={settings.quickAddPresets}
                pinned={Boolean(settings.pinnedHeaders.myday)}
                focusScope={myDayFocusScope}
                onResetFocusScope={() => setMyDayFocusScope('all')}
                onTogglePin={() => toggleViewPin('myday')}
                onQuickCreate={handleQuickCreate}
                onOpenFullModal={handleOpenFullModalFromQuick}
                onOpenPresetModal={() => setPresetModalOpen(true)}
                onToggleComplete={handleToggleTaskComplete}
                onEditTask={(id) => {
                  setEditingTaskId(id);
                  setPrefillDate(null);
                  setTaskPrefillDraft(null);
                  setTaskModalOpen(true);
                }}
                onMoveToTomorrow={handleMoveToTomorrow}
                onMarkDetailsReady={handleMarkDetailsReady}
              />
            )}

            {/* VIEW 1: TASK LIST */}
            {currentView === 'tasks' && (
              <section className="space-y-3">
                {/* Inline Quick Add Bar */}
                <QuickAddBar
                  variant="inline"
                  defaultDatePreset="none"
                  categories={settings.categories}
                  quickPresets={settings.quickAddPresets}
                  onQuickCreate={handleQuickCreate}
                  onOpenFullModal={handleOpenFullModalFromQuick}
                  onOpenPresetModal={() => setPresetModalOpen(true)}
                />

                {/* Filter Bar */}
                <div
                  className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-2.5 ${
                    settings.pinnedHeaders.tasks ? 'lg:sticky lg:top-16 z-20 shadow-md' : 'shadow-xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 mr-0.5 shrink-0">
                        Periode:
                      </span>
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
                            } items-center px-2.5 py-1.5 sm:py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                        } items-center px-2.5 py-1.5 sm:py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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
                        className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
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

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setMobileFilterOpen((v) => !v)}
                        className={`sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                          mobileFilterOpen || activeFilterCount > 0
                            ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Filter</span>
                        {activeFilterCount > 0 && (
                          <span className="tabular-nums">({activeFilterCount})</span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={resetFilters}
                        title="Reset semua filter, pengelompokan, dan urutan"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleViewPin('tasks')}
                        title={
                          settings.pinnedHeaders.tasks ? 'Lepas sematan header' : 'Sematkan header'
                        }
                        className={`hidden lg:inline-flex p-2 rounded-lg border cursor-pointer transition-colors ${
                          settings.pinnedHeaders.tasks
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Structured Filter, Grouping & Sorting Panel (always visible on sm+, collapsible on < sm) */}
                  <div
                    className={`${
                      mobileFilterOpen ? 'block' : 'hidden sm:block'
                    } pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-3`}
                  >
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
                      {/* Group 1: Filter Parameters */}
                      <div className="xl:col-span-7 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5 sm:p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            <Filter className="w-3.5 h-3.5 text-indigo-500" />
                            Filter Tugas
                          </span>
                          <span className="text-[10.5px] font-semibold text-slate-400 tabular-nums">
                            {filteredTasks.length} tugas cocok
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                          <label className="flex flex-col gap-1 min-w-0">
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Status
                            </span>
                            <select
                              value={filterStatus}
                              onChange={(e) => {
                                setFilterStatus(e.target.value);
                                setTaskPage(1);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                            >
                              <option value="active">Aktif</option>
                              <option value="all">Semua Status</option>
                              <option value="overdue">Terlambat</option>
                              <option value="upcoming">7 Hari Kedepan</option>
                              <option value="with_reminder">Pengingat Saja</option>
                              <option value="no_deadline">Tanpa Deadline</option>
                              <option value="completed">Selesai</option>
                            </select>
                          </label>

                          <label className="flex flex-col gap-1 min-w-0">
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Prioritas
                            </span>
                            <select
                              value={filterPriority}
                              onChange={(e) => {
                                setFilterPriority(e.target.value);
                                setTaskPage(1);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                            >
                              <option value="all">Semua</option>
                              <option value="critical">Kritis</option>
                              <option value="high">Tinggi</option>
                              <option value="medium">Sedang</option>
                              <option value="low">Rendah</option>
                            </select>
                          </label>

                          <label className="flex flex-col gap-1 min-w-0">
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Kategori
                            </span>
                            <select
                              value={filterCategory}
                              onChange={(e) => {
                                setFilterCategory(e.target.value);
                                setFilterSubcategory('all');
                                setTaskPage(1);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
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
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Subkategori
                            </span>
                            <select
                              value={filterSubcategory}
                              onChange={(e) => {
                                setFilterSubcategory(e.target.value);
                                setTaskPage(1);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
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
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Hashtag (#)
                            </span>
                            <select
                              value={filterTag}
                              onChange={(e) => {
                                setFilterTag(e.target.value);
                                setTaskPage(1);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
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

                      {/* Group 2: Grouping & Sorting Parameters */}
                      <div className="xl:col-span-5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5 sm:p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            <ArrowUpDown className="w-3.5 h-3.5 text-emerald-500" />
                            Pengelompokan & Urutan
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="flex flex-col gap-1 min-w-0">
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Kelompokkan (Grouping)
                            </span>
                            <select
                              value={groupBy}
                              onChange={(e) => setGroupBy(e.target.value as TaskGroupByMode)}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                            >
                              <option value="category_sub">Kategori & Subkategori (Default)</option>
                              <option value="category">Kategori Saja</option>
                              <option value="priority">Prioritas</option>
                              <option value="deadline">Jadwal / Batas Waktu</option>
                              <option value="tag">#Hashtag</option>
                              <option value="recurrence">Periode Pengulangan</option>
                              <option value="none">Tanpa Grup (Daftar Rata)</option>
                            </select>
                          </label>

                          <label className="flex flex-col gap-1 min-w-0">
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                              Urutkan (Sorting)
                            </span>
                            <select
                              value={sortBy}
                              onChange={(e) => {
                                setSortBy(e.target.value);
                                setTaskPage(1);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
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
                    </div>
                  </div>

                  {/* Quick Hashtag Filter Ribbon when tags exist (Grid Wrap) */}
                  {knownTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <span className="text-[11px] font-bold text-slate-400 inline-flex items-center gap-0.5 shrink-0">
                        <Hash className="w-3 h-3" />
                        Tag:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterTag('all');
                          setTaskPage(1);
                        }}
                        className={`px-2 py-1 sm:py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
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
                            } items-center gap-0.5 px-2 py-1 sm:py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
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
                          className="sm:hidden inline-flex items-center gap-0.5 px-2 py-1 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {mobileTagExpanded ? 'Ringkas' : `+${knownTags.length - 5} Tag`}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Task Cards */}
                {!hydrated ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                      />
                    ))}
                  </div>
                ) : pagedTasks.length === 0 ? (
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
                ) : groupedCategorySubSections ? (
                  <div className="space-y-4">
                    {groupedCategorySubSections.map((catBucket) => {
                      const cKey = `cat_${catBucket.key}`;
                      const isCollapsed = Boolean(collapsedTaskGroups[cKey]);
                      const hasNamedSubgroups =
                        catBucket.subgroups.length > 1 ||
                        (catBucket.subgroups.length === 1 &&
                          !catBucket.subgroups[0].isUncategorizedSub);
                      return (
                        <div key={cKey} className="space-y-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedTaskGroups((prev) => ({
                                ...prev,
                                [cKey]: !prev[cKey],
                              }))
                            }
                            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-xs text-left cursor-pointer transition-colors"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: catBucket.color }}
                              />
                              <span className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate">
                                {catBucket.label}
                              </span>
                            </span>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {catBucket.totalCount} tugas
                            </span>
                          </button>

                          {!isCollapsed && (
                            <div className="space-y-3 pl-1 sm:pl-2.5">
                              {catBucket.subgroups.map((sub) => (
                                <div key={`${cKey}_${sub.key}`} className="space-y-2">
                                  {hasNamedSubgroups && (
                                    <div className="flex items-center gap-1.5 px-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                                      <CornerDownRight className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                      <span>{sub.label}</span>
                                      <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                                        ({sub.items.length})
                                      </span>
                                    </div>
                                  )}
                                  <div className="space-y-2.5">
                                    {sub.items.map((t) => (
                                      <TaskCard
                                        key={`${cKey}_${sub.key}_${t.id}`}
                                        task={t}
                                        categories={settings.categories}
                                        templates={settings.notificationTemplates}
                                        isCalendarConnected={Boolean(calendarAccessToken)}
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
                                        onTagClick={(tg) => {
                                          setFilterTag((cur) => (cur === tg ? 'all' : tg));
                                          setTaskPage(1);
                                        }}
                                      />
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : groupedTaskSections ? (
                  <div className="space-y-4">
                    {groupedTaskSections.map((sec) => {
                      const sKey = `sec_${groupBy}_${sec.key}`;
                      const isCollapsed = Boolean(collapsedTaskGroups[sKey]);
                      return (
                        <div key={sKey} className="space-y-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedTaskGroups((prev) => ({
                                ...prev,
                                [sKey]: !prev[sKey],
                              }))
                            }
                            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-xs text-left cursor-pointer transition-colors"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {isCollapsed ? (
                                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              {sec.isTag ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                  <Hash className="w-3.5 h-3.5" />
                                  {sec.label}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate">
                                  {sec.color ? (
                                    <span
                                      className="w-3 h-3 rounded-full shrink-0"
                                      style={{ backgroundColor: sec.color }}
                                    />
                                  ) : (
                                    <Layers className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  {sec.label}
                                </span>
                              )}
                            </span>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              {sec.items.length} tugas
                            </span>
                          </button>

                          {!isCollapsed && (
                            <div className="space-y-2.5 pl-1 sm:pl-2">
                              {sec.items.map((t) => (
                                <TaskCard
                                  key={`${sKey}_${t.id}`}
                                  task={t}
                                  categories={settings.categories}
                                  templates={settings.notificationTemplates}
                                  isCalendarConnected={Boolean(calendarAccessToken)}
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
                                  onTagClick={(tg) => {
                                    setFilterTag((cur) => (cur === tg ? 'all' : tg));
                                    setTaskPage(1);
                                  }}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {pagedTasks.map((t) => (
                      <TaskCard
                        key={t.id}
                        task={t}
                        categories={settings.categories}
                        templates={settings.notificationTemplates}
                        isCalendarConnected={Boolean(calendarAccessToken)}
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
                        onTagClick={(tg) => {
                          setFilterTag((cur) => (cur === tg ? 'all' : tg));
                          setTaskPage(1);
                        }}
                      />
                    ))}
                  </div>
                )}

                {filteredTasks.length > 0 && (
                  <PaginationFooter
                    page={safeTaskPage}
                    totalPages={totalTaskPages}
                    totalItems={filteredTasks.length}
                    pageSize={taskPageSize}
                    onPageChange={setTaskPage}
                    onPageSizeChange={(sz) => {
                      setTaskPageSize(sz);
                      setTaskPage(1);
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
              />
            )}

            {/* VIEW 3: HISTORY & LOGS */}
            {currentView === 'history' && (
              <HistoryView
                completedHistory={completedHistory}
                activityLogs={activityLogs}
                categories={settings.categories}
                searchQuery={searchQuery}
                pinned={settings.pinnedHeaders.history}
                cardFilter={historyCardFilter}
                onResetCardFilter={() => setHistoryCardFilter('all')}
                onTogglePin={() => toggleViewPin('history')}
                onDuplicateFromHistory={(h) => {
                  const hasDl = h.hasDeadline !== false && Boolean(h.dueDate);
                  const nowIso = new Date().toISOString();
                  const newTask: TaskItem = {
                    id: uid('tsk'),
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
                    createTaskInCloud(user.uid, newTask).catch(console.error);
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
                internalBackups={internalBackups}
                pushPermission={pushPermission}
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
                  setCloudStatus('syncing');
                  await migrateLocalDataToCloud(user.uid, tasks, completedHistory, settings);
                  await syncWorkspaceSettingsToCloud(user.uid, settings);
                  setCloudStatus('synced');
                  showToast('Sinkronisasi Cloud Selesai', '', 'success');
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
                  if (
                    settings.categories.some(
                      (c) => c.name.toLowerCase() === name.toLowerCase()
                    )
                  ) {
                    showToast('Kategori sudah ada', name, 'warning');
                    return;
                  }
                  handleUpdateSettings({
                    categories: [
                      ...settings.categories,
                      { id: uid('cat'), name, color, subcategories: [] },
                    ],
                  });
                  addLog('Kategori', `Tambah "${name}"`);
                  showToast('Kategori ditambahkan', name, 'success');
                }}
                onRenameCategory={(catId, newName) => {
                  const target = settings.categories.find((c) => c.id === catId);
                  if (!target) return;
                  const oldName = target.name;
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId ? { ...c, name: newName } : c
                    ),
                  });
                  setTasks((prev) =>
                    prev.map((t) =>
                      t.category === oldName
                        ? { ...t, category: newName, updatedAt: new Date().toISOString() }
                        : t
                    )
                  );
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
                      handleUpdateSettings({ categories: remaining });
                      setTasks((prev) =>
                        prev.map((t) =>
                          t.category === target.name
                            ? {
                                ...t,
                                category: fallback,
                                subcategory: '',
                                updatedAt: new Date().toISOString(),
                              }
                            : t
                        )
                      );
                    },
                  });
                }}
                onAddSubcategory={(catId, subName) => {
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId
                        ? {
                            ...c,
                            subcategories: Array.from(
                              new Set([...(c.subcategories || []), subName])
                            ),
                          }
                        : c
                    ),
                  });
                }}
                onDeleteSubcategory={(catId, subName) => {
                  const cat = settings.categories.find((c) => c.id === catId);
                  handleUpdateSettings({
                    categories: settings.categories.map((c) =>
                      c.id === catId
                        ? {
                            ...c,
                            subcategories: (c.subcategories || []).filter(
                              (s) => s !== subName
                            ),
                          }
                        : c
                    ),
                  });
                  if (cat) {
                    setTasks((prev) =>
                      prev.map((t) =>
                        t.category === cat.name && t.subcategory === subName
                          ? { ...t, subcategory: '', updatedAt: new Date().toISOString() }
                          : t
                      )
                    );
                  }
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
                onAddNotifTemplate={(val, unit) => {
                  const key = `${unit === 'days' ? 'H-' : ''}${val}${
                    unit === 'days' ? '' : unit === 'hours' ? 'h' : 'm'
                  }`;
                  const label =
                    unit === 'days'
                      ? `H-${val} (${val} Hari Sebelum)`
                      : `${val} ${unit === 'hours' ? 'Jam' : 'Menit'} Sebelum`;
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
                        value: val,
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
                onRequestPushPermission={handleRequestPushPermission}
                onTestUrgentPush={handleTestUrgentPush}
                bgPushStatus={bgPushStatus}
                onActivateBackgroundPush={handleActivateBackgroundPush}
                onOpenTemplateModal={() => setTemplateModalOpen(true)}
                onOpenQuickPresetModal={() => setPresetModalOpen(true)}
                onOpenExportPreview={(type, title, scope, author) =>
                  setExportPreview({ open: true, type, title, scope, author })
                }
                onDownloadExcelTemplate={downloadExcelImportTemplate}
                onImportExcelFile={async (file) => {
                  try {
                    const imported = await parseExcelImportFile(file);
                    setTasks((prev) => [...imported, ...prev]);
                    if (user) {
                      for (const t of imported) {
                        await createTaskInCloud(user.uid, t);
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
                      const snap = b.snapshot || createInitialSeedPayload();
                      setTasks(snap.tasks || []);
                      setCompletedHistory(snap.completedHistory || []);
                      setActivityLogs(snap.activityLogs || []);
                      if (snap.settings) handleUpdateSettings(snap.settings);
                      showToast('Restore Berhasil', '', 'success');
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
                    const parsed = JSON.parse(await file.text()) as PersistedAppPayload;
                    if (!Array.isArray(parsed.tasks)) throw new Error('Format file JSON tidak valid');
                    await runFullBackup('Sebelum Restore File', false);
                    setTasks(parsed.tasks);
                    setCompletedHistory(parsed.completedHistory || []);
                    setActivityLogs(parsed.activityLogs || []);
                    if (parsed.settings) handleUpdateSettings(parsed.settings);
                    showToast('Restore File Berhasil', '', 'success');
                  } catch (err) {
                    showToast(
                      'Gagal Restore File',
                      err instanceof Error ? err.message : '',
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
        onClose={() => {
          setTaskModalOpen(false);
          setTaskPrefillDraft(null);
        }}
        onSave={handleSaveTask}
      />

      <QuickAddBar
        variant="sheet"
        open={quickSheetOpen}
        onClose={() => setQuickSheetOpen(false)}
        initialText={quickSheetInitial.title}
        initialDescription={quickSheetInitial.description}
        defaultDatePreset="none"
        categories={settings.categories}
        quickPresets={settings.quickAddPresets}
        onQuickCreate={handleQuickCreate}
        onOpenFullModal={handleOpenFullModalFromQuick}
        onOpenPresetModal={() => {
          setQuickSheetOpen(false);
          setPresetModalOpen(true);
        }}
      />

      <QuickPresetModal
        open={presetModalOpen}
        presets={settings.quickAddPresets}
        categories={settings.categories}
        knownTags={knownTags}
        onClose={() => setPresetModalOpen(false)}
        onSavePresets={(nextPresets) => {
          handleUpdateSettings({ quickAddPresets: nextPresets });
          showToast('Tombol Catat Cepat Disimpan', 'Susunan kustom aktif.', 'success');
        }}
      />

      <TemplateModal
        open={templateModalOpen}
        templates={settings.taskTemplates || []}
        categories={settings.categories}
        onClose={() => setTemplateModalOpen(false)}
        onUseTemplateInstant={handleUseTemplateInstant}
        onUseTemplateInEditor={handleUseTemplateInEditor}
        onSaveTemplate={(tpl) => {
          handleUpdateSettings({
            taskTemplates: [tpl, ...(settings.taskTemplates || [])].slice(0, 50),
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
        permissionStatus={pushPermission}
        onClose={() => setNotifModalOpen(false)}
        onRequestPermission={handleRequestPushPermission}
        onTestUrgentPush={handleTestUrgentPush}
        onClearAll={() => setInAppNotifications([])}
        onCompleteTaskFromNotif={(taskId) => {
          handleToggleTaskComplete(taskId);
          setNotifModalOpen(false);
        }}
        onSnoozeNotification={handleSnoozeNotification}
      />

      <ExportPreviewModal
        open={exportPreview.open}
        type={exportPreview.type}
        title={exportPreview.title}
        scope={exportPreview.scope}
        author={exportPreview.author}
        tasksToPrint={getExportTasks(exportPreview.scope)}
        completedHistory={completedHistory}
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

      <ConfirmModal
        dialog={confirmDialog}
        busy={confirmBusy}
        onClose={() => setConfirmDialog(null)}
      />

      <OfflineIndicator />

      {/* Mobile Floating Action Button (Thumb Zone Quick Capture) */}
      <button
        type="button"
        onClick={() => {
          setQuickSheetInitial({ title: '', description: '' });
          setQuickSheetOpen(true);
        }}
        aria-label="Catat Tugas Cepat"
        className="fixed bottom-5 right-5 z-40 lg:hidden inline-flex items-center gap-2 px-4 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-bold shadow-xl transition-all cursor-pointer"
      >
        <Zap className="w-4.5 h-4.5" />
        <span>Catat Cepat</span>
      </button>

      {/* Toasts */}
      <div className="fixed bottom-20 lg:bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-3.5 py-2.5 shadow-lg bg-white dark:bg-slate-900 text-xs flex items-start justify-between gap-3 ${
              t.type === 'danger'
                ? 'border-rose-300 dark:border-rose-800'
                : t.type === 'warning'
                ? 'border-amber-300 dark:border-amber-800'
                : t.type === 'success'
                ? 'border-emerald-300 dark:border-emerald-800'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div>
              <div className="font-bold text-slate-900 dark:text-slate-100">{t.title}</div>
              {t.msg && (
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">{t.msg}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
