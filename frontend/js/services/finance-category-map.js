/**
 * @module services/finance-category-map
 * @description Canonical category deduplication aliases, ML category mapping, and WebAuthn passkey serialization helpers.
 * @exports CATEGORY_ALIASES
 * @exports canonicalCategoryKey
 * @exports mergeAndDedupeCategories
 * @exports canonicalMlCategory
 * @exports defaultPasskeyLabel
 * @exports serializePasskeyCredential
 */
import { bytesToB64u } from "../core/formatters.js";

export const CATEGORY_ALIASES = {
  "food & dining": "food",
  "food and dining": "food",
  "food & drink": "food",
  dining: "food",
  restaurants: "food",
  meals: "food",
  "eating out": "food",
  transportation: "transport",
  "transport & transit": "transport",
  transit: "transport",
  commute: "transport",
  fuel: "transport",
  "utilities & services": "utilities",
  "bills & utilities": "utilities",
  "utilities & bills": "utilities",
  bills: "utilities",
  "entertainment & recreation": "entertainment",
  "entertainment & leisure": "entertainment",
  recreation: "entertainment",
  leisure: "entertainment",
  "healthcare & medical": "health",
  healthcare: "health",
  "health & medical": "health",
  "health & wellness": "health",
  medical: "health",
  "shopping & retail": "shopping",
  "shopping & apparel": "shopping",
  "online shopping": "shopping",
  retail: "shopping",
  "financial services": "finance",
  "finance & banking": "finance",
  banking: "finance",
  "fees & charges": "finance",
  other: "general",
  others: "general",
  misc: "general",
  miscellaneous: "general",
  uncategorized: "general",
  "housing & rent": "housing",
  rent: "housing",
  home: "housing",
  grocery: "groceries",
  supermarket: "groceries",
  loans: "loan",
  debt: "loan",
  emi: "loan",
  saving: "savings",
  investment: "investments",
  charity: "charity & donations",
  donations: "charity & donations",
  donation: "charity & donations",
  government: "government & legal",
  legal: "government & legal",
  taxes: "government & legal",
  tax: "government & legal",
  personal: "personal care",
  "self care": "personal care",
};

const ML_CATEGORY_MAP = {
  food: "food_dining", food_dining: "food_dining", dining: "food_dining", groceries: "food_dining",
  transport: "transportation", transportation: "transportation", travel: "transportation", fuel: "transportation", commute: "transportation",
  shopping: "shopping_retail", shopping_retail: "shopping_retail", retail: "shopping_retail",
  entertainment: "entertainment_recreation", entertainment_recreation: "entertainment_recreation", leisure: "entertainment_recreation",
  health: "healthcare_medical", healthcare: "healthcare_medical", healthcare_medical: "healthcare_medical", medical: "healthcare_medical",
  utilities: "utilities_services", utilities_services: "utilities_services", bills: "utilities_services", housing: "utilities_services", rent: "utilities_services",
  general: "financial_services", other: "financial_services", finance: "financial_services", financial: "financial_services", financial_services: "financial_services",
  income: "income", salary: "income",
  government: "government_legal", tax: "government_legal", legal: "government_legal", government_legal: "government_legal",
  charity: "charity_donations", donations: "charity_donations", charity_donations: "charity_donations",
};

export function canonicalCategoryKey(name) {
  const norm = String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  return CATEGORY_ALIASES[norm] || norm;
}

export function mergeAndDedupeCategories(userCats, globalCats) {
  const merged = [...(Array.isArray(globalCats) ? globalCats : []), ...(Array.isArray(userCats) ? userCats : [])].sort((a, b) => {
    const na = String(a?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    const nb = String(b?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    return (CATEGORY_ALIASES[na] ? 1 : 0) - (CATEGORY_ALIASES[nb] ? 1 : 0);
  });
  const m = new Map();
  merged.forEach(c => {
    if (c?.id == null || !c?.name) return;
    const key = canonicalCategoryKey(c.name);
    if (!m.has(key)) m.set(key, { ...c, name: String(c.name).trim() });
  });
  return [...m.values()];
}

export function canonicalMlCategory(name = "") {
  const k = String(name || "").trim().toLowerCase();
  return ML_CATEGORY_MAP[k] || "financial_services";
}

export function defaultPasskeyLabel() {
  const ua = navigator.userAgent || "";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "Apple Device"
    : /Mac OS/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows PC" : "Linux";
  const browser = /Edg/i.test(ua) ? "Edge" : /Chrome/i.test(ua) ? "Chrome"
    : /Firefox/i.test(ua) ? "Firefox" : /Safari/i.test(ua) ? "Safari" : "Browser";
  return `${os} (${browser})`;
}

export function serializePasskeyCredential(cred) {
  return JSON.stringify({
    id: cred.id,
    rawId: bytesToB64u(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bytesToB64u(cred.response.clientDataJSON),
      attestationObject: bytesToB64u(cred.response.attestationObject),
      ...(typeof cred.response.getTransports === "function" ? { transports: cred.response.getTransports() } : {}),
    },
    clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? cred.getClientExtensionResults() : {},
  });
}
