/**
 * @file apiCache.ts
 * @description Bounded in-memory GET response cache with TTL eviction and mutation invalidation rules.
 */

const CACHE_TTL_MS = 15000;
const MAX_API_CACHE_ENTRIES = 100;
const apiCache = new Map<string, { data: unknown; timestamp: number }>();

const READ_ONLY_POST_PREFIXES = [
  '/ml/classify',
  '/ml/analyze',
  '/ml/merchants/match',
  '/ml/duplicates/check',
  '/ml/anomalies/score',
  '/ml/forecast/spending',
];

/** Returns true when a request method/endpoint mutates server state and must clear cached GETs. */
export function isCacheInvalidatingRequest(method: string, endpoint: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  if (method === 'POST' && READ_ONLY_POST_PREFIXES.some((prefix) => endpoint.startsWith(prefix))) {
    return false;
  }
  return true;
}

/** Reads a non-expired entry from the GET cache if present. */
export function getCachedResponse<T>(key: string): { hit: true; data: T } | { hit: false } {
  const cached = apiCache.get(key);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return { hit: true, data: cached.data as T };
  }
  return { hit: false };
}

/** Stores a response in the bounded LRU-like cache, pruning expired or oldest entries when full. */
export function setBoundedApiCache(key: string, data: unknown): void {
  const now = Date.now();
  if (apiCache.has(key)) {
    apiCache.delete(key);
  } else if (apiCache.size >= MAX_API_CACHE_ENTRIES) {
    for (const [k, v] of apiCache.entries()) {
      if (now - v.timestamp >= CACHE_TTL_MS) {
        apiCache.delete(k);
      }
    }
    while (apiCache.size >= MAX_API_CACHE_ENTRIES) {
      const oldestKey = apiCache.keys().next().value;
      if (oldestKey === undefined) break;
      apiCache.delete(oldestKey);
    }
  }
  apiCache.set(key, { data, timestamp: now });
}

/** Clears all cached API responses. */
export function invalidateApiCache(): void {
  apiCache.clear();
}
