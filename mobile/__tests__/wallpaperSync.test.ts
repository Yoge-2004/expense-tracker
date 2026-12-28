/**
 * @file wallpaperSync.test.ts
 * @description Unit tests for wallpaper URI classification, data URI parsing, hashing,
 * cloud/local roundtrip compression, caching, cleanup, and error fallbacks.
 */
import { Image } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import {
  cloudUriToLocalWallpaper,
  hashText,
  isLocalWallpaperUri,
  isPortableWallpaperUri,
  MAX_SYNC_DATA_URI_CHARS,
  parseDataUri,
  SYNC_FALLBACK_WIDTH,
  SYNC_JPEG_QUALITY,
  SYNC_MAX_WIDTH,
  wallpaperToCloudUri,
} from '../utils/wallpaperSync';

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
  manipulateAsync: jest.fn(),
}));

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app-docs/',
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
  getInfoAsync: jest.fn(),
  writeAsStringAsync: jest.fn(),
  readDirectoryAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));

describe('wallpaper URI classification', () => {
  it('knows which URIs another device or the website can load', () => {
    expect(isPortableWallpaperUri('https://example.com/a.jpg')).toBe(true);
    expect(isPortableWallpaperUri('data:image/jpeg;base64,AAAA')).toBe(true);
    expect(isPortableWallpaperUri('file:///data/user/0/app/cache/ImagePicker/x.jpg')).toBe(false);
    expect(isPortableWallpaperUri('')).toBe(false);
    expect(isPortableWallpaperUri(undefined)).toBe(false);
  });

  it('recognises device-local URIs', () => {
    expect(isLocalWallpaperUri('file:///data/x.jpg')).toBe(true);
    expect(isLocalWallpaperUri('content://media/external/images/1')).toBe(true);
    expect(isLocalWallpaperUri('https://example.com/a.jpg')).toBe(false);
  });
});

describe('parseDataUri', () => {
  it('extracts extension and payload from a data URI', () => {
    expect(parseDataUri('data:image/jpeg;base64,QUJD')).toEqual({ ext: 'jpg', base64: 'QUJD' });
    expect(parseDataUri('data:image/png;base64,QUJD')).toEqual({ ext: 'png', base64: 'QUJD' });
    expect(parseDataUri('data:image/webp;base64,QU JD')?.base64).toBe('QUJD');
  });

  it('rejects anything else', () => {
    expect(parseDataUri('data:text/html;base64,QUJD')).toBeNull();
    expect(parseDataUri('data:image/svg+xml;base64,QUJD')).toBeNull();
    expect(parseDataUri('https://example.com/a.png')).toBeNull();
    expect(parseDataUri('data:image/jpeg,not-base64')).toBeNull();
  });
});

describe('hashText', () => {
  it('is stable and differs for different input', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
    expect(hashText('abc')).not.toBe(hashText('abcd'));
  });
});

