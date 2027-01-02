package expo.modules.notificationcapture

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.widget.RemoteViews
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/**
 * Native Android APK updater featuring:
 * - Pre-resolved GitHub CDN redirect caching for instant download starts
 * - Resumable Range downloads with automatic retries on a daemon thread
 * - Smoothed download speed (B/s) and ETA telemetry
 * - Branded system notification progress bar + direct Install / Settings action button
 * - Periodic background daemon thread for automatic update check & download
 */
object ApkUpdaterHelper {
  private const val RELEASES_API_URL = "https://api.github.com/repos/Yoge-2004/expense-tracker/releases/latest"
  private const val APK_FILENAME = "expense-tracker-update.apk"
  private const val PART_FILENAME = "expense-tracker-update.apk.part"
  private const val MIN_APK_BYTES = 1_000_000L

  private const val CHANNEL_PROGRESS = "et_app_update_progress"
  private const val CHANNEL_READY = "et_app_update_ready"
  private const val NOTIF_PROGRESS_ID = 49101
  private const val NOTIF_READY_ID = 49102

  private const val PREFS_NAME = "et_auto_update_prefs"
  private const val KEY_AUTO_ENABLED = "auto_enabled"
  private const val KEY_WIFI_ONLY = "wifi_only"
  private const val KEY_INTERVAL_MIN = "interval_min"
  private const val KEY_CURRENT_VERSION = "current_version"
  private const val KEY_LAST_ETAG = "last_etag"
  private const val KEY_LAST_CACHED_JSON = "last_json"
  private const val GOLD_ACCENT = 0xFFD4AF37.toInt()

  data class ProgressSnapshot(
    val downloadedBytes: Long,
    val totalBytes: Long,
    val percent: Int,
    val bytesPerSecond: Double,
    val etaSeconds: Int?,
    val stage: String,
    val versionLabel: String
  )

  private data class CachedUrl(val resolvedUrl: String, val resolvedAtMs: Long)

  interface Listener {
    fun onProgress(snapshot: ProgressSnapshot)
    fun onComplete(fileUri: String, versionLabel: String, totalBytes: Long)
    fun onError(message: String, versionLabel: String)
    fun onAutoUpdateFound(releaseJson: String)
  }

  @Volatile
  private var listener: Listener? = null

  private val resolvedUrls = ConcurrentHashMap<String, CachedUrl>()
  private val downloadRunning = AtomicBoolean(false)
  private val downloadCancelled = AtomicBoolean(false)
  private val daemonGeneration = AtomicInteger(0)
  @Volatile
  private var daemonThread: Thread? = null

  fun setListener(next: Listener?) {
    listener = next
  }

  /** Returns the device's supported Android ABIs in preference order (e.g., ["arm64-v8a", "armeabi-v7a"]). */
  fun getSupportedAbis(): List<String> {
    return try {
      Build.SUPPORTED_ABIS?.filter { !it.isNullOrBlank() } ?: emptyList()
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun assetMatchesAbi(lowerName: String, abi: String): Boolean {
    val normAbi = abi.lowercase(Locale.US)
    if (normAbi == "x86" && lowerName.contains("x86_64")) return false
    return lowerName.contains("-$normAbi.apk") ||
      lowerName.contains("_$normAbi.apk") ||
      lowerName.contains(".$normAbi.apk")
  }

  internal fun selectBestApkAsset(
    assets: org.json.JSONArray,
    supportedAbis: List<String> = getSupportedAbis()
  ): Pair<String, Long>? {
    val candidates = mutableListOf<Triple<String, String, Long>>()
    for (i in 0 until assets.length()) {
      val asset = assets.optJSONObject(i) ?: continue
      val name = asset.optString("name", "")
      val url = asset.optString("browser_download_url", "")
      if (name.endsWith(".apk") && url.isNotBlank()) {
        candidates.add(Triple(name, url, asset.optLong("size", 0L)))
      }
    }
    if (candidates.isEmpty()) return null
    for (abi in supportedAbis) {
      val hit = candidates.firstOrNull { (name, _, _) -> assetMatchesAbi(name.lowercase(Locale.US), abi) }
      if (hit != null) return hit.second to hit.third
    }
    val universal = candidates.firstOrNull { (name, _, _) ->
      val lower = name.lowercase(Locale.US)
      lower.contains("universal") || lower == "expense-tracker.apk"
    }
    val chosen = universal ?: candidates.first()
    return chosen.second to chosen.third
  }

  fun canRequestPackageInstalls(context: Context): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      try {
        context.packageManager.canRequestPackageInstalls()
      } catch (_: Exception) {
        false
      }
    } else {
      true
    }
  }

