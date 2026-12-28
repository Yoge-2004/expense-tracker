/**
 * @file sessionStoreCoverage.test.ts
 * @description Unit tests for sessionStore targeting full branch coverage.
 */

const mockNativeCapture = {
  setCaptureSession: jest.fn(),
  clearCaptureSession: jest.fn(),
};
const mockStorage = {
  rawStorageGet: jest.fn(),
  rawStorageDelete: jest.fn(),
  safeStorageSet: jest.fn(),
  safeStorageDelete: jest.fn(),
  serializedStorageOp: jest.fn((fn: () => Promise<unknown>) => fn()),
};

jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    setCaptureSession: (...args: unknown[]) => mockNativeCapture.setCaptureSession(...args),
    clearCaptureSession: (...args: unknown[]) => mockNativeCapture.clearCaptureSession(...args),
  },
}));
jest.mock('../services/api/secureStorage', () => ({
  TOKEN_KEY: 'token',
  USER_ID_KEY: 'userId',
  NAME_KEY: 'name',
  PHOTO_KEY: 'photo',
  rawStorageGet: (...args: unknown[]) => mockStorage.rawStorageGet(...args),
  rawStorageDelete: (...args: unknown[]) => mockStorage.rawStorageDelete(...args),
  safeStorageSet: (...args: unknown[]) => mockStorage.safeStorageSet(...args),
  safeStorageDelete: (...args: unknown[]) => mockStorage.safeStorageDelete(...args),
  serializedStorageOp: (fn: () => Promise<unknown>) => mockStorage.serializedStorageOp(fn),
}));
jest.mock('../services/api/serverConfig', () => ({
  getEffectiveApiBaseUrl: () => 'https://api.example.com/api',
}));

import {
  clearSession,
  getSession,
  isJwtExpired,
  notifySessionExpired,
  saveSession,
  subscribeSessionExpired,
} from '../services/api/sessionStore';

function makeJwt(payload: object): string {
  const b64url = (v: string) =>
    Buffer.from(v, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${b64url('{"alg":"HS256"}')}.${b64url(JSON.stringify(payload))}.sig`;
}

describe('sessionStore', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockStorage.rawStorageGet.mockResolvedValue(null);
    mockStorage.rawStorageDelete.mockResolvedValue(undefined);
    mockStorage.safeStorageSet.mockResolvedValue(undefined);
    mockStorage.safeStorageDelete.mockResolvedValue(undefined);
    await clearSession();
    jest.clearAllMocks();
  });

  it('notifies subscribers and isolates listener errors', () => {
    const ok = jest.fn();
    const bad = jest.fn(() => {
      throw new Error('listener boom');
    });
    const unsubBad = subscribeSessionExpired(bad);
    const unsubOk = subscribeSessionExpired(ok);
    notifySessionExpired();
    expect(bad).toHaveBeenCalledTimes(1);
    expect(ok).toHaveBeenCalledTimes(1);

    unsubBad();
    unsubOk();
    notifySessionExpired();
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it('checks JWT expiry with atob, without TextDecoder, and with manual base64url fallback', () => {
    expect(isJwtExpired(null)).toBe(false);
    expect(isJwtExpired('bad.token')).toBe(false);
    expect(isJwtExpired('a.!!!.c')).toBe(false);
    expect(isJwtExpired(makeJwt({ exp: 'not-a-number' }))).toBe(false);
    expect(isJwtExpired('a.' + Buffer.from('not-json').toString('base64url') + '.c')).toBe(false);

    const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
    const padded = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600, pad: 'ab' });
    expect(isJwtExpired(expired)).toBe(true);
    expect(isJwtExpired(valid)).toBe(false);

    const origTextDecoder = globalThis.TextDecoder;
    const origAtob = globalThis.atob;
    try {
      (globalThis as unknown as Record<string, unknown>).TextDecoder = undefined;
      expect(isJwtExpired(expired)).toBe(true);
      (globalThis as unknown as Record<string, unknown>).atob = undefined;
      expect(isJwtExpired(expired)).toBe(true);
      expect(isJwtExpired(valid)).toBe(false);
      expect(isJwtExpired(padded)).toBe(false);
    } finally {
      globalThis.TextDecoder = origTextDecoder;
      globalThis.atob = origAtob;
    }
  });

  it('saves, reads valid/expired, and clears memory and persistent sessions', async () => {
    const expired = makeJwt({ exp: Math.floor(Date.now() / 1000) - 60 });
    const valid = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });

    mockNativeCapture.clearCaptureSession.mockImplementationOnce(() => {
      throw new Error('no native');
    });
    await saveSession(valid, '1', '', null, false);
    expect(await getSession()).toEqual({ token: valid, userId: '1', name: 'Tracker', photo: null });

    const onExpired = jest.fn();
    const unsub = subscribeSessionExpired(onExpired);
    await saveSession(expired, '1', 'A', null, false);
    expect(await getSession()).toEqual({ token: null, userId: null, name: null, photo: null });
    expect(onExpired).toHaveBeenCalledTimes(1);

    mockNativeCapture.setCaptureSession.mockImplementationOnce(() => {
      throw new Error('no native');
    });
    await saveSession(valid, '2', '', 'https://cdn.example.com/p.png');
    expect(mockStorage.safeStorageSet).toHaveBeenCalledWith('photo', 'https://cdn.example.com/p.png');
    await saveSession(valid, '2', 'Sam', null, true);
    expect(mockStorage.safeStorageDelete).toHaveBeenCalledWith('photo');

    mockStorage.rawStorageGet
      .mockResolvedValueOnce(valid)
      .mockResolvedValueOnce('2')
      .mockResolvedValueOnce('Sam')
      .mockResolvedValueOnce(null);
    expect(await getSession()).toEqual({ token: valid, userId: '2', name: 'Sam', photo: null });

    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockStorage.safeStorageSet.mockRejectedValueOnce(new Error('keychain locked'));
    await expect(saveSession(valid, '2', 'Sam', null, true)).rejects.toThrow(
      'Could not securely save authentication credentials.'
    );
    errSpy.mockRestore();

    mockNativeCapture.clearCaptureSession.mockImplementationOnce(() => {
      throw new Error('no native');
    });
    await Promise.all([clearSession(), clearSession()]);
    expect(mockStorage.serializedStorageOp).toHaveBeenCalledTimes(2);

    mockStorage.rawStorageGet
      .mockResolvedValueOnce(expired)
      .mockResolvedValueOnce('9')
      .mockResolvedValueOnce('Old')
      .mockResolvedValueOnce(null);
    mockNativeCapture.clearCaptureSession.mockImplementationOnce(() => {
      throw new Error('no native');
    });
    expect(await getSession()).toEqual({ token: null, userId: null, name: null, photo: null });
    expect(onExpired).toHaveBeenCalledTimes(2);
    unsub();
  });
});
