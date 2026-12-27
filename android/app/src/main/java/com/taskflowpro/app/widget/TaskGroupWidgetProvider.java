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

public class TaskGroupWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH_WIDGET = "com.taskflowpro.app.widget.ACTION_GROUP_REFRESH_WIDGET";
    public static final String ACTION_WIDGET_ITEM_CLICK = "com.taskflowpro.app.widget.ACTION_GROUP_ITEM_CLICK";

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
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widget_group_list_view);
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
        boolean isDark = WidgetPrefs.isDarkThemeActive(context, appWidgetId);
        boolean showQuickAdd = WidgetPrefs.isShowQuickAdd(context, appWidgetId);
        List<WidgetTaskRow> rows = WidgetPrefs.getTasksForGroupWidget(context, appWidgetId);
        String groupLabel = WidgetPrefs.getGroupSelectionLabel(context, appWidgetId);

        int overdueInGroup = 0;
        int overdueDlInGroup = 0;
        int overdueRemInGroup = 0;
        for (WidgetTaskRow row : rows) {
            if (row.isOverdue) {
                overdueInGroup++;
                if (row.hasReminder && !row.hasDeadline) overdueRemInGroup++;
                else overdueDlInGroup++;
            }
        }

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_task_group);
        views.setInt(
            R.id.widget_group_root,
            "setBackgroundResource",
            isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light
        );

        views.setInt(
            R.id.widget_group_dropdown,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setTextViewText(R.id.widget_group_selected_label, groupLabel);
        views.setTextColor(
            R.id.widget_group_selected_label,
            Color.parseColor(isDark ? "#F8FAFC" : "#0F172A")
        );

        String subtitle = rows.size() + " Tugas";
        if (overdueInGroup > 0) {
            String bd = WidgetSnapshotData.formatBreakdown(overdueDlInGroup, overdueRemInGroup);
            subtitle += " · " + overdueInGroup + " Terlambat/Terlewat" + (bd.isEmpty() ? "" : " (" + bd + ")");
        }
        views.setTextViewText(R.id.widget_group_subtitle, subtitle);
        views.setTextColor(R.id.widget_group_subtitle, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        views.setTextColor(R.id.widget_group_empty_view, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        String syncStatus = WidgetPrefs.getLastSyncStatus(context);
        views.setTextViewText(R.id.widget_group_last_sync, WidgetPrefs.formatLastSyncLabel(context));
        views.setTextColor(
            R.id.widget_group_last_sync,
            Color.parseColor(
                WidgetPrefs.SYNC_STATUS_AUTH_EXPIRED.equals(syncStatus)
                    ? (isDark ? "#FBBF24" : "#B45309")
                    : (isDark ? "#64748B" : "#94A3B8")
            )
        );

        views.setInt(
            R.id.widget_group_dropdown_arrow,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        views.setInt(
            R.id.widget_group_btn_refresh,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_group_btn_refresh,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        views.setInt(
            R.id.widget_group_btn_config,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_group_btn_config,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        views.setOnClickPendingIntent(
            R.id.widget_group_open_app,
            WidgetPrefs.createLaunchPendingIntent(
                context,
                88000 + appWidgetId,
                "taskflowpro://open?view=tasks"
            )
        );

        views.setOnClickPendingIntent(
            R.id.widget_group_dropdown,
            WidgetPrefs.createGroupPickerPendingIntent(context, appWidgetId)
        );

        Intent refreshIntent = new Intent(context, TaskGroupWidgetProvider.class);
        refreshIntent.setAction(ACTION_REFRESH_WIDGET);
        refreshIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        refreshIntent.setData(Uri.parse("taskflowwidget://refresh/group/" + appWidgetId));
        PendingIntent refreshPending = PendingIntent.getBroadcast(
            context,
            87000 + appWidgetId,
            refreshIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_group_btn_refresh, refreshPending);

        views.setOnClickPendingIntent(
            R.id.widget_group_btn_config,
            WidgetPrefs.createConfigPendingIntent(context, appWidgetId)
        );

        views.setViewVisibility(R.id.widget_group_btn_quick_add, showQuickAdd ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(
            R.id.widget_group_btn_quick_add,
            WidgetPrefs.createQuickAddPendingIntent(context, 89000 + appWidgetId, appWidgetId)
        );

        Intent serviceIntent = new Intent(context, TaskWidgetService.class);
        serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        serviceIntent.putExtra(TaskWidgetService.EXTRA_IS_GROUP_WIDGET, true);
        serviceIntent.setData(Uri.parse("taskflowwidget://group/" + appWidgetId + "?" + serviceIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_group_list_view, serviceIntent);
        views.setEmptyView(R.id.widget_group_list_view, R.id.widget_group_empty_view);

        Intent clickTemplateIntent = new Intent(context, TaskGroupWidgetProvider.class);
        clickTemplateIntent.setAction(ACTION_WIDGET_ITEM_CLICK);
        clickTemplateIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        clickTemplateIntent.setData(Uri.parse("taskflowwidget://itemclick/group/" + appWidgetId));
        int templateFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            templateFlags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent clickTemplatePending = PendingIntent.getBroadcast(
            context,
            90000 + appWidgetId,
            clickTemplateIntent,
            templateFlags
        );
        views.setPendingIntentTemplate(R.id.widget_group_list_view, clickTemplatePending);

        manager.updateAppWidget(appWidgetId, views);
    }
}
