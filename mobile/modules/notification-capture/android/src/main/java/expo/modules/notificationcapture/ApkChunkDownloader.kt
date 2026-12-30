package expo.modules.notificationcapture

import android.os.SystemClock
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

/**
 * Parallel multi-connection HTTP Range chunk downloader for Android APK updates.
 * Splits downloads >= 2 MB across 4 concurrent streams with 256 KB buffers and per-chunk
 * resumable `.part.N` files, falling back cleanly to single-stream if the server does not
 * return HTTP 206 Partial Content.
 */
internal object ApkChunkDownloader {
  const val DEFAULT_STREAMS = 4
  const val BUFFER_BYTES = 262_144 // 256 KB
  private const val MIN_PARALLEL_BYTES = 2_000_000L
  private const val CONNECT_TIMEOUT_MS = 10_000
  private const val READ_TIMEOUT_MS = 20_000
  private const val MAX_CHUNK_ATTEMPTS = 4

  data class RangeChunk(val index: Int, val start: Long, val end: Long) {
    val expectedLength: Long get() = (end - start) + 1L
  }

  data class OpenedConnection(val conn: HttpURLConnection, val finalUrl: String, val status: Int)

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
        for ((k, v) in headers) {
          setRequestProperty(k, v)
        }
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

  fun computeChunks(totalBytes: Long, streamCount: Int = DEFAULT_STREAMS): List<RangeChunk> {
    val count = streamCount.coerceIn(1, 8)
    val chunkSize = totalBytes / count
    return (0 until count).map { idx ->
      val start = idx * chunkSize
      val end = if (idx == count - 1) totalBytes - 1L else start + chunkSize - 1L
      RangeChunk(idx, start, end)
    }
  }

  fun cleanupChunkFiles(cacheDir: File, baseName: String) {
    for (i in 0 until 8) {
      val f = File(cacheDir, "$baseName.part.$i")
      if (f.exists()) f.delete()
    }
  }

  /**
   * Attempts parallel Range chunk downloading. Returns `true` if all chunks finished and merged
   * into [finalFile], `false` if the server does not support Range (caller should fall back to
   * single-stream), or throws on unrecoverable I/O failure.
   */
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

    val chunks = computeChunks(totalBytes, streamCount)
    val downloaded = AtomicLong(
      chunks.sumOf { chunk ->
        val f = File(cacheDir, "$baseName.part.${chunk.index}")
        if (f.exists()) f.length().coerceAtMost(chunk.expectedLength) else 0L
      }
    )
    val streamStartMs = SystemClock.elapsedRealtime()
    val startDownloaded = downloaded.get()
    val lastEmitMs = AtomicLong(streamStartMs)
    val lastSampleMs = AtomicLong(streamStartMs)
    val lastSampleBytes = AtomicLong(startDownloaded)
    val emaBpsRef = AtomicReference(0.0)
    val rangeUnsupported = AtomicBoolean(false)
    val abortError = AtomicReference<Exception?>(null)

    fun maybeEmitProgress(force: Boolean) {
      val now = SystemClock.elapsedRealtime()
      val cur = downloaded.get().coerceAtMost(totalBytes)
      val dtSample = now - lastSampleMs.get()
      if (dtSample >= 300L && lastSampleMs.compareAndSet(lastSampleMs.get(), now)) {
        val prevBytes = lastSampleBytes.getAndSet(cur)
        val delta = cur - prevBytes
        val instantBps = if (delta > 0L) (delta * 1000.0) / dtSample.toDouble() else 0.0
        val prevEma = emaBpsRef.get()
        val nextEma = when {
          prevEma <= 0.0 -> instantBps
          delta <= 0L && dtSample >= 750L -> prevEma * 0.5
          else -> 0.30 * instantBps + 0.70 * prevEma
        }
        emaBpsRef.set(nextEma)
      }

      val isDone = cur >= totalBytes
      val prevEmit = lastEmitMs.get()
      if (!force && !isDone && now - prevEmit < 250L) return
      if (!force && !isDone && !lastEmitMs.compareAndSet(prevEmit, now)) return
      if (force || isDone) lastEmitMs.set(now)

      val elapsedMs = (now - streamStartMs).coerceAtLeast(1L)
      val sessionRead = (cur - startDownloaded).coerceAtLeast(0L)
      val overallBps = if (sessionRead > 0L) (sessionRead * 1000.0) / elapsedMs.toDouble() else 0.0
      val displayBps = if (emaBpsRef.get() > 0.0) emaBpsRef.get() else overallBps
      val eta = if (totalBytes > cur && displayBps > 256.0) {
        ((totalBytes - cur) / displayBps).toInt().coerceAtLeast(1)
      } else null
      onProgress(cur, totalBytes, displayBps, eta, isDone)
    }

    val pool = Executors.newFixedThreadPool(chunks.size) { r ->
      Thread(r, "et-apk-chunk").apply { isDaemon = true }
    }

