package expo.modules.notificationcapture

import java.util.Locale
import java.util.regex.Pattern
import kotlin.math.abs

/**
 * Native Kotlin port of mobile/services/debitParser.ts so Android background receivers
 * (SmsReceiver, TransactionListenerService) can parse and record transactions even while
 * the React Native app is completely closed.
 */
object DebitMessageParser {
  data class Parsed(
    val rawText: String,
    val isFinancial: Boolean,
    val direction: String, // "DEBIT" | "CREDIT" | "UNKNOWN"
    val amount: Double?,
    val currency: String,
    val merchant: String?,
    val accountTail: String?,
    val referenceNumber: String?
  )

  private val DEBIT_REGEX = Pattern.compile(
    "\\b(debited|spent|paid|payment(?!\\s+(?:due|request|received|credited|deposited|refunded))|withdrawn|charged|purchase|txn of|sent|deducted|transferred(?!\\s+(?:to|into|in)\\s+your\\b)|autopay|auto-?debit(?:ed)?|dr)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val STRONG_DEBIT_REGEX = Pattern.compile(
    "\\b(debited|spent|paid|withdrawn|charged|purchase|txn of|sent|deducted|transferred(?!\\s+(?:to|into|in)\\s+your\\b)|autopay|auto-?debit(?:ed)?|dr)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val CREDIT_REGEX = Pattern.compile(
    "\\b(credited|received|refunded|deposited|reversal|cashback|transferred\\s+(?:to|into|in)\\s+your\\b|cr)\\b",
    Pattern.CASE_INSENSITIVE
  )

