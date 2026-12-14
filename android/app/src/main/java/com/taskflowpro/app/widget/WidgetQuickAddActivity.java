package com.taskflowpro.app.widget;

import android.app.DatePickerDialog;
import android.app.TimePickerDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import com.taskflowpro.app.R;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class WidgetQuickAddActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private boolean isDark = false;
    private WidgetSnapshotData snapshot;
    private String defaultCategory = "Umum";

    private String selectedDate = ""; // yyyy-MM-dd or ""
    private String selectedTime = "09:00";
    private boolean hasExplicitTime = false;
    private boolean isReminderMode = false;

    private TextView chipNone;
    private TextView chipToday;
    private TextView chipTomorrow;
    private TextView chipPick;
    private TextView btnKindDeadline;
    private TextView btnKindReminder;
    private TextView btnTime;

    private static class QuickParsedMeta {
        String title;
        String category;
        String priority;
        List<String> tags = new ArrayList<>();
        String detectedDate;
        String detectedTime;
    }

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

    private QuickParsedMeta parseQuickText(String rawText) {
        QuickParsedMeta out = new QuickParsedMeta();
        out.category = defaultCategory;
        out.priority = "medium";
        String working = " " + rawText + " ";

        // 1. Priority token: !kritis, !tinggi, !sedang, !rendah
        Pattern prioPattern = Pattern.compile(
            "(?:^|\\s)!(kritis|critical|mendesak|urgent|tinggi|high|sedang|normal|medium|rendah|low)(?=\\s|$)",
            Pattern.CASE_INSENSITIVE
        );
        Matcher prioMatcher = prioPattern.matcher(working);
        if (prioMatcher.find()) {
            String tok = prioMatcher.group(1).toLowerCase(Locale.ROOT);
            if ("kritis".equals(tok) || "critical".equals(tok) || "mendesak".equals(tok) || "urgent".equals(tok)) {
                out.priority = "critical";
            } else if ("tinggi".equals(tok) || "high".equals(tok)) {
                out.priority = "high";
            } else if ("rendah".equals(tok) || "low".equals(tok)) {
                out.priority = "low";
            } else {
                out.priority = "medium";
            }
            working = working.substring(0, prioMatcher.start()) + " " + working.substring(prioMatcher.end());
        }

        // 2. Hash tokens (#category or #tag)
        List<String> cats = snapshot != null ? snapshot.categories : new ArrayList<>();
        Pattern hashPattern = Pattern.compile("(?:^|\\s)#([^\\s#]+)(?=\\s|$)");
        Matcher hashMatcher = hashPattern.matcher(working);
        StringBuffer sb = new StringBuffer();
        boolean matchedCatViaHash = false;
        while (hashMatcher.find()) {
            String body = hashMatcher.group(1);
            String part1 = body.contains("/") ? body.substring(0, body.indexOf('/')) : body;
            String foundCat = null;
            for (String c : cats) {
                if (c != null && c.equalsIgnoreCase(part1)) {
                    foundCat = c;
                    break;
                }
            }
            if (foundCat != null && !matchedCatViaHash) {
                out.category = foundCat;
                matchedCatViaHash = true;
            } else {
                String cleanTag = body.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]", "");
                if (!cleanTag.isEmpty() && !out.tags.contains(cleanTag)) {
                    out.tags.add(cleanTag);
                }
            }
            hashMatcher.appendReplacement(sb, " ");
        }
        hashMatcher.appendTail(sb);
        working = sb.toString();

        // 3. Bare category keyword match (keep natural wording in title)
        if (!matchedCatViaHash && !cats.isEmpty()) {
            String lower = working.toLowerCase(Locale.ROOT);
            String bestCat = null;
            for (String c : cats) {
                if (c != null && !c.trim().isEmpty()) {
                    Pattern catRx = Pattern.compile(
                        "(^|[\\s,.;:!?(\\[\\\"'])" + Pattern.quote(c.toLowerCase(Locale.ROOT)) + "(?=$|[\\s,.;:!?\\)\\\"'])"
                    );
                    if (catRx.matcher(lower).find()) {
                        if (bestCat == null || c.length() > bestCat.length()) {
                            bestCat = c;
                        }
                    }
                }
            }
            if (bestCat != null) {
                out.category = bestCat;
            }
        }

        // 4. Relative day hints if user didn't pick date chip
        if (selectedDate == null || selectedDate.isEmpty()) {
            Pattern todayRx = Pattern.compile("(?:^|\\s)(hari\\s+ini|today)(?=\\s|$)", Pattern.CASE_INSENSITIVE);
            Pattern tomorrowRx = Pattern.compile("(?:^|\\s)(besok|tomorrow)(?=\\s|$)", Pattern.CASE_INSENSITIVE);
            Matcher tm = todayRx.matcher(working);
            if (tm.find()) {
                out.detectedDate = todayStr();
                working = working.substring(0, tm.start()) + " " + working.substring(tm.end());
            } else {
                Matcher bm = tomorrowRx.matcher(working);
                if (bm.find()) {
                    out.detectedDate = tomorrowStr();
                    working = working.substring(0, bm.start()) + " " + working.substring(bm.end());
                }
            }
        }

        // 5. Explicit HH:MM time hint if user didn't pick time explicitly
        if (!hasExplicitTime) {
            Pattern timeRx = Pattern.compile("(?:^|\\s)(?:jam\\s+|pukul\\s+)?([01]?\\d|2[0-3])[:.]([0-5]\\d)(?=\\s|$)", Pattern.CASE_INSENSITIVE);
            Matcher tMatcher = timeRx.matcher(working);
            if (tMatcher.find()) {
                int hh = Integer.parseInt(tMatcher.group(1));
                int mm = Integer.parseInt(tMatcher.group(2));
                out.detectedTime = String.format(Locale.US, "%02d:%02d", hh, mm);
                working = working.substring(0, tMatcher.start()) + " " + working.substring(tMatcher.end());
            }
        }

        String cleanedTitle = working.replaceAll("\\s+", " ").trim();
        out.title = cleanedTitle.isEmpty() ? rawText.trim() : cleanedTitle;
        return out;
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

        btnKindDeadline.setBackgroundResource(!isReminderMode ? activeBg : inactiveBg);
        btnKindDeadline.setTextColor(!isReminderMode ? activeText : inactiveText);

        btnKindReminder.setBackgroundResource(isReminderMode ? activeBg : inactiveBg);
        btnKindReminder.setTextColor(isReminderMode ? activeText : inactiveText);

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
        EditText editTitle = findViewById(R.id.qa_edit_title);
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
            String filterMode = WidgetPrefs.getFilterMode(this, appWidgetId);
            if (WidgetPrefs.FILTER_FOCUS.equals(filterMode)) {
                selectedDate = todayStr();
            }
        }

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
            if (selectedDate != null && selectedDate.length() >= 10) {
                try {
                    String[] p = selectedDate.split("-");
                    cal.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]));
                } catch (Exception ignored) {}
            }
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
                    hasExplicitTime = true;
                    if (selectedDate == null || selectedDate.isEmpty()) {
                        selectedDate = todayStr();
                    }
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

        btnSave.setOnClickListener((v) -> {
            String rawInput = editTitle.getText() != null ? editTitle.getText().toString().trim() : "";
            if (rawInput.isEmpty()) {
                editTitle.setError("Masukkan judul tugas terlebih dahulu");
                editTitle.requestFocus();
                return;
            }

            QuickParsedMeta parsed = parseQuickText(rawInput);
            String finalDate = (selectedDate != null && !selectedDate.isEmpty())
                ? selectedDate
                : (parsed.detectedDate != null ? parsed.detectedDate : "");
            String finalTime = hasExplicitTime
                ? selectedTime
                : (parsed.detectedTime != null ? parsed.detectedTime : selectedTime);
            boolean hasSchedule = !finalDate.isEmpty();
            boolean hasDl = hasSchedule && !isReminderMode;
            boolean hasRem = hasSchedule && isReminderMode;

            String catName = parsed.category != null && !parsed.category.isEmpty() ? parsed.category : "Umum";
            String catColor = snapshot != null ? snapshot.getCategoryColorHex(catName) : "#64748B";
            String nowIso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(new Date());
            String taskId = "wqt_" + System.currentTimeMillis();

            try {
                JSONObject pendingObj = new JSONObject();
                pendingObj.put("id", taskId);
                pendingObj.put("title", parsed.title);
                pendingObj.put("category", catName);
                pendingObj.put("priority", parsed.priority);
                pendingObj.put("hasDeadline", hasDl);
                pendingObj.put("dueDate", hasDl ? finalDate : JSONObject.NULL);
                pendingObj.put("dueTime", hasDl ? finalTime : JSONObject.NULL);
                pendingObj.put("hasReminder", hasRem);
                pendingObj.put("reminderDate", hasRem ? finalDate : JSONObject.NULL);
                pendingObj.put("reminderTime", hasRem ? finalTime : JSONObject.NULL);
                pendingObj.put("tags", new JSONArray(parsed.tags));
                pendingObj.put("rawText", rawInput);
                pendingObj.put("createdAt", nowIso);

                JSONObject snapRowObj = new JSONObject();
                snapRowObj.put("id", taskId);
                snapRowObj.put("title", parsed.title);
                snapRowObj.put("description", "");
                snapRowObj.put("category", catName);
                snapRowObj.put("categoryColor", catColor);
                snapRowObj.put("subcategory", "");
                snapRowObj.put("priority", parsed.priority);
                snapRowObj.put("scheduleDate", hasSchedule ? finalDate : JSONObject.NULL);
                snapRowObj.put("scheduleTime", hasSchedule ? finalTime : JSONObject.NULL);
                snapRowObj.put("isOverdue", false);
                snapRowObj.put("hasDeadline", hasDl);
                snapRowObj.put("hasReminder", hasRem);
                snapRowObj.put("createdAt", nowIso);

                boolean addToTodayFocus = hasSchedule && todayStr().equals(finalDate);
                WidgetPrefs.appendPendingWidgetTask(this, pendingObj, snapRowObj, addToTodayFocus);
                WidgetCloudSyncHelper.syncPendingAsync(getApplicationContext());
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