  fun openInstallPermissionSettings(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
    return try {
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
      true
    } catch (_: Exception) {
      try {
        val fallback = Intent(
          Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
          Uri.parse("package:${context.packageName}")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(fallback)
        true
      } catch (_: Exception) {
        false
      }
    }
  }

  fun getCachedApkFile(context: Context): File = File(context.cacheDir, APK_FILENAME)

  fun isCompleteApk(file: File, expectedBytes: Long): Boolean {
    if (!file.exists()) return false
    val len = file.length()
    if (len < MIN_APK_BYTES) return false
    if (expectedBytes > 0L && len != expectedBytes) return false
    return true
  }

  fun checkExistingCompleteApk(context: Context, expectedBytes: Long): String? {
    val file = getCachedApkFile(context)
    return if (isCompleteApk(file, expectedBytes)) Uri.fromFile(file).toString() else null
  }

  fun launchApkInstaller(context: Context, fileUriOrPath: String?, expectedBytes: Long): String {
    val targetFile = resolveTargetApkFile(context, fileUriOrPath)
    if (!isCompleteApk(targetFile, expectedBytes)) {
      throw IllegalStateException("The downloaded update file is incomplete. Please try again.")
    }
    if (!canRequestPackageInstalls(context)) {
      openInstallPermissionSettings(context)
      return "permission_required"
    }
    val intent = buildDirectApkInstallIntent(context, targetFile)
    context.startActivity(intent)
    return "launched"
  }

  fun warmUpDownloadUrl(rawUrl: String) {
    if (rawUrl.isBlank()) return
    val existing = resolvedUrls[rawUrl]
    if (existing != null && SystemClock.elapsedRealtime() - existing.resolvedAtMs < 3 * 60 * 1000L) {
      return
    }
    Thread({
      try {
        val opened = openFollowingRedirects(
          rawUrl = rawUrl,
          connectTimeoutMs = 8000,
          readTimeoutMs = 8000,
          headers = mapOf("Range" to "bytes=0-0", "Accept" to "application/octet-stream, */*")
        )
        try {
          // Consume at most 1 byte to prime DNS, TLS, and CDN routing.
          opened.conn.inputStream.use { it.read() }
        } finally {
          opened.conn.disconnect()
        }
        if (opened.finalUrl.isNotBlank()) {
          resolvedUrls[rawUrl] = CachedUrl(opened.finalUrl, SystemClock.elapsedRealtime())
        }
      } catch (_: Exception) {
        // Best-effort connection warm-up.
      }
    }, "et-apk-warmup-daemon").apply {
      isDaemon = true
      priority = Thread.MIN_PRIORITY
      start()
    }
  }

  fun cancelProgressNotificationOnly(context: Context) {
    NotificationManagerCompat.from(context).cancel(NOTIF_PROGRESS_ID)
  }

  fun showExternalProgressNotification(
    context: Context,
    downloadedBytes: Long,
    totalBytes: Long,
    percent: Int,
    bytesPerSecond: Double,
    etaSeconds: Int?,
    stage: String,
    versionLabel: String
  ) {
    showProgressNotification(
      context.applicationContext,
      ProgressSnapshot(
        downloadedBytes = downloadedBytes,
        totalBytes = totalBytes,
        percent = percent,
        bytesPerSecond = bytesPerSecond,
        etaSeconds = etaSeconds,
        stage = stage.ifBlank { "downloading" },
        versionLabel = versionLabel.ifBlank { "Latest" }
      )
    )
  }

  fun isDownloading(): Boolean = downloadRunning.get()

  fun cancelActiveDownload(context: Context) {
    downloadCancelled.set(true)
    ApkChunkDownloader.cleanupChunkFiles(context.cacheDir, APK_FILENAME)
    NotificationManagerCompat.from(context).cancel(NOTIF_PROGRESS_ID)
  }

  fun refreshReadyNotificationIfPresent(context: Context, versionLabel: String, expectedBytes: Long) {
    val file = getCachedApkFile(context)
    if (isCompleteApk(file, expectedBytes)) {
      showReadyNotification(context.applicationContext, versionLabel, file, file.length())
    }
  }

  fun startApkDownload(
    context: Context,
    rawUrl: String,
    expectedBytes: Long,
    versionLabel: String
  ): Boolean {
    val appCtx = context.applicationContext
    val cleanLabel = versionLabel.ifBlank { "Latest" }
    val existing = getCachedApkFile(appCtx)
    if (isCompleteApk(existing, expectedBytes)) {
      val len = existing.length()
      listener?.onProgress(
        ProgressSnapshot(len, len, 100, 0.0, 0, "ready", cleanLabel)
      )
      showReadyNotification(appCtx, cleanLabel, existing, len)
      listener?.onComplete(Uri.fromFile(existing).toString(), cleanLabel, len)
      return true
    }

    if (!downloadRunning.compareAndSet(false, true)) {
      return true
    }
    downloadCancelled.set(false)

    Thread({
      try {
        ensureChannels(appCtx)
        val apkFile = executeResumableDownload(appCtx, rawUrl, expectedBytes, cleanLabel)
        if (apkFile != null && !downloadCancelled.get()) {
          NotificationManagerCompat.from(appCtx).cancel(NOTIF_PROGRESS_ID)
          showReadyNotification(appCtx, cleanLabel, apkFile, apkFile.length())
          listener?.onComplete(Uri.fromFile(apkFile).toString(), cleanLabel, apkFile.length())
        }
      } catch (ex: Exception) {
        NotificationManagerCompat.from(appCtx).cancel(NOTIF_PROGRESS_ID)
        if (!downloadCancelled.get()) {
          listener?.onError(ex.message ?: "Download did not finish. Please try again.", cleanLabel)
        }
      } finally {
        downloadRunning.set(false)
      }
    }, "et-apk-download-daemon").apply {
      isDaemon = true
      start()
    }
    return true
  }

  fun setAutoUpdateConfig(
    context: Context,
    enabled: Boolean,
    wifiOnly: Boolean,
    intervalMinutes: Int,
    currentVersion: String
  ) {
    val appCtx = context.applicationContext
    appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
      .putBoolean(KEY_AUTO_ENABLED, enabled)
      .putBoolean(KEY_WIFI_ONLY, wifiOnly)
      .putInt(KEY_INTERVAL_MIN, intervalMinutes.coerceIn(5, 720))
      .putString(KEY_CURRENT_VERSION, currentVersion.ifBlank { "1.3.0" })
      .apply()

    if (enabled) {
      startOrWakeDaemon(appCtx)
    } else {
      daemonGeneration.incrementAndGet()
      daemonThread?.interrupt()
      daemonThread = null
    }
  }

  fun startOrWakeDaemon(context: Context) {
    val appCtx = context.applicationContext
    val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    if (!prefs.getBoolean(KEY_AUTO_ENABLED, false)) return

    val currentThread = daemonThread
    if (currentThread != null && currentThread.isAlive) {
      currentThread.interrupt()
      return
    }

    val gen = daemonGeneration.incrementAndGet()
    val t = Thread({
      while (daemonGeneration.get() == gen) {
        val currentPrefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (!currentPrefs.getBoolean(KEY_AUTO_ENABLED, false)) break
        val intervalMs = currentPrefs.getInt(KEY_INTERVAL_MIN, 30).coerceIn(5, 720) * 60_000L
        val wifiOnly = currentPrefs.getBoolean(KEY_WIFI_ONLY, false)
        val currentVersion = currentPrefs.getString(KEY_CURRENT_VERSION, "1.3.0") ?: "1.3.0"

        try {
          if (hasSuitableNetwork(appCtx, wifiOnly)) {
            runAutoCheckAndDownloadCycle(appCtx, currentVersion)
          }
        } catch (_: InterruptedException) {
          if (daemonGeneration.get() != gen) break
        } catch (_: Exception) {
          // Transient errors wait cleanly until the next cycle.
        }

        try {
          Thread.sleep(intervalMs)
        } catch (_: InterruptedException) {
          if (daemonGeneration.get() != gen) break
        }
      }
    }, "et-auto-update-daemon").apply {
      isDaemon = true
      priority = Thread.MIN_PRIORITY
      start()
    }
    daemonThread = t
  }

  private fun runAutoCheckAndDownloadCycle(context: Context, currentVersion: String) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val etag = prefs.getString(KEY_LAST_ETAG, null)
    val url = URL(RELEASES_API_URL)
    val conn = (url.openConnection() as HttpURLConnection).apply {
      requestMethod = "GET"
      connectTimeout = 6000
      readTimeout = 8000
      setRequestProperty("Accept", "application/vnd.github.v3+json")
      setRequestProperty("User-Agent", "ExpenseTrackerAndroidUpdater")
      if (!etag.isNullOrBlank()) {
        setRequestProperty("If-None-Match", etag)
      }
    }
    val jsonStr: String? = try {
      val code = conn.responseCode
      if (code == HttpURLConnection.HTTP_NOT_MODIFIED) {
        prefs.getString(KEY_LAST_CACHED_JSON, null)
      } else if (code in 200..299) {
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        val newEtag = conn.getHeaderField("ETag")
        val editor = prefs.edit().putString(KEY_LAST_CACHED_JSON, body)
        if (!newEtag.isNullOrBlank()) {
          editor.putString(KEY_LAST_ETAG, newEtag)
        }
        editor.apply()
        body
      } else {
        null
      }
    } finally {
      conn.disconnect()
    }

    if (jsonStr.isNullOrBlank()) return
    val json = JSONObject(jsonStr)
    if (json.optBoolean("draft", false) || json.optBoolean("prerelease", false)) return
    val tag = json.optString("tag_name", "")
    if (tag.isBlank() || !isNewerSemanticVersion(currentVersion, tag)) return

    listener?.onAutoUpdateFound(jsonStr)

    val assets = json.optJSONArray("assets") ?: return
    val selected = selectBestApkAsset(assets) ?: return
    val (apkUrl, apkSize) = selected

    warmUpDownloadUrl(apkUrl)
    val existing = getCachedApkFile(context)
    if (!isCompleteApk(existing, apkSize) && !downloadRunning.get()) {
      startApkDownload(context, apkUrl, apkSize, tag)
    } else if (isCompleteApk(existing, apkSize)) {
      showReadyNotification(context, tag, existing, existing.length())
      listener?.onComplete(Uri.fromFile(existing).toString(), tag, existing.length())
    }
  }

