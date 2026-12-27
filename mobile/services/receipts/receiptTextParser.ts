/**
 * @file receiptTextParser.ts
 * @description On-device regex receipt text parser extracting structured financial breakdowns,
 * dates, merchant names, and predicted expense categories (SRP).
 */

import { isValidCalendarDate, toLocalDateString } from '../../utils/date';

export interface ReceiptBreakdown {
  grandTotal?: number | null;
  subtotal?: number | null;
  cgst?: number | null;
  sgst?: number | null;
  igst?: number | null;
  vat?: number | null;
  totalTax?: number | null;
  discount?: number | null;
  charges?: number | null;
}

export interface ParsedReceipt {
  rawText: string;
  amount: number;
  date: string;
  merchant: string;
  category: string;
  confidence: number;
  breakdown: ReceiptBreakdown;
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Food & Dining': ['restaurant', 'cafe', 'coffee', 'bistro', 'burger', 'pizza', 'swiggy', 'zomato', 'dining', 'bar', 'bakery', 'kitchen', 'grill', 'starbucks', 'subway', 'mcdonald'],
  'Groceries': ['supermarket', 'grocery', 'mart', 'store', 'provisions', 'reliance', 'dmart', 'spencer', 'vegetables', 'fruits', 'milk', 'dairy', 'trader joe', 'whole foods', 'walmart', 'costco'],
  'Transportation': ['fuel', 'petrol', 'diesel', 'gas', 'shell', 'hpcl', 'bpcl', 'ioc', 'uber', 'ola', 'metro', 'auto', 'rail', 'parking', 'toll', 'chevron', 'exxon'],
  'Shopping': ['clothing', 'apparel', 'retail', 'mall', 'fashion', 'zara', 'h&m', 'uniqlo', 'lifestyle', 'westside', 'amazon', 'flipkart', 'target', 'nike', 'adidas'],
  'Utilities': ['electricity', 'power', 'water', 'gas bill', 'broadband', 'wifi', 'internet', 'airtel', 'jio', 'vodafone', 'telecom', 'utility'],
  'Health & Medical': ['pharmacy', 'chemist', 'drug', 'hospital', 'clinic', 'medical', 'apollo', 'medplus', 'healthcare', 'diagnostic', 'lab', 'walgreens', 'cvs'],
  'Entertainment': ['cinema', 'movie', 'theatre', 'imax', 'pvr', 'inox', 'concert', 'game', 'bowling', 'netflix', 'spotify'],
};

const CURRENCY_PREFIX = '[\\s:₹$€£]*(?:rs\\.?|inr)?[\\s]*';
const AMOUNT_PATTERN = '([0-9]{1,3}(?:[,\\s][0-9]{3})*(?:\\.[0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)';

