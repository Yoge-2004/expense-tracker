/**
 * @file apiCache.test.ts
 * @description Unit tests for bounded GET response caching, TTL expiration,
 * capacity eviction, and mutation invalidation rules.
 */

import {
  getCachedResponse,
  invalidateApiCache,
  isCacheInvalidatingRequest,
  setBoundedApiCache,
} from '../services/api/apiCache';

beforeEach(() => {
  invalidateApiCache();
});

describe('isCacheInvalidatingRequest', () => {
  it('ignores read-only methods and read-only ML POST endpoints', () => {
    expect(isCacheInvalidatingRequest('GET', '/expenses')).toBe(false);
    expect(isCacheInvalidatingRequest('HEAD', '/expenses')).toBe(false);
    expect(isCacheInvalidatingRequest('OPTIONS', '/expenses')).toBe(false);
    expect(isCacheInvalidatingRequest('POST', '/ml/classify')).toBe(false);
    expect(isCacheInvalidatingRequest('POST', '/ml/forecast/spending')).toBe(false);
  });

  it('invalidates on mutating methods', () => {
    expect(isCacheInvalidatingRequest('POST', '/expenses/user/1')).toBe(true);
    expect(isCacheInvalidatingRequest('PUT', '/expenses/1')).toBe(true);
    expect(isCacheInvalidatingRequest('DELETE', '/expenses/1')).toBe(true);
  });
});

describe('bounded cache storage and eviction', () => {
  it('stores, overwrites, hits, expires, and clears entries', () => {
    const spy = jest.spyOn(Date, 'now').mockReturnValue(1000);
    setBoundedApiCache('k1', { a: 1 });
    expect(getCachedResponse('k1')).toEqual({ hit: true, data: { a: 1 } });

    setBoundedApiCache('k1', { a: 2 });
    expect(getCachedResponse('k1')).toEqual({ hit: true, data: { a: 2 } });

    spy.mockReturnValue(20000);
    expect(getCachedResponse('k1')).toEqual({ hit: false });
    spy.mockRestore();
  });

  it('prunes expired and oldest entries once cache exceeds 100 entries', () => {
    const spy = jest.spyOn(Date, 'now').mockReturnValue(1000);
    for (let i = 0; i < 100; i++) {
      setBoundedApiCache(`k-${i}`, i);
    }
    spy.mockReturnValue(2000);
    setBoundedApiCache('k-100', 100);
    expect(getCachedResponse('k-0')).toEqual({ hit: false });
    expect(getCachedResponse('k-100')).toEqual({ hit: true, data: 100 });

    spy.mockReturnValue(30000);
    setBoundedApiCache('fresh', 999);
    expect(getCachedResponse('fresh')).toEqual({ hit: true, data: 999 });
    spy.mockRestore();
  });
});
