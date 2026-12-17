package com.taskflowpro.app.widget;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProviderInfo;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.CompoundButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.appcompat.app.AlertDialog;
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

    private int selectedGroupIndex = 0;
    private int selectedSortIndex = 0;
    private boolean isSystemDark = false;
    private boolean previewDark = false;

    private ScrollView scrollRoot;
    private WindowInsetsControllerCompat insetsController;
    private TextView cfgTitle;
    private TextView cfgDesc;
    private TextView cfgLabelFilter;
    private TextView cfgLabelGroupSort;
    private TextView cfgLabelGroup;
    private TextView cfgLabelSort;
    private TextView cfgLabelTheme;
    private TextView cfgLabelExtra;
    private LinearLayout cardGroupSort;
    private LinearLayout cardExtra;
    private LinearLayout btnGroupBy;
    private LinearLayout btnSortBy;
    private TextView tvGroupByValue;
    private TextView tvSortByValue;
    private ImageView ivGroupByArrow;
    private ImageView ivSortByArrow;
    private RadioGroup rgFilter;
    private RadioGroup rgTheme;
    private Button btnCancel;
    private CompoundButton[] controls;

    private interface OnOptionPicked {
        void onPick(int index);
    }

    private int dp(int value) {
        return Math.round(
            TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
            )
        );
    }

    private String resolveSelectedThemeMode() {
        int checkedThemeId = rgTheme.getCheckedRadioButtonId();
        if (checkedThemeId == R.id.rb_theme_dark) {
            return WidgetPrefs.THEME_DARK;
        }
        if (checkedThemeId == R.id.rb_theme_light) {
            return WidgetPrefs.THEME_LIGHT;
        }
        return WidgetPrefs.THEME_SYSTEM;
    }

    private void applyThemePreview(String themeMode) {
        if (WidgetPrefs.THEME_DARK.equals(themeMode)) {
            previewDark = true;
        } else if (WidgetPrefs.THEME_LIGHT.equals(themeMode)) {
            previewDark = false;
        } else {
            previewDark = isSystemDark;
        }

        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(!previewDark);
        }

        int pageBg = Color.parseColor(previewDark ? "#0F172A" : "#F1F5F9");
        int headingColor = Color.parseColor(previewDark ? "#F8FAFC" : "#0F172A");
        int subTextColor = Color.parseColor(previewDark ? "#94A3B8" : "#475569");
        int labelColor = Color.parseColor(previewDark ? "#CBD5E1" : "#334155");
        int arrowTint = Color.parseColor(previewDark ? "#CBD5E1" : "#475569");
        int cardBgRes = previewDark ? R.drawable.widget_config_card_dark : R.drawable.widget_config_card_light;
        int fieldBgRes = previewDark ? R.drawable.widget_field_box_dark : R.drawable.widget_field_box_light;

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

        btnGroupBy.setBackgroundResource(fieldBgRes);
        btnSortBy.setBackgroundResource(fieldBgRes);
        tvGroupByValue.setTextColor(headingColor);
        tvSortByValue.setTextColor(headingColor);
        ivGroupByArrow.setColorFilter(arrowTint);
        ivSortByArrow.setColorFilter(arrowTint);

        ColorStateList controlTint = new ColorStateList(
            new int[][]{
                new int[]{android.R.attr.state_checked},
                new int[]{-android.R.attr.state_checked},
            },
            new int[]{
                Color.parseColor(previewDark ? "#818CF8" : "#4F46E5"),
                Color.parseColor(previewDark ? "#94A3B8" : "#475569"),
            }
        );

        for (CompoundButton btn : controls) {
            btn.setTextColor(headingColor);
            CompoundButtonCompat.setButtonTintList(btn, controlTint);
        }
    }

    private void showOptionPickerDialog(
        String title,
        final String[] labels,
        final int currentIndex,
        final OnOptionPicked listener
    ) {
        final boolean dark = previewDark;
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setBackgroundResource(
            dark ? R.drawable.widget_config_card_dark : R.drawable.widget_config_card_light
        );
        int pad = dp(18);
        container.setPadding(pad, pad, pad, pad);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextColor(Color.parseColor(dark ? "#F8FAFC" : "#0F172A"));
        titleView.setTextSize(16f);
        titleView.setTypeface(null, Typeface.BOLD);
        titleView.setPadding(dp(4), 0, dp(4), dp(12));
        container.addView(titleView);

        ListView listView = new ListView(this);
        listView.setDivider(new ColorDrawable(Color.parseColor(dark ? "#334155" : "#CBD5E1")));
        listView.setDividerHeight(Math.max(1, dp(1)));
        listView.setVerticalScrollBarEnabled(false);

        ArrayAdapter<String> adapter = new ArrayAdapter<String>(
            this,
            android.R.layout.simple_list_item_1,
            labels
        ) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getView(position, convertView, parent);
                boolean isSelected = position == currentIndex;
                tv.setText((isSelected ? "✓  " : "") + labels[position]);
                tv.setTextSize(14.5f);
                tv.setTypeface(null, isSelected ? Typeface.BOLD : Typeface.NORMAL);
                tv.setPadding(dp(12), dp(14), dp(12), dp(14));
                tv.setTextColor(
                    Color.parseColor(
                        isSelected
                            ? (dark ? "#818CF8" : "#4F46E5")
                            : (dark ? "#F1F5F9" : "#0F172A")
                    )
                );
                if (isSelected) {
                    tv.setBackgroundResource(
                        dark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light
                    );
                } else {
                    tv.setBackgroundColor(Color.TRANSPARENT);
                }
                return tv;
            }
        };
        listView.setAdapter(adapter);
        container.addView(
            listView,
            new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        );

        AlertDialog dialog = new AlertDialog.Builder(this)
            .setView(container)
            .create();
        if (dialog.getWindow() != null) {
            dialog.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }

        listView.setOnItemClickListener((parent, view, position, id) -> {
            listener.onPick(position);
            dialog.dismiss();
        });

        dialog.show();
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

        isSystemDark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;

        scrollRoot = findViewById(R.id.config_scroll_root);
        insetsController = WindowCompat.getInsetsController(getWindow(), scrollRoot);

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

        cfgTitle = findViewById(R.id.cfg_title);
        cfgDesc = findViewById(R.id.cfg_desc);
        cfgLabelFilter = findViewById(R.id.cfg_label_filter);
        cfgLabelGroupSort = findViewById(R.id.cfg_label_group_sort);
        cfgLabelGroup = findViewById(R.id.cfg_label_group);
        cfgLabelSort = findViewById(R.id.cfg_label_sort);
        cfgLabelTheme = findViewById(R.id.cfg_label_theme);
        cfgLabelExtra = findViewById(R.id.cfg_label_extra);
        cardGroupSort = findViewById(R.id.cfg_card_group_sort);
        cardExtra = findViewById(R.id.cfg_card_extra);

        rgFilter = findViewById(R.id.rg_filter_mode);
        RadioButton rbFilterFocus = findViewById(R.id.rb_filter_focus);
        RadioButton rbFilterAll = findViewById(R.id.rb_filter_all);
        RadioButton rbFilterOverdue = findViewById(R.id.rb_filter_overdue);

        btnGroupBy = findViewById(R.id.btn_group_by);
        btnSortBy = findViewById(R.id.btn_sort_by);
        tvGroupByValue = findViewById(R.id.tv_group_by_value);
        tvSortByValue = findViewById(R.id.tv_sort_by_value);
        ivGroupByArrow = findViewById(R.id.iv_group_by_arrow);
        ivSortByArrow = findViewById(R.id.iv_sort_by_arrow);

        rgTheme = findViewById(R.id.rg_theme_mode);
        RadioButton rbThemeSystem = findViewById(R.id.rb_theme_system);
        RadioButton rbThemeLight = findViewById(R.id.rb_theme_light);
        RadioButton rbThemeDark = findViewById(R.id.rb_theme_dark);

        CheckBox cbQuickAdd = findViewById(R.id.cb_show_quick_add);
        CheckBox cbCompactRows = findViewById(R.id.cb_compact_rows);
        Button btnSave = findViewById(R.id.btn_save_widget);
        btnCancel = findViewById(R.id.btn_cancel_widget);

        controls = new CompoundButton[]{
            rbFilterFocus,
            rbFilterAll,
            rbFilterOverdue,
            rbThemeSystem,
            rbThemeLight,
            rbThemeDark,
            cbQuickAdd,
            cbCompactRows,
        };

        AppWidgetManager initialManager = AppWidgetManager.getInstance(this);
        AppWidgetProviderInfo providerInfo = initialManager != null
            ? initialManager.getAppWidgetInfo(appWidgetId)
            : null;
        String providerClass = (providerInfo != null && providerInfo.provider != null)
            ? providerInfo.provider.getClassName()
            : "";

        if (QuickAddWidgetProvider.class.getName().equals(providerClass)
                || QuickAddButtonWidgetProvider.class.getName().equals(providerClass)) {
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

        String currentGroup = WidgetPrefs.getGroupBy(this, appWidgetId);
        for (int i = 0; i < GROUP_KEYS.length; i++) {
            if (GROUP_KEYS[i].equals(currentGroup)) {
                selectedGroupIndex = i;
                break;
            }
        }
        tvGroupByValue.setText(GROUP_LABELS[selectedGroupIndex]);

        String currentSort = WidgetPrefs.getSortBy(this, appWidgetId);
        for (int i = 0; i < SORT_KEYS.length; i++) {
            if (SORT_KEYS[i].equals(currentSort)) {
                selectedSortIndex = i;
                break;
            }
        }
        tvSortByValue.setText(SORT_LABELS[selectedSortIndex]);

        btnGroupBy.setOnClickListener((v) ->
            showOptionPickerDialog(
                "Pilih Pengelompokan",
                GROUP_LABELS,
                selectedGroupIndex,
                (index) -> {
                    selectedGroupIndex = index;
                    tvGroupByValue.setText(GROUP_LABELS[index]);
                }
            )
        );

        btnSortBy.setOnClickListener((v) ->
            showOptionPickerDialog(
                "Pilih Urutan Sortir",
                SORT_LABELS,
                selectedSortIndex,
                (index) -> {
                    selectedSortIndex = index;
                    tvSortByValue.setText(SORT_LABELS[index]);
                }
            )
        );

        String currentTheme = WidgetPrefs.getThemeMode(this, appWidgetId);
        if (WidgetPrefs.THEME_DARK.equals(currentTheme)) {
            rgTheme.check(R.id.rb_theme_dark);
        } else if (WidgetPrefs.THEME_LIGHT.equals(currentTheme)) {
            rgTheme.check(R.id.rb_theme_light);
        } else {
            rgTheme.check(R.id.rb_theme_system);
        }

        // Apply saved/system widget theme immediately and live-preview whenever user changes radio selection
        applyThemePreview(currentTheme);
        rgTheme.setOnCheckedChangeListener((group, checkedId) ->
            applyThemePreview(resolveSelectedThemeMode())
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

            String themeMode = resolveSelectedThemeMode();
            String groupBy = (selectedGroupIndex >= 0 && selectedGroupIndex < GROUP_KEYS.length)
                ? GROUP_KEYS[selectedGroupIndex]
                : WidgetPrefs.GROUP_NONE;
            String sortBy = (selectedSortIndex >= 0 && selectedSortIndex < SORT_KEYS.length)
                ? SORT_KEYS[selectedSortIndex]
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
                } else if (QuickAddButtonWidgetProvider.class.getName().equals(cls)) {
                    QuickAddButtonWidgetProvider.updateAppWidget(this, manager, appWidgetId);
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
