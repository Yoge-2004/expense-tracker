/**
 * @file apiClient.test.ts
 * @description Unit tests for central `apiRequest()` covering GET cache hits, 204/plain-text
 * responses, 503 GET retry backoff, caller abort vs timeout, FormData, network offline, and 401 purge rules.
 */

jest.mock('../services/api/sessionStore', () => ({
  clearSession: jest.fn().mockResolvedValue(undefined),
  getSession: jest.fn().mockResolvedValue({ token: 'jwt-1' }),
  isJwtExpired: jest.fn(),
  notifySessionExpired: jest.fn(),
  saveSession: jest.fn(),
  subscribeSessionExpired: jest.fn(),
}));
jest.mock('../services/api/apiHealth', () => ({
  checkServerHealth: jest.fn(),
  fetchSystemArchitecture: jest.fn(),
  waitForRetry: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/api/serverConfig', () => ({
  API_BASE_URL: 'https://api.example.com',
  getCustomServerUrl: jest.fn(),
  getEffectiveApiBaseUrl: jest.fn(() => 'https://api.example.com'),
  resolveAvatarUrl: jest.fn(),
  setCustomServerUrl: jest.fn(),
}));

import { apiRequest, clearSession, getSession, invalidateApiCache, notifySessionExpired } from '../services/api';
import { waitForRetry } from '../services/api/apiHealth';

const mockWait = waitForRetry as unknown as jest.Mock;
const mockClear = clearSession as unknown as jest.Mock;
const mockNotify = notifySessionExpired as unknown as jest.Mock;
const mockGetSession = getSession as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetSession.mockResolvedValue({ token: 'jwt-1' });
  invalidateApiCache();
  global.fetch = jest.fn() as unknown as typeof fetch;
});

describe('apiRequest resilience & caching', () => {
  it('returns cached GET response, handles 204 empty response, and returns plain text on non-JSON', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ ok: true }),
    });
    expect(await apiRequest('/items')).toEqual({ ok: true });
    expect(await apiRequest('/items')).toEqual({ ok: true });
    expect(global.fetch).toHaveBeenCalledTimes(1);

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, status: 204, text: async () => '' });
    expect(await apiRequest('/items', { method: 'DELETE' })).toBeNull();

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, status: 200, text: async () => 'pong' });
    expect(await apiRequest('/ping', { skipCache: true })).toBe('pong');
  });

  it('retries GET requests on 503 using waitForRetry', async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => '' })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '{"ready":true}' });
    expect(await apiRequest('/status')).toEqual({ ready: true });
    expect(mockWait).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('maps AbortError (timeout vs caller cancel) and network errors to ApiError', async () => {
    const abortErr = Object.assign(new Error('aborted'), { name: 'AbortError' });
    (global.fetch as jest.Mock).mockRejectedValueOnce(abortErr);
    await expect(apiRequest('/slow')).rejects.toMatchObject({ code: 'TIMEOUT' });

    const ac = new AbortController();
    ac.abort();
    (global.fetch as jest.Mock).mockRejectedValueOnce(abortErr);
    await expect(apiRequest('/cancel', { signal: ac.signal })).rejects.toMatchObject({ code: 'UNKNOWN' });

    (global.fetch as jest.Mock).mockRejectedValueOnce('non-error failure');
    await expect(apiRequest('/off')).rejects.toMatchObject({ code: 'NETWORK_OFFLINE' });
  });

  it('clears session on 401 for protected endpoints but skips purge on login endpoints', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 401, text: async () => '{"message":"expired"}' });
    await expect(apiRequest('/expenses/user/1')).rejects.toMatchObject({ status: 401 });
    expect(mockClear).toHaveBeenCalledTimes(1);
    expect(mockNotify).toHaveBeenCalledTimes(1);

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 401, text: async () => '{"message":"bad"}' });
    await expect(apiRequest('/auth/login', { method: 'POST' })).rejects.toMatchObject({ status: 401 });
    expect(mockClear).toHaveBeenCalledTimes(1);
  });

  it('wires mid-flight external abort, omits JSON header for FormData, and omits auth when token is absent', async () => {
    mockGetSession.mockResolvedValueOnce({ token: null });
    const ac = new AbortController();
    (global.fetch as jest.Mock).mockImplementationOnce((_url: string, init: RequestInit) => {
      const headers = init.headers as Headers;
      expect(headers.has('Authorization')).toBe(false);
      expect(headers.has('Content-Type')).toBe(false);
      ac.abort();
      expect(init.signal?.aborted).toBe(true);
      return Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    });
    const form = new FormData();
    await expect(apiRequest('/upload', { method: 'POST', body: form, signal: ac.signal })).rejects.toMatchObject({
      code: 'UNKNOWN',
    });
  });

  it('aborts request automatically when the 15s timeout timer fires', async () => {
    jest.useFakeTimers();
    try {
      let capturedSignal: AbortSignal | undefined;
      (global.fetch as jest.Mock).mockImplementationOnce((_url: string, init: RequestInit) => {
        capturedSignal = init.signal as AbortSignal;
        return new Promise((_resolve, reject) => {
          capturedSignal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        });
      });
      const assertion = expect(apiRequest('/hung', { skipCache: true })).rejects.toMatchObject({ code: 'TIMEOUT' });
      await jest.advanceTimersByTimeAsync(15000);
      await assertion;
      expect(capturedSignal?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
