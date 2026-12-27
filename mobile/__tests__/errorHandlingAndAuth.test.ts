/**
 * @file errorHandlingAndAuth.test.ts
 * @description Tests friendly error normalization, retry classification, smart password strength
 * evaluation, email/username validators, smart Activity search operators, ErrorBoundary, and
 * clean instantiation of Login / Register / Forgot Password screens.
 */

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));

import React from 'react';
import { ApiError } from '../services/api';
import { getErrorMessage, isRetryableError, sanitizeErrorString } from '../utils/errorMessage';
import {
  evaluatePasswordStrength,
  isValidEmailFormat,
  isValidUsernameFormat,
  parseSmartSearch,
} from '../utils/ledger/smartEntry';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Colors } from '../constants/theme';

describe('Friendly error normalization', () => {
  it('converts offline and timeout ApiError into calm actionable text', () => {
    const offline = new ApiError({ message: 'Failed to fetch', code: 'NETWORK_OFFLINE', status: 0 });
    expect(getErrorMessage(offline, 'fallback')).toContain('internet connection');
    expect(isRetryableError(offline)).toBe(true);

    const timeout = new ApiError({ message: 'Aborted', code: 'TIMEOUT', status: 0 });
    expect(getErrorMessage(timeout, 'fallback')).toContain('too long');
    expect(isRetryableError(timeout)).toBe(true);
  });

  it('handles 503 warm-up, 429 rate-limit, 413 payload, and 401 expiry cleanly', () => {
    expect(getErrorMessage(new ApiError({ message: '', code: 'DATABASE_WARMUP', status: 503 }), 'fb')).toContain('waking up');
    expect(getErrorMessage(new ApiError({ message: 'rate limit exceeded', status: 429 }), 'fb')).toContain('Too many attempts');
    expect(getErrorMessage(new ApiError({ message: 'max upload size', status: 413 }), 'fb')).toContain('too large');
    expect(getErrorMessage(new ApiError({ message: 'JWT expired', status: 401 }), 'fb')).toContain('session ended');
    expect(isRetryableError(new ApiError({ message: 'bad', status: 400 }))).toBe(false);
    expect(isRetryableError(new ApiError({ message: 'down', status: 500 }))).toBe(true);
  });

  it('strips leaked HTML, JSON parse noise, and Java exception prefixes', () => {
    expect(sanitizeErrorString('<!DOCTYPE html><html>502 Bad Gateway</html>', 'fb')).toContain('briefly unavailable');
    expect(sanitizeErrorString('java.lang.NullPointerException: foo', 'fb')).toContain('our side');
    expect(sanitizeErrorString('SyntaxError: JSON Parse error: Unexpected EOF', 'fb')).toContain('unexpected reply');
    expect(sanitizeErrorString('Bad credentials', 'fb')).toContain('doesn’t match');
    expect(getErrorMessage(null, 'Custom fallback')).toBe('Custom fallback');
  });
});

describe('Smart auth validators and password strength meter', () => {
  it('validates emails and usernames accurately', () => {
    expect(isValidEmailFormat('asha.demo@example.com')).toBe(true);
    expect(isValidEmailFormat('not-an-email')).toBe(false);
    expect(isValidUsernameFormat('asha_rao.99')).toBe(true);
    expect(isValidUsernameFormat('a')).toBe(false);
    expect(isValidUsernameFormat('bad name!')).toBe(false);
  });

  it('rates password strength across short, weak, fair, strong, and very strong tiers', () => {
    expect(evaluatePasswordStrength('').score).toBe(0);
    expect(evaluatePasswordStrength('abc').label).toBe('Too short');
    expect(evaluatePasswordStrength('abcdef').label).toBe('Weak');
    expect(evaluatePasswordStrength('abc123').label).toBe('Fair');
    expect(evaluatePasswordStrength('Abc12345').label).toBe('Strong');
    expect(evaluatePasswordStrength('StrongPass!2026').label).toBe('Very strong');
  });
});

describe('Smart Activity search parser', () => {
  it('extracts numeric operators alongside keyword text', () => {
    expect(parseSmartSearch('food >300')).toEqual({
      text: 'food',
      minAmount: 300.0001,
      maxAmount: undefined,
    });
    expect(parseSmartSearch('>=₹1,000 <=5000')).toEqual({
      text: '',
      minAmount: 1000,
      maxAmount: 5000,
    });
    expect(parseSmartSearch('<200 coffee')).toEqual({
      text: 'coffee',
      minAmount: undefined,
      maxAmount: 199.9999,
    });
    expect(parseSmartSearch('Metro pass')).toEqual({
      text: 'metro pass',
      minAmount: undefined,
      maxAmount: undefined,
    });
  });
});

describe('ErrorBoundary & auth screen instantiation', () => {
  it('instantiates ErrorBoundary in both full-screen and compact section modes', () => {
    const full = React.createElement(ErrorBoundary, {
      colors: Colors.dark,
      children: React.createElement(React.Fragment),
    });
    expect(full).toBeDefined();

    const compact = React.createElement(ErrorBoundary, {
      compact: true,
      sectionName: 'analytics charts',
      colors: Colors.light,
      children: React.createElement(React.Fragment),
    });
    expect(compact.props.compact).toBe(true);
    expect(compact.props.sectionName).toBe('analytics charts');
  });

  it('derives error state safely when a child throws', () => {
    const err = new Error('Chart blew up');
    const state = ErrorBoundary.getDerivedStateFromError(err);
    expect(state.hasError).toBe(true);
    expect(state.error).toBe(err);
  });

  it('exports valid Login, Register, and ForgotPassword screens', () => {
    const LoginScreen = require('../app/login').default;
    const RegisterScreen = require('../app/register').default;
    const ForgotPasswordScreen = require('../app/forgot-password').default;
    expect(typeof LoginScreen).toBe('function');
    expect(typeof RegisterScreen).toBe('function');
    expect(typeof ForgotPasswordScreen).toBe('function');
  });
});
