import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { GoogleCalendarInfo, WorkspaceSettings } from '../../types/taskflow';
import { GoogleSignInButton } from '../GoogleSignInButton';

interface SettingsCalendarTabProps {
  isCalendarConnected: boolean;
  isSigningIn: boolean;
  calendars: GoogleCalendarInfo[];
  settings: WorkspaceSettings;
  onRefreshCalendars: () => void;
  onConnectGoogleCalendar: () => void;
  onSetTargetCalendar: (calId: string) => void;
  onToggleCalendarSelection: (calId: string) => void;
  onUpdateSettings: (partial: Partial<WorkspaceSettings>) => void;
}

export const SettingsCalendarTab: React.FC<SettingsCalendarTabProps> = ({
  isCalendarConnected,
  isSigningIn,
  calendars,
  settings,
  onRefreshCalendars,
  onConnectGoogleCalendar,
  onSetTargetCalendar,
  onToggleCalendarSelection,
  onUpdateSettings,
}) => {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Integrasi Google Calendar
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Tampilkan agenda Google Calendar di Kalender TaskFlow Pro, kirim tugas berbatas waktu ke kalender Anda, atau ubah acara kalender menjadi tugas.
            </p>
          </div>
          {isCalendarConnected ? (
            <button
              type="button"
              onClick={onRefreshCalendars}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang Kalender
            </button>
          ) : (
            <GoogleSignInButton
              onClick={onConnectGoogleCalendar}
              disabled={isSigningIn}
              label="Hubungkan Google Calendar"
            />
          )}
        </div>

        {isCalendarConnected && (
          <div className="space-y-3 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Kalender Tujuan Saat Mengirim Tugas
              </label>
              <select
                value={settings.targetCalendarId || 'primary'}
                onChange={(e) => onSetTargetCalendar(e.target.value)}
                className="w-full max-w-md px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-xs text-slate-900 dark:text-slate-100"
              >
                {calendars
                  .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.summary} {c.primary ? '(Utama)' : ''}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                Kalender yang Ditampilkan di Tampilan Jadwal:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {calendars.map((c) => {
                  const checked = (settings.selectedCalendarIds || ['primary']).includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleCalendarSelection(c.id)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: c.backgroundColor || '#4f46e5' }}
                      />
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {c.summary} {c.primary ? '(Utama)' : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Two-Way Sync & Per-Category Calendar Mapping */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.twoWayCalendarSync !== false}
                  onChange={(e) => onUpdateSettings({ twoWayCalendarSync: e.target.checked })}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>
                  Aktifkan mode perbandingan sinkronisasi 2 arah (deteksi perubahan tanggal/judul dari Google Calendar)
                </span>
              </label>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Pemetaan Kalender Target per Kategori (Opsional):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {settings.categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </span>
                      <select
                        value={settings.categoryCalendarMap?.[cat.name] || ''}
                        onChange={(e) => {
                          const nextMap = { ...(settings.categoryCalendarMap || {}) };
                          if (e.target.value) nextMap[cat.name] = e.target.value;
                          else delete nextMap[cat.name];
                          onUpdateSettings({ categoryCalendarMap: nextMap });
                        }}
                        className="w-full sm:w-auto sm:max-w-[180px] px-2.5 py-1.5 sm:py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-[11px]"
                      >
                        <option value="">Default Target</option>
                        {calendars
                          .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.summary}
                            </option>
                          ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
