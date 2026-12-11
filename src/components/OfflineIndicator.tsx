import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-3 sm:left-4 z-40 max-w-[calc(100vw-168px)] sm:max-w-sm flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-[11px] sm:text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate sm:whitespace-normal">
        <span className="sm:hidden">Mode Offline (Lokal)</span>
        <span className="hidden sm:inline">
          Mode Offline — Data tersimpan lokal &amp; akan tersinkron saat online.
        </span>
      </span>
    </div>
  );
};
