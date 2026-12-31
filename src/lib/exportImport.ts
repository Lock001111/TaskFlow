import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  MAX_CATEGORY_LEN,
  MAX_DESC_LEN,
  MAX_SUBTASKS,
  MAX_TITLE_LEN,
  type CompletedHistoryItem,
  type TaskItem,
} from '../types/taskflow';
import {
  downloadBlob,
  formatShortDateTime,
  formatTaskNotifySummary,
  getPriorityMeta,
  getRecurrenceLabel,
  hasValidDeadline,
  hasValidReminder,
  isValidDateStr,
  isValidTimeStr,
  parseDueTimestamp,
  sanitizeTagList,
  toDateStr,
  uid,
} from './utils';
import type { CustomIntervalUnit, RecurrenceType } from '../types/taskflow';

const MAX_EXCEL_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_EXCEL_IMPORT_ROWS = 5000;
const MAX_PDF_HISTORY_ROWS = 500;

function escapeSpreadsheetCell(val: unknown): string {
  const str = String(val ?? '');
  if (!str || str === '-') return str;
  const trimmedStart = str.replace(/^[\u0000-\u001F]+/, '');
  if (/^[=+\-@\t\r]/.test(trimmedStart)) {
    return `'${str}`;
  }
  return str;
}

function formatHistoryDateSafe(iso: string | null | undefined, includeTime: boolean): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '-';
  return includeTime ? dt.toLocaleString('id-ID') : dt.toLocaleDateString('id-ID');
}

function parseImportedRecurrence(raw: string): {
  recurrence: RecurrenceType;
  customIntervalValue: number;
  customIntervalUnit: CustomIntervalUnit;
} {
  const norm = raw.trim().toLowerCase();
  const customMatch = /^tiap\s+(\d+)\s*(hari|minggu|bulan|tahun)/i.exec(norm);
  if (customMatch) {
    const val = Math.max(1, Math.min(3650, Number.parseInt(customMatch[1], 10) || 1));
    const unitWord = customMatch[2].toLowerCase();
    const unit: CustomIntervalUnit = unitWord.startsWith('minggu')
      ? 'weeks'
      : unitWord.startsWith('bulan')
      ? 'months'
      : unitWord.startsWith('tahun')
      ? 'years'
      : 'days';
    return { recurrence: 'custom', customIntervalValue: val, customIntervalUnit: unit };
  }
  if (norm.includes('hari')) {
    return { recurrence: 'daily', customIntervalValue: 1, customIntervalUnit: 'days' };
  }
  if (norm.includes('minggu')) {
    return { recurrence: 'weekly', customIntervalValue: 1, customIntervalUnit: 'days' };
  }
  if (norm.includes('bulan')) {
    return { recurrence: 'monthly', customIntervalValue: 1, customIntervalUnit: 'days' };
  }
  if (norm.includes('tahun')) {
    return { recurrence: 'yearly', customIntervalValue: 1, customIntervalUnit: 'days' };
  }
  return { recurrence: 'none', customIntervalValue: 1, customIntervalUnit: 'days' };
}

export type ExportScope = 'all_with_history' | 'active_only' | 'filtered' | 'history_only';

