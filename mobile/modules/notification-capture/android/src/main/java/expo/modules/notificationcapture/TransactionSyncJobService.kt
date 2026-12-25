package expo.modules.notificationcapture

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context

/**
 * Durable retry scheduler for background transaction recording.
 *
 * When SmsReceiver or TransactionListenerService hits Doze restrictions, offline state,
 * or the 8s BroadcastReceiver ceiling (e.g. cold-starting backend), this JobService wakes
 * as soon as any network is available (surviving device reboots via setPersisted(true))
 * and drains remaining items from CaptureStore cleanly.
 */
class TransactionSyncJobService : JobService() {
  override fun onStartJob(params: JobParameters?): Boolean {
    val appCtx = applicationContext
    if (CaptureStore.isPaused(appCtx) || !CaptureSessionStore.isInstantAlertsEnabled(appCtx)) {
      return false
    }
    if (CaptureStore.size(appCtx) == 0 || CaptureSessionStore.loadSession(appCtx) == null) {
      return false
    }
    BackgroundTransactionSync.syncAsync(appCtx) {
      val remaining = CaptureStore.size(appCtx)
      val lastError = CaptureSessionStore.getLastSyncError(appCtx)
      val shouldReschedule =
        remaining > 0 &&
          lastError != "auth_expired" &&
          !CaptureStore.isPaused(appCtx) &&
          CaptureSessionStore.isInstantAlertsEnabled(appCtx) &&
          CaptureSessionStore.loadSession(appCtx) != null
      jobFinished(params, shouldReschedule)
    }
    return true
  }

  override fun onStopJob(params: JobParameters?): Boolean {
    return CaptureStore.size(applicationContext) > 0 &&
      !CaptureStore.isPaused(applicationContext) &&
      CaptureSessionStore.isInstantAlertsEnabled(applicationContext) &&
      CaptureSessionStore.getLastSyncError(applicationContext) != "auth_expired"
  }

  companion object {
    private const val JOB_ID = 52101
    private const val JOB_ID_PERIODIC = 52102
    private const val DEFAULT_DELAY_MS = 30_000L
    private const val BACKOFF_MS = 30_000L
    private const val PERIODIC_INTERVAL_MS = 15 * 60 * 1000L

    /**
     * Ensures Android's OS-managed periodic background catch-up daemon runs every 15 minutes
     * (minimum supported JobScheduler period) whenever any network is available, surviving reboots.
     */
    fun ensurePeriodicCatchUp(context: Context) {
      val appCtx = context.applicationContext
      if (CaptureStore.isPaused(appCtx) || !CaptureSessionStore.isInstantAlertsEnabled(appCtx)) {
        return
      }
      if (CaptureSessionStore.loadSession(appCtx) == null) return
      val scheduler = appCtx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
      val component = ComponentName(appCtx, TransactionSyncJobService::class.java)
      val jobInfo = try {
        JobInfo.Builder(JOB_ID_PERIODIC, component)
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setPeriodic(PERIODIC_INTERVAL_MS)
          .setPersisted(true)
          .build()
      } catch (_: Throwable) {
        JobInfo.Builder(JOB_ID_PERIODIC, component)
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setPeriodic(PERIODIC_INTERVAL_MS)
          .build()
      }
      try {
        scheduler.schedule(jobInfo)
      } catch (_: Throwable) {
        // Never crash auth/foreground flows.
      }
    }

    fun scheduleRetry(context: Context, delayMs: Long = DEFAULT_DELAY_MS) {
      val appCtx = context.applicationContext
      if (CaptureStore.isPaused(appCtx) || !CaptureSessionStore.isInstantAlertsEnabled(appCtx)) {
        return
      }
      if (CaptureStore.size(appCtx) == 0 || CaptureSessionStore.loadSession(appCtx) == null) {
        return
      }
      val scheduler = appCtx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
      val component = ComponentName(appCtx, TransactionSyncJobService::class.java)
      val safeDelay = delayMs.coerceAtLeast(1_000L)
      val jobInfo = try {
        JobInfo.Builder(JOB_ID, component)
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setMinimumLatency(safeDelay)
          .setBackoffCriteria(BACKOFF_MS, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
          .setPersisted(true)
          .build()
      } catch (_: Throwable) {
        // Fallback without persistence if a vendor build or permission state forbids persisted jobs.
        JobInfo.Builder(JOB_ID, component)
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setMinimumLatency(safeDelay)
          .setBackoffCriteria(BACKOFF_MS, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
          .build()
      }
      try {
        scheduler.schedule(jobInfo)
      } catch (_: Throwable) {
        // Never crash background capture receivers.
      }
    }

    fun cancel(context: Context) {
      val scheduler = context.applicationContext.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
      try {
        scheduler?.cancel(JOB_ID)
      } catch (_: Throwable) {
        // Best-effort cancellation.
      }
    }

    fun cancelAll(context: Context) {
      val scheduler = context.applicationContext.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
      try {
        scheduler?.cancel(JOB_ID)
        scheduler?.cancel(JOB_ID_PERIODIC)
      } catch (_: Throwable) {
        // Best-effort cancellation.
      }
    }
  }
}
