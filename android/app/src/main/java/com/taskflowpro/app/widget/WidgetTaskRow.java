package com.taskflowpro.app.widget;

import android.graphics.Color;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;

public class WidgetTaskRow {
    public final String id;
    public final String title;
    public final String description;
    public final String category;
    public final String categoryColor;
    public final String subcategory;
    public final String priority;
    public final String scheduleDate;
    public final String scheduleTime;
    public final boolean isOverdue;
    public final boolean hasDeadline;
    public final boolean hasReminder;
    public final String createdAt;

    public WidgetTaskRow(
        String id,
        String title,
        String description,
        String category,
        String categoryColor,
        String subcategory,
        String priority,
        String scheduleDate,
        String scheduleTime,
        boolean isOverdue,
        boolean hasDeadline,
        boolean hasReminder,
        String createdAt
    ) {
        this.id = id != null ? id : "";
        this.title = title != null && !title.isEmpty() ? title : "Tanpa Judul";
        this.description = description != null ? description : "";
        this.category = category != null && !category.isEmpty() ? category : "Umum";
        this.categoryColor = categoryColor != null ? categoryColor : "";
        this.subcategory = subcategory != null ? subcategory : "";
        this.priority = priority != null ? priority : "medium";
        this.scheduleDate = scheduleDate != null ? scheduleDate : "";
        this.scheduleTime = scheduleTime != null ? scheduleTime : "";
        this.isOverdue = isOverdue;
        this.hasDeadline = hasDeadline;
        this.hasReminder = hasReminder;
        this.createdAt = createdAt != null ? createdAt : "";
    }

    public CharSequence formatTitleWithDescription(boolean isDark) {
        if (description == null || description.trim().isEmpty()) {
            return title;
        }
        String cleanDesc = description.replaceAll("\\s+", " ").trim();
        if (cleanDesc.isEmpty()) {
            return title;
        }
        String snippet = cleanDesc.length() > 72 ? cleanDesc.substring(0, 72) + "…" : cleanDesc;
        String displayTitle = title.length() > 26 ? title.substring(0, 25) + "…" : title;

        SpannableStringBuilder ssb = new SpannableStringBuilder();
        ssb.append(displayTitle);
        int start = ssb.length();
        ssb.append(" — ").append(snippet);
        int end = ssb.length();
        ssb.setSpan(
            new ForegroundColorSpan(Color.parseColor(isDark ? "#94A3B8" : "#64748B")),
            start,
            end,
            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
        );
        ssb.setSpan(
            new RelativeSizeSpan(0.84f),
            start,
            end,
            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
        );
        return ssb;
    }

    public String formatMeta() {
        StringBuilder sb = new StringBuilder();
        if (isOverdue) {
            if (hasReminder && !hasDeadline) {
                sb.append("Terlewat (Rem)");
            } else {
                sb.append("Terlambat");
            }
        } else if (hasReminder && !hasDeadline && !scheduleDate.isEmpty()) {
            sb.append("Reminder");
        }
        if (!category.isEmpty()) {
            if (sb.length() > 0) sb.append(" · ");
            sb.append(category);
            if (!subcategory.isEmpty()) {
                sb.append(" / ").append(subcategory);
            }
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
            String tag = (hasReminder && !hasDeadline) ? "Terlewat" : "Terlambat";
            return !scheduleTime.isEmpty() ? tag + " " + scheduleTime : tag;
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
