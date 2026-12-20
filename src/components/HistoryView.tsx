import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Filter,
  Flame,
  Hash,
  Layers,
  Pin,
  RotateCcw,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  ActivityLogItem,
  CategoryGroup,
  CompletedHistoryItem,
  TaskItem,
} from '../types/taskflow';
import {
  addDays,
  formatDisplayDate,
  formatShortDateTime,
  getCategoryColor,
  getPriorityMeta,
  getRecurrenceLabel,
  hasValidDeadline,
  hasValidReminder,
  toDateStr,
} from '../lib/utils';

export type HistoryCardFilter = 'all' | 'ontime' | 'late' | 'last7';

interface HistoryViewProps {
  completedHistory: CompletedHistoryItem[];
  archivedHistory?: CompletedHistoryItem[];
  activeTasks?: TaskItem[];
  autoArchiveDays?: number;
  activityLogs: ActivityLogItem[];
  categories: CategoryGroup[];
  searchQuery: string;
  pinned: boolean;
  cardFilter?: HistoryCardFilter;
  onResetCardFilter?: () => void;
  onTogglePin: () => void;
  onDuplicateFromHistory: (item: CompletedHistoryItem) => void;
  onUnarchiveItem?: (id: string) => void;
  onRunAutoArchiveNow?: () => void;
  onOpenHashtagProgress?: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  completedHistory,
  archivedHistory = [],
  activeTasks = [],
  autoArchiveDays = 180,
  activityLogs,
  categories,
  searchQuery,
  pinned,
  cardFilter = 'all',
  onResetCardFilter,
  onTogglePin,
  onDuplicateFromHistory,
  onUnarchiveItem,
  onRunAutoArchiveNow,
  onOpenHashtagProgress,
}) => {
  const [activeTab, setActiveTab] = useState<'completed' | 'analytics' | 'archive' | 'logs'>(
    'completed'
  );
  const [pageHist, setPageHist] = useState(1);
  const [pageLogs, setPageLogs] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // History Filters & Detail Modal
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filterTimeliness, setFilterTimeliness] = useState<'all' | 'ontime' | 'late' | 'nodl'>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterSubcategory, setFilterSubcategory] = useState<string>('all');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterTag, setFilterTag] = useState<string>('all');
  const [filterPeriod, setFilterPeriod] = useState<'all' | 'today' | '7d' | '30d' | 'month' | 'custom'>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'title'>('newest');
  const [selectedDetail, setSelectedDetail] = useState<{
    item: CompletedHistoryItem;
    isArchived: boolean;
  } | null>(null);

  React.useEffect(() => {
    setPageHist(1);
    if (cardFilter !== 'all') {
      setActiveTab('completed');
    }
  }, [cardFilter]);

  const historyCategoryNames = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => {
      const t = (c.name || '').trim();
      if (t) map.set(t.toLowerCase(), t);
    });
    [...completedHistory, ...archivedHistory].forEach((h) => {
      const t = (h.category || '').trim();
      if (t && !map.has(t.toLowerCase())) map.set(t.toLowerCase(), t);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [categories, completedHistory, archivedHistory]);

  const historySubcategoryNames = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw?: string) => {
      const t = (raw || '').trim();
      if (t && !map.has(t.toLowerCase())) map.set(t.toLowerCase(), t);
    };
    if (filterCategory === 'all') {
      categories.forEach((c) => (c.subcategories || []).forEach(add));
      [...completedHistory, ...archivedHistory].forEach((h) => add(h.subcategory));
    } else {
      const fc = filterCategory.trim().toLowerCase();
      categories
        .filter((c) => c.name.trim().toLowerCase() === fc)
        .forEach((c) => (c.subcategories || []).forEach(add));
      [...completedHistory, ...archivedHistory]
        .filter((h) => (h.category || '').trim().toLowerCase() === fc)
        .forEach((h) => add(h.subcategory));
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [categories, completedHistory, archivedHistory, filterCategory]);

  const historyTagNames = useMemo(() => {
    const set = new Set<string>();
    [...completedHistory, ...archivedHistory].forEach((h) => {
      (h.tags || []).forEach((tg) => {
        const clean = tg.trim().toLowerCase();
        if (clean) set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [completedHistory, archivedHistory]);

  const activeCustomFilterCount =
    (filterTimeliness !== 'all' ? 1 : 0) +
    (filterCategory !== 'all' ? 1 : 0) +
    (filterSubcategory !== 'all' ? 1 : 0) +
    (filterPriority !== 'all' ? 1 : 0) +
    (filterTag !== 'all' ? 1 : 0) +
    (filterPeriod !== 'all' ? 1 : 0) +
    (sortOrder !== 'newest' ? 1 : 0);

  const resetHistoryFilters = () => {
    setFilterTimeliness('all');
    setFilterCategory('all');
    setFilterSubcategory('all');
    setFilterPriority('all');
    setFilterTag('all');
    setFilterPeriod('all');
    setDateFrom('');
    setDateTo('');
    setSortOrder('newest');
    setPageHist(1);
    onResetCardFilter?.();
  };

  const q = searchQuery.trim().toLowerCase();
  const qTag = q.replace(/^#+/, '');

  const applyHistoryCriteria = useMemo(() => {
    const todayStr = toDateStr(new Date());
    const monthPrefix = todayStr.slice(0, 7);
    const nowMs = Date.now();
    const sevenDaysAgoMs = nowMs - 7 * 86400000;
    const thirtyDaysAgoMs = nowMs - 30 * 86400000;

    return (items: CompletedHistoryItem[], includeCardFilter: boolean) => {
      const filtered = items.filter((h) => {
        if (includeCardFilter) {
          if (cardFilter === 'ontime' && (!h.dueDate || !h.wasOnTime)) return false;
          if (cardFilter === 'late' && (!h.dueDate || h.wasOnTime)) return false;
          if (cardFilter === 'last7') {
            const ms = h.completedAt ? new Date(h.completedAt).getTime() : 0;
            if (!ms || ms < sevenDaysAgoMs) return false;
          }
        }
        if (filterTimeliness === 'ontime' && (!h.dueDate || !h.wasOnTime)) return false;
        if (filterTimeliness === 'late' && (!h.dueDate || h.wasOnTime)) return false;
        if (filterTimeliness === 'nodl' && Boolean(h.dueDate)) return false;

        if (
          filterCategory !== 'all' &&
          (h.category || '').trim().toLowerCase() !== filterCategory.trim().toLowerCase()
        ) {
          return false;
        }
        if (
          filterSubcategory !== 'all' &&
          (h.subcategory || '').trim().toLowerCase() !== filterSubcategory.trim().toLowerCase()
        ) {
          return false;
        }
        if (filterPriority !== 'all' && h.priority !== filterPriority) return false;
        if (
          filterTag !== 'all' &&
          !(h.tags || []).some((tg) => tg.trim().toLowerCase() === filterTag)
        ) {
          return false;
        }

        if (filterPeriod !== 'all') {
          const completedDate = h.completedAt ? toDateStr(new Date(h.completedAt)) : '';
          const completedMs = h.completedAt ? new Date(h.completedAt).getTime() : 0;
          if (filterPeriod === 'today' && completedDate !== todayStr) return false;
          if (filterPeriod === '7d' && (!completedMs || completedMs < sevenDaysAgoMs)) return false;
          if (filterPeriod === '30d' && (!completedMs || completedMs < thirtyDaysAgoMs)) return false;
          if (filterPeriod === 'month' && !completedDate.startsWith(monthPrefix)) return false;
          if (filterPeriod === 'custom') {
            if (dateFrom && completedDate < dateFrom) return false;
            if (dateTo && completedDate > dateTo) return false;
          }
        }

        if (!q) return true;
        return (
          h.title.toLowerCase().includes(q) ||
          (h.category || '').toLowerCase().includes(q) ||
          (h.subcategory || '').toLowerCase().includes(q) ||
          Boolean(qTag && (h.tags || []).some((tg) => tg.toLowerCase().includes(qTag)))
        );
      });

      filtered.sort((a, b) => {
        if (sortOrder === 'oldest') {
          return new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime();
        }
        if (sortOrder === 'title') {
          return a.title.localeCompare(b.title, 'id');
        }
        return new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime();
      });

      return filtered;
    };
  }, [
    cardFilter,
    filterTimeliness,
    filterCategory,
    filterSubcategory,
    filterPriority,
    filterTag,
    filterPeriod,
    dateFrom,
    dateTo,
    sortOrder,
    q,
    qTag,
  ]);

  const filteredHistory = useMemo(
    () => applyHistoryCriteria(completedHistory, true),
    [applyHistoryCriteria, completedHistory]
  );

  const filteredArchivedHistory = useMemo(
    () => applyHistoryCriteria(archivedHistory, false),
    [applyHistoryCriteria, archivedHistory]
  );

  const filteredLogs = activityLogs.filter(
    (l) =>
      !q ||
      l.description.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q)
  );

  const totalHistPages = Math.max(1, Math.ceil(filteredHistory.length / pageSize));
  const safeHistPage = Math.min(pageHist, totalHistPages);
  const pagedHistory = filteredHistory.slice(
    (safeHistPage - 1) * pageSize,
    safeHistPage * pageSize
  );

  const totalLogPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safeLogPage = Math.min(pageLogs, totalLogPages);
  const pagedLogs = filteredLogs.slice(
    (safeLogPage - 1) * pageSize,
    safeLogPage * pageSize
  );

  const analytics = useMemo(() => {
    const withDeadline = completedHistory.filter((h) => Boolean(h.dueDate));
    const onTimeCount = withDeadline.filter((h) => h.wasOnTime).length;
    const onTimePct =
      withDeadline.length > 0 ? Math.round((onTimeCount / withDeadline.length) * 100) : 100;

    // 14-day daily buckets
    const today = new Date();
    const days: {
      dateStr: string;
      shortLabel: string;
      fullLabel: string;
      onTime: number;
      late: number;
      flexible: number;
      total: number;
    }[] = [];
    const byDayMap: Record<string, { onTime: number; late: number; flexible: number }> = {};

    for (let i = 13; i >= 0; i--) {
      const d = addDays(today, -i);
      const ds = toDateStr(d);
      byDayMap[ds] = { onTime: 0, late: 0, flexible: 0 };
      days.push({
        dateStr: ds,
        shortLabel: `${d.getDate()}/${d.getMonth() + 1}`,
        fullLabel: d.toLocaleDateString('id-ID', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }),
        onTime: 0,
        late: 0,
        flexible: 0,
        total: 0,
      });
    }

    completedHistory.forEach((h) => {
      if (!h.completedAt) return;
      const ds = toDateStr(new Date(h.completedAt));
      if (!byDayMap[ds]) return;
      if (!h.dueDate) byDayMap[ds].flexible += 1;
      else if (h.wasOnTime) byDayMap[ds].onTime += 1;
      else byDayMap[ds].late += 1;
    });

    let maxDaily = 1;
    days.forEach((day) => {
      const b = byDayMap[day.dateStr];
      day.onTime = b.onTime;
      day.late = b.late;
      day.flexible = b.flexible;
      day.total = b.onTime + b.late + b.flexible;
      if (day.total > maxDaily) maxDaily = day.total;
    });

    const last7Total = days.slice(-7).reduce((acc, d) => acc + d.total, 0);

    // Completion streak ending today or yesterday
    const completedDaySet = new Set(
      completedHistory
        .filter((h) => h.completedAt)
        .map((h) => toDateStr(new Date(h.completedAt)))
    );
    let streak = 0;
    let checkDate = today;
    if (!completedDaySet.has(toDateStr(today))) {
      checkDate = addDays(today, -1);
    }
    while (completedDaySet.has(toDateStr(checkDate))) {
      streak += 1;
      checkDate = addDays(checkDate, -1);
    }

    // Category distribution
    const catCounts: Record<string, number> = {};
    completedHistory.forEach((h) => {
      const cat = h.category || 'Umum';
      catCounts[cat] = (catCounts[cat] || 0) + 1;
    });
    const categoryBreakdown = Object.entries(catCounts)
      .map(([name, count]) => ({
        name,
        count,
        pct: completedHistory.length > 0 ? Math.round((count / completedHistory.length) * 100) : 0,
        color: getCategoryColor(categories, name),
      }))
      .sort((a, b) => b.count - a.count);

    const allHistory = [...completedHistory, ...archivedHistory];

    // Productivity by weekday (Sen..Min) & time-of-day (Pagi/Siang/Sore/Malam)
    const weekdayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
    const timeSlotCounts = {
      Pagi: 0, // 05-11
      Siang: 0, // 11-15
      Sore: 0, // 15-19
      Malam: 0, // 19-05
    };
    const tagStatsMap: Record<
      string,
      { total: number; withDl: number; onTime: number }
    > = {};

    allHistory.forEach((h) => {
      if (h.completedAt) {
        const dt = new Date(h.completedAt);
        if (!Number.isNaN(dt.getTime())) {
          weekdayCounts[dt.getDay()] += 1;
          const hr = dt.getHours();
          if (hr >= 5 && hr < 11) timeSlotCounts.Pagi += 1;
          else if (hr >= 11 && hr < 15) timeSlotCounts.Siang += 1;
          else if (hr >= 15 && hr < 19) timeSlotCounts.Sore += 1;
          else timeSlotCounts.Malam += 1;
        }
      }
      (h.tags || []).forEach((tg) => {
        const clean = tg.trim().toLowerCase();
        if (!clean) return;
        if (!tagStatsMap[clean]) tagStatsMap[clean] = { total: 0, withDl: 0, onTime: 0 };
        tagStatsMap[clean].total += 1;
        if (h.dueDate) {
          tagStatsMap[clean].withDl += 1;
          if (h.wasOnTime) tagStatsMap[clean].onTime += 1;
        }
      });
    });

    const weekdaySeries = [1, 2, 3, 4, 5, 6, 0].map((dayIdx) => ({
      label: weekdayNames[dayIdx],
      count: weekdayCounts[dayIdx],
    }));
    const maxWeekday = Math.max(1, ...weekdaySeries.map((w) => w.count));

    const timeSlots = (Object.keys(timeSlotCounts) as (keyof typeof timeSlotCounts)[]).map(
      (slot) => ({
        label: slot,
        count: timeSlotCounts[slot],
      })
    );
    const maxTimeSlot = Math.max(1, ...timeSlots.map((s) => s.count));

    const tagBreakdown = Object.entries(tagStatsMap)
      .map(([tag, st]) => ({
        tag,
        total: st.total,
        onTimePct: st.withDl > 0 ? Math.round((st.onTime / st.withDl) * 100) : 100,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);

    // 14-day upcoming workload congestion
    const upcomingDays: {
      dateStr: string;
      shortLabel: string;
      fullLabel: string;
      count: number;
      isHeavy: boolean;
    }[] = [];
    const upcomingMap: Record<string, number> = {};
    for (let i = 0; i < 14; i++) {
      const d = addDays(today, i);
      const ds = toDateStr(d);
      upcomingMap[ds] = 0;
      upcomingDays.push({
        dateStr: ds,
        shortLabel: i === 0 ? 'Hari Ini' : `${d.getDate()}/${d.getMonth() + 1}`,
        fullLabel: d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' }),
        count: 0,
        isHeavy: false,
      });
    }
    activeTasks
      .filter((t) => t.status === 'active')
      .forEach((t) => {
        const d = hasValidDeadline(t)
          ? t.dueDate
          : hasValidReminder(t)
          ? t.reminderDate || null
          : null;
        if (d && upcomingMap[d] !== undefined) {
          upcomingMap[d] += 1;
        }
      });
    upcomingDays.forEach((u) => {
      u.count = upcomingMap[u.dateStr] || 0;
      u.isHeavy = u.count >= 4;
    });
    const heavyUpcomingDays = upcomingDays.filter((u) => u.isHeavy);

    return {
      totalCompleted: completedHistory.length,
      withDeadlineCount: withDeadline.length,
      onTimeCount,
      onTimePct,
      last7Total,
      streak,
      days,
      maxDaily,
      categoryBreakdown,
      topCategory: categoryBreakdown[0] || null,
      weekdaySeries,
      maxWeekday,
      timeSlots,
      maxTimeSlot,
      tagBreakdown,
      upcomingDays,
      heavyUpcomingDays,
    };
  }, [completedHistory, archivedHistory, activeTasks, categories]);

  const activeDayDetail =
    analytics.days.find((d) => d.dateStr === selectedDay) ||
    analytics.days[analytics.days.length - 1];

  return (
    <div className="space-y-3.5">
      <div
        className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 ${
          pinned ? 'md:sticky md:top-[var(--tf-topbar-h,56px)] z-20 shadow-md' : 'shadow-xs'
        }`}
      >
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 flex-1 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`inline-flex items-center justify-center px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              activeTab === 'completed'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="truncate">
              <span className="hidden sm:inline">Riwayat </span>Selesai ({filteredHistory.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              activeTab === 'analytics'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Analitik</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('archive')}
            className={`inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              activeTab === 'archive'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Archive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Arsip ({archivedHistory.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`inline-flex items-center justify-center px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              activeTab === 'logs'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="truncate">
              <span className="hidden sm:inline">Log </span>Aktivitas ({filteredLogs.length})
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onTogglePin}
          title={pinned ? 'Lepas sematan header' : 'Sematkan header'}
          className={`hidden md:inline-flex p-2 rounded-lg border cursor-pointer transition-colors shrink-0 ${
            pinned
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
          }`}
        >
          <Pin className="w-4 h-4" />
        </button>
      </div>

      {(activeTab === 'completed' || activeTab === 'archive') && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 sm:p-3 space-y-2.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                filtersOpen || activeCustomFilterCount > 0
                  ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300'
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span>Filter &amp; Urutan Riwayat</span>
              {activeCustomFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold tabular-nums">
                  {activeCustomFilterCount}
                </span>
              )}
              {filtersOpen ? (
                <ChevronUp className="w-3.5 h-3.5 ml-0.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 ml-0.5" />
              )}
            </button>

            <div className="flex items-center gap-1.5">
              {(activeCustomFilterCount > 0 || cardFilter !== 'all') && (
                <button
                  type="button"
                  onClick={resetHistoryFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset Filter
                </button>
              )}
            </div>
          </div>

          {filtersOpen && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Ketepatan Waktu
                </span>
                <select
                  value={filterTimeliness}
                  onChange={(e) => {
                    setFilterTimeliness(e.target.value as 'all' | 'ontime' | 'late' | 'nodl');
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="all">Semua</option>
                  <option value="ontime">Tepat Waktu</option>
                  <option value="late">Terlambat</option>
                  <option value="nodl">Tanpa Deadline</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Kategori
                </span>
                <select
                  value={filterCategory}
                  onChange={(e) => {
                    setFilterCategory(e.target.value);
                    setFilterSubcategory('all');
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="all">Semua Kategori</option>
                  {historyCategoryNames.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Subkategori
                </span>
                <select
                  value={filterSubcategory}
                  onChange={(e) => {
                    setFilterSubcategory(e.target.value);
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="all">Semua Subkategori</option>
                  {historySubcategoryNames.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Prioritas
                </span>
                <select
                  value={filterPriority}
                  onChange={(e) => {
                    setFilterPriority(e.target.value);
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="all">Semua Prioritas</option>
                  <option value="critical">Kritis</option>
                  <option value="high">Tinggi</option>
                  <option value="medium">Sedang</option>
                  <option value="low">Rendah</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Hashtag (#)
                </span>
                <select
                  value={filterTag}
                  onChange={(e) => {
                    setFilterTag(e.target.value);
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="all">Semua Hashtag</option>
                  {historyTagNames.map((tg) => (
                    <option key={tg} value={tg}>
                      #{tg}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Periode Selesai
                </span>
                <select
                  value={filterPeriod}
                  onChange={(e) => {
                    setFilterPeriod(
                      e.target.value as 'all' | 'today' | '7d' | '30d' | 'month' | 'custom'
                    );
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="all">Semua Waktu</option>
                  <option value="today">Hari Ini</option>
                  <option value="7d">7 Hari Terakhir</option>
                  <option value="30d">30 Hari Terakhir</option>
                  <option value="month">Bulan Ini</option>
                  <option value="custom">Rentang Tanggal Kustom</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Urutkan
                </span>
                <select
                  value={sortOrder}
                  onChange={(e) => {
                    setSortOrder(e.target.value as 'newest' | 'oldest' | 'title');
                    setPageHist(1);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                >
                  <option value="newest">Selesai Terbaru</option>
                  <option value="oldest">Selesai Terlama</option>
                  <option value="title">Judul (A–Z)</option>
                </select>
              </label>

              {filterPeriod === 'custom' && (
                <div className="col-span-2 sm:col-span-3 lg:col-span-4 grid grid-cols-2 gap-2.5 pt-1">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Dari Tanggal
                    </span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => {
                        setDateFrom(e.target.value);
                        setPageHist(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Sampai Tanggal
                    </span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => {
                        setDateTo(e.target.value);
                        setPageHist(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-100 min-h-[36px]"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'completed' ? (
        <div className="space-y-3">
          {cardFilter !== 'all' && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/25 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-indigo-800 dark:text-indigo-200">
                Filter Aktif:{' '}
                {cardFilter === 'ontime'
                  ? 'Selesai Tepat Waktu'
                  : cardFilter === 'late'
                  ? 'Terlambat Selesai'
                  : 'Selesai 7 Hari Terakhir'}{' '}
                ({filteredHistory.length})
              </span>
              {onResetCardFilter && (
                <button
                  type="button"
                  onClick={onResetCardFilter}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer"
                >
                  Tampilkan Semua
                </button>
              )}
            </div>
          )}
          {/* Mobile & Tablet Cards (< lg) */}
          <div className="lg:hidden space-y-2.5">
            {pagedHistory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada riwayat tugas selesai yang cocok dengan filter.
              </div>
            ) : (
              pagedHistory.map((h) => {
                const prio = getPriorityMeta(h.priority);
                return (
                  <div
                    key={`m_${h.id}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedDetail({ item: h, isArchived: false })}
                        className="min-w-0 text-left cursor-pointer group"
                      >
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 break-words">
                          {h.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          Selesai {formatShortDateTime(h.completedAt)}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedDetail({ item: h, isArchived: false })}
                          title="Lihat detail tugas"
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer min-h-[34px]"
                        >
                          <Eye className="w-3 h-3" />
                          Detail
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateFromHistory(h)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[34px]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Ulang
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {h.category || 'Umum'}
                        {h.subcategory ? ` / ${h.subcategory}` : ''}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}>
                        {prio.label}
                      </span>
                      <span
                        className={`font-semibold ${
                          !h.dueDate
                            ? 'text-slate-500'
                            : h.wasOnTime
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        · {!h.dueDate ? 'Tanpa Deadline' : h.wasOnTime ? 'Tepat Waktu' : 'Terlambat'}
                      </span>
                    </div>
                    {(h.tags || []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {(h.tags || []).map((tg) => (
                          <span
                            key={tg}
                            className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <Hash className="w-2.5 h-2.5" />
                            {tg}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table (>= lg) */}
          <div className="hidden lg:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 text-left">Waktu Selesai</th>
                  <th className="py-2.5 px-3 text-left">Judul Tugas</th>
                  <th className="py-2.5 px-3 text-left">Kategori & Prioritas</th>
                  <th className="py-2.5 px-3 text-left">Deadline Asal</th>
                  <th className="py-2.5 px-3 text-left">Pengulangan</th>
                  <th className="py-2.5 px-3 text-left">Subtask (Merah = Belum)</th>
                  <th className="py-2.5 px-3 text-left">Ketepatan</th>
                  <th className="py-2.5 px-3 text-left">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada riwayat tugas selesai.
                    </td>
                  </tr>
                ) : (
                  pagedHistory.map((h) => {
                    const prio = getPriorityMeta(h.priority);
                    return (
                      <tr
                        key={h.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-600 dark:text-slate-400">
                          {new Date(h.completedAt).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                          <button
                            type="button"
                            onClick={() => setSelectedDetail({ item: h, isArchived: false })}
                            className="text-left hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                          >
                            {h.title}
                          </button>
                          {(h.tags || []).length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1 font-semibold">
                              {(h.tags || []).map((tg) => (
                                <span
                                  key={tg}
                                  className="inline-flex items-center gap-0.5 text-[10.5px] text-emerald-700 dark:text-emerald-300"
                                >
                                  <Hash className="w-2.5 h-2.5" />
                                  {tg}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-700 dark:text-slate-300 font-medium">
                            {h.category || 'Umum'}
                            {h.subcategory ? ` / ${h.subcategory}` : ''}
                          </div>
                          <span
                            className={`inline-block mt-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${prio.badgeClass}`}
                          >
                            {prio.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-400">
                          {h.dueDate ? formatDisplayDate(h.dueDate, h.dueTime) : 'Tanpa Deadline'}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-slate-600 dark:text-slate-400">
                          {h.dueDate
                            ? `${getRecurrenceLabel(
                                h.recurrence,
                                h.customIntervalValue || 1,
                                h.customIntervalUnit
                              )} (#${h.cycleCount || 1})`
                            : '-'}
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <div className="font-bold tabular-nums text-slate-800 dark:text-slate-200">
                            {h.subtasksSummary || '0/0'}
                          </div>
                          {(h.subtasksSnapshot || []).map((s) =>
                            s.done ? (
                              <div
                                key={s.id}
                                className="text-[11px] text-slate-500 dark:text-slate-400"
                              >
                                ✓ {s.title}{' '}
                                {s.completedAt && (
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    ({formatShortDateTime(s.completedAt)})
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div
                                key={s.id}
                                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400"
                              >
                                ✗ Belum: {s.title}
                              </div>
                            )
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              !h.dueDate
                                ? 'text-slate-500 dark:text-slate-400'
                                : h.wasOnTime
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {!h.dueDate
                              ? 'Tanpa Deadline'
                              : h.wasOnTime
                              ? 'Tepat Waktu'
                              : 'Terlambat'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedDetail({ item: h, isArchived: false })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer whitespace-nowrap"
                            >
                              <Eye className="w-3 h-3" />
                              Detail
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateFromHistory(h)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Ulang
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredHistory.length > 0 && (
            <PaginationFooter
              page={safeHistPage}
              totalPages={totalHistPages}
              totalItems={filteredHistory.length}
              pageSize={pageSize}
              onPageChange={setPageHist}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPageHist(1);
              }}
            />
          )}
        </div>
      ) : activeTab === 'analytics' ? (
        <div className="space-y-4">
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 items-stretch">
            <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Total Selesai</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-tight">
                {analytics.totalCompleted}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.withDeadlineCount} berbatas waktu
              </div>
            </div>

            <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Ketepatan Waktu</span>
                <TrendingUp className="w-4 h-4 text-indigo-500 shrink-0" />
              </div>
              <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums leading-tight">
                {analytics.onTimePct}%
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.onTimeCount}/{analytics.withDeadlineCount} tepat waktu
              </div>
            </div>

            <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>7 Hari &amp; Streak</span>
                <Flame className="w-4 h-4 text-amber-500 shrink-0" />
              </div>
              <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums leading-tight">
                {analytics.last7Total}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.streak} hari beruntun
              </div>
            </div>

            <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span>Kategori Terbanyak</span>
                <Layers className="w-4 h-4 text-violet-500 shrink-0" />
              </div>
              <div className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate leading-tight">
                {analytics.topCategory ? analytics.topCategory.name : '-'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.topCategory
                  ? `${analytics.topCategory.count} tugas (${analytics.topCategory.pct}%)`
                  : 'Belum ada data'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 14-day Interactive Bar Chart */}
            <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Tren Penyelesaian 14 Hari Terakhir
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klik atau arahkan ke batang tanggal untuk melihat rincian.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Tepat Waktu
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" /> Terlambat
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-xs bg-indigo-400" /> Fleksibel
                  </span>
                </div>
              </div>

              <div className="h-44 flex items-end gap-1 sm:gap-2 pt-3 border-b border-slate-200 dark:border-slate-800 pb-2">
                {analytics.days.map((d, idx) => {
                  const isSelected = activeDayDetail?.dateStr === d.dateStr;
                  const onTimeH = Math.round((d.onTime / analytics.maxDaily) * 128);
                  const lateH = Math.round((d.late / analytics.maxDaily) * 128);
                  const flexH = Math.round((d.flexible / analytics.maxDaily) * 128);
                  return (
                    <button
                      key={d.dateStr}
                      type="button"
                      onClick={() => setSelectedDay(d.dateStr)}
                      onMouseEnter={() => setSelectedDay(d.dateStr)}
                      className={`flex-1 h-full flex flex-col items-center justify-end gap-1 rounded-t-lg px-0.5 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <span className="text-[9.5px] sm:text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                        {d.total > 0 ? d.total : ''}
                      </span>
                      <div className="w-full max-w-[26px] flex flex-col-reverse overflow-hidden rounded-t-md">
                        {d.onTime > 0 && (
                          <div
                            className="w-full bg-emerald-500"
                            style={{ height: `${Math.max(4, onTimeH)}px` }}
                          />
                        )}
                        {d.late > 0 && (
                          <div
                            className="w-full bg-rose-500"
                            style={{ height: `${Math.max(4, lateH)}px` }}
                          />
                        )}
                        {d.flexible > 0 && (
                          <div
                            className="w-full bg-indigo-400"
                            style={{ height: `${Math.max(4, flexH)}px` }}
                          />
                        )}
                        {d.total === 0 && (
                          <div className="w-full h-1 bg-slate-200 dark:bg-slate-800 rounded-full" />
                        )}
                      </div>
                      <span
                        className={`text-[9px] sm:text-[9.5px] tabular-nums whitespace-nowrap ${
                          idx % 2 === 0 || isSelected ? 'block' : 'hidden sm:block'
                        } ${
                          isSelected
                            ? 'font-bold text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {d.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeDayDetail && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2 tabular-nums">
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {activeDayDetail.fullLabel} ({activeDayDetail.dateStr})
                  </span>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Tepat Waktu: {activeDayDetail.onTime}
                    </span>
                    <span className="text-rose-600 dark:text-rose-400">
                      Terlambat: {activeDayDetail.late}
                    </span>
                    <span className="text-indigo-600 dark:text-indigo-400">
                      Fleksibel: {activeDayDetail.flexible}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200">
                      Total: {activeDayDetail.total}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Category Distribution Breakdown */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Distribusi Kategori Selesai
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Proporsi tugas selesai berdasarkan kategori kerja.
                </p>
              </div>
              {analytics.categoryBreakdown.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Belum ada tugas selesai untuk dianalisis.
                </div>
              ) : (
                <div className="space-y-3">
                  {analytics.categoryBreakdown.map((cat) => (
                    <div key={cat.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          {cat.name}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 font-semibold">
                          {cat.count} ({cat.pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${cat.pct}%`, backgroundColor: cat.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Deeper Analytics Row: Time/Weekday Patterns, Hashtags & 14-Day Workload Forecast */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Productive Days & Time Slots */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-indigo-500" />
                  Hari & Jam Produktif
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pola penyelesaian tugas berdasarkan hari & sesi waktu.
                </p>
              </div>
              <div className="grid grid-cols-7 gap-1.5 items-end h-20 pt-2">
                {analytics.weekdaySeries.map((w) => (
                  <div key={w.label} className="flex flex-col items-center justify-end h-full gap-1">
                    <span className="text-[9.5px] font-bold text-slate-500 tabular-nums">
                      {w.count > 0 ? w.count : ''}
                    </span>
                    <div
                      className="w-full max-w-[20px] rounded-t bg-indigo-500/80 dark:bg-indigo-500 transition-all"
                      style={{
                        height: `${Math.max(4, Math.round((w.count / analytics.maxWeekday) * 44))}px`,
                      }}
                    />
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {w.label}
                    </span>
                  </div>
                ))}
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                {analytics.timeSlots.map((slot) => (
                  <div key={slot.label} className="flex items-center gap-2 text-[11px] tabular-nums">
                    <span className="w-12 font-semibold text-slate-600 dark:text-slate-300">
                      {slot.label}
                    </span>
                    <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{
                          width: `${Math.round((slot.count / analytics.maxTimeSlot) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="w-6 text-right font-bold text-slate-500">{slot.count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* #Hashtag Performance Breakdown */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Hash className="w-4 h-4 text-emerald-500" />
                    Performa #Hashtag
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Top #tag selesai beserta rasio ketepatan waktunya.
                  </p>
                </div>
                {onOpenHashtagProgress && (
                  <button
                    type="button"
                    onClick={onOpenHashtagProgress}
                    className="px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Progress
                  </button>
                )}
              </div>
              {analytics.tagBreakdown.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Belum ada riwayat dengan #hashtag.
                </div>
              ) : (
                <div className="space-y-2">
                  {analytics.tagBreakdown.map((tb) => (
                    <div
                      key={tb.tag}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs tabular-nums"
                    >
                      <span className="font-bold text-emerald-700 dark:text-emerald-300 truncate">
                        #{tb.tag}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                        <strong>{tb.total}</strong> selesai ·{' '}
                        <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                          {tb.onTimePct}% tepat waktu
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 14-Day Upcoming Workload & Congestion Warning */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Kepadatan Beban 14 Hari Kedepan
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Deteksi hari padat (≥ 4 tugas terjadwal) agar jadwal tetap seimbang.
                </p>
              </div>
              {analytics.heavyUpcomingDays.length > 0 ? (
                <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                  Peringatan: {analytics.heavyUpcomingDays.length} hari memiliki beban padat (
                  {analytics.heavyUpcomingDays
                    .slice(0, 3)
                    .map((d) => `${d.fullLabel}: ${d.count}`)
                    .join(', ')}
                  ).
                </div>
              ) : (
                <div className="p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  Beban jadwal 14 hari ke depan terlihat merata dan aman.
                </div>
              )}
              <div className="grid grid-cols-7 gap-1.5 pt-1">
                {analytics.upcomingDays.map((u) => (
                  <div
                    key={u.dateStr}
                    title={`${u.fullLabel}: ${u.count} tugas`}
                    className={`rounded-lg border p-1.5 text-center tabular-nums ${
                      u.isHeavy
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        : u.count > 0
                        ? 'border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/60 dark:bg-indigo-950/25 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 text-slate-400'
                    }`}
                  >
                    <div className="text-[9px] font-semibold truncate">{u.shortLabel}</div>
                    <div className="text-xs font-extrabold">{u.count}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === 'archive' ? (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-600 dark:text-slate-300">
              <strong>Pengarsipan Otomatis:</strong>{' '}
              {autoArchiveDays > 0
                ? `Riwayat lebih dari ${autoArchiveDays} hari dipindahkan otomatis ke Arsip.`
                : 'Nonaktif (semua riwayat tetap di Riwayat Selesai).'}
            </div>
            {onRunAutoArchiveNow && (
              <button
                type="button"
                onClick={onRunAutoArchiveNow}
                className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold hover:bg-indigo-100 cursor-pointer"
              >
                Jalankan Arsip Sekarang
              </button>
            )}
          </div>

          {filteredArchivedHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              {archivedHistory.length === 0
                ? 'Belum ada riwayat tugas di arsip.'
                : 'Tidak ada data arsip yang cocok dengan filter.'}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredArchivedHistory.map((h) => (
                <div
                  key={h.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDetail({ item: h, isArchived: true })}
                    className="min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 break-words sm:truncate">
                      {h.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {h.category || 'Umum'}
                      {h.subcategory ? ` / ${h.subcategory}` : ''} · Selesai{' '}
                      {formatShortDateTime(h.completedAt)}
                    </div>
                  </button>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 w-full sm:w-auto pt-2 sm:pt-0 border-t border-slate-100 dark:border-slate-800 sm:border-t-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDetail({ item: h, isArchived: true })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 cursor-pointer min-h-[34px]"
                    >
                      <Eye className="w-3 h-3" />
                      Detail
                    </button>
                    {onUnarchiveItem && (
                      <button
                        type="button"
                        onClick={() => onUnarchiveItem(h.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[34px]"
                      >
                        Kembalikan ke Riwayat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDuplicateFromHistory(h)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer min-h-[34px]"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Ulang
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Mobile Log Cards (< md) */}
          <div className="md:hidden space-y-2">
            {pagedLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-8 text-center text-xs text-slate-500">
                Belum ada log aktivitas.
              </div>
            ) : (
              pagedLogs.map((l) => (
                <div
                  key={`ml_${l.id}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                      {l.action}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {formatShortDateTime(l.timestamp)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300">{l.description}</div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto shadow-xs">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 px-3 text-left">Timestamp</th>
                  <th className="py-2.5 px-3 text-left">Jenis Aksi</th>
                  <th className="py-2.5 px-3 text-left">Deskripsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      Belum ada log aktivitas.
                    </td>
                  </tr>
                ) : (
                  pagedLogs.map((l) => (
                    <tr
                      key={l.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-500 dark:text-slate-400">
                        {new Date(l.timestamp).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                        {l.action}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                        {l.description}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {filteredLogs.length > 0 && (
            <PaginationFooter
              page={safeLogPage}
              totalPages={totalLogPages}
              totalItems={filteredLogs.length}
              pageSize={pageSize}
              onPageChange={setPageLogs}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPageLogs(1);
              }}
            />
          )}
        </div>
      )}

      {/* Detail Modal for Completed / Archived History Item */}
      {selectedDetail && (() => {
        const { item: detail, isArchived } = selectedDetail;
        const prio = getPriorityMeta(detail.priority);
        const catColor = getCategoryColor(categories, detail.category || 'Umum');
        const subs = detail.subtasksSnapshot || [];
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
            onClick={() => setSelectedDetail(null)}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold ${
                        !detail.dueDate
                          ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          : detail.wasOnTime
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {!detail.dueDate
                        ? 'Tanpa Deadline'
                        : detail.wasOnTime
                        ? 'Selesai Tepat Waktu'
                        : 'Terlambat Selesai'}
                    </span>
                    <span className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold ${prio.badgeClass}`}>
                      {prio.label}
                    </span>
                    {isArchived && (
                      <span className="px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                        Arsip
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white break-words">
                    {detail.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  aria-label="Tutup detail"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                      Kategori &amp; Subkategori
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: catColor }}
                      />
                      <span>
                        {detail.category || 'Umum'}
                        {detail.subcategory ? ` / ${detail.subcategory}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                      Waktu Selesai
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {new Date(detail.completedAt).toLocaleString('id-ID')}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                      Deadline Asal
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {detail.dueDate
                        ? formatDisplayDate(detail.dueDate, detail.dueTime)
                        : 'Tanpa Deadline'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                    <div className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 uppercase">
                      Pengulangan / Siklus
                    </div>
                    <div className="mt-1 font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {detail.dueDate
                        ? `${getRecurrenceLabel(
                            detail.recurrence,
                            detail.customIntervalValue || 1,
                            detail.customIntervalUnit
                          )} (Siklus #${detail.cycleCount || 1})`
                        : 'Sekali Saja'}
                    </div>
                  </div>
                </div>

                {(detail.tags || []).length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      Hashtag
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(detail.tags || []).map((tg) => (
                        <span
                          key={tg}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                        >
                          <Hash className="w-3 h-3" />
                          {tg}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      Rincian Subtask
                    </span>
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                      {detail.subtasksSummary || `${subs.filter((s) => s.done).length}/${subs.length}`}
                    </span>
                  </div>
                  {subs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-3 text-center text-slate-400">
                      Tidak ada subtask pada tugas ini.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                      {subs.map((s) => (
                        <div
                          key={s.id}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span
                            className={
                              s.done
                                ? 'text-slate-700 dark:text-slate-200 font-medium'
                                : 'text-rose-600 dark:text-rose-400 font-semibold'
                            }
                          >
                            {s.done ? '✓' : '✗'} {s.title}
                          </span>
                          {s.done && s.completedAt ? (
                            <span className="text-[10.5px] text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                              {formatShortDateTime(s.completedAt)}
                            </span>
                          ) : !s.done ? (
                            <span className="text-[10.5px] text-rose-500 shrink-0">Belum selesai</span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-end gap-2">
                {isArchived && onUnarchiveItem && (
                  <button
                    type="button"
                    onClick={() => {
                      onUnarchiveItem(detail.id);
                      setSelectedDetail(null);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Kembalikan ke Riwayat
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onDuplicateFromHistory(detail);
                    setSelectedDetail(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Buat Ulang Tugas
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

interface PaginationFooterProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  allowShowAll?: boolean;
  onPageChange: (p: number) => void;
  onPageSizeChange: (sz: number) => void;
}

export const PaginationFooter: React.FC<PaginationFooterProps> = ({
  page,
  totalPages,
  totalItems,
  pageSize,
  allowShowAll = false,
  onPageChange,
  onPageSizeChange,
}) => {
  const isShowAll = allowShowAll && pageSize === 0;
  const start = totalItems === 0 ? 0 : isShowAll ? 1 : (page - 1) * pageSize + 1;
  const end = isShowAll ? totalItems : Math.min(totalItems, page * pageSize);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
      <div className="text-slate-600 dark:text-slate-400 font-medium tabular-nums">
        Menampilkan <strong>{start}–{end}</strong> dari <strong>{totalItems}</strong> data
      </div>
      <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap w-full sm:w-auto">
        <label className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
          <span>Baris:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-base sm:text-xs text-slate-800 dark:text-slate-200 min-h-[34px]"
          >
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
            {allowShowAll && <option value={0}>Semua</option>}
          </select>
        </label>
        {!isShowAll && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer text-slate-700 dark:text-slate-200 min-h-[34px]"
            >
              Prev
            </button>
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums px-1">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer text-slate-700 dark:text-slate-200 min-h-[34px]"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
