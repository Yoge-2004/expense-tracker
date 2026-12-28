/**
 * @file secureStorageCoverage.test.ts
 * @description Unit tests for secureStorage across native SecureStore, AsyncStorage fallback, and web storage.
 */

const mockSecureStore = {
  setItemAsync: jest.fn(),
  getItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
};
const mockAsyncStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
};

jest.mock('expo-secure-store', () => ({
  setItemAsync: (...args: unknown[]) => mockSecureStore.setItemAsync(...args),
  getItemAsync: (...args: unknown[]) => mockSecureStore.getItemAsync(...args),
  deleteItemAsync: (...args: unknown[]) => mockSecureStore.deleteItemAsync(...args),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: unknown[]) => mockAsyncStorage.getItem(...args),
    setItem: (...args: unknown[]) => mockAsyncStorage.setItem(...args),
    removeItem: (...args: unknown[]) => mockAsyncStorage.removeItem(...args),
  },
}));

import { Platform } from 'react-native';
import {
  persistSavedTheme,
  readSavedTheme,
  safeStorageDelete,
  safeStorageGet,
  safeStorageSet,
  TOKEN_KEY,
} from '../services/api/secureStorage';

describe('secureStorage', () => {
  const origOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'debug').mockImplementation(() => {});
    mockSecureStore.setItemAsync.mockResolvedValue(undefined);
    mockSecureStore.getItemAsync.mockResolvedValue(null);
    mockSecureStore.deleteItemAsync.mockResolvedValue(undefined);
    mockAsyncStorage.getItem.mockResolvedValue(null);
    mockAsyncStorage.setItem.mockResolvedValue(undefined);
    mockAsyncStorage.removeItem.mockResolvedValue(undefined);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    jest.restoreAllMocks();
  });

  it('uses SecureStore on native, rejects sensitive fallback writes, and falls back for non-sensitive keys', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });

    await safeStorageSet('user_name', 'Sam');
    expect(mockSecureStore.setItemAsync).toHaveBeenCalledWith('user_name', 'Sam');

    // Sensitive key fails without falling back to AsyncStorage
    mockSecureStore.setItemAsync.mockRejectedValueOnce(new Error('keystore down'));
    await expect(safeStorageSet(TOKEN_KEY, 'secret')).rejects.toThrow('keystore down');
    expect(mockAsyncStorage.setItem).not.toHaveBeenCalled();

    // Non-sensitive key falls back to AsyncStorage
    mockSecureStore.setItemAsync.mockRejectedValueOnce(new Error('keystore down'));
    await safeStorageSet('user_name', 'Fallback');
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith('fallback_user_name', 'Fallback');

    // Both fail -> throws
    mockSecureStore.setItemAsync.mockRejectedValueOnce(new Error('s1'));
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('a1'));
    await expect(safeStorageSet('user_name', 'Fail')).rejects.toThrow('a1');
  });

  it('reads and deletes keys safely across SecureStore and fallback storage', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });

    mockSecureStore.getItemAsync.mockResolvedValueOnce('jwt');
    expect(await safeStorageGet(TOKEN_KEY)).toBe('jwt');

    // Sensitive key never reads AsyncStorage fallback
    mockSecureStore.getItemAsync.mockRejectedValueOnce(new Error('read err'));
    expect(await safeStorageGet(TOKEN_KEY)).toBeNull();
    expect(mockAsyncStorage.getItem).not.toHaveBeenCalled();

    // Non-sensitive key reads fallback when SecureStore misses
    mockSecureStore.getItemAsync.mockResolvedValueOnce(null);
    mockAsyncStorage.getItem.mockResolvedValueOnce('fb-val');
    expect(await safeStorageGet('user_name')).toBe('fb-val');

    // Fallback read error returns null
    mockSecureStore.getItemAsync.mockResolvedValueOnce(null);
    mockAsyncStorage.getItem.mockRejectedValueOnce(new Error('fb err'));
    expect(await safeStorageGet('user_name')).toBeNull();

    // Delete ignores errors on both stores
    mockSecureStore.deleteItemAsync.mockRejectedValueOnce(new Error('del1'));
    mockAsyncStorage.removeItem.mockRejectedValueOnce(new Error('del2'));
    await expect(safeStorageDelete('user_name')).resolves.toBeUndefined();
  });

  it('supports web localStorage and in-memory fallback when localStorage throws', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const g = globalThis as unknown as Record<string, unknown>;
    const origLS = g.localStorage;
    const store = new Map<string, string>();

    try {
      g.localStorage = {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      };
      await safeStorageSet('web_k', 'v1');
      expect(await safeStorageGet('web_k')).toBe('v1');
      await safeStorageDelete('web_k');
      expect(await safeStorageGet('web_k')).toBeNull();

      // Throw path uses in-memory fallback
      g.localStorage = {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
        removeItem: () => {
          throw new Error('blocked');
        },
      };
      await safeStorageSet('mem_k', 'v2');
      expect(await safeStorageGet('mem_k')).toBe('v2');
      await safeStorageDelete('mem_k');
      expect(await safeStorageGet('mem_k')).toBeNull();
    } finally {
      g.localStorage = origLS;
    }
  });

  it('reads and persists theme with fallback and error swallowing', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });

    mockAsyncStorage.getItem.mockResolvedValueOnce('dark');
    expect(await readSavedTheme()).toBe('dark');

    mockAsyncStorage.getItem.mockRejectedValueOnce(new Error('direct fail'));
    mockSecureStore.getItemAsync.mockResolvedValueOnce('light');
    expect(await readSavedTheme()).toBe('light');

    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    mockSecureStore.getItemAsync.mockResolvedValueOnce(null);
    expect(await readSavedTheme()).toBeNull();

    await persistSavedTheme('dark');
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith('app_theme', 'dark');
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('write fail'));
    await expect(persistSavedTheme('light')).resolves.toBeUndefined();
  });
});
