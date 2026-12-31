package com.taskflowpro.app.widget;

import android.app.DatePickerDialog;
import android.app.TimePickerDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextWatcher;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import com.taskflowpro.app.R;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

public class WidgetQuickAddActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private boolean isDark = false;
    private WidgetSnapshotData snapshot;
    private String defaultCategory = "Umum";
    private String defaultFocusDate = "";

    private String selectedDate = ""; // yyyy-MM-dd or ""
    private String selectedTime = "09:00";
    private boolean isReminderMode = false;

    private boolean userOverrodeKind = false;
    private boolean userOverrodeDate = false;
    private boolean userOverrodeTime = false;

    private EditText editTitle;
    private LinearLayout parsePreviewBox;
    private TextView parsePreviewText;
    private TextView chipNone;
    private TextView chipToday;
    private TextView chipTomorrow;
    private TextView chipPick;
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

    private static final class ResolvedQuickTask {
        String title;
        String category;
        String subcategory;
        String priority;
        String recurrence;
        int customIntervalValue = 1;
        String customIntervalUnit = "days";
        boolean hasDeadline;
        String dueDate;
        String dueTime;
        boolean hasReminder;
        String reminderDate;
        String reminderTime;
        java.util.List<String> tags;
    }

    private String[] resolveDefaultDateTime() {
        if (snapshot != null) {
            return snapshot.resolveDefaultDateTime();
        }
        return new String[]{ todayStr(), "09:00" };
    }

    private String resolveDefaultTimeHHmm() {
        return resolveDefaultDateTime()[1];
    }

    private ResolvedQuickTask resolveCurrentInput(String rawInput, boolean syncChipsWithParsed) {
        QuickTaskParser.ParsedResult parsed = QuickTaskParser.parse(rawInput, snapshot);
        String[] defDT = resolveDefaultDateTime();
        String defTime = defDT[1];

        if (syncChipsWithParsed) {
            if ("none".equals(parsed.explicitSchedule)) {
                if (!userOverrodeKind) isReminderMode = false;
                if (!userOverrodeDate) selectedDate = "";
                if (!userOverrodeTime) selectedTime = defTime;
            } else if ("reminder".equals(parsed.explicitSchedule)) {
                if (!userOverrodeKind) isReminderMode = true;
                if (!userOverrodeDate) {
                    selectedDate = parsed.reminderDate != null ? parsed.reminderDate : defDT[0];
                }
                if (!userOverrodeTime) {
                    selectedTime = parsed.reminderTime != null ? parsed.reminderTime : defTime;
                }
            } else if ("deadline".equals(parsed.explicitSchedule)) {
                if (!userOverrodeKind) isReminderMode = false;
                if (!userOverrodeDate) {
                    selectedDate = parsed.dueDate != null ? parsed.dueDate : defDT[0];
                }
                if (!userOverrodeTime) {
                    selectedTime = parsed.dueTime != null ? parsed.dueTime : defTime;
                }
            } else {
                if (!userOverrodeKind) isReminderMode = false;
                if (!userOverrodeDate) selectedDate = defaultFocusDate;
                if (!userOverrodeTime) selectedTime = defTime;
            }
        }

        boolean hasSchedule = selectedDate != null && !selectedDate.trim().isEmpty();
        boolean hasDl = hasSchedule && !isReminderMode;
        boolean hasRem = hasSchedule && isReminderMode;
        String safeTime = (selectedTime != null && !selectedTime.trim().isEmpty()) ? selectedTime.trim() : defTime;

        ResolvedQuickTask out = new ResolvedQuickTask();
        out.title = (parsed.title != null && !parsed.title.isEmpty()) ? parsed.title : rawInput.trim();
        out.category = (parsed.category != null && !parsed.category.isEmpty()) ? parsed.category : defaultCategory;
        out.subcategory = parsed.subcategory != null ? parsed.subcategory : "";
        out.priority = (parsed.priority != null && !parsed.priority.isEmpty()) ? parsed.priority : "medium";
        out.recurrence = (hasSchedule && parsed.recurrence != null && !parsed.recurrence.isEmpty())
            ? parsed.recurrence
            : "none";
        out.customIntervalValue = "custom".equals(out.recurrence) ? Math.max(1, parsed.customIntervalValue) : 1;
        out.customIntervalUnit = "custom".equals(out.recurrence) && parsed.customIntervalUnit != null
            ? parsed.customIntervalUnit
            : "days";
        out.hasDeadline = hasDl;
        out.dueDate = hasDl ? selectedDate : null;
        out.dueTime = hasDl ? safeTime : null;
        out.hasReminder = hasRem;
        out.reminderDate = hasRem ? selectedDate : null;
        out.reminderTime = hasRem ? safeTime : null;
        java.util.List<String> mergedTags = new java.util.ArrayList<>();
        if (parsed.tags != null) {
            for (String tg : parsed.tags) {
                String clean = QuickTaskParser.normalizeTag(tg);
                if (!clean.isEmpty() && !mergedTags.contains(clean) && mergedTags.size() < QuickTaskParser.MAX_TAGS) {
                    mergedTags.add(clean);
                }
            }
        }
        if (snapshot != null && out.category != null && !out.category.isEmpty()) {
            for (String catTag : snapshot.getCategoryTags(out.category)) {
                String clean = QuickTaskParser.normalizeTag(catTag);
                if (!clean.isEmpty() && !mergedTags.contains(clean) && mergedTags.size() < QuickTaskParser.MAX_TAGS) {
                    mergedTags.add(clean);
                }
            }
        }
        out.tags = mergedTags;
        return out;
    }

    private void appendColored(SpannableStringBuilder ssb, String text, int color, boolean bold) {
        int start = ssb.length();
        ssb.append(text);
        int end = ssb.length();
        ssb.setSpan(new ForegroundColorSpan(color), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        if (bold) {
            ssb.setSpan(new StyleSpan(Typeface.BOLD), start, end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
    }

    private void updateLivePreview() {
        if (editTitle == null || parsePreviewBox == null || parsePreviewText == null) return;
        String rawInput = editTitle.getText() != null ? editTitle.getText().toString() : "";
        boolean hasText = !rawInput.trim().isEmpty();
        if (!hasText && !userOverrodeDate && !userOverrodeKind && !userOverrodeTime) {
            parsePreviewBox.setVisibility(View.GONE);
            return;
        }

        ResolvedQuickTask resolved = resolveCurrentInput(rawInput, false);
        parsePreviewBox.setVisibility(View.VISIBLE);

        int indigoColor = Color.parseColor(isDark ? "#A5B4FC" : "#4338CA");
        int tealColor = Color.parseColor(isDark ? "#5EEAD4" : "#0F766E");
        int titleColor = Color.parseColor(isDark ? "#F8FAFC" : "#0F172A");
        int mutedColor = Color.parseColor(isDark ? "#94A3B8" : "#64748B");
        int catColor = Color.parseColor(isDark ? "#E2E8F0" : "#334155");
        int recColor = Color.parseColor(isDark ? "#7DD3FC" : "#0369A1");
        int tagColor = Color.parseColor(isDark ? "#6EE7B7" : "#047857");

        int prioColor;
        if ("critical".equals(resolved.priority)) {
            prioColor = Color.parseColor(isDark ? "#FDA4AF" : "#BE123C");
        } else if ("high".equals(resolved.priority)) {
            prioColor = Color.parseColor(isDark ? "#FDBA74" : "#C2410C");
        } else if ("low".equals(resolved.priority)) {
            prioColor = mutedColor;
        } else {
            prioColor = Color.parseColor(isDark ? "#93C5FD" : "#1D4ED8");
        }

        SpannableStringBuilder ssb = new SpannableStringBuilder();
        appendColored(ssb, "✨ Hasil: ", indigoColor, true);
        String previewTitle = (resolved.title != null && !resolved.title.isEmpty()) ? resolved.title : "Tugas Baru";
        appendColored(ssb, "“" + previewTitle + "”", titleColor, true);
        appendColored(ssb, " · ", mutedColor, false);

        if (resolved.hasDeadline && resolved.dueDate != null) {
            appendColored(
                ssb,
                "Deadline: " + QuickTaskParser.formatDisplayDateId(resolved.dueDate, resolved.dueTime),
                indigoColor,
                true
            );
        } else if (resolved.hasReminder && resolved.reminderDate != null) {
            appendColored(
                ssb,
                "Reminder: " + QuickTaskParser.formatDisplayDateId(resolved.reminderDate, resolved.reminderTime),
                tealColor,
                true
            );
        } else {
            appendColored(ssb, "Tanpa Deadline", mutedColor, false);
        }

        appendColored(ssb, " · ", mutedColor, false);
        String catText = resolved.category
            + (resolved.subcategory != null && !resolved.subcategory.isEmpty() ? (" / " + resolved.subcategory) : "");
        appendColored(ssb, catText, catColor, true);

        appendColored(ssb, " · ", mutedColor, false);
        appendColored(ssb, QuickTaskParser.getPriorityLabel(resolved.priority), prioColor, true);

        String recLabel = QuickTaskParser.getRecurrenceLabel(
            resolved.recurrence,
            resolved.customIntervalValue,
            resolved.customIntervalUnit
        );
        if (!recLabel.isEmpty()) {
            appendColored(ssb, " · " + recLabel, recColor, true);
        }

        if (resolved.tags != null && !resolved.tags.isEmpty()) {
            for (String tg : resolved.tags) {
                appendColored(ssb, " #" + tg, tagColor, true);
            }
        }

        parsePreviewText.setText(ssb);
    }

    private void refreshScheduleChips() {
        int activeBg = R.drawable.widget_btn_primary;
        int inactiveBg = isDark ? R.drawable.widget_btn_subtle_dark : R.drawable.widget_btn_subtle_light;
        int fieldBg = isDark ? R.drawable.widget_field_box_dark : R.drawable.widget_field_box_light;
        int inactiveText = Color.parseColor(isDark ? "#CBD5E1" : "#334155");
        int headingText = Color.parseColor(isDark ? "#F8FAFC" : "#0F172A");
        int mutedText = Color.parseColor(isDark ? "#94A3B8" : "#64748B");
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

        chipPick.setBackgroundResource(isCustom ? activeBg : fieldBg);
        chipPick.setTextColor(isCustom ? activeText : (isNone ? mutedText : headingText));
        if (!isNone && selectedDate.length() >= 10) {
            chipPick.setText("📅 " + selectedDate.substring(8, 10) + "/" + selectedDate.substring(5, 7) + "/" + selectedDate.substring(0, 4));
        } else {
            chipPick.setText("📅 Pilih Tanggal");
        }

        boolean isDeadlineActive = !isNone && !isReminderMode;
        boolean isReminderActive = !isNone && isReminderMode;

        btnKindDeadline.setBackgroundResource(isDeadlineActive ? activeBg : inactiveBg);
        btnKindDeadline.setTextColor(isDeadlineActive ? activeText : inactiveText);

        btnKindReminder.setBackgroundResource(isReminderActive ? activeBg : inactiveBg);
        btnKindReminder.setTextColor(isReminderActive ? activeText : inactiveText);

        btnTime.setBackgroundResource(fieldBg);
        btnTime.setTextColor(isNone ? mutedText : headingText);
        btnTime.setText("🕒 " + selectedTime);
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
        selectedTime = resolveDefaultTimeHHmm();
        if (snapshot != null && !snapshot.categories.isEmpty()) {
            defaultCategory = snapshot.categories.get(0);
        }

        isDark = appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID
            ? WidgetPrefs.isDarkThemeActive(this, appWidgetId)
            : ((getResources().getConfiguration().uiMode
                & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES);

        LinearLayout root = findViewById(R.id.qa_dialog_root);
        TextView dialogTitle = findViewById(R.id.qa_dialog_title);
        TextView btnClose = findViewById(R.id.qa_btn_close);
        editTitle = findViewById(R.id.qa_edit_title);
        parsePreviewBox = findViewById(R.id.qa_parse_preview_box);
        parsePreviewText = findViewById(R.id.qa_parse_preview_text);
        TextView labelSchedule = findViewById(R.id.qa_label_schedule);

        chipNone = findViewById(R.id.qa_sched_none);
        chipToday = findViewById(R.id.qa_sched_today);
        chipTomorrow = findViewById(R.id.qa_sched_tomorrow);
        chipPick = findViewById(R.id.qa_sched_pick);
        btnKindDeadline = findViewById(R.id.qa_kind_deadline);
        btnKindReminder = findViewById(R.id.qa_kind_reminder);
        btnTime = findViewById(R.id.qa_btn_time);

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
        labelSchedule.setTextColor(subColor);

        float density = getResources().getDisplayMetrics().density;
        GradientDrawable previewBg = new GradientDrawable();
        previewBg.setCornerRadius(10f * density);
        previewBg.setColor(Color.parseColor(isDark ? "#1E1B4B" : "#EEF2FF"));
        previewBg.setStroke(Math.max(1, Math.round(density)), Color.parseColor(isDark ? "#3730A3" : "#C7D2FE"));
        parsePreviewBox.setBackground(previewBg);

        btnCancel.setBackgroundResource(subtleBgRes);
        btnCancel.setTextColor(subColor);

        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            String groupSel = WidgetPrefs.getGroupSelection(this, appWidgetId);
            if (groupSel != null && groupSel.startsWith(WidgetPrefs.GROUP_SEL_CAT_PREFIX)) {
                String targetCat = groupSel.substring(WidgetPrefs.GROUP_SEL_CAT_PREFIX.length()).trim();
                if (!targetCat.isEmpty()) {
                    defaultCategory = targetCat;
                }
            }
        }

        refreshScheduleChips();
        updateLivePreview();

        editTitle.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                resolveCurrentInput(s != null ? s.toString() : "", true);
                refreshScheduleChips();
                updateLivePreview();
            }
        });

        chipNone.setOnClickListener((v) -> {
            userOverrodeDate = true;
            selectedDate = "";
            refreshScheduleChips();
            updateLivePreview();
        });
        chipToday.setOnClickListener((v) -> {
            userOverrodeDate = true;
            selectedDate = todayStr();
            refreshScheduleChips();
            updateLivePreview();
        });
        chipTomorrow.setOnClickListener((v) -> {
            userOverrodeDate = true;
            selectedDate = tomorrowStr();
            refreshScheduleChips();
            updateLivePreview();
        });
        chipPick.setOnClickListener((v) -> {
            Calendar cal = Calendar.getInstance();
            if (selectedDate != null && selectedDate.length() >= 10) {
                try {
                    String[] p = selectedDate.split("-");
                    cal.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]));
                } catch (Exception ignored) {}
            }
            DatePickerDialog dp = new DatePickerDialog(
                this,
                (view, year, month, dayOfMonth) -> {
                    userOverrodeDate = true;
                    selectedDate = String.format(Locale.US, "%04d-%02d-%02d", year, month + 1, dayOfMonth);
                    refreshScheduleChips();
                    updateLivePreview();
                },
                cal.get(Calendar.YEAR),
                cal.get(Calendar.MONTH),
                cal.get(Calendar.DAY_OF_MONTH)
            );
            dp.show();
        });

        btnKindDeadline.setOnClickListener((v) -> {
            userOverrodeKind = true;
            isReminderMode = false;
            if (selectedDate == null || selectedDate.isEmpty()) {
                selectedDate = todayStr();
            }
            refreshScheduleChips();
            updateLivePreview();
        });
        btnKindReminder.setOnClickListener((v) -> {
            userOverrodeKind = true;
            isReminderMode = true;
            if (selectedDate == null || selectedDate.isEmpty()) {
                selectedDate = todayStr();
            }
            refreshScheduleChips();
            updateLivePreview();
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
                    userOverrodeTime = true;
                    selectedTime = String.format(Locale.US, "%02d:%02d", h, m);
                    if (selectedDate == null || selectedDate.isEmpty()) {
                        selectedDate = todayStr();
                    }
                    refreshScheduleChips();
                    updateLivePreview();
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

        btnSave.setOnClickListener((v) -> {
            String rawInput = editTitle.getText() != null ? editTitle.getText().toString().trim() : "";
            if (rawInput.isEmpty()) {
                editTitle.setError("Masukkan judul tugas terlebih dahulu");
                editTitle.requestFocus();
                return;
            }

            ResolvedQuickTask resolved = resolveCurrentInput(rawInput, true);
            String finalDate = resolved.hasDeadline ? resolved.dueDate : (resolved.hasReminder ? resolved.reminderDate : "");
            String finalTime = resolved.hasDeadline ? resolved.dueTime : (resolved.hasReminder ? resolved.reminderTime : null);
            boolean hasSchedule = finalDate != null && !finalDate.isEmpty();

            String catName = resolved.category != null && !resolved.category.isEmpty() ? resolved.category : "Umum";
            String catColor = snapshot != null ? snapshot.getCategoryColorHex(catName) : "#64748B";
            String nowIso = WidgetPrefs.formatUtcIso(new Date());
            String taskId = "wqt_" + System.currentTimeMillis();

            try {
                JSONObject pendingObj = new JSONObject();
                pendingObj.put("id", taskId);
                pendingObj.put("title", resolved.title);
                pendingObj.put("category", catName);
                pendingObj.put("subcategory", resolved.subcategory != null ? resolved.subcategory : "");
                pendingObj.put("priority", resolved.priority);
                pendingObj.put("hasDeadline", resolved.hasDeadline);
                pendingObj.put("dueDate", resolved.hasDeadline ? resolved.dueDate : JSONObject.NULL);
                pendingObj.put("dueTime", resolved.hasDeadline ? resolved.dueTime : JSONObject.NULL);
                pendingObj.put("hasReminder", resolved.hasReminder);
                pendingObj.put("reminderDate", resolved.hasReminder ? resolved.reminderDate : JSONObject.NULL);
                pendingObj.put("reminderTime", resolved.hasReminder ? resolved.reminderTime : JSONObject.NULL);
                pendingObj.put("recurrence", resolved.recurrence != null ? resolved.recurrence : "none");
                pendingObj.put("customIntervalValue", resolved.customIntervalValue);
                pendingObj.put("customIntervalUnit", resolved.customIntervalUnit);
                pendingObj.put("tags", new JSONArray(resolved.tags));
                pendingObj.put("scheduleOverridden", userOverrodeKind || userOverrodeDate || userOverrodeTime);
                pendingObj.put("rawText", rawInput);
                pendingObj.put("createdAt", nowIso);

                String todayVal = todayStr();
                String nowTimeVal = new SimpleDateFormat("HH:mm", Locale.US).format(new Date());
                String schedDt = hasSchedule ? finalDate : "";
                String schedTm = (hasSchedule && finalTime != null) ? finalTime : "09:00";
                boolean isNewOverdue =
                    (resolved.hasDeadline && !schedDt.isEmpty() && (schedDt + "T" + schedTm).compareTo(todayVal + "T" + nowTimeVal) < 0)
                    || (resolved.hasReminder && !schedDt.isEmpty() && schedDt.compareTo(todayVal) < 0);

                JSONObject snapRowObj = new JSONObject();
                snapRowObj.put("id", taskId);
                snapRowObj.put("title", resolved.title);
                snapRowObj.put("description", "");
                snapRowObj.put("category", catName);
                snapRowObj.put("categoryColor", catColor);
                snapRowObj.put("subcategory", resolved.subcategory != null ? resolved.subcategory : "");
                snapRowObj.put("priority", resolved.priority);
                snapRowObj.put("scheduleDate", hasSchedule ? finalDate : JSONObject.NULL);
                snapRowObj.put("scheduleTime", hasSchedule && finalTime != null ? finalTime : JSONObject.NULL);
                snapRowObj.put("isOverdue", isNewOverdue);
                snapRowObj.put("hasDeadline", resolved.hasDeadline);
                snapRowObj.put("hasReminder", resolved.hasReminder);
                snapRowObj.put("createdAt", nowIso);

                boolean addToTodayFocus = hasSchedule && todayStr().equals(finalDate);
                WidgetPrefs.appendPendingWidgetTask(this, pendingObj, snapRowObj, addToTodayFocus);
                WidgetCloudSyncHelper.syncAndPullAsync(getApplicationContext(), true);
            } catch (Exception ignored) {}

            finishAndStayHome();
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                finishAndStayHome();
            }
        });

        editTitle.requestFocus();
    }

    @SuppressWarnings("deprecation")
    private void finishAndStayHome() {
        finish();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0);
        } else {
            overridePendingTransition(0, 0);
        }
    }
}
