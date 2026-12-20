import type {
  CategoryGroup,
  Priority,
  QuickPresetKind,
  RecurrenceType,
} from '../types/taskflow';
import {
  addDays,
  isValidDateStr,
  normalizeTag,
  resolveQuickAddDefaultDateTime,
  sanitizeTagList,
  smartTitleCase,
  toDateStr,
  type QuickAddDefaultTimeConfig,
} from './utils';

export interface ParsedQuickTask {
  title: string;
  hasDeadline: boolean;
  dueDate: string | null;
  dueTime: string | null;
  hasReminder: boolean;
  reminderDate: string | null;
  reminderTime: string | null;
  explicitSchedule: 'deadline' | 'reminder' | 'none' | 'unspecified';
  category: string | null;
  subcategory: string | null;
  priority: Priority | null;
  recurrence: RecurrenceType | null;
  tags: string[];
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

const WEEKDAY_PATTERN =
  "senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday";

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  nop: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

const MONTH_NAME_PATTERN =
  'januari|january|jan|februari|february|feb|maret|march|mar|april|apr|mei|may|juni|june|jun|juli|july|jul|agustus|august|agu|agt|aug|september|sept|sep|oktober|october|okt|oct|november|nov|nop|desember|december|des|dec';

function formatValidYmd(yearNum: number, monthNum: number, dayNum: number): string | null {
  let y = yearNum;
  if (y >= 0 && y < 100) y += 2000;
  if (y < 1970 || y > 2100 || monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) {
    return null;
  }
  const candidate = `${String(y).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
  return isValidDateStr(candidate) ? candidate : null;
}

function nextWeekdayDate(targetDay: number): Date {
  const now = new Date();
  const current = now.getDay();
  let diff = (targetDay - current + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(now, diff);
}

const TOD_PATTERN = 'pagi|siang|sore|petang|malam';

function resolveHourWithPeriod(rawHour: number, period?: string | null): number {
  const h = rawHour;
  if (!period) return ((h % 24) + 24) % 24;
  const p = period.toLowerCase();
  if (p === 'pagi') {
    return h === 12 ? 0 : h;
  }
  if (p === 'siang') {
    return h >= 1 && h <= 5 ? h + 12 : h;
  }
  if (p === 'sore' || p === 'petang') {
    return h >= 1 && h <= 8 ? h + 12 : h;
  }
  if (p === 'malam') {
    if (h === 12) return 0;
    return h >= 6 && h <= 11 ? h + 12 : h;
  }
  return ((h % 24) + 24) % 24;
}

function formatTimeWithModifier(
  rawHour: number,
  period: string | null | undefined,
  modifier: string | null | undefined,
  offsetMinutes: number
): string {
  const baseH = resolveHourWithPeriod(rawHour, period);
  let totalMins = baseH * 60;
  if (modifier && modifier.toLowerCase() === 'kurang') {
    totalMins -= offsetMinutes;
  } else {
    totalMins += offsetMinutes;
  }
  totalMins = ((totalMins % 1440) + 1440) % 1440;
  const hh = Math.floor(totalMins / 60);
  const mm = totalMins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseQuickTaskInput(
  rawInput: string,
  categories: CategoryGroup[],
  knownTags: string[] = [],
  defaultTimeConfig?: QuickAddDefaultTimeConfig | null
): ParsedQuickTask {
  let working = ` ${rawInput} `;
  const tokensDetected: string[] = [];

  let priority: Priority | null = null;
  let category: string | null = null;
  let subcategory: string | null = null;
  let recurrence: RecurrenceType | null = null;
  const collectedTags: string[] = [];

  // 1. Priority parsing: !kritis, !tinggi, !sedang, !rendah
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

  // 2. Scan all #tokens -> match Category(/Sub) or collect as Hashtags (#tag)
  const hashMatches = Array.from(working.matchAll(/(?:^|\s)#([^\s#]+)(?=\s|$)/g));
  for (const m of hashMatches) {
    const body = m[1];
    const [part1, part2] = body.split('/');
    const matchedCat = categories.find(
      (c) => c.name.toLowerCase() === part1.toLowerCase()
    );
    if (matchedCat && !category) {
      category = matchedCat.name;
      if (part2) {
        const matchedSub = matchedCat.subcategories.find(
          (s) => s.toLowerCase() === part2.toLowerCase()
        );
        subcategory = matchedSub || part2;
      }
      if (matchedCat.tags && matchedCat.tags.length > 0) {
        collectedTags.push(...matchedCat.tags);
      }
      tokensDetected.push(`#${category}${subcategory ? `/${subcategory}` : ''}`);
    } else {
      const cleanTag = normalizeTag(body);
      if (cleanTag) {
        collectedTags.push(cleanTag);
        tokensDetected.push(`#${cleanTag}`);
      }
    }
    working = working.replace(m[0], ' ');
  }

  // 2B. Bare category & subcategory matching without '#' (longest match first; keeps natural wording in title)
  const escapeReg = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const buildPhraseRegex = (phrase: string) =>
    new RegExp(`(^|[\\s,.;:!?(\\[\\"'])(${escapeReg(phrase)})(?=$|[\\s,.;:!?\\)\\"'])`, 'i');

  if (!category && categories.length > 0) {
    // First check explicit "Category/Subcategory" without '#'
    for (const c of categories) {
      for (const s of c.subcategories || []) {
        const slashRx = buildPhraseRegex(`${c.name}/${s}`);
        const slashMatch = working.match(slashRx);
        if (slashMatch) {
          category = c.name;
          subcategory = s;
          if (c.tags && c.tags.length > 0) collectedTags.push(...c.tags);
          tokensDetected.push(`${c.name}/${s}`);
          working = working.replace(slashMatch[0], slashMatch[1] || ' ');
          break;
        }
      }
      if (category) break;
    }
  }

  if (!category && categories.length > 0) {
    // Match bare category name (longest category name first)
    const sortedCats = [...categories].sort((a, b) => b.name.length - a.name.length);
    let matchedCatObj: CategoryGroup | undefined;
    for (const c of sortedCats) {
      if (!c.name) continue;
      const catMatch = working.match(buildPhraseRegex(c.name));
      if (catMatch) {
        matchedCatObj = c;
        category = c.name;
        if (c.tags && c.tags.length > 0) collectedTags.push(...c.tags);
        working = working.replace(catMatch[0], catMatch[1] || ' ');
        break;
      }
    }

    if (matchedCatObj) {
      // Also check if any subcategory of the matched category appears in the text
      const sortedOwnSubs = [...(matchedCatObj.subcategories || [])].sort(
        (a, b) => b.length - a.length
      );
      for (const s of sortedOwnSubs) {
        if (!s) continue;
        const subMatch = working.match(buildPhraseRegex(s));
        if (subMatch) {
          subcategory = s;
          working = working.replace(subMatch[0], subMatch[1] || ' ');
          break;
        }
      }
      tokensDetected.push(`${matchedCatObj.name}${subcategory ? `/${subcategory}` : ''}`);
    } else {
      // Check all subcategories across all categories (longest subcategory name first)
      const subPairs: { cat: CategoryGroup; sub: string }[] = [];
      for (const c of categories) {
        for (const s of c.subcategories || []) {
          if (s.trim()) subPairs.push({ cat: c, sub: s });
        }
      }
      subPairs.sort((a, b) => b.sub.length - a.sub.length);
      for (const pair of subPairs) {
        const subMatch = working.match(buildPhraseRegex(pair.sub));
        if (subMatch) {
          category = pair.cat.name;
          subcategory = pair.sub;
          if (pair.cat.tags && pair.cat.tags.length > 0) collectedTags.push(...pair.cat.tags);
          tokensDetected.push(`${pair.cat.name}/${pair.sub}`);
          working = working.replace(subMatch[0], subMatch[1] || ' ');
          break;
        }
      }
    }
  } else if (category && !subcategory) {
    // Category was matched via #Category — also allow bare subcategory mention
    const matchedCatObj = categories.find((c) => c.name.toLowerCase() === category!.toLowerCase());
    if (matchedCatObj) {
      const sortedOwnSubs = [...(matchedCatObj.subcategories || [])].sort(
        (a, b) => b.length - a.length
      );
      for (const s of sortedOwnSubs) {
        if (!s) continue;
        const subMatch = working.match(buildPhraseRegex(s));
        if (subMatch) {
          subcategory = s;
          tokensDetected.push(`${matchedCatObj.name}/${s}`);
          working = working.replace(subMatch[0], subMatch[1] || ' ');
          break;
        }
      }
    }
  }

  // 3. Recurrence parsing
  const recPatterns: { regex: RegExp; value: RecurrenceType; label: string }[] = [
    { regex: /(?:^|\s)(?:setiap hari|tiap hari|harian|daily)(?=\s|$)/i, value: 'daily', label: 'Harian' },
    { regex: /(?:^|\s)(?:setiap minggu|tiap minggu|mingguan|weekly)(?=\s|$)/i, value: 'weekly', label: 'Mingguan' },
    { regex: /(?:^|\s)(?:setiap bulan|tiap bulan|bulanan|monthly)(?=\s|$)/i, value: 'monthly', label: 'Bulanan' },
    { regex: /(?:^|\s)(?:setiap tahun|tiap tahun|tahunan|yearly)(?=\s|$)/i, value: 'yearly', label: 'Tahunan' },
  ];
  for (const rp of recPatterns) {
    const rm = working.match(rp.regex);
    if (rm) {
      recurrence = rp.value;
      tokensDetected.push(rp.label);
      working = working.replace(rm[0], ' ');
      break;
    }
  }

  // 4. Detect No-Deadline vs Reminder-only vs Deadline keywords
  let explicitNoDeadline = false;
  let explicitReminder = false;
  let explicitDeadlineWord = false;

  const noDlRegex = /(?:^|\s)(tanpa deadline|tanpa batas waktu|tanpa batas|fleksibel)(?=\s|$)/i;
  const noDlMatch = working.match(noDlRegex);
  if (noDlMatch) {
    explicitNoDeadline = true;
    tokensDetected.push('Tanpa Deadline');
    working = working.replace(noDlMatch[0], ' ');
  }

  const remRegex = /(?:^|\s)(ingatkan|ingatin|reminder|pengingat|remind)(?=\s|$)/i;
  const remMatch = working.match(remRegex);
  if (remMatch) {
    explicitReminder = true;
    tokensDetected.push('Pengingat');
    working = working.replace(remMatch[0], ' ');
  }

  const dlWordRegex = /(?:^|\s)(deadline|batas waktu|jatuh tempo)(?=\s|$)/i;
  const dlWordMatch = working.match(dlWordRegex);
  if (dlWordMatch) {
    explicitDeadlineWord = true;
    tokensDetected.push('Deadline');
    working = working.replace(dlWordMatch[0], ' ');
  }

  // 5. Date parsing
  let parsedDate: string | null = null;
  let parsedTime: string | null = null;
  const today = new Date();

  const nextWeekRegex = /(?:^|\s)(minggu depan|pekan depan|next week)(?=\s|$)/i;
  const nextWeekMatch = working.match(nextWeekRegex);
  const weekdayComboRegex = new RegExp(
    `(?:^|\\s)(?:(?:besok|tomorrow)\\s+(?:hari\\s+)?(${WEEKDAY_PATTERN})|(${WEEKDAY_PATTERN})\\s+(?:depan|ini|besok)|hari\\s+(${WEEKDAY_PATTERN}))(?=\\s|$)`,
    'i'
  );
  const weekdayComboMatch = working.match(weekdayComboRegex);
  const relDateRegex = /(?:^|\s)(hari ini|today|besok|tomorrow|lusa|akhir pekan|weekend)(?=\s|$)/i;
  const relMatch = working.match(relDateRegex);

  if (nextWeekMatch) {
    parsedDate = toDateStr(addDays(today, 7));
    tokensDetected.push(nextWeekMatch[1]);
    working = working.replace(nextWeekMatch[0], ' ');
  } else if (weekdayComboMatch) {
    const matchedDay = (
      weekdayComboMatch[1] ||
      weekdayComboMatch[2] ||
      weekdayComboMatch[3] ||
      ''
    ).toLowerCase();
    const dayIdx = WEEKDAY_MAP[matchedDay];
    if (dayIdx !== undefined) {
      parsedDate = toDateStr(nextWeekdayDate(dayIdx));
      tokensDetected.push(weekdayComboMatch[0].trim());
      working = working.replace(weekdayComboMatch[0], ' ');
    }
  } else if (relMatch) {
    const kw = relMatch[1].toLowerCase();
    if (kw === 'hari ini' || kw === 'today') parsedDate = toDateStr(today);
    else if (kw === 'besok' || kw === 'tomorrow') parsedDate = toDateStr(addDays(today, 1));
    else if (kw === 'lusa') parsedDate = toDateStr(addDays(today, 2));
    else if (kw === 'akhir pekan' || kw === 'weekend') {
      parsedDate = toDateStr(nextWeekdayDate(6));
    }
    tokensDetected.push(relMatch[1]);
    working = working.replace(relMatch[0], ' ');
  } else {
    const nDaysRegex = /(?:^|\s)(\d{1,3})\s*hari(?:\s+lagi)?(?=\s|$)/i;
    const nDaysMatch = working.match(nDaysRegex);
    if (nDaysMatch) {
      parsedDate = toDateStr(addDays(today, Number(nDaysMatch[1])));
      tokensDetected.push(`${nDaysMatch[1]} hari lagi`);
      working = working.replace(nDaysMatch[0], ' ');
    } else {
      const wdRegex = new RegExp(`(?:^|\\s)(${WEEKDAY_PATTERN})(?=\\s|$)`, 'i');
      const wdMatch = working.match(wdRegex);
      if (wdMatch) {
        const dayIdx = WEEKDAY_MAP[wdMatch[1].toLowerCase()];
        if (dayIdx !== undefined) {
          parsedDate = toDateStr(nextWeekdayDate(dayIdx));
          tokensDetected.push(wdMatch[0].trim());
          working = working.replace(wdMatch[0], ' ');
        }
      } else {
        const isoDateRegex = /(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?=\s|$)/;
        const isoMatch = working.match(isoDateRegex);
        if (isoMatch) {
          const valid = formatValidYmd(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
          if (valid) {
            parsedDate = valid;
            tokensDetected.push(isoMatch[0].trim());
            working = working.replace(isoMatch[0], ' ');
          }
        }

        if (!parsedDate) {
          const dMonthYRegex = new RegExp(
            `(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(\\d{1,2})\\s+(${MONTH_NAME_PATTERN})(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)`,
            'i'
          );
          const dmMatch = working.match(dMonthYRegex);
          if (dmMatch) {
            const mNum = MONTH_NAME_MAP[dmMatch[2].toLowerCase()];
            const yNum = dmMatch[3] ? Number(dmMatch[3]) : today.getFullYear();
            const valid = mNum ? formatValidYmd(yNum, mNum, Number(dmMatch[1])) : null;
            if (valid) {
              parsedDate = valid;
              tokensDetected.push(dmMatch[0].trim());
              working = working.replace(dmMatch[0], ' ');
            }
          }
        }

        if (!parsedDate) {
          const monthDYRegex = new RegExp(
            `(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(${MONTH_NAME_PATTERN})\\s+(\\d{1,2})(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)`,
            'i'
          );
          const mdMatch = working.match(monthDYRegex);
          if (mdMatch) {
            const mNum = MONTH_NAME_MAP[mdMatch[1].toLowerCase()];
            const yNum = mdMatch[3] ? Number(mdMatch[3]) : today.getFullYear();
            const valid = mNum ? formatValidYmd(yNum, mNum, Number(mdMatch[2])) : null;
            if (valid) {
              parsedDate = valid;
              tokensDetected.push(mdMatch[0].trim());
              working = working.replace(mdMatch[0], ' ');
            }
          }
        }

        if (!parsedDate) {
          const dmyRegex = /(?:^|\s)(?:tanggal\s+|tgl\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=\s|$)/i;
          const dmyMatch = working.match(dmyRegex);
          if (dmyMatch) {
            const yNum = dmyMatch[3] ? Number(dmyMatch[3]) : today.getFullYear();
            const valid = formatValidYmd(yNum, Number(dmyMatch[2]), Number(dmyMatch[1]));
            if (valid) {
              parsedDate = valid;
              tokensDetected.push(dmyMatch[0].trim());
              working = working.replace(dmyMatch[0], ' ');
            }
          }
        }
      }
    }
  }

  // 6. Time parsing (supports HH:MM [tod], H <tod> [lebih/lewat/kurang M menit], H lebih/kurang M <tod>, setengah H <tod>, jam H, standalone tod)
  const timeRegex = new RegExp(
    `(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?:\\s+(${TOD_PATTERN}))?(?=\\s|$)`,
    'i'
  );
  const timeMatch = working.match(timeRegex);
  if (timeMatch) {
    parsedTime = formatTimeWithModifier(
      Number(timeMatch[1]),
      timeMatch[3],
      null,
      Number(timeMatch[2])
    );
    tokensDetected.push(parsedTime);
    working = working.replace(timeMatch[0], ' ');
  } else {
    const hourTodOffsetRegex = new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(${TOD_PATTERN})(?:\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?)?(?=\\s|$)`,
      'i'
    );
    const hourOffsetTodRegex = new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?\\s+(${TOD_PATTERN})(?=\\s|$)`,
      'i'
    );
    const jamOffsetRegex =
      /(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])\s+(lebih|lewat|kurang)\s+([0-5]?\d)(?:\s*(?:menit|mnt))?(?=\s|$)/i;
    const halfHourRegex = new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?setengah\\s+(1[0-2]|[1-9])(?:\\s+(${TOD_PATTERN}))?(?=\\s|$)`,
      'i'
    );

    const halfM = working.match(halfHourRegex);
    const hTodM = !halfM ? working.match(hourTodOffsetRegex) : null;
    const hOffsetTodM = !halfM && !hTodM ? working.match(hourOffsetTodRegex) : null;
    const jamOffsetM = !halfM && !hTodM && !hOffsetTodM ? working.match(jamOffsetRegex) : null;

    if (halfM) {
      const targetH = Number(halfM[1]);
      const baseH = targetH === 1 ? 12 : targetH - 1;
      parsedTime = formatTimeWithModifier(baseH, halfM[2], null, 30);
      tokensDetected.push(`${halfM[0].trim()} (${parsedTime})`);
      working = working.replace(halfM[0], ' ');
    } else if (hTodM) {
      parsedTime = formatTimeWithModifier(
        Number(hTodM[1]),
        hTodM[2],
        hTodM[3],
        hTodM[4] ? Number(hTodM[4]) : 0
      );
      tokensDetected.push(`${hTodM[0].trim()} (${parsedTime})`);
      working = working.replace(hTodM[0], ' ');
    } else if (hOffsetTodM) {
      parsedTime = formatTimeWithModifier(
        Number(hOffsetTodM[1]),
        hOffsetTodM[4],
        hOffsetTodM[2],
        Number(hOffsetTodM[3])
      );
      tokensDetected.push(`${hOffsetTodM[0].trim()} (${parsedTime})`);
      working = working.replace(hOffsetTodM[0], ' ');
    } else if (jamOffsetM) {
      parsedTime = formatTimeWithModifier(
        Number(jamOffsetM[1]),
        null,
        jamOffsetM[2],
        Number(jamOffsetM[3])
      );
      tokensDetected.push(`${jamOffsetM[0].trim()} (${parsedTime})`);
      working = working.replace(jamOffsetM[0], ' ');
    } else {
      const jamOnlyRegex = /(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])(?=\s|$)/i;
      const jamMatch = working.match(jamOnlyRegex);
      if (jamMatch) {
        const hh = String(Number(jamMatch[1])).padStart(2, '0');
        parsedTime = `${hh}:00`;
        tokensDetected.push(`jam ${hh}:00`);
        working = working.replace(jamMatch[0], ' ');
      } else {
        const todRegex = new RegExp(`(?:^|\\s)(${TOD_PATTERN})(?=\\s|$)`, 'i');
        const todMatch = working.match(todRegex);
        if (todMatch) {
          const tod = todMatch[1].toLowerCase();
          parsedTime =
            tod === 'pagi'
              ? '08:00'
              : tod === 'siang'
              ? '12:00'
              : tod === 'sore' || tod === 'petang'
              ? '16:00'
              : '19:30';
          tokensDetected.push(`${todMatch[1]} (${parsedTime})`);
          working = working.replace(todMatch[0], ' ');
        }
      }
    }
  }

  // 7. Resolve Deadline vs Reminder vs Unspecified
  let hasDeadline = false;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let hasReminder = false;
  let reminderDate: string | null = null;
  let reminderTime: string | null = null;
  let explicitSchedule: ParsedQuickTask['explicitSchedule'] = 'unspecified';

  const defDateTime = resolveQuickAddDefaultDateTime(defaultTimeConfig, today);

  if (explicitNoDeadline) {
    explicitSchedule = 'none';
  } else if (explicitReminder && !explicitDeadlineWord) {
    hasReminder = true;
    reminderDate = parsedDate || (parsedTime ? toDateStr(today) : defDateTime.date);
    reminderTime = parsedTime || defDateTime.time;
    explicitSchedule = 'reminder';
  } else if (explicitDeadlineWord || parsedDate || parsedTime) {
    hasDeadline = true;
    dueDate = parsedDate || (parsedTime ? toDateStr(today) : defDateTime.date);
    dueTime = parsedTime || defDateTime.time;
    explicitSchedule = 'deadline';
  }

  // 7B. Bare hashtag matching against registered hashtags (attach tag WITHOUT stripping word from title)
  if (knownTags.length > 0) {
    const uniqueKnownTags = Array.from(
      new Set(knownTags.map((tg) => normalizeTag(tg)).filter(Boolean))
    ).sort((a, b) => b.length - a.length);
    for (const tg of uniqueKnownTags) {
      if (collectedTags.includes(tg)) continue;
      const bareTagMatch = working.match(buildPhraseRegex(tg));
      if (bareTagMatch) {
        collectedTags.push(tg);
        tokensDetected.push(`#${tg}`);
      }
    }
  }

  const cleanTitle = working.replace(/\s+/g, ' ').trim();
  const formattedTitle = smartTitleCase(cleanTitle || rawInput.trim());
  return {
    title: formattedTitle || cleanTitle || rawInput.trim(),
    hasDeadline,
    dueDate,
    dueTime,
    hasReminder,
    reminderDate,
    reminderTime,
    explicitSchedule,
    category,
    subcategory,
    priority,
    recurrence,
    tags: sanitizeTagList(collectedTags),
    tokensDetected,
  };
}

