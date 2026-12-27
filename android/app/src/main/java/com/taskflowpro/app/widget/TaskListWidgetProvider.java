package com.taskflowpro.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.Toast;
import com.taskflowpro.app.MainActivity;
import com.taskflowpro.app.R;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

public class TaskListWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_TOGGLE_FOCUS = "com.taskflowpro.app.widget.ACTION_TOGGLE_FOCUS";
    public static final String ACTION_REFRESH_WIDGET = "com.taskflowpro.app.widget.ACTION_REFRESH_WIDGET";
    public static final String ACTION_WIDGET_ITEM_CLICK = "com.taskflowpro.app.widget.ACTION_WIDGET_ITEM_CLICK";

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
        if (ACTION_TOGGLE_FOCUS.equals(action)) {
            int appWidgetId = intent.getIntExtra(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                String current = WidgetPrefs.getFilterMode(context, appWidgetId);
                String next = WidgetPrefs.FILTER_FOCUS.equals(current)
                    ? WidgetPrefs.FILTER_ALL
                    : WidgetPrefs.FILTER_FOCUS;
                WidgetPrefs.setFilterMode(context, appWidgetId, next);
                AppWidgetManager manager = AppWidgetManager.getInstance(context);
                if (manager != null) {
                    updateAppWidget(context, manager, appWidgetId);
                    manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_list_view);
                }
                runSyncWithGoAsync(context, false, false);
            }
        } else if (ACTION_REFRESH_WIDGET.equals(action)) {
            runSyncWithGoAsync(context, true, true);
        } else if (ACTION_WIDGET_ITEM_CLICK.equals(action)) {
            String itemAction = intent.getStringExtra(TaskWidgetService.EXTRA_ITEM_ACTION);
            if (TaskWidgetService.ITEM_ACTION_COMPLETE.equals(itemAction)) {
                String taskId = intent.getStringExtra(TaskWidgetService.EXTRA_TASK_ID);
                if (taskId != null && !taskId.trim().isEmpty()) {
                    WidgetPrefs.completeTaskLocally(context, taskId);
                    Toast.makeText(context, "Tugas selesai", Toast.LENGTH_SHORT).show();
                    runSyncWithGoAsync(context, false, false);
                }
            } else {
                String deepLink = intent.getStringExtra(TaskWidgetService.EXTRA_DEEP_LINK);
                if (deepLink == null || deepLink.trim().isEmpty()) {
                    deepLink = "taskflowpro://open?view=tasks";
                }
                Intent launchIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLink), context, MainActivity.class);
                launchIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP
                );
                context.startActivity(launchIntent);
            }
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        runSyncWithGoAsync(context, false, false);
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widget_list_view);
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

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_task_list);
        views.setInt(
            R.id.widget_root,
            "setBackgroundResource",
            isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light
        );

        views.setTextColor(R.id.widget_title, Color.parseColor(isDark ? "#F8FAFC" : "#0F172A"));
        views.setTextColor(R.id.widget_subtitle, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        views.setTextColor(R.id.widget_empty_view, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));

        views.setInt(
            R.id.widget_btn_refresh,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_btn_refresh,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        views.setInt(
            R.id.widget_btn_config,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_btn_config,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        boolean isFocusActive = WidgetPrefs.FILTER_FOCUS.equals(filterMode);
        views.setViewVisibility(R.id.widget_btn_focus_today, View.VISIBLE);
        views.setInt(
            R.id.widget_btn_focus_today,
            "setBackgroundResource",
            isFocusActive
                ? R.drawable.widget_btn_primary
                : (isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light)
        );
        views.setInt(
            R.id.widget_btn_focus_today,
            "setColorFilter",
            Color.parseColor(isFocusActive ? "#FFFFFF" : (isDark ? "#818CF8" : "#4F46E5"))
        );

        Intent toggleIntent = new Intent(context, TaskListWidgetProvider.class);
        toggleIntent.setAction(ACTION_TOGGLE_FOCUS);
        toggleIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        toggleIntent.setData(Uri.parse("taskflowwidget://togglefocus/" + appWidgetId));
        PendingIntent togglePending = PendingIntent.getBroadcast(
            context,
            15000 + appWidgetId,
            toggleIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_btn_focus_today, togglePending);

        Intent refreshIntent = new Intent(context, TaskListWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH_WIDGET);
        refreshIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        refreshIntent.setData(Uri.parse("taskflowwidget://refresh/list/" + appWidgetId));
        PendingIntent refreshPending = PendingIntent.getBroadcast(
            context,
            17000 + appWidgetId,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_btn_refresh, refreshPending);

        String subtitle = WidgetPrefs.getFilterLabel(filterMode) + " · " + rows.size() + " Tugas";
        if (snapshot.overdueCount > 0) {
            subtitle += " · " + snapshot.formatOverdueBadgeText();
        }
        views.setTextViewText(R.id.widget_subtitle, subtitle);
        String syncStatus = WidgetPrefs.getLastSyncStatus(context);
        views.setTextViewText(R.id.widget_last_sync, WidgetPrefs.formatLastSyncLabel(context));
        views.setTextColor(
            R.id.widget_last_sync,
            Color.parseColor(
                WidgetPrefs.SYNC_STATUS_AUTH_EXPIRED.equals(syncStatus)
                    ? (isDark ? "#FBBF24" : "#B45309")
                    : (isDark ? "#64748B" : "#94A3B8")
            )
        );

        String targetView = WidgetPrefs.FILTER_ALL.equals(filterMode) ? "tasks" : "myday";
        views.setOnClickPendingIntent(
            R.id.widget_header_open,
            WidgetPrefs.createLaunchPendingIntent(
                context,
                10000 + appWidgetId,
                "taskflowpro://open?view=" + targetView
            )
        );

        views.setOnClickPendingIntent(
            R.id.widget_btn_config,
            WidgetPrefs.createConfigPendingIntent(context, appWidgetId)
        );

        views.setViewVisibility(R.id.widget_btn_quick_add, showQuickAdd ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(
            R.id.widget_btn_quick_add,
            WidgetPrefs.createQuickAddPendingIntent(context, 20000 + appWidgetId, appWidgetId)
        );

        Intent serviceIntent = new Intent(context, TaskWidgetService.class);
        serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        serviceIntent.putExtra(TaskWidgetService.EXTRA_IS_GROUP_WIDGET, false);
        serviceIntent.setData(Uri.parse(serviceIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_list_view, serviceIntent);
        views.setEmptyView(R.id.widget_list_view, R.id.widget_empty_view);

        Intent clickTemplateIntent = new Intent(context, TaskListWidgetProvider.class);
        clickTemplateIntent.setAction(ACTION_WIDGET_ITEM_CLICK);
        clickTemplateIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        clickTemplateIntent.setData(Uri.parse("taskflowwidget://itemclick/list/" + appWidgetId));
        int templateFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            templateFlags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent clickTemplatePending = PendingIntent.getBroadcast(
            context,
            30000 + appWidgetId,
            clickTemplateIntent,
            templateFlags
        );
        views.setPendingIntentTemplate(R.id.widget_list_view, clickTemplatePending);

        manager.updateAppWidget(appWidgetId, views);
    }
}
