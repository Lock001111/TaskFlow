package com.taskflowpro.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.Toast;
import com.taskflowpro.app.R;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

public class TaskCompactWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH_WIDGET = "com.taskflowpro.app.widget.ACTION_COMPACT_REFRESH_WIDGET";
    public static final String ACTION_COMPACT_COMPLETE = "com.taskflowpro.app.widget.ACTION_COMPACT_COMPLETE";

    private static final int[] ROW_IDS = {
        R.id.widget_compact_row_1,
        R.id.widget_compact_row_2,
        R.id.widget_compact_row_3,
    };
    private static final int[] CHECK_IDS = {
        R.id.widget_compact_check_1,
        R.id.widget_compact_check_2,
        R.id.widget_compact_check_3,
    };
    private static final int[] DOT_IDS = {
        R.id.widget_compact_dot_1,
        R.id.widget_compact_dot_2,
        R.id.widget_compact_dot_3,
    };
    private static final int[] TITLE_IDS = {
        R.id.widget_compact_title_1,
        R.id.widget_compact_title_2,
        R.id.widget_compact_title_3,
    };
    private static final int[] META_IDS = {
        R.id.widget_compact_meta_1,
        R.id.widget_compact_meta_2,
        R.id.widget_compact_meta_3,
    };

    private void runSyncWithGoAsync(Context context, boolean forcePull, boolean showToast) {
        final PendingResult pendingResult = goAsync();
        if (pendingResult == null) {
            WidgetCloudSyncHelper.syncAndPullAsync(context, forcePull, showToast);
            return;
        }
        final AtomicBoolean finished = new AtomicBoolean(false);
        final Runnable finishOnce = () -> {
            if (finished.compareAndSet(false, true)) {
                try {
                    pendingResult.finish();
                } catch (Exception ignored) {}
            }
        };
        new Handler(Looper.getMainLooper()).postDelayed(finishOnce, 8500L);
        WidgetCloudSyncHelper.syncAndPullAsync(context, forcePull, showToast, finishOnce);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (ACTION_REFRESH_WIDGET.equals(action)) {
            runSyncWithGoAsync(context, true, true);
        } else if (ACTION_COMPACT_COMPLETE.equals(action)) {
            String taskId = intent.getStringExtra(TaskWidgetService.EXTRA_TASK_ID);
            if (taskId != null && !taskId.trim().isEmpty()) {
                WidgetPrefs.completeTaskLocally(context, taskId);
                Toast.makeText(context, "Tugas selesai", Toast.LENGTH_SHORT).show();
                runSyncWithGoAsync(context, false, false);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        runSyncWithGoAsync(context, false, false);
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
        super.onUpdate(context, appWidgetManager, appWidgetIds);
    }

    @Override
    public void onDeleted(Context context, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            WidgetPrefs.deleteWidgetPrefs(context, appWidgetId);
        }
        super.onDeleted(context, appWidgetIds);
    }

    public static void updateAppWidget(Context context, AppWidgetManager manager, int appWidgetId) {
        WidgetSnapshotData snapshot = WidgetPrefs.loadSnapshot(context);
        String filterMode = WidgetPrefs.getFilterMode(context, appWidgetId);
        boolean isDark = WidgetPrefs.isDarkThemeActive(context, appWidgetId);
        boolean showQuickAdd = WidgetPrefs.isShowQuickAdd(context, appWidgetId);
        List<WidgetTaskRow> rows = WidgetPrefs.getTasksForWidget(context, appWidgetId);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_task_compact);
        views.setInt(
            R.id.widget_compact_root,
            "setBackgroundResource",
            isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light
        );

        views.setTextViewText(R.id.widget_compact_title, WidgetPrefs.getFilterLabel(filterMode));
        views.setTextColor(R.id.widget_compact_title, Color.parseColor(isDark ? "#F8FAFC" : "#0F172A"));

        String badge = snapshot.todayActiveCount + " Hari Ini · " + snapshot.activeCount + " Aktif";
        if (snapshot.overdueCount > 0) {
            badge = snapshot.formatOverdueBadgeText() + " · " + badge;
        }
        views.setTextViewText(R.id.widget_compact_badge, badge);
        views.setTextColor(R.id.widget_compact_badge, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        String syncStatus = WidgetPrefs.getLastSyncStatus(context);
        views.setTextViewText(R.id.widget_compact_last_sync, WidgetPrefs.formatLastSyncLabel(context));
        views.setTextColor(
            R.id.widget_compact_last_sync,
            Color.parseColor(
                WidgetPrefs.SYNC_STATUS_AUTH_EXPIRED.equals(syncStatus)
                    ? (isDark ? "#FBBF24" : "#B45309")
                    : (isDark ? "#64748B" : "#94A3B8")
            )
        );

        views.setInt(
            R.id.widget_compact_btn_refresh,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_compact_btn_refresh,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        views.setInt(
            R.id.widget_compact_btn_config,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_compact_btn_config,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        String targetView = WidgetPrefs.FILTER_ALL.equals(filterMode) ? "tasks" : "myday";
        views.setOnClickPendingIntent(
            R.id.widget_compact_header_open,
            WidgetPrefs.createLaunchPendingIntent(
                context,
                40000 + appWidgetId,
                "taskflowpro://open?view=" + targetView
            )
        );

        Intent refreshIntent = new Intent(context, TaskCompactWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH_WIDGET);
        refreshIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        refreshIntent.setData(Uri.parse("taskflowwidget://refresh/compact/" + appWidgetId));
        PendingIntent refreshPending = PendingIntent.getBroadcast(
            context,
            45000 + appWidgetId,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_compact_btn_refresh, refreshPending);

        views.setOnClickPendingIntent(
            R.id.widget_compact_btn_config,
            WidgetPrefs.createConfigPendingIntent(context, appWidgetId)
        );

        views.setViewVisibility(R.id.widget_compact_btn_quick_add, showQuickAdd ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(
            R.id.widget_compact_btn_quick_add,
            WidgetPrefs.createQuickAddPendingIntent(context, 50000 + appWidgetId, appWidgetId)
        );

        if (rows.isEmpty()) {
            views.setViewVisibility(R.id.widget_compact_empty, View.VISIBLE);
            views.setTextColor(R.id.widget_compact_empty, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        } else {
            views.setViewVisibility(R.id.widget_compact_empty, View.GONE);
        }

        for (int i = 0; i < 3; i++) {
            if (i < rows.size()) {
                WidgetTaskRow row = rows.get(i);
                views.setViewVisibility(ROW_IDS[i], View.VISIBLE);
                views.setInt(
                    ROW_IDS[i],
                    "setBackgroundResource",
                    isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
                );
                views.setInt(
                    CHECK_IDS[i],
                    "setColorFilter",
                    Color.parseColor(isDark ? "#818CF8" : "#4F46E5")
                );
                views.setImageViewResource(DOT_IDS[i], R.drawable.widget_dot_color);
                views.setInt(
                    DOT_IDS[i],
                    "setColorFilter",
                    WidgetPrefs.resolveCategoryColorInt(snapshot, row)
                );
                views.setTextViewText(TITLE_IDS[i], row.formatTitleWithDescription(isDark));
                views.setTextColor(TITLE_IDS[i], Color.parseColor(isDark ? "#F1F5F9" : "#0F172A"));
                views.setTextViewText(META_IDS[i], row.formatCompactMeta());
                views.setTextColor(
                    META_IDS[i],
                    Color.parseColor(
                        row.isOverdue
                            ? (isDark ? "#FB7185" : "#E11D48")
                            : (isDark ? "#94A3B8" : "#64748B")
                    )
                );
                views.setOnClickPendingIntent(
                    ROW_IDS[i],
                    WidgetPrefs.createLaunchPendingIntent(
                        context,
                        60000 + (appWidgetId * 10) + i,
                        "taskflowpro://open?view=tasks&taskId=" + Uri.encode(row.id) + "&fromWidget=1"
                    )
                );

                Intent checkIntent = new Intent(context, TaskCompactWidgetProvider.class);
                checkIntent.setAction(ACTION_COMPACT_COMPLETE);
                checkIntent.putExtra(TaskWidgetService.EXTRA_TASK_ID, row.id);
                checkIntent.setData(
                    Uri.parse("taskflowwidget://compactcomplete/" + appWidgetId + "/" + i + "/" + Uri.encode(row.id))
                );
                PendingIntent checkPending = PendingIntent.getBroadcast(
                    context,
                    65000 + (appWidgetId * 10) + i,
                    checkIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                views.setOnClickPendingIntent(CHECK_IDS[i], checkPending);
            } else {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        }

        manager.updateAppWidget(appWidgetId, views);
    }
}
