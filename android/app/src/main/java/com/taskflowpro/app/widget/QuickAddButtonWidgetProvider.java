package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import com.taskflowpro.app.R;
import java.util.concurrent.atomic.AtomicBoolean;

public class QuickAddButtonWidgetProvider extends AppWidgetProvider {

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
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        Bundle newOptions
    ) {
        updateAppWidget(context, appWidgetManager, appWidgetId);
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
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
        Bundle options = manager.getAppWidgetOptions(appWidgetId);
        int minWidth = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) : 0;

        boolean isCompact1x1 = minWidth > 0 && minWidth < 90;
        boolean showPlusBadge = minWidth >= 175;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add_button);
        views.setInt(
            R.id.widget_qab_root,
            "setBackgroundResource",
            isDark ? R.drawable.widget_btn_standalone_dark : R.drawable.widget_btn_standalone_light
        );
        views.setViewVisibility(R.id.widget_qab_icon, View.VISIBLE);
        views.setViewVisibility(R.id.widget_qab_text_wrap, isCompact1x1 ? View.GONE : View.VISIBLE);
        views.setViewVisibility(R.id.widget_qab_plus_badge, (!isCompact1x1 && showPlusBadge) ? View.VISIBLE : View.GONE);
        views.setTextColor(
            R.id.widget_qab_sublabel,
            Color.parseColor(isDark ? "#C7D2FE" : "#DBEAFE")
        );
        views.setOnClickPendingIntent(
            R.id.widget_qab_root,
            WidgetPrefs.createQuickAddPendingIntent(context, 78000 + appWidgetId, appWidgetId)
        );
        manager.updateAppWidget(appWidgetId, views);
    }
}
