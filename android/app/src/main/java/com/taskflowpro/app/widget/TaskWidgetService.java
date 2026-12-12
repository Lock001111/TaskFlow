package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import com.taskflowpro.app.R;
import java.util.ArrayList;
import java.util.List;

public class TaskWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new TaskRemoteViewsFactory(getApplicationContext(), intent);
    }

    private static class TaskRemoteViewsFactory implements RemoteViewsFactory {
        private final Context context;
        private final int appWidgetId;
        private List<WidgetTaskRow> items = new ArrayList<>();

        TaskRemoteViewsFactory(Context context, Intent intent) {
            this.context = context;
            this.appWidgetId = intent.getIntExtra(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
        }

        @Override
        public void onCreate() {
            items = WidgetPrefs.getTasksForWidget(context, appWidgetId);
        }

        @Override
        public void onDataSetChanged() {
            items = WidgetPrefs.getTasksForWidget(context, appWidgetId);
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) {
                return null;
            }
            WidgetTaskRow row = items.get(position);
            boolean isDark = WidgetPrefs.THEME_DARK.equals(WidgetPrefs.getThemeMode(context, appWidgetId));
            boolean isCompact = WidgetPrefs.isCompactRows(context, appWidgetId);

            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_task_item);
            rv.setInt(
                R.id.widget_item_root,
                "setBackgroundResource",
                isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
            );
            rv.setImageViewResource(R.id.widget_item_dot, WidgetPrefs.getPriorityDotRes(row));
            rv.setTextViewText(R.id.widget_item_title, row.title);
            rv.setInt(R.id.widget_item_title, "setMaxLines", isCompact ? 1 : 2);
            rv.setTextColor(
                R.id.widget_item_title,
                Color.parseColor(isDark ? "#F1F5F9" : "#0F172A")
            );
            rv.setTextViewText(R.id.widget_item_meta, row.formatMeta());
            rv.setTextColor(
                R.id.widget_item_meta,
                Color.parseColor(row.isOverdue ? (isDark ? "#FB7185" : "#E11D48") : (isDark ? "#94A3B8" : "#64748B"))
            );

            Intent fillIntent = new Intent();
            fillIntent.setData(Uri.parse("taskflowpro://open?view=tasks&taskId=" + Uri.encode(row.id)));
            rv.setOnClickFillInIntent(R.id.widget_item_root, fillIntent);
            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