    try {
      val tasks = chunks.map { chunk ->
        Callable {
          downloadChunk(
            url = resolvedUrl,
            chunk = chunk,
            chunkFile = File(cacheDir, "$baseName.part.${chunk.index}"),
            cancelled = cancelled,
            rangeUnsupported = rangeUnsupported,
            abortError = abortError,
            downloaded = downloaded,
            onBytes = { maybeEmitProgress(false) }
          )
        }
      }
      val futures = pool.invokeAll(tasks)
      for (f in futures) f.get()
    } finally {
      pool.shutdownNow()
    }

    if (cancelled.get()) return false
    if (rangeUnsupported.get()) {
      cleanupChunkFiles(cacheDir, baseName)
      return false
    }
    abortError.get()?.let { throw it }

    // Verify all chunks exist at exact length before merging.
    for (chunk in chunks) {
      val f = File(cacheDir, "$baseName.part.${chunk.index}")
      if (!f.exists() || f.length() != chunk.expectedLength) {
        throw IllegalStateException("Chunk ${chunk.index} incomplete (${f.length()} / ${chunk.expectedLength}).")
      }
    }

    if (finalFile.exists()) finalFile.delete()
    val tmpMerge = File(cacheDir, "$baseName.merging")
    if (tmpMerge.exists()) tmpMerge.delete()

    val copyBuf = ByteArray(BUFFER_BYTES)
    FileOutputStream(tmpMerge, false).use { out ->
      for (chunk in chunks) {
        val f = File(cacheDir, "$baseName.part.${chunk.index}")
        BufferedInputStream(FileInputStream(f), BUFFER_BYTES).use { inp ->
          while (true) {
            val n = inp.read(copyBuf)
            if (n == -1) break
            out.write(copyBuf, 0, n)
          }
        }
      }
      out.flush()
    }

    if (!tmpMerge.renameTo(finalFile)) {
      tmpMerge.copyTo(finalFile, overwrite = true)
      tmpMerge.delete()
    }
    cleanupChunkFiles(cacheDir, baseName)
    maybeEmitProgress(true)
    return true
  }

  private fun downloadChunk(
    url: String,
    chunk: RangeChunk,
    chunkFile: File,
    cancelled: AtomicBoolean,
    rangeUnsupported: AtomicBoolean,
    abortError: AtomicReference<Exception?>,
    downloaded: AtomicLong,
    onBytes: () -> Unit
  ) {
    val existing = if (chunkFile.exists()) chunkFile.length() else 0L
    if (existing == chunk.expectedLength) return
    if (existing > chunk.expectedLength) {
      chunkFile.delete()
      downloaded.addAndGet(-existing)
    }

    var lastErr: Exception? = null
    for (attempt in 1..MAX_CHUNK_ATTEMPTS) {
      if (cancelled.get() || rangeUnsupported.get() || abortError.get() != null) return
      val offset = if (chunkFile.exists()) chunkFile.length() else 0L
      if (offset >= chunk.expectedLength) return

      var conn: HttpURLConnection? = null
      try {
        val rangeStart = chunk.start + offset
        val opened = openFollowingRedirects(
          rawUrl = url,
          connectTimeoutMs = CONNECT_TIMEOUT_MS,
          readTimeoutMs = READ_TIMEOUT_MS,
          headers = mapOf(
            "Range" to "bytes=$rangeStart-${chunk.end}",
            "Accept-Encoding" to "identity",
            "Accept" to "application/octet-stream, */*",
            "Connection" to "keep-alive",
            "User-Agent" to "ExpenseTrackerAndroidUpdater"
          )
        )
        conn = opened.conn
        if (opened.status == HttpURLConnection.HTTP_OK) {
          rangeUnsupported.set(true)
          return
        }
        if (opened.status != HttpURLConnection.HTTP_PARTIAL) {
          throw IllegalStateException("Chunk ${chunk.index} returned HTTP ${opened.status}")
        }

        val buf = ByteArray(BUFFER_BYTES)
        var written = offset
        BufferedInputStream(conn.inputStream, BUFFER_BYTES).use { inp ->
          FileOutputStream(chunkFile, offset > 0L).use { out ->
            while (written < chunk.expectedLength) {
              if (cancelled.get() || rangeUnsupported.get() || abortError.get() != null) return
              val maxRead = (chunk.expectedLength - written).coerceAtMost(buf.size.toLong()).toInt()
              val read = inp.read(buf, 0, maxRead)
              if (read == -1) break
              out.write(buf, 0, read)
              written += read
              downloaded.addAndGet(read.toLong())
              onBytes()
            }
            out.flush()
          }
        }
        if (written == chunk.expectedLength) return
        throw IllegalStateException("Chunk ${chunk.index} ended early ($written / ${chunk.expectedLength})")
      } catch (ex: Exception) {
        lastErr = ex
        if (attempt < MAX_CHUNK_ATTEMPTS && !cancelled.get() && !rangeUnsupported.get()) {
          try {
            Thread.sleep(attempt * 500L)
          } catch (_: InterruptedException) {
            return
          }
        }
      } finally {
        conn?.disconnect()
      }
    }
    abortError.compareAndSet(null, lastErr ?: IllegalStateException("Chunk ${chunk.index} failed"))
  }
}
