package com.taskflowpro.app.widget;

import android.app.job.JobParameters;
import android.app.job.JobService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class WidgetSyncJobService extends JobService {
    private static final ExecutorService JOB_EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    public boolean onStartJob(final JobParameters params) {
        JOB_EXECUTOR.execute(() -> {
            android.content.Context appCtx = getApplicationContext();
            boolean ok = WidgetCloudSyncHelper.syncAndPullNow(appCtx);
            if (!ok) {
                boolean rolledOver = WidgetPrefs.rolloverSnapshotForNewDay(appCtx);
                if (rolledOver) {
                    WidgetPrefs.broadcastUpdateAllWidgetsAsync(appCtx);
                }
            }
            boolean isPeriodic = params != null && params.getJobId() == WidgetCloudSyncHelper.PERIODIC_SYNC_JOB_ID;
            jobFinished(params, !isPeriodic && !ok);
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
