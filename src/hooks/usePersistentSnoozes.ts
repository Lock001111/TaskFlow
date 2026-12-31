import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActiveSnoozeItem,
  CategoryGroup,
  InAppNotification,
  TaskItem,
  TrashedTaskItem,
} from '../types/taskflow';
import {
  cancelNativeSnoozeAlarm,
  dispatchSystemPushNotification,
  isCapacitorNativeRuntime,
  scheduleNativeSnoozeAlarm,
  syncNativeActiveSnoozes,
} from '../lib/notifications';
import {
  ACTIVE_SNOOZES_STORAGE_KEY,
  areSnoozeListsEqual,
  clampSnoozeMinutes,
  createActiveSnoozeItem,
  extendActiveSnooze,
  mergeActiveSnoozes,
  partitionDueSnoozes,
  upsertActiveSnooze,
} from '../lib/snoozeLogic';
import { sanitizeActiveSnoozes } from '../lib/storage';
import { formatSnoozeLabel, playChime, resolveTaskSnoozeMinutes, uid } from '../lib/utils';

interface UsePersistentSnoozesOptions {
  hydrated: boolean;
  pushEnabled: boolean;
  soundEnabled: boolean;
  pushPermission: NotificationPermission | 'unsupported';
  deadlineSnoozeMinutes: number;
  reminderSnoozeMinutes: number;
  categories: CategoryGroup[];
  tasks: TaskItem[];
  tasksRef: React.MutableRefObject<TaskItem[]>;
  trashedTasksRef: React.MutableRefObject<TrashedTaskItem[]>;
  inAppNotifications: InAppNotification[];
  inAppNotificationsRef: React.MutableRefObject<InAppNotification[]>;
  sentNotificationsRef: React.MutableRefObject<Record<string, string>>;
  notificationsClearedAtRef: React.MutableRefObject<string | null>;
  setInAppNotifications: React.Dispatch<React.SetStateAction<InAppNotification[]>>;
  setSentNotifications: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  syncNotifStateToCloud: (
    nextNotifs: InAppNotification[],
    nextClearedAt?: string | null,
    nextSentMap?: Record<string, string>,
    nextActiveSnoozes?: ActiveSnoozeItem[]
  ) => void;
  showToast: (
    title: string,
    msg?: string,
    type?: 'info' | 'success' | 'warning' | 'danger'
  ) => void;
}

