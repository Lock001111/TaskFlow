package com.taskflowpro.app.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import com.taskflowpro.app.MainActivity;
import com.taskflowpro.app.R;
import java.util.ArrayList;
import java.util.List;

public final class WidgetPrefs {
    private static final String PREFS_NAME = "TaskFlowWidgetPrefs";
    private static final String CAPACITOR_PREFS = "CapacitorStorage";
    private static final String SNAPSHOT_KEY = "snapshot_json";
    private static final String CAPACITOR_SNAPSHOT_KEY = "TaskFlowPro_WidgetSnapshot_v1";

    public static final String FILTER_FOCUS = "focus";
    public static final String FILTER_ALL = "all";
    public static final String FILTER_OVERDUE = "overdue";

    public static final String THEME_LIGHT = "light";
    public static final String THEME_DARK = "dark";

    private WidgetPrefs() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveSnapshotJson(Context context, String json) {
        if (context == null) return;
        SharedPreferences.Editor editor = prefs(context).edit();
        if (json == null || json.trim().isEmpty()) {
            editor.remove(SNAPSHOT_KEY);
        } else {
            editor.putString(SNAPSHOT_KEY, json);
        }
        editor.apply();
        broadcastUpdateAllWidgets(context);
    }

    public static WidgetSnapshotData loadSnapshot(Context context) {
        if (context == null) return WidgetSnapshotData.empty();
        String json = prefs(context).getString(SNAPSHOT_KEY, null);
        if (json == null || json.trim().isEmpty()) {
            SharedPreferences capPrefs = context.getSharedPreferences(CAPACITOR_PREFS, Context.MODE_PRIVATE);
            json = capPrefs.getString(CAPACITOR_SNAPSHOT_KEY, null);
        }
        return WidgetSnapshotData.parse(json);
    }

    public static void saveWidgetOptions(
        Context context,
        int appWidgetId,
        String filterMode,
        String themeMode,
        boolean showQuickAdd,
        boolean compactRows
    ) {
        prefs(context)
            .edit()
            .putString("filter_" + appWidgetId, filterMode != null ? filterMode : FILTER_FOCUS)
            .putString("theme_" + appWidgetId, THEME_DARK.equals(themeMode) ? THEME_DARK : THEME_LIGHT)
            .putBoolean("quick_add_" + appWidgetId, showQuickAdd)
            .putBoolean("compact_rows_" + appWidgetId, compactRows)
            .apply();
    }

    public static String getFilterMode(Context context, int appWidgetId) {
        return prefs(context).getString("filter_" + appWidgetId, FILTER_FOCUS);
    }

    public static String getThemeMode(Context context, int appWidgetId) {
        return prefs(context).getString("theme_" + appWidgetId, THEME_LIGHT);
    }

    public static boolean isShowQuickAdd(Context context, int appWidgetId) {
        return prefs(context).getBoolean("quick_add_" + appWidgetId, true);
    }

    public static boolean isCompactRows(Context context, int appWidgetId) {
        return prefs(context).getBoolean("compact_rows_" + appWidgetId, true);
    }

    public static void deleteWidgetPrefs(Context context, int appWidgetId) {
        prefs(context)
            .edit()
            .remove("filter_" + appWidgetId)
            .remove("theme_" + appWidgetId)
            .remove("quick_add_" + appWidgetId)
            .remove("compact_rows_" + appWidgetId)
            .apply();
    }

    public static List<WidgetTaskRow> getTasksForWidget(Context context, int appWidgetId) {
        WidgetSnapshotData data = loadSnapshot(context);
        String filterMode = getFilterMode(context, appWidgetId);
        if (FILTER_ALL.equals(filterMode)) {
            return data.activeTasks;
        }
        if (FILTER_OVERDUE.equals(filterMode)) {
            List<WidgetTaskRow> source = !data.activeTasks.isEmpty() ? data.activeTasks : data.topTasks;
            List<WidgetTaskRow> urgent = new ArrayList<>();
            for (WidgetTaskRow row : source) {
                if (row.isOverdue || "critical".equals(row.priority)) {
                    urgent.add(row);
                }
            }
            return urgent;
        }
        return data.topTasks;
    }

    public static String getFilterLabel(String filterMode) {
        if (FILTER_ALL.equals(filterMode)) return "Semua Aktif";
        if (FILTER_OVERDUE.equals(filterMode)) return "Terlambat & Kritis";
        return "Fokus Hari Ini";
    }

    public static int getPriorityDotRes(WidgetTaskRow row) {
        if (row.isOverdue || "critical".equals(row.priority)) {
            return R.drawable.widget_dot_critical;
        }
        if ("high".equals(row.priority)) {
            return R.drawable.widget_dot_high;
        }
        if ("low".equals(row.priority)) {
            return R.drawable.widget_dot_low;
        }
        return R.drawable.widget_dot_medium;
    }

    public static PendingIntent createLaunchPendingIntent(Context context, int requestCode, String deepLinkUri) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUri), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static PendingIntent createConfigPendingIntent(Context context, int appWidgetId) {
        Intent intent = new Intent(context, WidgetConfigActivity.class);
        intent.setAction(AppWidgetManager.ACTION_APPWIDGET_CONFIGURE);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        intent.setData(Uri.parse("taskflowwidget://config/" + appWidgetId));
        return PendingIntent.getActivity(
            context,
            80000 + appWidgetId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static void broadcastUpdateAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        int[] listIds = manager.getAppWidgetIds(new ComponentName(context, TaskListWidgetProvider.class));
        if (listIds != null && listIds.length > 0) {
            for (int id : listIds) {
                TaskListWidgetProvider.updateAppWidget(context, manager, id);
            }
            manager.notifyAppWidgetViewDataChanged(listIds, R.id.widget_list_view);
        }

        int[] compactIds = manager.getAppWidgetIds(new ComponentName(context, TaskCompactWidgetProvider.class));
        if (compactIds != null && compactIds.length > 0) {
            for (int id : compactIds) {
                TaskCompactWidgetProvider.updateAppWidget(context, manager, id);
            }
        }

        int[] qaIds = manager.getAppWidgetIds(new ComponentName(context, QuickAddWidgetProvider.class));
        if (qaIds != null && qaIds.length > 0) {
            for (int id : qaIds) {
                QuickAddWidgetProvider.updateAppWidget(context, manager, id);
            }
        }
    }
}