describe('wallpaperToCloudUri and cloudUriToLocalWallpaper roundtrip', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Image, 'getSize').mockImplementation((_uri, success) => {
      success(2400, 1350);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('clears empty wallpapers, passes portable URIs through, and rejects unknown schemes', async () => {
    expect(await wallpaperToCloudUri('')).toBe('');
    expect(await wallpaperToCloudUri(null)).toBe('');
    expect(await wallpaperToCloudUri('https://cdn.example.com/wp.jpg')).toBe('https://cdn.example.com/wp.jpg');
    expect(await wallpaperToCloudUri('ftp://invalid/wp.jpg')).toBeNull();
  });

  it('compresses a local image file to a portable JPEG data URI and caches it', async () => {
    const manipulateMock = ImageManipulator.manipulateAsync as jest.Mock;
    manipulateMock.mockResolvedValue({ base64: 'Q09NUFJFU1NFRA==' });

    const localUri = 'file:///cache/ImagePicker/photo-1.jpg';
    const first = await wallpaperToCloudUri(localUri);
    const second = await wallpaperToCloudUri(localUri);

    expect(first).toBe('data:image/jpeg;base64,Q09NUFJFU1NFRA==');
    expect(second).toBe(first);
    expect(manipulateMock).toHaveBeenCalledTimes(1);
    expect(manipulateMock).toHaveBeenCalledWith(
      localUri,
      [{ resize: { width: SYNC_MAX_WIDTH } }],
      expect.objectContaining({ compress: SYNC_JPEG_QUALITY, base64: true })
    );
  });

  it('falls back to SYNC_FALLBACK_WIDTH when the first encode exceeds MAX_SYNC_DATA_URI_CHARS', async () => {
    const manipulateMock = ImageManipulator.manipulateAsync as jest.Mock;
    manipulateMock
      .mockResolvedValueOnce({ base64: 'A'.repeat(MAX_SYNC_DATA_URI_CHARS + 10) })
      .mockResolvedValueOnce({ base64: 'U01BTEw=' });

    const out = await wallpaperToCloudUri('file:///cache/ImagePicker/huge-photo.jpg');
    expect(out).toBe('data:image/jpeg;base64,U01BTEw=');
    expect(manipulateMock).toHaveBeenNthCalledWith(
      2,
      'file:///cache/ImagePicker/huge-photo.jpg',
      [{ resize: { width: SYNC_FALLBACK_WIDTH } }],
      expect.any(Object)
    );
  });

  it('handles Image.getSize failures, missing base64, and encode/storage errors cleanly', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const manipulateMock = ImageManipulator.manipulateAsync as jest.Mock;
    const getInfoMock = FileSystem.getInfoAsync as jest.Mock;

    (Image.getSize as jest.Mock).mockImplementationOnce((_u, _ok, fail) => fail?.());
    manipulateMock.mockResolvedValueOnce({ base64: undefined });
    expect(await wallpaperToCloudUri('file:///cache/no-b64.jpg')).toBeNull();

    (Image.getSize as jest.Mock).mockImplementationOnce(() => {
      throw new Error('size crash');
    });
    manipulateMock.mockRejectedValueOnce(new Error('encode fail'));
    expect(await wallpaperToCloudUri('file:///cache/encode-fail.jpg')).toBeNull();

    expect(await cloudUriToLocalWallpaper('')).toBeUndefined();
    getInfoMock.mockRejectedValueOnce(new Error('fs fail'));
    expect(await cloudUriToLocalWallpaper('data:image/png;base64,AAAA')).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });

  it('writes cloud data URIs into app document storage, primes push cache, and cleans older files', async () => {
    const getInfoMock = FileSystem.getInfoAsync as jest.Mock;
    const writeMock = FileSystem.writeAsStringAsync as jest.Mock;
    const readDirMock = FileSystem.readDirectoryAsync as jest.Mock;
    const deleteMock = FileSystem.deleteAsync as jest.Mock;
    const manipulateMock = ImageManipulator.manipulateAsync as jest.Mock;

    const cloudDataUri = 'data:image/png;base64,iVBORw0KGgo=';
    const expectedName = `synced-wallpaper-${hashText(cloudDataUri)}.png`;
    const expectedPath = `file:///app-docs/${expectedName}`;

    getInfoMock.mockResolvedValue({ exists: false });
    writeMock.mockResolvedValue(undefined);
    readDirMock.mockResolvedValue([expectedName, 'synced-wallpaper-old.jpg', 'unrelated.txt']);
    deleteMock.mockResolvedValue(undefined);

    const localPath = await cloudUriToLocalWallpaper(cloudDataUri);
    expect(localPath).toBe(expectedPath);
    expect(writeMock).toHaveBeenCalledWith(expectedPath, 'iVBORw0KGgo=', { encoding: 'base64' });

    await Promise.resolve();
    expect(deleteMock).toHaveBeenCalledTimes(1);
    expect(deleteMock).toHaveBeenCalledWith('file:///app-docs/synced-wallpaper-old.jpg', { idempotent: true });

    const roundtripped = await wallpaperToCloudUri(localPath);
    expect(roundtripped).toBe(cloudDataUri);
    expect(manipulateMock).not.toHaveBeenCalled();

    expect(await cloudUriToLocalWallpaper('file:///other-device/photo.jpg')).toBeUndefined();
    expect(await cloudUriToLocalWallpaper('https://cdn.example.com/bg.webp')).toBe('https://cdn.example.com/bg.webp');
  });
});
