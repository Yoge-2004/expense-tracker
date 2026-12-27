/**
 * @file debitMerchantExtractor.ts
 * @description Merchant/payee pattern matching and normalization for bank SMS and UPI alerts.
 */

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
  new RegExp(`\\b(?:info|merchant|payee|remarks)\\s*[:=-]\\s*(${MERCHANT_NAME})${MERCHANT_STOP}`, 'i'),
  // Explicit transfer / payment phrases (checked before single prepositions)
  new RegExp(`\\b(?:paid\\s+to|transferred\\s+to|trf\\s+to|sent\\s+to)\\s+(?:vpa\\s+)?(${MERCHANT_NAME})${MERCHANT_STOP}`, 'i'),
  // VPA address (e.g. "VPA swiggy@icici")
  /\bvpa\s+([a-zA-Z0-9.\-_]+@[a-zA-Z0-9]+)/i,
  // Preposition patterns with word boundary so "into" / "auto" never falsely match
  new RegExp(`\\b(?:at|to|towards|for)\\s+(?:vpa\\s+)?(${MERCHANT_NAME})${MERCHANT_STOP}`, 'i'),
  // Standalone merchant VPA when no keyword precedes it
  /\b([a-zA-Z][a-zA-Z0-9.\-_]{1,30}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|icici|hdfcbank|sbi|upi|apl|fbl|jupiteraxis|sliceaxis))\b/i,
];

const JUNK_MERCHANT_REGEX =
  /^(?:your|my|me|you|self|account|a\/c|ac|acct|bank|branch|card|credit\s+card|debit\s+card|savings\s+account|current\s+account|bank\s+account|vpa|upi|neft|imps|rtgs|info|remarks|payment|txn|transaction|order|transfer|debit|credit|balance|avl|avbl|amt|amount|dispute|block|report|sms|alert|otp|successfully|successful|unknown|merchant|payee)$/i;

const ACCOUNT_OR_AMOUNT_MERCHANT_REGEX =
  /(?:\b(?:a\/c|acct|account|card|ending|xx+|x{2,}|\*{2,}|rs\.?|inr|usd|eur|gbp|amt|amount|bal|avbl|avl|utr|rrn|ref)\b|[₹$€£])/i;

export function normalizeMerchantCandidate(raw: string): string | null {
  let candidate = raw.trim();
  if (!candidate) return null;

  // Turn VPA addresses into readable names (e.g. "swiggy.pay@okicici" -> "Swiggy Pay")
  // and reject numeric-only phone VPAs (e.g. "9876543210@ybl").
  if (candidate.includes('@')) {
    const local = candidate.split('@')[0] || '';
    const cleanedLocal = local
      .replace(/[._-]+/g, ' ')
      .replace(/\b(upi|paytmqr\d*|qr\d*|merchant)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanedLocal || !/[a-zA-Z]{2,}/.test(cleanedLocal) || /^\d+$/.test(cleanedLocal.replace(/\s+/g, ''))) {
      return null;
    }
    candidate = cleanedLocal
      .split(' ')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
      .join(' ');
  }

  // Strip processor suffixes such as "SWIGGY*ORDER88" -> "SWIGGY"
  if (candidate.includes('*')) {
    const parts = candidate.split('*').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0 && parts[0].length >= 2) {
      candidate = parts[0];
    }
  }

  candidate = candidate.replace(/^(?:the|a|an|your|my|to|at|for|from|via|by)\s+/i, '');
  candidate = candidate.replace(/\b(?:successfully|successful|(?:with|using)(?:\s+cred)?)\b/gi, '').trim();
  let start = 0;
  let end = candidate.length;
  const trimSet = ' \t\r\n.,;:|/-';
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

export function extractMerchant(cleanText: string): string | null {
  for (const pattern of MERCHANT_PATTERNS) {
    const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
    const globalRe = new RegExp(pattern.source, flags);
    for (const m of cleanText.matchAll(globalRe)) {
      if (!m[1]) continue;
      const candidate = normalizeMerchantCandidate(m[1]);
      if (candidate) {
        return candidate;
      }
    }
  }
  return null;
}
