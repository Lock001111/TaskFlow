import type {
  GoogleCalendarEvent,
  GoogleCalendarInfo,
  TaskItem,
} from '../types/taskflow';
import { hasValidDeadline, hasValidReminder, isSafeHttpUrl, isValidDateStr, isValidTimeStr, toDateStr } from './utils';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';

export async function fetchCalendarList(accessToken: string): Promise<GoogleCalendarInfo[]> {
  const res = await fetch(`${CALENDAR_API_BASE}/users/me/calendarList`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memuat daftar Google Calendar (${res.status}): ${errText}`);
  }
  const data = await res.json();
  return (data.items || []).map((item: Record<string, unknown>) => ({
    id: String(item.id || 'primary'),
    summary: String(item.summaryOverride || item.summary || 'Kalender Utama'),
    primary: Boolean(item.primary),
    backgroundColor: String(item.backgroundColor || '#4f46e5'),
    accessRole: String(item.accessRole || 'reader'),
  }));
}

function parseGoogleDateTime(dtObj: { date?: string; dateTime?: string } | undefined): {
  date: string;
  time: string | null;
  isAllDay: boolean;
} {
  if (!dtObj) {
    return { date: toDateStr(new Date()), time: null, isAllDay: true };
  }
  if (dtObj.date && isValidDateStr(dtObj.date)) {
    return { date: dtObj.date, time: null, isAllDay: true };
  }
  if (dtObj.dateTime) {
    const d = new Date(dtObj.dateTime);
    if (!Number.isNaN(d.getTime())) {
      return {
        date: toDateStr(d),
        time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
        isAllDay: false,
      };
    }
  }
  return { date: toDateStr(new Date()), time: null, isAllDay: true };
}

export async function fetchCalendarEventsForMonth(
  accessToken: string,
  calendars: GoogleCalendarInfo[],
  selectedCalendarIds: string[],
  year: number,
  month: number
): Promise<GoogleCalendarEvent[]> {
  const timeMin = new Date(year, month, 1, 0, 0, 0, 0).toISOString();
  const timeMax = new Date(year, month + 1, 0, 23, 59, 59, 999).toISOString();
  const targetIds =
    selectedCalendarIds.length > 0 ? selectedCalendarIds : ['primary'];

  const results = await Promise.all(
    targetIds.map(async (calId) => {
      const calMeta = calendars.find((c) => c.id === calId);
      const eventsOut: GoogleCalendarEvent[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 4; page++) {
        const baseUrl = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(
          calId
        )}/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(
          timeMax
        )}&singleEvents=true&orderBy=startTime&maxResults=250${
          pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''
        }`;
        const res = await fetch(baseUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          if (res.status === 401) {
            throw new Error(
              'Sesi Google Calendar kedaluwarsa (401). Silakan hubungkan ulang akun Google Calendar.'
            );
          }
          break;
        }
        const data = await res.json();
        const items = Array.isArray(data.items) ? data.items : [];
        for (const ev of items as Record<string, unknown>[]) {
          const startParsed = parseGoogleDateTime(
            ev.start as { date?: string; dateTime?: string } | undefined
          );
          const endParsed = parseGoogleDateTime(
            ev.end as { date?: string; dateTime?: string } | undefined
          );
          eventsOut.push({
            id: String(ev.id || ''),
            calendarId: calId,
            calendarSummary: calMeta?.summary || (calId === 'primary' ? 'Utama' : calId),
            calendarColor: calMeta?.backgroundColor || '#0ea5e9',
            summary: String(ev.summary || '(Tanpa Judul)'),
            description: ev.description ? String(ev.description) : undefined,
            location: ev.location ? String(ev.location) : undefined,
            htmlLink: isSafeHttpUrl(ev.htmlLink) ? ev.htmlLink : undefined,
            updated: ev.updated ? String(ev.updated) : undefined,
            startDate: startParsed.date,
            startTime: startParsed.time,
            endDate: endParsed.date,
            endTime: endParsed.time,
            isAllDay: startParsed.isAllDay,
          });
        }
        pageToken =
          typeof data.nextPageToken === 'string' && data.nextPageToken.trim()
            ? data.nextPageToken.trim()
            : undefined;
        if (!pageToken) break;
      }
      return eventsOut;
    })
  );

  return results.flat();
}