export function usePersistentSnoozes({
  hydrated,
  pushEnabled,
  soundEnabled,
  pushPermission,
  deadlineSnoozeMinutes,
  reminderSnoozeMinutes,
  categories,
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
}: UsePersistentSnoozesOptions) {
  const [activeSnoozes, setActiveSnoozes] = useState<ActiveSnoozeItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(ACTIVE_SNOOZES_STORAGE_KEY);
      if (!raw) return [];
      return sanitizeActiveSnoozes(JSON.parse(raw));
    } catch {
      return [];
    }
  });

  const activeSnoozesRef = useRef<ActiveSnoozeItem[]>(activeSnoozes);
  activeSnoozesRef.current = activeSnoozes;
  const lastSnoozeEditAtRef = useRef<number>(0);
  const evaluateDueSnoozesRef = useRef<() => void>(() => {});
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const pushEnabledRef = useRef(pushEnabled);
  pushEnabledRef.current = pushEnabled;

  const persistActiveSnoozesLocal = useCallback((list: ActiveSnoozeItem[]) => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(ACTIVE_SNOOZES_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const replaceActiveSnoozes = useCallback(
    (nextList: ActiveSnoozeItem[], stampEdit = true) => {
      if (stampEdit) {
        lastSnoozeEditAtRef.current = Date.now();
      }
      activeSnoozesRef.current = nextList;
      setActiveSnoozes(nextList);
      persistActiveSnoozesLocal(nextList);
    },
    [persistActiveSnoozesLocal]
  );

  const hydrateActiveSnoozes = useCallback(
    (fromPayload: ActiveSnoozeItem[] | undefined) => {
      let lsSnoozes: ActiveSnoozeItem[] = [];
      try {
        const rawSnz = window.localStorage.getItem(ACTIVE_SNOOZES_STORAGE_KEY);
        if (rawSnz) lsSnoozes = sanitizeActiveSnoozes(JSON.parse(rawSnz));
      } catch {
        // Ignore storage errors
      }
      const merged = mergeActiveSnoozes(fromPayload || [], lsSnoozes);
      replaceActiveSnoozes(merged, false);
    },
    [replaceActiveSnoozes]
  );

  const clearActiveSnoozes = useCallback(() => {
    activeSnoozesRef.current = [];
    setActiveSnoozes([]);
    try {
      window.localStorage.removeItem(ACTIVE_SNOOZES_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    if (isCapacitorNativeRuntime()) {
      void syncNativeActiveSnoozes([], false);
    }
  }, []);

  const applyCloudSnoozes = useCallback(
    (cloudSnoozes: ActiveSnoozeItem[]) => {
      if (Date.now() - lastSnoozeEditAtRef.current < 5000) return;
      const taskStatusMap = new Map(tasksRef.current.map((t) => [t.id, t.status]));
      const trashSet = new Set(trashedTasksRef.current.map((t) => t.id));
      const nextSnoozes = sanitizeActiveSnoozes(cloudSnoozes).filter((s) => {
        if (trashSet.has(s.taskId)) return false;
        if (taskStatusMap.get(s.taskId) === 'completed') return false;
        return true;
      });
      if (!areSnoozeListsEqual(nextSnoozes, activeSnoozesRef.current)) {
        replaceActiveSnoozes(nextSnoozes, false);
      }
    },
    [replaceActiveSnoozes, tasksRef, trashedTasksRef]
  );

  const pruneSnoozeForTask = useCallback(
    (taskId: string): { nextSnoozes: ActiveSnoozeItem[]; pruned: boolean } => {
      if (!activeSnoozesRef.current.some((s) => s.taskId === taskId)) {
        return { nextSnoozes: activeSnoozesRef.current, pruned: false };
      }
      const nextSnoozes = activeSnoozesRef.current.filter((s) => s.taskId !== taskId);
      replaceActiveSnoozes(nextSnoozes, true);
      if (isCapacitorNativeRuntime()) {
        void cancelNativeSnoozeAlarm(taskId);
      }
      return { nextSnoozes, pruned: true };
    },
    [replaceActiveSnoozes]
  );

  const pruneSnoozeById = useCallback(
    (snoozeId: string): { nextSnoozes: ActiveSnoozeItem[]; pruned: boolean } => {
      if (!activeSnoozesRef.current.some((s) => s.id === snoozeId)) {
        return { nextSnoozes: activeSnoozesRef.current, pruned: false };
      }
      const nextSnoozes = activeSnoozesRef.current.filter((s) => s.id !== snoozeId);
      replaceActiveSnoozes(nextSnoozes, true);
      return { nextSnoozes, pruned: true };
    },
    [replaceActiveSnoozes]
  );

  const handleScheduleSnooze = useCallback(
    (params: {
      taskId: string;
      title: string;
      body?: string;
      urgent?: boolean;
      kind: 'deadline' | 'reminder';
      minutes: number;
      removeNotifId?: string;
      silentToast?: boolean;
    }) => {
      const nowMs = Date.now();
      const newItem = createActiveSnoozeItem(
        {
          id: uid('snz'),
          taskId: params.taskId,
          title: params.title,
          body: params.body,
          urgent: params.urgent,
          kind: params.kind,
          minutes: params.minutes,
        },
        nowMs
      );
      const nextSnoozes = upsertActiveSnooze(activeSnoozesRef.current, newItem);
      replaceActiveSnoozes(nextSnoozes, true);

      let nextNotifs = inAppNotificationsRef.current;
      if (params.removeNotifId) {
        nextNotifs = nextNotifs.filter((n) => n.id !== params.removeNotifId);
        setInAppNotifications(nextNotifs);
      }

      syncNotifStateToCloud(
        nextNotifs,
        notificationsClearedAtRef.current,
        sentNotificationsRef.current,
        nextSnoozes
      );

      if (isCapacitorNativeRuntime()) {
        void scheduleNativeSnoozeAlarm(newItem);
      }

      if (!params.silentToast) {
        showToast(`Ditunda ${formatSnoozeLabel(newItem.minutes)}`, newItem.title, 'info');
      }
    },
    [
      inAppNotificationsRef,
      notificationsClearedAtRef,
      replaceActiveSnoozes,
      sentNotificationsRef,
      setInAppNotifications,
      showToast,
      syncNotifStateToCloud,
    ]
  );

  const handleExtendSnooze = useCallback(
    (snoozeId: string, addMinutes = 15) => {
      const safeAdd = clampSnoozeMinutes(addMinutes, 15);
      const { nextList, updated } = extendActiveSnooze(
        activeSnoozesRef.current,
        snoozeId,
        safeAdd,
        Date.now()
      );
      if (!updated) return;
      replaceActiveSnoozes(nextList, true);

      syncNotifStateToCloud(
        inAppNotificationsRef.current,
        notificationsClearedAtRef.current,
        sentNotificationsRef.current,
        nextList
      );

      if (isCapacitorNativeRuntime()) {
        void scheduleNativeSnoozeAlarm(updated);
      }
      showToast(`Diperpanjang +${formatSnoozeLabel(safeAdd)}`, updated.title, 'info');
    },
    [
      inAppNotificationsRef,
      notificationsClearedAtRef,
      replaceActiveSnoozes,
      sentNotificationsRef,
      showToast,
      syncNotifStateToCloud,
    ]
  );

  const handleCancelSnooze = useCallback(
    (snoozeId: string) => {
      const target = activeSnoozesRef.current.find((s) => s.id === snoozeId);
      if (!target) return;
      const nextSnoozes = activeSnoozesRef.current.filter((s) => s.id !== snoozeId);
      replaceActiveSnoozes(nextSnoozes, true);

      syncNotifStateToCloud(
        inAppNotificationsRef.current,
        notificationsClearedAtRef.current,
        sentNotificationsRef.current,
        nextSnoozes
      );

      if (isCapacitorNativeRuntime()) {
        void cancelNativeSnoozeAlarm(target.taskId);
      }
      showToast('Tunda Alarm Dibatalkan', target.title, 'info');
    },
    [
      inAppNotificationsRef,
      notificationsClearedAtRef,
      replaceActiveSnoozes,
      sentNotificationsRef,
      showToast,
      syncNotifStateToCloud,
    ]
  );

  const evaluateDueSnoozes = useCallback(() => {
    const current = activeSnoozesRef.current;
    if (current.length === 0) return;
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const trashSet = new Set(trashedTasksRef.current.map((t) => t.id));
    const { stillPending, dueItems, droppedStale } = partitionDueSnoozes(
      current,
      tasksRef.current,
      trashSet,
      nowMs
    );

    if (dueItems.length === 0 && !droppedStale) return;

    replaceActiveSnoozes(stillPending, true);

    const newInAppEntries: InAppNotification[] = [];
    const nextSentMap = { ...sentNotificationsRef.current };
    let sentChanged = false;
    const clearedCutoff = notificationsClearedAtRef.current;
    const nativeRuntime = isCapacitorNativeRuntime();

    for (const due of dueItems) {
      const wakeKey = `snooze_wake_${due.id}`;
      if (nextSentMap[wakeKey]) continue;
      nextSentMap[wakeKey] = nowIso;
      sentChanged = true;

      const wakeTitle = `Tunda ${formatSnoozeLabel(due.minutes)}: ${due.title}`;
      const wakeBody = due.body || 'Waktunya menindaklanjuti tugas ini.';

      const entry: InAppNotification = {
        id: `snz_wake_${due.id}`,
        title: wakeTitle,
        body: wakeBody,
        taskId: due.taskId,
        urgent: Boolean(due.urgent),
        kind: due.kind,
        createdAt: nowIso,
        read: false,
      };
      const entryMs = Date.parse(entry.createdAt);
      const cutoffMs = clearedCutoff ? Date.parse(clearedCutoff) : NaN;
      const isAfterClear =
        !clearedCutoff ||
        (Number.isFinite(entryMs) && Number.isFinite(cutoffMs)
          ? entryMs > cutoffMs
          : entry.createdAt > clearedCutoff);
      if (isAfterClear) {
        newInAppEntries.push(entry);
      }

      if (!nativeRuntime && pushEnabledRef.current) {
        void dispatchSystemPushNotification(
          wakeTitle,
          wakeBody,
          wakeKey,
          Boolean(due.urgent),
          due.taskId,
          undefined,
          due.kind,
          due.minutes
        );
      }
    }

    if (sentChanged) {
      sentNotificationsRef.current = nextSentMap;
      setSentNotifications(nextSentMap);
    }

    const existingIds = new Set(inAppNotificationsRef.current.map((n) => n.id));
    const uniqueNew = newInAppEntries.filter((n) => !existingIds.has(n.id));
    const nextNotifs =
      uniqueNew.length > 0
        ? [...uniqueNew, ...inAppNotificationsRef.current].slice(0, 80)
        : inAppNotificationsRef.current;

    if (uniqueNew.length > 0) {
      setInAppNotifications(nextNotifs);
      playChime(
        soundEnabledRef.current,
        uniqueNew[0].kind === 'reminder' ? 'reminder' : 'deadline'
      );
      showToast(uniqueNew[0].title, uniqueNew[0].body, uniqueNew[0].urgent ? 'danger' : 'warning');
    }

    syncNotifStateToCloud(nextNotifs, clearedCutoff, nextSentMap, stillPending);
  }, [
    inAppNotificationsRef,
    notificationsClearedAtRef,
    replaceActiveSnoozes,
    sentNotificationsRef,
    setInAppNotifications,
    setSentNotifications,
    showToast,
    syncNotifStateToCloud,
    tasksRef,
    trashedTasksRef,
  ]);

  evaluateDueSnoozesRef.current = evaluateDueSnoozes;

  const handleSnoozeNotification = useCallback(
    (notifId: string, minutes?: number) => {
      const notif = inAppNotifications.find((n) => n.id === notifId);
      if (!notif) return;
      const notifKind: 'deadline' | 'reminder' =
        notif.kind === 'reminder' ||
        (notif.kind !== 'deadline' && notif.title.startsWith('Pengingat'))
          ? 'reminder'
          : 'deadline';
      const linkedTask = tasks.find((t) => t.id === notif.taskId);
      const resolvedDefault = resolveTaskSnoozeMinutes(
        linkedTask,
        categories,
        { deadlineSnoozeMinutes, reminderSnoozeMinutes },
        notifKind
      );
      const safeMins = clampSnoozeMinutes(minutes ?? resolvedDefault, resolvedDefault);
      handleScheduleSnooze({
        taskId: notif.taskId,
        title: notif.title,
        body: notif.body,
        urgent: notif.urgent,
        kind: notifKind,
        minutes: safeMins,
        removeNotifId: notifId,
      });
    },
    [
      categories,
      deadlineSnoozeMinutes,
      handleScheduleSnooze,
      inAppNotifications,
      reminderSnoozeMinutes,
      tasks,
    ]
  );

  // Sync Persistent Snooze Alarms to Android OS AlarmManager
  useEffect(() => {
    if (!hydrated || !isCapacitorNativeRuntime()) return;
    const timer = window.setTimeout(() => {
      void syncNativeActiveSnoozes(
        activeSnoozes,
        pushEnabled,
        deadlineSnoozeMinutes,
        reminderSnoozeMinutes
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    activeSnoozes,
    pushEnabled,
    pushPermission,
    deadlineSnoozeMinutes,
    reminderSnoozeMinutes,
  ]);

  return {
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
    evaluateDueSnoozes,
    handleSnoozeNotification,
  };
}
