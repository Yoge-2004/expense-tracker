const CANONICAL_CATEGORY_ALIASES: Record<string, string> = {
  'food & dining': 'food',
  transportation: 'transport',
  'utilities & services': 'utilities',
  'entertainment & recreation': 'entertainment',
  'healthcare & medical': 'health',
  'shopping & retail': 'shopping',
  'financial services': 'finance',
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
