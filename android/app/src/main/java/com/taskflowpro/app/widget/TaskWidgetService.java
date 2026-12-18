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
    public static final String EXTRA_IS_GROUP_WIDGET = "is_group_widget";
    public static final String EXTRA_ITEM_ACTION = "widget_item_action";
    public static final String ITEM_ACTION_OPEN = "open";
    public static final String ITEM_ACTION_COMPLETE = "complete";
    public static final String EXTRA_TASK_ID = "widget_task_id";
    public static final String EXTRA_DEEP_LINK = "widget_deep_link";

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new TaskRemoteViewsFactory(getApplicationContext(), intent);
    }

    private static class TaskRemoteViewsFactory implements RemoteViewsFactory {
        private static final int TYPE_HEADER = 0;
        private static final int TYPE_TASK = 1;

        private final Context context;
        private final int appWidgetId;
        private final boolean isGroupWidget;
        private WidgetSnapshotData snapshot = WidgetSnapshotData.empty();
        private List<WidgetDisplayItem> items = new ArrayList<>();

        TaskRemoteViewsFactory(Context context, Intent intent) {
            this.context = context;
            this.appWidgetId = intent.getIntExtra(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
            this.isGroupWidget = intent.getBooleanExtra(EXTRA_IS_GROUP_WIDGET, false);
        }

        private void reload() {
            snapshot = WidgetPrefs.loadSnapshot(context);
            items = WidgetPrefs.getDisplayItemsForWidget(context, appWidgetId, isGroupWidget);
        }

        @Override
        public void onCreate() {
            reload();
        }

        @Override
        public void onDataSetChanged() {
            reload();
            WidgetCloudSyncHelper.syncAndPullAsync(context, false);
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
            WidgetDisplayItem item = items.get(position);
            boolean isDark = WidgetPrefs.isDarkThemeActive(context, appWidgetId);

            if (item.isHeader) {
                RemoteViews headerRv = new RemoteViews(context.getPackageName(), R.layout.widget_group_header);
                headerRv.setTextViewText(R.id.widget_group_header_title, item.headerTitle);
                headerRv.setTextColor(
                    R.id.widget_group_header_title,
                    Color.parseColor(isDark ? "#818CF8" : "#4F46E5")
                );
                headerRv.setTextViewText(R.id.widget_group_header_count, String.valueOf(item.headerCount));
                headerRv.setTextColor(
                    R.id.widget_group_header_count,
                    Color.parseColor(isDark ? "#94A3B8" : "#64748B")
                );
                return headerRv;
            }

            WidgetTaskRow row = item.task;
            boolean isCompact = WidgetPrefs.isCompactRows(context, appWidgetId);

            RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_task_item);
            rv.setInt(
                R.id.widget_item_root,
                "setBackgroundResource",
                isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
            );
            rv.setInt(
                R.id.widget_item_check,
                "setColorFilter",
                Color.parseColor(isDark ? "#818CF8" : "#4F46E5")
            );
            rv.setImageViewResource(R.id.widget_item_dot, R.drawable.widget_dot_color);
            rv.setInt(
                R.id.widget_item_dot,
                "setColorFilter",
                WidgetPrefs.resolveCategoryColorInt(snapshot, row)
            );
            rv.setTextViewText(
                R.id.widget_item_title,
                isCompact ? row.formatTitleWithDescription(isDark) : row.title
            );
            rv.setInt(R.id.widget_item_title, "setMaxLines", isCompact ? 1 : 2);
            rv.setTextColor(
                R.id.widget_item_title,
                Color.parseColor(isDark ? "#F1F5F9" : "#0F172A")
            );
            rv.setTextViewText(R.id.widget_item_meta, row.formatMeta());
            rv.setTextColor(
                R.id.widget_item_meta,
                Color.parseColor(
                    row.isOverdue
                        ? (isDark ? "#FB7185" : "#E11D48")
                        : (isDark ? "#94A3B8" : "#64748B")
                )
            );

            Intent openFill = new Intent();
            openFill.putExtra(EXTRA_ITEM_ACTION, ITEM_ACTION_OPEN);
            openFill.putExtra(
                EXTRA_DEEP_LINK,
                "taskflowpro://open?view=tasks&taskId=" + Uri.encode(row.id) + "&fromWidget=1"
            );
            rv.setOnClickFillInIntent(R.id.widget_item_root, openFill);

            Intent checkFill = new Intent();
            checkFill.putExtra(EXTRA_ITEM_ACTION, ITEM_ACTION_COMPLETE);
            checkFill.putExtra(EXTRA_TASK_ID, row.id);
            rv.setOnClickFillInIntent(R.id.widget_item_check, checkFill);
            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 2;
        }

        public int getItemViewType(int position) {
            if (position >= 0 && position < items.size() && items.get(position).isHeader) {
                return TYPE_HEADER;
            }
            return TYPE_TASK;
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
