/**
 * @file debitParser.ts
 * @description Robust parsing and normalization engine for financial debit/credit messages
 * (SMS, push notifications, bank alerts).
 * 
 * Supports standard formats from Indian (UPI, NEFT, IMPS, Cards) and global banking institutions:
 * - HDFC, SBI, ICICI, Axis, Kotak, PayTM, PhonePe, GooglePay, Citi, Chase, Amex, Standard Chartered.
 * - Extracts amount, currency, direction (DEBIT/CREDIT), merchant/beneficiary, account ref, and date.
 */

export interface ParsedTransaction {
  rawText: string;
  isFinancial: boolean;
  direction: "DEBIT" | "CREDIT" | "UNKNOWN";
  amount: number | null;
  currency: string;
  merchant: string | null;
  accountTail: string | null;
  referenceNumber: string | null;
  timestamp: number;
}

// Regex patterns for debit and credit keywords
const DEBIT_REGEX =
  /\b(debited|spent|paid|payment(?!\s+(?:due|request|received|credited|deposited|refunded))|withdrawn|charged|purchase|txn of|sent|deducted|transferred(?!\s+(?:to|into|in)\s+your\b)|autopay|auto-?debit(?:ed)?|dr)\b/i;
const STRONG_DEBIT_REGEX =
  /\b(debited|spent|paid|withdrawn|charged|purchase|txn of|sent|deducted|transferred(?!\s+(?:to|into|in)\s+your\b)|autopay|auto-?debit(?:ed)?|dr)\b/i;
const CREDIT_REGEX =
  /\b(credited|received|refunded|deposited|reversal|cashback|transferred\s+(?:to|into|in)\s+your\b|cr)\b/i;

// Regex patterns for currency and amounts (e.g. INR 500, USD 18.50, Rs. 1,200.50, ₹450, $15.99)
// Global flag: a message can contain more than one currency-tagged number
// (the transaction amount AND the account balance), so every occurrence
// needs to be considered rather than just the first.
const AMOUNT_PREFIX_REGEX = /(?:Rs\.?|INR|USD|EUR|GBP|[₹$€£])\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)/gi;
const AMOUNT_SUFFIX_REGEX = /\b(\d+(?:,\d+)*(?:\.\d{1,2})?)\s+(?:Rs\.?|INR|USD|EUR|GBP)\b/gi;

// Secondary fallback amount matcher if currency symbol is separate
const FALLBACK_AMOUNT_REGEX = /\b(?:amount|amt|for|of)\b(?:\s*[:=]|\s+is)?(?:\s+(?:Rs\.?|INR|[₹$]))?\s*(\d[\d,]*(?:\.\d{1,2})?)\b/i;

// Last-resort anchor: a bare number (no currency token attached) near the
// debit/credit keyword — for messages that state the amount before any
// currency word appears at all (e.g. "500 debited from your account...").
const BARE_NUMBER_REGEX = /\b\d[\d,]*(?:\.\d{1,2})?\b/g;

// A number preceded by these words is an account balance, not the
// transaction amount, and should be skipped.
const BALANCE_CONTEXT_REGEX = /\b(avl|avbl|available|bal|balance|limit)\b/i;

// A bare number preceded by these words is an account/card/reference digit
// or a date component, not an amount.
const NUMBER_EXCLUSION_CONTEXT_REGEX =
  /\b(ending|a\/c|acct|account|card|no\.|ref|utr|rrn|txn|id|reference|on|dated|xx)\s*$/i;

// Regex for merchant/vendor identification
const MERCHANT_TOKEN = "(?:[A-Za-z0-9&'*_-]|\\.(?=[A-Za-z0-9&'-]))+";
const MERCHANT_NAME = `${MERCHANT_TOKEN}(?:\\s+${MERCHANT_TOKEN}){0,4}?`;
const MERCHANT_STOP =
  "(?:\\s+(?:on|using|via|with|ref|utr|rrn|bal|avbl|avl|dated|through|thru|card|a\\/c|ac|acct|account|ending|from|successfully|successful|processed|completed|not\\s+you|if\\s+not|call|to\\s+dispute|sms|block)\\b|\\s+(?:Rs\\.?|INR|USD|EUR|GBP|Amt|Amount)\\b|\\s*[₹$€£]|[.,;|]|$)";
