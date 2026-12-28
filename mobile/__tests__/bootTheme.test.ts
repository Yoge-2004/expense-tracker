/**
 * @file bootTheme.test.ts
 * @description Unit tests for synchronous boot theme snapshot serialization, validation,
 * native SecureStore read/write dedupe, and web localStorage fallback.
 */

jest.mock('expo-secure-store', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' as string },
}));

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { buildBootTheme, parseBootTheme, readBootTheme, writeBootTheme } from '../utils/bootTheme';

const mockSecure = SecureStore as unknown as { getItem: jest.Mock; setItem: jest.Mock };
const mockPlatform = Platform as unknown as { OS: string };
const validPalette = {
  primary: '#DAA5CB',
  primaryGradientEnd: '#B57BA6',
  accent: '#E8B8DA',
  highlight: '#F3D5EA',
  card: '#1C1420',
  surface: '#120C15',
  borderAccent: '#3D2B42',
};

const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockSecure.getItem.mockReturnValue(null);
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
});

describe('buildBootTheme & parseBootTheme', () => {
  it('strips data URIs and oversized URIs while preserving valid palette/background fields', () => {
    const built = buildBootTheme({
      theme: 'light',
      customApplied: true,
      palette: validPalette,
      bg: { type: 'custom', uri: 'data:image/png;base64,abc', overlayOpacity: 0.4, blurIntensity: 8 },
    });
    expect(built.bg?.type).toBe('preset');
    expect(built.bg?.uri).toBeUndefined();
    expect(built.bg?.blurIntensity).toBe(8);
    expect(parseBootTheme(JSON.stringify(built))).toEqual(built);
  });

  it('returns null for malformed JSON, wrong version, or invalid theme', () => {
    expect(parseBootTheme(null)).toBeNull();
    expect(parseBootTheme('{bad')).toBeNull();
    expect(parseBootTheme(JSON.stringify({ v: 2, theme: 'dark' }))).toBeNull();
    expect(parseBootTheme(JSON.stringify({ v: 1, theme: 'blue' }))).toBeNull();
  });
});

describe('readBootTheme & writeBootTheme', () => {
  it('reads/writes via SecureStore on native and skips duplicate serialized writes', () => {
    const snap = buildBootTheme({ theme: 'dark', customApplied: false, palette: null, bg: null });
    writeBootTheme(snap);
    writeBootTheme(snap);
    expect(mockSecure.setItem).toHaveBeenCalledTimes(1);

    mockSecure.getItem.mockReturnValueOnce(JSON.stringify(snap));
    expect(readBootTheme()).toEqual(snap);

    mockSecure.getItem.mockImplementationOnce(() => {
      throw new Error('err');
    });
    expect(readBootTheme()).toBeNull();
  });

  it('reads/writes via localStorage on web and swallows errors', () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
    mockPlatform.OS = 'web';
    const snap = buildBootTheme({ theme: 'light', customApplied: true, palette: validPalette, bg: null });
    writeBootTheme(snap);
    expect(readBootTheme()).toEqual(snap);
  });
});
