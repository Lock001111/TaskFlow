package com.taskflowpro.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginHandle;
import com.taskflowpro.app.widget.WidgetCloudSyncHelper;
import com.taskflowpro.app.widget.WidgetMidnightReceiver;
import com.taskflowpro.app.widget.WidgetPrefs;
import ee.forgr.capacitor.social.login.GoogleProvider;
import ee.forgr.capacitor.social.login.ModifiedMainActivityForSocialLoginPlugin;
import ee.forgr.capacitor.social.login.SocialLoginPlugin;
import java.lang.ref.WeakReference;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity implements ModifiedMainActivityForSocialLoginPlugin {
    private View splashOverlayView;
    private boolean splashDismissed = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Runnable splashTimeoutRunnable = this::dismissSplashOverlay;

    private static class WidgetJsBridge {
        private final Context appContext;
        private final WeakReference<MainActivity> activityRef;

        WidgetJsBridge(MainActivity activity) {
            this.appContext = activity.getApplicationContext();
            this.activityRef = new WeakReference<>(activity);
        }

        @JavascriptInterface
        public void notifyAppReady() {
            MainActivity act = activityRef.get();
            if (act != null) {
                act.runOnUiThread(act::dismissSplashOverlay);
            }
        }

        @JavascriptInterface
        public void updateWidgetSnapshot(String json) {
            WidgetPrefs.saveSnapshotJson(appContext, json);
        }

        @JavascriptInterface
        public String consumePendingWidgetTasks() {
            return WidgetPrefs.consumePendingWidgetTasksJson(appContext);
        }

        @JavascriptInterface
        public String consumePendingWidgetCompletions() {
            return WidgetPrefs.consumePendingWidgetCompletionsJson(appContext);
        }

        @JavascriptInterface
        public void saveCloudAuthSession(String json) {
            WidgetPrefs.saveCloudAuthJson(appContext, json);
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String downloadUrl, String version) {
            ApkUpdateHelper.downloadAndInstallApk(appContext, downloadUrl, version);
        }

        @JavascriptInterface
        public void installPendingApk() {
            ApkUpdateHelper.installPendingApk(appContext);
        }

        @JavascriptInterface
        public String getApkUpdateStatus() {
            return ApkUpdateHelper.getStatusJson(appContext);
        }

        @JavascriptInterface
        public String getNativeAppVersion() {
            return ApkUpdateHelper.getNativeAppVersionJson(appContext);
        }

        @JavascriptInterface
        public boolean canRequestPackageInstalls() {
            return ApkUpdateHelper.canInstallPackages(appContext);
        }

        @JavascriptInterface
        public void saveUpdateConfig(String json) {
            ApkUpdateHelper.saveUpdateConfigJson(appContext, json);
        }
    }

    private void attachSplashOverlay() {
        try {
            ViewGroup rootContent = findViewById(android.R.id.content);
            if (rootContent == null || splashOverlayView != null) return;
            splashOverlayView = LayoutInflater.from(this).inflate(
                R.layout.view_native_splash_overlay,
                rootContent,
                false
            );
            rootContent.addView(splashOverlayView);
            mainHandler.postDelayed(splashTimeoutRunnable, 7000);
        } catch (Exception e) {
            Log.w("TaskFlowSplash", "Failed to attach native splash overlay", e);
        }
    }

    private void dismissSplashOverlay() {
        mainHandler.removeCallbacks(splashTimeoutRunnable);
        if (splashDismissed || splashOverlayView == null) return;
        splashDismissed = true;
        final View overlay = splashOverlayView;
        overlay.animate()
            .alpha(0f)
            .setDuration(260)
            .setListener(new AnimatorListenerAdapter() {
                @Override
                public void onAnimationEnd(Animator animation) {
                    removeOverlayView(overlay);
                }

                @Override
                public void onAnimationCancel(Animator animation) {
                    removeOverlayView(overlay);
                }
            })
            .start();
    }

    private void removeOverlayView(View overlay) {
        if (overlay != null && overlay.getParent() instanceof ViewGroup) {
            ((ViewGroup) overlay.getParent()).removeView(overlay);
        }
        if (splashOverlayView == overlay) {
            splashOverlayView = null;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        attachSplashOverlay();
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.splash_bg));
            getBridge().getWebView().addJavascriptInterface(new WidgetJsBridge(this), "AndroidBridge");
        }
        WidgetCloudSyncHelper.ensurePeriodicSyncScheduled(this);
        WidgetMidnightReceiver.scheduleNextMidnightRefresh(this);
        ApkUpdateHelper.ensurePeriodicUpdateCheckScheduled(this);
        handleShareIntent(getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        WidgetPrefs.broadcastUpdateAllWidgetsAsync(this);
        ApkUpdateHelper.resumePendingInstallIfPermitted(this);
    }

    @Override
    public void onStop() {
        super.onStop();
        WidgetCloudSyncHelper.syncAndPullAsync(this, false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode >= GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MIN && requestCode < GoogleProvider.REQUEST_AUTHORIZE_GOOGLE_MAX) {
            PluginHandle pluginHandle = getBridge().getPlugin("SocialLogin");
            if (pluginHandle == null) {
                Log.i("Google Activity Result", "SocialLogin login handle is null");
                return;
            }
            Plugin plugin = pluginHandle.getInstance();
            if (!(plugin instanceof SocialLoginPlugin)) {
                Log.i("Google Activity Result", "SocialLogin plugin instance is not SocialLoginPlugin");
                return;
            }
            ((SocialLoginPlugin) plugin).handleGoogleLoginIntent(requestCode, data);
        }
    }

    @Override
    public void IHaveModifiedTheMainActivityForTheUseWithSocialLoginPlugin() {}

    private void handleShareIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        String type = intent.getType();
        if (Intent.ACTION_SEND.equals(action) && type != null && type.startsWith("text/")) {
            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            String sharedSubject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            String payload = sharedText != null && !sharedText.trim().isEmpty()
                ? sharedText.trim()
                : (sharedSubject != null ? sharedSubject.trim() : "");
            if (!payload.isEmpty() && getBridge() != null && getBridge().getWebView() != null) {
                final String quoted = JSONObject.quote(payload);
                getBridge().getWebView().postDelayed(() -> {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().evaluateJavascript(
                            "(function(){var t=" + quoted + ";if(window.__TASKFLOW_NATIVE_BRIDGE__){window.__TASKFLOW_NATIVE_BRIDGE__.enqueueQuickCapture(t,'share-target');}else{window.__TASKFLOW_PENDING_ANDROID_SHARE__=window.__TASKFLOW_PENDING_ANDROID_SHARE__||[];window.__TASKFLOW_PENDING_ANDROID_SHARE__.push(t);}})();",
                            null
                        );
                    }
                }, 350);
            }
        }
    }
}
