package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.CompoundButton;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.widget.CompoundButtonCompat;
import com.taskflowpro.app.R;

public class WidgetConfigActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;

    private static final String[] GROUP_KEYS = {
        WidgetPrefs.GROUP_NONE,
        WidgetPrefs.GROUP_CATEGORY,
        WidgetPrefs.GROUP_PRIORITY,
        WidgetPrefs.GROUP_SCHEDULE,
    };

    private static final String[] GROUP_LABELS = {
        "Tanpa Pengelompokan",
        "Kelompokkan per Kategori",
        "Kelompokkan per Prioritas",
        "Kelompokkan per Jadwal",
    };

    private static final String[] SORT_KEYS = {
        WidgetPrefs.SORT_DUE_ASC,
        WidgetPrefs.SORT_DUE_DESC,
        WidgetPrefs.SORT_PRIORITY_DESC,
        WidgetPrefs.SORT_TITLE_ASC,
    };

    private static final String[] SORT_LABELS = {
        "Jadwal Terdekat (Default)",
        "Jadwal Terjauh",
        "Prioritas Tertinggi",
        "Judul Tugas (A–Z)",
    };

    private ArrayAdapter<String> buildContrastAdapter(final String[] items, final boolean isSystemDark) {
        return new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, items) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getView(position, convertView, parent);
                tv.setTextColor(Color.parseColor(isSystemDark ? "#F8FAFC" : "#0F172A"));
                tv.setTextSize(14f);
                tv.setPadding(6, 0, 24, 0);
                return tv;
            }

            @Override
            public View getDropDownView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getDropDownView(position, convertView, parent);
                tv.setTextColor(Color.parseColor(isSystemDark ? "#F8FAFC" : "#0F172A"));
                tv.setBackgroundColor(Color.parseColor(isSystemDark ? "#1E293B" : "#FFFFFF"));
                tv.setTextSize(14f);
                tv.setPadding(32, 28, 32, 28);
                return tv;
            }
        };
    }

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

        boolean isSystemDark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;

        ScrollView scrollRoot = findViewById(R.id.config_scroll_root);
        WindowInsetsControllerCompat insetsController =
            WindowCompat.getInsetsController(getWindow(), scrollRoot);
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(!isSystemDark);
        }

        final int baseLeft = scrollRoot.getPaddingLeft();
        final int baseTop = scrollRoot.getPaddingTop();
        final int baseRight = scrollRoot.getPaddingRight();
        final int baseBottom = scrollRoot.getPaddingBottom();
        ViewCompat.setOnApplyWindowInsetsListener(scrollRoot, (v, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            v.setPadding(
                baseLeft + bars.left,
                baseTop + bars.top,
                baseRight + bars.right,
                baseBottom + bars.bottom
            );
            return insets;
        });
        ViewCompat.requestApplyInsets(scrollRoot);

        LinearLayout filterSection = findViewById(R.id.layout_filter_section);
        LinearLayout groupSortSection = findViewById(R.id.layout_group_sort_section);
        LinearLayout groupSpinnerRow = findViewById(R.id.layout_group_spinner_row);
        LinearLayout extraOptionsSection = findViewById(R.id.layout_extra_options);

        TextView cfgTitle = findViewById(R.id.cfg_title);
        TextView cfgDesc = findViewById(R.id.cfg_desc);
        TextView cfgLabelFilter = findViewById(R.id.cfg_label_filter);
        TextView cfgLabelGroupSort = findViewById(R.id.cfg_label_group_sort);
        TextView cfgLabelGroup = findViewById(R.id.cfg_label_group);
        TextView cfgLabelSort = findViewById(R.id.cfg_label_sort);
        TextView cfgLabelTheme = findViewById(R.id.cfg_label_theme);
        TextView cfgLabelExtra = findViewById(R.id.cfg_label_extra);
        LinearLayout cardGroupSort = findViewById(R.id.cfg_card_group_sort);
        LinearLayout cardExtra = findViewById(R.id.cfg_card_extra);

        RadioGroup rgFilter = findViewById(R.id.rg_filter_mode);
        RadioButton rbFilterFocus = findViewById(R.id.rb_filter_focus);
        RadioButton rbFilterAll = findViewById(R.id.rb_filter_all);
        RadioButton rbFilterOverdue = findViewById(R.id.rb_filter_overdue);

        Spinner spGroupBy = findViewById(R.id.sp_group_by);
        Spinner spSortBy = findViewById(R.id.sp_sort_by);

        RadioGroup rgTheme = findViewById(R.id.rg_theme_mode);
        RadioButton rbThemeSystem = findViewById(R.id.rb_theme_system);
        RadioButton rbThemeLight = findViewById(R.id.rb_theme_light);
        RadioButton rbThemeDark = findViewById(R.id.rb_theme_dark);

        CheckBox cbQuickAdd = findViewById(R.id.cb_show_quick_add);
        CheckBox cbCompactRows = findViewById(R.id.cb_compact_rows);
        Button btnSave = findViewById(R.id.btn_save_widget);
        Button btnCancel = findViewById(R.id.btn_cancel_widget);

        // Apply crisp, high-contrast colors & visible radio/checkbox tints across Light and Dark modes
        int pageBg = Color.parseColor(isSystemDark ? "#0F172A" : "#F1F5F9");
        int headingColor = Color.parseColor(isSystemDark ? "#F8FAFC" : "#0F172A");
        int subTextColor = Color.parseColor(isSystemDark ? "#94A3B8" : "#475569");
        int labelColor = Color.parseColor(isSystemDark ? "#CBD5E1" : "#334155");
        int cardBgRes = isSystemDark ? R.drawable.widget_config_card_dark : R.drawable.widget_config_card_light;
        int fieldBgRes = isSystemDark ? R.drawable.widget_field_box_dark : R.drawable.widget_field_box_light;

        scrollRoot.setBackgroundColor(pageBg);
        cfgTitle.setTextColor(headingColor);
        cfgDesc.setTextColor(subTextColor);
        cfgLabelFilter.setTextColor(headingColor);
        cfgLabelGroupSort.setTextColor(headingColor);
        cfgLabelGroup.setTextColor(labelColor);
        cfgLabelSort.setTextColor(labelColor);
        cfgLabelTheme.setTextColor(headingColor);
        cfgLabelExtra.setTextColor(headingColor);

        rgFilter.setBackgroundResource(cardBgRes);
        cardGroupSort.setBackgroundResource(cardBgRes);
        rgTheme.setBackgroundResource(cardBgRes);
        cardExtra.setBackgroundResource(cardBgRes);
        btnCancel.setBackgroundResource(cardBgRes);
        btnCancel.setTextColor(labelColor);

        spGroupBy.setBackgroundResource(fieldBgRes);
        spSortBy.setBackgroundResource(fieldBgRes);
        spGroupBy.setPopupBackgroundResource(cardBgRes);
        spSortBy.setPopupBackgroundResource(cardBgRes);

        ColorStateList controlTint = new ColorStateList(
            new int[][]{
                new int[]{android.R.attr.state_checked},
                new int[]{-android.R.attr.state_checked},
            },
            new int[]{
                Color.parseColor(isSystemDark ? "#818CF8" : "#4F46E5"),
                Color.parseColor(isSystemDark ? "#94A3B8" : "#475569"),
            }
        );

        CompoundButton[] controls = {
            rbFilterFocus,
            rbFilterAll,
            rbFilterOverdue,
            rbThemeSystem,
            rbThemeLight,
            rbThemeDark,
            cbQuickAdd,
            cbCompactRows,
        };
        for (CompoundButton btn : controls) {
            btn.setTextColor(headingColor);
            CompoundButtonCompat.setButtonTintList(btn, controlTint);
        }

        AppWidgetManager initialManager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo providerInfo = initialManager != null
            ? initialManager.getAppWidgetInfo(appWidgetId)
            : null;
        String providerClass = (providerInfo != null && providerInfo.provider != null)
            ? providerInfo.provider.getClassName()
            : "";

        if (QuickAddWidgetProvider.class.getName().equals(providerClass)) {
            filterSection.setVisibility(View.GONE);
            groupSortSection.setVisibility(View.GONE);
            extraOptionsSection.setVisibility(View.GONE);
        } else if (TaskCompactWidgetProvider.class.getName().equals(providerClass)) {
            groupSpinnerRow.setVisibility(View.GONE);
        } else if (TaskGroupWidgetProvider.class.getName().equals(providerClass)) {
            filterSection.setVisibility(View.GONE);
        }

        String currentFilter = WidgetPrefs.getFilterMode(this, appWidgetId);
        if (WidgetPrefs.FILTER_ALL.equals(currentFilter)) {
            rgFilter.check(R.id.rb_filter_all);
        } else if (WidgetPrefs.FILTER_OVERDUE.equals(currentFilter)) {
            rgFilter.check(R.id.rb_filter_overdue);
        } else {
            rgFilter.check(R.id.rb_filter_focus);
        }

        ArrayAdapter<String> groupAdapter = buildContrastAdapter(GROUP_LABELS, isSystemDark);
        spGroupBy.setAdapter(groupAdapter);
        String currentGroup = WidgetPrefs.getGroupBy(this, appWidgetId);
        for (int i = 0; i < GROUP_KEYS.length; i++) {
            if (GROUP_KEYS[i].equals(currentGroup)) {
                spGroupBy.setSelection(i);
                break;
            }
        }

        ArrayAdapter<String> sortAdapter = buildContrastAdapter(SORT_LABELS, isSystemDark);
        spSortBy.setAdapter(sortAdapter);
        String currentSort = WidgetPrefs.getSortBy(this, appWidgetId);
        for (int i = 0; i < SORT_KEYS.length; i++) {
            if (SORT_KEYS[i].equals(currentSort)) {
                spSortBy.setSelection(i);
                break;
            }
        }

        String currentTheme = WidgetPrefs.getThemeMode(this, appWidgetId);
        if (WidgetPrefs.THEME_DARK.equals(currentTheme)) {
            rgTheme.check(R.id.rb_theme_dark);
        } else if (WidgetPrefs.THEME_LIGHT.equals(currentTheme)) {
            rgTheme.check(R.id.rb_theme_light);
        } else {
            rgTheme.check(R.id.rb_theme_system);
        }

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

            String themeMode = WidgetPrefs.THEME_SYSTEM;
            int checkedThemeId = rgTheme.getCheckedRadioButtonId();
            if (checkedThemeId == R.id.rb_theme_dark) {
                themeMode = WidgetPrefs.THEME_DARK;
            } else if (checkedThemeId == R.id.rb_theme_light) {
                themeMode = WidgetPrefs.THEME_LIGHT;
            }

            int groupPos = spGroupBy.getSelectedItemPosition();
            String groupBy = (groupPos >= 0 && groupPos < GROUP_KEYS.length)
                ? GROUP_KEYS[groupPos]
                : WidgetPrefs.GROUP_NONE;

            int sortPos = spSortBy.getSelectedItemPosition();
            String sortBy = (sortPos >= 0 && sortPos < SORT_KEYS.length)
                ? SORT_KEYS[sortPos]
                : WidgetPrefs.SORT_DUE_ASC;

            WidgetPrefs.saveWidgetOptions(
                this,
                appWidgetId,
                filterMode,
                themeMode,
                groupBy,
                sortBy,
                cbQuickAdd.isChecked(),
                cbCompactRows.isChecked()
            );

            AppWidgetManager manager = AppWidgetManager.getInstance(this);
            AppWidgetProviderInfo info = manager != null ? manager.getAppWidgetInfo(appWidgetId) : null;
            if (info != null && info.provider != null) {
                String cls = info.provider.getClassName();
                if (TaskCompactWidgetProvider.class.getName().equals(cls)) {
                    TaskCompactWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                } else if (QuickAddWidgetProvider.class.getName().equals(cls)) {
                    QuickAddWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                } else if (TaskGroupWidgetProvider.class.getName().equals(cls)) {
                    TaskGroupWidgetProvider.updateAppWidget(this, manager, appWidgetId);
                    manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_group_list_view);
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
