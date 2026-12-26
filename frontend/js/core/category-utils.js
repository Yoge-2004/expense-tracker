/**
 * @module core/category-utils
 * @description Pure category normalization, deduplication, and rule/alias matching helpers
 * shared across dashboard forms, OCR extraction, and live ML categorization.
 * @exports AUTO_CAT_RULES
 * @exports ML_CATEGORY_ALIASES
 * @exports dedupeCategories
 * @exports normCatLabel
 * @exports expandCategoryCandidates
 * @exports matchCategoryOption
 */

import { canonicalCategoryKey } from "../services/finance-service.js";

/** Keyword rules providing instant (<1 ms) client-side category hints before ML responds. */
export const AUTO_CAT_RULES = [
  [/swiggy|zomato|ubereats|dominos|pizza|burger|kfc|mcdonald|starbucks|cafe|coffee|tea|chai|restaurant|dinner|lunch|breakfast|biryani|bakery|food|snack|ice cream/i, ["FOOD & DINING", "FOOD", "DINING"]],
  [/zepto|blinkit|instamart|bigbasket|dmart|grocery|groceries|supermarket|vegetables|fruits|milk|whole foods|kirana|mart/i, ["GROCERIES", "FOOD & DINING", "FOOD"]],
  [/uber|ola|rapido|metro|auto|cab|taxi|petrol|diesel|fuel|shell|hpcl|bpcl|fastag|toll|parking|train|irctc|indigo|flight|bus|redbus|transport/i, ["TRANSPORTATION", "TRANSPORT", "TRAVEL"]],
  [/netflix|spotify|prime|hotstar|disney|youtube|bookmyshow|movie|cinema|concert|gaming|steam|playstation|xbox|entertainment/i, ["ENTERTAINMENT & RECREATION", "ENTERTAINMENT", "SUBSCRIPTIONS"]],
  [/airtel|jio|vi |vodafone|bsnl|electricity|eb bill|water bill|gas bill|broadband|wifi|internet|act fibernet|recharge|utility|utilities|bill|aws|cloud|vercel|github/i, ["UTILITIES & SERVICES", "UTILITIES", "BILLS"]],
  [/rent|maintenance|house|apartment|flat|furniture|ikea|urban company|plumber|electrician|housing/i, ["HOUSING", "RENT", "BILLS", "UTILITIES"]],
  [/amazon|flipkart|myntra|ajio|meesho|nykaa|zara|h&m|nike|adidas|apple|croma|reliance digital|mall|shopping|clothes|shoes/i, ["SHOPPING & RETAIL", "SHOPPING"]],
  [/apollo|pharmeasy|1mg|medplus|hospital|clinic|doctor|pharmacy|medicine|dental|lab|health|gym|cult|fitness/i, ["HEALTHCARE & MEDICAL", "HEALTH", "HEALTHCARE", "MEDICAL"]],
  [/udemy|coursera|book|tuition|course|school|college|exam|education|fee|stationery/i, ["EDUCATION"]],
  [/hotel|airbnb|oyo|makemytrip|goibibo|resort|trip|vacation|travel/i, ["TRAVEL", "TRANSPORTATION", "TRANSPORT"]],
];

/** Canonical alias map bridging snake_case ML labels to display category names. */
export const ML_CATEGORY_ALIASES = {
  food_dining: ["FOOD & DINING", "FOOD", "GROCERIES"],
  transportation: ["TRANSPORTATION", "TRANSPORT", "TRAVEL"],
  shopping_retail: ["SHOPPING & RETAIL", "SHOPPING"],
  entertainment_recreation: ["ENTERTAINMENT & RECREATION", "ENTERTAINMENT"],
  healthcare_medical: ["HEALTHCARE & MEDICAL", "HEALTH", "PERSONAL CARE"],
  utilities_services: ["UTILITIES & SERVICES", "UTILITIES", "BILLS", "HOUSING"],
  financial_services: ["FINANCIAL SERVICES", "FINANCE", "INSURANCE", "LOAN", "SAVINGS", "INVESTMENTS"],
  government_legal: ["GOVERNMENT & LEGAL", "GENERAL"],
  charity_donations: ["CHARITY & DONATIONS", "GENERAL"],
  income: ["INCOME", "GENERAL"],
};

/**
 * Deduplicates categories by canonical key while preferring already-canonical display names.
 *
 * @param {Array<{id?: number|string, name?: string}>} [categories=[]]
 * @returns {Array<{id?: number|string, name?: string}>}
 */
export function dedupeCategories(categories = []) {
  const ordered = [...categories].sort((a, b) => {
    const na = String(a?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    const nb = String(b?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    return (canonicalCategoryKey(na) !== na ? 1 : 0) - (canonicalCategoryKey(nb) !== nb ? 1 : 0);
  });
  const seen = new Map();
  for (const c of ordered) {
    if (!c?.name) continue;
    const key = canonicalCategoryKey(c.name);
    if (!seen.has(key)) seen.set(key, c);
  }
  return [...seen.values()];
}

/**
 * Normalizes a category label for case- and punctuation-insensitive matching.
 *
 * @param {string} v
 * @returns {string}
 */
export function normCatLabel(v) {
  return String(v || "").trim().toUpperCase().replace(/[_&-]+/g, " ").replace(/\s+/g, " ");
}

/**
 * Expands raw candidate labels with known ML taxonomy aliases.
 *
 * @param {string[]} [candidates=[]]
 * @returns {string[]}
 */
export function expandCategoryCandidates(candidates = []) {
  const out = [];
  for (const raw of candidates) {
    const str = String(raw || "").trim();
    if (!str) continue;
    const snakeKey = str.toLowerCase().replace(/[\s&-]+/g, "_");
    out.push(str);
    if (ML_CATEGORY_ALIASES[snakeKey]) {
      out.push(...ML_CATEGORY_ALIASES[snakeKey]);
    }
  }
  return out;
}

/**
 * Matches the best `<option>` element from a select list using exact match first, then substring match.
 *
 * @param {Array<{textContent?: string, dataset?: {name?: string}, value?: string}>} options
 * @param {string[]} [candidates=[]]
 * @returns {object|null}
 */
export function matchCategoryOption(options = [], candidates = []) {
  if (!options.length || !candidates.length) return null;
  const expanded = expandCategoryCandidates(candidates);
  for (const want of expanded) {
    const nw = normCatLabel(want);
    if (!nw) continue;
    const exact = options.find(
      (o) => normCatLabel(o.textContent) === nw || normCatLabel(o.dataset?.name) === nw
    );
    if (exact) return exact;
  }
  for (const want of expanded) {
    const nw = normCatLabel(want);
    if (!nw) continue;
    const partial = options.find((o) => {
      const no = normCatLabel(o.textContent);
      return no && (no.includes(nw) || nw.includes(no));
    });
    if (partial) return partial;
  }
  return null;
}
