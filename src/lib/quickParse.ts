import type {
  CategoryGroup,
  CustomIntervalUnit,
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
  customIntervalValue: number;
  customIntervalUnit: CustomIntervalUnit;
  tags: string[];
  tokensDetected: string[];
}

export interface QuickParseCatalogEntry {
  syntax: string;
  example: string;
  description: string;
}

export interface QuickParseCatalogGroup {
  id: string;
  title: string;
  subtitle: string;
  entries: QuickParseCatalogEntry[];
}

export const QUICK_PARSE_CATALOG: QuickParseCatalogGroup[] = [
  {
    id: 'schedule_mode',
    title: 'Jenis Jadwal (Deadline vs Reminder)',
    subtitle: 'Tugas dengan tanggal, jam, atau siklus otomatis masuk Deadline kecuali memakai kata pengingat.',
    entries: [
      {
        syntax: '<tanggal/jam/siklus>',
        example: 'Kirim laporan besok 14:00',
        description: 'Default otomatis masuk ke Deadline.',
      },
      {
        syntax: 'reminder · remind · pengingat · notif · notifikasi · ingatkan',
        example: 'Notif minum vitamin setiap hari 08:00',
        description: 'Mengubah jadwal menjadi Pengingat (Reminder).',
      },
      {
        syntax: 'deadline · batas waktu · jatuh tempo',
        example: 'Deadline bayar pajak akhir bulan',
        description: 'Memaksa jadwal masuk ke Deadline meski ada kata lain.',
      },
      {
        syntax: 'tanpa deadline · tanpa batas waktu · tanpa batas · fleksibel',
        example: 'Rapikan folder arsip tanpa deadline',
        description: 'Menyimpan tugas tanpa tanggal/jam jadwal.',
      },
    ],
  },
  {
    id: 'relative_offsets',
    title: 'Tanggal Relatif & Rentang Periode',
    subtitle: 'Menghitung tanggal relatif dari hari ini dan batas awal/akhir periode.',
    entries: [
      {
        syntax: 'hari ini · besok · lusa · besok lusa',
        example: 'Bayar tagihan besok lusa',
        description: 'Besok = +1 hari, lusa / besok lusa = +2 hari dari hari ini.',
      },
      {
        syntax: '<N> hari/minggu/bulan/tahun lagi',
        example: 'Perpanjang domain 5 bulan lagi',
        description: 'Menambah N hari, minggu (+7h), bulan, atau tahun dari hari ini.',
      },
      {
        syntax: 'minggu depan · bulan depan · tahun depan',
        example: 'Evaluasi proyek bulan depan',
        description: '+7 hari, +1 bulan, atau +1 tahun dari tanggal hari ini.',
      },
      {
        syntax: 'akhir minggu · akhir pekan · weekend',
        example: 'Belanja bulanan akhir minggu',
        description: 'Sabtu minggu ini (jika ditulis hari Minggu menjadi Sabtu depan / +6 hari).',
      },
      {
        syntax: 'akhir bulan · akhir tahun',
        example: 'Tutup buku akhir bulan',
        description: 'Tanggal terakhir bulan ini atau 31 Desember tahun ini.',
      },
      {
        syntax: 'awal minggu · awal pekan · awal bulan · awal tahun',
        example: 'Cek tagihan awal bulan',
        description: 'Senin berikutnya, tanggal 1 bulan depan, atau 1 Januari tahun depan.',
      },
    ],
  },
  {
    id: 'weekdays_dates',
    title: 'Nama Hari & Tanggal Kalender',
    subtitle: 'Membedakan hari terdekat dengan hari di pekan depan serta format kalender.',
    entries: [
      {
        syntax: '<hari> · <hari> depan · besok <hari> · hari minggu depan · besok minggu',
        example: 'Rapat besok selasa 10:00',
        description: 'Hari terdekat ke depan (jika hari ini sama, otomatis +7 hari).',
      },
      {
        syntax: '<hari> minggu depan · <hari> pekan depan',
        example: 'Presentasi selasa minggu depan',
        description: 'Hari tersebut pada minggu depan kalender (Senin–Minggu berikutnya).',
      },
      {
        syntax: 'YYYY-MM-DD · DD MMM YYYY · DD/MM/YYYY · DD/MM',
        example: 'Audit stok 15 agu 2026',
        description: 'Format tanggal spesifik (mendukung awalan "tgl" atau "tanggal").',
      },
    ],
  },
  {
    id: 'time_rules',
    title: 'Waktu, Jam & Relatif Menit/Jam',
    subtitle: 'Penentuan jam spesifik maupun waktu relatif dari saat ini.',
    entries: [
      {
        syntax: 'HH:MM · HH.MM · jam <J> · pukul <J>',
        example: 'Call vendor jam 14:30',
        description: 'Format jam 24 jam atau dengan keterangan pagi/siang/sore/malam.',
      },
      {
        syntax: '<J> pagi/siang/sore/petang/malam · lebih/kurang <M> menit',
        example: 'Telepon klien 3 sore lebih 15 menit',
        description: 'Konversi otomatis (cth: 3 sore = 15:00, 7 malam = 19:00).',
      },
      {
        syntax: 'setengah <J> [pagi/siang/sore/malam]',
        example: 'Berangkat setengah 9 pagi',
        description: 'Setengah 9 pagi = 08:30, setengah 4 sore = 15:30.',
      },
      {
        syntax: '<N> jam lagi · <N> menit lagi',
        example: 'Cek oven 45 menit lagi',
        description: 'Dihitung dari jam sekarang (otomatis pindah tanggal jika lewat tengah malam).',
      },
    ],
  },
  {
    id: 'recurrence_rules',
    title: 'Siklus & Pengulangan Otomatis',
    subtitle: 'Jika tanpa tanggal/jam, pengulangan dimulai hari ini pada jam default.',
    entries: [
      {
        syntax: 'setiap hari · tiap hari · harian · setiap minggu · mingguan · bulanan · tahunan',
        example: 'Backup database setiap minggu',
        description: 'Siklus berulang harian, mingguan (per hari ini), bulanan, atau tahunan.',
      },
      {
        syntax: 'setiap hari <hari> · tiap <hari>',
        example: 'Bersih-bersih setiap hari minggu',
        description: 'Siklus mingguan setiap hari tertentu (memulai di hari tersebut).',
      },
      {
        syntax: 'setiap <N> hari/minggu/bulan/tahun',
        example: 'Servis AC setiap 3 bulan',
        description: 'Siklus kustom tiap N hari, minggu, bulan, atau tahun.',
      },
      {
        syntax: 'setiap tanggal <N> · tiap tgl <N>',
        example: 'Bayar listrik setiap tanggal 20',
        description: 'Siklus bulanan pada tanggal N setiap bulan.',
      },
    ],
  },
  {
    id: 'meta_rules',
    title: 'Kategori, Tag, Prioritas & Input Ganda',
    subtitle: 'Pengelompokan otomatis dan penanganan input berantai.',
    entries: [
      {
        syntax: '#Kategori/Subkategori · Kategori Subkategori',
        example: '#Kerja/Laporan !tinggi',
        description: 'Mengisi kategori & subkategori (mendukung ketik langsung tanpa #).',
      },
      {
        syntax: '!kritis · !tinggi · !sedang · !rendah · #hashtag',
        example: 'Siapkan berkas !kritis #penting',
        description: 'Mengatur tingkat prioritas dan menyematkan #hashtag.',
      },
      {
        syntax: 'Input tanggal/jam ganda (Ambil Terakhir)',
        example: 'Besok minggu depan jam 9 jam 14:00',
        description: 'Jika ada dua waktu/tanggal bertumpuk, yang terakhir dipakai dan sisanya dibersihkan.',
      },
    ],
  },
];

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

