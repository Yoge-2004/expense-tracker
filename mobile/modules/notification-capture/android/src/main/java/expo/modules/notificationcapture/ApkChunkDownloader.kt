package expo.modules.notificationcapture

import android.os.SystemClock
import okhttp3.ConnectionPool
import okhttp3.Dispatcher
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

/**
 * High-throughput multi-socket HTTP/1.1 Range chunk downloader for Android APK updates.
 * Forces Protocol.HTTP_1_1 so every worker owns an independent TCP congestion window instead of
 * multiplexing onto a single HTTP/2 socket, dynamically work-steals 2 MB segments across 8 workers,
 * and writes directly to file offsets via FileChannel (zero post-download merge copy).
 */
internal object ApkChunkDownloader {
  const val DEFAULT_STREAMS = 8
  const val BUFFER_BYTES = 262_144 // 256 KB
  private const val SEGMENT_BYTES = 2L * 1024L * 1024L // 2 MB dynamic segments
  private const val MIN_PARALLEL_BYTES = 2_000_000L
  private const val PROGRESS_FLUSH_BYTES = 131_072L // 128 KB batching
  private const val CONNECT_TIMEOUT_MS = 10_000
  private const val READ_TIMEOUT_MS = 20_000
  private const val MAX_SEGMENT_ATTEMPTS = 4

  data class RangeChunk(val index: Int, val start: Long, val end: Long) {
    val expectedLength: Long get() = (end - start) + 1L
  }

  data class OpenedConnection(val conn: HttpURLConnection, val finalUrl: String, val status: Int)

