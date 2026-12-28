/**
 * @file pinVault.test.ts
 * @description Unit tests for fingerprint-gated Security PIN storage covering web no-ops,
 * native save/read/clear paths, and SecureStore failure handling.
 */

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' as string },
}));

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  clearSavedPin,
  readPinWithFingerprint,
  savePinForFingerprint,
  savedPinEmail,
} from '../utils/pinVault';

const mockSecure = SecureStore as unknown as {
  getItemAsync: jest.Mock;
  setItemAsync: jest.Mock;
  deleteItemAsync: jest.Mock;
};
const mockPlatform = Platform as unknown as { OS: string };

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockSecure.getItemAsync.mockResolvedValue(null);
  mockSecure.setItemAsync.mockResolvedValue(undefined);
  mockSecure.deleteItemAsync.mockResolvedValue(undefined);
});

describe('pinVault', () => {
  it('no-ops safely on web', async () => {
    mockPlatform.OS = 'web';
    expect(await savedPinEmail()).toBeNull();
    expect(await savePinForFingerprint('A@B.com', '123456')).toBe(false);
    expect(await readPinWithFingerprint()).toBeNull();
    await expect(clearSavedPin()).resolves.toBeUndefined();
    expect(mockSecure.getItemAsync).not.toHaveBeenCalled();
  });

  it('saves, reads, and clears PIN with lower-cased email on native', async () => {
    expect(await savePinForFingerprint(' User@Example.COM ', '654321')).toBe(true);
    expect(mockSecure.setItemAsync).toHaveBeenCalledWith(
      'recovery_pin_v1',
      '654321',
      expect.objectContaining({ requireAuthentication: true })
    );
    expect(mockSecure.setItemAsync).toHaveBeenCalledWith('recovery_pin_email_v1', 'user@example.com');

    mockSecure.getItemAsync.mockResolvedValueOnce('user@example.com');
    expect(await savedPinEmail()).toBe('user@example.com');

    mockSecure.getItemAsync.mockResolvedValueOnce('654321');
    expect(await readPinWithFingerprint()).toBe('654321');

    await clearSavedPin();
    expect(mockSecure.deleteItemAsync).toHaveBeenCalledTimes(2);
  });

  it('returns null/false and swallows errors when SecureStore throws', async () => {
    mockSecure.getItemAsync.mockRejectedValueOnce(new Error('fail'));
    expect(await savedPinEmail()).toBeNull();

    mockSecure.setItemAsync.mockRejectedValueOnce(new Error('no bio'));
    expect(await savePinForFingerprint('a@b.com', '111111')).toBe(false);

    mockSecure.getItemAsync.mockRejectedValueOnce(new Error('cancelled'));
    expect(await readPinWithFingerprint()).toBeNull();

    mockSecure.deleteItemAsync.mockRejectedValueOnce(new Error('fail'));
    await expect(clearSavedPin()).resolves.toBeUndefined();
  });
});
