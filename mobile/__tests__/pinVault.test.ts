/**
 * @file pinVault.test.ts
 * @description Unit tests for biometric-gated Security PIN storage covering save/read/clear,
 * web platform guards, and SecureStore fault tolerance.
 */

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  savedPinEmail,
  savePinForFingerprint,
  readPinWithFingerprint,
  clearSavedPin,
} from '../utils/pinVault';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) || null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
    __store: store,
  };
});

const mockStore = SecureStore as unknown as {
  getItemAsync: jest.Mock;
  setItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
};

describe('pinVault', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    await clearSavedPin();
    jest.clearAllMocks();
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('saves PIN and associated email securely', async () => {
    const success = await savePinForFingerprint('User@Test.COM', '123456');
    expect(success).toBe(true);
    expect(await savedPinEmail()).toBe('user@test.com');
    expect(await readPinWithFingerprint()).toBe('123456');
  });

  it('returns null when no PIN has been saved', async () => {
    expect(await savedPinEmail()).toBeNull();
    expect(await readPinWithFingerprint()).toBeNull();
  });

  it('clears saved PIN and email completely', async () => {
    await savePinForFingerprint('test@example.com', '654321');
    expect(await savedPinEmail()).toBe('test@example.com');

    await clearSavedPin();
    expect(await savedPinEmail()).toBeNull();
    expect(await readPinWithFingerprint()).toBeNull();
  });

  it('skips SecureStore on web platform', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    expect(await savedPinEmail()).toBeNull();
    expect(await savePinForFingerprint('a@b.com', '111111')).toBe(false);
    expect(await readPinWithFingerprint()).toBeNull();
    await clearSavedPin();
    expect(mockStore.getItemAsync).not.toHaveBeenCalled();
    expect(mockStore.setItemAsync).not.toHaveBeenCalled();
    expect(mockStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('handles SecureStore rejections gracefully across all operations', async () => {
    mockStore.getItemAsync.mockRejectedValueOnce(new Error('read fail'));
    expect(await savedPinEmail()).toBeNull();
    mockStore.setItemAsync.mockRejectedValueOnce(new Error('bio fail'));
    expect(await savePinForFingerprint('a@b.com', '111111')).toBe(false);
    mockStore.getItemAsync.mockRejectedValueOnce(new Error('auth cancelled'));
    expect(await readPinWithFingerprint()).toBeNull();
    mockStore.deleteItemAsync.mockRejectedValueOnce(new Error('del fail'));
    await expect(clearSavedPin()).resolves.toBeUndefined();
  });
});