  private val parallelClient: OkHttpClient by lazy {
    val dispatcher = Dispatcher().apply {
      maxRequests = 16
      maxRequestsPerHost = 12
    }
    OkHttpClient.Builder()
      .protocols(listOf(Protocol.HTTP_1_1))
      .dispatcher(dispatcher)
      .connectionPool(ConnectionPool(12, 30, TimeUnit.SECONDS))
      .connectTimeout(CONNECT_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
      .readTimeout(READ_TIMEOUT_MS.toLong(), TimeUnit.MILLISECONDS)
      .followRedirects(true)
      .followSslRedirects(true)
      .retryOnConnectionFailure(true)
      .build()
  }

  fun openFollowingRedirects(
    rawUrl: String,
    connectTimeoutMs: Int,
    readTimeoutMs: Int,
    headers: Map<String, String>
  ): OpenedConnection {
    var current = rawUrl
    var redirectCount = 0
    while (true) {
      val parsedUrl = URL(current)
      if (!parsedUrl.protocol.equals("https", ignoreCase = true)) {
        throw SecurityException("Refusing non-HTTPS APK download URL")
      }
      val conn = (parsedUrl.openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        instanceFollowRedirects = false
        connectTimeout = connectTimeoutMs
        readTimeout = readTimeoutMs
        useCaches = false
        for ((k, v) in headers) setRequestProperty(k, v)
      }
      val status = conn.responseCode
      if (status in listOf(301, 302, 303, 307, 308) && redirectCount < 6) {
        val location = conn.getHeaderField("Location")
        conn.disconnect()
        if (!location.isNullOrBlank()) {
          current = URL(URL(current), location).toString()
          redirectCount++
          continue
        }
      }
      return OpenedConnection(conn, current, status)
    }
  }

  fun parseContentRangeTotal(header: String?): Long {
    if (header.isNullOrBlank()) return -1L
    val slash = header.lastIndexOf('/')
    if (slash < 0 || slash == header.length - 1) return -1L
    return header.substring(slash + 1).trim().toLongOrNull() ?: -1L
  }

  fun computeSegments(totalBytes: Long, segmentBytes: Long = SEGMENT_BYTES): List<RangeChunk> {
    val segSize = segmentBytes.coerceAtLeast(262_144L)
    val result = mutableListOf<RangeChunk>()
    var start = 0L
    var idx = 0
    while (start < totalBytes) {
      val end = (start + segSize - 1L).coerceAtMost(totalBytes - 1L)
      result.add(RangeChunk(idx++, start, end))
      start = end + 1L
    }
    return result
  }

  fun cleanupChunkFiles(cacheDir: File, baseName: String) {
    File(cacheDir, "$baseName.parallel.part").takeIf { it.exists() }?.delete()
    for (i in 0 until 8) {
      File(cacheDir, "$baseName.part.$i").takeIf { it.exists() }?.delete()
    }
  }

  fun downloadParallel(
    resolvedUrl: String,
    totalBytes: Long,
    cacheDir: File,
    baseName: String,
    finalFile: File,
    cancelled: AtomicBoolean,
    onProgress: (downloaded: Long, total: Long, bps: Double, etaSec: Int?, isDone: Boolean) -> Unit,
    streamCount: Int = DEFAULT_STREAMS
  ): Boolean {
    if (totalBytes < MIN_PARALLEL_BYTES) return false
    if (!resolvedUrl.startsWith("https://", ignoreCase = true)) {
      throw SecurityException("Refusing non-HTTPS APK download URL")
    }

    val segments = computeSegments(totalBytes)
    val queue = ConcurrentLinkedQueue(segments)
    val workers = streamCount.coerceIn(1, 12).coerceAtMost(segments.size)
    val tempFile = File(cacheDir, "$baseName.parallel.part")
    if (tempFile.exists()) tempFile.delete()

    val downloaded = AtomicLong(0L)
    val streamStartMs = SystemClock.elapsedRealtime()
    val lastEmitMs = AtomicLong(streamStartMs)
    val lastSampleMs = AtomicLong(streamStartMs)
    val lastSampleBytes = AtomicLong(0L)
    val emaBpsRef = AtomicReference(0.0)
    val rangeUnsupported = AtomicBoolean(false)
    val abortError = AtomicReference<Exception?>(null)

    fun maybeEmitProgress(force: Boolean) {
      val now = SystemClock.elapsedRealtime()
      val cur = downloaded.get().coerceAtMost(totalBytes)
      val prevSample = lastSampleMs.get()
      val dtSample = now - prevSample
      if (dtSample >= 300L && lastSampleMs.compareAndSet(prevSample, now)) {
        val prevBytes = lastSampleBytes.getAndSet(cur)
        val delta = cur - prevBytes
        val instantBps = if (delta > 0L) (delta * 1000.0) / dtSample.toDouble() else 0.0
        val prevEma = emaBpsRef.get()
        val nextEma = when {
          prevEma <= 0.0 -> instantBps
          delta <= 0L && dtSample >= 750L -> prevEma * 0.5
          else -> 0.35 * instantBps + 0.65 * prevEma
        }
        emaBpsRef.set(nextEma)
      }

      val isDone = cur >= totalBytes
      val prevEmit = lastEmitMs.get()
      if (!force && !isDone && now - prevEmit < 250L) return
      if (!force && !isDone && !lastEmitMs.compareAndSet(prevEmit, now)) return
      if (force || isDone) lastEmitMs.set(now)

      val elapsedMs = (now - streamStartMs).coerceAtLeast(1L)
      val overallBps = if (cur > 0L) (cur * 1000.0) / elapsedMs.toDouble() else 0.0
      val displayBps = if (emaBpsRef.get() > 0.0) emaBpsRef.get() else overallBps
      val eta = if (totalBytes > cur && displayBps > 256.0) {
        ((totalBytes - cur) / displayBps).toInt().coerceAtLeast(1)
      } else null
      onProgress(cur, totalBytes, displayBps, eta, isDone)
    }

    val pool = Executors.newFixedThreadPool(workers) { r ->
      Thread(r, "et-apk-worker").apply { isDaemon = true }
    }

    try {
      RandomAccessFile(tempFile, "rw").use { raf ->
        raf.setLength(totalBytes)
        val channel = raf.channel
        val tasks = (0 until workers).map {
          Callable {
            val buf = ByteArray(BUFFER_BYTES)
            while (!cancelled.get() && !rangeUnsupported.get() && abortError.get() == null) {
              val seg = queue.poll() ?: break
              downloadSegment(
                url = resolvedUrl,
                seg = seg,
                channel = channel,
                buf = buf,
                cancelled = cancelled,
                rangeUnsupported = rangeUnsupported,
                abortError = abortError,
                downloaded = downloaded,
                onProgressTick = { maybeEmitProgress(false) }
              )
            }
          }
        }
        val futures = pool.invokeAll(tasks)
        for (f in futures) f.get()
        if (!cancelled.get() && !rangeUnsupported.get() && abortError.get() == null) {
          channel.force(false)
        }
      }
    } finally {
      pool.shutdownNow()
    }

    if (cancelled.get()) {
      tempFile.delete()
      return false
    }
    if (rangeUnsupported.get()) {
      tempFile.delete()
      return false
    }
    abortError.get()?.let {
      tempFile.delete()
      throw it
    }
    if (tempFile.length() != totalBytes || downloaded.get() != totalBytes) {
      tempFile.delete()
      throw IllegalStateException("Parallel APK download incomplete (${downloaded.get()} / $totalBytes).")
    }

    if (finalFile.exists()) finalFile.delete()
    if (!tempFile.renameTo(finalFile)) {
      tempFile.copyTo(finalFile, overwrite = true)
      tempFile.delete()
    }
    maybeEmitProgress(true)
    return true
  }

  private fun downloadSegment(
    url: String,
    seg: RangeChunk,
    channel: FileChannel,
    buf: ByteArray,
    cancelled: AtomicBoolean,
    rangeUnsupported: AtomicBoolean,
    abortError: AtomicReference<Exception?>,
    downloaded: AtomicLong,
    onProgressTick: () -> Unit
  ) {
    var written = 0L
    var lastErr: Exception? = null

    for (attempt in 1..MAX_SEGMENT_ATTEMPTS) {
      if (cancelled.get() || rangeUnsupported.get() || abortError.get() != null) return
      if (written >= seg.expectedLength) return

      val rangeStart = seg.start + written
      val request = Request.Builder()
        .url(url)
        .header("Range", "bytes=$rangeStart-${seg.end}")
        .header("Accept-Encoding", "identity")
        .header("Accept", "application/octet-stream, */*")
        .header("Connection", "keep-alive")
        .header("User-Agent", "ExpenseTrackerAndroidUpdater")
        .build()

      try {
        parallelClient.newCall(request).execute().use { response ->
          if (!response.request.url.isHttps) {
            throw SecurityException("Refusing non-HTTPS redirect during APK download")
          }
          if (response.code == HttpURLConnection.HTTP_OK) {
            rangeUnsupported.set(true)
            return
          }
          if (response.code != HttpURLConnection.HTTP_PARTIAL) {
            throw IllegalStateException("Segment ${seg.index} returned HTTP ${response.code}")
          }
          val body = response.body ?: throw IllegalStateException("Empty response body for segment ${seg.index}")
          val stream = body.byteStream()
          var pendingBytes = 0L
          while (written < seg.expectedLength) {
            if (cancelled.get() || rangeUnsupported.get() || abortError.get() != null) return
            val maxRead = (seg.expectedLength - written).coerceAtMost(buf.size.toLong()).toInt()
            val read = stream.read(buf, 0, maxRead)
            if (read == -1) break
            val bb = ByteBuffer.wrap(buf, 0, read)
            var filePos = seg.start + written
            while (bb.hasRemaining()) {
              val n = channel.write(bb, filePos)
              filePos += n
            }
            written += read
            pendingBytes += read
            if (pendingBytes >= PROGRESS_FLUSH_BYTES) {
              downloaded.addAndGet(pendingBytes)
              pendingBytes = 0L
              onProgressTick()
            }
          }
          if (pendingBytes > 0L) {
            downloaded.addAndGet(pendingBytes)
            onProgressTick()
          }
        }
        if (written == seg.expectedLength) return
        throw IllegalStateException("Segment ${seg.index} ended early ($written / ${seg.expectedLength})")
      } catch (ex: Exception) {
        lastErr = ex
        if (attempt < MAX_SEGMENT_ATTEMPTS && !cancelled.get() && !rangeUnsupported.get()) {
          try {
            Thread.sleep(attempt * 350L)
          } catch (_: InterruptedException) {
            return
          }
        }
      }
    }
    abortError.compareAndSet(null, lastErr ?: IllegalStateException("Segment ${seg.index} failed"))
  }
}
