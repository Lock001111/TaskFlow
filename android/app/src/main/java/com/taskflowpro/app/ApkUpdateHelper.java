package com.taskflowpro.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class ApkUpdateHelper {
    private static final ExecutorService DOWNLOAD_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final Handler MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private static final Object STATE_LOCK = new Object();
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
}
