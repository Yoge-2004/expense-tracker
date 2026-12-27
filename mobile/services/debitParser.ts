/**
 * @file debitParser.ts
 * @description Robust parsing and normalization engine for financial debit/credit messages
 * (SMS, push notifications, bank alerts).
 *
 * Supports standard formats from Indian (UPI, NEFT, IMPS, Cards) and global banking institutions:
 * - HDFC, SBI, ICICI, Axis, Kotak, PayTM, PhonePe, GooglePay, Citi, Chase, Amex, Standard Chartered.
 * - Extracts amount, currency, direction (DEBIT/CREDIT), merchant/beneficiary, account ref, and date.
 */

import { extractMerchant } from "./debitMerchantExtractor";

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

const DEBIT_REGEX =
  /\b(debited|spent|paid|payment(?!\s+(?:due|request|received|credited|deposited|refunded))|withdrawn|charged|purchase|txn of|sent|deducted|transferred(?!\s+(?:to|into|in)\s+your\b)|autopay|auto-?debit(?:ed)?|dr)\b/i;
const STRONG_DEBIT_REGEX =
  /\b(debited|spent|paid|withdrawn|charged|purchase|txn of|sent|deducted|transferred(?!\s+(?:to|into|in)\s+your\b)|autopay|auto-?debit(?:ed)?|dr)\b/i;
const CREDIT_REGEX =
  /\b(credited|received|refunded|deposited|reversal|cashback|transferred\s+(?:to|into|in)\s+your\b|cr)\b/i;

const AMOUNT_PREFIX_REGEX = /(?:Rs\.?|INR|USD|EUR|GBP|[₹$€£])\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)/gi;
const AMOUNT_SUFFIX_REGEX = /\b(\d+(?:,\d+)*(?:\.\d{1,2})?)\s+(?:Rs\.?|INR|USD|EUR|GBP)\b/gi;
const FALLBACK_AMOUNT_REGEX = /\b(?:amount|amt|for|of)\b(?:\s*[:=]|\s+is)?(?:\s+(?:Rs\.?|INR|[₹$]))?\s*(\d[\d,]*(?:\.\d{1,2})?)\b/i;
const BARE_NUMBER_REGEX = /\b\d[\d,]*(?:\.\d{1,2})?\b/g;
const BALANCE_CONTEXT_REGEX = /\b(avl|avbl|available|bal|balance|limit)\b/i;
const NUMBER_EXCLUSION_CONTEXT_REGEX =
  /\b(ending|a\/c|acct|account|card|no\.|ref|utr|rrn|txn|id|reference|on|dated|xx)\s*$/i;

const ACCOUNT_PATTERNS = [
  /(?:ending(?:\s+with|\s+in)?|ending)\s*(?:xx*|[*]+)?([0-9]{3,4})\b/i,
  /(?:a\/c|acct|account|card|no\.)\s*(?:xx*|[*]+|ending(?:\s+with|\s+in)?\s*)?([0-9]{3,4})\b/i,
  /\b(?:xx*|[*]+)([0-9]{3,4})\b/i,
];

const REF_REGEX = /(?:ref|utr|rrn|txn|id|reference)\b(?:\s*[:=]|\s+(?:no\.?|id))?\s*([A-Za-z0-9]{6,22})/i;

const NON_FINANCIAL_EXCLUSION_REGEX =
  /\b(declined|failed|unsuccessful|rejected|cancelled|reversed|could\s+not\s+be\s+processed|not\s+processed|bill\s+due|is\s+due|due\s+date|payment\s+due|requested\s+(?:money|payment|rs|inr|\$)|payment\s+request|mandate\s+created|scheduled\s+for|has\s+requested\s+you\s+to\s+pay|pay\s+before|minimum\s+amount\s+due|pre-?approved|apply\s+now|avail\s+loan|congratulations|win\s+(?:cash|rewards?)|special\s+offer|cashback\s+offer)\b/i;

const OTP_EXCLUSION_REGEX =
  /\b(otp|one[\s-]?time[\s-]?password|verification[\s-]?code|security[\s-]?code|auth[\s-]?code|secret[\s-]?code)\b/i;
const EXECUTED_MOVEMENT_REGEX =
  /\b(debited|credited|spent|paid|withdrawn|received|sent|transferred|autopay|successful|completed|deducted)\b/i;

function resolveDirection(cleanText: string): "DEBIT" | "CREDIT" | "UNKNOWN" {
  const isDebit = DEBIT_REGEX.test(cleanText);
  const isCredit = CREDIT_REGEX.test(cleanText);
  if (isDebit && !isCredit) return "DEBIT";
  if (isCredit && !isDebit) return "CREDIT";
  if (isDebit && isCredit) {
    if (!STRONG_DEBIT_REGEX.test(cleanText)) return "CREDIT";
    const debitIdx = cleanText.search(STRONG_DEBIT_REGEX);
    const creditIdx = cleanText.search(CREDIT_REGEX);
    return debitIdx < creditIdx ? "DEBIT" : "CREDIT";
  }
  return "UNKNOWN";
}

function extractAmount(cleanText: string, direction: "DEBIT" | "CREDIT" | "UNKNOWN"): number | null {
  const keywordIndex =
    direction === "DEBIT" ? cleanText.search(DEBIT_REGEX)
      : direction === "CREDIT" ? cleanText.search(CREDIT_REGEX)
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

  let amount: number | null = null;
  if (chosen) {
    const rawAmt = chosen[1] || chosen[2];
    if (rawAmt) {
      const parsedVal = Number.parseFloat(rawAmt.replace(/,/g, ""));
      if (!Number.isNaN(parsedVal) && parsedVal > 0) amount = parsedVal;
    }
  } else if (keywordIndex >= 0) {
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
      if (!Number.isNaN(parsedVal) && parsedVal > 0) amount = parsedVal;
    }
  }

  if (amount === null) {
    const fallbackMatch = cleanText.match(FALLBACK_AMOUNT_REGEX);
    if (fallbackMatch && fallbackMatch[1]) {
      const parsedVal = Number.parseFloat(fallbackMatch[1].replace(/,/g, ""));
      if (!Number.isNaN(parsedVal) && parsedVal > 0) amount = parsedVal;
    }
  }
  return amount;
}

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
    timestamp: Date.now(),
  };

  if (!text || typeof text !== "string") return result;

  const cleanText = text.trim();
  if (NON_FINANCIAL_EXCLUSION_REGEX.test(cleanText)) return result;
  if (OTP_EXCLUSION_REGEX.test(cleanText) && !EXECUTED_MOVEMENT_REGEX.test(cleanText)) {
    return result;
  }

  result.direction = resolveDirection(cleanText);
  result.amount = extractAmount(cleanText, result.direction);

  if (/(\$|USD)/i.test(cleanText)) result.currency = "USD";
  else if (/(€|EUR)/i.test(cleanText)) result.currency = "EUR";
  else if (/(£|GBP)/i.test(cleanText)) result.currency = "GBP";
  else result.currency = "INR";

  result.merchant = extractMerchant(cleanText);

  for (const pattern of ACCOUNT_PATTERNS) {
    const accMatch = cleanText.match(pattern);
    if (accMatch && accMatch[1]) {
      result.accountTail = accMatch[1];
      break;
    }
  }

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
