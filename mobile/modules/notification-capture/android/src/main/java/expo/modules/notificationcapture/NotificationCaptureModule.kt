package expo.modules.notificationcapture

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NotificationCaptureModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val component: ComponentName
    get() = ComponentName(context, TransactionListenerService::class.java)

  override fun definition() = ModuleDefinition {
    Name("NotificationCapture")

    Events(
      "onTransactionCaptured",
      "onTransactionSynced",
      "onUpdateDownloadProgress",
      "onUpdateDownloadComplete",
      "onUpdateDownloadError",
      "onAutoUpdateFound"
    )

    OnCreate {
      CaptureStore.setListener(object : CaptureStore.CaptureListener {
        override fun onCaptured(queueSize: Int) {
          try {
            sendEvent("onTransactionCaptured", mapOf("queueSize" to queueSize))
          } catch (_: Exception) {
            // Best-effort wakeup when React context is tearing down.
          }
        }

        override fun onSynced(count: Int) {
          try {
            sendEvent("onTransactionSynced", mapOf("count" to count))
          } catch (_: Exception) {
            // Best-effort refresh when React context is active.
          }
        }
      })
      ApkUpdaterHelper.setListener(object : ApkUpdaterHelper.Listener {
        override fun onProgress(snapshot: ApkUpdaterHelper.ProgressSnapshot) {
          try {
            sendEvent(
              "onUpdateDownloadProgress",
              mapOf(
                "downloadedBytes" to snapshot.downloadedBytes,
                "totalBytes" to snapshot.totalBytes,
                "percent" to snapshot.percent,
                "bytesPerSecond" to snapshot.bytesPerSecond,
                "etaSeconds" to (snapshot.etaSeconds ?: -1),
                "stage" to snapshot.stage,
                "versionLabel" to snapshot.versionLabel
              )
            )
          } catch (_: Exception) {
            // Best-effort while UI mounts/unmounts.
          }
        }

        override fun onComplete(fileUri: String, versionLabel: String, totalBytes: Long) {
          try {
            sendEvent(
              "onUpdateDownloadComplete",
              mapOf("fileUri" to fileUri, "versionLabel" to versionLabel, "totalBytes" to totalBytes)
            )
          } catch (_: Exception) {
            // Notification still offers Install button even if JS is inactive.
          }
        }

        override fun onError(message: String, versionLabel: String) {
          try {
            sendEvent(
              "onUpdateDownloadError",
              mapOf("message" to message, "versionLabel" to versionLabel)
            )
          } catch (_: Exception) {
            // Ignore when React context is inactive.
          }
        }

        override fun onAutoUpdateFound(releaseJson: String) {
          try {
            sendEvent("onAutoUpdateFound", mapOf("releaseJson" to releaseJson))
          } catch (_: Exception) {
            // Ignore when React context is inactive.
          }
        }
      })
    }

    OnDestroy {
      CaptureStore.setListener(null)
      ApkUpdaterHelper.setListener(null)
    }

    /** True once the user has switched on Notification access for this app. */
    Function("isAccessGranted") {
      val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
      enabled.orEmpty().split(":").any { ComponentName.unflattenFromString(it)?.packageName == context.packageName }
    }

    /** True when Android RECEIVE_SMS permission is granted to read debit messages. */
    Function("hasSmsPermission") {
      androidx.core.content.ContextCompat.checkSelfPermission(
        context,
        android.Manifest.permission.RECEIVE_SMS
      ) == android.content.pm.PackageManager.PERMISSION_GRANTED
    }

    /**
     * Opens Android's Notification access screen, as close to this app's own switch as the device allows.
     * Returns which screen opened: "detail" (our own switch), "list" (the list, our row highlighted) or "app".
     */
    Function("openAccessSettings") {
      openAccessSettings()
    }

    /** Opens this app's App info page (where "Allow restricted settings" lives on sideloaded builds). */
    Function("openAppInfo") {
      startSettings(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
    }

    /** Reports Android API level and installer package so UI can guide around Android 13+ restricted settings. */
    Function("getSetupDiagnostics") {
      val sdk = android.os.Build.VERSION.SDK_INT
      val installer = if (sdk >= 30) {
        try {
          context.packageManager.getInstallSourceInfo(context.packageName).installingPackageName
        } catch (_: Exception) {
          null
        }
      } else {
        null
      }
      mapOf(
        "sdkInt" to sdk,
        "installerPackage" to (installer ?: ""),
        "restrictedSettingsPossible" to (sdk >= 33 && installer != "com.android.vending")
      )
    }

    Function("isPaused") { CaptureStore.isPaused(context) }
    Function("setPaused") { paused: Boolean -> CaptureStore.setPaused(context, paused) }

    /** Number of captured texts waiting for the app. */
    Function("queueSize") { CaptureStore.size(context) }

    /** Returns the captured texts as a JSON array string without emptying the queue. */
    Function("peekQueue") { CaptureStore.peek(context) }

    /** Removes acknowledged item keys (JSON array string) after successful sync or deduplication. */
    Function("removeQueueKeys") { keysJson: String -> CaptureStore.removeKeys(context, keysJson) }

    /** Records an item as already synced into native persistent dedupe store (prevents cross-source double-POSTs). */
    Function("markQueueItemSeen") { key: String, fp: String, pkg: String, atMs: Long ->
      CaptureStore.markSeen(context, key, fp, pkg, atMs)
    }

    /** Returns the captured texts as a JSON array string and empties the queue. */
    Function("drainQueue") { CaptureStore.drain(context) }

    /** Stores the authenticated session encrypted with Android Keystore for background recording. */
    Function("setCaptureSession") { baseUrl: String, userId: String, token: String ->
      CaptureSessionStore.saveSession(context, baseUrl, userId, token)
      BackgroundTransactionSync.syncAsync(context)
    }

    /** Updates the backend base URL used by background recording when the user switches servers. */
    Function("setCaptureBaseUrl") { baseUrl: String ->
      CaptureSessionStore.updateBaseUrl(context, baseUrl)
    }

    /** Clears the background capture session on logout or session expiration. */
    Function("clearCaptureSession") {
      CaptureSessionStore.clearSession(context)
    }

    /** Mirrors instant-capture and notification-sound preferences into native background sync. */
    Function("setCapturePreferences") { instantAlertsEnabled: Boolean, soundEnabled: Boolean ->
      CaptureSessionStore.setPreferences(context, instantAlertsEnabled, soundEnabled)
      if (instantAlertsEnabled) {
        BackgroundTransactionSync.syncAsync(context)
      }
    }

    /** Triggers an immediate native background sync pass for any queued SMS/notifications. Returns true if native owns the session. */
    Function("triggerBackgroundSync") {
      val hasSession = CaptureSessionStore.loadSession(context) != null
      if (hasSession) {
        BackgroundTransactionSync.syncAsync(context)
      }
      hasSession
    }

    /** True once Android allows this app to install APK packages ("Install unknown apps"). */
    Function("canRequestPackageInstalls") {
      ApkUpdaterHelper.canRequestPackageInstalls(context)
    }

    /** Opens Android's "Install unknown apps" screen directly for this app. */
    Function("openInstallPermissionSettings") {
      ApkUpdaterHelper.openInstallPermissionSettings(context)
    }

    /** Resolves GitHub CDN redirect ahead of time so APK download starts quickly. */
    Function("warmUpUpdateDownload") { url: String ->
      ApkUpdaterHelper.warmUpDownloadUrl(url)
    }

    /** Checks if a verified APK already exists on disk. */
    Function("checkExistingApk") { expectedBytes: Long ->
      ApkUpdaterHelper.checkExistingCompleteApk(context, expectedBytes)
    }

    /** Starts resumable background APK download on a daemon thread with notification progress. */
    Function("startApkDownload") { url: String, expectedBytes: Long, versionLabel: String ->
      ApkUpdaterHelper.startApkDownload(context, url, expectedBytes, versionLabel)
    }

    Function("isApkDownloadActive") {
      ApkUpdaterHelper.isDownloading()
    }

    Function("cancelApkDownload") {
      ApkUpdaterHelper.cancelActiveDownload(context)
    }

    /** Installs an already-downloaded APK, or routes to Unknown Apps permission if missing. */
    Function("installApk") { fileUri: String?, expectedBytes: Long ->
      ApkUpdaterHelper.launchApkInstaller(context, fileUri, expectedBytes)
    }

    /** Refreshes the "Update Ready" notification CTA after permission changes. */
    Function("refreshReadyNotification") { versionLabel: String, expectedBytes: Long ->
      ApkUpdaterHelper.refreshReadyNotificationIfPresent(context, versionLabel, expectedBytes)
    }

    /** Shows or updates the native download progress notification (also used by JS fallback downloader). */
    Function("showUpdateProgressNotification") {
      downloadedBytes: Long,
      totalBytes: Long,
      percent: Int,
      bytesPerSecond: Double,
      etaSeconds: Int,
      stage: String,
      versionLabel: String ->
      ApkUpdaterHelper.showExternalProgressNotification(
        context,
        downloadedBytes,
        totalBytes,
        percent,
        bytesPerSecond,
        if (etaSeconds > 0) etaSeconds else null,
        stage,
        versionLabel
      )
    }

    /** Dismisses the native download progress notification. */
    Function("cancelUpdateProgressNotification") {
      ApkUpdaterHelper.cancelProgressNotificationOnly(context)
    }

    /** Configures and starts/stops the low-priority daemon thread for auto-updates. */
    Function("setAutoUpdateConfig") { enabled: Boolean, wifiOnly: Boolean, intervalMinutes: Int, currentVersion: String ->
      ApkUpdaterHelper.setAutoUpdateConfig(context, enabled, wifiOnly, intervalMinutes, currentVersion)
    }
  }

  private fun startSettings(intent: Intent): Boolean {
    return try {
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (e: Exception) {
      false
    }
  }

  private fun openAccessSettings(): String {
    val flat = component.flattenToString()

    // Android 11+: straight to this app's own switch.
    if (android.os.Build.VERSION.SDK_INT >= 30) {
      val detail = Intent("android.settings.NOTIFICATION_LISTENER_DETAIL_SETTINGS")
          .putExtra("android.provider.extra.NOTIFICATION_LISTENER_COMPONENT_NAME", flat)
      if (startSettings(detail)) return "detail"
    }

    // Older versions: the list, with our row highlighted.
    val args = Bundle().apply { putString(":settings:fragment_args_key", flat) }
    val list = Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")
        .putExtra(":settings:fragment_args_key", flat)
        .putExtra(":settings:show_fragment_args", args)
    if (startSettings(list)) return "list"

    startSettings(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)))
    return "app"
  }
}
