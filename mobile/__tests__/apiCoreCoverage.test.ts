/**
 * @file apiCoreCoverage.test.ts
 * @description Unit tests for apiCache, serverConfig, and loans API service targeting full branch coverage.
 */

const mockAsyncStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
};

const mockNativeCapture = {
  setCaptureBaseUrl: jest.fn(),
};

const mockApiRequest = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: unknown[]) => mockAsyncStorage.getItem(...args),
    setItem: (...args: unknown[]) => mockAsyncStorage.setItem(...args),
    removeItem: (...args: unknown[]) => mockAsyncStorage.removeItem(...args),
  },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    setCaptureBaseUrl: (...args: unknown[]) => mockNativeCapture.setCaptureBaseUrl(...args),
  },
}));
jest.mock('../services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

import {
  getCachedResponse,
  invalidateApiCache,
  isCacheInvalidatingRequest,
  setBoundedApiCache,
} from '../services/api/apiCache';
import {
  API_BASE_URL,
  getCustomServerUrl,
  getEffectiveApiBaseUrl,
  resolveAvatarUrl,
  setCustomServerUrl,
} from '../services/api/serverConfig';
import {
  createLoan,
  deleteLoan,
  getLoanMetrics,
  getLoans,
  toggleSettleLoan,
  updateLoan,
} from '../services/loans';

describe('apiCache', () => {
  beforeEach(() => {
    invalidateApiCache();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-28T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('classifies read-only vs mutating requests', () => {
    expect(isCacheInvalidatingRequest('GET', '/expenses')).toBe(false);
    expect(isCacheInvalidatingRequest('HEAD', '/expenses')).toBe(false);
    expect(isCacheInvalidatingRequest('OPTIONS', '/expenses')).toBe(false);
    expect(isCacheInvalidatingRequest('POST', '/ml/classify')).toBe(false);
    expect(isCacheInvalidatingRequest('POST', '/ml/forecast/spending')).toBe(false);
    expect(isCacheInvalidatingRequest('POST', '/expenses')).toBe(true);
    expect(isCacheInvalidatingRequest('PUT', '/expenses/1')).toBe(true);
    expect(isCacheInvalidatingRequest('DELETE', '/expenses/1')).toBe(true);
  });

  it('returns cache hits within TTL and misses after expiry', () => {
    expect(getCachedResponse('k1')).toEqual({ hit: false });
    setBoundedApiCache('k1', { total: 42 });
    expect(getCachedResponse('k1')).toEqual({ hit: true, data: { total: 42 } });

    jest.advanceTimersByTime(15000);
    expect(getCachedResponse('k1')).toEqual({ hit: false });
  });

  it('overwrites existing keys and prunes expired or oldest entries when full', () => {
    setBoundedApiCache('existing', 'v1');
    setBoundedApiCache('existing', 'v2');
    expect(getCachedResponse('existing')).toEqual({ hit: true, data: 'v2' });

    invalidateApiCache();
    setBoundedApiCache('expired-1', 0);
    jest.advanceTimersByTime(16000);
    for (let i = 1; i < 100; i += 1) {
      setBoundedApiCache(`fresh-${i}`, i);
    }
    setBoundedApiCache('fresh-100', 100);
    expect(getCachedResponse('expired-1')).toEqual({ hit: false });
    expect(getCachedResponse('fresh-100')).toEqual({ hit: true, data: 100 });

    // Trigger oldest-entry eviction when all 100 entries are fresh
    invalidateApiCache();
    for (let i = 0; i < 100; i += 1) {
      setBoundedApiCache(`item-${i}`, i);
    }
    setBoundedApiCache('item-100', 100);
    expect(getCachedResponse('item-0')).toEqual({ hit: false });
    expect(getCachedResponse('item-100')).toEqual({ hit: true, data: 100 });
  });
});

describe('serverConfig', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockAsyncStorage.getItem.mockResolvedValue(null);
    mockAsyncStorage.setItem.mockResolvedValue(undefined);
    mockAsyncStorage.removeItem.mockResolvedValue(undefined);
    await setCustomServerUrl(null);
    jest.clearAllMocks();
  });

  it('validates and persists custom server URLs and appends /api', async () => {
    expect(API_BASE_URL).toContain('/api');
    await setCustomServerUrl('https://example.com///');
    expect(getEffectiveApiBaseUrl()).toBe('https://example.com/api');
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
      'custom_server_base_url',
      'https://example.com/api'
    );
    expect(mockNativeCapture.setCaptureBaseUrl).toHaveBeenCalledWith('https://example.com/api');
    expect(await getCustomServerUrl()).toBe('https://example.com/api');

    // Allow HTTP on loopback
    await setCustomServerUrl('http://127.0.0.1:8080/api');
    expect(getEffectiveApiBaseUrl()).toBe('http://127.0.0.1:8080/api');

    // Reject invalid, credentialed, query, fragment, and non-loopback HTTP URLs
    await expect(setCustomServerUrl('not-a-url')).rejects.toThrow('valid absolute URL');
    await expect(setCustomServerUrl('https://user:pass@example.com/api')).rejects.toThrow(
      'credentials'
    );
    await expect(setCustomServerUrl('https://example.com/api?x=1')).rejects.toThrow('query');
    await expect(setCustomServerUrl('https://example.com/api#frag')).rejects.toThrow('fragment');
    await expect(setCustomServerUrl('http://example.com/api')).rejects.toThrow('HTTPS');
  });

  it('loads persisted URL, cleans up invalid stored values, and ignores storage/native errors', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    expect(await getCustomServerUrl()).toBeNull();

    mockAsyncStorage.getItem.mockResolvedValueOnce('https://saved.example.com');
    expect(await getCustomServerUrl()).toBe('https://saved.example.com/api');

    await setCustomServerUrl(null);
    mockAsyncStorage.getItem.mockResolvedValueOnce('http://insecure.example.com');
    mockAsyncStorage.removeItem.mockRejectedValueOnce(new Error('cleanup fail'));
    expect(await getCustomServerUrl()).toBeNull();
    expect(mockAsyncStorage.removeItem).toHaveBeenCalledWith('custom_server_base_url');

    mockNativeCapture.setCaptureBaseUrl.mockImplementationOnce(() => {
      throw new Error('native unavailable');
    });
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(setCustomServerUrl('https://ok.example.com/api')).resolves.toBeUndefined();
  });

  it('resolves avatar URLs safely', () => {
    expect(resolveAvatarUrl(undefined)).toBeNull();
    expect(resolveAvatarUrl('   ')).toBeNull();
    const dataUri = 'data:image/png;base64,iVBORw0KGgo=';
    expect(resolveAvatarUrl(dataUri)).toBe(dataUri);
    expect(resolveAvatarUrl('https://cdn.example.com/a.png')).toBe(
      'https://cdn.example.com/a.png'
    );
    expect(resolveAvatarUrl('http://localhost:8080/a.png')).toBe('http://localhost:8080/a.png');
    expect(resolveAvatarUrl('http://example.com/a.png')).toBeNull();
    expect(resolveAvatarUrl('//evil.example.com/a.png')).toBeNull();
    expect(resolveAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(resolveAvatarUrl('https://[::1]/bad')).toBe('https://[::1]/bad');
    expect(resolveAvatarUrl('/api/users/3/avatar')).toMatch(/\/api\/users\/3\/avatar$/);
    expect(resolveAvatarUrl('avatars/u.png')).toMatch(/\/avatars\/u\.png$/);
  });
});

describe('loans service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApiRequest.mockResolvedValue({});
  });

  it('dispatches all loan CRUD, metrics, and settle calls', async () => {
    const payload = {
      counterparty: 'Sam',
      type: 'LENT' as const,
      amount: 500,
      adjustmentDate: '2026-12-28',
    };
    await getLoans(7);
    expect(mockApiRequest).toHaveBeenCalledWith('/loans/user/7');

    await getLoanMetrics('7');
    expect(mockApiRequest).toHaveBeenCalledWith('/loans/metrics/user/7');

    await createLoan(7, payload);
    expect(mockApiRequest).toHaveBeenCalledWith('/loans/user/7', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    await updateLoan(12, 7, payload);
    expect(mockApiRequest).toHaveBeenCalledWith('/loans/12/user/7', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });

    await toggleSettleLoan(12, 7);
    expect(mockApiRequest).toHaveBeenCalledWith('/loans/12/settle/user/7', {
      method: 'PUT',
    });

    await deleteLoan(12, 7);
    expect(mockApiRequest).toHaveBeenCalledWith('/loans/12/user/7', {
      method: 'DELETE',
    });
  });
});
