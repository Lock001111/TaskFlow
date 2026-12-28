package com.taskflowpro.app.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.taskflowpro.app.ApkUpdateHelper;
import java.util.Calendar;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

public class WidgetMidnightReceiver extends BroadcastReceiver {
    public static final String ACTION_MIDNIGHT_REFRESH =
        "com.taskflowpro.app.widget.ACTION_MIDNIGHT_REFRESH";
    private static final int MIDNIGHT_ALARM_REQ_CODE = 74100;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        boolean isRelevant =
            ACTION_MIDNIGHT_REFRESH.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action);
        if (!isRelevant) return;

        Context appCtx = context.getApplicationContext();
        scheduleNextMidnightRefresh(appCtx);
        boolean rolledOver = WidgetPrefs.rolloverSnapshotForNewDay(appCtx);
        if (!rolledOver) {
            WidgetPrefs.broadcastUpdateAllWidgetsAsync(appCtx);
        }
        WidgetCloudSyncHelper.ensurePeriodicSyncScheduled(appCtx);
        ApkUpdateHelper.ensurePeriodicUpdateCheckScheduled(appCtx);

        final PendingResult pendingResult = goAsync();
        final AtomicBoolean finished = new AtomicBoolean(false);
        final Runnable finishOnce = () -> {
            if (finished.compareAndSet(false, true)) {
                try {
                    pendingResult.finish();
                } catch (Exception ignored) {}
            }
        };
        new Handler(Looper.getMainLooper()).postDelayed(finishOnce, 8500L);
        final AtomicInteger remaining = new AtomicInteger(2);
        final Runnable markOneDone = () -> {
            if (remaining.decrementAndGet() <= 0) {
                finishOnce.run();
            }
        };
        WidgetCloudSyncHelper.syncAndPullAsync(appCtx, true, false, markOneDone);
        ApkUpdateHelper.checkUpdateInBackgroundIfDueAsync(appCtx, markOneDone);
    }

    public static void scheduleNextMidnightRefresh(Context context) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext();
            AlarmManager alarmManager = (AlarmManager) appCtx.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager == null) return;

            Intent alarmIntent = new Intent(appCtx, WidgetMidnightReceiver.class);
            alarmIntent.setAction(ACTION_MIDNIGHT_REFRESH);
            PendingIntent pending = PendingIntent.getBroadcast(
                appCtx,
                MIDNIGHT_ALARM_REQ_CODE,
                alarmIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Calendar nextMidnight = Calendar.getInstance();
            nextMidnight.add(Calendar.DAY_OF_YEAR, 1);
            nextMidnight.set(Calendar.HOUR_OF_DAY, 0);
            nextMidnight.set(Calendar.MINUTE, 0);
            nextMidnight.set(Calendar.SECOND, 5);
            nextMidnight.set(Calendar.MILLISECOND, 0);

            long triggerAtMs = nextMidnight.getTimeInMillis();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAtMs, pending);
            }
        } catch (Exception ignored) {
            // Safe fallback: JobScheduler periodic sync and launcher updates remain active
        }
    }
}
