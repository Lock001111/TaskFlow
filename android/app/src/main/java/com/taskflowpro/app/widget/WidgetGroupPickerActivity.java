package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import com.taskflowpro.app.R;
import java.util.List;

public class WidgetGroupPickerActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Intent intent = getIntent();
        if (intent != null) {
            appWidgetId = intent.getIntExtra(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        setContentView(R.layout.activity_widget_group_picker);
        WidgetCloudSyncHelper.syncAndPullAsync(this, false);

        final boolean isDark = WidgetPrefs.isDarkThemeActive(this, appWidgetId);
        final String currentSelection = WidgetPrefs.getGroupSelection(this, appWidgetId);
        final List<WidgetPrefs.GroupOption> options = WidgetPrefs.getGroupPickerOptions(this);

        LinearLayout root = findViewById(R.id.group_picker_root);
        TextView title = findViewById(R.id.group_picker_title);
        TextView subtitle = findViewById(R.id.group_picker_subtitle);
        ListView listView = findViewById(R.id.group_picker_list);
        Button btnCancel = findViewById(R.id.group_picker_cancel);

        root.setBackgroundResource(isDark ? R.drawable.widget_bg_dark : R.drawable.widget_bg_light);
        title.setTextColor(Color.parseColor(isDark ? "#F8FAFC" : "#0F172A"));
        subtitle.setTextColor(Color.parseColor(isDark ? "#94A3B8" : "#64748B"));
        btnCancel.setBackgroundResource(isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light);
        btnCancel.setTextColor(Color.parseColor(isDark ? "#CBD5E1" : "#475569"));
        listView.setDivider(new android.graphics.drawable.ColorDrawable(Color.parseColor(isDark ? "#334155" : "#CBD5E1")));
        listView.setDividerHeight(Math.max(1, Math.round(getResources().getDisplayMetrics().density)));

        ArrayAdapter<WidgetPrefs.GroupOption> adapter = new ArrayAdapter<WidgetPrefs.GroupOption>(
            this,
            android.R.layout.simple_list_item_1,
            options
        ) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getView(position, convertView, parent);
                WidgetPrefs.GroupOption opt = getItem(position);
                if (opt != null) {
                    boolean selected = opt.key.equals(currentSelection);
                    tv.setText((selected ? "✓ " : "") + opt.label + " (" + opt.count + ")");
                    tv.setTextSize(14f);
                    tv.setPadding(16, 18, 16, 18);
                    tv.setTextColor(
                        Color.parseColor(
                            selected
                                ? (isDark ? "#818CF8" : "#4F46E5")
                                : (isDark ? "#F1F5F9" : "#0F172A")
                        )
                    );
                    if (selected) {
                        tv.setBackgroundResource(
                            isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
                        );
                    } else {
                        tv.setBackgroundColor(Color.TRANSPARENT);
                    }
                }
                return tv;
            }
        };

        listView.setAdapter(adapter);
        listView.setOnItemClickListener((parent, view, position, id) -> {
            if (position < 0 || position >= options.size()) {
                finish();
                return;
            }
            WidgetPrefs.GroupOption selected = options.get(position);
            WidgetPrefs.setGroupSelection(this, appWidgetId, selected.key);
            AppWidgetManager manager = AppWidgetManager.getInstance(this);
            if (manager != null) {
                TaskGroupWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_group_list_view);
            }
            finish();
        });

        btnCancel.setOnClickListener((v) -> finish());
    }
}
