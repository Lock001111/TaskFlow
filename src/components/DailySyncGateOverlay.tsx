import React from 'react';
import { Cloud, RefreshCw, WifiOff } from 'lucide-react';

interface DailySyncGateOverlayProps {
  open: boolean;
  phase: 'checking_auth' | 'syncing' | 'retrying' | 'offline' | 'ready';
  attempt: number;
  maxAttempts: number;
  statusMessage: string;
}

export const DailySyncGateOverlay: React.FC<DailySyncGateOverlayProps> = ({
  open,
  phase,
  attempt,
  maxAttempts,
  statusMessage,
}) => {
  if (!open) return null;

  const isRetrying = phase === 'retrying';
  const isOffline = phase === 'offline';

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-900/55 dark:bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Sinkronisasi Harian Cloud"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-6 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center">
          {isOffline ? (
            <WifiOff className="w-7 h-7 text-amber-600 dark:text-amber-400" />
          ) : isRetrying ? (
            <RefreshCw className="w-7 h-7 text-amber-600 dark:text-amber-400 animate-spin" />
          ) : (
            <Cloud className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-pulse" />
          )}
        </div>

        <div className="space-y-1.5">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
            {phase === 'checking_auth'
              ? 'Menyiapkan Sesi Cloud...'
              : isRetrying
              ? `Menghubungkan Ulang (${attempt}/${maxAttempts})`
              : isOffline
              ? 'Menggunakan Data Offline'
              : 'Sinkronisasi Data Hari Ini...'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {statusMessage}
          </p>
        </div>

        {phase !== 'offline' && (
          <div className="flex items-center justify-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
              {phase === 'checking_auth'
                ? 'Memverifikasi akun...'
                : `Percobaan ${attempt} dari ${maxAttempts}`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
