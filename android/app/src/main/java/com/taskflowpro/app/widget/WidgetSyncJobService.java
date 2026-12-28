package com.taskflowpro.app.widget;

import android.app.job.JobParameters;
import android.app.job.JobService;
import com.taskflowpro.app.ApkUpdateHelper;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class WidgetSyncJobService extends JobService {
    private static final ExecutorService JOB_EXECUTOR = Executors.newSingleThreadExecutor();

    @Override
    public boolean onStartJob(final JobParameters params) {
        JOB_EXECUTOR.execute(() -> {
            android.content.Context appCtx = getApplicationContext();
            if (params != null && params.getJobId() == ApkUpdateHelper.PERIODIC_UPDATE_CHECK_JOB_ID) {
                ApkUpdateHelper.checkUpdateInBackgroundIfDue(appCtx);
                jobFinished(params, false);
                return;
            }
            boolean ok = WidgetCloudSyncHelper.syncAndPullNow(appCtx);
            if (!ok) {
                boolean rolledOver = WidgetPrefs.rolloverSnapshotForNewDay(appCtx);
                if (rolledOver) {
                    WidgetPrefs.broadcastUpdateAllWidgetsAsync(appCtx);
                }
            }
            boolean isPeriodic = params != null && params.getJobId() == WidgetCloudSyncHelper.PERIODIC_SYNC_JOB_ID;
            if (isPeriodic) {
                ApkUpdateHelper.checkUpdateInBackgroundIfDue(appCtx);
            }
            jobFinished(params, !isPeriodic && !ok);
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
