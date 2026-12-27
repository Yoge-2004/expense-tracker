/**
 * @file paletteExtractorUri.test.ts
 * @description Unit tests for `extractPaletteFromImageUri()` covering video rejection,
 * remote HTTP downloads, content-type validation, cache cleanup, web canvas extraction,
 * and native JPEG decoding.
 */

const mockDownloadAsync = jest.fn();
const mockDeleteAsync = jest.fn();
const mockManipulateAsync = jest.fn();
const mockJpegDecode = jest.fn();
let mockCacheDirectory: string | null = 'file:///cache/';

jest.mock('expo-file-system/legacy', () => ({
  get cacheDirectory() {
    return mockCacheDirectory;
  },
  downloadAsync: (uri: string, dest: string) => mockDownloadAsync(uri, dest),
  deleteAsync: (uri: string, opts: unknown) => mockDeleteAsync(uri, opts),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: (uri: string, actions: unknown, opts: unknown) => mockManipulateAsync(uri, actions, opts),
}));

jest.mock('jpeg-js', () => ({
  decode: (bytes: Uint8Array, opts: unknown) => mockJpegDecode(bytes, opts),
}));

import { Platform } from 'react-native';
import { extractPaletteFromImageUri } from '../services/palette/paletteExtractor';

const originalOs = Platform.OS;

describe('extractPaletteFromImageUri', () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCacheDirectory = 'file:///cache/';
    mockDeleteAsync.mockResolvedValue(undefined);
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('rejects video wallpaper URLs before downloading', async () => {
    await expect(extractPaletteFromImageUri('https://example.com/loop.mp4', false)).rejects.toThrow(
      /Video links/i
    );
    expect(mockDownloadAsync).not.toHaveBeenCalled();
  });

  it('downloads remote image, validates content-type, decodes JPEG, and cleans up cache file', async () => {
    mockDownloadAsync.mockResolvedValue({
      status: 200,
      uri: 'file:///cache/palette-1.png',
      headers: { 'content-type': 'image/png' },
    });
    mockManipulateAsync.mockResolvedValue({ base64: 'AAECAw==' });
    const rgba = new Uint8Array([
      120, 40, 160, 255,
      120, 40, 160, 255,
      80, 20, 100, 255,
      80, 20, 100, 255,
    ]);
    mockJpegDecode.mockReturnValue({ data: rgba });

    const palette = await extractPaletteFromImageUri('https://example.com/wall.png', false);

    expect(palette.primary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(mockDeleteAsync).toHaveBeenCalledWith('file:///cache/palette-1.png', { idempotent: true });
    expect(mockManipulateAsync).toHaveBeenCalledWith(
      'file:///cache/palette-1.png',
      [{ resize: { width: 160 } }],
      { compress: 0.8, format: 'jpeg', base64: true }
    );
  });

  it('deletes cached download and throws on non-2xx HTTP status', async () => {
    mockDownloadAsync.mockResolvedValue({
      status: 404,
      uri: 'file:///cache/palette-404.jpg',
      headers: {},
    });

    await expect(extractPaletteFromImageUri('https://example.com/missing.jpg', true)).rejects.toThrow(
      'HTTP 404'
    );
    expect(mockDeleteAsync).toHaveBeenCalledWith('file:///cache/palette-404.jpg', { idempotent: true });
  });

  it('deletes cached download and throws on invalid content-type header', async () => {
    mockDownloadAsync.mockResolvedValue({
      status: 200,
      uri: 'file:///cache/palette-html.jpg',
      headers: { 'Content-Type': 'text/html' },
    });

    await expect(extractPaletteFromImageUri('https://example.com/page.jpg', false)).rejects.toThrow();
    expect(mockDeleteAsync).toHaveBeenCalledWith('file:///cache/palette-html.jpg', { idempotent: true });
  });

  it('throws when cache directory is unavailable, base64 is missing, or decode has no data', async () => {
    mockCacheDirectory = null;
    await expect(extractPaletteFromImageUri('https://example.com/a.jpg', false)).rejects.toThrow(
      'Image cache is unavailable.'
    );

    mockManipulateAsync.mockResolvedValueOnce({ base64: '' });
    await expect(extractPaletteFromImageUri('file:///local/a.jpg', false)).rejects.toThrow(
      'Could not decode image pixels.'
    );

    mockManipulateAsync.mockResolvedValueOnce({ base64: 'AAECAw==' });
    mockJpegDecode.mockReturnValueOnce({});
    await expect(extractPaletteFromImageUri('file:///local/b.jpg', false)).rejects.toThrow(
      'Could not decode image pixels.'
    );
  });

  it('extracts palette via canvas on web and handles load/security errors', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const origImage = (globalThis as { Image?: unknown }).Image;
    const origDocument = (globalThis as { document?: unknown }).document;
    const rgba = new Uint8ClampedArray([100, 40, 140, 255, 80, 20, 120, 255]);
    const mockGetContext = jest.fn(() => ({
      drawImage: jest.fn(),
      getImageData: jest.fn(() => ({ data: rgba })),
    }));
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => ({ width: 0, height: 0, getContext: mockGetContext }) },
    });
    Object.defineProperty(globalThis, 'Image', {
      configurable: true,
      value: class MockImage {
        width = 160;
        height = 80;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    });
    try {
      const palette = await extractPaletteFromImageUri('https://example.com/web.png', false);
      expect(palette.primary).toMatch(/^#[0-9a-f]{6}$/i);

      mockGetContext.mockReturnValueOnce(null as unknown as { drawImage: jest.Mock; getImageData: jest.Mock });
      await expect(extractPaletteFromImageUri('https://example.com/web2.png', false)).rejects.toThrow(
        'Image processing is unavailable.'
      );
    } finally {
      Object.defineProperty(globalThis, 'Image', { configurable: true, value: origImage });
      Object.defineProperty(globalThis, 'document', { configurable: true, value: origDocument });
    }
  });
});
