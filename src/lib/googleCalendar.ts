import type {
  GoogleCalendarEvent,
  GoogleCalendarInfo,
  TaskItem,
} from '../types/taskflow';
import { hasValidDeadline, toDateStr } from './utils';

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
  if (dtObj.date) {
    return { date: dtObj.date, time: null, isAllDay: true };
  }
  if (dtObj.dateTime) {
    const d = new Date(dtObj.dateTime);
    return {
      date: toDateStr(d),
      time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      isAllDay: false,
    };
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
  const timeMin = new Date(year, month, 1, 0, 0, 0).toISOString();
  const timeMax = new Date(year, month + 1, 0, 23, 59, 59).toISOString();
  const targetIds =
    selectedCalendarIds.length > 0 ? selectedCalendarIds : ['primary'];

  const results = await Promise.all(
    targetIds.map(async (calId) => {
      const calMeta = calendars.find((c) => c.id === calId);
      const url = `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(
        calId
      )}/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(
        timeMax
      )}&singleEvents=true&orderBy=startTime&maxResults=250`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.items || []).map((ev: Record<string, unknown>): GoogleCalendarEvent => {
        const startParsed = parseGoogleDateTime(
          ev.start as { date?: string; dateTime?: string } | undefined
        );
        const endParsed = parseGoogleDateTime(
          ev.end as { date?: string; dateTime?: string } | undefined
        );
        return {
          id: String(ev.id || ''),
          calendarId: calId,
          calendarSummary: calMeta?.summary || (calId === 'primary' ? 'Utama' : calId),
          calendarColor: calMeta?.backgroundColor || '#0ea5e9',
          summary: String(ev.summary || '(Tanpa Judul)'),
          description: ev.description ? String(ev.description) : undefined,
          location: ev.location ? String(ev.location) : undefined,
          htmlLink: ev.htmlLink ? String(ev.htmlLink) : undefined,
          startDate: startParsed.date,
          startTime: startParsed.time,
          endDate: endParsed.date,
          endTime: endParsed.time,
          isAllDay: startParsed.isAllDay,
        };
      });
    })
  );

  return results.flat();
}

function buildEventPayloadFromTask(task: TaskItem) {
  const date = hasValidDeadline(task) && task.dueDate ? task.dueDate : toDateStr(new Date());
  const time = task.dueTime || '09:00';
  const startDt = new Date(`${date}T${time}:00`);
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
): Promise<{ eventId: string; htmlLink?: string }> {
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
  return { eventId: String(data.id), htmlLink: data.htmlLink };
}

export async function updateCalendarEventFromTask(
  accessToken: string,
  calendarId: string,
  eventId: string,
  task: TaskItem
): Promise<void> {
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
  const startDt = new Date(`${payload.date}T${payload.startTime || '09:00'}:00`);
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
  return { eventId: String(data.id) };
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
