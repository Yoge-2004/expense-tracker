/**
 * @file bootTheme.test.ts
 * @description Unit tests for synchronous start-up theme snapshot building, validation,
 * parsing, reading, and deduplicated writing across native SecureStore and web localStorage.
 */

jest.mock('expo-secure-store', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { buildBootTheme, parseBootTheme, readBootTheme, writeBootTheme } from '../utils/bootTheme';

const mockSecure = SecureStore as unknown as { getItem: jest.Mock; setItem: jest.Mock };
const palette = {
  primary: '#112233',
  primaryGradientEnd: '#223344',
  accent: '#334455',
  highlight: '#445566',
  card: 'rgba(1, 2, 3, 0.9)',
  surface: '#050505',
  borderAccent: 'rgba(17, 34, 51, 0.35)',
};

const origOS = Platform.OS;

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
});

afterAll(() => {
  Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
});

describe('buildBootTheme / parseBootTheme', () => {
  it('round-trips theme, palette, custom flag and a wallpaper path', () => {
    const built = buildBootTheme({
      theme: 'light',
      customApplied: true,
      palette,
      bg: { type: 'custom', uri: 'file:///data/user/0/app/files/synced-wallpaper-x.jpg', overlayOpacity: 0.5, blurIntensity: 4 },
    });
    const parsed = parseBootTheme(JSON.stringify(built));
    expect(parsed).toEqual(built);
    expect(parsed?.theme).toBe('light');
    expect(parsed?.customApplied).toBe(true);
    expect(parsed?.bg?.uri).toContain('synced-wallpaper-x.jpg');
  });

  it('never stores a data URI or oversized URI and drops invalid bg types', () => {
    const built = buildBootTheme({
      theme: 'dark',
      customApplied: true,
      palette,
      bg: { type: 'custom', uri: 'data:image/jpeg;base64,' + 'A'.repeat(5000), overlayOpacity: 0.35 },
    });
    expect(built.bg?.uri).toBeUndefined();
    expect(built.bg?.type).toBe('preset');

    const preset = buildBootTheme({
      theme: 'dark',
      customApplied: false,
      palette: null,
      bg: { type: 'preset', presetId: 'obsidian-gold' } as never,
    });
    expect(preset.bg).toEqual({ type: 'preset', presetId: 'obsidian-gold', overlayOpacity: 0.35 });
    expect(parseBootTheme('{"v":1,"theme":"dark","bg":{"type":"bogus"}}')?.bg).toBeNull();
  });

  it('drops a palette that is missing fields', () => {
    const built = buildBootTheme({ theme: 'dark', customApplied: true, palette: { primary: '#fff' } as never, bg: null });
    expect(built.palette).toBeNull();
  });

  it('returns null for anything malformed instead of throwing', () => {
    expect(parseBootTheme(null)).toBeNull();
    expect(parseBootTheme('')).toBeNull();
    expect(parseBootTheme('not json')).toBeNull();
    expect(parseBootTheme('{"v":2,"theme":"dark"}')).toBeNull();
    expect(parseBootTheme('{"v":1,"theme":"purple"}')).toBeNull();
  });

  it('defaults safely when optional parts are absent', () => {
    const parsed = parseBootTheme('{"v":1,"theme":"dark"}');
    expect(parsed).toEqual({ v: 1, theme: 'dark', customApplied: false, palette: null, bg: null });
  });
});

describe('readBootTheme / writeBootTheme', () => {
  it('writes once to SecureStore, skips identical writes, and reads back', () => {
    const snap = buildBootTheme({ theme: 'dark', customApplied: false, palette: null, bg: null });
    writeBootTheme(snap);
    writeBootTheme(snap);
    expect(mockSecure.setItem).toHaveBeenCalledTimes(1);

    mockSecure.getItem.mockReturnValueOnce(JSON.stringify(snap));
    expect(readBootTheme()).toEqual(snap);

    mockSecure.getItem.mockImplementationOnce(() => { throw new Error('store err'); });
    expect(readBootTheme()).toBeNull();
  });

  it('uses localStorage on web and swallows write errors', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const store = new Map<string, string>();
    const origLS = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    try {
      const snap = buildBootTheme({ theme: 'light', customApplied: true, palette, bg: null });
      writeBootTheme(snap);
      expect(readBootTheme()).toEqual(snap);

      (globalThis as { localStorage?: unknown }).localStorage = {
        getItem: () => { throw new Error('ls err'); },
        setItem: () => { throw new Error('ls err'); },
      };
      expect(readBootTheme()).toBeNull();
      expect(() => writeBootTheme({ ...snap, theme: 'dark' })).not.toThrow();
    } finally {
      (globalThis as { localStorage?: unknown }).localStorage = origLS;
    }
  });
});