export function resolveTargetCalendarForTask(
  task: Pick<TaskItem, 'category' | 'googleCalendarId'>,
  defaultCalendarId: string,
  categoryCalendarMap?: Record<string, string>
): string {
  const mapped = categoryCalendarMap?.[task.category];
  if (mapped && mapped.trim()) return mapped.trim();
  if (task.googleCalendarId && task.googleCalendarId.trim()) return task.googleCalendarId.trim();
  return defaultCalendarId || 'primary';
}

function buildEventPayloadFromTask(task: TaskItem) {
  const rawDate =
    hasValidDeadline(task) && task.dueDate
      ? task.dueDate
      : hasValidReminder(task) && task.reminderDate
      ? task.reminderDate
      : toDateStr(new Date());
  const date = isValidDateStr(rawDate) ? rawDate : toDateStr(new Date());
  const rawTime =
    hasValidDeadline(task) && task.dueTime
      ? task.dueTime
      : hasValidReminder(task) && task.reminderTime
      ? task.reminderTime
      : '09:00';
  const time = isValidTimeStr(rawTime) ? rawTime : '09:00';
  const parsedStart = new Date(`${date}T${time}:00`);
  const startDt = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;
  const endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';

  const subtaskLines =
    task.subtasks && task.subtasks.length > 0
      ? `\n\nSubtask:\n${task.subtasks
          .map((s) => `- [${s.done ? 'x' : ' '}] ${s.title}`)
          .join('\n')}`
      : '';

  return {
    summary: `[TaskFlow] ${task.title}`,
    description: `${task.description || 'Tugas dari TaskFlow Pro'}\nKategori: ${task.category}${
      task.subcategory ? ` > ${task.subcategory}` : ''
    }\nPrioritas: ${task.priority.toUpperCase()}${subtaskLines}`,
    start: {
      dateTime: startDt.toISOString(),
      timeZone: tz,
    },
    end: {
      dateTime: endDt.toISOString(),
      timeZone: tz,
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: task.priority === 'critical' ? 60 : 30 },
      ],
    },
  };
}

export async function createCalendarEventFromTask(
  accessToken: string,
  calendarId: string,
  task: TaskItem
): Promise<{ eventId: string; htmlLink?: string; updated?: string }> {
  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildEventPayloadFromTask(task)),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal membuat acara di Google Calendar (${res.status}): ${errText}`);
  }
  const data = await res.json();
  const eventId = typeof data?.id === 'string' ? data.id.trim() : '';
  if (!eventId) {
    throw new Error('Google Calendar tidak mengembalikan ID acara yang valid.');
  }
  return {
    eventId,
    htmlLink: isSafeHttpUrl(data.htmlLink) ? data.htmlLink : undefined,
    updated: data.updated ? String(data.updated) : new Date().toISOString(),
  };
}

export async function updateCalendarEventFromTask(
  accessToken: string,
  calendarId: string,
  eventId: string,
  task: TaskItem
): Promise<{ updated?: string }> {
  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(
      eventId
    )}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildEventPayloadFromTask(task)),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memperbarui acara Google Calendar (${res.status}): ${errText}`);
  }
  const data = await res.json();
  return { updated: data.updated ? String(data.updated) : new Date().toISOString() };
}

