import React from 'react';
import { AlertTriangle, Database, Download, FolderOpen, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  CLOUD_CAPACITY_CRITICAL_RATIO,
  CLOUD_CAPACITY_WARN_RATIO,
  MAX_CLOUD_ARCHIVE,
  MAX_CLOUD_HISTORY,
  MAX_CLOUD_LOGS,
  MAX_CLOUD_TASKS,
  MAX_CLOUD_TRASH,
  type InternalBackupEntry,
  type WorkspaceSettings,
} from '../../types/taskflow';

interface SettingsBackupTabProps {
  settings: WorkspaceSettings;
  internalBackups: InternalBackupEntry[];
  trashedCount: number;
  tasksCount?: number;
  completedHistoryCount?: number;
  archivedHistoryCount?: number;
  activityLogsCount?: number;
  onUpdateSettings: (partial: Partial<WorkspaceSettings>) => void;
  onRunFullBackup: (trigger: string, writeLocal: boolean) => void;
  onPickBackupFolder: () => void;
  onClearBackupFolder: () => void;
  onRestoreInternalBackup: (id: string) => void;
  onDownloadInternalBackup: (id: string) => void;
  onDeleteInternalBackup: (id: string) => void;
  onImportJsonBackup: (file: File) => void;
  onOpenTrash?: () => void;
  onRunAutoArchiveNow?: () => void;
}

interface CapacityMeterItem {
  key: string;
  label: string;
  count: number;
  max: number;
  actionHint: string;
}

