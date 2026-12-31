package com.taskflowpro.app.widget;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import com.taskflowpro.app.MainActivity;
import com.taskflowpro.app.R;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class WidgetPrefs {
    private static final String PREFS_NAME = "TaskFlowWidgetPrefs";
    private static final String CAPACITOR_PREFS = "CapacitorStorage";
    private static final String SNAPSHOT_KEY = "snapshot_json";
    private static final String PENDING_WIDGET_TASKS_KEY = "pending_widget_tasks_json";
    private static final String PENDING_CLOUD_SYNC_KEY = "pending_cloud_sync_json";
    private static final String SYNCED_WIDGET_IDS_KEY = "synced_widget_task_ids_json";
    private static final String PENDING_WIDGET_COMPLETE_KEY = "pending_widget_complete_json";
    private static final String PENDING_CLOUD_COMPLETE_KEY = "pending_cloud_complete_json";
    private static final String SYNCED_COMPLETE_META_KEY = "synced_widget_complete_meta_json";
    private static final String CLOUD_AUTH_KEY = "cloud_auth_session_json";
    private static final String LAST_SYNC_AT_MS_KEY = "last_sync_at_ms";
    private static final String LAST_SYNC_STATUS_KEY = "last_sync_status";
    private static final String AUTH_EXPIRED_NOTIF_SENT_MS_KEY = "auth_expired_notif_sent_ms";
    private static final long AUTH_EXPIRED_NOTIF_COOLDOWN_MS = 24L * 60L * 60L * 1000L;
    private static final String AUTH_SYNC_CHANNEL_ID = "taskflow_account_sync";
    private static final int AUTH_EXPIRED_NOTIF_ID = 74902;
    private static final String CAPACITOR_SNAPSHOT_KEY = "TaskFlowPro_WidgetSnapshot_v1";

    public static final String SYNC_STATUS_CLOUD = "cloud";
    public static final String SYNC_STATUS_APP = "app";
    public static final String SYNC_STATUS_OFFLINE = "offline";
    public static final String SYNC_STATUS_AUTH_EXPIRED = "auth_expired";

    public static final String FILTER_FOCUS = "focus";
    public static final String FILTER_ALL = "all";
    public static final String FILTER_OVERDUE = "overdue";

    public static final String THEME_SYSTEM = "system";
    public static final String THEME_LIGHT = "light";
    public static final String THEME_DARK = "dark";

    public static final String GROUP_NONE = "none";
    public static final String GROUP_CATEGORY = "category";
    public static final String GROUP_PRIORITY = "priority";
    public static final String GROUP_SCHEDULE = "schedule";

    public static final String SORT_DUE_ASC = "dueAsc";
    public static final String SORT_DUE_DESC = "dueDesc";
    public static final String SORT_PRIORITY_DESC = "priorityDesc";
    public static final String SORT_TITLE_ASC = "titleAsc";

    public static final String GROUP_SEL_ALL_BY_CAT = "__group_category__";
    public static final String GROUP_SEL_PRIORITY = "__group_priority__";
    public static final String GROUP_SEL_SCHEDULE = "__group_schedule__";
    public static final String GROUP_SEL_TODAY = "__today__";
    public static final String GROUP_SEL_OVERDUE = "__overdue__";
    public static final String GROUP_SEL_CAT_PREFIX = "cat:";

    public static class GroupOption {
        public final String key;
        public final String label;
        public final int count;

        public GroupOption(String key, String label, int count) {
            this.key = key;
            this.label = label;
            this.count = count;
        }
    }

    private static final Object PREFS_LOCK = new Object();
    private static final ExecutorService WIDGET_UPDATE_EXECUTOR = Executors.newSingleThreadExecutor();
    private static volatile String cachedSnapshotSig = null;

    private WidgetPrefs() {}

    public static String formatUtcIso(Date date) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(date != null ? date : new Date());
    }

    public static String formatUtcIsoMillis(Date date) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(date != null ? date : new Date());
    }

    public static String makeSafeHistoryId(String taskId, long epochMs) {
        String base = (taskId != null ? taskId : "tsk").replaceAll("[^a-zA-Z0-9_\\-]", "_");
        if (base.length() > 80) base = base.substring(0, 80);
        return "wqh_" + base + "_" + epochMs;
    }

    private static boolean isDeadlinePastNow(String schedDate, String schedTime, String todayStr, String nowTimeStr) {
        if (schedDate == null || schedDate.isEmpty()) return false;
        int cmp = schedDate.compareTo(todayStr);
        if (cmp < 0) return true;
        if (cmp > 0) return false;
        String safeTime = (schedTime != null && schedTime.matches("^\\d{2}:\\d{2}$")) ? schedTime : "09:00";
        return safeTime.compareTo(nowTimeStr) < 0;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static boolean hasPendingWidgetTasks(Context context) {
        if (context == null) return false;
        synchronized (PREFS_LOCK) {
            try {
                String raw = prefs(context).getString(PENDING_WIDGET_TASKS_KEY, "[]");
                if (raw == null || raw.trim().isEmpty() || "[]".equals(raw.trim())) return false;
                return new JSONArray(raw).length() > 0;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static boolean hasPendingWidgetCompletions(Context context) {
        if (context == null) return false;
        synchronized (PREFS_LOCK) {
            try {
                String raw = prefs(context).getString(PENDING_WIDGET_COMPLETE_KEY, "[]");
                if (raw == null || raw.trim().isEmpty() || "[]".equals(raw.trim())) return false;
                return new JSONArray(raw).length() > 0;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private static String snapshotComparisonSignature(JSONObject obj) {
        if (obj == null) return "";
        try {
            Object prevGen = obj.opt("generatedAt");
            obj.remove("generatedAt");
            String sig = obj.toString();
            if (prevGen != null && prevGen != JSONObject.NULL) {
                obj.put("generatedAt", prevGen);
            }
            return sig;
        } catch (Exception ignored) {
            return obj.toString();
        }
    }

    public static void saveSnapshotJson(Context context, String json) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        boolean shouldBroadcast = false;
        boolean clearing = json == null || json.trim().isEmpty();

        synchronized (PREFS_LOCK) {
            if (!clearing && (hasPendingWidgetTasks(appCtx) || hasPendingWidgetCompletions(appCtx))) {
                return;
            }
            SharedPreferences p = prefs(appCtx);
            SharedPreferences.Editor editor = p.edit();
            if (clearing) {
                cachedSnapshotSig = "";
                editor.remove(SNAPSHOT_KEY)
                    .remove(LAST_SYNC_AT_MS_KEY)
                    .remove(LAST_SYNC_STATUS_KEY)
                    .remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY)
                    .apply();
                shouldBroadcast = true;
            } else {
                long nowMs = System.currentTimeMillis();
                try {
                    if (cachedSnapshotSig == null) {
                        String oldRaw = p.getString(SNAPSHOT_KEY, null);
                        cachedSnapshotSig = (oldRaw != null && !oldRaw.trim().isEmpty())
                            ? snapshotComparisonSignature(new JSONObject(oldRaw))
                            : "";
                    }
                    String nextSig = snapshotComparisonSignature(new JSONObject(json));
                    String prevStatus = p.getString(LAST_SYNC_STATUS_KEY, "");
                    editor.putString(SNAPSHOT_KEY, json)
                        .putLong(LAST_SYNC_AT_MS_KEY, nowMs)
                        .putString(LAST_SYNC_STATUS_KEY, SYNC_STATUS_APP)
                        .remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY)
                        .apply();
                    if (!nextSig.equals(cachedSnapshotSig) || !SYNC_STATUS_APP.equals(prevStatus)) {
                        cachedSnapshotSig = nextSig;
                        shouldBroadcast = true;
                    }
                } catch (Exception ignored) {
                    cachedSnapshotSig = null;
                    editor.putString(SNAPSHOT_KEY, json)
                        .putLong(LAST_SYNC_AT_MS_KEY, nowMs)
                        .putString(LAST_SYNC_STATUS_KEY, SYNC_STATUS_APP)
                        .remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY)
                        .apply();
                    shouldBroadcast = true;
                }
            }
        }

        if (!clearing) {
            cancelAuthExpiredNotification(appCtx);
        }
        if (shouldBroadcast) {
            broadcastUpdateAllWidgetsAsync(appCtx);
        }
    }

    public static boolean savePulledSnapshotJson(Context context, JSONObject pulledSnap) {
        if (context == null || pulledSnap == null) return false;
        final Context appCtx = context.getApplicationContext();
        boolean changed = false;

        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(appCtx);
            try {
                // Merge any still-unconsumed local pending widget tasks not yet in Firestore response
                String rawPending = p.getString(PENDING_WIDGET_TASKS_KEY, "[]");
                JSONArray pendingArr = new JSONArray(rawPending != null ? rawPending : "[]");
                if (pendingArr.length() > 0) {
                    JSONArray pulledActive = pulledSnap.optJSONArray("activeTasks");
                    if (pulledActive == null) pulledActive = new JSONArray();
                    JSONArray pulledTop = pulledSnap.optJSONArray("topTasks");
                    if (pulledTop == null) pulledTop = new JSONArray();

                    java.util.Set<String> existingIds = new java.util.HashSet<>();
                    for (int i = 0; i < pulledActive.length(); i++) {
                        JSONObject r = pulledActive.optJSONObject(i);
                        if (r != null) {
                            String id = r.optString("id", "");
                            if (!id.isEmpty()) existingIds.add(id);
                        }
                    }

                    JSONObject catColors = pulledSnap.optJSONObject("categoryColors");
                    String todayStr = pulledSnap.optString(
                        "todayStr",
                        new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date())
                    );
                    int activeCount = pulledSnap.optInt("activeCount", pulledActive.length());
                    int inboxPending = pulledSnap.optInt("inboxPendingCount", 0);
                    int todayCount = pulledSnap.optInt("todayActiveCount", pulledTop.length());

                    JSONArray extraActive = new JSONArray();
                    JSONArray extraTop = new JSONArray();
                    for (int i = pendingArr.length() - 1; i >= 0; i--) {
                        JSONObject pt = pendingArr.optJSONObject(i);
                        if (pt == null) continue;
                        String tid = pt.optString("id", "");
                        if (tid.isEmpty() || existingIds.contains(tid)) continue;

                        String cat = pt.optString("category", "Umum");
                        String catColor = catColors != null ? catColors.optString(cat, "") : "";
                        if (catColor.isEmpty()) catColor = "#64748B";
                        boolean hasDl = pt.optBoolean("hasDeadline", false) && !pt.isNull("dueDate");
                        boolean hasRem = !hasDl && pt.optBoolean("hasReminder", false) && !pt.isNull("reminderDate");
                        String schedDate = hasDl
                            ? pt.optString("dueDate", "")
                            : (hasRem ? pt.optString("reminderDate", "") : "");
                        String schedTime = hasDl
                            ? pt.optString("dueTime", "")
                            : (hasRem ? pt.optString("reminderTime", "") : "");
                        String nowTimeStr = new SimpleDateFormat("HH:mm", Locale.US).format(new Date());
                        boolean isPendingOverdue =
                            (hasDl && !schedDate.isEmpty() && isDeadlinePastNow(schedDate, schedTime, todayStr, nowTimeStr))
                            || (hasRem && !schedDate.isEmpty() && schedDate.compareTo(todayStr) < 0);

                        JSONObject rowObj = new JSONObject();
                        rowObj.put("id", tid);
                        rowObj.put("title", pt.optString("title", "Tanpa Judul"));
                        rowObj.put("description", "");
                        rowObj.put("category", cat);
                        rowObj.put("categoryColor", catColor);
                        rowObj.put("subcategory", pt.optString("subcategory", ""));
                        rowObj.put("priority", pt.optString("priority", "medium"));
                        rowObj.put("scheduleDate", !schedDate.isEmpty() ? schedDate : JSONObject.NULL);
                        rowObj.put("scheduleTime", (!schedDate.isEmpty() && !schedTime.isEmpty()) ? schedTime : JSONObject.NULL);
                        rowObj.put("isOverdue", isPendingOverdue);
                        rowObj.put("hasDeadline", hasDl);
                        rowObj.put("hasReminder", hasRem);
                        rowObj.put("createdAt", pt.optString("createdAt", ""));

                        extraActive.put(rowObj);
                        activeCount++;
                        inboxPending++;
                        if (!schedDate.isEmpty() && todayStr.equals(schedDate)) {
                            extraTop.put(rowObj);
                            todayCount++;
                        }
                    }

                    if (extraActive.length() > 0) {
                        JSONArray mergedActive = new JSONArray();
                        for (int i = 0; i < extraActive.length(); i++) mergedActive.put(extraActive.get(i));
                        for (int i = 0; i < pulledActive.length(); i++) mergedActive.put(pulledActive.get(i));
                        pulledSnap.put("activeTasks", mergedActive);
                        pulledSnap.put("activeCount", activeCount);
                        pulledSnap.put("inboxPendingCount", inboxPending);
                    }
                    if (extraTop.length() > 0) {
                        JSONArray mergedTop = new JSONArray();
                        for (int i = 0; i < extraTop.length(); i++) mergedTop.put(extraTop.get(i));
                        for (int i = 0; i < pulledTop.length(); i++) mergedTop.put(pulledTop.get(i));
                        pulledSnap.put("topTasks", mergedTop);
                        pulledSnap.put("todayActiveCount", todayCount);
                    }
                }

                // Filter out tasks already checked off on the widget awaiting cloud sync/app consumption
                java.util.Set<String> pendingCompletedIds = new java.util.HashSet<>();
                JSONArray pWidgetComp = new JSONArray(p.getString(PENDING_WIDGET_COMPLETE_KEY, "[]"));
                for (int i = 0; i < pWidgetComp.length(); i++) {
                    JSONObject obj = pWidgetComp.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        pendingCompletedIds.add(obj.optString("id", ""));
                    }
                }
                JSONArray pCloudComp = new JSONArray(p.getString(PENDING_CLOUD_COMPLETE_KEY, "[]"));
                for (int i = 0; i < pCloudComp.length(); i++) {
                    JSONObject obj = pCloudComp.optJSONObject(i);
                    if (obj != null && !obj.optString("id", "").isEmpty()) {
                        pendingCompletedIds.add(obj.optString("id", ""));
                    }
                }
                if (!pendingCompletedIds.isEmpty()) {
                    JSONArray srcActive = pulledSnap.optJSONArray("activeTasks");
                    JSONArray filteredActive = new JSONArray();
                    int removedOverdue = 0;
                    int removedDl = 0;
                    int removedRem = 0;
                    if (srcActive != null) {
                        for (int i = 0; i < srcActive.length(); i++) {
                            JSONObject r = srcActive.optJSONObject(i);
                            if (r == null) continue;
                            if (pendingCompletedIds.contains(r.optString("id", ""))) {
                                if (r.optBoolean("isOverdue", false)) {
                                    removedOverdue++;
                                    if (r.optBoolean("hasReminder", false) && !r.optBoolean("hasDeadline", false)) {
                                        removedRem++;
                                    } else {
                                        removedDl++;
                                    }
                                }
                                continue;
                            }
                            filteredActive.put(r);
                        }
                        pulledSnap.put("activeTasks", filteredActive);
                        pulledSnap.put("activeCount", Math.max(0, pulledSnap.optInt("activeCount", srcActive.length()) - (srcActive.length() - filteredActive.length())));
                    }

                    JSONArray srcTop = pulledSnap.optJSONArray("topTasks");
                    JSONArray filteredTop = new JSONArray();
                    int removedTodayTop = 0;
                    if (srcTop != null) {
                        for (int i = 0; i < srcTop.length(); i++) {
                            JSONObject r = srcTop.optJSONObject(i);
                            if (r == null) continue;
                            if (pendingCompletedIds.contains(r.optString("id", ""))) {
                                if (!r.optBoolean("isOverdue", false)) {
                                    removedTodayTop++;
                                } else if (srcActive == null) {
                                    removedOverdue++;
                                    if (r.optBoolean("hasReminder", false) && !r.optBoolean("hasDeadline", false)) {
                                        removedRem++;
                                    } else {
                                        removedDl++;
                                    }
                                }
                                continue;
                            }
                            filteredTop.put(r);
                        }
                        pulledSnap.put("topTasks", filteredTop);
                        pulledSnap.put("todayActiveCount", Math.max(0, pulledSnap.optInt("todayActiveCount", srcTop.length()) - removedTodayTop));
                    }
                    if (removedOverdue > 0) {
                        pulledSnap.put("overdueCount", Math.max(0, pulledSnap.optInt("overdueCount", 0) - removedOverdue));
                    }
                    if (removedDl > 0) {
                        pulledSnap.put("overdueDeadlineCount", Math.max(0, pulledSnap.optInt("overdueDeadlineCount", 0) - removedDl));
                    }
                    if (removedRem > 0) {
                        pulledSnap.put("overdueReminderCount", Math.max(0, pulledSnap.optInt("overdueReminderCount", 0) - removedRem));
                    }
                }

                if (cachedSnapshotSig == null) {
                    String oldRaw = p.getString(SNAPSHOT_KEY, null);
                    cachedSnapshotSig = (oldRaw != null && !oldRaw.trim().isEmpty())
                        ? snapshotComparisonSignature(new JSONObject(oldRaw))
                        : "";
                }
                String nextSig = snapshotComparisonSignature(pulledSnap);
                String prevStatus = p.getString(LAST_SYNC_STATUS_KEY, "");
                long prevSyncAtMs = p.getLong(LAST_SYNC_AT_MS_KEY, 0L);
                long nowMs = System.currentTimeMillis();
                boolean labelMinuteChanged = (nowMs / 60_000L) != (prevSyncAtMs / 60_000L);

                p.edit()
                    .putString(SNAPSHOT_KEY, pulledSnap.toString())
                    .putLong(LAST_SYNC_AT_MS_KEY, nowMs)
                    .putString(LAST_SYNC_STATUS_KEY, SYNC_STATUS_CLOUD)
                    .remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY)
                    .apply();
                if (!nextSig.equals(cachedSnapshotSig) || !SYNC_STATUS_CLOUD.equals(prevStatus) || labelMinuteChanged) {
                    cachedSnapshotSig = nextSig;
                    changed = true;
                }
            } catch (Exception ignored) {
                return false;
            }
        }

        cancelAuthExpiredNotification(appCtx);
        if (changed) {
            broadcastUpdateAllWidgetsAsync(appCtx);
        }
        return changed;
    }

    public static void recordSyncStatus(Context context, String status, long atMs) {
        if (context == null || status == null || status.trim().isEmpty()) return;
        final Context appCtx = context.getApplicationContext();
        boolean changed;
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(appCtx);
            String prevStatus = p.getString(LAST_SYNC_STATUS_KEY, "");
            SharedPreferences.Editor editor = p.edit().putString(LAST_SYNC_STATUS_KEY, status);
            if (atMs > 0L) {
                editor.putLong(LAST_SYNC_AT_MS_KEY, atMs);
            }
            if (SYNC_STATUS_CLOUD.equals(status) || SYNC_STATUS_APP.equals(status)) {
                editor.remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY);
            }
            editor.apply();
            changed = !status.equals(prevStatus);
        }
        if (SYNC_STATUS_AUTH_EXPIRED.equals(status)) {
            WIDGET_UPDATE_EXECUTOR.execute(() -> maybeShowAuthExpiredNotification(appCtx));
        } else if (SYNC_STATUS_CLOUD.equals(status) || SYNC_STATUS_APP.equals(status)) {
            cancelAuthExpiredNotification(appCtx);
        }
        if (changed) {
            broadcastUpdateAllWidgetsAsync(appCtx);
        }
    }

    private static void cancelAuthExpiredNotification(Context context) {
        if (context == null) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(AUTH_EXPIRED_NOTIF_ID);
            }
        } catch (Exception ignored) {}
    }

    private static void maybeShowAuthExpiredNotification(Context context) {
        if (context == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                int perm = context.checkSelfPermission("android.permission.POST_NOTIFICATIONS");
                if (perm != PackageManager.PERMISSION_GRANTED) {
                    return;
                }
            }
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && !nm.areNotificationsEnabled()) {
                return;
            }

            long nowMs = System.currentTimeMillis();
            synchronized (PREFS_LOCK) {
                SharedPreferences p = prefs(context);
                if (!SYNC_STATUS_AUTH_EXPIRED.equals(p.getString(LAST_SYNC_STATUS_KEY, ""))) {
                    return;
                }
                long lastSentMs = p.getLong(AUTH_EXPIRED_NOTIF_SENT_MS_KEY, 0L);
                if (lastSentMs > 0L && (nowMs - lastSentMs) < AUTH_EXPIRED_NOTIF_COOLDOWN_MS) {
                    return;
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    AUTH_SYNC_CHANNEL_ID,
                    "Status Akun & Sinkronisasi",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Pemberitahuan saat sesi login Google terputus atau perlu masuk ulang");
                nm.createNotificationChannel(channel);
            }

            Intent openIntent = new Intent(
                Intent.ACTION_VIEW,
                Uri.parse("taskflowpro://open?view=settings&tab=sync&action=relogin"),
                context,
                MainActivity.class
            );
            openIntent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK |
                Intent.FLAG_ACTIVITY_CLEAR_TOP |
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            );
            PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                AUTH_EXPIRED_NOTIF_ID,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String title = "Sesi Google Terputus · Perlu Login Ulang";
            String body = "Aplikasi di HP sedang tidak login ke cloud. Ketuk untuk login ulang agar tugas HP dan PC tetap sinkron.";

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, AUTH_SYNC_CHANNEL_ID)
                : new Notification.Builder(context);

            builder
                .setSmallIcon(R.drawable.ic_stat_taskflow)
                .setColor(Color.parseColor("#E11D48"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

            nm.notify(AUTH_EXPIRED_NOTIF_ID, builder.build());

            synchronized (PREFS_LOCK) {
                prefs(context).edit().putLong(AUTH_EXPIRED_NOTIF_SENT_MS_KEY, nowMs).apply();
            }
        } catch (Exception ignored) {}
    }

    public static long getLastSyncAtMs(Context context) {
        if (context == null) return 0L;
        synchronized (PREFS_LOCK) {
            return prefs(context).getLong(LAST_SYNC_AT_MS_KEY, 0L);
        }
    }

    public static String getLastSyncStatus(Context context) {
        if (context == null) return "";
        synchronized (PREFS_LOCK) {
            String s = prefs(context).getString(LAST_SYNC_STATUS_KEY, "");
            return s != null ? s : "";
        }
    }

    public static String formatLastSyncLabel(Context context) {
        long atMs = getLastSyncAtMs(context);
        String status = getLastSyncStatus(context);
        if (atMs <= 0L) {
            if (SYNC_STATUS_AUTH_EXPIRED.equals(status)) return "Perlu login ulang";
            if (SYNC_STATUS_OFFLINE.equals(status)) return "Offline · Belum sinkron";
            return "Belum sinkron";
        }
        Date syncDate = new Date(atMs);
        String todayStr = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String syncDayStr = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(syncDate);
        String timePart = new SimpleDateFormat("HH:mm", Locale.US).format(syncDate);
        String base;
        if (todayStr.equals(syncDayStr)) {
            base = "Sinkron " + timePart;
        } else {
            String[] shortMonths = {
                "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
                "Jul", "Agu", "Sep", "Okt", "Nov", "Des"
            };
            java.util.Calendar cal = java.util.Calendar.getInstance();
            cal.setTime(syncDate);
            int day = cal.get(java.util.Calendar.DAY_OF_MONTH);
            int monthIdx = cal.get(java.util.Calendar.MONTH);
            String mLabel = (monthIdx >= 0 && monthIdx < 12) ? shortMonths[monthIdx] : "";
            base = "Sinkron " + day + " " + mLabel + " " + timePart;
        }
        if (SYNC_STATUS_AUTH_EXPIRED.equals(status)) {
            return base + " · Perlu login";
        }
        if (SYNC_STATUS_OFFLINE.equals(status)) {
            return base + " · Offline";
        }
        return base;
    }

    public static boolean rolloverSnapshotForNewDay(Context context) {
        if (context == null) return false;
        final Context appCtx = context.getApplicationContext();
        Date now = new Date();
        String todayStr = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now);
        String nowTimeStr = new SimpleDateFormat("HH:mm", Locale.US).format(now);
        boolean changed = false;

        synchronized (PREFS_LOCK) {
            try {
                SharedPreferences p = prefs(appCtx);
                String raw = p.getString(SNAPSHOT_KEY, null);
                if (raw == null || raw.trim().isEmpty()) {
                    raw = appCtx.getSharedPreferences(CAPACITOR_PREFS, Context.MODE_PRIVATE)
                        .getString(CAPACITOR_SNAPSHOT_KEY, null);
                }
                if (raw == null || raw.trim().isEmpty()) return false;

                JSONObject snap = new JSONObject(raw);
                String prevDay = snap.optString("todayStr", "");
                boolean dayChanged = !todayStr.equals(prevDay);
                boolean overdueStateChanged = false;

                int todayActiveCount = 0;
                int overdueCount = 0;
                int overdueDlCount = 0;
                int overdueRemCount = 0;

                List<JSONObject> focusRows = new ArrayList<>();
                JSONArray activeArr = snap.optJSONArray("activeTasks");
                if (activeArr != null) {
                    for (int i = 0; i < activeArr.length(); i++) {
                        JSONObject row = activeArr.optJSONObject(i);
                        if (row == null) continue;
                        String schedDate = row.isNull("scheduleDate") ? "" : row.optString("scheduleDate", "");
                        String schedTime = row.isNull("scheduleTime") ? "" : row.optString("scheduleTime", "");
                        boolean hasDl = row.has("hasDeadline")
                            ? row.optBoolean("hasDeadline", !schedDate.isEmpty())
                            : !schedDate.isEmpty();
                        boolean hasRem = row.optBoolean("hasReminder", false);
                        boolean prevOver = row.optBoolean("isOverdue", false);
                        boolean isOverdueDl = hasDl && !schedDate.isEmpty() && isDeadlinePastNow(schedDate, schedTime, todayStr, nowTimeStr);
                        boolean isMissedRem = !hasDl && hasRem && !schedDate.isEmpty() && schedDate.compareTo(todayStr) < 0;
                        boolean isOverdue = isOverdueDl || isMissedRem;
                        if (isOverdue != prevOver) {
                            overdueStateChanged = true;
                        }
                        row.put("isOverdue", isOverdue);
                        boolean isToday = !schedDate.isEmpty() && schedDate.equals(todayStr) && (hasDl || hasRem);
                        if (isOverdue) {
                            overdueCount++;
                            if (isOverdueDl) overdueDlCount++;
                            else overdueRemCount++;
                        }
                        if (isToday) {
                            todayActiveCount++;
                        }
                        if (isOverdue || isToday) {
                            focusRows.add(new JSONObject(row.toString()));
                        }
                    }
                    snap.put("activeTasks", activeArr);
                }

                if (!dayChanged && !overdueStateChanged) {
                    return false;
                }

                if (activeArr != null) {
                    Collections.sort(focusRows, new Comparator<JSONObject>() {
                        @Override
                        public int compare(JSONObject a, JSONObject b) {
                            boolean ao = a.optBoolean("isOverdue", false);
                            boolean bo = b.optBoolean("isOverdue", false);
                            if (ao != bo) return ao ? -1 : 1;
                            return Integer.compare(
                                priorityWeight(b.optString("priority", "medium")),
                                priorityWeight(a.optString("priority", "medium"))
                            );
                        }
                    });
                    JSONArray rebuiltTop = new JSONArray();
                    for (JSONObject r : focusRows) {
                        rebuiltTop.put(r);
                    }
                    snap.put("topTasks", rebuiltTop);
                } else {
                    JSONArray topArr = snap.optJSONArray("topTasks");
                    if (topArr != null) {
                        for (int i = 0; i < topArr.length(); i++) {
                            JSONObject row = topArr.optJSONObject(i);
                            if (row == null) continue;
                            String schedDate = row.isNull("scheduleDate") ? "" : row.optString("scheduleDate", "");
                            String schedTime = row.isNull("scheduleTime") ? "" : row.optString("scheduleTime", "");
                            boolean hasDl = row.has("hasDeadline")
                                ? row.optBoolean("hasDeadline", !schedDate.isEmpty())
                                : !schedDate.isEmpty();
                            boolean hasRem = row.optBoolean("hasReminder", false);
                            boolean isOverdueDl = hasDl && !schedDate.isEmpty() && isDeadlinePastNow(schedDate, schedTime, todayStr, nowTimeStr);
                            boolean isMissedRem = !hasDl && hasRem && !schedDate.isEmpty() && schedDate.compareTo(todayStr) < 0;
                            row.put("isOverdue", isOverdueDl || isMissedRem);
                        }
                        snap.put("topTasks", topArr);
                    }
                }

                snap.put("todayStr", todayStr);
                snap.put("todayActiveCount", todayActiveCount);
                snap.put("overdueCount", overdueCount);
                snap.put("overdueDeadlineCount", overdueDlCount);
                snap.put("overdueReminderCount", overdueRemCount);

                cachedSnapshotSig = snapshotComparisonSignature(snap);
                p.edit().putString(SNAPSHOT_KEY, snap.toString()).apply();
                changed = true;
            } catch (Exception ignored) {
                return false;
            }
        }

        if (changed) {
            broadcastUpdateAllWidgetsAsync(appCtx);
        }
        return changed;
    }

    public static void saveCloudAuthJson(Context context, String json) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        boolean triggerSync;
        synchronized (PREFS_LOCK) {
            SharedPreferences.Editor editor = prefs(appCtx).edit();
            if (json == null || json.trim().isEmpty()) {
                editor.remove(CLOUD_AUTH_KEY);
                editor.remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY);
                editor.remove(LAST_SYNC_STATUS_KEY);
            } else {
                editor.putString(CLOUD_AUTH_KEY, json);
                editor.remove(AUTH_EXPIRED_NOTIF_SENT_MS_KEY);
            }
            editor.apply();
            triggerSync = json != null && !json.trim().isEmpty() && hasPendingCloudSync(appCtx);
        }
        cancelAuthExpiredNotification(appCtx);
        if (triggerSync) {
            WidgetCloudSyncHelper.syncPendingAsync(appCtx);
        }
    }

    public static String getCloudAuthJson(Context context) {
        if (context == null) return null;
        synchronized (PREFS_LOCK) {
            return prefs(context).getString(CLOUD_AUTH_KEY, null);
        }
    }

    public static boolean hasPendingCloudSync(Context context) {
        if (context == null) return false;
        synchronized (PREFS_LOCK) {
            try {
                String raw = prefs(context).getString(PENDING_CLOUD_SYNC_KEY, "[]");
                if (raw != null && new JSONArray(raw).length() > 0) return true;
                String rawComp = prefs(context).getString(PENDING_CLOUD_COMPLETE_KEY, "[]");
                return rawComp != null && new JSONArray(rawComp).length() > 0;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static List<JSONObject> getPendingCloudSyncTasks(Context context) {
        List<JSONObject> list = new ArrayList<>();
        if (context == null) return list;
        synchronized (PREFS_LOCK) {
            try {
                String raw = prefs(context).getString(PENDING_CLOUD_SYNC_KEY, "[]");
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj != null) list.add(obj);
                }
            } catch (Exception ignored) {}
        }
        return list;
    }

    public static void markCloudSyncedTask(Context context, String taskId) {
        if (context == null || taskId == null || taskId.trim().isEmpty()) return;
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(context);
            try {
                JSONArray cloudQueue = new JSONArray(p.getString(PENDING_CLOUD_SYNC_KEY, "[]"));
                JSONArray nextCloudQueue = new JSONArray();
                for (int i = 0; i < cloudQueue.length(); i++) {
                    JSONObject obj = cloudQueue.optJSONObject(i);
                    if (obj != null && !taskId.equals(obj.optString("id", ""))) {
                        nextCloudQueue.put(obj);
                    }
                }

                JSONArray syncedIds = new JSONArray(p.getString(SYNCED_WIDGET_IDS_KEY, "[]"));
                boolean already = false;
                for (int i = 0; i < syncedIds.length(); i++) {
                    if (taskId.equals(syncedIds.optString(i, ""))) {
                        already = true;
                        break;
                    }
                }
                if (!already) {
                    syncedIds.put(taskId);
                }
                JSONArray trimmedIds = new JSONArray();
                int start = Math.max(0, syncedIds.length() - 100);
                for (int i = start; i < syncedIds.length(); i++) {
                    trimmedIds.put(syncedIds.get(i));
                }

                p.edit()
                    .putString(PENDING_CLOUD_SYNC_KEY, nextCloudQueue.toString())
                    .putString(SYNCED_WIDGET_IDS_KEY, trimmedIds.toString())
                    .apply();
            } catch (Exception ignored) {}
        }
    }

    public static List<JSONObject> getPendingCloudCompletions(Context context) {
        List<JSONObject> list = new ArrayList<>();
        if (context == null) return list;
        synchronized (PREFS_LOCK) {
            try {
                String raw = prefs(context).getString(PENDING_CLOUD_COMPLETE_KEY, "[]");
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj != null) list.add(obj);
                }
            } catch (Exception ignored) {}
        }
        return list;
    }

    public static void markCloudCompletedTask(Context context, String taskId, boolean regeneratedInCloud) {
        markCloudCompletedTask(context, taskId, regeneratedInCloud, false, "");
    }

    public static void markCloudCompletedTask(
        Context context,
        String taskId,
        boolean regeneratedInCloud,
        boolean historyWrittenInCloud,
        String historyId
    ) {
        if (context == null || taskId == null || taskId.trim().isEmpty()) return;
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(context);
            try {
                JSONArray queue = new JSONArray(p.getString(PENDING_CLOUD_COMPLETE_KEY, "[]"));
                JSONArray nextQueue = new JSONArray();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject obj = queue.optJSONObject(i);
                    if (obj != null && !taskId.equals(obj.optString("id", ""))) {
                        nextQueue.put(obj);
                    }
                }
                JSONObject meta = new JSONObject(p.getString(SYNCED_COMPLETE_META_KEY, "{}"));
                JSONObject info = new JSONObject()
                    .put("regeneratedInCloud", regeneratedInCloud)
                    .put("historyWrittenInCloud", historyWrittenInCloud);
                if (historyId != null && !historyId.trim().isEmpty()) {
                    info.put("historyId", historyId.trim());
                }
                meta.put(taskId, info);
                // Keep metadata map bounded to 100 keys
                if (meta.length() > 100) {
                    JSONArray keys = meta.names();
                    if (keys != null && keys.length() > 0) {
                        meta.remove(keys.optString(0));
                    }
                }
                p.edit()
                    .putString(PENDING_CLOUD_COMPLETE_KEY, nextQueue.toString())
                    .putString(SYNCED_COMPLETE_META_KEY, meta.toString())
                    .apply();
            } catch (Exception ignored) {}
        }
    }

    public static boolean recordCloudCompletionRetry(Context context, String taskId, int maxRetries) {
        if (context == null || taskId == null || taskId.trim().isEmpty()) return false;
        boolean dropped = false;
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(context);
            try {
                JSONArray queue = new JSONArray(p.getString(PENDING_CLOUD_COMPLETE_KEY, "[]"));
                JSONArray nextQueue = new JSONArray();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject obj = queue.optJSONObject(i);
                    if (obj == null) continue;
                    if (taskId.equals(obj.optString("id", ""))) {
                        int tries = obj.optInt("retryCount", 0) + 1;
                        if (tries >= Math.max(1, maxRetries)) {
                            dropped = true;
                            continue;
                        }
                        obj.put("retryCount", tries);
                    }
                    nextQueue.put(obj);
                }
                p.edit().putString(PENDING_CLOUD_COMPLETE_KEY, nextQueue.toString()).apply();
            } catch (Exception ignored) {}
        }
        return dropped;
    }

    public static WidgetSnapshotData loadSnapshot(Context context) {
        if (context == null) return WidgetSnapshotData.empty();
        String json = prefs(context).getString(SNAPSHOT_KEY, null);
        if (json == null || json.trim().isEmpty()) {
            SharedPreferences capPrefs = context.getSharedPreferences(CAPACITOR_PREFS, Context.MODE_PRIVATE);
            json = capPrefs.getString(CAPACITOR_SNAPSHOT_KEY, null);
        }
        return WidgetSnapshotData.parse(json);
    }

    public static void saveWidgetOptions(
        Context context,
        int appWidgetId,
        String filterMode,
        String themeMode,
        String groupBy,
        String sortBy,
        boolean showQuickAdd,
        boolean compactRows
    ) {
        String safeTheme = THEME_DARK.equals(themeMode)
            ? THEME_DARK
            : THEME_LIGHT.equals(themeMode)
            ? THEME_LIGHT
            : THEME_SYSTEM;
        prefs(context)
            .edit()
            .putString("filter_" + appWidgetId, filterMode != null ? filterMode : FILTER_FOCUS)
            .putString("theme_" + appWidgetId, safeTheme)
            .putString("group_" + appWidgetId, groupBy != null ? groupBy : GROUP_NONE)
            .putString("sort_" + appWidgetId, sortBy != null ? sortBy : SORT_DUE_ASC)
            .putBoolean("quick_add_" + appWidgetId, showQuickAdd)
            .putBoolean("compact_rows_" + appWidgetId, compactRows)
            .apply();
    }

    public static void setFilterMode(Context context, int appWidgetId, String filterMode) {
        prefs(context)
            .edit()
            .putString("filter_" + appWidgetId, filterMode != null ? filterMode : FILTER_FOCUS)
            .apply();
    }

    public static void setGroupSelection(Context context, int appWidgetId, String selection) {
        prefs(context)
            .edit()
            .putString("group_sel_" + appWidgetId, selection != null ? selection : GROUP_SEL_ALL_BY_CAT)
            .apply();
    }

    public static String getGroupSelection(Context context, int appWidgetId) {
        return prefs(context).getString("group_sel_" + appWidgetId, GROUP_SEL_ALL_BY_CAT);
    }

    public static String getFilterMode(Context context, int appWidgetId) {
        return prefs(context).getString("filter_" + appWidgetId, FILTER_FOCUS);
    }

    public static String getThemeMode(Context context, int appWidgetId) {
        return prefs(context).getString("theme_" + appWidgetId, THEME_SYSTEM);
    }

    public static boolean isDarkThemeActive(Context context, int appWidgetId) {
        String mode = getThemeMode(context, appWidgetId);
        if (THEME_DARK.equals(mode)) return true;
        if (THEME_LIGHT.equals(mode)) return false;
        int nightMask = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return nightMask == Configuration.UI_MODE_NIGHT_YES;
    }

    public static String getGroupBy(Context context, int appWidgetId) {
        return prefs(context).getString("group_" + appWidgetId, GROUP_NONE);
    }

    public static String getSortBy(Context context, int appWidgetId) {
        return prefs(context).getString("sort_" + appWidgetId, SORT_DUE_ASC);
    }

    public static boolean isShowQuickAdd(Context context, int appWidgetId) {
        return prefs(context).getBoolean("quick_add_" + appWidgetId, true);
    }

    public static boolean isCompactRows(Context context, int appWidgetId) {
        return prefs(context).getBoolean("compact_rows_" + appWidgetId, true);
    }

    public static void deleteWidgetPrefs(Context context, int appWidgetId) {
        prefs(context)
            .edit()
            .remove("filter_" + appWidgetId)
            .remove("theme_" + appWidgetId)
            .remove("group_" + appWidgetId)
            .remove("sort_" + appWidgetId)
            .remove("group_sel_" + appWidgetId)
            .remove("quick_add_" + appWidgetId)
            .remove("compact_rows_" + appWidgetId)
            .apply();
    }

    private static int priorityWeight(String priority) {
        if ("critical".equals(priority)) return 4;
        if ("high".equals(priority)) return 3;
        if ("low".equals(priority)) return 1;
        return 2;
    }

    private static String scheduleSortKey(WidgetTaskRow row) {
        if (row.scheduleDate == null || row.scheduleDate.isEmpty()) {
            return "9999-99-99 99:99";
        }
        String t = (row.scheduleTime != null && !row.scheduleTime.isEmpty()) ? row.scheduleTime : "23:59";
        return row.scheduleDate + " " + t;
    }

    private static void sortTasks(List<WidgetTaskRow> rows, final String sortBy) {
        if (rows == null || rows.size() <= 1) return;
        Collections.sort(rows, new Comparator<WidgetTaskRow>() {
            @Override
            public int compare(WidgetTaskRow a, WidgetTaskRow b) {
                if (SORT_TITLE_ASC.equals(sortBy)) {
                    int cmp = a.title.compareToIgnoreCase(b.title);
                    if (cmp != 0) return cmp;
                } else if (SORT_PRIORITY_DESC.equals(sortBy)) {
                    int pa = priorityWeight(a.priority);
                    int pb = priorityWeight(b.priority);
                    if (pa != pb) return Integer.compare(pb, pa);
                    int overCmp = Boolean.compare(b.isOverdue, a.isOverdue);
                    if (overCmp != 0) return overCmp;
                } else if (SORT_DUE_DESC.equals(sortBy)) {
                    boolean aHas = a.scheduleDate != null && !a.scheduleDate.isEmpty();
                    boolean bHas = b.scheduleDate != null && !b.scheduleDate.isEmpty();
                    if (aHas != bHas) return aHas ? -1 : 1;
                    int cmp = scheduleSortKey(b).compareTo(scheduleSortKey(a));
                    if (cmp != 0) return cmp;
                    return Integer.compare(priorityWeight(b.priority), priorityWeight(a.priority));
                }
                // Default: SORT_DUE_ASC (Overdue first, then earliest schedule, then highest priority)
                int overCmp = Boolean.compare(b.isOverdue, a.isOverdue);
                if (overCmp != 0) return overCmp;
                int schedCmp = scheduleSortKey(a).compareTo(scheduleSortKey(b));
                if (schedCmp != 0) return schedCmp;
                int prioCmp = Integer.compare(priorityWeight(b.priority), priorityWeight(a.priority));
                if (prioCmp != 0) return prioCmp;
                return a.title.compareToIgnoreCase(b.title);
            }
        });
    }

    public static List<WidgetTaskRow> getTasksForWidget(Context context, int appWidgetId) {
        WidgetSnapshotData data = loadSnapshot(context);
        String filterMode = getFilterMode(context, appWidgetId);
        List<WidgetTaskRow> result;
        if (FILTER_ALL.equals(filterMode)) {
            result = new ArrayList<>(data.activeTasks);
        } else if (FILTER_OVERDUE.equals(filterMode)) {
            List<WidgetTaskRow> source = !data.activeTasks.isEmpty() ? data.activeTasks : data.topTasks;
            result = new ArrayList<>();
            for (WidgetTaskRow row : source) {
                if (row.isOverdue || "critical".equals(row.priority)) {
                    result.add(row);
                }
            }
        } else {
            result = new ArrayList<>(data.topTasks);
        }
        sortTasks(result, getSortBy(context, appWidgetId));
        return result;
    }

    public static List<WidgetTaskRow> getTasksForGroupWidget(Context context, int appWidgetId) {
        WidgetSnapshotData data = loadSnapshot(context);
        String selection = getGroupSelection(context, appWidgetId);
        List<WidgetTaskRow> source = !data.activeTasks.isEmpty() ? data.activeTasks : data.topTasks;
        List<WidgetTaskRow> result = new ArrayList<>();

        if (GROUP_SEL_TODAY.equals(selection)) {
            result.addAll(data.topTasks);
        } else if (GROUP_SEL_OVERDUE.equals(selection)) {
            for (WidgetTaskRow row : source) {
                if (row.isOverdue || "critical".equals(row.priority)) {
                    result.add(row);
                }
            }
        } else if (selection != null && selection.startsWith(GROUP_SEL_CAT_PREFIX)) {
            String targetCat = selection.substring(GROUP_SEL_CAT_PREFIX.length());
            for (WidgetTaskRow row : source) {
                if (targetCat.equalsIgnoreCase(row.category)) {
                    result.add(row);
                }
            }
        } else {
            result.addAll(source);
        }

        sortTasks(result, getSortBy(context, appWidgetId));
        return result;
    }

    private static String resolveTodayStr(WidgetSnapshotData data) {
        if (data.todayStr != null && !data.todayStr.isEmpty()) {
            return data.todayStr;
        }
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    public static List<WidgetDisplayItem> getDisplayItemsForWidget(
        Context context,
        int appWidgetId,
        boolean isGroupWidget
    ) {
        WidgetSnapshotData data = loadSnapshot(context);
        List<WidgetTaskRow> sortedTasks = isGroupWidget
            ? getTasksForGroupWidget(context, appWidgetId)
            : getTasksForWidget(context, appWidgetId);

        String effectiveGroup = getGroupBy(context, appWidgetId);
        if (isGroupWidget) {
            String sel = getGroupSelection(context, appWidgetId);
            if (GROUP_SEL_ALL_BY_CAT.equals(sel)) {
                effectiveGroup = GROUP_CATEGORY;
            } else if (GROUP_SEL_PRIORITY.equals(sel)) {
                effectiveGroup = GROUP_PRIORITY;
            } else if (GROUP_SEL_SCHEDULE.equals(sel)) {
                effectiveGroup = GROUP_SCHEDULE;
            }
        }

        if (GROUP_NONE.equals(effectiveGroup) || sortedTasks.isEmpty()) {
            List<WidgetDisplayItem> flat = new ArrayList<>(sortedTasks.size());
            for (WidgetTaskRow row : sortedTasks) {
                flat.add(WidgetDisplayItem.task(row));
            }
            return flat;
        }

        Map<String, List<WidgetTaskRow>> buckets = new LinkedHashMap<>();
        if (GROUP_CATEGORY.equals(effectiveGroup)) {
            for (String cat : data.categories) {
                buckets.put(cat, new ArrayList<WidgetTaskRow>());
            }
            List<String> extraCats = new ArrayList<>();
            for (WidgetTaskRow row : sortedTasks) {
                String catKey = row.category.isEmpty() ? "Umum" : row.category;
                String matchedKey = null;
                for (String existing : buckets.keySet()) {
                    if (existing.equalsIgnoreCase(catKey)) {
                        matchedKey = existing;
                        break;
                    }
                }
                if (matchedKey == null) {
                    matchedKey = catKey;
                    buckets.put(matchedKey, new ArrayList<WidgetTaskRow>());
                    extraCats.add(matchedKey);
                }
                buckets.get(matchedKey).add(row);
            }
        } else if (GROUP_PRIORITY.equals(effectiveGroup)) {
            buckets.put("Prioritas Kritis", new ArrayList<WidgetTaskRow>());
            buckets.put("Prioritas Tinggi", new ArrayList<WidgetTaskRow>());
            buckets.put("Prioritas Sedang", new ArrayList<WidgetTaskRow>());
            buckets.put("Prioritas Rendah", new ArrayList<WidgetTaskRow>());
            for (WidgetTaskRow row : sortedTasks) {
                String key;
                if ("critical".equals(row.priority)) key = "Prioritas Kritis";
                else if ("high".equals(row.priority)) key = "Prioritas Tinggi";
                else if ("low".equals(row.priority)) key = "Prioritas Rendah";
                else key = "Prioritas Sedang";
                buckets.get(key).add(row);
            }
        } else if (GROUP_SCHEDULE.equals(effectiveGroup)) {
            String todayStr = resolveTodayStr(data);
            buckets.put("Terlambat/Terlewat", new ArrayList<WidgetTaskRow>());
            buckets.put("Hari Ini", new ArrayList<WidgetTaskRow>());
            buckets.put("Mendatang", new ArrayList<WidgetTaskRow>());
            buckets.put("Tanpa Jadwal", new ArrayList<WidgetTaskRow>());
            for (WidgetTaskRow row : sortedTasks) {
                String key;
                if (row.isOverdue) key = "Terlambat/Terlewat";
                else if (todayStr.equals(row.scheduleDate)) key = "Hari Ini";
                else if (row.scheduleDate != null && !row.scheduleDate.isEmpty()) key = "Mendatang";
                else key = "Tanpa Jadwal";
                buckets.get(key).add(row);
            }
        }

        List<WidgetDisplayItem> out = new ArrayList<>();
        for (Map.Entry<String, List<WidgetTaskRow>> entry : buckets.entrySet()) {
            List<WidgetTaskRow> groupList = entry.getValue();
            if (groupList == null || groupList.isEmpty()) continue;
            out.add(WidgetDisplayItem.header(entry.getKey(), groupList.size()));
            for (WidgetTaskRow row : groupList) {
                out.add(WidgetDisplayItem.task(row));
            }
        }
        return out;
    }

    public static List<GroupOption> getGroupPickerOptions(Context context) {
        WidgetSnapshotData data = loadSnapshot(context);
        List<WidgetTaskRow> source = !data.activeTasks.isEmpty() ? data.activeTasks : data.topTasks;
        List<GroupOption> options = new ArrayList<>();

        int overdueOrCrit = 0;
        Map<String, Integer> catCounts = new LinkedHashMap<>();
        for (String cat : data.categories) {
            catCounts.put(cat, 0);
        }
        for (WidgetTaskRow row : source) {
            if (row.isOverdue || "critical".equals(row.priority)) overdueOrCrit++;
            String catKey = row.category.isEmpty() ? "Umum" : row.category;
            String matched = null;
            for (String k : catCounts.keySet()) {
                if (k.equalsIgnoreCase(catKey)) {
                    matched = k;
                    break;
                }
            }
            if (matched == null) {
                catCounts.put(catKey, 1);
            } else {
                catCounts.put(matched, catCounts.get(matched) + 1);
            }
        }

        options.add(new GroupOption(GROUP_SEL_ALL_BY_CAT, "Semua Kategori (Per Grup)", source.size()));
        options.add(new GroupOption(GROUP_SEL_PRIORITY, "Kelompokkan: Prioritas", source.size()));
        options.add(new GroupOption(GROUP_SEL_SCHEDULE, "Kelompokkan: Jadwal", source.size()));
        options.add(new GroupOption(GROUP_SEL_TODAY, "Fokus Hari Ini & Terlambat/Terlewat", data.topTasks.size()));
        options.add(new GroupOption(GROUP_SEL_OVERDUE, "Terlambat/Terlewat & Kritis", overdueOrCrit));

        for (Map.Entry<String, Integer> entry : catCounts.entrySet()) {
            options.add(new GroupOption(GROUP_SEL_CAT_PREFIX + entry.getKey(), "Kategori: " + entry.getKey(), entry.getValue()));
        }
        return options;
    }

    public static String getGroupSelectionLabel(Context context, int appWidgetId) {
        String sel = getGroupSelection(context, appWidgetId);
        if (GROUP_SEL_PRIORITY.equals(sel)) return "Per Prioritas";
        if (GROUP_SEL_SCHEDULE.equals(sel)) return "Per Jadwal";
        if (GROUP_SEL_TODAY.equals(sel)) return "Fokus Hari Ini";
        if (GROUP_SEL_OVERDUE.equals(sel)) return "Terlambat/Terlewat & Kritis";
        if (sel != null && sel.startsWith(GROUP_SEL_CAT_PREFIX)) {
            return sel.substring(GROUP_SEL_CAT_PREFIX.length());
        }
        return "Semua Kategori";
    }

    public static String getFilterLabel(String filterMode) {
        if (FILTER_ALL.equals(filterMode)) return "Semua Aktif";
        if (FILTER_OVERDUE.equals(filterMode)) return "Terlambat/Terlewat & Kritis";
        return "Fokus Hari Ini";
    }

    public static int resolveCategoryColorInt(WidgetSnapshotData data, WidgetTaskRow row) {
        String hex = (row != null && row.categoryColor != null && !row.categoryColor.isEmpty())
            ? row.categoryColor
            : (data != null && row != null ? data.getCategoryColorHex(row.category) : "#64748B");
        try {
            return Color.parseColor(hex);
        } catch (Exception ignored) {
            return Color.parseColor("#64748B");
        }
    }

    public static int getPriorityDotRes(WidgetTaskRow row) {
        if (row.isOverdue || "critical".equals(row.priority)) {
            return R.drawable.widget_dot_critical;
        }
        if ("high".equals(row.priority)) {
            return R.drawable.widget_dot_high;
        }
        if ("low".equals(row.priority)) {
            return R.drawable.widget_dot_low;
        }
        return R.drawable.widget_dot_medium;
    }

    public static void appendPendingWidgetTask(
        Context context,
        JSONObject pendingTaskObj,
        JSONObject snapshotRowObj,
        boolean addToTodayFocus
    ) {
        if (context == null || pendingTaskObj == null) return;
        final Context appCtx = context.getApplicationContext();
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(appCtx);
            try {
                String rawQueue = p.getString(PENDING_WIDGET_TASKS_KEY, "[]");
                JSONArray queue = new JSONArray(rawQueue);
                queue.put(pendingTaskObj);

                String rawCloudQueue = p.getString(PENDING_CLOUD_SYNC_KEY, "[]");
                JSONArray cloudQueue = new JSONArray(rawCloudQueue);
                cloudQueue.put(pendingTaskObj);

                String snapJson = p.getString(SNAPSHOT_KEY, null);
                if (snapJson == null || snapJson.trim().isEmpty()) {
                    snapJson = appCtx.getSharedPreferences(CAPACITOR_PREFS, Context.MODE_PRIVATE)
                        .getString(CAPACITOR_SNAPSHOT_KEY, null);
                }
                String todayStr = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
                JSONObject snap = (snapJson != null && !snapJson.trim().isEmpty())
                    ? new JSONObject(snapJson)
                    : new JSONObject();
                if (!snap.has("version")) snap.put("version", 1);
                if (!snap.has("todayStr") || snap.optString("todayStr", "").isEmpty()) {
                    snap.put("todayStr", todayStr);
                }

                if (snapshotRowObj != null) {
                    JSONArray prevActive = snap.optJSONArray("activeTasks");
                    JSONArray nextActive = new JSONArray();
                    nextActive.put(snapshotRowObj);
                    if (prevActive != null) {
                        for (int i = 0; i < prevActive.length(); i++) {
                            nextActive.put(prevActive.get(i));
                        }
                    }
                    snap.put("activeTasks", nextActive);
                    snap.put("activeCount", snap.optInt("activeCount", prevActive != null ? prevActive.length() : 0) + 1);
                    snap.put("inboxPendingCount", snap.optInt("inboxPendingCount", 0) + 1);

                    if (addToTodayFocus) {
                        JSONArray prevTop = snap.optJSONArray("topTasks");
                        JSONArray nextTop = new JSONArray();
                        nextTop.put(snapshotRowObj);
                        if (prevTop != null) {
                            for (int i = 0; i < prevTop.length(); i++) {
                                nextTop.put(prevTop.get(i));
                            }
                        }
                        snap.put("topTasks", nextTop);
                        snap.put(
                            "todayActiveCount",
                            snap.optInt("todayActiveCount", prevTop != null ? prevTop.length() : 0) + 1
                        );
                    }
                }

                cachedSnapshotSig = null;
                p.edit()
                    .putString(PENDING_WIDGET_TASKS_KEY, queue.toString())
                    .putString(PENDING_CLOUD_SYNC_KEY, cloudQueue.toString())
                    .putString(SNAPSHOT_KEY, snap.toString())
                    .apply();
            } catch (Exception ignored) {
                // Keep existing prefs intact on JSON error
            }
        }
        broadcastUpdateAllWidgetsAsync(appCtx);
    }

    public static String consumePendingWidgetTasksJson(Context context) {
        if (context == null) return "[]";
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(context);
            String raw = p.getString(PENDING_WIDGET_TASKS_KEY, "[]");
            String syncedRaw = p.getString(SYNCED_WIDGET_IDS_KEY, "[]");
            try {
                JSONArray queue = new JSONArray(raw != null ? raw : "[]");
                JSONArray syncedArr = new JSONArray(syncedRaw != null ? syncedRaw : "[]");
                java.util.Set<String> syncedSet = new java.util.HashSet<>();
                for (int i = 0; i < syncedArr.length(); i++) {
                    String sid = syncedArr.optString(i, "");
                    if (!sid.isEmpty()) syncedSet.add(sid);
                }
                JSONArray remainingSynced = new JSONArray();
                java.util.Set<String> consumedIds = new java.util.HashSet<>();
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject obj = queue.optJSONObject(i);
                    if (obj == null) continue;
                    String id = obj.optString("id", "");
                    if (!id.isEmpty()) {
                        consumedIds.add(id);
                        if (syncedSet.contains(id)) {
                            obj.put("syncedToCloud", true);
                        }
                    }
                }
                for (String sid : syncedSet) {
                    if (!consumedIds.contains(sid)) {
                        remainingSynced.put(sid);
                    }
                }
                p.edit()
                    .remove(PENDING_WIDGET_TASKS_KEY)
                    .putString(SYNCED_WIDGET_IDS_KEY, remainingSynced.toString())
                    .apply();
                return queue.toString();
            } catch (Exception ignored) {
                p.edit().remove(PENDING_WIDGET_TASKS_KEY).apply();
                return raw != null && !raw.trim().isEmpty() ? raw : "[]";
            }
        }
    }

    public static boolean completeTaskLocally(Context context, String taskId) {
        if (context == null || taskId == null || taskId.trim().isEmpty()) return false;
        final String cleanId = taskId.trim();
        final Context appCtx = context.getApplicationContext();
        long nowMs = System.currentTimeMillis();
        String nowIso = formatUtcIsoMillis(new Date(nowMs));
        String historyId = makeSafeHistoryId(cleanId, nowMs);

        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(appCtx);
            try {
                JSONArray widgetQueue = new JSONArray(p.getString(PENDING_WIDGET_COMPLETE_KEY, "[]"));
                boolean alreadyQueued = false;
                for (int i = 0; i < widgetQueue.length(); i++) {
                    JSONObject item = widgetQueue.optJSONObject(i);
                    if (item != null && cleanId.equals(item.optString("id", ""))) {
                        alreadyQueued = true;
                        break;
                    }
                }
                if (!alreadyQueued) {
                    widgetQueue.put(
                        new JSONObject()
                            .put("id", cleanId)
                            .put("completedAt", nowIso)
                            .put("historyId", historyId)
                    );
                }

                JSONArray cloudQueue = new JSONArray(p.getString(PENDING_CLOUD_COMPLETE_KEY, "[]"));
                boolean alreadyCloud = false;
                for (int i = 0; i < cloudQueue.length(); i++) {
                    JSONObject item = cloudQueue.optJSONObject(i);
                    if (item != null && cleanId.equals(item.optString("id", ""))) {
                        alreadyCloud = true;
                        break;
                    }
                }
                if (!alreadyCloud) {
                    cloudQueue.put(
                        new JSONObject()
                            .put("id", cleanId)
                            .put("completedAt", nowIso)
                            .put("historyId", historyId)
                    );
                }

                String snapJson = p.getString(SNAPSHOT_KEY, null);
                if (snapJson == null || snapJson.trim().isEmpty()) {
                    snapJson = appCtx.getSharedPreferences(CAPACITOR_PREFS, Context.MODE_PRIVATE)
                        .getString(CAPACITOR_SNAPSHOT_KEY, null);
                }
                if (snapJson != null && !snapJson.trim().isEmpty()) {
                    JSONObject snap = new JSONObject(snapJson);
                    String todayStr = snap.optString(
                        "todayStr",
                        new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date())
                    );
                    boolean removedOverdue = false;
                    boolean removedOverdueDl = false;
                    boolean removedOverdueRem = false;
                    boolean removedToday = false;

                    JSONArray prevActive = snap.optJSONArray("activeTasks");
                    JSONArray nextActive = new JSONArray();
                    int removedActiveCount = 0;
                    if (prevActive != null) {
                        for (int i = 0; i < prevActive.length(); i++) {
                            JSONObject r = prevActive.optJSONObject(i);
                            if (r == null) continue;
                            if (cleanId.equals(r.optString("id", ""))) {
                                removedActiveCount++;
                                if (r.optBoolean("isOverdue", false)) {
                                    removedOverdue = true;
                                    if (r.optBoolean("hasReminder", false) && !r.optBoolean("hasDeadline", false)) {
                                        removedOverdueRem = true;
                                    } else {
                                        removedOverdueDl = true;
                                    }
                                }
                                if (todayStr.equals(r.optString("scheduleDate", ""))) removedToday = true;
                                continue;
                            }
                            nextActive.put(r);
                        }
                        snap.put("activeTasks", nextActive);
                        snap.put(
                            "activeCount",
                            Math.max(0, snap.optInt("activeCount", prevActive.length()) - removedActiveCount)
                        );
                    }

                    JSONArray prevTop = snap.optJSONArray("topTasks");
                    JSONArray nextTop = new JSONArray();
                    if (prevTop != null) {
                        for (int i = 0; i < prevTop.length(); i++) {
                            JSONObject r = prevTop.optJSONObject(i);
                            if (r == null) continue;
                            if (cleanId.equals(r.optString("id", ""))) {
                                if (r.optBoolean("isOverdue", false)) {
                                    removedOverdue = true;
                                    if (r.optBoolean("hasReminder", false) && !r.optBoolean("hasDeadline", false)) {
                                        removedOverdueRem = true;
                                    } else {
                                        removedOverdueDl = true;
                                    }
                                }
                                if (todayStr.equals(r.optString("scheduleDate", ""))) removedToday = true;
                                continue;
                            }
                            nextTop.put(r);
                        }
                        snap.put("topTasks", nextTop);
                    }

                    if (removedToday) {
                        snap.put("todayActiveCount", Math.max(0, snap.optInt("todayActiveCount", 0) - 1));
                    }
                    if (removedOverdue) {
                        snap.put("overdueCount", Math.max(0, snap.optInt("overdueCount", 0) - 1));
                        if (removedOverdueDl) {
                            snap.put("overdueDeadlineCount", Math.max(0, snap.optInt("overdueDeadlineCount", 0) - 1));
                        }
                        if (removedOverdueRem) {
                            snap.put("overdueReminderCount", Math.max(0, snap.optInt("overdueReminderCount", 0) - 1));
                        }
                    }

                    cachedSnapshotSig = null;
                    p.edit()
                        .putString(PENDING_WIDGET_COMPLETE_KEY, widgetQueue.toString())
                        .putString(PENDING_CLOUD_COMPLETE_KEY, cloudQueue.toString())
                        .putString(SNAPSHOT_KEY, snap.toString())
                        .apply();
                } else {
                    p.edit()
                        .putString(PENDING_WIDGET_COMPLETE_KEY, widgetQueue.toString())
                        .putString(PENDING_CLOUD_COMPLETE_KEY, cloudQueue.toString())
                        .apply();
                }
            } catch (Exception ignored) {
                return false;
            }
        }
        broadcastUpdateAllWidgetsAsync(appCtx);
        return true;
    }

    public static String consumePendingWidgetCompletionsJson(Context context) {
        if (context == null) return "[]";
        synchronized (PREFS_LOCK) {
            SharedPreferences p = prefs(context);
            String raw = p.getString(PENDING_WIDGET_COMPLETE_KEY, "[]");
            String metaRaw = p.getString(SYNCED_COMPLETE_META_KEY, "{}");
            try {
                JSONArray queue = new JSONArray(raw != null ? raw : "[]");
                JSONObject meta = new JSONObject(metaRaw != null ? metaRaw : "{}");
                for (int i = 0; i < queue.length(); i++) {
                    JSONObject obj = queue.optJSONObject(i);
                    if (obj == null) continue;
                    String id = obj.optString("id", "");
                    if (!id.isEmpty() && meta.has(id)) {
                        JSONObject info = meta.optJSONObject(id);
                        obj.put("syncedToCloud", true);
                        obj.put("regeneratedInCloud", info != null && info.optBoolean("regeneratedInCloud", false));
                        obj.put("historyWrittenInCloud", info != null && info.optBoolean("historyWrittenInCloud", false));
                        String hId = info != null ? info.optString("historyId", "") : "";
                        if (!hId.isEmpty()) {
                            obj.put("historyId", hId);
                        }
                        meta.remove(id);
                    }
                }
                p.edit()
                    .remove(PENDING_WIDGET_COMPLETE_KEY)
                    .putString(SYNCED_COMPLETE_META_KEY, meta.toString())
                    .apply();
                return queue.toString();
            } catch (Exception ignored) {
                p.edit().remove(PENDING_WIDGET_COMPLETE_KEY).apply();
                return raw != null && !raw.trim().isEmpty() ? raw : "[]";
            }
        }
    }

    public static PendingIntent createLaunchPendingIntent(Context context, int requestCode, String deepLinkUri) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUri), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static PendingIntent createQuickAddPendingIntent(Context context, int requestCode, int appWidgetId) {
        Intent intent = new Intent(context, WidgetQuickAddActivity.class);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        intent.setData(Uri.parse("taskflowwidget://quickadd/" + appWidgetId + "/" + requestCode));
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION
        );
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static PendingIntent createConfigPendingIntent(Context context, int appWidgetId) {
        Intent intent = new Intent(context, WidgetConfigActivity.class);
        intent.setAction(AppWidgetManager.ACTION_APPWIDGET_CONFIGURE);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        intent.setData(Uri.parse("taskflowwidget://config/" + appWidgetId));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(
            context,
            80000 + appWidgetId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static PendingIntent createGroupPickerPendingIntent(Context context, int appWidgetId) {
        Intent intent = new Intent(context, WidgetGroupPickerActivity.class);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        intent.setData(Uri.parse("taskflowwidget://grouppicker/" + appWidgetId));
        intent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION
        );
        return PendingIntent.getActivity(
            context,
            85000 + appWidgetId,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    public static void broadcastUpdateAllWidgetsAsync(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        WIDGET_UPDATE_EXECUTOR.execute(() -> broadcastUpdateAllWidgets(appCtx));
    }

    public static void broadcastUpdateAllWidgets(Context context) {
        if (context == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;

        int[] listIds = manager.getAppWidgetIds(new ComponentName(context, TaskListWidgetProvider.class));
        if (listIds != null && listIds.length > 0) {
            for (int id : listIds) {
                TaskListWidgetProvider.updateAppWidget(context, manager, id);
            }
            manager.notifyAppWidgetViewDataChanged(listIds, R.id.widget_list_view);
        }

        int[] groupIds = manager.getAppWidgetIds(new ComponentName(context, TaskGroupWidgetProvider.class));
        if (groupIds != null && groupIds.length > 0) {
            for (int id : groupIds) {
                TaskGroupWidgetProvider.updateAppWidget(context, manager, id);
            }
            manager.notifyAppWidgetViewDataChanged(groupIds, R.id.widget_group_list_view);
        }

        int[] compactIds = manager.getAppWidgetIds(new ComponentName(context, TaskCompactWidgetProvider.class));
        if (compactIds != null && compactIds.length > 0) {
            for (int id : compactIds) {
                TaskCompactWidgetProvider.updateAppWidget(context, manager, id);
            }
        }

        int[] qaIds = manager.getAppWidgetIds(new ComponentName(context, QuickAddWidgetProvider.class));
        if (qaIds != null && qaIds.length > 0) {
            for (int id : qaIds) {
                QuickAddWidgetProvider.updateAppWidget(context, manager, id);
            }
        }

        int[] qabIds = manager.getAppWidgetIds(new ComponentName(context, QuickAddButtonWidgetProvider.class));
        if (qabIds != null && qabIds.length > 0) {
            for (int id : qabIds) {
                QuickAddButtonWidgetProvider.updateAppWidget(context, manager, id);
            }
        }
    }
}
