package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import com.taskflowpro.app.R;

public class QuickAddButtonWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        WidgetCloudSyncHelper.syncAndPullAsync(context, false);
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
        boolean isDark = WidgetPrefs.isDarkThemeActive(context, appWidgetId);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add_button);
        views.setInt(
            R.id.widget_qab_root,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_standalone_dark : R.drawable.widget_btn_standalone_light
        );
        views.setOnClickPendingIntent(
            R.id.widget_qab_root,
            WidgetPrefs.createQuickAddPendingIntent(context, 78000 + appWidgetId, appWidgetId)
        );
        manager.updateAppWidget(appWidgetId, views);
    }
}