const MERCHANT_PATTERNS = [
  // Structured Indian UPI narration: "UPI/DR/123456/SWIGGY/YESB/..." or "Info: UPI/P2M/123/ZOMATO"
  /\bUPI\/(?:DR|CR|P2M|P2A|PAY|REF|INT)\/[^/\s;]+\/([A-Za-z][A-Za-z0-9 .&'*-]{1,40}?)(?:\/|[.,;|]|\s+(?:on|ref|utr|rrn|bal|avl|avbl)\b|$)/i,
  // UPI hyphenated narration: "UPI-SWIGGY-swiggy@icici"
  /\bUPI-([A-Za-z][A-Za-z0-9 .&'*-]{1,36}?)(?:-[A-Za-z0-9._-]+@|[.,;|]|\s+(?:on|ref|utr|rrn|bal|avl|avbl)\b|$)/i,
  // Explicit info/remarks/merchant/payee labels
  new RegExp(`\\b(?:info|merchant|payee|remarks)\\s*[:=-]\\s*(${MERCHANT_NAME})${MERCHANT_STOP}`, "i"),
  // Explicit transfer / payment phrases (checked before single prepositions)
  new RegExp(`\\b(?:paid\\s+to|transferred\\s+to|trf\\s+to|sent\\s+to)\\s+(?:vpa\\s+)?(${MERCHANT_NAME})${MERCHANT_STOP}`, "i"),
  // VPA address (e.g. "VPA swiggy@icici")
  /\bvpa\s+([a-zA-Z0-9.\-_]+@[a-zA-Z0-9]+)/i,
  // Preposition patterns with word boundary so "into" / "auto" never falsely match
  new RegExp(`\\b(?:at|to|towards|for)\\s+(?:vpa\\s+)?(${MERCHANT_NAME})${MERCHANT_STOP}`, "i"),
  // Standalone merchant VPA when no keyword precedes it
  /\b([a-zA-Z][a-zA-Z0-9.\-_]{1,30}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|icici|hdfcbank|sbi|upi|apl|fbl|jupiteraxis|sliceaxis))\b/i,
];

const JUNK_MERCHANT_REGEX =
  /^(?:your|my|me|you|self|account|a\/c|ac|acct|bank|branch|card|credit\s+card|debit\s+card|savings\s+account|current\s+account|bank\s+account|vpa|upi|neft|imps|rtgs|info|remarks|payment|txn|transaction|order|transfer|debit|credit|balance|avl|avbl|amt|amount|dispute|block|report|sms|alert|otp|successfully|successful|unknown|merchant|payee)$/i;

const ACCOUNT_OR_AMOUNT_MERCHANT_REGEX =
  /(?:\b(?:a\/c|acct|account|card|ending|xx+|x{2,}|\*{2,}|rs\.?|inr|usd|eur|gbp|amt|amount|bal|avbl|avl|utr|rrn|ref)\b|[₹$€£])/i;

function normalizeMerchantCandidate(raw: string): string | null {
  let candidate = raw.trim();
  if (!candidate) return null;

  // Turn VPA addresses into readable names (e.g. "swiggy.pay@okicici" -> "Swiggy Pay")
  // and reject numeric-only phone VPAs (e.g. "9876543210@ybl").
  if (candidate.includes("@")) {
    const local = candidate.split("@")[0] || "";
    const cleanedLocal = local.replace(/[._-]+/g, " ").replace(/\b(upi|paytmqr\d*|qr\d*|merchant)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (!cleanedLocal || !/[a-zA-Z]{2,}/.test(cleanedLocal) || /^\d+$/.test(cleanedLocal.replace(/\s+/g, ""))) {
      return null;
    }
    candidate = cleanedLocal
      .split(" ")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ""))
      .join(" ");
  }

  // Strip processor suffixes such as "SWIGGY*ORDER88" -> "SWIGGY"
  if (candidate.includes("*")) {
    const parts = candidate.split("*").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0 && parts[0].length >= 2) {
      candidate = parts[0];
    }
  }

  candidate = candidate.replace(/^(?:the|a|an|your|my|to|at|for|from|via|by)\s+/i, "");
  candidate = candidate.replace(/\b(?:successfully|successful|(?:with|using)(?:\s+cred)?)\b/gi, "").trim();
  let start = 0;
  let end = candidate.length;
  const trimSet = " \t\r\n.,;:|/-";
  while (start < end && trimSet.includes(candidate[start])) start++;
  while (end > start && trimSet.includes(candidate[end - 1])) end--;
  candidate = candidate.slice(start, end);

  if (candidate.length < 2) return null;
  if (!/[a-zA-Z]{2,}/.test(candidate)) return null;
  if (/^[\d\s,.*-]+$/.test(candidate)) return null;
  if (JUNK_MERCHANT_REGEX.test(candidate)) return null;
  if (ACCOUNT_OR_AMOUNT_MERCHANT_REGEX.test(candidate)) return null;

  return candidate;
}

// Regex for account / card last 3 or 4 digits
const ACCOUNT_PATTERNS = [
  /(?:ending(?:\s+with|\s+in)?|ending)\s*(?:xx*|[*]+)?([0-9]{3,4})\b/i,
  /(?:a\/c|acct|account|card|no\.)\s*(?:xx*|[*]+|ending(?:\s+with|\s+in)?\s*)?([0-9]{3,4})\b/i,
  /\b(?:xx*|[*]+)([0-9]{3,4})\b/i
];

// Regex for transaction reference or UTR
const REF_REGEX = /(?:ref|utr|rrn|txn|id|reference)\b(?:\s*[:=]|\s+(?:no\.?|id))?\s*([A-Za-z0-9]{6,22})/i;

// Rejection filters: non-executed events (declined transactions, bill reminders, payment requests, loan promos)
const NON_FINANCIAL_EXCLUSION_REGEX =
  /\b(declined|failed|unsuccessful|rejected|cancelled|reversed|could\s+not\s+be\s+processed|not\s+processed|bill\s+due|is\s+due|due\s+date|payment\s+due|requested\s+(?:money|payment|rs|inr|\$)|payment\s+request|mandate\s+created|scheduled\s+for|has\s+requested\s+you\s+to\s+pay|pay\s+before|minimum\s+amount\s+due|pre-?approved|apply\s+now|avail\s+loan|congratulations|win\s+(?:cash|rewards?)|special\s+offer|cashback\s+offer)\b/i;

// OTP/verification alerts are rejected unless an executed money-movement verb is also present
// (e.g. "Rs 500 debited ... Never share your OTP." is kept, whereas purchase OTPs are rejected).
const OTP_EXCLUSION_REGEX =
  /\b(otp|one[\s-]?time[\s-]?password|verification[\s-]?code|security[\s-]?code|auth[\s-]?code|secret[\s-]?code)\b/i;
const EXECUTED_MOVEMENT_REGEX =
  /\b(debited|credited|spent|paid|withdrawn|received|sent|transferred|autopay|successful|completed|deducted)\b/i;

/**
 * Parses financial notification or SMS text into a structured transaction event.
 */
export function parseFinancialMessage(text: string): ParsedTransaction {
  const result: ParsedTransaction = {
    rawText: text,
    isFinancial: false,
    direction: "UNKNOWN",
    amount: null,
    currency: "INR",
    merchant: null,
    accountTail: null,
    referenceNumber: null,
    timestamp: Date.now()
  };

  if (!text || typeof text !== "string") {
    return result;
  }

  const cleanText = text.trim();

  // Guard against non-financial, informational, OTP, or unexecuted alerts
  if (NON_FINANCIAL_EXCLUSION_REGEX.test(cleanText)) {
    return result;
  }
  if (OTP_EXCLUSION_REGEX.test(cleanText) && !EXECUTED_MOVEMENT_REGEX.test(cleanText)) {
    return result;
  }

  // 1. Determine direction
  const isDebit = DEBIT_REGEX.test(cleanText);
  const isCredit = CREDIT_REGEX.test(cleanText);

  if (isDebit && !isCredit) {
    result.direction = "DEBIT";
  } else if (isCredit && !isDebit) {
    result.direction = "CREDIT";
  } else if (isDebit && isCredit) {
    // If the only debit token is the ambiguous noun "payment" (e.g. "Payment of Rs 500 received from Rahul"),
    // the explicit credit verb takes precedence so incoming payments are never misclassified as expenses.
    if (!STRONG_DEBIT_REGEX.test(cleanText)) {
      result.direction = "CREDIT";
    } else {
      const debitIdx = cleanText.search(STRONG_DEBIT_REGEX);
      const creditIdx = cleanText.search(CREDIT_REGEX);
      result.direction = debitIdx < creditIdx ? "DEBIT" : "CREDIT";
    }
  }

  // 2. Extract Amount and Currency
  // A message often contains more than one currency-tagged number (the
  // transaction amount AND the running account balance). Prefer whichever
  // currency-tagged number is closest to the debit/credit keyword and isn't
  // immediately preceded by a balance-context word ("Avl Bal", "Balance").
  const keywordIndex =
    result.direction === "DEBIT" ? cleanText.search(DEBIT_REGEX)
      : result.direction === "CREDIT" ? cleanText.search(CREDIT_REGEX)
        : -1;

  const isBalanceContext = (idx: number) =>
    BALANCE_CONTEXT_REGEX.test(cleanText.slice(Math.max(0, idx - 28), idx));

  const taggedMatches = [
    ...cleanText.matchAll(AMOUNT_PREFIX_REGEX),
    ...cleanText.matchAll(AMOUNT_SUFFIX_REGEX),
  ].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  let chosen: RegExpMatchArray | null = null;

  if (keywordIndex >= 0) {
    const nonBalanceMatches = taggedMatches.filter((m) => !isBalanceContext(m.index ?? 0));
    if (nonBalanceMatches.length > 0) {
      nonBalanceMatches.sort(
        (a, b) => Math.abs((a.index ?? 0) - keywordIndex) - Math.abs((b.index ?? 0) - keywordIndex)
      );
      chosen = nonBalanceMatches[0];
    }
  } else if (taggedMatches.length > 0) {
    chosen = taggedMatches[0];
  }

  if (chosen) {
    const rawAmt = chosen[1] || chosen[2];
    if (rawAmt) {
      const parsedVal = Number.parseFloat(rawAmt.replace(/,/g, ""));
      if (!Number.isNaN(parsedVal) && parsedVal > 0) {
        result.amount = parsedVal;
      }
    }
  } else if (keywordIndex >= 0) {
    // No currency-tagged number survived — the amount may be stated before
    // any currency word appears (e.g. "500 debited..."). Fall back to the
    // bare number nearest the debit/credit keyword, skipping account/card/
    // reference/date digits and balance figures.
    const bareCandidates = [...cleanText.matchAll(BARE_NUMBER_REGEX)].filter((m) => {
      const idx = m.index ?? 0;
      const before = cleanText.slice(Math.max(0, idx - 15), idx);
      return !NUMBER_EXCLUSION_CONTEXT_REGEX.test(before) && !isBalanceContext(idx);
    });
    if (bareCandidates.length > 0) {
      bareCandidates.sort(
        (a, b) => Math.abs((a.index ?? 0) - keywordIndex) - Math.abs((b.index ?? 0) - keywordIndex)
      );
      const parsedVal = Number.parseFloat(bareCandidates[0][0].replace(/,/g, ""));
      if (!Number.isNaN(parsedVal) && parsedVal > 0) {
        result.amount = parsedVal;
      }
    }
  }

  if (result.amount === null) {
    const fallbackMatch = cleanText.match(FALLBACK_AMOUNT_REGEX);
    if (fallbackMatch && fallbackMatch[1]) {
      const parsedVal = Number.parseFloat(fallbackMatch[1].replace(/,/g, ""));
      if (!Number.isNaN(parsedVal) && parsedVal > 0) {
        result.amount = parsedVal;
      }
    }
  }

  // Detect currency if explicitly specified
  if (/(\$|USD)/i.test(cleanText)) {
    result.currency = "USD";
  } else if (/(€|EUR)/i.test(cleanText)) {
    result.currency = "EUR";
  } else if (/(£|GBP)/i.test(cleanText)) {
    result.currency = "GBP";
  } else {
    result.currency = "INR";
  }

  // 3. Extract Merchant (skipping account numbers, amounts, VPAs without names, and noise words)
  for (const pattern of MERCHANT_PATTERNS) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    const globalRe = new RegExp(pattern.source, flags);
    for (const m of cleanText.matchAll(globalRe)) {
      if (!m[1]) continue;
      const candidate = normalizeMerchantCandidate(m[1]);
      if (candidate) {
        result.merchant = candidate;
        break;
      }
    }
    if (result.merchant) break;
  }

  // 4. Extract Account Tail
  for (const pattern of ACCOUNT_PATTERNS) {
    const accMatch = cleanText.match(pattern);
    if (accMatch && accMatch[1]) {
      result.accountTail = accMatch[1];
      break;
    }
  }

  // 5. Extract Reference / UTR
  const refMatch = cleanText.match(REF_REGEX);
  if (refMatch && refMatch[1]) {
    result.referenceNumber = refMatch[1];
  }

  if (
    result.amount !== null &&
    Number.isFinite(result.amount) &&
    result.amount > 0 &&
    result.amount <= 10_000_000 &&
    (result.direction === "DEBIT" || result.direction === "CREDIT")
  ) {
    result.isFinancial = true;
  }

  return result;
}