export const SettingsBackupTab: React.FC<SettingsBackupTabProps> = ({
  settings,
  internalBackups,
  trashedCount,
  tasksCount = 0,
  completedHistoryCount = 0,
  archivedHistoryCount = 0,
  activityLogsCount = 0,
  onUpdateSettings,
  onRunFullBackup,
  onPickBackupFolder,
  onClearBackupFolder,
  onRestoreInternalBackup,
  onDownloadInternalBackup,
  onDeleteInternalBackup,
  onImportJsonBackup,
  onOpenTrash,
  onRunAutoArchiveNow,
}) => {
  const capacityItems: CapacityMeterItem[] = [
    {
      key: 'tasks',
      label: 'Tugas (Aktif & Selesai)',
      count: tasksCount,
      max: MAX_CLOUD_TASKS,
      actionHint: 'Hapus tugas lama yang sudah tidak relevan atau ekspor ke Excel/JSON.',
    },
    {
      key: 'completed',
      label: 'Riwayat Selesai',
      count: completedHistoryCount,
      max: MAX_CLOUD_HISTORY,
      actionHint: 'Jalankan "Arsipkan Sekarang" atau aktifkan Pengarsipan Otomatis agar pindah ke Arsip.',
    },
    {
      key: 'archived',
      label: 'Arsip Riwayat',
      count: archivedHistoryCount,
      max: MAX_CLOUD_ARCHIVE,
      actionHint: 'Ekspor Backup JSON / Excel sebagai arsip permanen lalu bersihkan arsip terlama bila perlu.',
    },
    {
      key: 'trash',
      label: 'Tempat Sampah',
      count: trashedCount,
      max: MAX_CLOUD_TRASH,
      actionHint: 'Buka Tempat Sampah lalu kosongkan item yang tidak akan dipulihkan.',
    },
    {
      key: 'logs',
      label: 'Log Aktivitas',
      count: activityLogsCount,
      max: MAX_CLOUD_LOGS,
      actionHint: 'Log terbaru disimpan otomatis; entri paling lama akan diganti otomatis di lokal.',
    },
  ];

  const itemsNearLimit = capacityItems.filter(
    (item) => item.count / item.max >= CLOUD_CAPACITY_WARN_RATIO
  );
  const hasCriticalItem = capacityItems.some(
    (item) => item.count / item.max >= CLOUD_CAPACITY_CRITICAL_RATIO
  );

  return (
    <div className="space-y-4">
      {/* Indikator Kapasitas Data Cloud & Lokal */}
      <div
        className={`rounded-xl border p-4 space-y-3 ${
          hasCriticalItem
            ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30'
            : itemsNearLimit.length > 0
            ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-[200px] flex-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Database className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Kapasitas Data Cloud & Lokal
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Setiap tugas & riwayat disimpan sebagai dokumen terpisah di cloud (tidak terpotong 200 item saat restore).
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
              hasCriticalItem
                ? 'border-rose-300 dark:border-rose-700 bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-200'
                : itemsNearLimit.length > 0
                ? 'border-amber-300 dark:border-amber-700 bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200'
                : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {hasCriticalItem
              ? 'Hampir Penuh'
              : itemsNearLimit.length > 0
              ? 'Mendekati Limit'
              : 'Kapasitas Aman'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {capacityItems.map((item) => {
            const ratio = Math.min(1, item.max > 0 ? item.count / item.max : 0);
            const pct = Math.min(100, Math.round(ratio * 100));
            const isCritical = ratio >= CLOUD_CAPACITY_CRITICAL_RATIO;
            const isWarn = ratio >= CLOUD_CAPACITY_WARN_RATIO;
            return (
              <div
                key={item.key}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {item.label}
                  </span>
                  <span
                    className={`font-bold tabular-nums shrink-0 ${
                      isCritical
                        ? 'text-rose-600 dark:text-rose-400'
                        : isWarn
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isCritical
                        ? 'bg-rose-500'
                        : isWarn
                        ? 'bg-amber-500'
                        : 'bg-indigo-500'
                    }`}
                    style={{ width: `${Math.max(item.count > 0 ? 2 : 0, pct)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{item.count.toLocaleString('id-ID')} item</span>
                  <span>Maks {item.max.toLocaleString('id-ID')}</span>
                </div>
              </div>
            );
          })}
        </div>

        {itemsNearLimit.length > 0 ? (
          <div className="rounded-lg border border-amber-300/80 dark:border-amber-800 bg-white/90 dark:bg-slate-900/90 p-3 text-[11px] space-y-1.5">
            <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Tindakan Disarankan (Mulai ≥80% dari batas maksimal):
            </div>
            <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
              {itemsNearLimit.map((item) => (
                <li key={`warn_${item.key}`}>
                  <span className="font-semibold">{item.label}</span> ({item.count.toLocaleString('id-ID')}/{item.max.toLocaleString('id-ID')}):{' '}
                  {item.actionHint}
                </li>
              ))}
            </ul>
            {((itemsNearLimit.some((i) => i.key === 'completed') && onRunAutoArchiveNow) ||
              (itemsNearLimit.some((i) => i.key === 'trash') && onOpenTrash)) && (
              <div className="pt-1.5 flex flex-wrap items-center gap-2">
                {itemsNearLimit.some((i) => i.key === 'completed') && onRunAutoArchiveNow && (
                  <button
                    type="button"
                    onClick={onRunAutoArchiveNow}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Arsipkan Sekarang
                  </button>
                )}
                {itemsNearLimit.some((i) => i.key === 'trash') && onOpenTrash && (
                  <button
                    type="button"
                    onClick={onOpenTrash}
                    className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-[11px] font-semibold cursor-pointer"
                  >
                    Buka Tempat Sampah
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Jika salah satu kategori mencapai 80% batas, aplikasi akan memberi peringatan untuk mengarsipkan riwayat lama, mengekspor JSON/Excel sebagai cadangan eksternal, atau mengosongkan Tempat Sampah.
          </p>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Backup Otomatis & File Lokal (.json)
          </h3>
          <button
            type="button"
            onClick={() => onRunFullBackup('Manual', true)}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
          >
            Backup Sekarang (Internal + File)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Penjadwalan Otomatis
            </label>
            <select
              value={settings.autoBackupEnabled ? 'true' : 'false'}
              onChange={(e) =>
                onUpdateSettings({
                  autoBackupEnabled: e.target.value === 'true',
                  lastAutoBackupAt:
                    e.target.value === 'true' && !settings.lastAutoBackupAt
                      ? new Date().toISOString()
                      : settings.lastAutoBackupAt,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
            >
              <option value="false">Nonaktif</option>
              <option value="true">Aktif (Terjadwal)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
              Interval Backup
            </label>
            <select
              value={settings.autoBackupIntervalMinutes || 60}
              onChange={(e) =>
                onUpdateSettings({
                  autoBackupIntervalMinutes: Number(e.target.value) || 60,
                })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
            >
              <option value={15}>Setiap 15 Menit</option>
              <option value={60}>Setiap 1 Jam</option>
              <option value={360}>Setiap 6 Jam</option>
              <option value={1440}>Harian (24 Jam)</option>
              <option value={10080}>Mingguan (7 Hari)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
          <div>
            <div className="font-bold">Folder Backup Lokal</div>
            <div className="text-slate-500 dark:text-slate-400">
              {settings.backupFolderName
                ? `Folder: "${settings.backupFolderName}"`
                : 'Default: Folder Downloads'}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onPickBackupFolder}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold cursor-pointer min-h-[36px]"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Pilih Folder
            </button>
            <button
              type="button"
              onClick={onClearBackupFolder}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer min-h-[36px]"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoBackupWriteLocal !== false}
              onChange={(e) => onUpdateSettings({ autoBackupWriteLocal: e.target.checked })}
            />
            <span>Simpan file .json lokal saat jadwal otomatis berjalan</span>
          </label>

          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Restore dari File JSON
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) onImportJsonBackup(f);
              }}
            />
          </label>
        </div>
      </div>

      {/* Auto-Archive & Trash Shortcut */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 flex-1 min-w-[220px]">
          <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Pengarsipan Otomatis Riwayat & Tempat Sampah
          </h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Pindahkan riwayat selesai yang sudah lama ke tab Arsip agar aplikasi tetap ringan.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={settings.autoArchiveDays ?? 180}
            onChange={(e) => onUpdateSettings({ autoArchiveDays: Number(e.target.value) })}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs min-h-[36px]"
          >
            <option value={0}>Arsip Otomatis: Nonaktif</option>
            <option value={90}>Arsipkan &gt; 90 Hari</option>
            <option value={180}>Arsipkan &gt; 180 Hari</option>
            <option value={365}>Arsipkan &gt; 365 Hari</option>
          </select>
          {onRunAutoArchiveNow && (
            <button
              type="button"
              onClick={onRunAutoArchiveNow}
              className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold cursor-pointer min-h-[36px]"
            >
              Arsipkan Sekarang
            </button>
          )}
          {onOpenTrash && (
            <button
              type="button"
              onClick={onOpenTrash}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer min-h-[36px]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Tempat Sampah ({trashedCount})
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Snapshot Backup Internal ({internalBackups.length}/10)
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Simpan salinan cadangan otomatis di penyimpanan aplikasi tanpa mengunduh file berulang kali.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRunFullBackup('Snapshot Cepat', false)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold cursor-pointer min-h-[36px]"
          >
            + Buat Snapshot
          </button>
        </div>

        {/* Pengaturan Snapshot Otomatis Internal */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3.5 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Snapshot Otomatis Internal
              </label>
              <select
                value={settings.autoSnapshotEnabled ? 'true' : 'false'}
                onChange={(e) =>
                  onUpdateSettings({
                    autoSnapshotEnabled: e.target.value === 'true',
                    lastAutoSnapshotAt:
                      e.target.value === 'true' && !settings.lastAutoSnapshotAt
                        ? new Date().toISOString()
                        : settings.lastAutoSnapshotAt,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs"
              >
                <option value="false">Nonaktif</option>
                <option value="true">Aktif (Otomatis Terjadwal)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Periode Snapshot Otomatis
              </label>
              <select
                value={settings.autoSnapshotIntervalMinutes || 1440}
                onChange={(e) =>
                  onUpdateSettings({
                    autoSnapshotIntervalMinutes: Number(e.target.value) || 1440,
                  })
                }
                disabled={!settings.autoSnapshotEnabled}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs disabled:opacity-60"
              >
                <option value={15}>Setiap 15 Menit</option>
                <option value={30}>Setiap 30 Menit</option>
                <option value={60}>Setiap 1 Jam</option>
                <option value={360}>Setiap 6 Jam</option>
                <option value={720}>Setiap 12 Jam</option>
                <option value={1440}>Harian (24 Jam)</option>
                <option value={10080}>Mingguan (7 Hari)</option>
              </select>
            </div>
          </div>
          {settings.autoSnapshotEnabled && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {settings.lastAutoSnapshotAt
                ? `Snapshot otomatis terakhir: ${new Date(settings.lastAutoSnapshotAt).toLocaleString('id-ID')}`
                : 'Menunggu jadwal snapshot otomatis pertama.'}
            </div>
          )}
        </div>

        {/* Mobile Snapshot Cards (< md) */}
        <div className="md:hidden space-y-2">
          {internalBackups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500">
              Belum ada snapshot backup.
            </div>
          ) : (
            internalBackups.map((b, i) => (
              <div
                key={`mb_${b.id}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      #{i + 1} · {b.trigger}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {new Date(b.createdAt).toLocaleString('id-ID')}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10.5px] font-semibold tabular-nums shrink-0">
                    {b.sizeLabel}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {b.taskCount} Tugas, {b.historyCount} Riwayat
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRestoreInternalBackup(b.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer min-h-[34px]"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadInternalBackup(b.id)}
                      aria-label="Unduh Snapshot"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteInternalBackup(b.id)}
                      aria-label="Hapus Snapshot"
                      className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                <th className="py-2 px-3 text-left">#</th>
                <th className="py-2 px-3 text-left">Waktu Backup</th>
                <th className="py-2 px-3 text-left">Pemicu</th>
                <th className="py-2 px-3 text-left">Isi Data</th>
                <th className="py-2 px-3 text-left">Ukuran</th>
                <th className="py-2 px-3 text-left">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {internalBackups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    Belum ada snapshot backup.
                  </td>
                </tr>
              ) : (
                internalBackups.map((b, i) => (
                  <tr key={b.id}>
                    <td className="py-2 px-3 font-bold tabular-nums">#{i + 1}</td>
                    <td className="py-2 px-3 tabular-nums">
                      {new Date(b.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 px-3 font-semibold text-indigo-600 dark:text-indigo-400">
                      {b.trigger}
                    </td>
                    <td className="py-2 px-3 tabular-nums">
                      {b.taskCount} Tugas, {b.historyCount} Riwayat
                    </td>
                    <td className="py-2 px-3 tabular-nums">{b.sizeLabel}</td>
                    <td className="py-2 px-3">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onRestoreInternalBackup(b.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadInternalBackup(b.id)}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteInternalBackup(b.id)}
                          className="p-1.5 rounded bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
