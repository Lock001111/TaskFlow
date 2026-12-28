package com.taskflowpro.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.taskflowpro.app.widget.WidgetSyncJobService;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

public final class ApkUpdateHelper {
    public static final int PERIODIC_UPDATE_CHECK_JOB_ID = 74003;

    private static final String UPDATE_PREFS_NAME = "TaskFlowApkUpdatePrefs";
    private static final String KEY_AUTO_CHECK = "auto_check";
    private static final String KEY_GITHUB_REPO = "github_repo";
    private static final String KEY_DISMISSED_VERSION = "dismissed_version";
    private static final String KEY_PUSH_ENABLED = "push_enabled";
    private static final String KEY_LAST_CHECK_AT_MS = "last_check_at_ms";
    private static final String KEY_LAST_NOTIFIED_VERSION = "last_notified_version";

    private static final long PERIODIC_JOB_INTERVAL_MS = 24L * 60L * 60L * 1000L;
    private static final long BACKGROUND_CHECK_INTERVAL_MS = 23L * 60L * 60L * 1000L;
    private static final String UPDATE_CHANNEL_ID = "taskflow_app_updates";
    private static final int UPDATE_NOTIF_ID = 74901;
    private static final Pattern GITHUB_URL_PATTERN = Pattern.compile(
        "^https?://github\\.com/([^/\\s#?]+)/([^/\\s#?]+)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern GITHUB_SLUG_PATTERN = Pattern.compile(
        "^([a-zA-Z0-9_.-]+)/([a-zA-Z0-9_.-]+?)(?:\\.git)?$"
    );

    private static final ExecutorService DOWNLOAD_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final ExecutorService BACKGROUND_CHECK_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private static final Object STATE_LOCK = new Object();
    private static final Object BG_CHECK_LOCK = new Object();
    private static String status = "idle"; // idle | downloading | permission_required | installing | error
    private static int progress = 0;
    private static long downloadedBytes = 0L;
    private static long totalBytes = 0L;
    private static String targetVersion = "";
    private static String errorMessage = "";
    private static String pendingApkPath = "";

    private ApkUpdateHelper() {}

