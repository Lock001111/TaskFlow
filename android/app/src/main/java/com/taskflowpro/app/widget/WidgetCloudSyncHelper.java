package com.taskflowpro.app.widget;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class WidgetCloudSyncHelper {
    public static final int SYNC_JOB_ID = 74001;
    public static final int PERIODIC_SYNC_JOB_ID = 74002;
    private static final long PULL_COOLDOWN_MS = 10_000L;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static volatile long lastPullAtMs = 0L;

    private static final Object SYNC_LOCK = new Object();

    private WidgetCloudSyncHelper() {}

    public static void syncPendingAsync(final Context context) {
        syncAndPullAsync(context, true, false);
    }

    public static void syncAndPullAsync(final Context context, final boolean forcePull) {
        syncAndPullAsync(context, forcePull, false);
    }

    public static void syncAndPullAsync(
        final Context context,
        final boolean forcePull,
        final boolean showRefreshToast
    ) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            ensurePeriodicSyncScheduledInternal(appCtx);
            if (WidgetPrefs.hasPendingCloudSync(appCtx)) {
                scheduleFallbackJobInternal(appCtx);
            }
            boolean pushOk = syncPendingNow(appCtx);
            boolean pullOk = false;
            long now = System.currentTimeMillis();
            if (forcePull || (now - lastPullAtMs >= PULL_COOLDOWN_MS)) {
                pullOk = pullSnapshotFromFirestore(appCtx);
                if (pullOk) {
                    lastPullAtMs = System.currentTimeMillis();
                }
            }
            if (pushOk && !WidgetPrefs.hasPendingCloudSync(appCtx)) {
                cancelFallbackJobInternal(appCtx);
            }
            if (forcePull) {
                WidgetPrefs.broadcastUpdateAllWidgetsAsync(appCtx);
            }
            if (showRefreshToast) {
                final String msg = pullOk
                    ? "Widget disegarkan dari cloud"
                    : (WidgetPrefs.getCloudAuthJson(appCtx) != null
                        ? "Widget disegarkan (mode lokal)"
                        : "Widget disegarkan");
                new Handler(Looper.getMainLooper()).post(() ->
                    Toast.makeText(appCtx, msg, Toast.LENGTH_SHORT).show()
                );
            }
        });
    }

    public static boolean syncAndPullNow(Context context) {
        if (context == null) return true;
        Context appCtx = context.getApplicationContext();
        synchronized (SYNC_LOCK) {
            boolean pushOk = syncPendingNow(appCtx);
            boolean pullOk = pullSnapshotFromFirestore(appCtx);
            if (pullOk) {
                lastPullAtMs = System.currentTimeMillis();
            }
            return pushOk && pullOk;
        }
    }

    public static void ensurePeriodicSyncScheduled(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> ensurePeriodicSyncScheduledInternal(appCtx));
    }

    private static void ensurePeriodicSyncScheduledInternal(Context context) {
        if (context == null) return;
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;
            List<JobInfo> jobs = scheduler.getAllPendingJobs();
            if (jobs != null) {
                for (JobInfo j : jobs) {
                    if (j.getId() == PERIODIC_SYNC_JOB_ID) {
                        return;
                    }
                }
            }
            ComponentName serviceComponent = new ComponentName(context, WidgetSyncJobService.class);
            JobInfo.Builder builder = new JobInfo.Builder(PERIODIC_SYNC_JOB_ID, serviceComponent)
                .setPeriodic(15L * 60L * 1000L)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder.setRequiresBatteryNotLow(false);
            }
            scheduler.schedule(builder.build());
        } catch (Exception ignored) {}
    }

    public static void scheduleFallbackJob(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> scheduleFallbackJobInternal(appCtx));
    }

    private static void scheduleFallbackJobInternal(Context context) {
        if (context == null) return;
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;
            ComponentName serviceComponent = new ComponentName(context, WidgetSyncJobService.class);
            JobInfo.Builder builder = new JobInfo.Builder(SYNC_JOB_ID, serviceComponent)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(15000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder.setRequiresBatteryNotLow(false);
            }
            scheduler.schedule(builder.build());
        } catch (Exception ignored) {}
    }

    public static void cancelFallbackJob(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> cancelFallbackJobInternal(appCtx));
    }

    private static void cancelFallbackJobInternal(Context context) {
        if (context == null) return;
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler != null) {
                scheduler.cancel(SYNC_JOB_ID);
            }
        } catch (Exception ignored) {}
    }

    private static JSONObject ensureValidAuth(Context context) {
        String authRaw = WidgetPrefs.getCloudAuthJson(context);
        if (authRaw == null || authRaw.trim().isEmpty()) {
            return null;
        }
        try {
            JSONObject auth = new JSONObject(authRaw);
            String uid = auth.optString("uid", "").trim();
            String refreshToken = auth.optString("refreshToken", "").trim();
            String apiKey = auth.optString("apiKey", "").trim();
            String projectId = auth.optString("projectId", "").trim();
            String databaseId = auth.optString("databaseId", "(default)").trim();
            if (databaseId.isEmpty()) databaseId = "(default)";
            auth.put("databaseId", databaseId);

            if (uid.isEmpty() || apiKey.isEmpty() || projectId.isEmpty()) {
                return null;
            }

            String idToken = auth.optString("idToken", "").trim();
            long expiresAt = auth.optLong("expiresAt", 0L);
            if (idToken.isEmpty() || System.currentTimeMillis() + 60_000L >= expiresAt) {
                if (refreshToken.isEmpty()) {
                    return null;
                }
                JSONObject refreshed = exchangeRefreshToken(apiKey, refreshToken);
                if (refreshed == null) {
                    return null;
                }
                idToken = refreshed.optString("id_token", "");
                String nextRefresh = refreshed.optString("refresh_token", refreshToken);
                long expiresInSec = Long.parseLong(refreshed.optString("expires_in", "3600"));
                if (idToken.isEmpty()) {
                    return null;
                }
                auth.put("idToken", idToken);
                auth.put("refreshToken", nextRefresh);
                auth.put("expiresAt", System.currentTimeMillis() + (expiresInSec * 1000L));
                WidgetPrefs.saveCloudAuthJson(context, auth.toString());
            }
            return auth;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String refreshAndUpdateAuth(Context context, JSONObject auth) {
        try {
            String apiKey = auth.optString("apiKey", "").trim();
            String refreshToken = auth.optString("refreshToken", "").trim();
            if (apiKey.isEmpty() || refreshToken.isEmpty()) return null;
            JSONObject refreshed = exchangeRefreshToken(apiKey, refreshToken);
            if (refreshed == null) return null;
            String idToken = refreshed.optString("id_token", "");
            if (idToken.isEmpty()) return null;
            long expiresInSec = Long.parseLong(refreshed.optString("expires_in", "3600"));
            auth.put("idToken", idToken);
            auth.put("refreshToken", refreshed.optString("refresh_token", refreshToken));
            auth.put("expiresAt", System.currentTimeMillis() + (expiresInSec * 1000L));
            WidgetPrefs.saveCloudAuthJson(context, auth.toString());
            return idToken;
        } catch (Exception ignored) {
            return null;
        }
    }

    public static boolean syncPendingNow(Context context) {
        if (context == null) return true;
        synchronized (SYNC_LOCK) {
            List<JSONObject> pending = WidgetPrefs.getPendingCloudSyncTasks(context);
            List<JSONObject> pendingCompletions = WidgetPrefs.getPendingCloudCompletions(context);
            if (pending.isEmpty() && pendingCompletions.isEmpty()) {
                cancelFallbackJobInternal(context);
                return true;
            }

            JSONObject auth = ensureValidAuth(context);
            if (auth == null) {
                return false;
            }

            try {
                String uid = auth.optString("uid", "").trim();
                String projectId = auth.optString("projectId", "").trim();
                String databaseId = auth.optString("databaseId", "(default)").trim();
                String idToken = auth.optString("idToken", "").trim();

                boolean allOk = true;
                for (JSONObject task : pending) {
                    String taskId = task.optString("id", "").trim();
                    if (taskId.isEmpty()) continue;

                    int status = commitTaskToFirestore(projectId, databaseId, uid, taskId, idToken, task);
                    if (status == 401) {
                        String nextToken = refreshAndUpdateAuth(context, auth);
                        if (nextToken != null) {
                            idToken = nextToken;
                            status = commitTaskToFirestore(projectId, databaseId, uid, taskId, idToken, task);
                        }
                    }

                    if (status == 200 || status == 409) {
                        WidgetPrefs.markCloudSyncedTask(context, taskId);
                    } else {
                        allOk = false;
                    }
                }

                for (JSONObject comp : pendingCompletions) {
                    String taskId = comp.optString("id", "").trim();
                    String completedAt = comp.optString("completedAt", "").trim();
                    if (taskId.isEmpty()) continue;
                    if (completedAt.isEmpty()) {
                        completedAt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                            .format(new Date());
                    }

                    CompletionSyncResult res = commitTaskCompletionToFirestore(
                        projectId,
                        databaseId,
                        uid,
                        taskId,
                        idToken,
                        completedAt
                    );
                    if (res.httpCode == 401) {
                        String nextToken = refreshAndUpdateAuth(context, auth);
                        if (nextToken != null) {
                            idToken = nextToken;
                            res = commitTaskCompletionToFirestore(
                                projectId,
                                databaseId,
                                uid,
                                taskId,
                                idToken,
                                completedAt
                            );
                        }
                    }

                    if (res.ok) {
                        WidgetPrefs.markCloudCompletedTask(context, taskId, res.regeneratedInCloud);
                    } else {
                        allOk = false;
                    }
                }

                if (allOk && !WidgetPrefs.hasPendingCloudSync(context)) {
                    cancelFallbackJobInternal(context);
                }
                return allOk;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static boolean pullSnapshotFromFirestore(Context context) {
        if (context == null) return false;
        synchronized (SYNC_LOCK) {
        JSONObject auth = ensureValidAuth(context);
        if (auth == null) return false;

        try {
            String uid = auth.optString("uid", "").trim();
            String projectId = auth.optString("projectId", "").trim();
            String databaseId = auth.optString("databaseId", "(default)").trim();
            String idToken = auth.optString("idToken", "").trim();

            // 1. Fetch workspace categories (optional, graceful fallback to local snapshot)
            HttpResult wsRes = fetchWorkspaceDoc(projectId, databaseId, uid, idToken);
            if (wsRes.code == 401) {
                String nextToken = refreshAndUpdateAuth(context, auth);
                if (nextToken != null) {
                    idToken = nextToken;
                    wsRes = fetchWorkspaceDoc(projectId, databaseId, uid, idToken);
                }
            }

            // 2. Run query on users/{uid}/tasks where ownerId == uid
            HttpResult tasksRes = queryActiveUserTasks(projectId, databaseId, uid, idToken);
            if (tasksRes.code == 401) {
                String nextToken = refreshAndUpdateAuth(context, auth);
                if (nextToken != null) {
                    idToken = nextToken;
                    tasksRes = queryActiveUserTasks(projectId, databaseId, uid, idToken);
                }
            }
            if (tasksRes.code < 200 || tasksRes.code >= 300 || tasksRes.body == null) {
                return false;
            }

            // Parse categories, managedTags & quick-add default time settings
            List<String> categories = new ArrayList<>();
            Map<String, String> categoryColors = new LinkedHashMap<>();
            Map<String, List<String>> categorySubcategories = new LinkedHashMap<>();
            List<String> knownTags = new ArrayList<>();
            String defTimeMode = "fixed";
            String defTimeFixed = "09:00";
            int defTimeOffset = 60;

            WidgetSnapshotData prev = WidgetPrefs.loadSnapshot(context);
            if (wsRes.code >= 200 && wsRes.code < 300 && wsRes.body != null) {
                parseWorkspaceCategories(wsRes.body, categories, categoryColors, categorySubcategories);
                String[] timeSettings = parseWorkspaceQuickAddMeta(wsRes.body, knownTags);
                defTimeMode = timeSettings[0];
                defTimeFixed = timeSettings[1];
                try {
                    defTimeOffset = Integer.parseInt(timeSettings[2]);
                } catch (Exception ignored) {
                    defTimeOffset = 60;
                }
            } else if (prev != null) {
                if (!prev.knownTags.isEmpty()) knownTags.addAll(prev.knownTags);
                defTimeMode = prev.quickAddDefaultTimeMode;
                defTimeFixed = prev.quickAddDefaultTimeFixed;
                defTimeOffset = prev.quickAddDefaultTimeOffsetMinutes;
            }
            if (categories.isEmpty()) {
                if (prev != null && !prev.categories.isEmpty()) {
                    categories.addAll(prev.categories);
                    categoryColors.putAll(prev.categoryColors);
                    categorySubcategories.putAll(prev.categorySubcategories);
                } else {
                    categories.addAll(Arrays.asList("Umum", "Pekerjaan", "Pribadi", "Belanja", "Kesehatan", "Keuangan"));
                }
            }

            // Parse tasks
            JSONArray runQueryArr = new JSONArray(tasksRes.body);
            String todayStr = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
            long nowMs = System.currentTimeMillis();

            List<ParsedCloudTask> activeList = new ArrayList<>();
            int overdueCount = 0;
            int overdueDeadlineCount = 0;
            int overdueReminderCount = 0;
            int todayActiveCount = 0;
            int inboxPendingCount = 0;

            for (int i = 0; i < runQueryArr.length(); i++) {
                JSONObject entry = runQueryArr.optJSONObject(i);
                if (entry == null) continue;
                JSONObject docObj = entry.optJSONObject("document");
                if (docObj == null) continue;
                JSONObject fields = docObj.optJSONObject("fields");
                if (fields == null) continue;

                String status = readString(fields, "status", "active");
                if (!"active".equals(status)) continue;

                String docName = docObj.optString("name", "");
                String fallbackId = docName.contains("/") ? docName.substring(docName.lastIndexOf('/') + 1) : "";
                String id = readString(fields, "id", fallbackId);
                if (id.isEmpty()) continue;

                String title = readString(fields, "title", "Tanpa Judul");
                String desc = readString(fields, "description", "").replaceAll("\\s+", " ").trim();
                if (desc.length() > 140) desc = desc.substring(0, 140);
                String cat = readString(fields, "category", "Umum");
                String sub = readString(fields, "subcategory", "");
                String prio = readString(fields, "priority", "medium");
                if (!"low".equals(prio) && !"high".equals(prio) && !"critical".equals(prio)) prio = "medium";

                String dueDate = readNullableString(fields, "dueDate");
                String dueTime = readNullableString(fields, "dueTime");
                boolean hasDl = readBool(fields, "hasDeadline", false) && isValidDateStr(dueDate);

                String remDate = readNullableString(fields, "reminderDate");
                String remTime = readNullableString(fields, "reminderTime");
                boolean hasRem = !hasDl && readBool(fields, "hasReminder", false) && isValidDateStr(remDate);

                boolean needsDetails = readBool(fields, "needsDetails", false);
                String createdAt = readTimestampOrString(fields, "createdAt");

                Long dueMs = hasDl ? parseLocalDateTimeMs(dueDate, dueTime) : null;
                boolean isOverdueDeadline = hasDl && dueMs != null && dueMs < nowMs;
                boolean isMissedReminder = hasRem && remDate != null && remDate.compareTo(todayStr) < 0;
                boolean isOverdue = isOverdueDeadline || isMissedReminder;
                boolean isToday = (hasDl && todayStr.equals(dueDate)) || (hasRem && todayStr.equals(remDate));

                if (isOverdueDeadline) overdueDeadlineCount++;
                else if (isMissedReminder) overdueReminderCount++;
                if (isOverdue) overdueCount++;
                if (isToday) todayActiveCount++;
                if (needsDetails) inboxPendingCount++;

                String catColor = resolveColor(categoryColors, cat);
                String schedDate = hasDl ? dueDate : (hasRem ? remDate : null);
                String schedTime = hasDl
                    ? (dueTime != null && !dueTime.isEmpty() ? dueTime : "09:00")
                    : (hasRem ? (remTime != null && !remTime.isEmpty() ? remTime : "09:00") : null);
                Long effMs = hasDl ? dueMs : (hasRem ? parseLocalDateTimeMs(remDate, remTime) : null);

                JSONObject row = new JSONObject();
                row.put("id", id);
                row.put("title", title);
                row.put("description", desc);
                row.put("category", cat);
                row.put("categoryColor", catColor);
                row.put("subcategory", sub);
                row.put("priority", prio);
                row.put("scheduleDate", schedDate != null ? schedDate : JSONObject.NULL);
                row.put("scheduleTime", schedTime != null ? schedTime : JSONObject.NULL);
                row.put("isOverdue", isOverdue);
                row.put("hasDeadline", hasDl);
                row.put("hasReminder", hasRem);
                row.put("createdAt", createdAt);

                activeList.add(new ParsedCloudTask(row, isOverdue, isToday, priorityRank(prio), effMs));
            }

            List<ParsedCloudTask> focusList = new ArrayList<>();
            for (ParsedCloudTask t : activeList) {
                if (t.isOverdue || t.isToday) {
                    focusList.add(t);
                }
            }
            Collections.sort(focusList, new Comparator<ParsedCloudTask>() {
                @Override
                public int compare(ParsedCloudTask a, ParsedCloudTask b) {
                    if (a.isOverdue != b.isOverdue) return a.isOverdue ? -1 : 1;
                    return Integer.compare(a.priorityRank, b.priorityRank);
                }
            });

            Collections.sort(activeList, new Comparator<ParsedCloudTask>() {
                @Override
                public int compare(ParsedCloudTask a, ParsedCloudTask b) {
                    if (a.isOverdue != b.isOverdue) return a.isOverdue ? -1 : 1;
                    long aMs = a.scheduleMs != null ? a.scheduleMs : Long.MAX_VALUE;
                    long bMs = b.scheduleMs != null ? b.scheduleMs : Long.MAX_VALUE;
                    if (aMs != bMs) return Long.compare(aMs, bMs);
                    return Integer.compare(a.priorityRank, b.priorityRank);
                }
            });

            JSONArray topArr = new JSONArray();
            for (ParsedCloudTask t : focusList) topArr.put(t.row);

            JSONArray activeArr = new JSONArray();
            for (ParsedCloudTask t : activeList) activeArr.put(t.row);

            JSONObject catColorsJson = new JSONObject();
            for (Map.Entry<String, String> e : categoryColors.entrySet()) {
                catColorsJson.put(e.getKey(), e.getValue());
            }

            JSONObject catSubsJson = new JSONObject();
            for (Map.Entry<String, List<String>> e : categorySubcategories.entrySet()) {
                catSubsJson.put(e.getKey(), new JSONArray(e.getValue()));
            }

            JSONObject snap = new JSONObject();
            snap.put("version", 1);
            snap.put("generatedAt", new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(new Date()));
            snap.put("todayStr", todayStr);
            snap.put("todayActiveCount", todayActiveCount);
            snap.put("overdueCount", overdueCount);
            snap.put("overdueDeadlineCount", overdueDeadlineCount);
            snap.put("overdueReminderCount", overdueReminderCount);
            snap.put("inboxPendingCount", inboxPendingCount);
            snap.put("activeCount", activeList.size());
            snap.put("categories", new JSONArray(categories));
            snap.put("categoryColors", catColorsJson);
            snap.put("categorySubcategories", catSubsJson);
            if (!knownTags.isEmpty()) {
                snap.put("knownTags", new JSONArray(knownTags));
            }
            snap.put("quickAddDefaultTimeMode", defTimeMode);
            snap.put("quickAddDefaultTimeFixed", defTimeFixed);
            snap.put("quickAddDefaultTimeOffsetMinutes", defTimeOffset);
            snap.put("topTasks", topArr);
            snap.put("activeTasks", activeArr);

            WidgetPrefs.savePulledSnapshotJson(context, snap);
            return true;
        } catch (Exception ignored) {
            return false;
        }
        }
    }

    private static class ParsedCloudTask {
        final JSONObject row;
        final boolean isOverdue;
        final boolean isToday;
        final int priorityRank;
        final Long scheduleMs;

        ParsedCloudTask(JSONObject row, boolean isOverdue, boolean isToday, int priorityRank, Long scheduleMs) {
            this.row = row;
            this.isOverdue = isOverdue;
            this.isToday = isToday;
            this.priorityRank = priorityRank;
            this.scheduleMs = scheduleMs;
        }
    }

    private static class HttpResult {
        final int code;
        final String body;

        HttpResult(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }

    private static HttpResult fetchWorkspaceDoc(String projectId, String databaseId, String uid, String idToken) {
        HttpURLConnection conn = null;
        try {
            String endpoint = "https://firestore.googleapis.com/v1/projects/"
                + URLEncoder.encode(projectId, "UTF-8")
                + "/databases/"
                + URLEncoder.encode(databaseId, "UTF-8")
                + "/documents/users/"
                + URLEncoder.encode(uid, "UTF-8");
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            int code = conn.getResponseCode();
            String body = readBody(code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream());
            return new HttpResult(code, body);
        } catch (Exception ignored) {
            return new HttpResult(0, null);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static HttpResult queryActiveUserTasks(String projectId, String databaseId, String uid, String idToken) {
        HttpURLConnection conn = null;
        try {
            String endpoint = "https://firestore.googleapis.com/v1/projects/"
                + URLEncoder.encode(projectId, "UTF-8")
                + "/databases/"
                + URLEncoder.encode(databaseId, "UTF-8")
                + "/documents/users/"
                + URLEncoder.encode(uid, "UTF-8")
                + ":runQuery";
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

            JSONObject fieldRef = new JSONObject().put("fieldPath", "ownerId");
            JSONObject fieldFilter = new JSONObject()
                .put("field", fieldRef)
                .put("op", "EQUAL")
                .put("value", strVal(uid));
            JSONObject where = new JSONObject().put("fieldFilter", fieldFilter);
            JSONObject from = new JSONObject().put("collectionId", "tasks");
            JSONObject sq = new JSONObject()
                .put("from", new JSONArray().put(from))
                .put("where", where)
                .put("limit", 500);
            JSONObject payload = new JSONObject().put("structuredQuery", sq);

            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            String body = readBody(code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream());
            return new HttpResult(code, body);
        } catch (Exception ignored) {
            return new HttpResult(0, null);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void parseWorkspaceCategories(
        String docJson,
        List<String> outNames,
        Map<String, String> outColors,
        Map<String, List<String>> outSubs
    ) {
        try {
            JSONObject doc = new JSONObject(docJson);
            JSONObject fields = doc.optJSONObject("fields");
            if (fields == null) return;
            JSONObject catWrap = fields.optJSONObject("categories");
            if (catWrap == null) return;
            JSONObject arrVal = catWrap.optJSONObject("arrayValue");
            if (arrVal == null) return;
            JSONArray values = arrVal.optJSONArray("values");
            if (values == null) return;

            for (int i = 0; i < values.length(); i++) {
                JSONObject item = values.optJSONObject(i);
                if (item == null) continue;
                JSONObject mapVal = item.optJSONObject("mapValue");
                if (mapVal == null) continue;
                JSONObject cFields = mapVal.optJSONObject("fields");
                if (cFields == null) continue;

                String name = readString(cFields, "name", "").trim();
                if (name.isEmpty()) continue;
                if (!outNames.contains(name)) outNames.add(name);

                String color = readString(cFields, "color", "").trim();
                if (!color.isEmpty()) outColors.put(name, color);

                JSONObject subWrap = cFields.optJSONObject("subcategories");
                if (subWrap != null) {
                    JSONObject subArrVal = subWrap.optJSONObject("arrayValue");
                    JSONArray subVals = subArrVal != null ? subArrVal.optJSONArray("values") : null;
                    if (subVals != null) {
                        List<String> subs = new ArrayList<>();
                        for (int j = 0; j < subVals.length(); j++) {
                            JSONObject sv = subVals.optJSONObject(j);
                            if (sv != null) {
                                String sName = sv.optString("stringValue", "").trim();
                                if (!sName.isEmpty()) subs.add(sName);
                            }
                        }
                        if (!subs.isEmpty()) {
                            outSubs.put(name, subs);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    private static String[] parseWorkspaceQuickAddMeta(String docJson, List<String> outKnownTags) {
        String mode = "fixed";
        String fixed = "09:00";
        int offset = 60;
        try {
            JSONObject doc = new JSONObject(docJson);
            JSONObject fields = doc.optJSONObject("fields");
            if (fields != null) {
                String m = readString(fields, "quickAddDefaultTimeMode", "fixed").trim();
                if (!m.isEmpty()) mode = m;
                String f = readString(fields, "quickAddDefaultTimeFixed", "09:00").trim();
                if (f.matches("^\\d{2}:\\d{2}$")) fixed = f;
                int off = readInt(fields, "quickAddDefaultTimeOffsetMinutes", 60);
                if (off >= 1 && off <= 1440) offset = off;

                JSONObject tagsWrap = fields.optJSONObject("managedTags");
                if (tagsWrap != null) {
                    JSONObject arrVal = tagsWrap.optJSONObject("arrayValue");
                    JSONArray vals = arrVal != null ? arrVal.optJSONArray("values") : null;
                    if (vals != null) {
                        for (int i = 0; i < vals.length(); i++) {
                            JSONObject tv = vals.optJSONObject(i);
                            if (tv != null) {
                                String tg = tv.optString("stringValue", "").trim().toLowerCase(Locale.ROOT);
                                if (!tg.isEmpty() && !outKnownTags.contains(tg)) {
                                    outKnownTags.add(tg);
                                }
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return new String[]{ mode, fixed, String.valueOf(offset) };
    }

    private static int readInt(JSONObject fields, String key, int fallback) {
        if (fields == null) return fallback;
        JSONObject val = fields.optJSONObject(key);
        if (val == null || val.has("nullValue")) return fallback;
        try {
            if (val.has("integerValue")) {
                return Integer.parseInt(val.optString("integerValue", String.valueOf(fallback)));
            }
            if (val.has("doubleValue")) {
                return (int) Math.round(val.optDouble("doubleValue", fallback));
            }
        } catch (Exception ignored) {}
        return fallback;
    }

    private static String readString(JSONObject fields, String key, String fallback) {
        if (fields == null) return fallback;
        JSONObject val = fields.optJSONObject(key);
        if (val == null || val.has("nullValue")) return fallback;
        if (val.has("stringValue")) return val.optString("stringValue", fallback);
        return fallback;
    }

    private static String readNullableString(JSONObject fields, String key) {
        if (fields == null) return null;
        JSONObject val = fields.optJSONObject(key);
        if (val == null || val.has("nullValue")) return null;
        if (val.has("stringValue")) {
            String s = val.optString("stringValue", "").trim();
            return s.isEmpty() ? null : s;
        }
        return null;
    }

    private static boolean readBool(JSONObject fields, String key, boolean fallback) {
        if (fields == null) return fallback;
        JSONObject val = fields.optJSONObject(key);
        if (val == null || val.has("nullValue")) return fallback;
        if (val.has("booleanValue")) return val.optBoolean("booleanValue", fallback);
        return fallback;
    }

    private static String readTimestampOrString(JSONObject fields, String key) {
        if (fields == null) return "";
        JSONObject val = fields.optJSONObject(key);
        if (val == null || val.has("nullValue")) return "";
        if (val.has("timestampValue")) return val.optString("timestampValue", "");
        if (val.has("stringValue")) return val.optString("stringValue", "");
        return "";
    }

    private static boolean isValidDateStr(String s) {
        return s != null && s.matches("^\\d{4}-\\d{2}-\\d{2}$");
    }

    private static Long parseLocalDateTimeMs(String dateStr, String timeStr) {
        if (!isValidDateStr(dateStr)) return null;
        String safeTime = (timeStr != null && timeStr.matches("^\\d{2}:\\d{2}$")) ? timeStr : "09:00";
        try {
            SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
            Date dt = fmt.parse(dateStr + " " + safeTime);
            return dt != null ? dt.getTime() : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static int priorityRank(String priority) {
        if ("critical".equals(priority)) return 0;
        if ("high".equals(priority)) return 1;
        if ("low".equals(priority)) return 3;
        return 2;
    }

    private static String resolveColor(Map<String, String> colors, String catName) {
        if (catName == null || catName.trim().isEmpty()) return "#64748B";
        String direct = colors.get(catName);
        if (direct != null && !direct.isEmpty()) return direct;
        for (Map.Entry<String, String> e : colors.entrySet()) {
            if (e.getKey().equalsIgnoreCase(catName)) return e.getValue();
        }
        return "#64748B";
    }

    private static JSONObject exchangeRefreshToken(String apiKey, String refreshToken) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://securetoken.googleapis.com/v1/token?key=" + URLEncoder.encode(apiKey, "UTF-8"));
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");

            String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refreshToken, "UTF-8");
            try (OutputStream os = conn.getOutputStream()) {
                os.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            String response = readBody(code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream());
            if (code >= 200 && code < 300 && response != null) {
                return new JSONObject(response);
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return null;
    }

    private static int commitTaskToFirestore(
        String projectId,
        String databaseId,
        String uid,
        String taskId,
        String idToken,
        JSONObject task
    ) {
        HttpURLConnection conn = null;
        try {
            String endpoint = "https://firestore.googleapis.com/v1/projects/"
                + URLEncoder.encode(projectId, "UTF-8")
                + "/databases/"
                + URLEncoder.encode(databaseId, "UTF-8")
                + "/documents:commit";
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");

            String docPath = "projects/" + projectId + "/databases/" + databaseId
                + "/documents/users/" + uid + "/tasks/" + taskId;

            String title = task.optString("title", "Tanpa Judul").trim();
            if (title.isEmpty()) title = "Tanpa Judul";
            if (title.length() > 300) title = title.substring(0, 300);

            String category = task.optString("category", "Umum").trim();
            if (category.isEmpty()) category = "Umum";
            if (category.length() > 80) category = category.substring(0, 80);

            String subcategory = task.optString("subcategory", "").trim();
            if (subcategory.length() > 80) subcategory = subcategory.substring(0, 80);

            String priority = task.optString("priority", "medium");
            if (!"low".equals(priority) && !"high".equals(priority) && !"critical".equals(priority)) {
                priority = "medium";
            }

            String recurrence = task.optString("recurrence", "none");
            if (!"daily".equals(recurrence)
                && !"weekly".equals(recurrence)
                && !"monthly".equals(recurrence)
                && !"yearly".equals(recurrence)
                && !"custom".equals(recurrence)) {
                recurrence = "none";
            }

            boolean hasDl = task.optBoolean("hasDeadline", false)
                && !task.isNull("dueDate")
                && !task.optString("dueDate", "").trim().isEmpty();
            boolean hasRem = !hasDl
                && task.optBoolean("hasReminder", false)
                && !task.isNull("reminderDate")
                && !task.optString("reminderDate", "").trim().isEmpty();

            if (!hasDl && !hasRem) {
                recurrence = "none";
            }

            String dueDate = hasDl ? task.optString("dueDate", "").trim() : null;
            String dueTime = hasDl ? task.optString("dueTime", "09:00").trim() : null;
            if (hasDl && (dueTime == null || dueTime.isEmpty())) dueTime = "09:00";

            String remDate = hasRem ? task.optString("reminderDate", "").trim() : null;
            String remTime = hasRem ? task.optString("reminderTime", "09:00").trim() : null;
            if (hasRem && (remTime == null || remTime.isEmpty())) remTime = "09:00";

            JSONObject fields = new JSONObject();
            fields.put("id", strVal(taskId));
            fields.put("ownerId", strVal(uid));
            fields.put("title", strVal(title));
            fields.put("description", strVal(""));
            fields.put("category", strVal(category));
            fields.put("subcategory", strVal(subcategory));
            fields.put("priority", strVal(priority));
            fields.put("hasDeadline", boolVal(hasDl));
            fields.put("dueDate", dueDate != null ? strVal(dueDate) : nullVal());
            fields.put("dueTime", dueTime != null ? strVal(dueTime) : nullVal());
            fields.put("hasReminder", boolVal(hasRem));
            fields.put("reminderDate", remDate != null ? strVal(remDate) : nullVal());
            fields.put("reminderTime", remTime != null ? strVal(remTime) : nullVal());

            JSONArray tagsSrc = task.optJSONArray("tags");
            JSONArray tagVals = new JSONArray();
            if (tagsSrc != null) {
                for (int i = 0; i < Math.min(20, tagsSrc.length()); i++) {
                    String tg = tagsSrc.optString(i, "").trim();
                    if (!tg.isEmpty()) tagVals.put(strVal(tg));
                }
            }
            fields.put("tags", arrayVal(tagVals));

            fields.put("recurrence", strVal(recurrence));
            fields.put("customIntervalValue", intVal(1));
            fields.put("customIntervalUnit", strVal("days"));
            fields.put("autoRegenerate", boolVal(!"none".equals(recurrence)));
            fields.put("resetSubtasksOnRepeat", boolVal(true));

            JSONArray notifyVals = new JSONArray();
            if (hasDl || hasRem) {
                notifyVals.put(strVal("on_time"));
            }
            fields.put("notifyOffsets", arrayVal(notifyVals));
            fields.put("customNotifs", arrayVal(new JSONArray()));
            fields.put("subtasks", arrayVal(new JSONArray()));
            fields.put("status", strVal("active"));
            fields.put("cycleCount", intVal(1));
            fields.put("completedAt", nullVal());
            fields.put("needsDetails", boolVal(true));

            JSONObject updateDoc = new JSONObject();
            updateDoc.put("name", docPath);
            updateDoc.put("fields", fields);

            JSONObject currentDoc = new JSONObject();
            currentDoc.put("exists", false);

            JSONArray transforms = new JSONArray();
            transforms.put(new JSONObject().put("fieldPath", "createdAt").put("setToServerValue", "REQUEST_TIME"));
            transforms.put(new JSONObject().put("fieldPath", "updatedAt").put("setToServerValue", "REQUEST_TIME"));

            JSONObject write = new JSONObject();
            write.put("update", updateDoc);
            write.put("currentDocument", currentDoc);
            write.put("updateTransforms", transforms);

            JSONObject payload = new JSONObject();
            payload.put("writes", new JSONArray().put(write));

            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            if (code == 400 || code == 409) {
                String err = readBody(conn.getErrorStream());
                if (err != null && (err.contains("ALREADY_EXISTS") || err.contains("FAILED_PRECONDITION"))) {
                    return 409;
                }
            }
            return code;
        } catch (Exception ignored) {
            return 0;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static class CompletionSyncResult {
        final boolean ok;
        final int httpCode;
        final boolean regeneratedInCloud;

        CompletionSyncResult(boolean ok, int httpCode, boolean regeneratedInCloud) {
            this.ok = ok;
            this.httpCode = httpCode;
            this.regeneratedInCloud = regeneratedInCloud;
        }
    }

    private static HttpResult fetchTaskDoc(
        String projectId,
        String databaseId,
        String uid,
        String taskId,
        String idToken
    ) {
        HttpURLConnection conn = null;
        try {
            String endpoint = "https://firestore.googleapis.com/v1/projects/"
                + URLEncoder.encode(projectId, "UTF-8")
                + "/databases/"
                + URLEncoder.encode(databaseId, "UTF-8")
                + "/documents/users/"
                + URLEncoder.encode(uid, "UTF-8")
                + "/tasks/"
                + URLEncoder.encode(taskId, "UTF-8");
            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            int code = conn.getResponseCode();
            String body = readBody(code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream());
            return new HttpResult(code, body);
        } catch (Exception ignored) {
            return new HttpResult(0, null);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String computeNextCycleDate(
        String baseDateStr,
        String recurrence,
        int customValue,
        String customUnit
    ) {
        SimpleDateFormat fmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        Calendar cal = Calendar.getInstance();
        if (isValidDateStr(baseDateStr)) {
            try {
                Date parsed = fmt.parse(baseDateStr);
                if (parsed != null) cal.setTime(parsed);
            } catch (Exception ignored) {}
        }
        int step = Math.max(1, customValue);
        if ("daily".equals(recurrence)) {
            cal.add(Calendar.DAY_OF_MONTH, 1);
        } else if ("weekly".equals(recurrence)) {
            cal.add(Calendar.DAY_OF_MONTH, 7);
        } else if ("monthly".equals(recurrence)) {
            cal.add(Calendar.MONTH, 1);
        } else if ("yearly".equals(recurrence)) {
            cal.add(Calendar.YEAR, 1);
        } else if ("custom".equals(recurrence)) {
            if ("weeks".equals(customUnit)) cal.add(Calendar.DAY_OF_MONTH, step * 7);
            else if ("months".equals(customUnit)) cal.add(Calendar.MONTH, step);
            else if ("years".equals(customUnit)) cal.add(Calendar.YEAR, step);
            else cal.add(Calendar.DAY_OF_MONTH, step);
        }
        return fmt.format(cal.getTime());
    }

    private static CompletionSyncResult commitTaskCompletionToFirestore(
        String projectId,
        String databaseId,
        String uid,
        String taskId,
        String idToken,
        String completedAtIso
    ) {
        HttpResult docRes = fetchTaskDoc(projectId, databaseId, uid, taskId, idToken);
        if (docRes.code == 401) {
            return new CompletionSyncResult(false, 401, false);
        }
        if (docRes.code == 404) {
            return new CompletionSyncResult(true, 404, false);
        }
        if (docRes.code < 200 || docRes.code >= 300 || docRes.body == null) {
            return new CompletionSyncResult(false, docRes.code, false);
        }

        HttpURLConnection conn = null;
        try {
            JSONObject docObj = new JSONObject(docRes.body);
            JSONObject fields = docObj.optJSONObject("fields");
            if (fields == null) {
                return new CompletionSyncResult(false, 500, false);
            }

            String curStatus = readString(fields, "status", "active");
            if ("completed".equals(curStatus)) {
                return new CompletionSyncResult(true, 200, false);
            }

            String dueDate = readNullableString(fields, "dueDate");
            boolean hasDl = readBool(fields, "hasDeadline", false) && isValidDateStr(dueDate);
            String remDate = readNullableString(fields, "reminderDate");
            boolean hasRem = !hasDl && readBool(fields, "hasReminder", false) && isValidDateStr(remDate);
            String recurrence = readString(fields, "recurrence", "none");
            boolean autoRegen = readBool(fields, "autoRegenerate", false);
            boolean isRegen = (hasDl || hasRem) && !"none".equals(recurrence) && autoRegen;

            JSONObject updateFields = new JSONObject();
            JSONArray maskPaths = new JSONArray();

            if (isRegen) {
                String baseDate = hasDl ? dueDate : remDate;
                int customVal = readInt(fields, "customIntervalValue", 1);
                String customUnit = readString(fields, "customIntervalUnit", "days");
                String nextDate = computeNextCycleDate(baseDate, recurrence, customVal, customUnit);
                int curCycle = readInt(fields, "cycleCount", 1);

                if (hasDl) {
                    updateFields.put("dueDate", strVal(nextDate));
                    maskPaths.put("dueDate");
                } else {
                    updateFields.put("reminderDate", strVal(nextDate));
                    maskPaths.put("reminderDate");
                }
                updateFields.put("cycleCount", intVal(Math.min(100000, curCycle + 1)));
                maskPaths.put("cycleCount");

                boolean resetSubs = readBool(fields, "resetSubtasksOnRepeat", true);
                if (resetSubs && fields.has("subtasks")) {
                    JSONObject subWrap = fields.optJSONObject("subtasks");
                    JSONObject arrVal = subWrap != null ? subWrap.optJSONObject("arrayValue") : null;
                    JSONArray subVals = arrVal != null ? arrVal.optJSONArray("values") : null;
                    if (subVals != null && subVals.length() > 0) {
                        JSONArray nextSubVals = new JSONArray();
                        for (int i = 0; i < subVals.length(); i++) {
                            JSONObject item = subVals.optJSONObject(i);
                            if (item == null) continue;
                            JSONObject cloned = new JSONObject(item.toString());
                            JSONObject mapVal = cloned.optJSONObject("mapValue");
                            if (mapVal != null) {
                                JSONObject mFields = mapVal.optJSONObject("fields");
                                if (mFields == null) {
                                    mFields = new JSONObject();
                                    mapVal.put("fields", mFields);
                                }
                                mFields.put("done", boolVal(false));
                                mFields.put("completedAt", nullVal());
                            }
                            nextSubVals.put(cloned);
                        }
                        updateFields.put("subtasks", arrayVal(nextSubVals));
                        maskPaths.put("subtasks");
                    }
                }
            } else {
                String safeCompletedAt = completedAtIso.length() > 40
                    ? completedAtIso.substring(0, 40)
                    : completedAtIso;
                updateFields.put("status", strVal("completed"));
                updateFields.put("completedAt", strVal(safeCompletedAt));
                maskPaths.put("status");
                maskPaths.put("completedAt");
            }

            String docPath = "projects/" + projectId + "/databases/" + databaseId
                + "/documents/users/" + uid + "/tasks/" + taskId;
            String endpoint = "https://firestore.googleapis.com/v1/projects/"
                + URLEncoder.encode(projectId, "UTF-8")
                + "/databases/"
                + URLEncoder.encode(databaseId, "UTF-8")
                + "/documents:commit";

            JSONObject updateDoc = new JSONObject()
                .put("name", docPath)
                .put("fields", updateFields);

            JSONArray transforms = new JSONArray()
                .put(new JSONObject().put("fieldPath", "updatedAt").put("setToServerValue", "REQUEST_TIME"));

            JSONObject write = new JSONObject()
                .put("update", updateDoc)
                .put("updateMask", new JSONObject().put("fieldPaths", maskPaths))
                .put("currentDocument", new JSONObject().put("exists", true))
                .put("updateTransforms", transforms);

            JSONObject payload = new JSONObject().put("writes", new JSONArray().put(write));

            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(12000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + idToken);
            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            return new CompletionSyncResult(code >= 200 && code < 300, code, isRegen);
        } catch (Exception ignored) {
            return new CompletionSyncResult(false, 0, false);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static JSONObject strVal(String v) throws Exception {
        return new JSONObject().put("stringValue", v != null ? v : "");
    }

    private static JSONObject boolVal(boolean v) throws Exception {
        return new JSONObject().put("booleanValue", v);
    }

    private static JSONObject intVal(int v) throws Exception {
        return new JSONObject().put("integerValue", String.valueOf(v));
    }

    private static JSONObject nullVal() throws Exception {
        return new JSONObject().put("nullValue", JSONObject.NULL);
    }

    private static JSONObject arrayVal(JSONArray values) throws Exception {
        JSONObject inner = new JSONObject();
        if (values != null && values.length() > 0) {
            inner.put("values", values);
        }
        return new JSONObject().put("arrayValue", inner);
    }

    private static String readBody(InputStream is) {
        if (is == null) return null;
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
            return sb.toString();
        } catch (Exception ignored) {
            return null;
        }
    }
}
