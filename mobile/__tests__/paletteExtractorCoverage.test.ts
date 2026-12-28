/**
 * @file paletteExtractorCoverage.test.ts
 * @description Unit tests for paletteExtractor covering web canvas and native decode paths.
 */

const mockFileSystem = {
  cacheDirectory: 'file:///cache/',
  downloadAsync: jest.fn(),
  deleteAsync: jest.fn(),
};
const mockImageManipulator = {
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: jest.fn(),
};
const mockJpegDecode = jest.fn();

jest.mock('expo-file-system/legacy', () => ({
  get cacheDirectory() {
    return mockFileSystem.cacheDirectory;
  },
  downloadAsync: (...args: unknown[]) => mockFileSystem.downloadAsync(...args),
  deleteAsync: (...args: unknown[]) => mockFileSystem.deleteAsync(...args),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: (...args: unknown[]) => mockImageManipulator.manipulateAsync(...args),
}));
jest.mock('jpeg-js', () => ({
  decode: (...args: unknown[]) => mockJpegDecode(...args),
}));

import { Platform } from 'react-native';
import { extractPaletteFromImageUri } from '../services/palette/paletteExtractor';

describe('paletteExtractor', () => {
  const origOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockFileSystem.cacheDirectory = 'file:///cache/';
    mockFileSystem.deleteAsync.mockResolvedValue(undefined);
    mockImageManipulator.manipulateAsync.mockResolvedValue({
      uri: 'file:///out.jpg',
      base64: Buffer.from([1, 2, 3]).toString('base64'),
    });
    mockJpegDecode.mockReturnValue({
      data: new Uint8Array([120, 60, 180, 255, 80, 40, 140, 255]),
    });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    jest.restoreAllMocks();
  });

  it('handles web canvas success, missing ctx, tainted canvas, and onerror', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const g = globalThis as unknown as Record<string, unknown>;
    const origImage = g.Image;
    const origDoc = g.document;
    let mode: 'ok' | 'no-ctx' | 'tainted' | 'error' = 'ok';

    g.Image = class {
      width = 160;
      height = 80;
      crossOrigin = '';
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        if (mode === 'error') this.onerror?.();
        else this.onload?.();
      }
    };
    g.document = {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () =>
          mode === 'no-ctx'
            ? null
            : {
                drawImage: jest.fn(),
                getImageData: () => {
                  if (mode === 'tainted') throw new Error('SecurityError');
                  return { data: new Uint8Array([120, 60, 180, 255, 90, 45, 135, 255]) };
                },
              },
      }),
    };
    try {
      const okPalette = await extractPaletteFromImageUri('https://example.com/a.png', false);
      expect(okPalette.primary).toMatch(/^#/);
      mode = 'no-ctx';
      await expect(extractPaletteFromImageUri('https://example.com/a.png', false)).rejects.toThrow(
        'unavailable'
      );
      mode = 'tainted';
      await expect(extractPaletteFromImageUri('https://example.com/a.png', false)).rejects.toThrow(
        'does not allow'
      );
      mode = 'error';
      await expect(extractPaletteFromImageUri('https://example.com/a.png', false)).rejects.toThrow(
        'could not be loaded'
      );
    } finally {
      g.Image = origImage;
      g.document = origDoc;
    }
  });

  it('rejects video URLs and handles native download/decode success and errors', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    await expect(extractPaletteFromImageUri('https://example.com/clip.mp4', false)).rejects.toThrow(
      'Video links'
    );
    mockFileSystem.cacheDirectory = '';
    await expect(extractPaletteFromImageUri('https://example.com/a.jpg', false)).rejects.toThrow(
      'Image cache is unavailable.'
    );
    mockFileSystem.cacheDirectory = 'file:///cache/';
    mockFileSystem.downloadAsync.mockResolvedValueOnce({
      status: 404,
      uri: 'file:///cache/p.jpg',
      headers: {},
    });
    await expect(extractPaletteFromImageUri('https://example.com/a.jpg', false)).rejects.toThrow(
      'HTTP 404'
    );
    mockFileSystem.downloadAsync.mockResolvedValueOnce({
      status: 200,
      uri: 'file:///cache/p.html',
      headers: { 'content-type': 'text/html' },
    });
    await expect(extractPaletteFromImageUri('https://example.com/a', false)).rejects.toThrow();
    mockFileSystem.downloadAsync.mockResolvedValueOnce({
      status: 200,
      uri: 'file:///cache/p.png',
      headers: { 'Content-Type': 'image/png' },
    });
    const palette = await extractPaletteFromImageUri('https://example.com/a.png', true);
    expect(palette.primary).toMatch(/^#/);
    expect(mockFileSystem.deleteAsync).toHaveBeenCalledWith('file:///cache/p.png', {
      idempotent: true,
    });
    mockImageManipulator.manipulateAsync.mockResolvedValueOnce({ uri: 'file:///x.jpg' });
    await expect(extractPaletteFromImageUri('file:///local.jpg', false)).rejects.toThrow(
      'Could not decode image pixels.'
    );
    mockJpegDecode.mockReturnValueOnce(null);
    await expect(extractPaletteFromImageUri('file:///local.jpg', false)).rejects.toThrow(
      'Could not decode image pixels.'
    );
    mockImageManipulator.manipulateAsync.mockRejectedValueOnce('string-error');
    await expect(extractPaletteFromImageUri('file:///local.jpg', false)).rejects.toThrow(
      'Could not extract colors from this image.'
    );
  });
});