export interface QuickPresetSuggestion {
  label: string;
  trigger: string;
  kind: QuickPresetKind;
  group: string;
}

export function getQuickPresetSuggestions(
  categories: CategoryGroup[],
  knownTags: string[]
): QuickPresetSuggestion[] {
  const list: QuickPresetSuggestion[] = [
    // Deadline presets
    { label: 'Hari Ini', trigger: 'hari ini', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Besok', trigger: 'besok', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Lusa', trigger: 'lusa', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Kamis Depan', trigger: 'kamis depan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Jumat Depan', trigger: 'jumat depan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Senin Depan', trigger: 'senin depan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Akhir Pekan', trigger: 'akhir pekan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: '3 Hari Lagi', trigger: '3 hari lagi', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Malam Ini 19:30', trigger: 'hari ini malam', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Tanpa Batas', trigger: 'tanpa deadline', kind: 'deadline', group: 'Deadline (Batas Waktu)' },

    // Reminder-only presets (NO deadline)
    { label: 'Ingatkan Hari Ini', trigger: 'ingatkan hari ini 09:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Ingatkan Besok Pagi', trigger: 'ingatkan besok 08:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Ingatkan Malam Ini', trigger: 'ingatkan hari ini 19:30', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Ingatkan Kamis Depan', trigger: 'ingatkan kamis depan 09:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Ingatkan Senin Depan', trigger: 'ingatkan senin depan 09:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },

    // Priority
    { label: 'Kritis', trigger: '!kritis', kind: 'priority', group: 'Prioritas' },
    { label: 'Tinggi', trigger: '!tinggi', kind: 'priority', group: 'Prioritas' },
    { label: 'Sedang', trigger: '!sedang', kind: 'priority', group: 'Prioritas' },
    { label: 'Rendah', trigger: '!rendah', kind: 'priority', group: 'Prioritas' },

    // Recurrence
    { label: 'Harian', trigger: 'harian', kind: 'recurrence', group: 'Pengulangan' },
    { label: 'Mingguan', trigger: 'mingguan', kind: 'recurrence', group: 'Pengulangan' },
    { label: 'Bulanan', trigger: 'bulanan', kind: 'recurrence', group: 'Pengulangan' },
    { label: 'Tahunan', trigger: 'tahunan', kind: 'recurrence', group: 'Pengulangan' },
  ];

  // Categories & Subcategories
  categories.forEach((c) => {
    list.push({
      label: c.name,
      trigger: `#${c.name}`,
      kind: 'category',
      group: 'Kategori & Subkategori',
    });
    (c.subcategories || []).forEach((s) => {
      list.push({
        label: `${c.name}/${s}`,
        trigger: `#${c.name}/${s}`,
        kind: 'category',
        group: 'Kategori & Subkategori',
      });
    });
  });

  // Known Hashtags
  knownTags.forEach((tg) => {
    list.push({
      label: `#${tg}`,
      trigger: `#${tg}`,
      kind: 'tag',
      group: 'Hashtag (#Tag)',
    });
  });

  return list;
}

