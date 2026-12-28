/**
 * @file errorMessage.test.ts
 * @description Unit tests for `getErrorMessage`, `sanitizeErrorString`, and `isRetryableError`
 * covering ApiError codes/statuses, technical pattern redaction, truncation, and retryability.
 */

import { ApiError } from '../services/api';
import { getErrorMessage, isRetryableError, sanitizeErrorString } from '../utils/errorMessage';

describe('getErrorMessage', () => {
  const fallback = 'Fallback message';

  it('maps known ApiError codes and HTTP statuses to calm messages', () => {
    expect(getErrorMessage(new ApiError({ message: 'x', code: 'NETWORK_OFFLINE' }), fallback)).toMatch(/internet connection/i);
    expect(getErrorMessage(new ApiError({ message: 'x', code: 'TIMEOUT' }), fallback)).toMatch(/too long/i);
    expect(getErrorMessage(new ApiError({ message: 'x', status: 503 }), fallback)).toMatch(/waking up/i);
    expect(getErrorMessage(new ApiError({ message: 'Wait 10s', status: 429 }), fallback)).toBe('Wait 10s');
    expect(getErrorMessage(new ApiError({ message: 'Too many requests', status: 429 }), fallback)).toMatch(/Too many attempts/i);
    expect(getErrorMessage(new ApiError({ message: 'big', status: 413 }), fallback)).toMatch(/too large/i);
    expect(getErrorMessage(new ApiError({ message: 'Token expired', status: 401 }), fallback)).toMatch(/session ended/i);
    expect(getErrorMessage(new ApiError({ message: 'Custom API message', status: 400 }), fallback)).toBe('Custom API message');
    expect(getErrorMessage(new ApiError({ message: '', status: 400 }), fallback)).toBe(fallback);
  });

  it('sanitizes Error instances, message-bearing objects, and unknown values', () => {
    expect(getErrorMessage(new Error('Failed to fetch'), fallback)).toMatch(/reach the server/i);
    expect(getErrorMessage({ message: 'java.sql.SQLException boom' }, fallback)).toMatch(/our side/i);
    expect(getErrorMessage({ message: '   ' }, fallback)).toBe(fallback);
    expect(getErrorMessage(null, fallback)).toBe(fallback);
    expect(getErrorMessage(42, fallback)).toBe(fallback);
  });
});

describe('sanitizeErrorString', () => {
  it('redacts technical patterns, returns fallback for blank input, and truncates long text', () => {
    expect(sanitizeErrorString('   ', 'fb')).toBe('fb');
    expect(sanitizeErrorString('SyntaxError: Unexpected token <', 'fb')).toMatch(/unexpected reply/i);
    expect(sanitizeErrorString('<!DOCTYPE html><body>502</body>', 'fb')).toMatch(/briefly unavailable/i);
    expect(sanitizeErrorString('Bad credentials', 'fb')).toMatch(/match our records/i);
    const long = 'a'.repeat(300);
    const out = sanitizeErrorString(long, 'fb');
    expect(out.length).toBe(258);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('isRetryableError', () => {
  it('identifies retryable ApiError and network Error instances only', () => {
    expect(isRetryableError(new ApiError({ message: 'x', code: 'NETWORK_OFFLINE' }))).toBe(true);
    expect(isRetryableError(new ApiError({ message: 'x', code: 'TIMEOUT' }))).toBe(true);
    expect(isRetryableError(new ApiError({ message: 'x', code: 'DATABASE_WARMUP' }))).toBe(true);
    expect(isRetryableError(new ApiError({ message: 'x', status: 429 }))).toBe(true);
    expect(isRetryableError(new ApiError({ message: 'x', status: 502 }))).toBe(true);
    expect(isRetryableError(new ApiError({ message: 'x', status: 400 }))).toBe(false);
    expect(isRetryableError(new Error('Network request timed out'))).toBe(true);
    expect(isRetryableError(new Error('Validation failed'))).toBe(false);
    expect(isRetryableError('not an error')).toBe(false);
  });
});
