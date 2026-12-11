package com.taskflowpro.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        handleShareIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent);
    }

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