  private data class OpenedConnection(val conn: HttpURLConnection, val finalUrl: String, val status: Int)

  private fun executeResumableDownload(
    context: Context,
    rawUrl: String,
    expectedBytes: Long,
    versionLabel: String
  ): File? {
    val partFile = File(context.cacheDir, PART_FILENAME)
    val finalFile = getCachedApkFile(context)
    val maxAttempts = 5
    var lastError: Exception? = null

    for (attempt in 1..maxAttempts) {
      if (downloadCancelled.get()) return null

      var conn: HttpURLConnection? = null
      try {
        val existingOffset = if (partFile.exists()) partFile.length() else 0L
        val resumeOffset = if (existingOffset > 0L && (expectedBytes <= 0L || existingOffset < expectedBytes)) {
          existingOffset
        } else {
          0L
        }

        // Notify immediately on connecting/retrying so the progress bar shows up right away.
        val initialPct = if (expectedBytes > 0L) ((resumeOffset * 100L) / expectedBytes).toInt().coerceIn(0, 99) else 0
        val initSnapshot = ProgressSnapshot(
          resumeOffset,
          expectedBytes,
          initialPct,
          0.0,
          null,
          if (attempt == 1) "connecting" else "retrying_${attempt}",
          versionLabel
        )
        listener?.onProgress(initSnapshot)
        showProgressNotification(context, initSnapshot)

        // Use a cached signed CDN URL when fresh (< 3 min), otherwise go straight to rawUrl via GET
        // without wasting an extra HEAD round-trip that frequently stalls on mobile networks.
        val cached = resolvedUrls[rawUrl]
        val startUrl = if (
          cached != null &&
          SystemClock.elapsedRealtime() - cached.resolvedAtMs < 3 * 60 * 1000L
        ) {
          cached.resolvedUrl
        } else {
          rawUrl
        }

        // Fast-path: when warm-up already resolved the signed CDN URL and total size is known,
        // jump straight into 8-socket HTTP/1.1 parallel downloading with zero extra probe round-trip.
        if (resumeOffset == 0L && expectedBytes >= 2_000_000L && startUrl != rawUrl) {
          var fastLastNotifAtMs = 0L
          var fastLastNotifPct = -1
          val fastOk = try {
            ApkChunkDownloader.downloadParallel(
              resolvedUrl = startUrl,
              totalBytes = expectedBytes,
              cacheDir = context.cacheDir,
              baseName = APK_FILENAME,
              finalFile = finalFile,
              cancelled = downloadCancelled,
              onProgress = { dl, tot, bps, eta, isDone ->
                val pct = if (tot > 0L) ((dl * 100L) / tot).toInt().coerceIn(0, 100) else 0
                val snap = ProgressSnapshot(dl, tot, pct, bps, eta, "downloading", versionLabel)
                listener?.onProgress(snap)
                val nowMs = SystemClock.elapsedRealtime()
                if (isDone || fastLastNotifAtMs == 0L || nowMs - fastLastNotifAtMs >= 700L || pct - fastLastNotifPct >= 2) {
                  showProgressNotification(context, snap)
                  fastLastNotifAtMs = nowMs
                  fastLastNotifPct = pct
                }
              }
            )
          } catch (_: Exception) {
            // Cached signed CDN URL may have expired; fall through to fresh resolution below.
            resolvedUrls.remove(rawUrl)
            false
          }
          if (downloadCancelled.get()) return null
          if (fastOk && isCompleteApk(finalFile, expectedBytes)) {
            if (partFile.exists()) partFile.delete()
            return finalFile
          }
        }

        val probeForParallel = resumeOffset == 0L && expectedBytes >= 2_000_000L
        val reqHeaders = mutableMapOf(
          "Accept-Encoding" to "identity",
          "Accept" to "application/octet-stream, */*",
          "Connection" to "keep-alive",
          "User-Agent" to "ExpenseTrackerAndroidUpdater"
        )
        if (resumeOffset > 0L) {
          reqHeaders["Range"] = "bytes=$resumeOffset-"
        } else if (probeForParallel) {
          // Resolve redirects & Range support with a 1-byte probe instead of starting a full GET stream.
          reqHeaders["Range"] = "bytes=0-0"
        }

        var opened = openFollowingRedirects(
          rawUrl = if (probeForParallel) rawUrl else startUrl,
          connectTimeoutMs = 10_000,
          readTimeoutMs = 15_000,
          headers = reqHeaders
        )
        conn = opened.conn

        // If a cached signed CDN URL expired or rejected Range, clear cache and retry directly from rawUrl.
        if (
          startUrl != rawUrl &&
          (opened.status == HttpURLConnection.HTTP_FORBIDDEN ||
            opened.status == HttpURLConnection.HTTP_NOT_FOUND ||
            opened.status == 410 ||
            opened.status == 416)
        ) {
          conn.disconnect()
          resolvedUrls.remove(rawUrl)
          opened = openFollowingRedirects(
            rawUrl = rawUrl,
            connectTimeoutMs = 10_000,
            readTimeoutMs = 15_000,
            headers = reqHeaders
          )
          conn = opened.conn
        }

        val status = opened.status
        if (status == 416) {
          partFile.delete()
          throw IllegalStateException("Resume range expired; restarting download.")
        }
        if (status != HttpURLConnection.HTTP_OK && status != HttpURLConnection.HTTP_PARTIAL) {
          throw IllegalStateException("GitHub download returned HTTP $status")
        }

        if (opened.finalUrl.isNotBlank()) {
          resolvedUrls[rawUrl] = CachedUrl(opened.finalUrl, SystemClock.elapsedRealtime())
        }

        val isPartial = status == HttpURLConnection.HTTP_PARTIAL && resumeOffset > 0L
        val baseBytes = if (isPartial) resumeOffset else 0L
        val contentLength = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) conn.contentLengthLong else conn.contentLength.toLong()
        val contentRangeTotal = parseContentRangeTotal(conn.getHeaderField("Content-Range"))
        val linkedSize = conn.getHeaderField("X-Linked-Size")?.toLongOrNull() ?: -1L
        val totalBytes = when {
          expectedBytes > 0L -> expectedBytes
          contentRangeTotal > 0L -> contentRangeTotal
          linkedSize > 0L -> linkedSize
          contentLength > 0L -> baseBytes + contentLength
          else -> 0L
        }

        // Upgrade to 4-stream parallel HTTP Range chunk downloading when total size is known.
        val acceptRanges = conn.getHeaderField("Accept-Ranges")
        val canTryParallel =
          resumeOffset == 0L &&
          totalBytes >= 2_000_000L &&
          (acceptRanges == null || !acceptRanges.equals("none", ignoreCase = true)) &&
          opened.finalUrl.isNotBlank()
        if (canTryParallel) {
          conn.disconnect()
          conn = null
          var lastNotifAtMs = 0L
          var lastNotifPct = -1
          val parallelOk = ApkChunkDownloader.downloadParallel(
            resolvedUrl = opened.finalUrl,
            totalBytes = totalBytes,
            cacheDir = context.cacheDir,
            baseName = APK_FILENAME,
            finalFile = finalFile,
            cancelled = downloadCancelled,
            onProgress = { dl, tot, bps, eta, isDone ->
              val pct = if (tot > 0L) ((dl * 100L) / tot).toInt().coerceIn(0, 100) else 0
              val snap = ProgressSnapshot(dl, tot, pct, bps, eta, "downloading", versionLabel)
              listener?.onProgress(snap)
              val nowMs = SystemClock.elapsedRealtime()
              if (isDone || lastNotifAtMs == 0L || nowMs - lastNotifAtMs >= 700L || pct - lastNotifPct >= 2) {
                showProgressNotification(context, snap)
                lastNotifAtMs = nowMs
                lastNotifPct = pct
              }
            }
          )
          if (downloadCancelled.get()) return null
          if (parallelOk && isCompleteApk(finalFile, totalBytes)) {
            if (partFile.exists()) partFile.delete()
            return finalFile
          }
          // Server did not support Range (206); re-open a single stream below.
          val fallbackOpened = openFollowingRedirects(
            rawUrl = opened.finalUrl,
            connectTimeoutMs = 10_000,
            readTimeoutMs = 20_000,
            headers = mapOf(
              "Accept-Encoding" to "identity",
              "Accept" to "application/octet-stream, */*",
              "Connection" to "keep-alive",
              "User-Agent" to "ExpenseTrackerAndroidUpdater"
            )
          )
          conn = fallbackOpened.conn
          if (fallbackOpened.status != HttpURLConnection.HTTP_OK && fallbackOpened.status != HttpURLConnection.HTTP_PARTIAL) {
            throw IllegalStateException("GitHub download returned HTTP ${fallbackOpened.status}")
          }
        } else if (probeForParallel && status == HttpURLConnection.HTTP_PARTIAL) {
          conn.disconnect()
          val fullOpened = openFollowingRedirects(
            rawUrl = opened.finalUrl,
            connectTimeoutMs = 10_000,
            readTimeoutMs = 20_000,
            headers = mapOf(
              "Accept-Encoding" to "identity",
              "Accept" to "application/octet-stream, */*",
              "Connection" to "keep-alive",
              "User-Agent" to "ExpenseTrackerAndroidUpdater"
            )
          )
          conn = fullOpened.conn
          if (fullOpened.status != HttpURLConnection.HTTP_OK && fullOpened.status != HttpURLConnection.HTTP_PARTIAL) {
            throw IllegalStateException("GitHub download returned HTTP ${fullOpened.status}")
          }
        }

        var written = baseBytes
        val streamStartMs = SystemClock.elapsedRealtime()
        var sessionBytesRead = 0L
        var emaBps = 0.0
        var lastEmitAtMs = streamStartMs
        var lastNotifAtMs = 0L
        var lastNotifPct = -1
        var lastSampleAtMs = streamStartMs
        var lastSampleBytes = written

        BufferedInputStream(conn.inputStream, ApkChunkDownloader.BUFFER_BYTES).use { input ->
          FileOutputStream(partFile, isPartial).use { output ->
            val buf = ByteArray(ApkChunkDownloader.BUFFER_BYTES)
            while (true) {
              if (downloadCancelled.get()) {
                return null
              }
              val read = input.read(buf)
              if (read == -1) break
              output.write(buf, 0, read)
              written += read
              sessionBytesRead += read

              val nowMs = SystemClock.elapsedRealtime()
              val dtSampleMs = nowMs - lastSampleAtMs
              if (dtSampleMs >= 300L) {
                val delta = written - lastSampleBytes
                val instantBps = if (delta > 0L) (delta * 1000.0) / dtSampleMs.toDouble() else 0.0
                emaBps = when {
                  emaBps <= 0.0 -> instantBps
                  delta <= 0L && dtSampleMs >= 750L -> emaBps * 0.5
                  else -> 0.30 * instantBps + 0.70 * emaBps
                }
                lastSampleAtMs = nowMs
                lastSampleBytes = written
              }

              val elapsedTotalMs = (nowMs - streamStartMs).coerceAtLeast(1L)
              val overallBps = if (sessionBytesRead > 0L) (sessionBytesRead * 1000.0) / elapsedTotalMs.toDouble() else 0.0
              val displayBps = if (emaBps > 0.0) emaBps else overallBps

              val isDone = totalBytes > 0L && written >= totalBytes
              if (nowMs - lastEmitAtMs >= 250L || isDone) {
                val pct = if (totalBytes > 0L) ((written * 100L) / totalBytes).toInt().coerceIn(0, 100) else 0
                val eta = if (totalBytes > written && displayBps > 256.0) {
                  ((totalBytes - written) / displayBps).toInt().coerceAtLeast(1)
                } else {
                  null
                }
                val snap = ProgressSnapshot(written, totalBytes, pct, displayBps, eta, "downloading", versionLabel)
                listener?.onProgress(snap)
                lastEmitAtMs = nowMs

                // Throttle Android system notifications to <= ~1.4/sec so OEM notification managers never drop/freeze updates.
                if (isDone || lastNotifAtMs == 0L || nowMs - lastNotifAtMs >= 700L || pct - lastNotifPct >= 2) {
                  showProgressNotification(context, snap)
                  lastNotifAtMs = nowMs
                  lastNotifPct = pct
                }
              }
            }
            output.flush()
          }
        }

        val targetExpected = if (expectedBytes > 0L) expectedBytes else totalBytes
        if (!isCompleteApk(partFile, targetExpected)) {
          val actual = partFile.length()
          if (actual < MIN_APK_BYTES) {
            partFile.delete()
            throw IllegalStateException("The downloaded update file is incomplete. Please try again.")
          }
          if (targetExpected > 0L && actual != targetExpected) {
            throw IllegalStateException("The download was interrupted ($actual / $targetExpected bytes).")
          }
        }

        if (finalFile.exists()) finalFile.delete()
        if (!partFile.renameTo(finalFile)) {
          partFile.copyTo(finalFile, overwrite = true)
          partFile.delete()
        }
        return finalFile
      } catch (ex: Exception) {
        lastError = ex
        resolvedUrls.remove(rawUrl)
        if (attempt < maxAttempts && !downloadCancelled.get()) {
          val backoffMs = when (attempt) {
            1 -> 500L
            2 -> 1200L
            3 -> 2400L
            else -> 4000L
          }
          try {
            Thread.sleep(backoffMs)
          } catch (_: InterruptedException) {
            return null
          }
        }
      } finally {
        conn?.disconnect()
      }
    }

