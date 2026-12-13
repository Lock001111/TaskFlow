package com.taskflowpro.app.widget;

public class WidgetDisplayItem {
    public final boolean isHeader;
    public final String headerTitle;
    public final int headerCount;
    public final WidgetTaskRow task;

    private WidgetDisplayItem(boolean isHeader, String headerTitle, int headerCount, WidgetTaskRow task) {
        this.isHeader = isHeader;
        this.headerTitle = headerTitle;
        this.headerCount = headerCount;
        this.task = task;
    }

    public static WidgetDisplayItem header(String title, int count) {
        return new WidgetDisplayItem(true, title != null ? title : "", count, null);
    }

    public static WidgetDisplayItem task(WidgetTaskRow row) {
        return new WidgetDisplayItem(false, "", 0, row);
    }
}
