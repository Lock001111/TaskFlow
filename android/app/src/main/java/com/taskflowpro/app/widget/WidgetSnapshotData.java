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
    public final int inboxPendingCount;
    public final int activeCount;
    public final List<String> categories;
    public final Map<String, String> categoryColors;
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
        this.todayStr = todayStr != null ? todayStr : "";
        this.todayActiveCount = todayActiveCount;
        this.overdueCount = overdueCount;
        this.inboxPendingCount = inboxPendingCount;
        this.activeCount = activeCount;
        this.categories = categories != null ? categories : new ArrayList<>();
        this.categoryColors = categoryColors != null ? categoryColors : new LinkedHashMap<>();
        this.topTasks = topTasks;
        this.activeTasks = activeTasks;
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
                inboxCount,
                activeCount,
                cats,
                catColors,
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