export async function createStandaloneCalendarEvent(
  accessToken: string,
  calendarId: string,
  payload: {
    summary: string;
    description?: string;
    date: string;
    startTime: string;
    durationMinutes: number;
  }
): Promise<{ eventId: string }> {
  const safeDate = isValidDateStr(payload.date) ? payload.date : toDateStr(new Date());
  const safeTime = isValidTimeStr(payload.startTime) ? payload.startTime : '09:00';
  const parsedStart = new Date(`${safeDate}T${safeTime}:00`);
  const startDt = Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart;
  const endDt = new Date(startDt.getTime() + Math.max(15, payload.durationMinutes) * 60000);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';

  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: payload.summary,
        description: payload.description || '',
        start: { dateTime: startDt.toISOString(), timeZone: tz },
        end: { dateTime: endDt.toISOString(), timeZone: tz },
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal menambahkan jadwal Google Calendar (${res.status}): ${errText}`);
  }
  const data = await res.json();
  const eventId = typeof data?.id === 'string' ? data.id.trim() : '';
  if (!eventId) {
    throw new Error('Google Calendar tidak mengembalikan ID jadwal yang valid.');
  }
  return { eventId };
}

export async function deleteCalendarEvent(
  accessToken: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const res = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(
      eventId
    )}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const errText = await res.text();
    throw new Error(`Gagal menghapus acara Google Calendar (${res.status}): ${errText}`);
  }
}

export interface TwoWayGoogleToTaskItem {
  task: TaskItem;
  event: GoogleCalendarEvent;
  nextTitle: string;
  nextDate: string;
  nextTime: string | null;
  reason: string;
}

export interface TwoWayTaskToGoogleItem {
  task: TaskItem;
  event: GoogleCalendarEvent;
  calendarId: string;
  reason: string;
}

export interface TwoWayUnlinkedCreateItem {
  task: TaskItem;
  calendarId: string;
}

export interface TwoWaySyncPlan {
  fromGoogleToTask: TwoWayGoogleToTaskItem[];
  fromTaskToGoogle: TwoWayTaskToGoogleItem[];
  unlinkedCreates: TwoWayUnlinkedCreateItem[];
  unchangedCount: number;
}

function stripTaskFlowPrefix(summary: string): string {
  return summary.replace(/^\[TaskFlow\]\s*/i, '').trim() || 'Tanpa Judul';
}

function safeTimeMs(raw: string | undefined): number {
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

export function analyzeTwoWayCalendarSync(
  tasks: TaskItem[],
  googleEvents: GoogleCalendarEvent[],
  defaultTargetCalendarId: string,
  categoryCalendarMap?: Record<string, string>
): TwoWaySyncPlan {
  const eventById = new Map<string, GoogleCalendarEvent>();
  googleEvents.forEach((ev) => {
    if (ev.id) eventById.set(ev.id, ev);
  });

  const fromGoogleToTask: TwoWayGoogleToTaskItem[] = [];
  const fromTaskToGoogle: TwoWayTaskToGoogleItem[] = [];
  const unlinkedCreates: TwoWayUnlinkedCreateItem[] = [];
  let unchangedCount = 0;

  tasks
    .filter((t) => t.status === 'active')
    .forEach((task) => {
      const targetCalId = resolveTargetCalendarForTask(
        task,
        defaultTargetCalendarId,
        categoryCalendarMap
      );
      if (!task.googleCalendarEventId) {
        if (hasValidDeadline(task) || hasValidReminder(task)) {
          unlinkedCreates.push({ task, calendarId: targetCalId });
        }
        return;
      }

      const ev = eventById.get(task.googleCalendarEventId);
      if (!ev) return;

      const taskDate = hasValidDeadline(task)
        ? task.dueDate
        : hasValidReminder(task)
        ? task.reminderDate || null
        : null;
      const taskTime = hasValidDeadline(task)
        ? task.dueTime || '09:00'
        : hasValidReminder(task)
        ? task.reminderTime || '09:00'
        : '09:00';

      const evTitleClean = stripTaskFlowPrefix(ev.summary);
      const evTimeNorm = ev.startTime || '09:00';

      const dateDiffers = Boolean(taskDate && ev.startDate !== taskDate);
      const timeDiffers = Boolean(!ev.isAllDay && taskTime && evTimeNorm !== taskTime);
      const titleDiffers = evTitleClean !== task.title.trim();

      if (!dateDiffers && !timeDiffers && !titleDiffers) {
        unchangedCount += 1;
        return;
      }

      const evUpdatedMs = safeTimeMs(ev.updated);
      const lastSyncedMs = safeTimeMs(task.googleCalendarUpdatedAt);
      const taskUpdatedMs = safeTimeMs(task.updatedAt);

      const googleIsNewer =
        evUpdatedMs > lastSyncedMs + 5000 && evUpdatedMs >= taskUpdatedMs;

      const diffs: string[] = [];
      if (dateDiffers) diffs.push(`Tanggal ${taskDate} -> ${ev.startDate}`);
      if (timeDiffers) diffs.push(`Jam ${taskTime} -> ${evTimeNorm}`);
      if (titleDiffers) diffs.push('Judul berubah');

      if (googleIsNewer) {
        fromGoogleToTask.push({
          task,
          event: ev,
          nextTitle: evTitleClean,
          nextDate: ev.startDate,
          nextTime: ev.isAllDay ? taskTime : evTimeNorm,
          reason: `Google Calendar lebih baru (${diffs.join(', ')})`,
        });
      } else {
        fromTaskToGoogle.push({
          task,
          event: ev,
          calendarId: ev.calendarId || targetCalId,
          reason: `Tugas TaskFlow lebih baru (${diffs.join(', ')})`,
        });
      }
    });

  return { fromGoogleToTask, fromTaskToGoogle, unlinkedCreates, unchangedCount };
}
