import React from 'react';
import { Download, Upload } from 'lucide-react';
import type { ExportScope } from '../../lib/exportImport';

interface SettingsExportTabProps {
  exportTitle: string;
  setExportTitle: (val: string) => void;
  exportScope: ExportScope;
  setExportScope: (val: ExportScope) => void;
  exportAuthor: string;
  setExportAuthor: (val: string) => void;
  onOpenExportPreview: (
    type: 'excel' | 'pdf',
    title: string,
    scope: ExportScope,
    author: string
  ) => void;
  onDownloadExcelTemplate: () => void;
  onImportExcelFile: (file: File) => void;
}

export const SettingsExportTab: React.FC<SettingsExportTabProps> = ({
  exportTitle,
  setExportTitle,
  exportScope,
  setExportScope,
  exportAuthor,
  setExportAuthor,
  onOpenExportPreview,
  onDownloadExcelTemplate,
  onImportExcelFile,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Ekspor Excel (.xlsx) & PDF
        </h3>
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Judul Laporan
          </label>
          <input
            type="text"
            value={exportTitle}
            onChange={(e) => setExportTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Cakupan Data
          </label>
          <select
            value={exportScope}
            onChange={(e) => setExportScope(e.target.value as ExportScope)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
          >
            <option value="all_with_history">Semua Tugas + Riwayat Selesai</option>
            <option value="active_only">Hanya Tugas Aktif</option>
            <option value="filtered">Sesuai Filter Saat Ini</option>
            <option value="history_only">Hanya Riwayat Selesai</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Nama Pembuat
          </label>
          <input
            type="text"
            value={exportAuthor}
            onChange={(e) => setExportAuthor(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenExportPreview('excel', exportTitle, exportScope, exportAuthor)}
            className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Preview & Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => onOpenExportPreview('pdf', exportTitle, exportScope, exportAuthor)}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            Preview & Ekspor PDF
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Impor Tugas dari Excel (.xlsx)
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Impor daftar tugas secara massal dari file Excel hasil ekspor TaskFlow Pro atau menggunakan template resmi.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={onDownloadExcelTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Template
          </button>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Pilih File Excel (.xlsx)
            <input
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onImportExcelFile(f);
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