    public static boolean canInstallPackages(Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                return context.getPackageManager().canRequestPackageInstalls();
            } catch (Exception ignored) {
                return false;
            }
        }
        return true;
    }

    public static String getNativeAppVersionJson(Context context) {
        JSONObject obj = new JSONObject();
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            obj.put("versionName", pi.versionName != null ? pi.versionName : "");
            long code = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? pi.getLongVersionCode()
                : pi.versionCode;
            obj.put("versionCode", code);
        } catch (Exception ignored) {
            try {
                obj.put("versionName", "");
                obj.put("versionCode", 0);
            } catch (Exception ignored2) {}
        }
        return obj.toString();
    }

    public static String getStatusJson(Context context) {
        JSONObject obj = new JSONObject();
        synchronized (STATE_LOCK) {
            try {
                obj.put("status", status);
                obj.put("progress", progress);
                obj.put("downloadedBytes", downloadedBytes);
                obj.put("totalBytes", totalBytes);
                obj.put("version", targetVersion);
                obj.put("error", errorMessage);
                obj.put("canInstall", canInstallPackages(context));
                obj.put("hasPendingApk", pendingApkPath != null && !pendingApkPath.isEmpty() && new File(pendingApkPath).exists());
            } catch (Exception ignored) {}
        }
        return obj.toString();
    }

    public static void downloadAndInstallApk(Context context, String downloadUrl, String version) {
        if (context == null || downloadUrl == null) return;
        final Context appCtx = context.getApplicationContext();
        final String cleanUrl = downloadUrl.trim();
        final String cleanVersion = version != null ? version.trim() : "";

        if (!cleanUrl.startsWith("https://")) {
            setErrorState("URL APK harus menggunakan HTTPS yang aman.");
            return;
        }

        synchronized (STATE_LOCK) {
            if ("downloading".equals(status)) {
                return;
            }
            status = "downloading";
            progress = 0;
            downloadedBytes = 0L;
            totalBytes = 0L;
            targetVersion = cleanVersion;
            errorMessage = "";
        }

        DOWNLOAD_EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            File tmpFile = null;
            try {
                File dir = new File(appCtx.getCacheDir(), "apk_updates");
                if (!dir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    dir.mkdirs();
                } else {
                    File[] oldFiles = dir.listFiles();
                    if (oldFiles != null) {
                        for (File f : oldFiles) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }

                String safeVer = cleanVersion.replaceAll("[^a-zA-Z0-9._-]", "");
                if (safeVer.isEmpty()) safeVer = "latest";
                File destFile = new File(dir, "TaskFlowPro-v" + safeVer + ".apk");
                tmpFile = new File(dir, "TaskFlowPro-v" + safeVer + ".apk.tmp");

                conn = openWithRedirects(cleanUrl, 0);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    throw new IllegalStateException("Gagal mengunduh APK (HTTP " + code + ").");
                }

                long len = conn.getContentLengthLong();
                synchronized (STATE_LOCK) {
                    totalBytes = Math.max(0L, len);
                }

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream out = new FileOutputStream(tmpFile)
                ) {
                    byte[] buffer = new byte[16384];
                    long readTotal = 0L;
                    int count;
                    while ((count = in.read(buffer)) != -1) {
                        out.write(buffer, 0, count);
                        readTotal += count;
                        synchronized (STATE_LOCK) {
                            downloadedBytes = readTotal;
                            if (totalBytes > 0L) {
                                progress = (int) Math.min(100L, (readTotal * 100L) / totalBytes);
                            }
                        }
                    }
                    out.flush();
                }

                if (!tmpFile.exists() || tmpFile.length() < 1024 || !isZipMagic(tmpFile)) {
                    throw new IllegalStateException("File APK yang diunduh tidak valid atau rusak.");
                }

                if (destFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    destFile.delete();
                }
                if (!tmpFile.renameTo(destFile)) {
                    throw new IllegalStateException("Gagal menyimpan file APK ke penyimpanan sementara.");
                }

                synchronized (STATE_LOCK) {
                    progress = 100;
                    pendingApkPath = destFile.getAbsolutePath();
                }

                MAIN_HANDLER.post(() -> triggerInstallFlow(appCtx, destFile));
            } catch (Exception ex) {
                if (tmpFile != null && tmpFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                String msg = ex.getMessage() != null && !ex.getMessage().isEmpty()
                    ? ex.getMessage()
                    : "Gagal mengunduh file APK.";
                setErrorState(msg);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    public static void installPendingApk(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        String path;
        synchronized (STATE_LOCK) {
            path = pendingApkPath;
        }
        if (path == null || path.isEmpty()) return;
        File apkFile = new File(path);
        if (!apkFile.exists()) {
            setErrorState("File APK sementara sudah tidak ditemukan. Silakan unduh ulang.");
            return;
        }
        MAIN_HANDLER.post(() -> triggerInstallFlow(appCtx, apkFile));
    }

    public static void resumePendingInstallIfPermitted(Context context) {
        if (context == null) return;
        boolean shouldResume;
        String path;
        synchronized (STATE_LOCK) {
            shouldResume = "permission_required".equals(status) && pendingApkPath != null && !pendingApkPath.isEmpty();
            path = pendingApkPath;
        }
        if (!shouldResume || !canInstallPackages(context)) return;
        File apkFile = new File(path);
        if (apkFile.exists()) {
            triggerInstallFlow(context.getApplicationContext(), apkFile);
        }
    }

    private static void triggerInstallFlow(Context context, File apkFile) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !canInstallPackages(context)) {
                synchronized (STATE_LOCK) {
                    status = "permission_required";
                    pendingApkPath = apkFile.getAbsolutePath();
                }
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + context.getPackageName())
                );
                permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(permIntent);
                return;
            }

            Uri contentUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

            synchronized (STATE_LOCK) {
                status = "installing";
                errorMessage = "";
            }
            context.startActivity(installIntent);
        } catch (Exception ex) {
            String msg = ex.getMessage() != null && !ex.getMessage().isEmpty()
                ? ex.getMessage()
                : "Gagal membuka pemasang paket Android.";
            setErrorState(msg);
        }
    }

    private static HttpURLConnection openWithRedirects(String urlStr, int depth) throws Exception {
        if (depth > 6) {
            throw new IllegalStateException("Terlalu banyak pengalihan saat mengunduh APK.");
        }
        if (urlStr == null || !urlStr.startsWith("https://")) {
            throw new IllegalStateException("Pengalihan unduhan bukan HTTPS.");
        }
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        conn.setRequestProperty("User-Agent", "TaskFlowPro-Android-Updater");
        int code = conn.getResponseCode();
        if (code == HttpURLConnection.HTTP_MOVED_PERM ||
            code == HttpURLConnection.HTTP_MOVED_TEMP ||
            code == HttpURLConnection.HTTP_SEE_OTHER ||
            code == 307 ||
            code == 308) {
            String location = conn.getHeaderField("Location");
            conn.disconnect();
            if (location == null || location.trim().isEmpty()) {
                throw new IllegalStateException("Tautan unduhan APK kosong.");
            }
            URL nextUrl = new URL(url, location.trim());
            return openWithRedirects(nextUrl.toString(), depth + 1);
        }
        return conn;
    }

    private static boolean isZipMagic(File file) {
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] header = new byte[2];
            int n = fis.read(header);
            return n == 2 && header[0] == 'P' && header[1] == 'K';
        } catch (Exception ignored) {
            return false;
        }
    }

    private static void setErrorState(String msg) {
        synchronized (STATE_LOCK) {
            status = "error";
            errorMessage = msg != null ? msg : "Gagal memperbarui aplikasi.";
        }
    }

    public static void saveUpdateConfigJson(Context context, String json) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(UPDATE_PREFS_NAME, Context.MODE_PRIVATE);
        if (json == null || json.trim().isEmpty()) {
            prefs.edit()
                .remove(KEY_GITHUB_REPO)
                .remove(KEY_DISMISSED_VERSION)
                .apply();
            ensurePeriodicUpdateCheckScheduled(appCtx);
            return;
        }
        try {
            JSONObject obj = new JSONObject(json);
            SharedPreferences.Editor ed = prefs.edit();
            if (obj.has("autoCheckApkUpdate")) {
                ed.putBoolean(KEY_AUTO_CHECK, obj.optBoolean("autoCheckApkUpdate", true));
            }
            if (obj.has("pushEnabled")) {
                ed.putBoolean(KEY_PUSH_ENABLED, obj.optBoolean("pushEnabled", true));
            }
            if (obj.has("githubUpdateRepo")) {
                ed.putString(KEY_GITHUB_REPO, normalizeGithubRepo(obj.optString("githubUpdateRepo", "")));
            }
            if (obj.has("dismissedVersion")) {
                ed.putString(KEY_DISMISSED_VERSION, stripVersionPrefix(obj.optString("dismissedVersion", "")));
            }
            if (obj.optBoolean("markCheckedNow", false)) {
                ed.putLong(KEY_LAST_CHECK_AT_MS, System.currentTimeMillis());
            }
            String notifiedVer = stripVersionPrefix(obj.optString("notifiedVersion", ""));
            if (!notifiedVer.isEmpty()) {
                ed.putString(KEY_LAST_NOTIFIED_VERSION, notifiedVer);
            }
            ed.apply();
        } catch (Exception ignored) {
            // Keep existing configuration on malformed payload
        }
        ensurePeriodicUpdateCheckScheduled(appCtx);
    }

    public static void ensurePeriodicUpdateCheckScheduled(Context context) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        BACKGROUND_CHECK_EXECUTOR.execute(() -> ensurePeriodicUpdateCheckScheduledInternal(appCtx));
    }

    private static void ensurePeriodicUpdateCheckScheduledInternal(Context context) {
        if (context == null) return;
        try {
            SharedPreferences prefs = context.getSharedPreferences(UPDATE_PREFS_NAME, Context.MODE_PRIVATE);
            boolean autoCheck = prefs.getBoolean(KEY_AUTO_CHECK, true);
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;

            if (!autoCheck) {
                scheduler.cancel(PERIODIC_UPDATE_CHECK_JOB_ID);
                return;
            }

            List<JobInfo> jobs = scheduler.getAllPendingJobs();
            if (jobs != null) {
                for (JobInfo j : jobs) {
                    if (j.getId() == PERIODIC_UPDATE_CHECK_JOB_ID) {
                        return;
                    }
                }
            }

            ComponentName serviceComponent = new ComponentName(context, WidgetSyncJobService.class);
            JobInfo.Builder builder = new JobInfo.Builder(PERIODIC_UPDATE_CHECK_JOB_ID, serviceComponent)
                .setPeriodic(PERIODIC_JOB_INTERVAL_MS)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                builder.setRequiresBatteryNotLow(false);
            }
            scheduler.schedule(builder.build());
        } catch (Exception ignored) {}
    }

    public static void checkUpdateInBackgroundIfDueAsync(Context context, final Runnable onDone) {
        if (context == null) {
            if (onDone != null) onDone.run();
            return;
        }
        final Context appCtx = context.getApplicationContext();
        BACKGROUND_CHECK_EXECUTOR.execute(() -> {
            try {
                checkUpdateInBackgroundIfDue(appCtx);
            } finally {
                if (onDone != null) onDone.run();
            }
        });
    }

    public static boolean checkUpdateInBackgroundIfDue(Context context) {
        if (context == null) return true;
        Context appCtx = context.getApplicationContext();
        synchronized (BG_CHECK_LOCK) {
            SharedPreferences prefs = appCtx.getSharedPreferences(UPDATE_PREFS_NAME, Context.MODE_PRIVATE);
            boolean autoCheck = prefs.getBoolean(KEY_AUTO_CHECK, true);
            boolean pushEnabled = prefs.getBoolean(KEY_PUSH_ENABLED, true);
            if (!autoCheck || !pushEnabled) {
                return true;
            }

            long nowMs = System.currentTimeMillis();
            long lastCheckAtMs = prefs.getLong(KEY_LAST_CHECK_AT_MS, 0L);
            if (lastCheckAtMs > 0L && nowMs >= lastCheckAtMs && (nowMs - lastCheckAtMs) < BACKGROUND_CHECK_INTERVAL_MS) {
                return true;
            }

            String repo = resolveConfiguredGithubRepo(appCtx, prefs);
            if (repo.isEmpty()) {
                return true;
            }

            try {
                JSONObject release = fetchLatestGithubRelease(repo);
                prefs.edit().putLong(KEY_LAST_CHECK_AT_MS, nowMs).apply();
                if (release == null) {
                    return true;
                }

                String latestVersion = stripVersionPrefix(release.optString("tag_name", ""));
                String currentVersion = getInstalledVersionName(appCtx);
                if (latestVersion.isEmpty() || currentVersion.isEmpty()) {
                    return true;
                }
                if (compareSemver(latestVersion, currentVersion) <= 0) {
                    return true;
                }

                if (!hasValidApkAsset(release)) {
                    return true;
                }

                String dismissedVersion = prefs.getString(KEY_DISMISSED_VERSION, "");
                String lastNotifiedVersion = prefs.getString(KEY_LAST_NOTIFIED_VERSION, "");
                if (latestVersion.equals(dismissedVersion) || latestVersion.equals(lastNotifiedVersion)) {
                    return true;
                }

                if (showBackgroundUpdateNotification(appCtx, currentVersion, latestVersion)) {
                    prefs.edit().putString(KEY_LAST_NOTIFIED_VERSION, latestVersion).apply();
                }
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private static String resolveConfiguredGithubRepo(Context context, SharedPreferences prefs) {
        String fromPrefs = normalizeGithubRepo(prefs.getString(KEY_GITHUB_REPO, ""));
        if (!fromPrefs.isEmpty()) {
            return fromPrefs;
        }
        try {
            int resId = context.getResources().getIdentifier("default_github_repo", "string", context.getPackageName());
            if (resId != 0) {
                return normalizeGithubRepo(context.getString(resId));
            }
        } catch (Exception ignored) {}
        return "";
    }

    private static String normalizeGithubRepo(String raw) {
        if (raw == null) return "";
        String input = raw.trim();
        if (input.isEmpty()) return "";
        Matcher urlMatcher = GITHUB_URL_PATTERN.matcher(input);
        if (urlMatcher.find()) {
            String owner = urlMatcher.group(1);
            String repo = urlMatcher.group(2);
            if (owner != null && repo != null) {
                repo = repo.replaceAll("(?i)\\.git$", "");
                return owner + "/" + repo;
            }
        }
        Matcher slugMatcher = GITHUB_SLUG_PATTERN.matcher(input);
        if (slugMatcher.matches()) {
            return slugMatcher.group(1) + "/" + slugMatcher.group(2);
        }
        return "";
    }

    private static JSONObject fetchLatestGithubRelease(String repo) throws Exception {
        HttpURLConnection latestConn = null;
        try {
            latestConn = openGithubJsonConnection("https://api.github.com/repos/" + repo + "/releases/latest");
            int code = latestConn.getResponseCode();
            if (code >= 200 && code < 300) {
                String body = readStreamFully(latestConn.getInputStream());
                return new JSONObject(body);
            }
            if (code != 404) {
                throw new IllegalStateException("GitHub API HTTP " + code);
            }
        } finally {
            if (latestConn != null) latestConn.disconnect();
        }

        HttpURLConnection listConn = null;
        try {
            listConn = openGithubJsonConnection("https://api.github.com/repos/" + repo + "/releases?per_page=5");
            int code = listConn.getResponseCode();
            if (code < 200 || code >= 300) {
                if (code == 404) return null;
                throw new IllegalStateException("GitHub releases list HTTP " + code);
            }
            String body = readStreamFully(listConn.getInputStream());
            JSONArray arr = new JSONArray(body);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item != null && !item.optBoolean("draft", false) && !item.optBoolean("prerelease", false)) {
                    return item;
                }
            }
            return null;
        } finally {
            if (listConn != null) listConn.disconnect();
        }
    }

    private static HttpURLConnection openGithubJsonConnection(String urlStr) throws Exception {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(12000);
        conn.setRequestProperty("Accept", "application/vnd.github+json");
        conn.setRequestProperty("User-Agent", "TaskFlowPro-Android-Updater");
        return conn;
    }

    private static String readStreamFully(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            char[] buf = new char[4096];
            int n;
            while ((n = reader.read(buf)) != -1) {
                sb.append(buf, 0, n);
            }
        }
        return sb.toString();
    }

    private static boolean hasValidApkAsset(JSONObject release) {
        JSONArray assets = release.optJSONArray("assets");
        if (assets == null) return false;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.optJSONObject(i);
            if (asset == null) continue;
            String name = asset.optString("name", "").trim().toLowerCase();
            String url = asset.optString("browser_download_url", "").trim();
            if (name.endsWith(".apk") && url.startsWith("https://")) {
                return true;
            }
        }
        return false;
    }

    private static String getInstalledVersionName(Context context) {
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return stripVersionPrefix(pi != null && pi.versionName != null ? pi.versionName : "");
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String stripVersionPrefix(String raw) {
        if (raw == null) return "";
        String s = raw.trim().replaceFirst("^[vV]", "");
        int dashIdx = s.indexOf('-');
        if (dashIdx >= 0) s = s.substring(0, dashIdx);
        int plusIdx = s.indexOf('+');
        if (plusIdx >= 0) s = s.substring(0, plusIdx);
        return s.trim();
    }

    private static int compareSemver(String a, String b) {
        String[] pa = stripVersionPrefix(a).split("\\.");
        String[] pb = stripVersionPrefix(b).split("\\.");
        int len = Math.max(Math.max(pa.length, pb.length), 3);
        for (int i = 0; i < len; i++) {
            int va = i < pa.length ? parseDigits(pa[i]) : 0;
            int vb = i < pb.length ? parseDigits(pb[i]) : 0;
            if (va > vb) return 1;
            if (va < vb) return -1;
        }
        return 0;
    }

    private static int parseDigits(String token) {
        if (token == null) return 0;
        String clean = token.replaceAll("[^0-9]", "");
        if (clean.isEmpty()) return 0;
        try {
            return Integer.parseInt(clean);
        } catch (Exception ignored) {
            return 0;
        }
    }

    private static boolean showBackgroundUpdateNotification(
        Context context,
        String currentVersion,
        String latestVersion
    ) {
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                int perm = context.checkSelfPermission("android.permission.POST_NOTIFICATIONS");
                if (perm != PackageManager.PERMISSION_GRANTED) {
                    return false;
                }
            }
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && !nm.areNotificationsEnabled()) {
                return false;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    UPDATE_CHANNEL_ID,
                    "Pembaruan Aplikasi",
                    NotificationManager.IMPORTANCE_DEFAULT
                );
                channel.setDescription("Pemberitahuan otomatis saat versi APK TaskFlow Pro terbaru tersedia");
                nm.createNotificationChannel(channel);
            }

            Intent openIntent = new Intent(
                Intent.ACTION_VIEW,
                Uri.parse("taskflowpro://open?action=check-update"),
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
                UPDATE_NOTIF_ID,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            String title = "Update Tersedia: TaskFlow Pro v" + latestVersion;
            String body = "Versi terpasang v" + currentVersion + ". Ketuk untuk mengunduh & memasang APK terbaru.";

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(context, UPDATE_CHANNEL_ID)
                : new Notification.Builder(context);

            builder
                .setSmallIcon(R.drawable.ic_stat_taskflow)
                .setColor(Color.parseColor("#4F46E5"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pendingIntent);

            nm.notify(UPDATE_NOTIF_ID, builder.build());
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
