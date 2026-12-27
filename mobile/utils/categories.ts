/** Canonical category alias normalization and label matching helpers shared across mobile flows. */
const CANONICAL_CATEGORY_ALIASES: Record<string, string> = {
  'food & dining': 'food',
  'food and dining': 'food',
  'food & drink': 'food',
  dining: 'food',
  restaurants: 'food',
  meals: 'food',
  'eating out': 'food',
  transportation: 'transport',
  'transport & transit': 'transport',
  transit: 'transport',
  commute: 'transport',
  fuel: 'transport',
  'utilities & services': 'utilities',
  'bills & utilities': 'utilities',
  'utilities & bills': 'utilities',
  bills: 'utilities',
  'entertainment & recreation': 'entertainment',
  'entertainment & leisure': 'entertainment',
  recreation: 'entertainment',
  leisure: 'entertainment',
  'healthcare & medical': 'health',
  healthcare: 'health',
  'health & medical': 'health',
  'health & wellness': 'health',
  medical: 'health',
  'shopping & retail': 'shopping',
  'shopping & apparel': 'shopping',
  'online shopping': 'shopping',
  retail: 'shopping',
  'financial services': 'finance',
  'finance & banking': 'finance',
  banking: 'finance',
  'fees & charges': 'finance',
  other: 'general',
  others: 'general',
  misc: 'general',
  miscellaneous: 'general',
  uncategorized: 'general',
  'housing & rent': 'housing',
  rent: 'housing',
  home: 'housing',
  grocery: 'groceries',
  supermarket: 'groceries',
  loans: 'loan',
  debt: 'loan',
  emi: 'loan',
  saving: 'savings',
  investment: 'investments',
  charity: 'charity & donations',
  donations: 'charity & donations',
  donation: 'charity & donations',
  government: 'government & legal',
  legal: 'government & legal',
  taxes: 'government & legal',
  tax: 'government & legal',
  personal: 'personal care',
  'self care': 'personal care',
};

/** Normalizes a category name to a canonical dedup key, folding case, whitespace, and synonymous global pairs. */
export function canonicalCategoryKey(name?: string | null): string {
  const normalized = (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return CANONICAL_CATEGORY_ALIASES[normalized] ?? normalized;
}

/** Returns categories deduplicated by canonical key, preferring concise baseline names when synonyms exist. */
export function dedupeCategories<T extends { id?: number | string | null; name?: string | null }>(
  categories: readonly T[]
): T[] {
  const ordered = [...categories].sort((a, b) => {
    const na = (a?.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const nb = (b?.name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const wa = CANONICAL_CATEGORY_ALIASES[na] ? 1 : 0;
    const wb = CANONICAL_CATEGORY_ALIASES[nb] ? 1 : 0;
    return wa - wb;
  });

  const seen = new Set<string>();
  const unique: T[] = [];
  for (const cat of ordered) {
    const trimmedName = cat?.name?.trim();
    if (!trimmedName) continue;
    const key = canonicalCategoryKey(trimmedName);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push({ ...cat, name: trimmedName });
    }
  }
  return unique;
}
