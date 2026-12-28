/**
 * @file apiHealth.test.ts
 * @description Unit tests for retry backoff, backend health probe (including timeout abort),
 * and architecture metadata fetcher (including timeout abort and offline fallback).
 */

jest.mock('../services/api/serverConfig', () => ({
  getEffectiveApiBaseUrl: () => 'https://api.example.com',
}));

import { ApiError } from '../services/api/apiError';
import {
  checkServerHealth,
  fetchSystemArchitecture,
  waitForRetry,
} from '../services/api/apiHealth';

const mockFetch = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch as unknown as typeof fetch;
});

describe('waitForRetry', () => {
  it('resolves after delay when not aborted', async () => {
    await expect(waitForRetry(1, null, '/expenses', 'GET')).resolves.toBeUndefined();
  });

  it('rejects immediately with ApiError when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(waitForRetry(100, controller.signal, '/health', 'GET')).rejects.toBeInstanceOf(
      ApiError
    );
  });

  it('rejects and clears timer when aborted mid-wait', async () => {
    const controller = new AbortController();
    const promise = waitForRetry(5000, controller.signal, '/expenses', 'POST');
    controller.abort();
    await expect(promise).rejects.toMatchObject({
      message: 'The network request was cancelled.',
      status: 0,
      endpoint: '/expenses',
      method: 'POST',
    });
  });
});

describe('checkServerHealth', () => {
  it('returns true when status or database is UP', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'UP' }),
    });
    expect(await checkServerHealth()).toBe(true);

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'DEGRADED', database: 'UP' }),
    });
    expect(await checkServerHealth()).toBe(true);
  });

  it('returns false on non-OK response, DOWN status, fetch error, or 5s timeout abort', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false });
    expect(await checkServerHealth()).toBe(false);

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: 'DOWN', database: 'DOWN' }),
    });
    expect(await checkServerHealth()).toBe(false);

    mockFetch.mockRejectedValueOnce(new Error('network down'));
    expect(await checkServerHealth()).toBe(false);

    jest.useFakeTimers();
    try {
      mockFetch.mockImplementationOnce(
        (_url: string, opts: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            opts.signal.addEventListener('abort', () => reject(new Error('aborted')));
          })
      );
      const p = checkServerHealth();
      jest.advanceTimersByTime(5000);
      expect(await p).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('fetchSystemArchitecture', () => {
  it('returns live backend spec when response is valid', async () => {
    const spec = {
      springBootVersion: '4.2.1',
      javaVersion: '27',
      javaMajor: '27',
      backendStack: 'Spring Boot 4.2.1 (Java 27)',
      apachePoiVersion: '6.0.0',
      virtualThreads: true,
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => spec,
    });
    expect(await fetchSystemArchitecture()).toEqual(spec);
  });

  it('falls back to baseline metadata on missing field, non-OK, fetch error, or 4s timeout abort', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({}),
    });
    const fallback1 = await fetchSystemArchitecture();
    expect(fallback1.springBootVersion).toBe('4.2.1');
    expect(fallback1.virtualThreads).toBe(true);

    mockFetch.mockResolvedValueOnce({ ok: false });
    const fallback2 = await fetchSystemArchitecture();
    expect(fallback2.javaMajor).toBe('27');

    mockFetch.mockRejectedValueOnce(new Error('offline'));
    const fallback3 = await fetchSystemArchitecture();
    expect(fallback3.apachePoiVersion).toBe('6.0.0');

    jest.useFakeTimers();
    try {
      mockFetch.mockImplementationOnce(
        (_url: string, opts: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            opts.signal.addEventListener('abort', () => reject(new Error('aborted')));
          })
      );
      const p = fetchSystemArchitecture();
      jest.advanceTimersByTime(4000);
      expect((await p).springBootVersion).toBe('4.2.1');
    } finally {
      jest.useRealTimers();
    }
  });
});