export async function exportTasksToExcel(params: {
  title: string;
  scope: ExportScope;
  tasksToPrint: TaskItem[];
  completedHistory: CompletedHistoryItem[];
}) {
  const { title, scope, tasksToPrint, completedHistory } = params;
  const wb = new ExcelJS.Workbook();
  const thin = {
    top: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
    left: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
    right: { style: 'thin' as const, color: { argb: 'FFD1D5DB' } },
  };

  if (scope !== 'history_only') {
    const ws = wb.addWorksheet('Daftar Tugas', { views: [{ state: 'frozen', ySplit: 4 }] });
    ws.mergeCells('A1:L1');
    const tc = ws.getCell('A1');
    tc.value = title.toUpperCase();
    tc.font = { size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    tc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
    tc.alignment = { vertical: 'middle', indent: 1 };
    ws.getRow(1).height = 32;

    ws.mergeCells('A2:L2');
    const mc = ws.getCell('A2');
    mc.value = `Diekspor: ${new Date().toLocaleString('id-ID')} | Tugas: ${tasksToPrint.length}`;
    mc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } };
    ws.getRow(2).height = 20;

    const hr = ws.getRow(4);
    hr.values = [
      'No',
      'Judul Tugas',
      'Deskripsi',
      'Kategori & Sub',
      'Hashtag',
      'Prioritas',
      'Deadline',
      'Jam',
      'Pengingat',
      'Pengulangan',
      'Notifikasi',
      'Status & Subtask',
    ];
    hr.height = 25;
    hr.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4338CA' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
      c.border = thin;
    });

    const nowMs = Date.now();
    const todayStr = toDateStr(new Date(nowMs));
    tasksToPrint.forEach((t, i) => {
      const prio = getPriorityMeta(t.priority);
      const hasDl = hasValidDeadline(t);
      const hasRem = hasValidReminder(t);
      const hasSched = hasDl || hasRem;
      const tagsLabel =
        Array.isArray(t.tags) && t.tags.length > 0
          ? sanitizeTagList(t.tags)
              .map((tg) => `#${tg}`)
              .join(', ')
          : '-';
      const remLabel = hasRem && t.reminderDate
        ? `${t.reminderDate} ${t.reminderTime || '09:00'}`
        : '-';
      const subT =
        (t.subtasks || [])
          .map(
            (s) =>
              `[${s.done ? 'v' : 'BELUM'}] ${s.title}${
                s.done && s.completedAt ? ` (${formatShortDateTime(s.completedAt)})` : ''
              }`
          )
          .join('\n') || '-';
      const dueMs = parseDueTimestamp(t);
      const isMissedRem = !hasDl && hasRem && Boolean(t.reminderDate && t.reminderDate < todayStr);
      const stLabel =
        t.status === 'completed'
          ? '[SELESAI]'
          : hasDl && dueMs !== null && dueMs < nowMs
          ? '[TERLAMBAT]'
          : isMissedRem
          ? '[TERLEWAT]'
          : '[AKTIF]';

      const r = ws.addRow([
        i + 1,
        escapeSpreadsheetCell(t.title),
        escapeSpreadsheetCell(t.description || '-'),
        escapeSpreadsheetCell(`${t.category || 'Umum'}${t.subcategory ? ` > ${t.subcategory}` : ''}`),
        escapeSpreadsheetCell(tagsLabel),
        prio.label,
        hasDl ? t.dueDate : 'Tanpa Deadline',
        hasDl ? t.dueTime || '09:00' : '-',
        escapeSpreadsheetCell(remLabel),
        hasSched
          ? getRecurrenceLabel(t.recurrence, t.customIntervalValue || 1, t.customIntervalUnit)
          : '-',
        hasSched ? escapeSpreadsheetCell(formatTaskNotifySummary(t) || '-') : '-',
        escapeSpreadsheetCell(`${stLabel}\n${subT}`),
      ]);
      r.eachCell((c, col) => {
        c.border = thin;
        c.alignment = {
          vertical: 'top',
          horizontal: col === 1 || col === 7 || col === 8 || col === 9 ? 'center' : 'left',
          wrapText: true,
        };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: i % 2 ? 'FFF8FAFC' : 'FFFFFFFF' },
        };
      });
    });

    ws.columns = [
      { width: 6 },
      { width: 30 },
      { width: 26 },
      { width: 20 },
      { width: 20 },
      { width: 12 },
      { width: 16 },
      { width: 9 },
      { width: 18 },
      { width: 18 },
      { width: 22 },
      { width: 40 },
    ];
    ws.autoFilter = 'A4:L4';
  }

  if (scope === 'all_with_history' || scope === 'history_only') {
    const wsH = wb.addWorksheet('Riwayat Selesai', { views: [{ state: 'frozen', ySplit: 3 }] });
    wsH.mergeCells('A1:G1');
    const ht = wsH.getCell('A1');
    ht.value = 'RIWAYAT TUGAS SELESAI';
    ht.font = { size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    ht.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
    wsH.getRow(1).height = 28;

    const hh = wsH.getRow(3);
    hh.values = ['No', 'Waktu Selesai', 'Judul Tugas', 'Kategori', 'Deadline', 'Siklus', 'Ketepatan'];
    hh.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
      c.border = thin;
    });

    completedHistory.forEach((h, i) => {
      const hasHistDl = h.hasDeadline !== false && Boolean(h.dueDate);
      const r = wsH.addRow([
        i + 1,
        formatHistoryDateSafe(h.completedAt, true),
        escapeSpreadsheetCell(h.title),
        escapeSpreadsheetCell(h.category || 'Umum'),
        hasHistDl ? h.dueDate : 'Tanpa Deadline',
        hasHistDl ? `#${h.cycleCount || 1}` : '-',
        !hasHistDl ? 'Tanpa Deadline' : h.wasOnTime ? 'Tepat Waktu' : 'Terlambat',
      ]);
      r.eachCell((c) => {
        c.border = thin;
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: i % 2 ? 'FFF0FDF4' : 'FFFFFFFF' },
        };
      });
    });

    wsH.columns = [
      { width: 6 },
      { width: 22 },
      { width: 34 },
      { width: 18 },
      { width: 18 },
      { width: 12 },
      { width: 15 },
    ];
  }

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `TaskFlow_Export_${toDateStr(new Date())}.xlsx`
  );
}

