/* Service Worker background push, notification click actions, & periodic deadline check for TaskFlow Pro */

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    if (event.data) {
      payload = event.data.json();
    }
  } catch {
    payload = {
      notification: {
        title: 'Pengingat Tugas TaskFlow Pro',
        body: event.data ? event.data.text() : 'Ada tugas mendesak yang perlu perhatian Anda.',
      },
    };
  }

  const notif = payload.notification || payload;
  const data = payload.data || {};
  const title = notif.title || 'Pengingat TaskFlow Pro';
  const body = notif.body || 'Periksa jadwal tugas Anda sekarang.';
  const taskId = data.taskId || '';
  const urgent = data.urgent === true || data.urgent === 'true';

  const options = {
    body,
    icon: './pwa-192x192.png',
    badge: './pwa-192x192.png',
    tag: data.tag || (taskId ? `taskflow-${taskId}` : 'taskflow-push'),
    requireInteraction: urgent,
    data: {
      taskId,
      url: data.url || self.registration.scope,
    },
    actions: taskId
      ? [
          { action: 'complete', title: 'Tandai Selesai' },
          { action: 'snooze', title: 'Tunda 15m' },
        ]
      : [{ action: 'open', title: 'Buka Aplikasi' }],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const taskId = data.taskId || '';
  const action = event.action || 'open';

  let targetUrl = self.registration.scope || '/';
  if (taskId && action === 'complete') {
    const u = new URL(targetUrl);
    u.searchParams.set('completeTaskId', taskId);
    targetUrl = u.toString();
  } else if (taskId && action === 'snooze') {
    const u = new URL(targetUrl);
    u.searchParams.set('snoozeTaskId', taskId);
    targetUrl = u.toString();
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'TASKFLOW_NOTIF_ACTION', action, taskId });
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
  if (typeof indexedDB === 'undefined') return;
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
    if (!state || !Array.isArray(state.tasks)) return;

    const nowMs = Date.now();
    for (const t of state.tasks) {
      if (t.status !== 'active') continue;
      const isDeadline = Boolean(t.hasDeadline && t.dueDate);
      const isReminder = !isDeadline && Boolean(t.hasReminder && t.reminderDate);
      if (!isDeadline && !isReminder) continue;
      const schedDate = isDeadline ? t.dueDate : t.reminderDate;
      const schedTime = (isDeadline ? t.dueTime : t.reminderTime) || '09:00';
      const targetMs = new Date(`${schedDate}T${schedTime}:00`).getTime();
      if (Number.isNaN(targetMs)) continue;
      const diffMs = targetMs - nowMs;
      if (diffMs <= 3600000 && diffMs >= -86400000) {
        const isOverdue = isDeadline && diffMs < 0;
        const prefix = isDeadline
          ? isOverdue
            ? 'Terlambat'
            : 'Segera Jatuh Tempo'
          : 'Pengingat';
        await self.registration.showNotification(
          `${prefix}: ${t.title}`,
          {
            body: `${isDeadline ? 'Deadline' : 'Pengingat'}: ${schedDate} ${schedTime} · ${t.category || 'Umum'}`,
            icon: './pwa-192x192.png',
            badge: './pwa-192x192.png',
            tag: `bg-sync-${t.id}-${schedDate}`,
            requireInteraction: isOverdue || t.priority === 'critical' || t.priority === 'high',
            data: { taskId: t.id, url: self.registration.scope },
            actions: [
              { action: 'complete', title: 'Tandai Selesai' },
              { action: 'snooze', title: 'Tunda 15m' },
            ],
          }
        );
      }
    }
  } catch {
    // Silent fallback in background worker
  }
}
