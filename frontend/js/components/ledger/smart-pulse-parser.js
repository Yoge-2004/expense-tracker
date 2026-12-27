/**
 * @module components/smart-pulse-parser
 * @description Pure natural-language expense parser (<1ms, zero network latency)
 * extracted from smart-pulse.js (SOLID SRP).
 * @exports parseNaturalExpense
 */

const NL_CAT_RULES = [
  { rx: /\b(swiggy|zomato|uber\s*eats|food|lunch|dinner|breakfast|coffee|cafe|starbucks|pizza|burger|restaurant|grocery|groceries|blinkit|zepto|bigbasket)\b/i, cat: "FOOD" },
  { rx: /\b(uber|ola|rapido|metro|train|bus|fuel|petrol|diesel|flight|indigo|airline|taxi|auto|parking|toll)\b/i, cat: "TRANSPORT" },
  { rx: /\b(rent|mortgage|maintenance|electricity|water|gas|broadband|wifi|jio|airtel|internet|bill|recharge)\b/i, cat: "HOUSING" },
  { rx: /\b(amazon|flipkart|myntra|shopping|clothes|shoes|electronics|apple|mall)\b/i, cat: "SHOPPING" },
  { rx: /\b(netflix|spotify|movie|cinema|pvr|inox|game|youtube|hotstar|prime)\b/i, cat: "ENTERTAINMENT" },
  { rx: /\b(hospital|doctor|pharmacy|medicine|apollo|clinic|gym|health|dental)\b/i, cat: "HEALTH" },
  { rx: /\b(hotel|trip|travel|vacation|booking|airbnb|makemytrip)\b/i, cat: "TRAVEL" }
];

const NL_PAY_RULES = [
  { rx: /\b(upi|gpay|phonepe|paytm|bhim)\b/i, method: "UPI" },
  { rx: /\b(card|credit|debit|visa|mastercard|rupay|amex)\b/i, method: "CARD" },
  { rx: /\b(cash|cod)\b/i, method: "CASH" },
  { rx: /\b(neft|imps|rtgs|bank|transfer|netbanking)\b/i, method: "BANK_TRANSFER" }
];

function findFirstAmountSpan(text) {
  const len = text.length;
  let cursor = 0;
  while (cursor < len) {
    let i = cursor;
    while (i < len && !(text[i] >= "0" && text[i] <= "9")) i++;
    if (i >= len) return null;
    let end = i;
    while (end < len && ((text[end] >= "0" && text[end] <= "9") || text[end] === ",")) end++;
    if (end < len && text[end] === ".") {
      let decEnd = end + 1;
      let decDigits = 0;
      while (decEnd < len && decDigits < 2 && text[decEnd] >= "0" && text[decEnd] <= "9") {
        decEnd++;
        decDigits++;
      }
      if (decDigits > 0) end = decEnd;
    }
    const trailing = text.slice(end);
    if (/^\s+days?\s+ago\b/i.test(trailing)) {
      cursor = end;
      continue;
    }
    const numStr = text.slice(i, end);
    let start = i;
    while (start > 0 && /\s/.test(text[start - 1])) start--;
    const before = text.slice(0, start).toLowerCase();
    const prefixes = ["rs.", "rs", "inr", "usd", "₹", "$", "€", "£"];
    for (const p of prefixes) {
      if (before.endsWith(p)) {
        start -= p.length;
        break;
      }
    }
    return { start, end, numStr };
  }
  return null;
}

function findDaysAgo(text) {
  const lower = text.toLowerCase();
  let from = 0;
  while (from < lower.length) {
    const agoIdx = lower.indexOf("ago", from);
    if (agoIdx < 0) return null;
    let p = agoIdx;
    while (p > 0 && /\s/.test(lower[p - 1])) p--;
    if (p >= 4 && lower.slice(p - 4, p) === "days") p -= 4;
    else if (p >= 3 && lower.slice(p - 3, p) === "day") p -= 3;
    else { from = agoIdx + 3; continue; }
    while (p > 0 && /\s/.test(lower[p - 1])) p--;
    let digStart = p;
    while (digStart > 0 && lower[digStart - 1] >= "0" && lower[digStart - 1] <= "9") digStart--;
    if (digStart < p) return Number.parseInt(lower.slice(digStart, p), 10);
    from = agoIdx + 3;
  }
  return null;
}

/**
 * Parses a natural-language quick-entry string (for example, "Swiggy 640 yesterday via UPI")
 * into a structured expense draft matched against available categories.
 *
 * @param {string} raw - Free-form user input containing description, amount, and optional category/date.
 * @param {Array<{id?: number|string, name?: string}>} [categories=[]] - Available expense categories for matching.
 * @returns {object|null} Parsed draft payload or null when no positive amount is present.
 */
export function parseNaturalExpense(raw, categories = []) {
  const text = String(raw || "").trim();
  if (!text) return null;

  const amtSpan = findFirstAmountSpan(text);
  const amount = amtSpan ? Number.parseFloat(amtSpan.numStr.replace(/,/g, "")) : 0;
  if (!(amount > 0)) return null;

  const now = new Date();
  let date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/\byesterday\b/i.test(text)) {
    date.setDate(date.getDate() - 1);
  } else {
    const daysAgo = findDaysAgo(text);
    if (daysAgo !== null) date.setDate(date.getDate() - daysAgo);
  }
  const isoDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  const recurring = /\b(recurring|monthly|every\s*month|subscription|auto-?pay)\b/i.test(text);
  const paymentMethod = NL_PAY_RULES.find(r => r.rx.test(text))?.method || "UPI";

  let matchedCatName = NL_CAT_RULES.find(r => r.rx.test(text))?.cat || "";
  let categoryId = null;
  if (matchedCatName && Array.isArray(categories)) {
    const found = categories.find(c => String(c.name || "").toUpperCase().includes(matchedCatName));
    if (found) {
      categoryId = found.id;
      matchedCatName = found.name;
    }
  }
  if (!categoryId && Array.isArray(categories) && categories.length) {
    const fallback = categories.find(c => /\b(other|misc|general)\b/i.test(String(c?.name || "")));
    if (fallback) {
      categoryId = fallback.id;
      matchedCatName = matchedCatName || fallback.name;
    }
  }

  const description = (text.slice(0, amtSpan.start) + " " + text.slice(amtSpan.end))
    .replace(/\b(via|by|using|on|for|yesterday|today|recurring|monthly|upi|gpay|phonepe|paytm|card|credit|debit|cash|bank\s*transfer)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim() || matchedCatName || "Quick Expense";

  return { amount, description, expenseDate: isoDate, paymentMethod, recurring, categoryId, categoryName: matchedCatName };
}