export function exportTasksToPdf(params: {
  title: string;
  scope: ExportScope;
  author: string;
  tasksToPrint: TaskItem[];
  completedHistory: CompletedHistoryItem[];
}) {
  const { title, scope, author, tasksToPrint, completedHistory } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const gen = new Date().toLocaleString('id-ID');

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, 32, 182, 22, 3, 3, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('RINGKASAN EKSEKUTIF', 19, 39);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Tugas: ${tasksToPrint.length}  |  Riwayat Selesai: ${completedHistory.length}${
      completedHistory.length > MAX_PDF_HISTORY_ROWS ? ` (tampil ${MAX_PDF_HISTORY_ROWS} terbaru)` : ''
    }  |  Pembuat: ${author}`,
    19,
    46
  );

  let y = 61;
  const todayStrPdf = toDateStr(new Date());
  if (scope !== 'history_only') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(49, 46, 129);
    doc.text('Bagian 1: Daftar Tugas & Jadwal', 14, y);
    autoTable(doc, {
      startY: y + 4,
      margin: { top: 30, bottom: 20, left: 14, right: 14 },
      head: [['No', 'Tugas', 'Deadline / Pengingat', 'Prioritas', 'Ulang', 'Status', 'Subtask']],
      body: tasksToPrint.length
        ? tasksToPrint.map((t, i) => {
            const hasDl = hasValidDeadline(t);
            const hasRem = hasValidReminder(t);
            const hasSched = hasDl || hasRem;
            const dueMs = parseDueTimestamp(t);
            const isOver = t.status === 'active' && hasDl && dueMs !== null && dueMs < Date.now();
            const isMissedRem =
              t.status === 'active' && !hasDl && hasRem && Boolean(t.reminderDate && t.reminderDate < todayStrPdf);
            const tagsLine =
              Array.isArray(t.tags) && t.tags.length > 0
                ? `\n${sanitizeTagList(t.tags)
                    .map((tg) => `#${tg}`)
                    .join(' ')}`
                : '';
            const scheduleCell = hasDl
              ? `${t.dueDate}\n${t.dueTime || '09:00'}${
                  hasRem && t.reminderDate ? `\nRem: ${t.reminderDate} ${t.reminderTime || '09:00'}` : ''
                }`
              : hasRem && t.reminderDate
              ? `Rem: ${t.reminderDate}\n${t.reminderTime || '09:00'}`
              : 'Tanpa DL';
            return [
              i + 1,
              `${t.title}\n(${t.category})${tagsLine}`,
              scheduleCell,
              getPriorityMeta(t.priority).label,
              hasSched
                ? getRecurrenceLabel(
                    t.recurrence,
                    t.customIntervalValue || 1,
                    t.customIntervalUnit
                  )
                : '-',
              t.status === 'completed' ? 'Selesai' : isOver ? 'Terlambat' : isMissedRem ? 'Terlewat' : 'Aktif',
              (t.subtasks || [])
                .map((s) => `[${s.done ? 'v' : 'BELUM'}] ${s.title}`)
                .join('\n') || '-',
            ];
          })
        : [['-', 'Kosong', '-', '-', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: [67, 56, 202], fontSize: 8 },
      styles: { fontSize: 7.7, cellPadding: 2.3 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  if (scope === 'all_with_history' || scope === 'history_only') {
    if (y > 235) {
      doc.addPage();
      y = 34;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(6, 95, 70);
    doc.text(
      `Bagian 2: Riwayat Tugas Selesai${
        completedHistory.length > MAX_PDF_HISTORY_ROWS
          ? ` (Menampilkan ${MAX_PDF_HISTORY_ROWS} dari ${completedHistory.length} terbaru — gunakan Excel untuk lengkap)`
          : ''
      }`,
      14,
      y
    );
    autoTable(doc, {
      startY: y + 4,
      margin: { top: 30, bottom: 20, left: 14, right: 14 },
      head: [['No', 'Selesai', 'Judul', 'Kategori', 'Deadline', 'Ketepatan']],
      body: completedHistory.length
        ? completedHistory.slice(0, MAX_PDF_HISTORY_ROWS).map((h, i) => {
            const hasHistDl = h.hasDeadline !== false && Boolean(h.dueDate);
            return [
              i + 1,
              formatHistoryDateSafe(h.completedAt, false),
              h.title,
              h.category || 'Umum',
              hasHistDl ? h.dueDate : 'Tanpa DL',
              !hasHistDl ? 'Tanpa DL' : h.wasOnTime ? 'Tepat Waktu' : 'Terlambat',
            ];
          })
        : [['-', '-', 'Kosong', '-', '-', '-']],
      theme: 'grid',
      headStyles: { fillColor: [5, 150, 105], fontSize: 8 },
      styles: { fontSize: 7.7, cellPadding: 2.3 },
    });
  }

  const totalP = doc.getNumberOfPages();
  for (let i = 1; i <= totalP; i++) {
    doc.setPage(i);
    doc.setFillColor(30, 27, 75);
    doc.rect(0, 0, 210, 23, 'F');
    doc.setFillColor(79, 70, 229);
    doc.rect(0, 23, 210, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255);
    doc.text(title, 14, 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(199, 210, 254);
    doc.text(`TaskFlow Pro | Dicetak: ${gen}`, 14, 17.5);
    doc.setDrawColor(226, 232, 240);
    doc.line(14, 283, 196, 283);
    doc.setTextColor(100, 116, 139);
    doc.text(`Disusun oleh: ${author}`, 14, 289);
    doc.text(`Halaman ${i} dari ${totalP}`, 196, 289, { align: 'right' });
  }

  downloadBlob(doc.output('blob'), `Laporan_TaskFlow_${toDateStr(new Date())}.pdf`);
}

export async function downloadExcelImportTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Template');
  ws.addRow([
    'Judul Tugas',
    'Deskripsi',
    'Kategori (> Subkategori)',
    'Hashtag (pisahkan koma)',
    'Prioritas',
    'Deadline (YYYY-MM-DD / Tanpa Deadline)',
    'Jam',
    'Pengingat (YYYY-MM-DD HH:mm / -)',
    'Pengulangan',
    'Notifikasi',
    'Subtask (;)',
  ]);
  ws.addRow([
    'Meeting Evaluasi',
    'Progres Q4',
    'Kerja > Meeting',
    '#kantor, #q4',
    'Tinggi',
    toDateStr(new Date(Date.now() + 86400000)),
    '10:00',
    '-',
    'Mingguan',
    'H-1, on_time',
    'Siapkan slide; Share link',
  ]);
  ws.addRow([
    'Cek Email Tagihan',
    'Pengingat tanpa deadline',
    'Keuangan > Tagihan',
    '#bulanan',
    'Sedang',
    'Tanpa Deadline',
    '-',
    `${toDateStr(new Date(Date.now() + 86400000))} 08:30`,
    'Bulanan',
    'on_time',
    '-',
  ]);
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'Template_Impor_TaskFlow.xlsx'
  );
}

function extractCellText(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) return toDateStr(v);
  if (typeof v === 'object') {
    const obj = v as { richText?: { text: string }[]; result?: unknown; text?: string };
    if (obj.richText) return obj.richText.map((r) => r.text).join('');
    if (obj.result !== undefined) return extractCellText(obj.result);
    return String(obj.text || '');
  }
  return String(v).trim();
}

export async function parseExcelImportFile(file: File): Promise<TaskItem[]> {
  if (file.size > MAX_EXCEL_IMPORT_BYTES) {
    throw new Error('Ukuran file Excel melebihi batas maksimal 10 MB.');
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) {
    throw new Error('File Excel kosong atau tidak memiliki lembar kerja yang valid.');
  }
  let hIdx = 1;
  let mode: 'template' | 'export' = 'template';
  const colMap: Partial<Record<
    'title' | 'desc' | 'cat' | 'tags' | 'prio' | 'deadline' | 'time' | 'reminder' | 'recurrence' | 'notif' | 'subtasks',
    number
  >> = {};
  const imported: TaskItem[] = [];
  const nowIso = new Date().toISOString();

  ws.eachRow((r, rn) => {
    const f = extractCellText(r.getCell(1).value).toLowerCase();
    const s = extractCellText(r.getCell(2).value).toLowerCase();
    const isHeaderRow = (f === 'no' && s.includes('judul')) || f.includes('judul');
    if (!isHeaderRow) return;
    hIdx = rn;
    mode = f === 'no' ? 'export' : 'template';
    const maxCol = Math.max(r.cellCount, 14);
    for (let col = 1; col <= maxCol; col++) {
      const h = extractCellText(r.getCell(col).value).toLowerCase();
      if (!h) continue;
      if (h.includes('judul')) colMap.title = col;
      else if (h.includes('deskripsi')) colMap.desc = col;
      else if (h.includes('kategori')) colMap.cat = col;
      else if (h.includes('hashtag') || h === 'tag' || h.includes('tags')) colMap.tags = col;
      else if (h.includes('prioritas')) colMap.prio = col;
      else if (h.includes('deadline')) colMap.deadline = col;
      else if (h === 'jam' || h.startsWith('jam ')) colMap.time = col;
      else if (h.includes('pengingat') || h.includes('reminder')) colMap.reminder = col;
      else if (h.includes('pengulangan') || h.includes('ulang')) colMap.recurrence = col;
      else if (h.includes('notifikasi') || h.includes('notif')) colMap.notif = col;
      else if (h.includes('subtask') || h.includes('status')) colMap.subtasks = col;
    }
  });

  const parseReminderCell = (raw: string): { date: string; time: string } | null => {
    const clean = raw.replace(/^'/, '').trim();
    if (!clean || clean === '-' || clean.toLowerCase().includes('tanpa')) return null;
    const m = /^(\d{4}-\d{2}-\d{2})(?:[\sT·]+(\d{2}:\d{2}))?/.exec(clean);
    if (!m || !isValidDateStr(m[1])) return null;
    const tm = m[2] && isValidTimeStr(m[2]) ? m[2] : '09:00';
    return { date: m[1], time: tm };
  };

  ws.eachRow((r, rn) => {
    if (rn <= hIdx || imported.length >= MAX_EXCEL_IMPORT_ROWS) return;
    const o = mode === 'export' ? 1 : 0;
    const getCell = (key: keyof typeof colMap, fallbackCol: number) =>
      colMap[key] !== undefined ? extractCellText(r.getCell(colMap[key]!).value) : extractCellText(r.getCell(fallbackCol).value);

    const rawTitle = getCell('title', 1 + o).replace(/^'/, '');
    const title = rawTitle.trim().slice(0, MAX_TITLE_LEN);
    if (!title) return;

    const desc = getCell('desc', 2 + o).replace(/^'/, '').slice(0, MAX_DESC_LEN);
    const [rawCat, rawSub] = (getCell('cat', 3 + o).replace(/^'/, '') || 'Umum')
      .split('>')
      .map((x) => x.trim());
    const cat = (rawCat || 'Umum').slice(0, MAX_CATEGORY_LEN) || 'Umum';
    const sub = (rawSub || '').slice(0, MAX_CATEGORY_LEN);
    const rawTags = colMap.tags !== undefined ? getCell('tags', colMap.tags).replace(/^'/, '') : '';
    const tags =
      rawTags && rawTags !== '-'
        ? sanitizeTagList(rawTags.split(/[,;\s]+/).filter(Boolean))
        : [];
    const prioR = getCell('prio', 4 + o).toLowerCase();
    const dateR = getCell('deadline', 5 + o).replace(/^'/, '').trim();
    const timeR = getCell('time', 6 + o).replace(/^'/, '').trim().slice(0, 5) || '09:00';
    const parsedRem =
      colMap.reminder !== undefined ? parseReminderCell(getCell('reminder', colMap.reminder)) : null;
    const recR = getCell('recurrence', 7 + o).toLowerCase();
    const notifR = getCell('notif', 8 + o).replace(/^'/, '');
    const subR = getCell('subtasks', 9 + o).replace(/^'/, '');

    const hasDl = !(!dateR || dateR === '-' || dateR.toLowerCase().includes('tanpa')) && isValidDateStr(dateR);
    const hasRem = !hasDl && Boolean(parsedRem);
    const hasSched = hasDl || hasRem;

    const subs: TaskItem['subtasks'] = [];
    if (subR && subR !== '-') {
      (subR.includes('\n') ? subR.split('\n') : subR.split(';')).forEach((l) => {
        if (subs.length >= MAX_SUBTASKS) return;
        const trimmedLine = l.trim();
        if (!trimmedLine || /^\[(?:SELESAI|TERLAMBAT|TERLEWAT|AKTIF)\]$/i.test(trimmedLine)) return;
        const isDone = /^\[(?:v|✓)\]/i.test(trimmedLine);
        const c = trimmedLine.replace(/^\[(v|✓|BELUM|\s)\]\s*/i, '').trim().slice(0, MAX_TITLE_LEN);
        if (c) {
          subs.push({
            id: uid('sub'),
            title: c,
            done: isDone,
            completedAt: isDone ? nowIso : null,
          });
        }
      });
    }

    const parsedRec = hasSched
      ? parseImportedRecurrence(recR)
      : { recurrence: 'none' as RecurrenceType, customIntervalValue: 1, customIntervalUnit: 'days' as CustomIntervalUnit };

    imported.push({
      id: uid('tsk'),
      title,
      description: desc === '-' ? '' : desc,
      category: cat,
      subcategory: sub,
      priority: prioR.includes('kritis')
        ? 'critical'
        : prioR.includes('tinggi')
        ? 'high'
        : prioR.includes('rendah')
        ? 'low'
        : 'medium',
      hasDeadline: hasDl,
      dueDate: hasDl ? (isValidDateStr(dateR) ? dateR : toDateStr(new Date())) : null,
      dueTime: hasDl ? (isValidTimeStr(timeR) ? timeR : '09:00') : null,
      hasReminder: hasRem,
      reminderDate: hasRem && parsedRem ? parsedRem.date : null,
      reminderTime: hasRem && parsedRem ? parsedRem.time : null,
      tags,
      recurrence: parsedRec.recurrence,
      customIntervalValue: parsedRec.customIntervalValue,
      customIntervalUnit: parsedRec.customIntervalUnit,
      autoRegenerate: hasSched && parsedRec.recurrence !== 'none',
      resetSubtasksOnRepeat: true,
      notifyOffsets: hasSched
        ? notifR && notifR !== '-'
          ? notifR
              .split(',')
              .map((x) => x.trim().slice(0, 40))
              .filter(Boolean)
              .slice(0, 20)
          : hasDl
          ? ['H-1', 'on_time']
          : ['on_time']
        : [],
      customNotifs: [],
      subtasks: subs,
      status: 'active',
      cycleCount: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: null,
    });
  });

  return imported;
}
