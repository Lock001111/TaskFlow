package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.os.Bundle;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.RadioGroup;
import androidx.appcompat.app.AppCompatActivity;
import com.taskflowpro.app.R;

public class WidgetConfigActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);

        Intent intent = getIntent();
        if (intent != null && intent.getExtras() != null) {
            appWidgetId = intent.getExtras().getInt(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        setContentView(R.layout.activity_widget_config);

        RadioGroup rgFilter = findViewById(R.id.rg_filter_mode);
        RadioGroup rgTheme = findViewById(R.id.rg_theme_mode);
        CheckBox cbQuickAdd = findViewById(R.id.cb_show_quick_add);
        CheckBox cbCompactRows = findViewById(R.id.cb_compact_rows);
        Button btnSave = findViewById(R.id.btn_save_widget);
        Button btnCancel = findViewById(R.id.btn_cancel_widget);

        String currentFilter = WidgetPrefs.getFilterMode(this, appWidgetId);
        if (WidgetPrefs.FILTER_ALL.equals(currentFilter)) {
            rgFilter.check(R.id.rb_filter_all);
        } else if (WidgetPrefs.FILTER_OVERDUE.equals(currentFilter)) {
            rgFilter.check(R.id.rb_filter_overdue);
        } else {
            rgFilter.check(R.id.rb_filter_focus);
        }

        String currentTheme = WidgetPrefs.getThemeMode(this, appWidgetId);
        rgTheme.check(
            WidgetPrefs.THEME_DARK.equals(currentTheme) ? R.id.rb_theme_dark : R.id.rb_theme_light
        );

        cbQuickAdd.setChecked(WidgetPrefs.isShowQuickAdd(this, appWidgetId));
        cbCompactRows.setChecked(WidgetPrefs.isCompactRows(this, appWidgetId));

        btnCancel.setOnClickListener((v) -> finish());

        btnSave.setOnClickListener((v) -> {
            String filterMode = WidgetPrefs.FILTER_FOCUS;
            int checkedFilterId = rgFilter.getCheckedRadioButtonId();
            if (checkedFilterId == R.id.rb_filter_all) {
                filterMode = WidgetPrefs.FILTER_ALL;
            } else if (checkedFilterId == R.id.rb_filter_overdue) {
                filterMode = WidgetPrefs.FILTER_OVERDUE;
            }

            String themeMode = rgTheme.getCheckedRadioButtonId() == R.id.rb_theme_dark
                ? WidgetPrefs.THEME_DARK
                : WidgetPrefs.THEME_LIGHT;

            WidgetPrefs.saveWidgetOptions(
                this,
                appWidgetId,
                filterMode,
                themeMode,
                cbQuickAdd.isChecked(),
                cbCompactRows.isChecked()
            );

            AppWidgetManager manager = AppWidgetManager.getInstance(this);
            AppWidgetProviderInfo info = manager.getAppWidgetInfo(appWidgetId);
            if (info != null && info.provider != null) {
                String cls = info.provider.getClassName();
                if (TaskCompactWidgetProvider.class.getName().equals(cls)) {
                    TaskCompactWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                } else if (QuickAddWidgetProvider.class.getName().equals(cls)) {
                    QuickAddWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                } else {
                    TaskListWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                    manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_list_view);
                }
            } else {
                WidgetPrefs.broadcastUpdateAllWidgets(this);
            }

            Intent resultValue = new Intent();
            resultValue.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
            setResult(RESULT_OK, resultValue);
            finish();
        });
    }
}
