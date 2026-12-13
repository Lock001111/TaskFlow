/* Service Worker background push, notification click actions, & periodic deadline check for TaskFlow Pro */

function formatSnoozeLabelSW(minutesRaw) {
  const mins = Math.max(1, Math.min(10080, Math.round(Number(minutesRaw) || 15)));
  if (mins === 1440) return 'Besok (24j)';
  if (mins > 1440 && mins % 1440 === 0) return `${mins / 1440} Hari`;
  if (mins >= 60 && mins % 60 === 0) return `${mins / 60} Jam`;
  if (mins > 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${h}j ${rem}m`;
  }
  return `${mins}m`;
}

async function readAppStateFromIndexedDB() {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('TaskFlowProDB_v5', 1);
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = () => reject(req.error);
    });
    const state = await new Promise((resolve) => {
      const tx = db.transaction('appData', 'readonly');
      const req = tx.objectStore('appData').get('mainState');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    return state;
  } catch {
    return null;
  }
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    if (event.data) {
      payload = event.data.json();
    }
  } catch {
    payload = {
      notification: {
        title: 'Pengingat Tugas',
        body: event.data ? event.data.text() : 'Ada tugas yang perlu perhatian Anda.',
      },
    };
  }

  const notif = payload.notification || payload;
  const data = payload.data || {};
  const title = notif.title || 'Pengingat Tugas';
  const body = notif.body || 'Periksa jadwal tugas Anda sekarang.';
  const taskId = data.taskId || '';
  const urgent = data.urgent === true || data.urgent === 'true';
  const kind = data.kind === 'reminder' ? 'reminder' : 'deadline';

  event.waitUntil(
    readAppStateFromIndexedDB().then((state) => {
      const dlMins = state?.settings?.deadlineSnoozeMinutes ?? 15;
      const remMins = state?.settings?.reminderSnoozeMinutes ?? 60;
      const rawSnooze = Number(data.snoozeMinutes) || (kind === 'reminder' ? remMins : dlMins);
      const snoozeMins = Math.max(1, Math.min(10080, Math.round(rawSnooze)));
      const options = {
        body,
        icon: './pwa-192x192.png',
        badge: './pwa-192x192.png',
        tag: data.tag || (taskId ? `taskflow-${taskId}` : 'taskflow-push'),
        requireInteraction: urgent,
        data: {
          taskId,
          kind,
          snoozeMinutes: snoozeMins,
          url: data.url || self.registration.scope,
        },
        actions: taskId
          ? [
              { action: 'complete', title: 'Tandai Selesai' },
              { action: 'snooze', title: `Tunda ${formatSnoozeLabelSW(snoozeMins)}` },
            ]
          : [{ action: 'open', title: 'Buka Aplikasi' }],
      };
      return self.registration.showNotification(title, options);
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const taskId = data.taskId || '';
  const kind = data.kind === 'reminder' ? 'reminder' : 'deadline';
  const snoozeMinutes =
    typeof data.snoozeMinutes === 'number' && !Number.isNaN(data.snoozeMinutes)
      ? data.snoozeMinutes
      : kind === 'reminder'
      ? 60
      : 15;
  const action = event.action || 'open';

  let targetUrl = self.registration.scope || '/';
  if (taskId && action === 'complete') {
    const u = new URL(targetUrl);
    u.searchParams.set('completeTaskId', taskId);
    targetUrl = u.toString();
  } else if (taskId && action === 'snooze') {
    const u = new URL(targetUrl);
    u.searchParams.set('snoozeTaskId', taskId);
    u.searchParams.set('snoozeMinutes', String(snoozeMinutes));
    u.searchParams.set('snoozeKind', kind);
    targetUrl = u.toString();
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'TASKFLOW_NOTIF_ACTION',
            action,
            taskId,
            kind,
            snoozeMinutes,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'taskflow-deadline-check') {
    event.waitUntil(checkDueTasksFromIndexedDB());
  }
});

async function checkDueTasksFromIndexedDB() {
  try {
    const state = await readAppStateFromIndexedDB();
    if (!state || !Array.isArray(state.tasks)) return;

    const dlMins = Math.max(1, Math.min(10080, Math.round(Number(state.settings?.deadlineSnoozeMinutes) || 15)));
    const remMins = Math.max(1, Math.min(10080, Math.round(Number(state.settings?.reminderSnoozeMinutes) || 60)));

    const nowMs = Date.now();
    for (const t of state.tasks) {
      if (t.status !== 'active') continue;
      const isDeadline = Boolean(t.hasDeadline !== false && t.dueDate);
      const isReminder = !isDeadline && Boolean(t.hasReminder && t.reminderDate);
      if (!isDeadline && !isReminder) continue;
      const schedDate = isDeadline ? t.dueDate : t.reminderDate;
      const schedTime = (isDeadline ? t.dueTime : t.reminderTime) || '09:00';
      const targetMs = new Date(`${schedDate}T${schedTime}:00`).getTime();
      if (Number.isNaN(targetMs)) continue;
      const diffMs = targetMs - nowMs;
      if (diffMs <= 3600000 && diffMs >= -86400000) {
        const isOverdue = isDeadline && diffMs < 0;
        const kind = isDeadline ? 'deadline' : 'reminder';
        const snoozeMins = isDeadline ? dlMins : remMins;
        const prefix = isDeadline
          ? isOverdue
            ? 'Terlambat'
            : 'Deadline'
          : 'Pengingat';
        await self.registration.showNotification(
          `${prefix}: ${t.title}`,
          {
            body: `${isDeadline ? 'Deadline' : 'Pengingat'}: ${schedDate} ${schedTime} · ${t.category || 'Umum'}`,
            icon: './pwa-192x192.png',
            badge: './pwa-192x192.png',
            tag: `bg-sync-${t.id}-${schedDate}`,
            requireInteraction: isOverdue || t.priority === 'critical' || t.priority === 'high',
            data: { taskId: t.id, kind, snoozeMinutes: snoozeMins, url: self.registration.scope },
            actions: [
              { action: 'complete', title: 'Tandai Selesai' },
              { action: 'snooze', title: `Tunda ${formatSnoozeLabelSW(snoozeMins)}` },
            ],
          }
        );
      }
    }
  } catch {
    // Silent fallback in background worker
  }
}
