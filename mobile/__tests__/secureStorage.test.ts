/**
 * @file secureStorage.test.ts
 * @description Unit tests for cross-platform serialized storage, SecureStore/AsyncStorage
 * fallback rules, sensitive credential protection, web fallback, and theme helpers.
 */

jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(),
  getItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' as string },
}));

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  TOKEN_KEY,
  persistSavedTheme,
  rawStorageDelete,
  rawStorageGet,
  readSavedTheme,
  safeStorageDelete,
  safeStorageGet,
  safeStorageSet,
  serializedStorageOp,
} from '../services/api/secureStorage';

const mockSecure = SecureStore as unknown as {
  setItemAsync: jest.Mock;
  getItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
};
const mockAsync = AsyncStorage as unknown as {
  getItem: jest.Mock;
  setItem: jest.Mock;
  removeItem: jest.Mock;
};
const mockPlatform = Platform as unknown as { OS: string };

const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockSecure.setItemAsync.mockResolvedValue(undefined);
  mockSecure.getItemAsync.mockResolvedValue(null);
  mockSecure.deleteItemAsync.mockResolvedValue(undefined);
  mockAsync.getItem.mockResolvedValue(null);
  mockAsync.setItem.mockResolvedValue(undefined);
  mockAsync.removeItem.mockResolvedValue(undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  if (origLocalStorage === undefined) {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  } else {
    Object.defineProperty(globalThis, 'localStorage', {
      value: origLocalStorage,
      configurable: true,
      writable: true,
    });
  }
  jest.restoreAllMocks();
});

describe('serializedStorageOp', () => {
  it('executes operations sequentially even when an earlier op rejects', async () => {
    const order: string[] = [];
    const first = serializedStorageOp(async () => {
      order.push('start-1');
      throw new Error('boom');
    });
    const second = serializedStorageOp(async () => {
      order.push('run-2');
      return 'ok';
    });
    await expect(first).rejects.toThrow('boom');
    await expect(second).resolves.toBe('ok');
    expect(order).toEqual(['start-1', 'run-2']);
  });
});

describe('native storage set/get/delete', () => {
  it('writes to SecureStore on native and falls back to AsyncStorage only for non-sensitive keys', async () => {
    await safeStorageSet('user_name', 'Alex');
    expect(mockSecure.setItemAsync).toHaveBeenCalledWith('user_name', 'Alex');

    mockSecure.setItemAsync.mockRejectedValueOnce(new Error('keystore down'));
    await safeStorageSet('user_name', 'Sam');
    expect(mockAsync.setItem).toHaveBeenCalledWith('fallback_user_name', 'Sam');

    mockSecure.setItemAsync.mockRejectedValueOnce(new Error('keystore down'));
    await expect(safeStorageSet(TOKEN_KEY, 'secret-jwt')).rejects.toThrow('keystore down');
    expect(mockAsync.setItem).toHaveBeenCalledTimes(1);

    mockSecure.setItemAsync.mockRejectedValueOnce(new Error('keystore down'));
    mockAsync.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(safeStorageSet('user_photo', 'https://x/y.png')).rejects.toThrow('disk full');
  });

  it('reads SecureStore first, blocks AsyncStorage fallback for sensitive keys, and cleans legacy fallback', async () => {
    mockSecure.getItemAsync.mockResolvedValueOnce('jwt-1');
    expect(await safeStorageGet(TOKEN_KEY)).toBe('jwt-1');
    expect(mockAsync.removeItem).toHaveBeenCalledWith(`fallback_${TOKEN_KEY}`);

    mockSecure.getItemAsync.mockResolvedValueOnce(null);
    mockAsync.getItem.mockResolvedValueOnce('stale-secret');
    expect(await rawStorageGet('user_pin_hash')).toBeNull();

    mockSecure.getItemAsync.mockRejectedValueOnce(new Error('read err'));
    mockAsync.getItem.mockResolvedValueOnce('fallback-name');
    expect(await safeStorageGet('user_name')).toBe('fallback-name');

    mockSecure.getItemAsync.mockResolvedValueOnce(null);
    mockAsync.getItem.mockRejectedValueOnce(new Error('async err'));
    expect(await safeStorageGet('user_name')).toBeNull();
  });

  it('deletes from both SecureStore and AsyncStorage and swallows errors', async () => {
    mockSecure.deleteItemAsync.mockRejectedValueOnce(new Error('err1'));
    mockAsync.removeItem.mockRejectedValueOnce(new Error('err2'));
    await expect(safeStorageDelete('user_id')).resolves.toBeUndefined();
    expect(mockSecure.deleteItemAsync).toHaveBeenCalledWith('user_id');
    expect(mockAsync.removeItem).toHaveBeenCalledWith('fallback_user_id');
    await expect(rawStorageDelete('user_id')).resolves.toBeUndefined();
  });
});

describe('web storage fallback', () => {
  it('uses localStorage when available on web', async () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
    mockPlatform.OS = 'web';
    await safeStorageSet('web_k', 'web_v');
    expect(await safeStorageGet('web_k')).toBe('web_v');
    await safeStorageDelete('web_k');
    expect(await safeStorageGet('web_k')).toBeNull();
  });

  it('falls back to in-memory map when localStorage throws', async () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
        removeItem: () => {
          throw new Error('blocked');
        },
      },
    });
    mockPlatform.OS = 'web';
    await safeStorageSet('mem_k', 'mem_v');
    expect(await safeStorageGet('mem_k')).toBe('mem_v');
    await safeStorageDelete('mem_k');
    expect(await safeStorageGet('mem_k')).toBeNull();
  });
});

describe('theme helpers', () => {
  it('reads theme from AsyncStorage first, falls back to SecureStore, and persists directly', async () => {
    mockAsync.getItem.mockResolvedValueOnce('dark');
    expect(await readSavedTheme()).toBe('dark');

    mockAsync.getItem.mockResolvedValueOnce('invalid');
    mockSecure.getItemAsync.mockResolvedValueOnce('light');
    expect(await readSavedTheme()).toBe('light');

    mockAsync.getItem.mockRejectedValueOnce(new Error('fail'));
    mockSecure.getItemAsync.mockRejectedValueOnce(new Error('fail'));
    expect(await readSavedTheme()).toBeNull();

    await persistSavedTheme('dark');
    expect(mockAsync.setItem).toHaveBeenCalledWith('app_theme', 'dark');
    mockAsync.setItem.mockRejectedValueOnce(new Error('write fail'));
    await expect(persistSavedTheme('light')).resolves.toBeUndefined();
  });
});