export interface QuickPresetValidationResult {
  valid: boolean;
  reason: string;
  normalizedTrigger: string;
  detectedKind: QuickPresetKind;
  matchedParameters: string[];
}

export function validateQuickPresetTrigger(
  triggerRaw: string,
  preferredKind: QuickPresetKind,
  categories: CategoryGroup[],
  knownTags: string[]
): QuickPresetValidationResult {
  const trimmed = triggerRaw.trim();
  if (!trimmed) {
    return {
      valid: false,
      reason: 'Kata kunci pemicu wajib diisi.',
      normalizedTrigger: '',
      detectedKind: preferredKind,
      matchedParameters: [],
    };
  }

  const lowerKnownTags = new Set(knownTags.map((t) => normalizeTag(t)).filter(Boolean));
  const lower = trimmed.toLowerCase();

  // Single #token check
  if (/^#[^\s#]+$/.test(trimmed)) {
    const body = trimmed.slice(1);
    const [p1, p2] = body.split('/');
    const matchedCat = categories.find((c) => c.name.toLowerCase() === p1.toLowerCase());
    if (matchedCat) {
      if (p2) {
        const matchedSub = matchedCat.subcategories.find(
          (s) => s.toLowerCase() === p2.toLowerCase()
        );
        if (!matchedSub) {
          return {
            valid: false,
            reason: `Subkategori "${p2}" tidak ditemukan di kategori "${matchedCat.name}".`,
            normalizedTrigger: trimmed,
            detectedKind: 'category',
            matchedParameters: [],
          };
        }
        return {
          valid: true,
          reason: `Dikenali sebagai Kategori & Subkategori (${matchedCat.name}/${matchedSub}).`,
          normalizedTrigger: `#${matchedCat.name}/${matchedSub}`,
          detectedKind: 'category',
          matchedParameters: [`#${matchedCat.name}/${matchedSub}`],
        };
      }
      return {
        valid: true,
        reason: `Dikenali sebagai Kategori (${matchedCat.name}).`,
        normalizedTrigger: `#${matchedCat.name}`,
        detectedKind: 'category',
        matchedParameters: [`#${matchedCat.name}`],
      };
    }

    const normTag = normalizeTag(body);
    if (!normTag) {
      return {
        valid: false,
        reason: 'Format hashtag tidak valid.',
        normalizedTrigger: trimmed,
        detectedKind: 'tag',
        matchedParameters: [],
      };
    }
    return {
      valid: true,
      reason: lowerKnownTags.has(normTag)
        ? `Dikenali sebagai hashtag terdaftar (#${normTag}).`
        : `Dikenali sebagai pemicu hashtag baru (#${normTag}).`,
      normalizedTrigger: `#${normTag}`,
      detectedKind: 'tag',
      matchedParameters: [`#${normTag}`],
    };
  }

  // Exact match to an existing category name or subcategory name without '#'
  const bareCat = categories.find((c) => c.name.toLowerCase() === lower);
  if (bareCat) {
    return {
      valid: true,
      reason: `Dikenali sebagai Kategori "${bareCat.name}".`,
      normalizedTrigger: `#${bareCat.name}`,
      detectedKind: 'category',
      matchedParameters: [`#${bareCat.name}`],
    };
  }
  for (const c of categories) {
    const sub = (c.subcategories || []).find((s) => s.toLowerCase() === lower);
    if (sub) {
      return {
        valid: true,
        reason: `Dikenali sebagai Subkategori "${c.name}/${sub}".`,
        normalizedTrigger: `#${c.name}/${sub}`,
        detectedKind: 'category',
        matchedParameters: [`#${c.name}/${sub}`],
      };
    }
  }

  // Exact bare word match to an existing #tag (e.g., 'pergi' ONLY if tag 'pergi' exists!)
  const bareNormalizedTag = normalizeTag(trimmed);
  if (!trimmed.includes(' ') && bareNormalizedTag && lowerKnownTags.has(bareNormalizedTag)) {
    return {
      valid: true,
      reason: `Diterima karena cocok dengan hashtag aktif "#${bareNormalizedTag}".`,
      normalizedTrigger: `#${bareNormalizedTag}`,
      detectedKind: 'tag',
      matchedParameters: [`#${bareNormalizedTag}`],
    };
  }

  // Support bare priority keywords if kind === 'priority' or prefixed with !
  const barePrioWords: Record<string, string> = {
    kritis: '!kritis',
    critical: '!kritis',
    mendesak: '!kritis',
    urgent: '!kritis',
    tinggi: '!tinggi',
    high: '!tinggi',
    sedang: '!sedang',
    medium: '!sedang',
    normal: '!sedang',
    rendah: '!rendah',
    low: '!rendah',
  };
  if (barePrioWords[lower]) {
    return {
      valid: true,
      reason: `Dikenali sebagai parameter prioritas (${barePrioWords[lower]}).`,
      normalizedTrigger: barePrioWords[lower],
      detectedKind: 'priority',
      matchedParameters: [barePrioWords[lower]],
    };
  }

  // Normalize reminder prefix if user chose kind === 'reminder' and gave a date/time like "besok 09:00"
  let testText = trimmed;
  if (
    preferredKind === 'reminder' &&
    !/(?:^|\s)(ingatkan|ingatin|reminder|pengingat|remind)(?=\s|$)/i.test(testText)
  ) {
    testText = `ingatkan ${testText}`;
  }

  // Parse full input and verify ZERO unrecognized leftover tokens!
  const parsed = parseQuickTaskInput(testText, categories);

  // Build clean working leftover by checking if title still equals raw or contains unparsed bare text
  // Re-run token stripping using the same patterns as parseQuickTaskInput:
  let leftover = ` ${testText} `
    .replace(/(?:^|\s)!(kritis|critical|mendesak|urgent|tinggi|high|sedang|normal|medium|rendah|low)(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)#([^\s#]+)(?=\s|$)/g, ' ')
    .replace(/(?:^|\s)(?:setiap hari|tiap hari|harian|daily|setiap minggu|tiap minggu|mingguan|weekly|setiap bulan|tiap bulan|bulanan|monthly|setiap tahun|tiap tahun|tahunan|yearly)(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)(tanpa deadline|tanpa batas waktu|tanpa batas|fleksibel|ingatkan|ingatin|reminder|pengingat|remind|deadline|batas waktu|jatuh tempo)(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)(minggu depan|pekan depan|next week)(?=\s|$)/gi, ' ')
    .replace(
      new RegExp(
        `(?:^|\\s)(?:(?:besok|tomorrow)\\s+(?:hari\\s+)?(?:${WEEKDAY_PATTERN})|(?:${WEEKDAY_PATTERN})\\s+(?:depan|ini|besok)|hari\\s+(?:${WEEKDAY_PATTERN}))(?=\\s|$)`,
        'gi'
      ),
      ' '
    )
    .replace(/(?:^|\s)(hari ini|today|besok|tomorrow|lusa|akhir pekan|weekend)(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)\d{1,3}\s*hari(?:\s+lagi)?(?=\s|$)/gi, ' ')
    .replace(new RegExp(`(?:^|\\s)(?:${WEEKDAY_PATTERN})(?=\\s|$)`, 'gi'), ' ')
    .replace(/(?:^|\s)\d{4}-\d{1,2}-\d{1,2}(?=\s|$)/g, ' ')
    .replace(new RegExp(`(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?\\d{1,2}\\s+(?:${MONTH_NAME_PATTERN})(?:\\s*,?\\s*\\d{2,4})?(?=\\s|$)`, 'gi'), ' ')
    .replace(new RegExp(`(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(?:${MONTH_NAME_PATTERN})\\s+\\d{1,2}(?:\\s*,?\\s*\\d{2,4})?(?=\\s|$)`, 'gi'), ' ')
    .replace(/(?:^|\s)(?:tanggal\s+|tgl\s+)?\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?=\s|$)/gi, ' ')
    .replace(new RegExp(`(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?:\\s+(?:${TOD_PATTERN}))?(?=\\s|$)`, 'gi'), ' ')
    .replace(new RegExp(`(?:^|\\s)(?:(?:jam|pukul)\\s+)?setengah\\s+(?:1[0-2]|[1-9])(?:\\s+(?:${TOD_PATTERN}))?(?=\\s|$)`, 'gi'), ' ')
    .replace(new RegExp(`(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(?:${TOD_PATTERN})(?:\\s+(?:lebih|lewat|kurang)\\s+[0-5]?\\d(?:\\s*(?:menit|mnt))?)?(?=\\s|$)`, 'gi'), ' ')
    .replace(new RegExp(`(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(?:lebih|lewat|kurang)\\s+[0-5]?\\d(?:\\s*(?:menit|mnt))?\\s+(?:${TOD_PATTERN})(?=\\s|$)`, 'gi'), ' ')
    .replace(/(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])\s+(?:lebih|lewat|kurang)\s+[0-5]?\d(?:\s*(?:menit|mnt))?(?=\s|$)/gi, ' ')
    .replace(/(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])(?=\s|$)/gi, ' ')
    .replace(new RegExp(`(?:^|\\s)(?:${TOD_PATTERN})(?=\\s|$)`, 'gi'), ' ')
    .trim();

  if (leftover.length > 0 || parsed.tokensDetected.length === 0) {
    return {
      valid: false,
      reason: `Kata "${leftover || trimmed}" tidak masuk ke parameter sistem (Tanggal/Jam, Pengingat, Prioritas, Pengulangan, Kategori/Subkategori, atau Hashtag terdaftar). Jika ini hashtag, ketik dengan awalan "#" atau daftarkan hashtag "${trimmed}" terlebih dahulu.`,
      normalizedTrigger: trimmed,
      detectedKind: preferredKind,
      matchedParameters: parsed.tokensDetected,
    };
  }

  let detectedKind: QuickPresetKind = preferredKind;
  if (parsed.explicitSchedule === 'reminder') detectedKind = 'reminder';
  else if (parsed.explicitSchedule === 'deadline' || parsed.explicitSchedule === 'none') {
    detectedKind = 'deadline';
  } else if (parsed.priority) detectedKind = 'priority';
  else if (parsed.recurrence) detectedKind = 'recurrence';
  else if (parsed.category) detectedKind = 'category';
  else if (parsed.tags.length > 0) detectedKind = 'tag';

  return {
    valid: true,
    reason: `Valid · Parameter dikenali: ${parsed.tokensDetected.join(', ')}`,
    normalizedTrigger: testText,
    detectedKind,
    matchedParameters: parsed.tokensDetected,
  };
}
