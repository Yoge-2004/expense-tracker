/**
 * @file sessionStore.test.ts
 * @description Unit tests for session persistence (memory vs SecureStore), JWT expiry
 * parsing (including pure-JS base64url fallback), expiry listener pub/sub, and session clearing.
 */

jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    clearCaptureSession: jest.fn(),
    setCaptureSession: jest.fn(),
  },
}));
jest.mock('../services/api/apiCache', () => ({
  invalidateApiCache: jest.fn(),
}));
jest.mock('../services/api/serverConfig', () => ({
  getEffectiveApiBaseUrl: jest.fn(() => 'https://api.example.com'),
}));
jest.mock('../services/api/secureStorage', () => ({
  TOKEN_KEY: 'auth_token',
  USER_ID_KEY: 'user_id',
  NAME_KEY: 'user_name',
  PHOTO_KEY: 'user_photo',
  rawStorageDelete: jest.fn(),
  rawStorageGet: jest.fn(),
  safeStorageDelete: jest.fn(),
  safeStorageSet: jest.fn(),
  serializedStorageOp: jest.fn((op: () => Promise<unknown>) => op()),
}));

import nativeCapture from '../modules/notification-capture';
import { invalidateApiCache } from '../services/api/apiCache';
import * as sec from '../services/api/secureStorage';
import {
  clearSession,
  getSession,
  isJwtExpired,
  notifySessionExpired,
  saveSession,
  subscribeSessionExpired,
} from '../services/api/sessionStore';

const mockNative = nativeCapture as unknown as {
  clearCaptureSession: jest.Mock;
  setCaptureSession: jest.Mock;
};
const mockCache = invalidateApiCache as unknown as jest.Mock;
const mockSec = sec as unknown as {
  rawStorageDelete: jest.Mock;
  rawStorageGet: jest.Mock;
  safeStorageDelete: jest.Mock;
  safeStorageSet: jest.Mock;
};

function makeJwt(payload: Record<string, unknown>): string {
  const b64 = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${b64({ alg: 'HS256' })}.${b64(payload)}.sig`;
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSec.rawStorageDelete.mockResolvedValue(undefined);
  mockSec.safeStorageDelete.mockResolvedValue(undefined);
  mockSec.safeStorageSet.mockResolvedValue(undefined);
  mockSec.rawStorageGet.mockResolvedValue(null);
  await clearSession();
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('session expiry pub/sub', () => {
  it('notifies subscribers, isolates thrown listener errors, and unsubscribes', () => {
    const good = jest.fn();
    const bad = jest.fn(() => {
      throw new Error('listener fail');
    });
    const unsub1 = subscribeSessionExpired(bad);
    const unsub2 = subscribeSessionExpired(good);
    notifySessionExpired();
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
    unsub1();
    unsub2();
    notifySessionExpired();
    expect(good).toHaveBeenCalledTimes(1);
  });
});

describe('isJwtExpired', () => {
  it('detects expired vs valid tokens and ignores malformed, non-JSON, or exp-less JWTs', () => {
    const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
    const badJson = `hdr.${Buffer.from('not-json').toString('base64url')}.sig`;
    expect(isJwtExpired(expired)).toBe(true);
    expect(isJwtExpired(valid)).toBe(false);
    expect(isJwtExpired(null)).toBe(false);
    expect(isJwtExpired('not-a-jwt')).toBe(false);
    expect(isJwtExpired('a.!!!.c')).toBe(false);
    expect(isJwtExpired(badJson)).toBe(false);
    expect(isJwtExpired(makeJwt({ sub: '1' }))).toBe(false);
  });

  it('decodes JWT payload via pure-JS fallback when atob is unavailable and without TextDecoder', () => {
    const origAtob = globalThis.atob;
    const origDecoder = globalThis.TextDecoder;
    const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });

    try {
      (globalThis as unknown as { TextDecoder?: unknown }).TextDecoder = undefined;
      expect(isJwtExpired(expired)).toBe(true);

      (globalThis as unknown as { atob?: unknown }).atob = undefined;
      expect(isJwtExpired(expired)).toBe(true);
      expect(isJwtExpired(valid)).toBe(false);
      expect(isJwtExpired('a.!!!.c')).toBe(false);
    } finally {
      (globalThis as unknown as { atob?: unknown }).atob = origAtob;
      (globalThis as unknown as { TextDecoder?: unknown }).TextDecoder = origDecoder;
    }
  });
});

describe('saveSession, getSession, and clearSession', () => {
  it('stores ephemeral sessions in memory and clears expired memory sessions with notification', async () => {
    const onExpired = jest.fn();
    const unsub = subscribeSessionExpired(onExpired);
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });

    await saveSession(valid, 'u1', '', null, false);
    expect(mockNative.clearCaptureSession).toHaveBeenCalled();
    expect(await getSession()).toEqual({ token: valid, userId: 'u1', name: 'Tracker', photo: null });

    const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    await saveSession(expired, 'u1', 'Alex', 'https://p/1.png', false);
    expect(await getSession()).toEqual({ token: null, userId: null, name: null, photo: null });
    expect(onExpired).toHaveBeenCalledTimes(1);
    unsub();
  });

  it('persists sessions to SecureStore with or without photo and syncs native capture', async () => {
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
    await saveSession(valid, 'u2', 'Sam', 'https://img/a.png', true);
    expect(mockSec.safeStorageSet).toHaveBeenCalledWith('auth_token', valid);
    expect(mockSec.safeStorageSet).toHaveBeenCalledWith('user_photo', 'https://img/a.png');
    expect(mockNative.setCaptureSession).toHaveBeenCalledWith('https://api.example.com', 'u2', valid);

    await saveSession(valid, 'u2', 'Sam', null, true);
    expect(mockSec.safeStorageDelete).toHaveBeenCalledWith('user_photo');
  });

  it('reads persisted valid session and purges expired persisted session', async () => {
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
    mockSec.rawStorageGet
      .mockResolvedValueOnce(valid)
      .mockResolvedValueOnce('u3')
      .mockResolvedValueOnce('Pat')
      .mockResolvedValueOnce(null);
    expect(await getSession()).toEqual({ token: valid, userId: 'u3', name: 'Pat', photo: null });

    const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    const onExpired = jest.fn();
    const unsub = subscribeSessionExpired(onExpired);
    mockSec.rawStorageGet
      .mockResolvedValueOnce(expired)
      .mockResolvedValueOnce('u3')
      .mockResolvedValueOnce('Pat')
      .mockResolvedValueOnce(null);
    expect(await getSession()).toEqual({ token: null, userId: null, name: null, photo: null });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(mockCache).toHaveBeenCalled();
    unsub();
  });

  it('wraps storage errors in ApiError during saveSession', async () => {
    mockSec.safeStorageSet.mockRejectedValueOnce(new Error('disk err'));
    await expect(saveSession('tok', 'u4', 'Lee', null, true)).rejects.toThrow(
      'Could not securely save authentication credentials.'
    );
  });
});
