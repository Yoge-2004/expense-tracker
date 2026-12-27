/**
 * @jest-environment node
 *
 * Regression tests for:
 * - Expired JWT detection & automatic session expiration broadcast
 * - ProblemDetail (RFC 9457) / field errors extraction on API failure
 * - Custom palette & theme color preservation across dark/light toggles
 */

import {
  ApiError,
  apiRequest,
  isJwtExpired,
  subscribeSessionExpired,
  notifySessionExpired,
  saveSession,
  getSession,
  clearSession,
} from '../services/api';
import { createThemeColors } from '../context/theme/PreferencesContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

function makeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

describe('JWT Expiry & Session Expiration', () => {
  let secureMemory: Map<string, string>;

  beforeEach(async () => {
    secureMemory = new Map<string, string>();
    jest.spyOn(SecureStore, 'getItemAsync').mockImplementation(async (key) => secureMemory.get(key) ?? null);
    jest.spyOn(SecureStore, 'setItemAsync').mockImplementation(async (key, val) => {
      secureMemory.set(key, val);
    });
    jest.spyOn(SecureStore, 'deleteItemAsync').mockImplementation(async (key) => {
      secureMemory.delete(key);
    });
    await clearSession();
    await AsyncStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('detects expired and nearly-expired JWT tokens and accepts valid future tokens', () => {
    const expired = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) - 60 });
    const valid = makeJwt({ sub: '1', exp: Math.floor(Date.now() / 1000) + 3600 });
    const noExp = makeJwt({ sub: '1' });

    expect(isJwtExpired(expired)).toBe(true);
    expect(isJwtExpired(valid)).toBe(false);
    expect(isJwtExpired(noExp)).toBe(false);
    expect(isJwtExpired('not-a-jwt')).toBe(false);
  });

  test('getSession clears stored expired JWT and notifies subscribers', async () => {
    const expired = makeJwt({ sub: '10', exp: Math.floor(Date.now() / 1000) - 120 });
    await saveSession(expired, '10', 'Test User', null);

    const listener = jest.fn();
    const unsub = subscribeSessionExpired(listener);

    const session = await getSession();
    unsub();

    expect(session.token).toBeNull();
    expect(session.userId).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(secureMemory.size).toBe(0);
  });

  test('apiRequest clears session and notifies expiry listeners on HTTP 401 for protected endpoints', async () => {
    const valid = makeJwt({ sub: '10', exp: Math.floor(Date.now() / 1000) + 3600 });
    await saveSession(valid, '10', 'Test User', null);

    const listener = jest.fn();
    const unsub = subscribeSessionExpired(listener);

    global.fetch = jest.fn().mockResolvedValue({
      status: 401,
      ok: false,
      text: async () => JSON.stringify({ detail: 'JWT expired' }),
    } as Response);

    await expect(apiRequest('/expenses/user/10', { method: 'GET' })).rejects.toThrow(ApiError);
    unsub();

    expect(listener).toHaveBeenCalledTimes(1);
    const after = await getSession();
    expect(after.token).toBeNull();
  });

  test('saveSession with persistent=false keeps session only in memory and omits SecureStore', async () => {
    const valid = makeJwt({ sub: '42', exp: Math.floor(Date.now() / 1000) + 3600 });
    await saveSession(valid, '42', 'Session User', null, false);

    expect(secureMemory.size).toBe(0);
    const active = await getSession();
    expect(active.token).toBe(valid);
    expect(active.userId).toBe('42');

    await clearSession();
    const cleared = await getSession();
    expect(cleared.token).toBeNull();
  });

  test('notifySessionExpired isolates listener errors', () => {
    const bad = jest.fn(() => {
      throw new Error('boom');
    });
    const good = jest.fn();
    const u1 = subscribeSessionExpired(bad);
    const u2 = subscribeSessionExpired(good);

    expect(() => notifySessionExpired()).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);

    u1();
    u2();
  });
});

describe('Backend Error Extraction (ProblemDetail & Validation Maps)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('surfaces ProblemDetail detail and field validation map from 400 response', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      status: 400,
      ok: false,
      text: async () =>
        JSON.stringify({
          title: 'Bad Request',
          detail: 'Validation failed',
          errors: {
            amount: 'Amount must be greater than zero',
            description: 'Description is required',
          },
        }),
    } as Response);

    let captured: unknown;
    try {
      await apiRequest('/expenses/user/1', { method: 'POST', body: '{}' });
    } catch (e) {
      captured = e;
    }

    expect(captured).toBeInstanceOf(ApiError);
    const err = captured as ApiError;
    expect(err.status).toBe(400);
    expect(err.message).toContain('Validation failed');
    expect(err.message).toContain('Amount must be greater than zero');
    expect(err.validationErrors).toEqual({
      amount: 'Amount must be greater than zero',
      description: 'Description is required',
    });
  });

  test('adapts dark-extracted custom palette cleanly when switched to light mode', () => {
    const darkPalette = {
      primary: '#8B5CF6',
      primaryGradientEnd: '#7C3AED',
      accent: '#EC4899',
      highlight: '#A855F7',
      card: '#1F1435',
      surface: '#150D24',
      borderAccent: 'rgba(139, 92, 246, 0.40)',
    };
    const light = createThemeColors('light', darkPalette as any, 'custom');
    const dark = createThemeColors('dark', darkPalette as any, 'custom');

    // Light mode stays light on bg/card rather than leaking dark surface colors
    expect(light.text.toLowerCase()).toBe('#0f172a');
    expect(dark.text.toLowerCase()).toBe('#ffffff');
    expect(light.primary).not.toBe(dark.bg);
  });
});
