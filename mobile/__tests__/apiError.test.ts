/**
 * @file apiError.test.ts
 * @description Unit tests for ApiError metadata flags and HTTP/ProblemDetail error extraction.
 */

import { ApiError, extractErrorDetails } from '../services/api/apiError';

describe('ApiError', () => {
  it('sets defaults and derived flags accurately', () => {
    const base = new ApiError({ message: 'Oops' });
    expect(base.name).toBe('ApiError');
    expect(base.status).toBe(0);
    expect(base.code).toBe('UNKNOWN');
    expect(base.method).toBe('GET');
    expect(base.isTimeout).toBe(false);
    expect(base.isNetworkError).toBe(false);
    expect(base.isUnauthorized).toBe(false);

    const timeout = new ApiError({ message: 'Timed out', code: 'TIMEOUT', status: 504 });
    expect(timeout.isTimeout).toBe(true);

    const net = new ApiError({ message: 'Offline', code: 'NETWORK_OFFLINE' });
    expect(net.isNetworkError).toBe(true);

    const unauth = new ApiError({ message: 'Expired', code: 'UNAUTHORIZED', status: 401 });
    expect(unauth.isUnauthorized).toBe(true);
  });
});

describe('extractErrorDetails', () => {
  it('prefers message, detail, error, then title from JSON payloads', () => {
    expect(extractErrorDetails(JSON.stringify({ message: ' Bad input ' }), 400).message).toBe(
      'Bad input'
    );
    expect(extractErrorDetails(JSON.stringify({ detail: 'Missing id' }), 404).message).toBe(
      'Missing id'
    );
    expect(extractErrorDetails(JSON.stringify({ error: 'Denied' }), 403).message).toBe('Denied');
    expect(extractErrorDetails(JSON.stringify({ title: 'Server Down' }), 500).message).toBe(
      'Server Down'
    );
  });

  it('extracts array-based and object-based validation errors', () => {
    const arrRes = extractErrorDetails(
      JSON.stringify({
        message: 'Validation failed',
        errors: [
          null,
          { field: 'amount', defaultMessage: 'must be positive' },
          { field: 'date', defaultMessage: 'is required' },
        ],
      }),
      400
    );
    expect(arrRes.code).toBe('VALIDATION_ERROR');
    expect(arrRes.validationErrors).toEqual({
      amount: 'must be positive',
      date: 'is required',
    });
    expect(arrRes.message).toBe('Validation failed: must be positive, is required');

    const objRes = extractErrorDetails(
      JSON.stringify({
        errors: { email: 'invalid email', ignored: 123 },
      }),
      400
    );
    expect(objRes.code).toBe('VALIDATION_ERROR');
    expect(objRes.validationErrors).toEqual({ email: 'invalid email' });
    expect(objRes.message).toBe('invalid email');

    const dupRes = extractErrorDetails(
      JSON.stringify({
        message: 'invalid email',
        errors: { email: 'invalid email' },
      }),
      400
    );
    expect(dupRes.message).toBe('invalid email');
  });

  it('uses short plain text responses and ignores HTML bodies', () => {
    expect(extractErrorDetails('Plain failure text', 500).message).toBe('Plain failure text');
    expect(extractErrorDetails('<!DOCTYPE html><html>err</html>', 502).message).toBe(
      'The server is briefly unavailable (502). Please try again in a moment.'
    );
    expect(extractErrorDetails('', 503).message).toContain('(503)');
    expect(extractErrorDetails('', 504).message).toContain('(504)');
  });

  it('maps HTTP status codes to default user-friendly messages and codes', () => {
    expect(extractErrorDetails('', 400).code).toBe('UNKNOWN');
    expect(extractErrorDetails('', 401).code).toBe('UNAUTHORIZED');
    expect(extractErrorDetails('', 403).code).toBe('FORBIDDEN');
    expect(extractErrorDetails('', 404).code).toBe('NOT_FOUND');
    expect(extractErrorDetails('', 409).code).toBe('VALIDATION_ERROR');
    expect(extractErrorDetails('', 413).code).toBe('VALIDATION_ERROR');
    expect(extractErrorDetails('', 429).code).toBe('SERVER_ERROR');
    expect(extractErrorDetails('', 503).code).toBe('DATABASE_WARMUP');
    expect(extractErrorDetails('', 502).code).toBe('SERVER_ERROR');
    expect(extractErrorDetails('', 504).code).toBe('SERVER_ERROR');
    expect(extractErrorDetails('', 500).code).toBe('SERVER_ERROR');
    expect(extractErrorDetails('', 418)).toMatchObject({
      code: 'UNKNOWN',
      message: 'Server returned error (418).',
    });
  });
});
