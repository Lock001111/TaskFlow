package com.taskflowpro.app.widget;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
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
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class WidgetCloudSyncHelper {
    private static final int SYNC_JOB_ID = 74001;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    private WidgetCloudSyncHelper() {}

    public static void syncPendingAsync(final Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        scheduleFallbackJob(appCtx);
        EXECUTOR.execute(() -> syncPendingNow(appCtx));
    }

    public static void scheduleFallbackJob(Context context) {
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
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler != null) {
                scheduler.cancel(SYNC_JOB_ID);
            }
        } catch (Exception ignored) {}
    }

    public static synchronized boolean syncPendingNow(Context context) {
        if (context == null) return true;
        List<JSONObject> pending = WidgetPrefs.getPendingCloudSyncTasks(context);
        if (pending.isEmpty()) {
            cancelFallbackJob(context);
            return true;
        }

        String authRaw = WidgetPrefs.getCloudAuthJson(context);
        if (authRaw == null || authRaw.trim().isEmpty()) {
            return false;
        }

        try {
            JSONObject auth = new JSONObject(authRaw);
            String uid = auth.optString("uid", "").trim();
            String refreshToken = auth.optString("refreshToken", "").trim();
            String apiKey = auth.optString("apiKey", "").trim();
            String projectId = auth.optString("projectId", "").trim();
            String databaseId = auth.optString("databaseId", "(default)").trim();
            if (databaseId.isEmpty()) databaseId = "(default)";

            if (uid.isEmpty() || apiKey.isEmpty() || projectId.isEmpty()) {
                return false;
            }

            String idToken = auth.optString("idToken", "").trim();
            long expiresAt = auth.optLong("expiresAt", 0L);
            if (idToken.isEmpty() || System.currentTimeMillis() + 60_000L >= expiresAt) {
                if (refreshToken.isEmpty()) {
                    return false;
                }
                JSONObject refreshed = exchangeRefreshToken(apiKey, refreshToken);
                if (refreshed == null) {
                    return false;
                }
                idToken = refreshed.optString("id_token", "");
                String nextRefresh = refreshed.optString("refresh_token", refreshToken);
                long expiresInSec = Long.parseLong(refreshed.optString("expires_in", "3600"));
                if (idToken.isEmpty()) {
                    return false;
                }
                auth.put("idToken", idToken);
                auth.put("refreshToken", nextRefresh);
                auth.put("expiresAt", System.currentTimeMillis() + (expiresInSec * 1000L));
                WidgetPrefs.saveCloudAuthJson(context, auth.toString());
            }

            boolean allOk = true;
            for (JSONObject task : pending) {
                String taskId = task.optString("id", "").trim();
                if (taskId.isEmpty()) continue;

                int status = commitTaskToFirestore(projectId, databaseId, uid, taskId, idToken, task);
                if (status == 401 && !refreshToken.isEmpty()) {
                    JSONObject refreshed = exchangeRefreshToken(apiKey, refreshToken);
                    if (refreshed != null && !refreshed.optString("id_token", "").isEmpty()) {
                        idToken = refreshed.optString("id_token", "");
                        long expiresInSec = Long.parseLong(refreshed.optString("expires_in", "3600"));
                        auth.put("idToken", idToken);
                        auth.put("refreshToken", refreshed.optString("refresh_token", refreshToken));
                        auth.put("expiresAt", System.currentTimeMillis() + (expiresInSec * 1000L));
                        WidgetPrefs.saveCloudAuthJson(context, auth.toString());
                        status = commitTaskToFirestore(projectId, databaseId, uid, taskId, idToken, task);
                    }
                }

                if (status == 200 || status == 409) {
                    WidgetPrefs.markCloudSyncedTask(context, taskId);
                } else {
                    allOk = false;
                }
            }

            if (allOk && !WidgetPrefs.hasPendingCloudSync(context)) {
                cancelFallbackJob(context);
            }
            return allOk;
        } catch (Exception ignored) {
            return false;
        }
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

            String priority = task.optString("priority", "medium");
            if (!"low".equals(priority) && !"high".equals(priority) && !"critical".equals(priority)) {
                priority = "medium";
            }

            boolean hasDl = task.optBoolean("hasDeadline", false)
                && !task.isNull("dueDate")
                && !task.optString("dueDate", "").trim().isEmpty();
            boolean hasRem = !hasDl
                && task.optBoolean("hasReminder", false)
                && !task.isNull("reminderDate")
                && !task.optString("reminderDate", "").trim().isEmpty();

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
            fields.put("subcategory", strVal(""));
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

            fields.put("recurrence", strVal("none"));
            fields.put("customIntervalValue", intVal(1));
            fields.put("customIntervalUnit", strVal("days"));
            fields.put("autoRegenerate", boolVal(false));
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
