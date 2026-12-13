package com.taskflowpro.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;
import com.taskflowpro.app.MainActivity;
import com.taskflowpro.app.R;
import java.util.List;

public class TaskListWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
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
            R.id.widget_btn_config,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_btn_config,
            "setColorFilter",
            Color.parseColor(isDark ? "#CBD5E1" : "#475569")
        );

        boolean showFocusButton = WidgetPrefs.FILTER_ALL.equals(filterMode);
        views.setViewVisibility(R.id.widget_btn_focus_today, showFocusButton ? View.VISIBLE : View.GONE);
        views.setInt(
            R.id.widget_btn_focus_today,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
        );
        views.setInt(
            R.id.widget_btn_focus_today,
            "setColorFilter",
            Color.parseColor(isDark ? "#818CF8" : "#4F46E5")
        );
        views.setOnClickPendingIntent(
            R.id.widget_btn_focus_today,
            WidgetPrefs.createLaunchPendingIntent(
                context,
                15000 + appWidgetId,
                "taskflowpro://open?view=myday"
            )
        );

        String subtitle = WidgetPrefs.getFilterLabel(filterMode) + " · " + rows.size() + " Tugas";
        if (snapshot.overdueCount > 0) {
            subtitle += " · " + snapshot.overdueCount + " Terlambat";
        }
        views.setTextViewText(R.id.widget_subtitle, subtitle);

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
            WidgetPrefs.createLaunchPendingIntent(
                context,
                20000 + appWidgetId,
                "taskflowpro://open?action=quick-add&fromWidget=1"
            )
        );

        Intent serviceIntent = new Intent(context, TaskWidgetService.class);
        serviceIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        serviceIntent.putExtra(TaskWidgetService.EXTRA_IS_GROUP_WIDGET, false);
        serviceIntent.setData(Uri.parse(serviceIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_list_view, serviceIntent);
        views.setEmptyView(R.id.widget_list_view, R.id.widget_empty_view);

        Intent clickTemplateIntent = new Intent(Intent.ACTION_VIEW, null, context, MainActivity.class);
        clickTemplateIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP
        );
        int templateFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            templateFlags |= PendingIntent.FLAG_MUTABLE;
        }
        PendingIntent clickTemplatePending = PendingIntent.getActivity(
            context,
            30000 + appWidgetId,
            clickTemplateIntent,
            templateFlags
        );
        views.setPendingIntentTemplate(R.id.widget_list_view, clickTemplatePending);

        manager.updateAppWidget(appWidgetId, views);
    }
}