const SUBTOTAL_REGEX = new RegExp(`(?:sub\\s*total|item\\s*total|sub-total|items?\\s*value|base\\s*(?:amount|total)|taxable\\s*value|gross\\s*(?:amount|total))${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const CGST_REGEX = new RegExp(`(?:cgst|central\\s*gst)(?:\\s*@?\\s*\\d+(?:\\.\\d+)?%?)?${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const SGST_REGEX = new RegExp(`(?:sgst|state\\s*gst|utgst)(?:\\s*@?\\s*\\d+(?:\\.\\d+)?%?)?${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const IGST_REGEX = new RegExp(`(?:igst|integrated\\s*gst)(?:\\s*@?\\s*\\d+(?:\\.\\d+)?%?)?${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const VAT_REGEX = new RegExp(`(?:vat|value\\s*added\\s*tax)(?:\\s*@?\\s*\\d+(?:\\.\\d+)?%?)?${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const GEN_TAX_REGEX = new RegExp(`(?:service\\s*tax|cess|total\\s*tax|tax\\s*amount|\\bgst(?:\\s*@?\\s*\\d+(?:\\.\\d+)?%?)?|taxes)${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const DISCOUNT_REGEX = new RegExp(`(?:discount|coupon|promo|instant\\s*savings?|less)(?:\\s*\\([^)]*\\))?[\\s:₹$€£\\-]*(?:rs\\.?|inr)?[\\s]*${AMOUNT_PATTERN}`, 'i');
const CHARGES_REGEX = new RegExp(`(?:delivery(?:\\s*fee|\\s*charge)?|packing(?:\\s*charge)?|service\\s*charge|tip|gratuity|convenience\\s*fee)(?:\\s*\\([^)]*\\))?[\\s:₹$€£+]*${AMOUNT_PATTERN}`, 'i');
const GRAND_TOTAL_REGEX = new RegExp(`(?:grand\\s*total|net\\s*(?:amount\\s*)?payable|total\\s*payable|amount\\s*payable|invoice\\s*total|final\\s*(?:amount|total)|bill\\s*total|total\\s*amount|amount\\s*due|total\\s*due|total\\s*paid|paid\\s*amount)${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const GENERIC_TOTAL_REGEX = new RegExp(`(?:^|\\s)total${CURRENCY_PREFIX}${AMOUNT_PATTERN}`, 'i');
const DATE_REGEX = /\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b|\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/;

const IGNORED_HEADERS = [
  'tax invoice', 'retail invoice', 'bill', 'cash memo', 'receipt', 'welcome',
  'customer copy', 'tax invoice/bill of supply', 'original for recipient',
];

function extractNumber(line: string, regex: RegExp): number | null {
  const match = line.match(regex);
  if (!match) return null;
  const val = Number.parseFloat(match[1].replace(/[\s,]/g, ''));
  return !Number.isNaN(val) && val > 0 ? val : null;
}

/** Intelligent client-side receipt parser extracting structured financial breakdown. */
export function parseReceiptText(text: string): ParsedReceipt {
  if (!text || typeof text !== 'string') {
    return {
      rawText: '',
      amount: 0,
      date: toLocalDateString(),
      merchant: 'Receipt Purchase',
      category: 'Miscellaneous',
      confidence: 0,
      breakdown: {},
    };
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const breakdown: ReceiptBreakdown = {};

  for (const line of lines) {
    if (!breakdown.grandTotal) breakdown.grandTotal = extractNumber(line, GRAND_TOTAL_REGEX);
    if (!breakdown.subtotal) breakdown.subtotal = extractNumber(line, SUBTOTAL_REGEX);
    if (!breakdown.cgst) breakdown.cgst = extractNumber(line, CGST_REGEX);
    if (!breakdown.sgst) breakdown.sgst = extractNumber(line, SGST_REGEX);
    if (!breakdown.igst) breakdown.igst = extractNumber(line, IGST_REGEX);
    if (!breakdown.vat) breakdown.vat = extractNumber(line, VAT_REGEX);
    if (!breakdown.totalTax) breakdown.totalTax = extractNumber(line, GEN_TAX_REGEX);
    if (!breakdown.discount) breakdown.discount = extractNumber(line, DISCOUNT_REGEX);
    if (!breakdown.charges) breakdown.charges = extractNumber(line, CHARGES_REGEX);
  }

  const itemizedTaxes = (breakdown.cgst || 0) + (breakdown.sgst || 0) + (breakdown.igst || 0) + (breakdown.vat || 0);
  if (itemizedTaxes > 0 && !breakdown.totalTax) {
    breakdown.totalTax = Math.round(itemizedTaxes * 100) / 100;
  }

  if (!breakdown.grandTotal) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const val = extractNumber(lines[i], GENERIC_TOTAL_REGEX);
      if (val) {
        breakdown.grandTotal = val;
        break;
      }
    }
  }

  if (!breakdown.grandTotal && breakdown.subtotal && breakdown.totalTax) {
    const calc = breakdown.subtotal + breakdown.totalTax + (breakdown.charges || 0) - (breakdown.discount || 0);
    breakdown.grandTotal = Math.round(calc * 100) / 100;
  }

  let amount = breakdown.grandTotal || breakdown.subtotal || 0;
  if (!amount) {
    const currencyMatches = text.match(/(?:[₹$€£]|\brs\.?|\binr)\s*([0-9]{1,3}(?:[,\s][0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/gi);
    if (currencyMatches && currencyMatches.length > 0) {
      const nums = currencyMatches
        .map((s) => Number.parseFloat(s.replace(/[^0-9.]/g, '')))
        .filter((n) => !Number.isNaN(n));
      if (nums.length > 0) {
        amount = Math.max(...nums);
        breakdown.grandTotal = amount;
      }
    }
  }

  let parsedDate = toLocalDateString();
  for (const line of lines) {
    const match = line.match(DATE_REGEX);
    if (!match) continue;
    const parts = match[0].split(/[-/]/);
    if (parts[0].length === 4) {
      const candidate = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
      if (isValidCalendarDate(candidate)) { parsedDate = candidate; break; }
    } else if (parts[2].length === 4 || parts[2].length === 2) {
      const yr = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      const candidate = `${yr}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      if (isValidCalendarDate(candidate)) { parsedDate = candidate; break; }
    }
  }

  let merchant = 'Receipt Purchase';
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const candidate = lines[i];
    const lower = candidate.toLowerCase();
    if (!IGNORED_HEADERS.some((h) => lower.includes(h)) && candidate.length >= 3 && !/^\d+$/.test(candidate)) {
      merchant = candidate.replace(/[^A-Za-z0-9\s&'-]/g, '').trim();
      if (merchant) break;
    }
  }

  let category = 'Miscellaneous';
  const lowerAll = text.toLowerCase();
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some((kw) => lowerAll.includes(kw))) {
      category = cat;
      break;
    }
  }

  const confidence = amount > 0 && merchant !== 'Receipt Purchase' ? 92 : 75;
  return { rawText: text, amount, date: parsedDate, merchant, category, confidence, breakdown };
}