    throw lastError ?: IllegalStateException("Failed to download APK from GitHub.")
  }

  private fun parseContentRangeTotal(header: String?): Long = ApkChunkDownloader.parseContentRangeTotal(header)

  private fun openFollowingRedirects(
    rawUrl: String,
    connectTimeoutMs: Int,
    readTimeoutMs: Int,
    headers: Map<String, String>
  ): OpenedConnection {
    val opened = ApkChunkDownloader.openFollowingRedirects(rawUrl, connectTimeoutMs, readTimeoutMs, headers)
    return OpenedConnection(opened.conn, opened.finalUrl, opened.status)
  }

  private fun canPostNotifications(context: Context): Boolean {
    return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
  }

  private fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    if (nm.getNotificationChannel(CHANNEL_PROGRESS) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_PROGRESS, "App Update Downloads", NotificationManager.IMPORTANCE_LOW).apply {
          description = "Shows live download speed, ETA, and progress for app updates"
          setShowBadge(false)
        }
      )
    }
    if (nm.getNotificationChannel(CHANNEL_READY) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_READY, "Ready App Updates", NotificationManager.IMPORTANCE_HIGH).apply {
          description = "Notifies when an update APK is downloaded and ready to install"
          enableLights(true)
          lightColor = GOLD_ACCENT
        }
      )
    }
  }

  private fun resolveNotificationIcon(context: Context): Int {
    val resId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    if (resId != 0) return resId
    // Never fall back to adaptive mipmap launcher icon, which some Android OEMs drop in the status bar.
    return android.R.drawable.stat_sys_download
  }

  private fun showProgressNotification(context: Context, s: ProgressSnapshot) {
    if (!canPostNotifications(context)) return
    ensureChannels(context)

    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val contentPi = launchIntent?.let {
      PendingIntent.getActivity(
        context,
        101,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    val cancelIntent = Intent(context, ApkUpdateCancelReceiver::class.java).apply {
      action = ApkUpdateCancelReceiver.ACTION_CANCEL_DOWNLOAD
    }
    val cancelPi = PendingIntent.getBroadcast(
      context,
      102,
      cancelIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val speedStr = formatSpeed(s.bytesPerSecond)
    val etaStr = formatEta(s.etaSeconds)
    val sizeProgress = if (s.totalBytes > 0L) {
      "${formatMb(s.downloadedBytes)} / ${formatMb(s.totalBytes)}"
    } else {
      formatMb(s.downloadedBytes)
    }

    val compactStatus = when {
      s.stage.startsWith("retrying") -> "Reconnecting… ${if (s.percent > 0) "(${s.percent}%)" else ""}".trim()
      s.stage == "connecting" && s.downloadedBytes == 0L -> "Connecting to GitHub…"
      else -> buildList {
        add(sizeProgress)
        if (speedStr.isNotEmpty()) add(speedStr)
        if (etaStr.isNotEmpty()) add(etaStr)
        else if (s.totalBytes > s.downloadedBytes) add("Calculating ETA…")
      }.joinToString(" · ")
    }

    val titleText = when {
      s.stage.startsWith("retrying") -> "Reconnecting Update ${s.versionLabel}"
      s.stage == "connecting" && s.downloadedBytes == 0L -> "Preparing Expense Tracker ${s.versionLabel}"
      s.totalBytes > 0L -> "Updating Expense Tracker ${s.versionLabel} · ${s.percent}%"
      else -> "Downloading Expense Tracker ${s.versionLabel}"
    }

    val indeterminate = s.totalBytes <= 0L || (s.stage == "connecting" && s.downloadedBytes == 0L)
    val accentColor = CaptureSessionStore.getThemeAccentColor(context)
    val clampedPct = s.percent.coerceIn(0, 100)
    val customView = buildThemedProgressRemoteViews(context, titleText, compactStatus, clampedPct, indeterminate, accentColor)
    val builder = NotificationCompat.Builder(context, CHANNEL_PROGRESS)
      .setSmallIcon(resolveNotificationIcon(context))
      .setColor(accentColor)
      .setSubText("Auto Updater")
      .setContentTitle(titleText)
      .setContentText(compactStatus)
      .setPriority(NotificationCompat.PRIORITY_LOW)
    if (customView != null) {
      builder
        .setStyle(NotificationCompat.DecoratedCustomViewStyle())
        .setCustomContentView(customView)
        .setCustomBigContentView(customView)
    } else {
      builder
        .setStyle(NotificationCompat.BigTextStyle().bigText(compactStatus))
        .setProgress(100, clampedPct, indeterminate)
    }
    builder
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setLocalOnly(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .addAction(0, "Cancel", cancelPi)
    if (contentPi != null) builder.setContentIntent(contentPi)

    try {
      NotificationManagerCompat.from(context).notify(NOTIF_PROGRESS_ID, builder.build())
    } catch (_: SecurityException) {
      // Permission revoked concurrently.
    }
  }

  private fun showReadyNotification(context: Context, versionLabel: String, apkFile: File, sizeBytes: Long) {
    if (!canPostNotifications(context)) return
    ensureChannels(context)

    val permitted = canRequestPackageInstalls(context)
    val actionIntent = if (permitted) {
      buildDirectApkInstallIntent(context, apkFile)
    } else {
      Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}")
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }

    val actionPi = PendingIntent.getActivity(
      context,
      201,
      actionIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val ctaLabel = if (permitted) "Install Update" else "Allow & Install"
    val bodyText = if (permitted) {
      "${formatMb(sizeBytes)} verified. Tap Install Update (choose Scan app if Play Protect asks)."
    } else {
      "${formatMb(sizeBytes)} downloaded. Enable 'Install unknown apps' to finish updating."
    }

    val accentColor = CaptureSessionStore.getThemeAccentColor(context)
    val builder = NotificationCompat.Builder(context, CHANNEL_READY)
      .setSmallIcon(resolveNotificationIcon(context))
      .setColor(accentColor)
      .setSubText("Update Verified")
      .setContentTitle("Expense Tracker $versionLabel Ready")
      .setContentText(bodyText)
      .setStyle(NotificationCompat.BigTextStyle().bigText(bodyText))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setContentIntent(actionPi)
      .addAction(0, ctaLabel, actionPi)

    try {
      NotificationManagerCompat.from(context).notify(NOTIF_READY_ID, builder.build())
    } catch (_: SecurityException) {
      // Ignore if revoked.
    }
  }

  private fun buildThemedProgressRemoteViews(
    context: Context,
    title: String,
    status: String,
    percent: Int,
    indeterminate: Boolean,
    accentColor: Int
  ): RemoteViews? {
    return try {
      val layoutId = context.resources.getIdentifier("et_update_progress_notification", "layout", context.packageName)
      val titleId = context.resources.getIdentifier("et_notif_title", "id", context.packageName)
      val statusId = context.resources.getIdentifier("et_notif_status", "id", context.packageName)
      val barId = context.resources.getIdentifier("et_notif_progress_bar", "id", context.packageName)
      if (layoutId == 0 || titleId == 0 || statusId == 0 || barId == 0) return null

      val rv = RemoteViews(context.packageName, layoutId)
      rv.setTextViewText(titleId, title)
      rv.setTextViewText(statusId, status)
      rv.setImageViewBitmap(barId, renderThemedProgressBitmap(percent, indeterminate, accentColor))
      rv
    } catch (_: Exception) {
      null
    }
  }

  private fun renderThemedProgressBitmap(percent: Int, indeterminate: Boolean, accentColor: Int): Bitmap {
    val width = 480
    val height = 16
    val radius = height / 2f
    val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    val trackPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = (0x3D shl 24) or (accentColor and 0x00FFFFFF)
    }
    canvas.drawRoundRect(RectF(0f, 0f, width.toFloat(), height.toFloat()), radius, radius, trackPaint)

    val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = (0xFF shl 24) or (accentColor and 0x00FFFFFF)
    }
    if (indeterminate) {
      val segWidth = width * 0.32f
      val left = (width - segWidth) * 0.5f
      canvas.drawRoundRect(RectF(left, 0f, left + segWidth, height.toFloat()), radius, radius, fillPaint)
    } else if (percent > 0) {
      val fillW = (width * (percent / 100f)).coerceIn(height.toFloat(), width.toFloat())
      canvas.drawRoundRect(RectF(0f, 0f, fillW, height.toFloat()), radius, radius, fillPaint)
    }
    return bmp
  }

  private fun buildDirectApkInstallIntent(context: Context, apkFile: File): Intent {
    val contentUri = FileProvider.getUriForFile(
      context,
      "${context.packageName}.FileSystemFileProvider",
      apkFile
    )
    return Intent(Intent.ACTION_VIEW).apply {
      setDataAndType(contentUri, "application/vnd.android.package-archive")
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION
    }
  }

  private fun resolveTargetApkFile(context: Context, fileUriOrPath: String?): File {
    val cacheRoot = context.cacheDir.canonicalFile
    if (!fileUriOrPath.isNullOrBlank()) {
      val parsed = Uri.parse(fileUriOrPath)
      val path = if (parsed.scheme == "file") parsed.path else fileUriOrPath
      if (!path.isNullOrBlank()) {
        val candidate = File(path).canonicalFile
        if (candidate.path.startsWith(cacheRoot.path + File.separator)) {
          return candidate
        }
      }
    }
    return getCachedApkFile(context)
  }

  private fun hasSuitableNetwork(context: Context, wifiOnly: Boolean): Boolean {
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
    val active = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(active) ?: return false
    if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return false
    if (wifiOnly && !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) return false
    return true
  }

  private fun isNewerSemanticVersion(current: String, candidate: String): Boolean {
    val parse = { v: String ->
      v.replaceFirst(Regex("^[vV]"), "").split(".").map { it.toIntOrNull() ?: 0 }
    }
    val cur = parse(current)
    val cand = parse(candidate)
    for (i in 0 until 3) {
      val c = cur.getOrElse(i) { 0 }
      val t = cand.getOrElse(i) { 0 }
      if (t > c) return true
      if (t < c) return false
    }
    return false
  }

  private fun formatMb(bytes: Long): String {
    if (bytes <= 0L) return "0.0 MB"
    return String.format(Locale.US, "%.1f MB", bytes / (1024.0 * 1024.0))
  }

  private fun formatSpeed(bps: Double): String {
    if (bps <= 0.0) return ""
    return when {
      bps >= 1024.0 * 1024.0 -> String.format(Locale.US, "%.1f MB/s", bps / (1024.0 * 1024.0))
      bps >= 1024.0 -> String.format(Locale.US, "%.0f KB/s", bps / 1024.0)
      else -> String.format(Locale.US, "%.0f B/s", bps)
    }
  }

  private fun formatEta(seconds: Int?): String {
    if (seconds == null || seconds <= 0) return ""
    val m = seconds / 60
    val s = seconds % 60
    return if (m > 0) "${m}m ${s}s left" else "${s}s left"
  }
}
