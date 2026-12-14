package com.taskflowpro.app.widget;

import android.app.DatePickerDialog;
import android.app.TimePickerDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import com.taskflowpro.app.MainActivity;
import com.taskflowpro.app.R;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class WidgetQuickAddActivity extends AppCompatActivity {
    private static final String[] PRIORITY_KEYS = {"low", "medium", "high", "critical"};
    private static final String[] PRIORITY_LABELS = {"Rendah", "Sedang", "Tinggi", "Kritis"};

    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private boolean isDark = false;
    private WidgetSnapshotData snapshot;
    private List<String> categoryNames = new ArrayList<>();

    private String selectedDate = ""; // yyyy-MM-dd or ""
    private String selectedTime = "09:00";
    private boolean isReminderMode = false;

    private TextView chipNone;
    private TextView chipToday;
    private TextView chipTomorrow;
    private TextView chipPick;
    private LinearLayout scheduleDetailRow;
    private TextView btnKindDeadline;
    private TextView btnKindReminder;
    private TextView btnTime;

    private String todayStr() {
        if (snapshot != null && snapshot.todayStr != null && !snapshot.todayStr.isEmpty()) {
            return snapshot.todayStr;
        }
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private String tomorrowStr() {
        Calendar cal = Calendar.getInstance();
        cal.add(Calendar.DAY_OF_MONTH, 1);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.getTime());
    }

    private ArrayAdapter<String> buildSpinnerAdapter(List<String> items) {
        return new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, items) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getView(position, convertView, parent);
                tv.setTextColor(Color.parseColor(isDark ? "#F8FAFC" : "#0F172A"));
                tv.setTextSize(13.5f);
                tv.setPadding(6, 0, 16, 0);
                return tv;
            }

            @Override
            public View getDropDownView(int position, View convertView, ViewGroup parent) {
                TextView tv = (TextView) super.getDropDownView(position, convertView, parent);
                tv.setTextColor(Color.parseColor(isDark ? "#F8FAFC" : "#0F172A"));
                tv.setBackgroundColor(Color.parseColor(isDark ? "#1E293B" : "#FFFFFF"));
                tv.setTextSize(13.5f);
                tv.setPadding(28, 24, 28, 24);
                return tv;
            }
        };
    }

    private void refreshScheduleChips() {
        int activeBg = R.drawable.widget_btn_primary;
        int inactiveBg = isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light;
        int inactiveText = Color.parseColor(isDark ? "#CBD5E1" : "#334155");
        int activeText = Color.WHITE;

        String today = todayStr();
        String tomorrow = tomorrowStr();
        boolean isNone = selectedDate == null || selectedDate.isEmpty();
        boolean isToday = !isNone && today.equals(selectedDate);
        boolean isTomorrow = !isNone && tomorrow.equals(selectedDate);
        boolean isCustom = !isNone && !isToday && !isTomorrow;

        chipNone.setBackgroundResource(isNone ? activeBg : inactiveBg);
        chipNone.setTextColor(isNone ? activeText : inactiveText);

        chipToday.setBackgroundResource(isToday ? activeBg : inactiveBg);
        chipToday.setTextColor(isToday ? activeText : inactiveText);

        chipTomorrow.setBackgroundResource(isTomorrow ? activeBg : inactiveBg);
        chipTomorrow.setTextColor(isTomorrow ? activeText : inactiveText);

        chipPick.setBackgroundResource(isCustom ? activeBg : inactiveBg);
        chipPick.setTextColor(isCustom ? activeText : inactiveText);
        if (isCustom && selectedDate.length() >= 10) {
            chipPick.setText(selectedDate.substring(8, 10) + "/" + selectedDate.substring(5, 7));
        } else {
            chipPick.setText("Pilih Tgl");
        }

        scheduleDetailRow.setVisibility(isNone ? View.GONE : View.VISIBLE);

        btnKindDeadline.setBackgroundResource(!isReminderMode ? activeBg : inactiveBg);
        btnKindDeadline.setTextColor(!isReminderMode ? activeText : inactiveText);

        btnKindReminder.setBackgroundResource(isReminderMode ? activeBg : inactiveBg);
        btnKindReminder.setTextColor(isReminderMode ? activeText : inactiveText);

        btnTime.setText(selectedTime);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_widget_quick_add);
        setFinishOnTouchOutside(true);

        Window win = getWindow();
        if (win != null) {
            win.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        }

        Intent intent = getIntent();
        if (intent != null) {
            appWidgetId = intent.getIntExtra(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
        }

        snapshot = WidgetPrefs.loadSnapshot(this);
        isDark = appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID
            ? WidgetPrefs.isDarkThemeActive(this, appWidgetId)
            : ((getResources().getConfiguration().uiMode
                & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES);

        LinearLayout root = findViewById(R.id.qa_dialog_root);
        TextView dialogTitle = findViewById(R.id.qa_dialog_title);
        TextView btnClose = findViewById(R.id.qa_btn_close);
        EditText editTitle = findViewById(R.id.qa_edit_title);
        TextView labelCategory = findViewById(R.id.qa_label_category);
        TextView labelPriority = findViewById(R.id.qa_label_priority);
        TextView labelSchedule = findViewById(R.id.qa_label_schedule);
        Spinner spCategory = findViewById(R.id.qa_sp_category);
        Spinner spPriority = findViewById(R.id.qa_sp_priority);

        chipNone = findViewById(R.id.qa_sched_none);
        chipToday = findViewById(R.id.qa_sched_today);
        chipTomorrow = findViewById(R.id.qa_sched_tomorrow);
        chipPick = findViewById(R.id.qa_sched_pick);
        scheduleDetailRow = findViewById(R.id.qa_schedule_detail_row);
        btnKindDeadline = findViewById(R.id.qa_kind_deadline);
        btnKindReminder = findViewById(R.id.qa_kind_reminder);
        btnTime = findViewById(R.id.qa_btn_time);

        Button btnFullEditor = findViewById(R.id.qa_btn_full_editor);
        Button btnCancel = findViewById(R.id.qa_btn_cancel);
        Button btnSave = findViewById(R.id.qa_btn_save);

        int cardBgRes = isDark ? R.drawable.widget_config_card_dark : R.drawable.widget_config_card_light;
        int fieldBgRes = isDark ? R.drawable.widget_field_box_dark : R.drawable.widget_field_box_light;
        int subtleBgRes = isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light;
        int headingColor = Color.parseColor(isDark ? "#F8FAFC" : "#0F172A");
        int subColor = Color.parseColor(isDark ? "#94A3B8" : "#475569");

        root.setBackgroundResource(cardBgRes);
        dialogTitle.setTextColor(headingColor);
        btnClose.setBackgroundResource(subtleBgRes);
        btnClose.setTextColor(subColor);

        editTitle.setBackgroundResource(fieldBgRes);
        editTitle.setTextColor(headingColor);
        editTitle.setHintTextColor(Color.parseColor(isDark ? "#64748B" : "#94A3B8"));

        labelCategory.setTextColor(subColor);
        labelPriority.setTextColor(subColor);
        labelSchedule.setTextColor(subColor);

        spCategory.setBackgroundResource(fieldBgRes);
        spPriority.setBackgroundResource(fieldBgRes);
        spCategory.setPopupBackgroundResource(cardBgRes);
        spPriority.setPopupBackgroundResource(cardBgRes);

        btnTime.setBackgroundResource(fieldBgRes);
        btnTime.setTextColor(headingColor);

        btnFullEditor.setBackgroundResource(subtleBgRes);
        btnFullEditor.setTextColor(subColor);
        btnCancel.setBackgroundResource(subtleBgRes);
        btnCancel.setTextColor(subColor);

        categoryNames = new ArrayList<>(snapshot.categories);
        if (categoryNames.isEmpty()) {
            categoryNames.add("Umum");
            categoryNames.add("Kerja");
            categoryNames.add("Pribadi");
        }
        spCategory.setAdapter(buildSpinnerAdapter(categoryNames));

        // Pre-select group category if opened from TaskGroupWidgetProvider with cat: filter
        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            String groupSel = WidgetPrefs.getGroupSelection(this, appWidgetId);
            if (groupSel != null && groupSel.startsWith(WidgetPrefs.GROUP_SEL_CAT_PREFIX)) {
                String targetCat = groupSel.substring(WidgetPrefs.GROUP_SEL_CAT_PREFIX.length());
                for (int i = 0; i < categoryNames.size(); i++) {
                    if (categoryNames.get(i).equalsIgnoreCase(targetCat)) {
                        spCategory.setSelection(i);
                        break;
                    }
                }
            }
            String filterMode = WidgetPrefs.getFilterMode(this, appWidgetId);
            if (WidgetPrefs.FILTER_FOCUS.equals(filterMode)) {
                selectedDate = todayStr();
            }
        }

        List<String> prioList = new ArrayList<>();
        for (String p : PRIORITY_LABELS) prioList.add(p);
        spPriority.setAdapter(buildSpinnerAdapter(prioList));
        spPriority.setSelection(1); // Sedang

        refreshScheduleChips();

        chipNone.setOnClickListener((v) -> {
            selectedDate = "";
            refreshScheduleChips();
        });
        chipToday.setOnClickListener((v) -> {
            selectedDate = todayStr();
            refreshScheduleChips();
        });
        chipTomorrow.setOnClickListener((v) -> {
            selectedDate = tomorrowStr();
            refreshScheduleChips();
        });
        chipPick.setOnClickListener((v) -> {
            Calendar cal = Calendar.getInstance();
            DatePickerDialog dp = new DatePickerDialog(
                this,
                (view, year, month, dayOfMonth) -> {
                    selectedDate = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, dayOfMonth);
                    refreshScheduleChips();
                },
                cal.get(Calendar.YEAR),
                cal.get(Calendar.MONTH),
                cal.get(Calendar.DAY_OF_MONTH)
            );
            dp.show();
        });

        btnKindDeadline.setOnClickListener((v) -> {
            isReminderMode = false;
            refreshScheduleChips();
        });
        btnKindReminder.setOnClickListener((v) -> {
            isReminderMode = true;
            refreshScheduleChips();
        });
        btnTime.setOnClickListener((v) -> {
            int hour = 9;
            int min = 0;
            try {
                String[] parts = selectedTime.split(":");
                if (parts.length == 2) {
                    hour = Integer.parseInt(parts[0]);
                    min = Integer.parseInt(parts[1]);
                }
            } catch (Exception ignored) {}
            TimePickerDialog tp = new TimePickerDialog(
                this,
                (view, h, m) -> {
                    selectedTime = String.format(Locale.US, "%02d:%02d", h, m);
                    refreshScheduleChips();
                },
                hour,
                min,
                true
            );
            tp.show();
        });

        View.OnClickListener closeListener = (v) -> finishAndStayHome();
        btnClose.setOnClickListener(closeListener);
        btnCancel.setOnClickListener(closeListener);

        btnFullEditor.setOnClickListener((v) -> {
            String raw = editTitle.getText() != null ? editTitle.getText().toString().trim() : "";
            String uri = "taskflowpro://open?action=quick-add&fromWidget=1";
            if (!raw.isEmpty()) {
                uri += "&quickcapture=" + Uri.encode(raw);
            }
            Intent appIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri), this, MainActivity.class);
            appIntent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP
            );
            startActivity(appIntent);
            finishAndStayHome();
        });

        btnSave.setOnClickListener((v) -> {
            String title = editTitle.getText() != null ? editTitle.getText().toString().trim() : "";
            if (title.isEmpty()) {
                editTitle.setError("Masukkan judul tugas terlebih dahulu");
                editTitle.requestFocus();
                return;
            }

            int catPos = spCategory.getSelectedItemPosition();
            String catName = (catPos >= 0 && catPos < categoryNames.size())
                ? categoryNames.get(catPos)
                : "Umum";
            String catColor = snapshot.getCategoryColorHex(catName);

            int prioPos = spPriority.getSelectedItemPosition();
            String prioKey = (prioPos >= 0 && prioPos < PRIORITY_KEYS.length)
                ? PRIORITY_KEYS[prioPos]
                : "medium";

            boolean hasSchedule = selectedDate != null && !selectedDate.isEmpty();
            boolean hasDl = hasSchedule && !isReminderMode;
            boolean hasRem = hasSchedule && isReminderMode;
            String nowIso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(new Date());
            String taskId = "wqt_" + System.currentTimeMillis();

            try {
                JSONObject pendingObj = new JSONObject();
                pendingObj.put("id", taskId);
                pendingObj.put("title", title);
                pendingObj.put("category", catName);
                pendingObj.put("priority", prioKey);
                pendingObj.put("hasDeadline", hasDl);
                pendingObj.put("dueDate", hasDl ? selectedDate : JSONObject.NULL);
                pendingObj.put("dueTime", hasDl ? selectedTime : JSONObject.NULL);
                pendingObj.put("hasReminder", hasRem);
                pendingObj.put("reminderDate", hasRem ? selectedDate : JSONObject.NULL);
                pendingObj.put("reminderTime", hasRem ? selectedTime : JSONObject.NULL);
                pendingObj.put("rawText", title);
                pendingObj.put("createdAt", nowIso);

                JSONObject snapRowObj = new JSONObject();
                snapRowObj.put("id", taskId);
                snapRowObj.put("title", title);
                snapRowObj.put("category", catName);
                snapRowObj.put("categoryColor", catColor);
                snapRowObj.put("subcategory", "");
                snapRowObj.put("priority", prioKey);
                snapRowObj.put("scheduleDate", hasSchedule ? selectedDate : JSONObject.NULL);
                snapRowObj.put("scheduleTime", hasSchedule ? selectedTime : JSONObject.NULL);
                snapRowObj.put("isOverdue", false);
                snapRowObj.put("hasDeadline", hasDl);
                snapRowObj.put("hasReminder", hasRem);
                snapRowObj.put("createdAt", nowIso);

                boolean addToTodayFocus = hasSchedule && todayStr().equals(selectedDate);
                WidgetPrefs.appendPendingWidgetTask(this, pendingObj, snapRowObj, addToTodayFocus);
            } catch (Exception ignored) {}

            finishAndStayHome();
        });

        editTitle.requestFocus();
    }

    private void finishAndStayHome() {
        finish();
        overridePendingTransition(0, 0);
    }

    @Override
    public void onBackPressed() {
        finishAndStayHome();
    }
}
