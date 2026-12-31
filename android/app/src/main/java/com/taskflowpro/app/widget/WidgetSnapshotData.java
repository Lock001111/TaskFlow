package com.taskflowpro.app.widget;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class WidgetSnapshotData {
    public final String todayStr;
    public final int todayActiveCount;
    public final int overdueCount;
    public final int overdueDeadlineCount;
    public final int overdueReminderCount;
    public final int inboxPendingCount;
    public final int activeCount;
    public final List<String> categories;
    public final Map<String, String> categoryColors;
    public final Map<String, List<String>> categorySubcategories;
    public final Map<String, List<String>> categoryTags;
    public final List<String> knownTags;
    public final String quickAddDefaultTimeMode;
    public final String quickAddDefaultTimeFixed;
    public final int quickAddDefaultTimeOffsetMinutes;
    public final List<String> defaultNotifyOffsets;
    public final List<WidgetTaskRow> topTasks;
    public final List<WidgetTaskRow> activeTasks;

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this(
            todayStr,
            todayActiveCount,
            overdueCount,
            inboxPendingCount,
            activeCount,
            categories,
            categoryColors,
            new LinkedHashMap<String, List<String>>(),
            topTasks,
            activeTasks
        );
    }

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        Map<String, List<String>> categorySubcategories,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this(
            todayStr,
            todayActiveCount,
            overdueCount,
            inboxPendingCount,
            activeCount,
            categories,
            categoryColors,
            categorySubcategories,
            new ArrayList<String>(),
            topTasks,
            activeTasks
        );
    }

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        Map<String, List<String>> categorySubcategories,
        List<String> knownTags,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this(
            todayStr,
            todayActiveCount,
            overdueCount,
            inboxPendingCount,
            activeCount,
            categories,
            categoryColors,
            categorySubcategories,
            knownTags,
            "fixed",
            "09:00",
            60,
            topTasks,
            activeTasks
        );
    }

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        Map<String, List<String>> categorySubcategories,
        List<String> knownTags,
        String quickAddDefaultTimeMode,
        String quickAddDefaultTimeFixed,
        int quickAddDefaultTimeOffsetMinutes,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this(
            todayStr,
            todayActiveCount,
            overdueCount,
            0,
            0,
            inboxPendingCount,
            activeCount,
            categories,
            categoryColors,
            categorySubcategories,
            knownTags,
            quickAddDefaultTimeMode,
            quickAddDefaultTimeFixed,
            quickAddDefaultTimeOffsetMinutes,
            topTasks,
            activeTasks
        );
    }

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int overdueDeadlineCount,
        int overdueReminderCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        Map<String, List<String>> categorySubcategories,
        List<String> knownTags,
        String quickAddDefaultTimeMode,
        String quickAddDefaultTimeFixed,
        int quickAddDefaultTimeOffsetMinutes,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this(
            todayStr,
            todayActiveCount,
            overdueCount,
            overdueDeadlineCount,
            overdueReminderCount,
            inboxPendingCount,
            activeCount,
            categories,
            categoryColors,
            categorySubcategories,
            knownTags,
            quickAddDefaultTimeMode,
            quickAddDefaultTimeFixed,
            quickAddDefaultTimeOffsetMinutes,
            new ArrayList<String>(),
            topTasks,
            activeTasks
        );
    }

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int overdueDeadlineCount,
        int overdueReminderCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        Map<String, List<String>> categorySubcategories,
        List<String> knownTags,
        String quickAddDefaultTimeMode,
        String quickAddDefaultTimeFixed,
        int quickAddDefaultTimeOffsetMinutes,
        List<String> defaultNotifyOffsets,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this(
            todayStr,
            todayActiveCount,
            overdueCount,
            overdueDeadlineCount,
            overdueReminderCount,
            inboxPendingCount,
            activeCount,
            categories,
            categoryColors,
            categorySubcategories,
            new LinkedHashMap<String, List<String>>(),
            knownTags,
            quickAddDefaultTimeMode,
            quickAddDefaultTimeFixed,
            quickAddDefaultTimeOffsetMinutes,
            defaultNotifyOffsets,
            topTasks,
            activeTasks
        );
    }

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int overdueDeadlineCount,
        int overdueReminderCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        Map<String, String> categoryColors,
        Map<String, List<String>> categorySubcategories,
        Map<String, List<String>> categoryTags,
        List<String> knownTags,
        String quickAddDefaultTimeMode,
        String quickAddDefaultTimeFixed,
        int quickAddDefaultTimeOffsetMinutes,
        List<String> defaultNotifyOffsets,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this.todayStr = todayStr != null ? todayStr : "";
        this.todayActiveCount = todayActiveCount;
        this.overdueCount = overdueCount;
        this.overdueDeadlineCount = Math.max(0, overdueDeadlineCount);
        this.overdueReminderCount = Math.max(0, overdueReminderCount);
        this.inboxPendingCount = inboxPendingCount;
        this.activeCount = activeCount;
        this.categories = categories != null ? categories : new ArrayList<>();
        this.categoryColors = categoryColors != null ? categoryColors : new LinkedHashMap<>();
        this.categorySubcategories = categorySubcategories != null ? categorySubcategories : new LinkedHashMap<>();
        this.categoryTags = categoryTags != null ? categoryTags : new LinkedHashMap<>();
        this.knownTags = knownTags != null ? knownTags : new ArrayList<>();
        this.quickAddDefaultTimeMode = (quickAddDefaultTimeMode != null && !quickAddDefaultTimeMode.trim().isEmpty())
            ? quickAddDefaultTimeMode.trim()
            : "fixed";
        this.quickAddDefaultTimeFixed = (quickAddDefaultTimeFixed != null && quickAddDefaultTimeFixed.matches("^\\d{2}:\\d{2}$"))
            ? quickAddDefaultTimeFixed
            : "09:00";
        this.quickAddDefaultTimeOffsetMinutes = quickAddDefaultTimeOffsetMinutes > 0
            ? Math.min(1440, quickAddDefaultTimeOffsetMinutes)
            : 60;
        this.defaultNotifyOffsets = defaultNotifyOffsets != null ? defaultNotifyOffsets : new ArrayList<>();
        this.topTasks = topTasks;
        this.activeTasks = activeTasks;
    }

    public String formatOverdueBadgeText() {
        if (overdueCount <= 0) return "";
        String breakdown = formatBreakdown(overdueDeadlineCount, overdueReminderCount);
        if (!breakdown.isEmpty()) {
            return overdueCount + " Terlambat/Terlewat (" + breakdown + ")";
        }
        return overdueCount + " Terlambat/Terlewat";
    }

    public static String formatBreakdown(int deadlineCount, int reminderCount) {
        if (deadlineCount > 0 && reminderCount > 0) {
            return deadlineCount + " DL · " + reminderCount + " Rem";
        }
        if (deadlineCount > 0) {
            return deadlineCount + " DL";
        }
        if (reminderCount > 0) {
            return reminderCount + " Rem";
        }
        return "";
    }

    public String[] resolveDefaultDateTime() {
        java.text.SimpleDateFormat dateFmt = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US);
        java.util.Calendar now = java.util.Calendar.getInstance();
        if ("fixed".equals(quickAddDefaultTimeMode)) {
            String fixed = (quickAddDefaultTimeFixed != null && quickAddDefaultTimeFixed.matches("^\\d{2}:\\d{2}$"))
                ? quickAddDefaultTimeFixed
                : "09:00";
            return new String[]{ dateFmt.format(now.getTime()), fixed };
        }
        int offsetMinutes = 0;
        if ("plus_1h".equals(quickAddDefaultTimeMode)) offsetMinutes = 60;
        else if ("plus_2h".equals(quickAddDefaultTimeMode)) offsetMinutes = 120;
        else if ("plus_3h".equals(quickAddDefaultTimeMode)) offsetMinutes = 180;
        else if ("custom_offset".equals(quickAddDefaultTimeMode)) {
            offsetMinutes = Math.max(1, Math.min(1440, quickAddDefaultTimeOffsetMinutes));
        }
        now.add(java.util.Calendar.MINUTE, offsetMinutes);
        String timeStr = String.format(
            java.util.Locale.US,
            "%02d:%02d",
            now.get(java.util.Calendar.HOUR_OF_DAY),
            now.get(java.util.Calendar.MINUTE)
        );
        return new String[]{ dateFmt.format(now.getTime()), timeStr };
    }

    public List<String> getSubcategories(String catName) {
        if (catName == null || catName.trim().isEmpty()) return new ArrayList<>();
        List<String> direct = categorySubcategories.get(catName);
        if (direct != null) return direct;
        for (Map.Entry<String, List<String>> entry : categorySubcategories.entrySet()) {
            if (entry.getKey().equalsIgnoreCase(catName)) {
                return entry.getValue();
            }
        }
        return new ArrayList<>();
    }

    public List<String> getCategoryTags(String catName) {
        if (catName == null || catName.trim().isEmpty()) return new ArrayList<>();
        List<String> direct = categoryTags.get(catName);
        if (direct != null) return direct;
        for (Map.Entry<String, List<String>> entry : categoryTags.entrySet()) {
            if (entry.getKey().equalsIgnoreCase(catName)) {
                return entry.getValue();
            }
        }
        return new ArrayList<>();
    }

    public String getCategoryColorHex(String catName) {
        if (catName == null || catName.trim().isEmpty()) return "#64748B";
        String direct = categoryColors.get(catName);
        if (direct != null && !direct.isEmpty()) return direct;
        for (Map.Entry<String, String> entry : categoryColors.entrySet()) {
            if (entry.getKey().equalsIgnoreCase(catName)) {
                return entry.getValue();
            }
        }
        return "#64748B";
    }

    public static WidgetSnapshotData empty() {
        return new WidgetSnapshotData(
            "",
            0,
            0,
            0,
            0,
            new ArrayList<>(),
            new LinkedHashMap<>(),
            new LinkedHashMap<String, List<String>>(),
            new ArrayList<>(),
            new ArrayList<>()
        );
    }

    public static WidgetSnapshotData parse(String json) {
        if (json == null || json.trim().isEmpty()) {
            return empty();
        }
        try {
            JSONObject obj = new JSONObject(json);
            String todayStr = obj.optString("todayStr", "");
            int todayCount = obj.optInt("todayActiveCount", 0);
            int overdueCount = obj.optInt("overdueCount", 0);
            int overdueDeadlineCount = obj.optInt("overdueDeadlineCount", 0);
            int overdueReminderCount = obj.optInt("overdueReminderCount", 0);
            int inboxCount = obj.optInt("inboxPendingCount", 0);

            List<String> cats = new ArrayList<>();
            JSONArray catArr = obj.optJSONArray("categories");
            if (catArr != null) {
                for (int i = 0; i < catArr.length(); i++) {
                    String name = catArr.optString(i, "").trim();
                    if (!name.isEmpty()) {
                        cats.add(name);
                    }
                }
            }

            Map<String, String> catColors = new LinkedHashMap<>();
            JSONObject colorObj = obj.optJSONObject("categoryColors");
            if (colorObj != null) {
                Iterator<String> keys = colorObj.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    String val = colorObj.optString(key, "").trim();
                    if (!key.isEmpty() && !val.isEmpty()) {
                        catColors.put(key, val);
                    }
                }
            }

            Map<String, List<String>> catSubs = new LinkedHashMap<>();
            JSONObject subObj = obj.optJSONObject("categorySubcategories");
            if (subObj != null) {
                Iterator<String> keys = subObj.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    JSONArray sArr = subObj.optJSONArray(key);
                    if (!key.isEmpty() && sArr != null) {
                        List<String> sList = new ArrayList<>();
                        for (int j = 0; j < sArr.length(); j++) {
                            String subName = sArr.optString(j, "").trim();
                            if (!subName.isEmpty()) {
                                sList.add(subName);
                            }
                        }
                        if (!sList.isEmpty()) {
                            catSubs.put(key, sList);
                        }
                    }
                }
            }

            Map<String, List<String>> catTags = new LinkedHashMap<>();
            JSONObject catTagsObj = obj.optJSONObject("categoryTags");
            if (catTagsObj != null) {
                Iterator<String> keys = catTagsObj.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    JSONArray tArr = catTagsObj.optJSONArray(key);
                    if (!key.isEmpty() && tArr != null) {
                        List<String> tList = new ArrayList<>();
                        for (int j = 0; j < tArr.length() && tList.size() < QuickTaskParser.MAX_TAGS; j++) {
                            String tg = QuickTaskParser.normalizeTag(tArr.optString(j, ""));
                            if (!tg.isEmpty() && !tList.contains(tg)) {
                                tList.add(tg);
                            }
                        }
                        if (!tList.isEmpty()) {
                            catTags.put(key, tList);
                        }
                    }
                }
            }

            List<String> tags = new ArrayList<>();
            JSONArray tagArr = obj.optJSONArray("knownTags");
            if (tagArr != null) {
                for (int i = 0; i < tagArr.length(); i++) {
                    String tg = tagArr.optString(i, "").trim().toLowerCase(java.util.Locale.ROOT);
                    if (!tg.isEmpty() && !tags.contains(tg)) {
                        tags.add(tg);
                    }
                }
            }

            String defTimeMode = obj.optString("quickAddDefaultTimeMode", "fixed").trim();
            if (defTimeMode.isEmpty()) defTimeMode = "fixed";
            String defTimeFixed = obj.optString("quickAddDefaultTimeFixed", "09:00").trim();
            if (!defTimeFixed.matches("^\\d{2}:\\d{2}$")) defTimeFixed = "09:00";
            int defTimeOffset = obj.optInt("quickAddDefaultTimeOffsetMinutes", 60);
            if (defTimeOffset < 1 || defTimeOffset > 1440) defTimeOffset = 60;

            List<String> defNotifyOffsets = new ArrayList<>();
            JSONArray defNotifyArr = obj.optJSONArray("defaultNotifyOffsets");
            if (defNotifyArr != null) {
                for (int i = 0; i < Math.min(20, defNotifyArr.length()); i++) {
                    String off = defNotifyArr.optString(i, "").trim();
                    if (!off.isEmpty() && !defNotifyOffsets.contains(off)) {
                        defNotifyOffsets.add(off);
                    }
                }
            }

            List<WidgetTaskRow> top = parseRows(obj.optJSONArray("topTasks"), catColors);
            List<WidgetTaskRow> active = parseRows(obj.optJSONArray("activeTasks"), catColors);
            if (active.isEmpty() && !top.isEmpty()) {
                active = new ArrayList<>(top);
            }
            int activeCount = obj.has("activeCount") ? obj.optInt("activeCount", active.size()) : active.size();
            return new WidgetSnapshotData(
                todayStr,
                todayCount,
                overdueCount,
                overdueDeadlineCount,
                overdueReminderCount,
                inboxCount,
                activeCount,
                cats,
                catColors,
                catSubs,
                catTags,
                tags,
                defTimeMode,
                defTimeFixed,
                defTimeOffset,
                defNotifyOffsets,
                top,
                active
            );
        } catch (Exception ignored) {
            return empty();
        }
    }

    private static List<WidgetTaskRow> parseRows(JSONArray arr, Map<String, String> catColors) {
        List<WidgetTaskRow> rows = new ArrayList<>();
        if (arr == null) return rows;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject item = arr.optJSONObject(i);
            if (item == null) continue;
            String cat = item.optString("category", "Umum");
            String catColor = item.optString("categoryColor", "");
            if (catColor.isEmpty() && catColors != null) {
                for (Map.Entry<String, String> e : catColors.entrySet()) {
                    if (e.getKey().equalsIgnoreCase(cat)) {
                        catColor = e.getValue();
                        break;
                    }
                }
            }
            String schedDate = item.isNull("scheduleDate") ? "" : item.optString("scheduleDate", "");
            boolean hasDl = item.has("hasDeadline")
                ? item.optBoolean("hasDeadline", !schedDate.isEmpty())
                : !schedDate.isEmpty();
            boolean hasRem = item.optBoolean("hasReminder", false);
            rows.add(new WidgetTaskRow(
                item.optString("id", ""),
                item.optString("title", ""),
                item.optString("description", ""),
                cat,
                catColor,
                item.optString("subcategory", ""),
                item.optString("priority", "medium"),
                schedDate,
                item.isNull("scheduleTime") ? "" : item.optString("scheduleTime", ""),
                item.optBoolean("isOverdue", false),
                hasDl,
                hasRem,
                item.optString("createdAt", "")
            ));
        }
        return rows;
    }
}
