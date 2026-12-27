package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.widget.RemoteViews;
import com.taskflowpro.app.R;
import java.util.concurrent.atomic.AtomicBoolean;

public class QuickAddWidgetProvider extends AppWidgetProvider {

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

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add);
        views.setInt(
            R.id.widget_qa_root,
            "setBackgroundResource",
            isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light
        );

        views.setTextColor(R.id.widget_qa_title, Color.parseColor(isDark ? "#F8FAFC" : "#0F172A"));
        views.setTextColor(R.id.widget_qa_subtitle, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        views.setInt(
            R.id.widget_qa_btn_config,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_qa_btn_config,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        String subtitle = snapshot.todayActiveCount + " Hari Ini · " + snapshot.activeCount + " Aktif";
        if (snapshot.overdueCount > 0) {
            subtitle = snapshot.formatOverdueBadgeText() + " · " + snapshot.todayActiveCount + " Hari Ini";
        }
        views.setTextViewText(R.id.widget_qa_subtitle, subtitle);
        String syncStatus = WidgetPrefs.getLastSyncStatus(context);
        views.setTextViewText(R.id.widget_qa_last_sync, WidgetPrefs.formatLastSyncLabel(context));
        views.setTextColor(
            R.id.widget_qa_last_sync,
            Color.parseColor(
                WidgetPrefs.SYNC_STATUS_AUTH_EXPIRED.equals(syncStatus)
                    ? (isDark ? "#FBBF24" : "#B45309")
                    : (isDark ? "#64748B" : "#94A3B8")
            )
        );

        String targetView = WidgetPrefs.FILTER_ALL.equals(filterMode) ? "tasks" : "myday";
        views.setOnClickPendingIntent(
            R.id.widget_qa_open_app,
            WidgetPrefs.createLaunchPendingIntent(
                context,
                70000 + appWidgetId,
                "taskflowpro://open?view=" + targetView
            )
        );
        views.setOnClickPendingIntent(
            R.id.widget_qa_btn_config,
            WidgetPrefs.createConfigPendingIntent(context, appWidgetId)
        );
        views.setOnClickPendingIntent(
            R.id.widget_qa_btn_add,
            WidgetPrefs.createQuickAddPendingIntent(context, 75000 + appWidgetId, appWidgetId)
        );

        manager.updateAppWidget(appWidgetId, views);
    }
}
