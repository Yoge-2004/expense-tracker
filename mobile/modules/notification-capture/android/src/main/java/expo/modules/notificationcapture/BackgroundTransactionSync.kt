package expo.modules.notificationcapture

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Records captured bank / UPI SMS and notifications directly to the backend from native Android
 * even when the React Native app is completely closed, backgrounded, or killed.
 *
 * Only emits a confirmation notification AFTER the backend confirms HTTP 2xx persistence.
 * Transient failures stay safely in CaptureStore until the next alert, listener reconnect, or app open.
 */
object BackgroundTransactionSync {
  private const val DEBIT_CHANNEL_ID = "debit-alerts"
  private const val ACCENT_PLUM = 0xFF8C4E79.toInt()
  private const val CATEGORY_TTL_MS = 5 * 60 * 1000L
  private const val ML_COOLDOWN_MS = 60 * 1000L

  private data class CategoryItem(val id: Long, val name: String)

  private val executor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "et-bg-txn-sync").apply { isDaemon = true }
  }
  private val syncLock = Any()
  private var running = false
  private var pendingRescan = false
  private val pendingCallbacks = ArrayList<() -> Unit>()

  @Volatile
  private var cachedCategoriesUserId: String? = null
  @Volatile
  private var cachedCategories: List<CategoryItem> = emptyList()
  @Volatile
  private var cachedCategoriesAtMs: Long = 0L
  @Volatile
  private var mlDisabledUntilMs: Long = 0L

  private var notifIdSeq = 52100

  fun syncAsync(context: Context, onComplete: (() -> Unit)? = null) {
    val appCtx = context.applicationContext
    val shouldStart: Boolean
    synchronized(syncLock) {
      if (onComplete != null) pendingCallbacks.add(onComplete)
      if (running) {
        pendingRescan = true
        shouldStart = false
      } else {
        running = true
        pendingRescan = false
        shouldStart = true
      }
    }
    if (!shouldStart) return
    executor.execute {
      try {
        while (true) {
          drainAndRecord(appCtx)
          val callbacks = synchronized(syncLock) {
            if (pendingRescan) {
              pendingRescan = false
              null
            } else {
              running = false
              val copy = ArrayList(pendingCallbacks)
              pendingCallbacks.clear()
              copy
            }
          }
          if (callbacks != null) {
            for (cb in callbacks) {
              try {
                cb.invoke()
              } catch (_: Throwable) {
                // Ignore callback failures.
              }
            }
            break
          }
        }
      } catch (_: Throwable) {
        // Never crash background receivers or services.
        val callbacks = synchronized(syncLock) {
          running = false
          pendingRescan = false
          val copy = ArrayList(pendingCallbacks)
          pendingCallbacks.clear()
          copy
        }
        for (cb in callbacks) {
          try {
            cb.invoke()
          } catch (_: Throwable) {
            // Ignore callback failures.
          }
        }
      }
    }
  }

  private fun drainAndRecord(context: Context) {
    if (CaptureStore.isPaused(context)) return
    if (!CaptureSessionStore.isInstantAlertsEnabled(context)) return

    val session = CaptureSessionStore.loadSession(context)
    if (session == null) {
      if (CaptureSessionStore.hasStoredSession(context) && CaptureSessionStore.isStoredSessionExpired(context)) {
        CaptureSessionStore.recordSyncResult(context, 0, "auth_expired")
      }
      return
    }
    val rawQueue = CaptureStore.peek(context)
    val items = parseQueueItems(rawQueue)
    if (items.isEmpty()) {
      TransactionSyncJobService.cancel(context)
      return
    }

    val categories = getOrFetchCategories(context, session)
    val ackedKeys = ArrayList<String>()
    val recordedNotifications = ArrayList<Triple<DebitMessageParser.Parsed, Boolean, String>>()
    var expensesRecorded = 0
    var incomesRecorded = 0
    var consecutiveFailures = 0
    var lastError: String? = null
    var retryable = false

    for (item in items) {
      if (CaptureStore.isPaused(context) || !CaptureSessionStore.isInstantAlertsEnabled(context)) {
        break
      }
      if (!CaptureStore.tryClaimKey(item.key)) {
        continue
      }
      try {
        val parsed = DebitMessageParser.parse(item.text)
        if (!parsed.isFinancial || parsed.amount == null) {
          ackedKeys.add(item.key)
          continue
        }

        val fp = DebitMessageParser.fingerprint(parsed.direction, parsed.amount)
        if (CaptureStore.isSeenDuplicate(context, item.key, fp, item.pkg, item.at)) {
          ackedKeys.add(item.key)
          continue
        }

        val isCredit = parsed.direction == "CREDIT"
        val (catId, catName) = if (isCredit) {
          Pair(null, "Bank Credit")
        } else {
          resolveCategory(session, categories, parsed, item.text)
        }
        val description = DebitMessageParser.buildDescription(parsed, catName, isCredit)
        val dateStr = localIsoDate(item.at)

        if (!isCredit && (catId == null || catId <= 0L)) {
          // Backend ExpenseRequest requires @NotNull @Positive categoryId; keep queued until categories load.
          lastError = "categories_unavailable"
          retryable = true
          consecutiveFailures++
          if (consecutiveFailures >= 2) break
          continue
        }

        val status = if (isCredit) {
          postIncome(session, parsed, description, dateStr)
        } else {
          postExpense(session, parsed, description, dateStr, catId)
        }

        if (status in 200..299) {
          CaptureStore.markSeen(context, item.key, fp, item.pkg, item.at)
          ackedKeys.add(item.key)
          consecutiveFailures = 0
          lastError = null
          retryable = false
          if (isCredit) incomesRecorded++ else expensesRecorded++
          recordedNotifications.add(Triple(parsed, isCredit, description))
        } else if (status == 401 || status == 403) {
          // Session unauthorized or forbidden; stop hammering and keep remaining items queued.
          lastError = "auth_expired"
          retryable = false
          break
        } else if (status in 400..499 && status != 408 && status != 429) {
          // Permanent 4xx validation error: drop so a malformed item does not poison the queue head.
          ackedKeys.add(item.key)
        } else {
          lastError = "http_$status"
          retryable = true
          consecutiveFailures++
          if (consecutiveFailures >= 2) break
        }
      } catch (_: Exception) {
        lastError = "network"
        retryable = true
        consecutiveFailures++
        if (consecutiveFailures >= 2) break
      } finally {
        CaptureStore.releaseKey(item.key)
      }
    }

    if (ackedKeys.isNotEmpty()) {
      val jsonKeys = JSONArray()
      ackedKeys.forEach { jsonKeys.put(it) }
      CaptureStore.removeKeys(context, jsonKeys.toString())
    }

    val totalRecorded = expensesRecorded + incomesRecorded
    val remaining = CaptureStore.size(context)
    CaptureSessionStore.recordSyncResult(context, totalRecorded, if (remaining > 0) lastError else null)
    if (remaining > 0 && retryable) {
      TransactionSyncJobService.scheduleRetry(context)
    } else if (remaining == 0) {
      TransactionSyncJobService.cancel(context)
    }
    if (totalRecorded > 0) {
      if (recordedNotifications.size <= 2) {
        for ((parsed, isCredit, description) in recordedNotifications) {
          notifyRecorded(context, parsed, isCredit, description)
        }
      } else {
        notifyBatchSummary(context, expensesRecorded, incomesRecorded)
      }
      CaptureStore.notifySynced(totalRecorded)
    }
  }

  private data class QueueItem(val key: String, val text: String, val pkg: String, val at: Long)

  private fun parseQueueItems(json: String?): List<QueueItem> {
    if (json.isNullOrBlank()) return emptyList()
    return try {
      val arr = JSONArray(json)
      val out = ArrayList<QueueItem>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val text = obj.optString("t", "").trim()
        if (text.isEmpty()) continue
        val key = obj.optString("k", "").ifEmpty { text.lowercase(Locale.ROOT) }
        val pkg = obj.optString("p", "")
        val at = obj.optLong("at", 0L)
        out.add(QueueItem(key, text, pkg, if (at > 0L) at else System.currentTimeMillis()))
      }
      out.sortedBy { it.at }
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun syncCategoriesFromJson(context: Context, userId: String, json: String) {
    val parsed = parseCategoriesJson(json)
    if (parsed.isEmpty()) return
    CaptureSessionStore.saveCategoriesJson(context, userId, serializeCategories(parsed))
    cachedCategoriesUserId = userId.trim()
    cachedCategories = parsed
    cachedCategoriesAtMs = SystemClock.elapsedRealtime()
  }

  private fun parseCategoriesJson(json: String?): List<CategoryItem> {
    if (json.isNullOrBlank()) return emptyList()
    return try {
      val arr = JSONArray(json)
      val out = ArrayList<CategoryItem>(arr.length())
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val id = obj.optLong("id", -1L)
        val name = obj.optString("name", "").trim()
        if (id > 0L && name.isNotEmpty()) {
          out.add(CategoryItem(id, name))
        }
      }
      out
    } catch (_: Exception) {
      emptyList()
    }
  }

  private fun serializeCategories(list: List<CategoryItem>): String {
    val arr = JSONArray()
    for (item in list) {
      arr.put(JSONObject().put("id", item.id).put("name", item.name))
    }
    return arr.toString()
  }

  private fun getOrFetchCategories(context: Context, session: CaptureSessionStore.Session): List<CategoryItem> {
    val now = SystemClock.elapsedRealtime()
    if (
      cachedCategoriesUserId == session.userId &&
      cachedCategories.isNotEmpty() &&
      now - cachedCategoriesAtMs < CATEGORY_TTL_MS
    ) {
      return cachedCategories
    }
    val fetched = ArrayList<CategoryItem>()
    fetchCategoryList(session, "/categories/global", fetched)
    fetchCategoryList(session, "/categories/user/${session.userId}", fetched)
    if (fetched.isNotEmpty()) {
      cachedCategoriesUserId = session.userId
      cachedCategories = fetched
      cachedCategoriesAtMs = now
      CaptureSessionStore.saveCategoriesJson(context, session.userId, serializeCategories(fetched))
      return fetched
    }
    val persisted = parseCategoriesJson(CaptureSessionStore.loadCategoriesJson(context, session.userId))
    if (persisted.isNotEmpty()) {
      cachedCategoriesUserId = session.userId
      cachedCategories = persisted
      cachedCategoriesAtMs = now
      return persisted
    }
    return fetched
  }

  private fun fetchCategoryList(
    session: CaptureSessionStore.Session,
    endpoint: String,
    out: MutableList<CategoryItem>
  ) {
    var conn: HttpURLConnection? = null
    try {
      conn = (URL("${session.baseUrl}$endpoint").openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 6000
        readTimeout = 8000
        setRequestProperty("Accept", "application/json")
        setRequestProperty("Authorization", "Bearer ${session.token}")
      }
      if (conn.responseCode !in 200..299) return
      val body = conn.inputStream.bufferedReader().use { it.readText() }
      val arr = JSONArray(body)
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val id = obj.optLong("id", -1L)
        val name = obj.optString("name", "").trim()
        if (id > 0L && name.isNotEmpty()) {
          out.add(CategoryItem(id, name))
        }
      }
    } catch (_: Exception) {
      // Best-effort category lookup.
    } finally {
      conn?.disconnect()
    }
  }

  private fun resolveCategory(
    session: CaptureSessionStore.Session,
    categories: List<CategoryItem>,
    parsed: DebitMessageParser.Parsed,
    rawText: String
  ): Pair<Long?, String?> {
    if (categories.isEmpty()) return Pair(null, null)

    val merchantLower = parsed.merchant?.lowercase(Locale.ROOT).orEmpty()
    val now = SystemClock.elapsedRealtime()
    if (now >= mlDisabledUntilMs) {
      var conn: HttpURLConnection? = null
      try {
        val payload = JSONObject()
          .put("description", parsed.merchant ?: rawText)
          .put("top_n", 3)
          .toString()
        conn = (URL("${session.baseUrl}/ml/classify").openConnection() as HttpURLConnection).apply {
          requestMethod = "POST"
          doOutput = true
          connectTimeout = 3000
          readTimeout = 3000
          setRequestProperty("Content-Type", "application/json")
          setRequestProperty("Authorization", "Bearer ${session.token}")
        }
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        if (conn.responseCode in 200..299) {
          val json = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
          val mlCat = json.optString("category", "")
          val confidence = json.optDouble("confidence", 1.0)
          if (mlCat.isNotBlank() && confidence >= 0.40) {
            val norm = mlCat.lowercase(Locale.ROOT).replace(Regex("[_-]"), " ")
            val matched = categories.firstOrNull { c ->
              val n = c.name.lowercase(Locale.ROOT).replace(Regex("[_-]"), " ").trim()
              n.length >= 3 && (n == norm || n.contains(norm) || norm.contains(n))
            }
            if (matched != null) return Pair(matched.id, matched.name)
          }
        } else {
          mlDisabledUntilMs = now + ML_COOLDOWN_MS
        }
      } catch (_: Exception) {
        mlDisabledUntilMs = now + ML_COOLDOWN_MS
      } finally {
        conn?.disconnect()
      }
    }

    val searchTarget = merchantLower.ifEmpty { rawText.lowercase(Locale.ROOT) }
    val keywordMatch = categories.firstOrNull { c ->
      val n = c.name.lowercase(Locale.ROOT).trim()
      n.length >= 3 && (searchTarget.contains(n) || (merchantLower.length >= 3 && n.contains(merchantLower)))
    }
    if (keywordMatch != null) return Pair(keywordMatch.id, keywordMatch.name)

    val fallback = categories.firstOrNull {
      Regex("other|misc|general", RegexOption.IGNORE_CASE).containsMatchIn(it.name)
    } ?: categories.first()
    return Pair(fallback.id, fallback.name)
  }

  private fun postExpense(
    session: CaptureSessionStore.Session,
    parsed: DebitMessageParser.Parsed,
    description: String,
    expenseDate: String,
    categoryId: Long?
  ): Int {
    val payload = JSONObject()
      .put("amount", parsed.amount)
      .put("description", description.take(500))
      .put("expenseDate", expenseDate)
      .put("isRecurring", false)
    if (categoryId != null && categoryId > 0L) {
      payload.put("categoryId", categoryId)
    }
    return postJson("${session.baseUrl}/expenses/user/${session.userId}", session.token, payload.toString())
  }

  private fun postIncome(
    session: CaptureSessionStore.Session,
    parsed: DebitMessageParser.Parsed,
    description: String,
    incomeDate: String
  ): Int {
    val source = (parsed.merchant?.trim().takeUnless { it.isNullOrEmpty() } ?: "Bank Credit").take(150)
    val payload = JSONObject()
      .put("amount", parsed.amount)
      .put("source", source)
      .put("description", description.take(500))
      .put("incomeDate", incomeDate)
      .put("isRecurring", false)
    return postJson("${session.baseUrl}/incomes/user/${session.userId}", session.token, payload.toString())
  }

  private fun postJson(url: String, token: String, jsonBody: String): Int {
    var conn: HttpURLConnection? = null
    return try {
      conn = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        doOutput = true
        connectTimeout = 7000
        readTimeout = 10_000
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Accept", "application/json")
        setRequestProperty("Authorization", "Bearer $token")
      }
      val bytes = jsonBody.toByteArray(Charsets.UTF_8)
      conn.outputStream.use { it.write(bytes) }
      val code = conn.responseCode
      try {
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        stream?.use { it.readBytes() }
      } catch (_: Exception) {
        // Best-effort drain so Android HttpURLConnection can cleanly release/reuse the socket.
      }
      code
    } finally {
      conn?.disconnect()
    }
  }

  private fun localIsoDate(epochMs: Long): String {
    val ts = if (epochMs > 0L) epochMs else System.currentTimeMillis()
    return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(ts))
  }

  private fun canPostNotifications(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  private fun ensureDebitChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    if (nm.getNotificationChannel(DEBIT_CHANNEL_ID) != null) return
    val channel = NotificationChannel(
      DEBIT_CHANNEL_ID,
      "Bank & UPI alerts",
      NotificationManager.IMPORTANCE_HIGH
    ).apply {
      description = "Quiet confirmations when a payment or deposit is logged for you."
      enableLights(true)
      lightColor = ACCENT_PLUM
      enableVibration(true)
      val soundRes = context.resources.getIdentifier("custom_chime", "raw", context.packageName)
      if (soundRes != 0) {
        val soundUri = Uri.parse("android.resource://${context.packageName}/$soundRes")
        val attrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        setSound(soundUri, attrs)
      }
    }
    nm.createNotificationChannel(channel)
  }

  private fun resolveIcon(context: Context): Int {
    val resId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (resId != 0) resId else android.R.drawable.stat_sys_download_done
  }

  private fun formatAmount(amount: Double?, currency: String): String {
    val safe = amount ?: 0.0
    val code = currency.uppercase(Locale.ROOT)
    val sym = when (code) {
      "USD" -> "$"
      "EUR" -> "€"
      "GBP" -> "£"
      else -> "₹"
    }
    val locale = when (code) {
      "INR" -> Locale("en", "IN")
      "EUR" -> Locale.GERMANY
      "GBP" -> Locale.UK
      else -> Locale.US
    }
    val nf = NumberFormat.getNumberInstance(locale).apply {
      minimumFractionDigits = if (safe % 1.0 != 0.0) 2 else 0
      maximumFractionDigits = 2
    }
    return "$sym${nf.format(safe)}"
  }

  private fun notifyRecorded(
    context: Context,
    parsed: DebitMessageParser.Parsed,
    isCredit: Boolean,
    description: String
  ) {
    if (!canPostNotifications(context)) return
    ensureDebitChannel(context)
    val amt = formatAmount(parsed.amount, parsed.currency)
    val merchant = parsed.merchant?.trim().orEmpty()
    val tail = parsed.accountTail?.trim().orEmpty()
    val title = when {
      isCredit && merchant.isNotEmpty() -> "Received $amt from $merchant"
      isCredit -> "Received $amt"
      merchant.isNotEmpty() -> "$amt at $merchant"
      else -> "Spent $amt"
    }
    val subText = if (isCredit) "Income logged" else "Expense logged"
    val body = buildString {
      if (merchant.isEmpty() && description.isNotBlank()) {
        append(description)
      } else {
        append(if (isCredit) "Added to your income" else "Saved to your spending")
      }
      if (tail.isNotEmpty()) {
        append(" · ending ")
        append(tail)
      }
      append(". Tap to review or edit.")
    }
    postNotification(context, title, body, subText)
  }

  private fun notifyBatchSummary(context: Context, expenses: Int, incomes: Int) {
    val total = expenses + incomes
    if (total <= 0 || !canPostNotifications(context)) return
    ensureDebitChannel(context)
    val parts = buildList {
      if (expenses > 0) add("$expenses ${if (expenses == 1) "expense" else "expenses"}")
      if (incomes > 0) add("$incomes ${if (incomes == 1) "income" else "incomes"}")
    }
    postNotification(
      context,
      "Caught up on $total ${if (total == 1) "entry" else "entries"}",
      "Added ${parts.joinToString(" and ")} from your recent bank alerts.",
      "Background sync"
    )
  }

  private fun postNotification(context: Context, title: String, body: String, subText: String? = null) {
    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val pi = launchIntent?.let {
      PendingIntent.getActivity(
        context,
        521,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }
    val soundEnabled = CaptureSessionStore.isSoundEnabled(context)
    val builder = NotificationCompat.Builder(context, DEBIT_CHANNEL_ID)
      .setSmallIcon(resolveIcon(context))
      .setColor(CaptureSessionStore.getThemeAccentColor(context))
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setShowWhen(true)
      .setWhen(System.currentTimeMillis())
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setAutoCancel(true)
      .setSilent(!soundEnabled)
    if (!subText.isNullOrBlank()) builder.setSubText(subText)
    if (pi != null) builder.setContentIntent(pi)

    val id = synchronized(this) {
      notifIdSeq = if (notifIdSeq >= 52199) 52100 else notifIdSeq + 1
      notifIdSeq
    }
    try {
      NotificationManagerCompat.from(context).notify(id, builder.build())
    } catch (_: SecurityException) {
      // Ignore if permission revoked concurrently.
    }
  }
}
