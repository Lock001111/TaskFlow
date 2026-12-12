package com.taskflowpro.app.widget;

public class WidgetTaskRow {
    public final String id;
    public final String title;
    public final String category;
    public final String subcategory;
    public final String priority;
    public final String scheduleDate;
    public final String scheduleTime;
    public final boolean isOverdue;

    public WidgetTaskRow(
        String id,
        String title,
        String category,
        String subcategory,
        String priority,
        String scheduleDate,
        String scheduleTime,
        boolean isOverdue
    ) {
        this.id = id != null ? id : "";
        this.title = title != null && !title.isEmpty() ? title : "Tanpa Judul";
        this.category = category != null && !category.isEmpty() ? category : "Umum";
        this.subcategory = subcategory != null ? subcategory : "";
        this.priority = priority != null ? priority : "medium";
        this.scheduleDate = scheduleDate != null ? scheduleDate : "";
        this.scheduleTime = scheduleTime != null ? scheduleTime : "";
        this.isOverdue = isOverdue;
    }

    public String formatMeta() {
        StringBuilder sb = new StringBuilder();
        if (isOverdue) {
            sb.append("Terlambat");
        }
        if (!category.isEmpty()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(category);
        }
        if (!scheduleDate.isEmpty() || !scheduleTime.isEmpty()) {
            if (sb.length() > 0) sb.append(" · ");
            if (scheduleDate.length() >= 10) {
                sb.append(scheduleDate.substring(8, 10)).append("/").append(scheduleDate.substring(5, 7));
            } else if (!scheduleDate.isEmpty()) {
                sb.append(scheduleDate);
            }
            if (!scheduleTime.isEmpty()) {
                if (!scheduleDate.isEmpty()) sb.append(" ");
                sb.append(scheduleTime);
            }
        }
        return sb.toString();
    }

    public String formatCompactMeta() {
        if (isOverdue) {
            return !scheduleTime.isEmpty() ? "Telat " + scheduleTime : "Terlambat";
        }
        if (!scheduleTime.isEmpty()) {
            return scheduleTime;
        }
        if (scheduleDate.length() >= 10) {
            return scheduleDate.substring(8, 10) + "/" + scheduleDate.substring(5, 7);
        }
        return category;
    }
}
