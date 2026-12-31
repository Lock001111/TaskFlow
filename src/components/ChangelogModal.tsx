import React, { useEffect, useState } from 'react';
import { CheckCircle2, History, Sparkles, X } from 'lucide-react';
import {
  APP_CHANGELOG,
  type ChangelogEntry,
  type VersionInstallRecord,
} from '../data/changelog';
import {
  compareSemver,
  getEffectiveInstalledVersion,
  subscribeInstalledVersionChange,
} from '../lib/appUpdater';
import { toDateStr } from '../lib/utils';

interface ChangelogModalProps {
  open: boolean;
  zIndex?: number;
  installHistory: VersionInstallRecord[];
  latestRemoteRelease?: {
    version: string;
    releaseNotes: string;
    publishedAt: string | null;
  } | null;
  onClose: () => void;
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({
  open,
  zIndex = 50,
  installHistory,
  latestRemoteRelease,
  onClose,
}) => {
  const [currentVer, setCurrentVer] = useState<string>(() => getEffectiveInstalledVersion());

  useEffect(() => {
    setCurrentVer(getEffectiveInstalledVersion());
    return subscribeInstalledVersionChange(setCurrentVer);
  }, []);

  if (!open) return null;
  const installByVer = new Map(installHistory.map((item) => [item.version, item]));

  const mergedEntries: (ChangelogEntry & { isRemoteOnly?: boolean })[] = [...APP_CHANGELOG];
  if (
    latestRemoteRelease?.version &&
    !mergedEntries.some(
      (e) => e.version.replace(/^v/i, '') === latestRemoteRelease.version.replace(/^v/i, '')
    )
  ) {
    const parsedHighlights = latestRemoteRelease.releaseNotes
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'))
      .slice(0, 8);
    mergedEntries.unshift({
      version: latestRemoteRelease.version.replace(/^v/i, ''),
      date: latestRemoteRelease.publishedAt
        ? latestRemoteRelease.publishedAt.slice(0, 10)
        : toDateStr(new Date()),
      title: 'Rilis Terbaru dari GitHub',
      highlights:
        parsedHighlights.length > 0
          ? parsedHighlights
          : ['Pembaruan aplikasi dan perbaikan stabilitas tersedia.'],
      isRemoteOnly: true,
    });
  }

  mergedEntries.sort((a, b) => compareSemver(b.version, a.version));

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      style={{ zIndex }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[86vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <History className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                Log Perubahan &amp; Riwayat Versi
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Versi aktif saat ini: <strong className="text-indigo-600 dark:text-indigo-400">v{currentVer}</strong> · {installHistory.length} versi tercatat di perangkat ini
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup log perubahan"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5">
          {mergedEntries.map((entry) => {
            const isCurrent = compareSemver(entry.version, currentVer) === 0;
            const localRecord = installByVer.get(entry.version);
            return (
              <div
                key={`chg_${entry.version}`}
                className={`rounded-xl border p-3.5 sm:p-4 space-y-2 transition-colors ${
                  isCurrent
                    ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/25'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/35'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-extrabold tabular-nums">
                      v{entry.version}
                    </span>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Terpasang Sekarang
                      </span>
                    )}
                    {!isCurrent && localRecord && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold">
                        Pernah Terpasang
                      </span>
                    )}
                    {entry.isRemoteOnly && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10.5px] font-bold">
                        <Sparkles className="w-3 h-3" />
                        Tersedia
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {localRecord
                      ? `Dipasang ${new Date(localRecord.installedAt).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}`
                      : entry.date}
                  </div>
                </div>

                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                  {entry.title}
                </h3>

                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed">
                  {entry.highlights.map((hl, idx) => (
                    <li key={`hl_${entry.version}_${idx}`}>{hl}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
