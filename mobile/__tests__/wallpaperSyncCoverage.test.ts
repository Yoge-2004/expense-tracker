/**
 * @file wallpaperSyncCoverage.test.ts
 * @description Unit tests for wallpaperSync helpers, upload encoding, caching, and cloud download storage.
 */

const mockImageGetSize = jest.fn();
const mockManipulateAsync = jest.fn();
const mockFileSystem = {
  documentDirectory: 'file:///docs/' as string | null,
  getInfoAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
  readDirectoryAsync: jest.fn(),
  deleteAsync: jest.fn(),
};

jest.mock('react-native', () => ({
  Image: {
    getSize: (...args: unknown[]) => mockImageGetSize(...args),
  },
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: (...args: unknown[]) => mockManipulateAsync(...args),
}));
jest.mock('expo-file-system/legacy', () => ({
  get documentDirectory() {
    return mockFileSystem.documentDirectory;
  },
  EncodingType: { Base64: 'base64' },
  getInfoAsync: (...args: unknown[]) => mockFileSystem.getInfoAsync(...args),
  writeAsStringAsync: (...args: unknown[]) => mockFileSystem.writeAsStringAsync(...args),
  readDirectoryAsync: (...args: unknown[]) => mockFileSystem.readDirectoryAsync(...args),
  deleteAsync: (...args: unknown[]) => mockFileSystem.deleteAsync(...args),
}));

import {
  cloudUriToLocalWallpaper,
  hashText,
  isLocalWallpaperUri,
  isPortableWallpaperUri,
  MAX_SYNC_DATA_URI_CHARS,
  parseDataUri,
  wallpaperToCloudUri,
} from '../utils/wallpaperSync';

describe('wallpaperSync', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockFileSystem.documentDirectory = 'file:///docs/';
    mockFileSystem.getInfoAsync.mockResolvedValue({ exists: false });
    mockFileSystem.writeAsStringAsync.mockResolvedValue(undefined);
    mockFileSystem.readDirectoryAsync.mockResolvedValue([]);
    mockFileSystem.deleteAsync.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('classifies URIs, hashes deterministically, and parses data URIs', () => {
    expect(isPortableWallpaperUri('https://example.com/a.jpg')).toBe(true);
    expect(isPortableWallpaperUri('data:image/png;base64,AAAA')).toBe(true);
    expect(isPortableWallpaperUri('file:///a.jpg')).toBe(false);
    expect(isLocalWallpaperUri('file:///a.jpg')).toBe(true);
    expect(isLocalWallpaperUri('content://media/1')).toBe(true);
    expect(isLocalWallpaperUri('https://example.com/a.jpg')).toBe(false);
    expect(hashText('hello')).toBe(hashText('hello'));
    expect(parseDataUri('data:image/jpeg;base64,AA BB')).toEqual({ ext: 'jpg', base64: 'AABB' });
    expect(parseDataUri('data:text/plain;base64,AA')).toBeNull();
  });

  it('converts local wallpapers to cloud data URIs with fallback resize, cache, and error paths', async () => {
    expect(await wallpaperToCloudUri('')).toBe('');
    expect(await wallpaperToCloudUri('https://example.com/bg.png')).toBe('https://example.com/bg.png');
    expect(await wallpaperToCloudUri('unsupported://foo')).toBeNull();

    // Small local image (no resize) + cache hit on second call
    mockImageGetSize.mockImplementationOnce((_u, ok) => ok(800, 600));
    mockManipulateAsync.mockResolvedValueOnce({ base64: 'SMALL' });
    const smallUri = 'file:///small-unique.jpg';
    expect(await wallpaperToCloudUri(smallUri)).toBe('data:image/jpeg;base64,SMALL');
    expect(await wallpaperToCloudUri(smallUri)).toBe('data:image/jpeg;base64,SMALL');
    expect(mockManipulateAsync).toHaveBeenCalledTimes(1);

    // Oversized image triggers fallback width retry and rejects if still too big
    mockImageGetSize.mockImplementationOnce((_u, _ok, err) => err(new Error('no size')));
    const huge = 'A'.repeat(MAX_SYNC_DATA_URI_CHARS + 10);
    mockManipulateAsync.mockResolvedValueOnce({ base64: huge }).mockResolvedValueOnce({ base64: huge });
    expect(await wallpaperToCloudUri('file:///huge.jpg')).toBeNull();

    // Image.getSize throws synchronously + manipulateAsync returns no base64
    mockImageGetSize.mockImplementationOnce(() => {
      throw new Error('sync throw');
    });
    mockManipulateAsync.mockResolvedValueOnce({});
    expect(await wallpaperToCloudUri('file:///nobase64.jpg')).toBeNull();

    // encode throws -> returns null
    mockImageGetSize.mockImplementationOnce((_u, ok) => ok(2400, 1200));
    mockManipulateAsync.mockRejectedValueOnce(new Error('decode failed'));
    expect(await wallpaperToCloudUri('file:///fail.jpg')).toBeNull();
  });

  it('stores cloud data URIs locally and cleans up stale synced files', async () => {
    expect(await cloudUriToLocalWallpaper(null)).toBeUndefined();
    expect(await cloudUriToLocalWallpaper('https://example.com/w.jpg')).toBe(
      'https://example.com/w.jpg'
    );
    expect(await cloudUriToLocalWallpaper('file:///other-phone.jpg')).toBeUndefined();

    mockFileSystem.documentDirectory = null;
    expect(await cloudUriToLocalWallpaper('data:image/png;base64,AAAA')).toBeUndefined();
    mockFileSystem.documentDirectory = 'file:///docs/';

    const dataUri = 'data:image/png;base64,AAAA';
    mockFileSystem.readDirectoryAsync.mockResolvedValueOnce([
      'synced-wallpaper-old.png',
      'unrelated.txt',
    ]);
    const localPath = await cloudUriToLocalWallpaper(dataUri);
    expect(localPath).toMatch(/^file:\/\/\/docs\/synced-wallpaper-.*\.png$/);
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenCalledTimes(1);
    expect(mockFileSystem.deleteAsync).toHaveBeenCalledWith(
      'file:///docs/synced-wallpaper-old.png',
      { idempotent: true }
    );

    // Existing file skips write; readDirectoryAsync failure is swallowed
    mockFileSystem.getInfoAsync.mockResolvedValueOnce({ exists: true });
    mockFileSystem.readDirectoryAsync.mockRejectedValueOnce(new Error('perm'));
    expect(await cloudUriToLocalWallpaper(dataUri)).toBe(localPath);

    // Write failure returns undefined
    mockFileSystem.getInfoAsync.mockRejectedValueOnce(new Error('io error'));
    expect(await cloudUriToLocalWallpaper('data:image/webp;base64,BBBB')).toBeUndefined();
  });
});
