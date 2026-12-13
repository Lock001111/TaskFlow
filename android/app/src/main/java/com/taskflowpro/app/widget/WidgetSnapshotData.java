package com.taskflowpro.app.widget;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

public class WidgetSnapshotData {
    public final String todayStr;
    public final int todayActiveCount;
    public final int overdueCount;
    public final int inboxPendingCount;
    public final int activeCount;
    public final List<String> categories;
    public final List<WidgetTaskRow> topTasks;
    public final List<WidgetTaskRow> activeTasks;

    public WidgetSnapshotData(
        String todayStr,
        int todayActiveCount,
        int overdueCount,
        int inboxPendingCount,
        int activeCount,
        List<String> categories,
        List<WidgetTaskRow> topTasks,
        List<WidgetTaskRow> activeTasks
    ) {
        this.todayStr = todayStr != null ? todayStr : "";
        this.todayActiveCount = todayActiveCount;
        this.overdueCount = overdueCount;
        this.inboxPendingCount = inboxPendingCount;
        this.activeCount = activeCount;
        this.categories = categories != null ? categories : new ArrayList<>();
        this.topTasks = topTasks;
        this.activeTasks = activeTasks;
    }

    public static WidgetSnapshotData empty() {
        return new WidgetSnapshotData("", 0, 0, 0, 0, new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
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

            List<WidgetTaskRow> top = parseRows(obj.optJSONArray("topTasks"));
            List<WidgetTaskRow> active = parseRows(obj.optJSONArray("activeTasks"));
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
                top,
                active
            );
        } catch (Exception ignored) {
            return empty();
        }
    }

    private static List<WidgetTaskRow> parseRows(JSONArray arr) {
        List<WidgetTaskRow> rows = new ArrayList<>();
        if (arr == null) return rows;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject item = arr.optJSONObject(i);
            if (item == null) continue;
            String schedDate = item.isNull("scheduleDate") ? "" : item.optString("scheduleDate", "");
            boolean hasDl = item.has("hasDeadline")
                ? item.optBoolean("hasDeadline", !schedDate.isEmpty())
                : !schedDate.isEmpty();
            boolean hasRem = item.optBoolean("hasReminder", false);
            rows.add(new WidgetTaskRow(
                item.optString("id", ""),
                item.optString("title", ""),
                item.optString("category", "Umum"),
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
