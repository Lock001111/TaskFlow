package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import com.taskflowpro.app.R;
import java.util.List;

public class TaskCompactWidgetProvider extends AppWidgetProvider {

    private static final int[] ROW_IDS = {
        R.id.widget_compact_row_1,
        R.id.widget_compact_row_2,
        R.id.widget_compact_row_3,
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
            badge = snapshot.overdueCount + " Terlambat · " + badge;
        }
        views.setTextViewText(R.id.widget_compact_badge, badge);
        views.setTextColor(R.id.widget_compact_badge, Color.parseColor(isDark ? "#94A3B8" : "#64748B"));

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
            } else {
                views.setViewVisibility(ROW_IDS[i], View.GONE);
            }
        }

        manager.updateAppWidget(appWidgetId, views);
    }
}
