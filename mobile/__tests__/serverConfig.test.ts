/**
 * @file serverConfig.test.ts
 * @description Unit tests for backend URL validation, custom server persistence,
 * cache/native sync, and safe avatar URL resolution.
 */

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock('../../modules/notification-capture', () => ({
  __esModule: true,
  default: { setCaptureBaseUrl: jest.fn() },
}));
jest.mock('../services/api/apiCache', () => ({
  invalidateApiCache: jest.fn(),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import nativeCapture from '../modules/notification-capture';
import { invalidateApiCache } from '../services/api/apiCache';
import {
  getCustomServerUrl,
  getEffectiveApiBaseUrl,
  resolveAvatarUrl,
  setCustomServerUrl,
} from '../services/api/serverConfig';

const mockAsync = AsyncStorage as unknown as {
  getItem: jest.Mock;
  setItem: jest.Mock;
  removeItem: jest.Mock;
};
const mockNative = nativeCapture as unknown as { setCaptureBaseUrl: jest.Mock };
const mockCache = invalidateApiCache as unknown as jest.Mock;

beforeEach(async () => {
  jest.clearAllMocks();
  mockAsync.getItem.mockResolvedValue(null);
  mockAsync.setItem.mockResolvedValue(undefined);
  mockAsync.removeItem.mockResolvedValue(undefined);
  await setCustomServerUrl(null);
  jest.clearAllMocks();
});

describe('custom server URL validation & persistence', () => {
  it('validates HTTPS and loopback HTTP URLs, appends /api, and syncs native/cache', async () => {
    await setCustomServerUrl('https://my.server.com///');
    expect(getEffectiveApiBaseUrl()).toBe('https://my.server.com/api');
    expect(mockCache).toHaveBeenCalledTimes(1);
    expect(mockNative.setCaptureBaseUrl).toHaveBeenCalledWith('https://my.server.com/api');
    expect(mockAsync.setItem).toHaveBeenCalledWith(
      'custom_server_base_url',
      'https://my.server.com/api'
    );

    await setCustomServerUrl('http://localhost:8080/api');
    expect(getEffectiveApiBaseUrl()).toBe('http://localhost:8080/api');
  });

  it('rejects malformed, credentialed, query/fragment, and non-local HTTP URLs', async () => {
    await expect(setCustomServerUrl('not-a-url')).rejects.toThrow(/valid absolute URL/i);
    await expect(setCustomServerUrl('https://u:p@example.com')).rejects.toThrow(/credentials/i);
    await expect(setCustomServerUrl('https://example.com?a=1')).rejects.toThrow(/query/i);
    await expect(setCustomServerUrl('http://example.com')).rejects.toThrow(/HTTPS/i);
  });

  it('loads valid persisted URL into memory and cleans invalid persisted values', async () => {
    mockAsync.getItem.mockResolvedValueOnce('https://saved.example.com');
    expect(await getCustomServerUrl()).toBe('https://saved.example.com/api');
    expect(await getCustomServerUrl()).toBe('https://saved.example.com/api');
    expect(mockAsync.getItem).toHaveBeenCalledTimes(1);

    await setCustomServerUrl(null);
    mockAsync.getItem.mockResolvedValueOnce('http://bad.example.com');
    expect(await getCustomServerUrl()).toBeNull();
    expect(mockAsync.removeItem).toHaveBeenCalledWith('custom_server_base_url');
  });
});

describe('resolveAvatarUrl', () => {
  it('accepts safe data URIs, HTTPS/loopback URLs, and relative paths while rejecting unsafe schemes', () => {
    expect(resolveAvatarUrl(null)).toBeNull();
    expect(resolveAvatarUrl('   ')).toBeNull();
    const dataUri = 'data:image/png;base64,iVBORw0KGgo=';
    expect(resolveAvatarUrl(dataUri)).toBe(dataUri);
    expect(resolveAvatarUrl('https://cdn.example.com/a.png')).toBe('https://cdn.example.com/a.png');
    expect(resolveAvatarUrl('http://127.0.0.1:8080/a.png')).toBe('http://127.0.0.1:8080/a.png');
    expect(resolveAvatarUrl('http://evil.example.com/a.png')).toBeNull();
    expect(resolveAvatarUrl('//evil.example.com/a.png')).toBeNull();
    expect(resolveAvatarUrl('javascript:alert(1)')).toBeNull();
    expect(resolveAvatarUrl('/api/users/3/avatar')).toMatch(/\/api\/users\/3\/avatar$/);
  });
});