const TOD_PATTERN = 'pagi|siang|sore|petang|malam';

function formatValidYmd(yearNum: number, monthNum: number, dayNum: number): string | null {
  let y = yearNum;
  if (y >= 0 && y < 100) y += 2000;
  if (y < 1970 || y > 2100 || monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) {
    return null;
  }
  const candidate = `${String(y).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
  return isValidDateStr(candidate) ? candidate : null;
}

function resolveUpcomingDayMonthDate(
  monthNum: number,
  dayNum: number,
  base: Date
): string | null {
  const todayStr = toDateStr(base);
  const startYear = base.getFullYear();
  for (let offset = 0; offset <= 8; offset++) {
    const candidate = formatValidYmd(startYear + offset, monthNum, dayNum);
    if (candidate && candidate >= todayStr) return candidate;
  }
  return null;
}

function resolveNextYearSameMonthDay(
  monthNum: number,
  dayNum: number,
  startYear: number
): string | null {
  for (let offset = 1; offset <= 8; offset++) {
    const candidate = formatValidYmd(startYear + offset, monthNum, dayNum);
    if (candidate) return candidate;
  }
  return null;
}

function isDateTimePastOrNow(dateStr: string, timeStr: string, now: Date): boolean {
  const ts = new Date(`${dateStr}T${timeStr}:00`).getTime();
  return !Number.isNaN(ts) && ts <= now.getTime();
}

function addMonthsClamped(base: Date, monthsToAdd: number): Date {
  const y = base.getFullYear();
  const m = base.getMonth();
  const d = base.getDate();
  const target = new Date(y, m + monthsToAdd, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(d, maxDay));
  return target;
}

function nextWeekdayDate(targetDay: number, base: Date = new Date()): Date {
  const current = base.getDay();
  let diff = (targetDay - current + 7) % 7;
  if (diff === 0) diff = 7;
  return addDays(base, diff);
}

function sameOrNextWeekdayDate(targetDay: number, base: Date = new Date()): Date {
  const diff = (targetDay - base.getDay() + 7) % 7;
  return addDays(base, diff);
}

function weekdayInNextWeekDate(targetDay: number, base: Date = new Date()): Date {
  const isoCurrentOffset = (base.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const thisMonday = addDays(base, -isoCurrentOffset);
  const nextMonday = addDays(thisMonday, 7);
  const isoTargetOffset = (targetDay + 6) % 7;
  return addDays(nextMonday, isoTargetOffset);
}

function endOfCurrentWeekSaturday(base: Date = new Date()): Date {
  // Saturday of current week; if Sunday (0), +6 days = next Saturday
  const diff = (6 - base.getDay() + 7) % 7;
  return addDays(base, diff);
}

function startOfNextWeekMonday(base: Date = new Date()): Date {
  const diff = (1 - base.getDay() + 7) % 7 || 7;
  return addDays(base, diff);
}

function endOfMonthDate(base: Date): Date {
  return new Date(base.getFullYear(), base.getMonth() + 1, 0);
}

function startOfNextMonthDate(base: Date): Date {
  return new Date(base.getFullYear(), base.getMonth() + 1, 1);
}

function endOfYearDate(base: Date): Date {
  return new Date(base.getFullYear(), 11, 31);
}

function startOfNextYearDate(base: Date): Date {
  return new Date(base.getFullYear() + 1, 0, 1);
}

function nextDayOfMonthDate(dayNum: number, base: Date): Date {
  const curDay = base.getDate();
  const targetMonthOffset = dayNum >= curDay ? 0 : 1;
  const candidate = new Date(base.getFullYear(), base.getMonth() + targetMonthOffset, 1);
  const maxDay = new Date(candidate.getFullYear(), candidate.getMonth() + 1, 0).getDate();
  candidate.setDate(Math.min(dayNum, maxDay));
  return candidate;
}

function maskSpan(str: string, start: number, end: number): string {
  return str.slice(0, start) + ' '.repeat(end - start) + str.slice(end);
}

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

interface MatchedDateCandidate {
  pos: number;
  dateStr: string;
  label: string;
  derivedTimeStr?: string;
  implicitYearMonthDay?: { month: number; day: number };
}

interface MatchedTimeCandidate {
  pos: number;
  timeStr: string;
  label: string;
}

function parseQuickTaskInputInternal(
  rawInput: string,
  categories: CategoryGroup[],
  knownTags: string[] = [],
  defaultTimeConfig?: QuickAddDefaultTimeConfig | null,
  now: Date = new Date()
): { parsed: ParsedQuickTask; leftoverForPreset: string } {
  let working = ` ${rawInput} `;
  const tokensDetected: string[] = [];

  let priority: Priority | null = null;
  let category: string | null = null;
  let subcategory: string | null = null;
  let recurrence: RecurrenceType | null = null;
  let customIntervalValue = 1;
  let customIntervalUnit: CustomIntervalUnit = 'days';
  let recurrenceAnchorDate: string | null = null;
  const collectedTags: string[] = [];

  // 1. Priority parsing: !kritis, !tinggi, !sedang, !rendah
  const prioRegex =
    /(?:^|\s)!(kritis|critical|mendesak|urgent|tinggi|high|sedang|normal|medium|rendah|low)(?=\s|$)/i;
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
    const matchedCat = categories.find((c) => c.name.toLowerCase() === part1.toLowerCase());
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

  // 2B. Bare category & subcategory matching without '#'
  const escapeReg = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const buildPhraseRegex = (phrase: string) =>
    new RegExp(`(^|[\\s,.;:!?(\\[\\"'])(${escapeReg(phrase)})(?=$|[\\s,.;:!?\\)\\"'])`, 'i');

  if (!category && categories.length > 0) {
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

  const today = now;
  const todayStr = toDateStr(today);

  // 3. Recurrence parsing (most specific first)
  // 3A. Custom interval: "setiap 5 hari", "tiap 2 minggu", "setiap 5 bulan", "tiap 2 tahun"
  const customRecRegex =
    /(?:^|\s)(?:setiap|tiap)\s+(\d{1,3})\s*(hari|minggu|pekan|bulan|tahun)(?=\s|$)/i;
  const customRecMatch = working.match(customRecRegex);
  if (customRecMatch) {
    const nVal = Math.max(1, Math.min(3650, Number(customRecMatch[1]) || 1));
    const rawUnit = customRecMatch[2].toLowerCase();
    const mappedUnit: CustomIntervalUnit =
      rawUnit === 'minggu' || rawUnit === 'pekan'
        ? 'weeks'
        : rawUnit === 'bulan'
        ? 'months'
        : rawUnit === 'tahun'
        ? 'years'
        : 'days';
    if (nVal === 1) {
      recurrence =
        mappedUnit === 'weeks'
          ? 'weekly'
          : mappedUnit === 'months'
          ? 'monthly'
          : mappedUnit === 'years'
          ? 'yearly'
          : 'daily';
    } else {
      recurrence = 'custom';
      customIntervalValue = nVal;
      customIntervalUnit = mappedUnit;
    }
    recurrenceAnchorDate = todayStr;
    const unitDisplay =
      mappedUnit === 'weeks'
        ? 'Minggu'
        : mappedUnit === 'months'
        ? 'Bulan'
        : mappedUnit === 'years'
        ? 'Tahun'
        : 'Hari';
    tokensDetected.push(`Tiap ${nVal} ${unitDisplay}`);
    working = working.replace(customRecMatch[0], ' ');
  }

  // 3B. Weekday cycle: "setiap hari senin", "setiap hari minggu", "tiap jumat"
  if (!recurrence) {
    const wdRecRegex = new RegExp(
      `(?:^|\\s)(?:setiap|tiap)\\s+(?:hari\\s+)?(${WEEKDAY_PATTERN})(?=\\s|$)`,
      'i'
    );
    const wdRecMatch = working.match(wdRecRegex);
    if (wdRecMatch) {
      const wdToken = wdRecMatch[1].toLowerCase();
      const hasExplicitHari = /(?:setiap|tiap)\s+hari\s+/i.test(wdRecMatch[0]);
      const wdIdx = WEEKDAY_MAP[wdToken];
      if (wdIdx !== undefined && (wdToken !== 'minggu' || hasExplicitHari)) {
        recurrence = 'weekly';
        recurrenceAnchorDate = toDateStr(sameOrNextWeekdayDate(wdIdx, today));
        tokensDetected.push(`Setiap ${smartTitleCase(wdRecMatch[1])}`);
        working = working.replace(wdRecMatch[0], ' ');
      }
    }
  }

  // 3C. Monthly day-of-month cycle: "setiap tanggal 15", "tiap tgl 1"
  if (!recurrence) {
    const domRecRegex = /(?:^|\s)(?:setiap|tiap)\s+(?:tanggal|tgl)\s+(\d{1,2})(?=\s|$)/i;
    const domRecMatch = working.match(domRecRegex);
    if (domRecMatch) {
      const dayNum = Number(domRecMatch[1]);
      if (dayNum >= 1 && dayNum <= 31) {
        recurrence = 'monthly';
        recurrenceAnchorDate = toDateStr(nextDayOfMonthDate(dayNum, today));
        tokensDetected.push(`Tiap Tgl ${dayNum}`);
        working = working.replace(domRecMatch[0], ' ');
      }
    }
  }

  // 3D. Standard single recurrence keywords
  if (!recurrence) {
    const recPatterns: { regex: RegExp; value: RecurrenceType; label: string }[] = [
      {
        regex: /(?:^|\s)(?:setiap hari|tiap hari|harian|daily)(?=\s|$)/i,
        value: 'daily',
        label: 'Harian',
      },
      {
        regex: /(?:^|\s)(?:setiap minggu|tiap minggu|setiap pekan|tiap pekan|mingguan|weekly)(?=\s|$)/i,
        value: 'weekly',
        label: 'Mingguan',
      },
      {
        regex: /(?:^|\s)(?:setiap bulan|tiap bulan|bulanan|monthly)(?=\s|$)/i,
        value: 'monthly',
        label: 'Bulanan',
      },
      {
        regex: /(?:^|\s)(?:setiap tahun|tiap tahun|tahunan|yearly)(?=\s|$)/i,
        value: 'yearly',
        label: 'Tahunan',
      },
    ];
    for (const rp of recPatterns) {
      const rm = working.match(rp.regex);
      if (rm) {
        recurrence = rp.value;
        recurrenceAnchorDate = todayStr;
        tokensDetected.push(rp.label);
        working = working.replace(rm[0], ' ');
        break;
      }
    }
  }

  // 4. Detect No-Deadline vs Reminder vs Deadline keywords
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

  const remRegex =
    /(?:^|\s)(ingatkan|ingatin|reminder|pengingat|remind|notifikasi|notif)(?=\s|$)/i;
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

  // 5. Date & Relative-Offset Scanning (all matches collected with character positions; LAST WINS, ALL stripped)
  const dateCandidates: MatchedDateCandidate[] = [];
  const timeCandidates: MatchedTimeCandidate[] = [];

  const scanAndMaskDatePattern = (
    rx: RegExp,
    resolver: (m: RegExpMatchArray) => {
      dateStr: string;
      label: string;
      derivedTimeStr?: string;
      implicitYearMonthDay?: { month: number; day: number };
    } | null
  ) => {
    const globalRx = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : `${rx.flags}g`);
    const matches = Array.from(working.matchAll(globalRx));
    for (const m of matches) {
      if (m.index === undefined) continue;
      const res = resolver(m);
      if (!res) continue;
      const leadingWs = m[0].length - m[0].trimStart().length;
      const tokStart = m.index + leadingWs;
      const tokEnd = m.index + m[0].length;
      working = maskSpan(working, tokStart, tokEnd);
      dateCandidates.push({
        pos: tokStart,
        dateStr: res.dateStr,
        label: res.label,
        derivedTimeStr: res.derivedTimeStr,
        implicitYearMonthDay: res.implicitYearMonthDay,
      });
    }
  };

  // 5.1 "<weekday> minggu/pekan depan" -> weekday in NEXT calendar week (Mon-Sun)
  scanAndMaskDatePattern(
    new RegExp(
      `(?:^|\\s)(?:hari\\s+)?(${WEEKDAY_PATTERN})\\s+(?:minggu|pekan)\\s+depan(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const dayIdx = WEEKDAY_MAP[m[1].toLowerCase()];
      if (dayIdx === undefined) return null;
      return {
        dateStr: toDateStr(weekdayInNextWeekDate(dayIdx, today)),
        label: m[0].trim(),
      };
    }
  );

  // 5.2 "hari <weekday> (depan|ini|besok)" -> nearest weekday (handles "hari minggu depan" = +7d on Sunday!)
  scanAndMaskDatePattern(
    new RegExp(`(?:^|\\s)hari\\s+(${WEEKDAY_PATTERN})\\s+(depan|ini|besok)(?=\\s|$)`, 'i'),
    (m) => {
      const dayIdx = WEEKDAY_MAP[m[1].toLowerCase()];
      if (dayIdx === undefined) return null;
      return {
        dateStr: toDateStr(nextWeekdayDate(dayIdx, today)),
        label: m[0].trim(),
      };
    }
  );

  // 5.3 Period shifts: "minggu/pekan depan", "bulan depan", "tahun depan"
  scanAndMaskDatePattern(
    /(?:^|\s)(minggu depan|pekan depan|next week|bulan depan|next month|tahun depan|next year)(?=\s|$)/i,
    (m) => {
      const kw = m[1].toLowerCase();
      let dt: Date;
      if (kw === 'bulan depan' || kw === 'next month') {
        dt = addMonthsClamped(today, 1);
      } else if (kw === 'tahun depan' || kw === 'next year') {
        dt = addMonthsClamped(today, 12);
      } else {
        dt = addDays(today, 7);
      }
      return { dateStr: toDateStr(dt), label: m[1].trim() };
    }
  );

  // 5.4 "besok lusa" -> +2 days
  scanAndMaskDatePattern(/(?:^|\s)(besok\s+lusa)(?=\s|$)/i, (m) => ({
    dateStr: toDateStr(addDays(today, 2)),
    label: m[1].replace(/\s+/g, ' ').trim(),
  }));

  // 5.5 Relative multi-unit future offsets: "N hari/minggu/pekan/bulan/tahun lagi" & "N jam/menit lagi"
  scanAndMaskDatePattern(
    /(?:^|\s)(\d{1,3})\s*(minggu|pekan|bulan|tahun)\s*(?:lagi|ke\s*depan|kedepan)(?=\s|$)/i,
    (m) => {
      const n = Number(m[1]);
      if (!Number.isFinite(n) || n <= 0) return null;
      const unit = m[2].toLowerCase();
      const dt =
        unit === 'bulan'
          ? addMonthsClamped(today, n)
          : unit === 'tahun'
          ? addMonthsClamped(today, n * 12)
          : addDays(today, n * 7);
      return { dateStr: toDateStr(dt), label: m[0].trim() };
    }
  );

  scanAndMaskDatePattern(
    /(?:^|\s)(\d{1,3})\s*(jam|menit|mnt)\s*(?:lagi|ke\s*depan|kedepan)(?=\s|$)/i,
    (m) => {
      const n = Number(m[1]);
      if (!Number.isFinite(n) || n <= 0) return null;
      const unit = m[2].toLowerCase();
      const addMs = unit === 'jam' ? n * 3600000 : n * 60000;
      const target = new Date(today.getTime() + addMs);
      const hh = String(target.getHours()).padStart(2, '0');
      const mm = String(target.getMinutes()).padStart(2, '0');
      const timeStr = `${hh}:${mm}`;
      const leadingWs = m[0].length - m[0].trimStart().length;
      const pos = (m.index ?? 0) + leadingWs;
      timeCandidates.push({
        pos,
        timeStr,
        label: `${m[0].trim()} (${timeStr})`,
      });
      return {
        dateStr: toDateStr(target),
        label: m[0].trim(),
        derivedTimeStr: timeStr,
      };
    }
  );

  scanAndMaskDatePattern(
    /(?:^|\s)(\d{1,3})\s*hari(?:\s+(?:lagi|ke\s*depan|kedepan))?(?=\s|$)/i,
    (m) => {
      const n = Number(m[1]);
      if (!Number.isFinite(n) || n <= 0) return null;
      return {
        dateStr: toDateStr(addDays(today, n)),
        label: `${m[1]} hari lagi`,
      };
    }
  );

  // 5.6 Weekday combos: "besok [hari] <weekday>", "<weekday> depan/ini/besok", "hari <weekday>"
  scanAndMaskDatePattern(
    new RegExp(
      `(?:^|\\s)(?:(?:besok|tomorrow)\\s+(?:hari\\s+)?(${WEEKDAY_PATTERN})|(${WEEKDAY_PATTERN})\\s+(?:depan|ini|besok)|hari\\s+(${WEEKDAY_PATTERN}))(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const matchedDay = (m[1] || m[2] || m[3] || '').toLowerCase();
      const dayIdx = WEEKDAY_MAP[matchedDay];
      if (dayIdx === undefined) return null;
      return {
        dateStr: toDateStr(nextWeekdayDate(dayIdx, today)),
        label: m[0].trim(),
      };
    }
  );

  // 5.7 Period boundaries & single relative keywords:
  // "akhir minggu/pekan/weekend", "akhir bulan/tahun", "awal minggu/pekan/bulan/tahun", "hari ini", "today", "besok", "tomorrow", "lusa"
  scanAndMaskDatePattern(
    /(?:^|\s)(hari ini|today|besok|tomorrow|lusa|akhir minggu|akhir pekan|weekend|akhir bulan|akhir tahun|awal minggu|awal pekan|awal bulan|awal tahun)(?=\s|$)/i,
    (m) => {
      const kw = m[1].toLowerCase().replace(/\s+/g, ' ');
      let dt: Date = today;
      if (kw === 'hari ini' || kw === 'today') dt = today;
      else if (kw === 'besok' || kw === 'tomorrow') dt = addDays(today, 1);
      else if (kw === 'lusa') dt = addDays(today, 2);
      else if (kw === 'akhir minggu' || kw === 'akhir pekan' || kw === 'weekend') {
        dt = endOfCurrentWeekSaturday(today);
      } else if (kw === 'akhir bulan') {
        dt = endOfMonthDate(today);
      } else if (kw === 'akhir tahun') {
        dt = endOfYearDate(today);
      } else if (kw === 'awal minggu' || kw === 'awal pekan') {
        dt = startOfNextWeekMonday(today);
      } else if (kw === 'awal bulan') {
        dt = startOfNextMonthDate(today);
      } else if (kw === 'awal tahun') {
        dt = startOfNextYearDate(today);
      }
      return { dateStr: toDateStr(dt), label: m[1].trim() };
    }
  );

  // 5.8 Standalone weekday ("senin", "selasa", ..., "minggu")
  scanAndMaskDatePattern(new RegExp(`(?:^|\\s)(${WEEKDAY_PATTERN})(?=\\s|$)`, 'i'), (m) => {
    const dayIdx = WEEKDAY_MAP[m[1].toLowerCase()];
    if (dayIdx === undefined) return null;
    return {
      dateStr: toDateStr(nextWeekdayDate(dayIdx, today)),
      label: m[0].trim(),
    };
  });

  // 5.9 ISO / named-month / numeric dates (YYYY-MM-DD, DD MMM YYYY, MMM DD YYYY, DD/MM/YYYY)
  scanAndMaskDatePattern(/(?:^|\s)(\d{4})-(\d{1,2})-(\d{1,2})(?=\s|$)/, (m) => {
    const valid = formatValidYmd(Number(m[1]), Number(m[2]), Number(m[3]));
    return valid ? { dateStr: valid, label: m[0].trim() } : null;
  });

  scanAndMaskDatePattern(
    new RegExp(
      `(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(\\d{1,2})\\s+(${MONTH_NAME_PATTERN})(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const dNum = Number(m[1]);
      const mNum = MONTH_NAME_MAP[m[2].toLowerCase()];
      if (!mNum) return null;
      const valid = m[3]
        ? formatValidYmd(Number(m[3]), mNum, dNum)
        : resolveUpcomingDayMonthDate(mNum, dNum, today);
      return valid
        ? {
            dateStr: valid,
            label: m[0].trim(),
            implicitYearMonthDay: m[3] ? undefined : { month: mNum, day: dNum },
          }
        : null;
    }
  );

  scanAndMaskDatePattern(
    new RegExp(
      `(?:^|\\s)(?:tanggal\\s+|tgl\\s+)?(${MONTH_NAME_PATTERN})\\s+(\\d{1,2})(?:\\s*,?\\s*(\\d{2,4}))?(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const mNum = MONTH_NAME_MAP[m[1].toLowerCase()];
      const dNum = Number(m[2]);
      if (!mNum) return null;
      const valid = m[3]
        ? formatValidYmd(Number(m[3]), mNum, dNum)
        : resolveUpcomingDayMonthDate(mNum, dNum, today);
      return valid
        ? {
            dateStr: valid,
            label: m[0].trim(),
            implicitYearMonthDay: m[3] ? undefined : { month: mNum, day: dNum },
          }
        : null;
    }
  );

  scanAndMaskDatePattern(
    /(?:^|\s)(?:tanggal\s+|tgl\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=\s|$)/i,
    (m) => {
      const dNum = Number(m[1]);
      const mNum = Number(m[2]);
      const valid = m[3]
        ? formatValidYmd(Number(m[3]), mNum, dNum)
        : resolveUpcomingDayMonthDate(mNum, dNum, today);
      return valid
        ? {
            dateStr: valid,
            label: m[0].trim(),
            implicitYearMonthDay: m[3] ? undefined : { month: mNum, day: dNum },
          }
        : null;
    }
  );

  // Pick LAST date match by character position (last-wins)
  dateCandidates.sort((a, b) => a.pos - b.pos);
  const winningDate =
    dateCandidates.length > 0 ? dateCandidates[dateCandidates.length - 1] : null;
  const parsedDate: string | null = winningDate ? winningDate.dateStr : null;
  if (winningDate) {
    tokensDetected.push(winningDate.label);
  }

  // 6. Time Scanning (all matches collected with positions; LAST WINS, ALL stripped)
  const scanAndMaskTimePattern = (
    rx: RegExp,
    resolver: (m: RegExpMatchArray) => { timeStr: string; label: string } | null
  ) => {
    const globalRx = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : `${rx.flags}g`);
    const matches = Array.from(working.matchAll(globalRx));
    for (const m of matches) {
      if (m.index === undefined) continue;
      const res = resolver(m);
      if (!res) continue;
      const leadingWs = m[0].length - m[0].trimStart().length;
      const tokStart = m.index + leadingWs;
      const tokEnd = m.index + m[0].length;
      working = maskSpan(working, tokStart, tokEnd);
      timeCandidates.push({
        pos: tokStart,
        timeStr: res.timeStr,
        label: res.label,
      });
    }
  };

  // 6.1 HH:MM [tod]
  scanAndMaskTimePattern(
    new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?:\\s+(${TOD_PATTERN}))?(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const t = formatTimeWithModifier(Number(m[1]), m[3], null, Number(m[2]));
      return { timeStr: t, label: t };
    }
  );

  // 6.2 setengah H [tod]
  scanAndMaskTimePattern(
    new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?setengah\\s+(1[0-2]|[1-9])(?:\\s+(${TOD_PATTERN}))?(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const targetH = Number(m[1]);
      const baseH = targetH === 1 ? 12 : targetH - 1;
      const t = formatTimeWithModifier(baseH, m[2], null, 30);
      return { timeStr: t, label: `${m[0].trim()} (${t})` };
    }
  );

  // 6.3 H <tod> [lebih/lewat/kurang M menit]
  scanAndMaskTimePattern(
    new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(${TOD_PATTERN})(?:\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?)?(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const t = formatTimeWithModifier(
        Number(m[1]),
        m[2],
        m[3],
        m[4] ? Number(m[4]) : 0
      );
      return { timeStr: t, label: `${m[0].trim()} (${t})` };
    }
  );

  // 6.4 H lebih/lewat/kurang M <tod>
  scanAndMaskTimePattern(
    new RegExp(
      `(?:^|\\s)(?:(?:jam|pukul)\\s+)?([01]?\\d|2[0-3])\\s+(lebih|lewat|kurang)\\s+([0-5]?\\d)(?:\\s*(?:menit|mnt))?\\s+(${TOD_PATTERN})(?=\\s|$)`,
      'i'
    ),
    (m) => {
      const t = formatTimeWithModifier(Number(m[1]), m[4], m[2], Number(m[3]));
      return { timeStr: t, label: `${m[0].trim()} (${t})` };
    }
  );

  // 6.5 jam H lebih/lewat/kurang M
  scanAndMaskTimePattern(
    /(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])\s+(lebih|lewat|kurang)\s+([0-5]?\d)(?:\s*(?:menit|mnt))?(?=\s|$)/i,
    (m) => {
      const t = formatTimeWithModifier(Number(m[1]), null, m[2], Number(m[3]));
      return { timeStr: t, label: `${m[0].trim()} (${t})` };
    }
  );

  // 6.6 jam H
  scanAndMaskTimePattern(/(?:^|\s)(?:jam|pukul)\s+([01]?\d|2[0-3])(?=\s|$)/i, (m) => {
    const hh = String(Number(m[1])).padStart(2, '0');
    const t = `${hh}:00`;
    return { timeStr: t, label: `jam ${t}` };
  });

  // 6.7 standalone TOD (pagi, siang, sore, petang, malam)
  scanAndMaskTimePattern(new RegExp(`(?:^|\\s)(${TOD_PATTERN})(?=\\s|$)`, 'i'), (m) => {
    const tod = m[1].toLowerCase();
    const t =
      tod === 'pagi'
        ? '08:00'
        : tod === 'siang'
        ? '12:00'
        : tod === 'sore' || tod === 'petang'
        ? '16:00'
        : '19:30';
    return { timeStr: t, label: `${m[1].trim()} (${t})` };
  });

  // Pick LAST time match by character position (last-wins)
  timeCandidates.sort((a, b) => a.pos - b.pos);
  const winningTime =
    timeCandidates.length > 0 ? timeCandidates[timeCandidates.length - 1] : null;
  const parsedTime: string | null = winningTime ? winningTime.timeStr : null;
  if (winningTime && (!winningDate?.derivedTimeStr || winningTime.pos !== winningDate.pos)) {
    tokensDetected.push(winningTime.label);
  }

  // 7. Resolve Deadline vs Reminder vs Unspecified
  // Any date, time, OR recurrence defaults to Deadline unless reminder keyword is present.
  let hasDeadline = false;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let hasReminder = false;
  let reminderDate: string | null = null;
  let reminderTime: string | null = null;
  let explicitSchedule: ParsedQuickTask['explicitSchedule'] = 'unspecified';

  const defDateTime = resolveQuickAddDefaultDateTime(defaultTimeConfig, today);
  const resolvedTime = parsedTime || defDateTime.time;
  let effectiveDate =
    parsedDate || recurrenceAnchorDate || (parsedTime || recurrence ? todayStr : defDateTime.date);

  if (
    winningDate?.implicitYearMonthDay &&
    effectiveDate === todayStr &&
    isDateTimePastOrNow(effectiveDate, resolvedTime, today)
  ) {
    const nextValid = resolveNextYearSameMonthDay(
      winningDate.implicitYearMonthDay.month,
      winningDate.implicitYearMonthDay.day,
      today.getFullYear()
    );
    if (nextValid) effectiveDate = nextValid;
  } else if (
    !parsedDate &&
    !recurrence &&
    effectiveDate === todayStr &&
    isDateTimePastOrNow(effectiveDate, resolvedTime, today)
  ) {
    effectiveDate = toDateStr(addDays(today, 1));
  }

  if (explicitNoDeadline) {
    explicitSchedule = 'none';
  } else if (explicitReminder && !explicitDeadlineWord) {
    hasReminder = true;
    reminderDate = effectiveDate;
    reminderTime = resolvedTime;
    explicitSchedule = 'reminder';
  } else if (explicitDeadlineWord || parsedDate || parsedTime || recurrence !== null) {
    hasDeadline = true;
    dueDate = effectiveDate;
    dueTime = resolvedTime;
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
    parsed: {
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
      customIntervalValue,
      customIntervalUnit,
      tags: sanitizeTagList(collectedTags),
      tokensDetected,
    },
    leftoverForPreset: cleanTitle,
  };
}

export function parseQuickTaskInput(
  rawInput: string,
  categories: CategoryGroup[],
  knownTags: string[] = [],
  defaultTimeConfig?: QuickAddDefaultTimeConfig | null,
  now: Date = new Date()
): ParsedQuickTask {
  return parseQuickTaskInputInternal(rawInput, categories, knownTags, defaultTimeConfig, now).parsed;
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
    { label: 'Besok Lusa', trigger: 'besok lusa', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Kamis Depan', trigger: 'kamis depan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Selasa Minggu Depan', trigger: 'selasa minggu depan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Akhir Minggu', trigger: 'akhir minggu', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Akhir Bulan', trigger: 'akhir bulan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: '3 Hari Lagi', trigger: '3 hari lagi', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Bulan Depan', trigger: 'bulan depan', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Malam Ini 19:30', trigger: 'hari ini malam', kind: 'deadline', group: 'Deadline (Batas Waktu)' },
    { label: 'Tanpa Batas', trigger: 'tanpa deadline', kind: 'deadline', group: 'Deadline (Batas Waktu)' },

    // Reminder-only presets (NO deadline)
    { label: 'Notif Hari Ini', trigger: 'notif hari ini 09:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Reminder Besok Pagi', trigger: 'reminder besok 08:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Ingatkan Malam Ini', trigger: 'ingatkan hari ini 19:30', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Reminder Kamis Depan', trigger: 'reminder kamis depan 09:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },
    { label: 'Reminder Senin Depan', trigger: 'reminder senin depan 09:00', kind: 'reminder', group: 'Pengingat (Tanpa Deadline)' },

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
    { label: 'Setiap Hari Senin', trigger: 'setiap hari senin', kind: 'recurrence', group: 'Pengulangan' },
    { label: 'Setiap 5 Hari', trigger: 'setiap 5 hari', kind: 'recurrence', group: 'Pengulangan' },
    { label: 'Setiap Tanggal 1', trigger: 'setiap tanggal 1', kind: 'recurrence', group: 'Pengulangan' },
  ];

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

  // Exact match to an existing category or subcategory name without '#'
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

  // Exact bare word match to an existing #tag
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

  // Bare priority keywords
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
    !/(?:^|\s)(ingatkan|ingatin|reminder|pengingat|remind|notifikasi|notif)(?=\s|$)/i.test(
      testText
    )
  ) {
    testText = `reminder ${testText}`;
  }

  const { parsed, leftoverForPreset } = parseQuickTaskInputInternal(testText, categories);

  if (leftoverForPreset.length > 0 || parsed.tokensDetected.length === 0) {
    return {
      valid: false,
      reason: `Kata "${leftoverForPreset || trimmed}" tidak masuk ke parameter sistem (Tanggal/Jam, Pengingat, Prioritas, Pengulangan, Kategori/Subkategori, atau Hashtag terdaftar). Jika ini hashtag, ketik dengan awalan "#" atau daftarkan hashtag "${trimmed}" terlebih dahulu.`,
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