  private val AMOUNT_PREFIX_REGEX = Pattern.compile(
    "(?:Rs\\.?|INR|USD|EUR|GBP|[₹$€£])\\s*(\\d+(?:,\\d+)*(?:\\.\\d{1,2})?)",
    Pattern.CASE_INSENSITIVE
  )
  private val AMOUNT_SUFFIX_REGEX = Pattern.compile(
    "\\b(\\d+(?:,\\d+)*(?:\\.\\d{1,2})?)\\s+(?:Rs\\.?|INR|USD|EUR|GBP)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val FALLBACK_AMOUNT_REGEX = Pattern.compile(
    "\\b(?:amount|amt|for|of)\\b(?:\\s*[:=]|\\s+is)?(?:\\s+(?:Rs\\.?|INR|[₹$]))?\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val BARE_NUMBER_REGEX = Pattern.compile("\\b\\d[\\d,]*(?:\\.\\d{1,2})?\\b")

  private val BALANCE_CONTEXT_REGEX = Pattern.compile(
    "\\b(avl|avbl|available|bal|balance|limit)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val NUMBER_EXCLUSION_CONTEXT_REGEX = Pattern.compile(
    "\\b(ending|a/c|acct|account|card|no\\.|ref|utr|rrn|txn|id|reference|on|dated|xx)\\s*$",
    Pattern.CASE_INSENSITIVE
  )

  private val NON_FINANCIAL_EXCLUSION_REGEX = Pattern.compile(
    "\\b(declined|failed|unsuccessful|rejected|cancelled|reversed|could\\s+not\\s+be\\s+processed|not\\s+processed|bill\\s+due|is\\s+due|due\\s+date|payment\\s+due|requested\\s+(?:money|payment|rs|inr|\\$)|payment\\s+request|mandate\\s+created|scheduled\\s+for|has\\s+requested\\s+you\\s+to\\s+pay|pay\\s+before|minimum\\s+amount\\s+due|pre-?approved|apply\\s+now|avail\\s+loan|congratulations|win\\s+(?:cash|rewards?)|special\\s+offer|cashback\\s+offer)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val OTP_EXCLUSION_REGEX = Pattern.compile(
    "\\b(otp|one[\\s-]?time[\\s-]?password|verification[\\s-]?code|security[\\s-]?code|auth[\\s-]?code|secret[\\s-]?code)\\b",
    Pattern.CASE_INSENSITIVE
  )
  private val EXECUTED_MOVEMENT_REGEX = Pattern.compile(
    "\\b(debited|credited|spent|paid|withdrawn|received|sent|transferred|autopay|successful|completed|deducted)\\b",
    Pattern.CASE_INSENSITIVE
  )

  private const val MERCHANT_SEGMENT = "(?:[A-Za-z0-9&'*_-]|\\.(?=[A-Za-z0-9&'-]))+"
  private const val MERCHANT_NAME = "$MERCHANT_SEGMENT(?:\\s+$MERCHANT_SEGMENT){0,4}?"
  private const val MERCHANT_STOP =
    "(?:\\s+(?:on|using|via|with|ref|utr|rrn|bal|avbl|avl|dated|through|thru|card|a/c|ac|acct|account|ending|from|successfully|successful|processed|completed|not\\s+you|if\\s+not|call|to\\s+dispute|sms|block)\\b|\\s+(?:Rs\\.?|INR|USD|EUR|GBP|Amt|Amount)\\b|\\s*[₹$€£]|[.,;|]|$)"

  private val MERCHANT_PATTERNS = listOf(
    Pattern.compile("\\bUPI/(?:DR|CR|P2M|P2A|PAY|REF|INT)/[^/\\s;]+/([A-Za-z][A-Za-z0-9 .&'*-]{1,40}?)(?:/|[.,;|]|\\s+(?:on|ref|utr|rrn|bal|avl|avbl)\\b|$)", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\bUPI-([A-Za-z][A-Za-z0-9 .&'*-]{1,36}?)(?:-[A-Za-z0-9._-]+@|[.,;|]|\\s+(?:on|ref|utr|rrn|bal|avl|avbl)\\b|$)", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\b(?:info|merchant|payee|remarks)\\s*[:=-]\\s*($MERCHANT_NAME)$MERCHANT_STOP", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\b(?:paid\\s+to|transferred\\s+to|trf\\s+to|sent\\s+to)\\s+(?:vpa\\s+)?($MERCHANT_NAME)$MERCHANT_STOP", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\bvpa\\s+([a-zA-Z0-9.\\-_]+@[a-zA-Z0-9]+)", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\b(?:at|to|towards|for)\\s+(?:vpa\\s+)?($MERCHANT_NAME)$MERCHANT_STOP", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\b([a-zA-Z][a-zA-Z0-9.\\-_]{1,30}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|icici|hdfcbank|sbi|upi|apl|fbl|jupiteraxis|sliceaxis))\\b", Pattern.CASE_INSENSITIVE)
  )

  private val JUNK_MERCHANT_REGEX = Pattern.compile(
    "^(?:your|my|me|you|self|account|a/c|ac|acct|bank|branch|card|credit\\s+card|debit\\s+card|savings\\s+account|current\\s+account|bank\\s+account|vpa|upi|neft|imps|rtgs|info|remarks|payment|txn|transaction|order|transfer|debit|credit|balance|avl|avbl|amt|amount|dispute|block|report|sms|alert|otp|successfully|successful|unknown|merchant|payee)$",
    Pattern.CASE_INSENSITIVE
  )
  private val ACCOUNT_OR_AMOUNT_MERCHANT_REGEX = Pattern.compile(
    "(?:\\b(?:a/c|acct|account|card|ending|xx+|x{2,}|\\*{2,}|rs\\.?|inr|usd|eur|gbp|amt|amount|bal|avbl|avl|utr|rrn|ref)\\b|[₹$€£])",
    Pattern.CASE_INSENSITIVE
  )
  private val ALPHA_2_REGEX = Pattern.compile("[a-zA-Z]{2,}")
  private val DIGITS_ONLY_REGEX = Pattern.compile("^[\\d\\s,.*-]+$")

  private val ACCOUNT_PATTERNS = listOf(
    Pattern.compile("(?:ending(?:\\s+with|\\s+in)?|ending)\\s*(?:xx*|[*]+)?([0-9]{3,4})\\b", Pattern.CASE_INSENSITIVE),
    Pattern.compile("(?:a/c|acct|account|card|no\\.)\\s*(?:xx*|[*]+|ending(?:\\s+with|\\s+in)?\\s*)?([0-9]{3,4})\\b", Pattern.CASE_INSENSITIVE),
    Pattern.compile("\\b(?:xx*|[*]+)([0-9]{3,4})\\b", Pattern.CASE_INSENSITIVE)
  )
  private val REF_REGEX = Pattern.compile(
    "(?:ref|utr|rrn|txn|id|reference)\\b(?:\\s*[:=]|\\s+(?:no\\.?|id))?\\s*([A-Za-z0-9]{6,22})",
    Pattern.CASE_INSENSITIVE
  )

  fun parse(text: String?): Parsed {
    val empty = Parsed(text.orEmpty(), false, "UNKNOWN", null, "INR", null, null, null)
    if (text.isNullOrBlank()) return empty
    val clean = text.trim()

    if (NON_FINANCIAL_EXCLUSION_REGEX.matcher(clean).find()) return empty
    if (OTP_EXCLUSION_REGEX.matcher(clean).find() && !EXECUTED_MOVEMENT_REGEX.matcher(clean).find()) {
      return empty
    }

    val debitM = DEBIT_REGEX.matcher(clean)
    val isDebit = debitM.find()
    val debitIdx = if (isDebit) debitM.start() else -1

    val creditM = CREDIT_REGEX.matcher(clean)
    val isCredit = creditM.find()
    val creditIdx = if (isCredit) creditM.start() else -1

    val strongDebitM = STRONG_DEBIT_REGEX.matcher(clean)
    val hasStrongDebit = strongDebitM.find()
    val strongDebitIdx = if (hasStrongDebit) strongDebitM.start() else -1

    val direction = when {
      isDebit && !isCredit -> "DEBIT"
      isCredit && !isDebit -> "CREDIT"
      isDebit && isCredit -> {
        if (!hasStrongDebit) "CREDIT"
        else if (strongDebitIdx < creditIdx) "DEBIT"
        else "CREDIT"
      }
      else -> "UNKNOWN"
    }
    val keywordIdx = when (direction) {
      "DEBIT" -> if (hasStrongDebit) strongDebitIdx else debitIdx
      "CREDIT" -> creditIdx
      else -> -1
    }

    fun isBalanceContext(idx: Int): Boolean {
      val start = (idx - 28).coerceAtLeast(0)
      return BALANCE_CONTEXT_REGEX.matcher(clean.substring(start, idx)).find()
    }

    data class Hit(val start: Int, val rawNum: String)
    val tagged = ArrayList<Hit>()
    AMOUNT_PREFIX_REGEX.matcher(clean).also { m ->
      while (m.find()) {
        val g = m.group(1)
        if (!g.isNullOrBlank()) tagged.add(Hit(m.start(), g))
      }
    }
    AMOUNT_SUFFIX_REGEX.matcher(clean).also { m ->
      while (m.find()) {
        val g = m.group(1)
        if (!g.isNullOrBlank()) tagged.add(Hit(m.start(), g))
      }
    }
    tagged.sortBy { it.start }

    var amount: Double? = null
    val chosen: Hit? = if (keywordIdx >= 0) {
      tagged.filter { !isBalanceContext(it.start) }.minByOrNull { abs(it.start - keywordIdx) }
    } else {
      tagged.firstOrNull()
    }

    if (chosen != null) {
      val v = chosen.rawNum.replace(",", "").toDoubleOrNull()
      if (v != null && v > 0.0 && v.isFinite()) amount = v
    } else if (keywordIdx >= 0) {
      val bare = ArrayList<Hit>()
      BARE_NUMBER_REGEX.matcher(clean).also { m ->
        while (m.find()) {
          val idx = m.start()
          val before = clean.substring((idx - 15).coerceAtLeast(0), idx)
          if (!NUMBER_EXCLUSION_CONTEXT_REGEX.matcher(before).find() && !isBalanceContext(idx)) {
            bare.add(Hit(idx, m.group(0).orEmpty()))
          }
        }
      }
      val nearest = bare.minByOrNull { abs(it.start - keywordIdx) }
      val v = nearest?.rawNum?.replace(",", "")?.toDoubleOrNull()
      if (v != null && v > 0.0 && v.isFinite()) amount = v
    }

    if (amount == null) {
      val fm = FALLBACK_AMOUNT_REGEX.matcher(clean)
      if (fm.find()) {
        val v = fm.group(1)?.replace(",", "")?.toDoubleOrNull()
        if (v != null && v > 0.0 && v.isFinite()) amount = v
      }
    }

    val currency = when {
      Pattern.compile("(\\$|USD)", Pattern.CASE_INSENSITIVE).matcher(clean).find() -> "USD"
      Pattern.compile("(€|EUR)", Pattern.CASE_INSENSITIVE).matcher(clean).find() -> "EUR"
      Pattern.compile("(£|GBP)", Pattern.CASE_INSENSITIVE).matcher(clean).find() -> "GBP"
      else -> "INR"
    }

    var merchant: String? = null
    for (p in MERCHANT_PATTERNS) {
      val m = p.matcher(clean)
      while (m.find()) {
        val rawCandidate = m.group(1) ?: continue
        val cleaned = normalizeMerchantCandidate(rawCandidate)
        if (cleaned != null) {
          merchant = cleaned
          break
        }
      }
      if (merchant != null) break
    }

    var accountTail: String? = null
    for (p in ACCOUNT_PATTERNS) {
      val m = p.matcher(clean)
      if (m.find()) {
        accountTail = m.group(1)
        break
      }
    }

    val refM = REF_REGEX.matcher(clean)
    val ref = if (refM.find()) refM.group(1) else null

    val isFinancial = amount != null && amount > 0.0 && amount <= 10_000_000.0 &&
      (direction == "DEBIT" || direction == "CREDIT")
    return Parsed(clean, isFinancial, direction, amount, currency, merchant, accountTail, ref)
  }

  fun buildDescription(parsed: Parsed, fallbackCategoryName: String?, isCredit: Boolean): String {
    val merchant = parsed.merchant?.trim().orEmpty()
    if (merchant.isNotEmpty()) {
      return if (isCredit) "Credit from $merchant" else merchant
    }
    val cat = fallbackCategoryName?.trim().orEmpty()
    if (cat.isNotEmpty()) return cat
    return if (isCredit) "Bank Credit" else "Bank Debit"
  }

  fun fingerprint(direction: String?, amount: Double?): String {
    if (direction.isNullOrBlank() || amount == null || !amount.isFinite() || amount <= 0.0) return ""
    val normalized = if (amount % 1.0 == 0.0) amount.toLong().toString() else amount.toString()
    return "$direction|$normalized"
  }

  private fun normalizeMerchantCandidate(raw: String): String? {
    var candidate = raw.trim()
    if (candidate.isEmpty()) return null

    if (candidate.contains("@")) {
      val local = candidate.substringBefore("@")
      val cleanedLocal = local
        .replace(Regex("[._-]+"), " ")
        .replace(Regex("\\b(upi|paytmqr\\d*|qr\\d*|merchant)\\b", RegexOption.IGNORE_CASE), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
      if (cleanedLocal.isEmpty() || !ALPHA_2_REGEX.matcher(cleanedLocal).find()) return null
      if (cleanedLocal.replace(" ", "").all { it.isDigit() }) return null
      candidate = cleanedLocal.split(" ").joinToString(" ") { w ->
        if (w.isEmpty()) "" else w[0].uppercase(Locale.ROOT) + w.substring(1).lowercase(Locale.ROOT)
      }
    }

    if (candidate.contains("*")) {
      val first = candidate.split("*").map { it.trim() }.firstOrNull { it.isNotEmpty() }
      if (!first.isNullOrEmpty() && first.length >= 2) candidate = first
    }

    candidate = candidate
      .replaceFirst(Regex("^(?:the|a|an|your|my|to|at|for|from|via|by)\\s+", RegexOption.IGNORE_CASE), "")
      .replace(Regex("\\b(?:successfully|successful|(?:with|using)(?:\\s+cred)?)\\b", RegexOption.IGNORE_CASE), "")
      .trim()
      .trimEnd(' ', '.', ',', ';', ':', '|', '/', '-')
      .trimStart(' ', '.', ',', ';', ':', '|', '/', '-')
      .trim()

    if (candidate.length < 2) return null
    if (!ALPHA_2_REGEX.matcher(candidate).find()) return null
    if (DIGITS_ONLY_REGEX.matcher(candidate).matches()) return null
    if (JUNK_MERCHANT_REGEX.matcher(candidate).matches()) return null
    if (ACCOUNT_OR_AMOUNT_MERCHANT_REGEX.matcher(candidate).find()) return null

    return candidate
  }
}
