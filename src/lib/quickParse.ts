import type { CategoryGroup, Priority } from '../types/taskflow';
import { addDays, toDateStr } from './utils';

export interface ParsedQuickTask {
  title: string;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  category: string | null;
  subcategory: string | null;
  priority: Priority | null;
  tokensDetected: string[];
}

const WEEKDAY_MAP: Record<string, number> = {
  minggu: 0,
  ahad: 0,
  sunday: 0,
  senin: 1,
  monday: 1,
  selasa: 2,
  tuesday: 2,
  rabu: 3,
  wednesday: 3,
  kamis: 4,
  thursday: 4,
  jumat: 5,
  "jum'at": 5,
  friday: 5,
  sabtu: 6,
  saturday: 6,
};

function nextWeekdayDate(targetDay: number): Date {
  const now = new Date();
  const current = now.getDay();
  let diff = (targetDay - current + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(now, diff);
}

export function parseQuickTaskInput(
  rawInput: string,
  categories: CategoryGroup[]
): ParsedQuickTask {
  let working = ` ${rawInput} `;
  const tokensDetected: string[] = [];

  let priority: Priority | null = null;
  let category: string | null = null;
  let subcategory: string | null = null;
  let hasDeadline = true;
  let dueDate: string | null = null;
  let dueTime: string | null = null;

  // 1. Priority parsing: !kritis, !tinggi, !sedang, !rendah (or English variants)
  const prioRegex = /(?:^|\s)!(kritis|critical|mendesak|urgent|tinggi|high|sedang|normal|medium|rendah|low)(?=\s|$)/i;
  const prioMatch = working.match(prioRegex);
  if (prioMatch) {
    const token = prioMatch[1].toLowerCase();
    if (['kritis', 'critical', 'mendesak', 'urgent'].includes(token)) priority = 'critical';
    else if (['tinggi', 'high'].includes(token)) priority = 'high';
    else if (['sedang', 'normal', 'medium'].includes(token)) priority = 'medium';
    else if (['rendah', 'low'].includes(token)) priority = 'low';
    if (priority) tokensDetected.push(`!${prioMatch[1]}`);
    working = working.replace(prioMatch[0], ' ');
  }

  // 2. Category parsing: #Kategori or #Kategori/Subkategori
  const catRegex = /(?:^|\s)#([^\s#/]+)(?:\/([^\s#]+))?(?=\s|$)/i;
  const catMatch = working.match(catRegex);
  if (catMatch) {
    const rawCat = catMatch[1].toLowerCase();
    const rawSub = catMatch[2]?.toLowerCase() || '';
    const matchedCat = categories.find((c) => c.name.toLowerCase() === rawCat);
    if (matchedCat) {
      category = matchedCat.name;
      if (rawSub) {
        const matchedSub = matchedCat.subcategories.find((s) => s.toLowerCase() === rawSub);
        subcategory = matchedSub || catMatch[2];
      }
      tokensDetected.push(`#${category}${subcategory ? `/${subcategory}` : ''}`);
    } else {
      category = catMatch[1].charAt(0).toUpperCase() + catMatch[1].slice(1);
      if (catMatch[2]) subcategory = catMatch[2];
      tokensDetected.push(`#${category}`);
    }
    working = working.replace(catMatch[0], ' ');
  }

  // 3. No-deadline phrases
  const noDlRegex = /(?:^|\s)(tanpa deadline|tanpa batas|fleksibel)(?=\s|$)/i;
  const noDlMatch = working.match(noDlRegex);
  if (noDlMatch) {
    hasDeadline = false;
    dueDate = null;
    dueTime = null;
    tokensDetected.push('Tanpa Deadline');
    working = working.replace(noDlMatch[0], ' ');
  }

  // 4. Date parsing (only if deadline active)
  if (hasDeadline) {
    const today = new Date();
    const relDateRegex = /(?:^|\s)(hari ini|today|besok|tomorrow|lusa|akhir pekan|weekend)(?=\s|$)/i;
    const relMatch = working.match(relDateRegex);
    if (relMatch) {
      const kw = relMatch[1].toLowerCase();
      if (kw === 'hari ini' || kw === 'today') dueDate = toDateStr(today);
      else if (kw === 'besok' || kw === 'tomorrow') dueDate = toDateStr(addDays(today, 1));
      else if (kw === 'lusa') dueDate = toDateStr(addDays(today, 2));
      else if (kw === 'akhir pekan' || kw === 'weekend') {
        const sat = nextWeekdayDate(6);
        dueDate = toDateStr(sat);
      }
      tokensDetected.push(relMatch[1]);
      working = working.replace(relMatch[0], ' ');
    } else {
      // N hari lagi / N hari
      const nDaysRegex = /(?:^|\s)(\d{1,3})\s*hari(?:\s+lagi)?(?=\s|$)/i;
      const nDaysMatch = working.match(nDaysRegex);
      if (nDaysMatch) {
        dueDate = toDateStr(addDays(today, Number(nDaysMatch[1])));
        tokensDetected.push(`${nDaysMatch[1]} hari lagi`);
        working = working.replace(nDaysMatch[0], ' ');
      } else {
        // Weekday names
        const wdRegex = /(?:^|\s)(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?=\s|$)/i;
        const wdMatch = working.match(wdRegex);
        if (wdMatch) {
          const dayIdx = WEEKDAY_MAP[wdMatch[1].toLowerCase()];
          if (dayIdx !== undefined) {
            dueDate = toDateStr(nextWeekdayDate(dayIdx));
            tokensDetected.push(wdMatch[1]);
            working = working.replace(wdMatch[0], ' ');
          }
        } else {
          // Explicit DD/MM or DD/MM/YYYY or DD-MM
          const dmyRegex = /(?:^|\s)(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=\s|$)/;
          const dmyMatch = working.match(dmyRegex);
          if (dmyMatch) {
            const d = Number(dmyMatch[1]);
            const m = Number(dmyMatch[2]);
            let y = dmyMatch[3] ? Number(dmyMatch[3]) : today.getFullYear();
            if (y < 100) y += 2000;
            if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
              dueDate = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
              tokensDetected.push(dmyMatch[0].trim());
              working = working.replace(dmyMatch[0], ' ');
            }
          }
        }
      }
    }

    // 5. Time parsing: jam 19:00, jam 19, 19:30, 19.30, pukul 08:00
    const timeRegex = /(?:^|\s)(?:(?:jam|pukul)\s+)?([01]?\d|2[0-3])[:.]([0-5]\d)(?=\s|$)/i;
    const timeMatch = working.match(timeRegex);
    if (timeMatch) {
      const hh = String(Number(timeMatch[1])).padStart(2, '0');
      const mm = timeMatch[2];
      dueTime = `${hh}:${mm}`;
      tokensDetected.push(dueTime);
      working = working.replace(timeMatch[0], ' ');
    } else {
      const jamOnlyRegex = /(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])(?=\s|$)/i;
      const jamMatch = working.match(jamOnlyRegex);
      if (jamMatch) {
        const hh = String(Number(jamMatch[1])).padStart(2, '0');
        dueTime = `${hh}:00`;
        tokensDetected.push(`jam ${hh}:00`);
        working = working.replace(jamMatch[0], ' ');
      } else {
        const todRegex = /(?:^|\s)(pagi|siang|sore|malam)(?=\s|$)/i;
        const todMatch = working.match(todRegex);
        if (todMatch) {
          const tod = todMatch[1].toLowerCase();
          dueTime =
            tod === 'pagi'
              ? '08:00'
              : tod === 'siang'
              ? '12:00'
              : tod === 'sore'
              ? '16:00'
              : '19:30';
          tokensDetected.push(`${todMatch[1]} (${dueTime})`);
          working = working.replace(todMatch[0], ' ');
        }
      }
    }
  }

  const cleanTitle = working.replace(/\s+/g, ' ').trim();
  return {
    title: cleanTitle || rawInput.trim(),
    hasDeadline,
    dueDate,
    dueTime,
    category,
    subcategory,
    priority,
    tokensDetected,
  };
}
