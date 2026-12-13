package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.widget.RemoteViews;
import com.taskflowpro.app.R;

public class QuickAddWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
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
            subtitle = snapshot.overdueCount + " Terlambat · " + snapshot.todayActiveCount + " Hari Ini";
        }
        views.setTextViewText(R.id.widget_qa_subtitle, subtitle);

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
            WidgetPrefs.createLaunchPendingIntent(
                context,
                75000 + appWidgetId,
                "taskflowpro://open?action=quick-add&fromWidget=1"
            )
        );

        manager.updateAppWidget(appWidgetId, views);
    }
}
