/**
 * @file errorMessage.test.ts
 * @description Unit tests for user-friendly error message normalization, technical
 * pattern sanitization, truncation, and retryability classification.
 */

jest.mock('../services/api', () => {
  class MockApiError extends Error {
    code?: string;
    status: number;
    constructor(opts: { message: string; code?: string; status?: number }) {
      super(opts.message);
      this.code = opts.code;
      this.status = opts.status ?? 0;
    }
  }
  return { ApiError: MockApiError };
});

import { ApiError } from '../services/api';
import { getErrorMessage, isRetryableError, sanitizeErrorString } from '../utils/errorMessage';

const makeApiError = (message: string, code?: string, status?: number) =>
  new (ApiError as unknown as new (o: { message: string; code?: string; status?: number }) => Error)({
    message,
    code,
    status,
  });

describe('getErrorMessage', () => {
  it('maps ApiError codes and HTTP statuses to friendly copy', () => {
    expect(getErrorMessage(makeApiError('x', 'NETWORK_OFFLINE', 0), 'fb')).toMatch(/internet/i);
    expect(getErrorMessage(makeApiError('x', 'TIMEOUT', 0), 'fb')).toMatch(/too long/i);
    expect(getErrorMessage(makeApiError('x', 'DATABASE_WARMUP', 503), 'fb')).toMatch(/waking up/i);
    expect(getErrorMessage(makeApiError('Slow down a bit', undefined, 429), 'fb')).toBe('Slow down a bit');
    expect(getErrorMessage(makeApiError('Too many requests', undefined, 429), 'fb')).toMatch(/too many attempts/i);
    expect(getErrorMessage(makeApiError('big', undefined, 413), 'fb')).toMatch(/too large/i);
    expect(getErrorMessage(makeApiError('Token expired', undefined, 401), 'fb')).toMatch(/session ended/i);
    expect(getErrorMessage(makeApiError('Custom error', undefined, 400), 'fb')).toBe('Custom error');
  });

  it('handles generic Error, message-like object, and non-error fallback', () => {
    expect(getErrorMessage(new Error('Failed to fetch'), 'fb')).toMatch(/internet/i);
    expect(getErrorMessage({ message: 'Bad credentials' }, 'fb')).toMatch(/doesn’t match/i);
    expect(getErrorMessage(null, 'Fallback msg')).toBe('Fallback msg');
  });
});

describe('sanitizeErrorString & isRetryableError', () => {
  it('sanitizes HTML/Java leaks, trims blanks, and truncates long messages', () => {
    expect(sanitizeErrorString('   ', 'fb')).toBe('fb');
    expect(sanitizeErrorString('<html>502</html>', 'fb')).toMatch(/unavailable/i);
    expect(sanitizeErrorString('java.sql.SQLException', 'fb')).toMatch(/our side/i);
    const longMsg = 'a'.repeat(300);
    expect(sanitizeErrorString(longMsg, 'fb').length).toBe(258);
  });

  it('classifies retryable ApiError and network Error instances', () => {
    expect(isRetryableError(makeApiError('x', 'NETWORK_OFFLINE', 0))).toBe(true);
    expect(isRetryableError(makeApiError('x', 'UNKNOWN', 502))).toBe(true);
    expect(isRetryableError(makeApiError('x', 'UNKNOWN', 400))).toBe(false);
    expect(isRetryableError(new Error('Request timed out'))).toBe(true);
    expect(isRetryableError(new Error('Validation failed'))).toBe(false);
    expect(isRetryableError('not an error')).toBe(false);
  });
});
