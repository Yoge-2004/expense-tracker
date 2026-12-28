/**
 * @file paletteColorMath.test.ts
 * @description Unit tests for RGB/HEX/HSL color math, gradient helpers, Base64 decoding,
 * and remote wallpaper video/MIME validation guards.
 */

import {
  adjustBrightness,
  decodeBase64ToUint8,
  derivedGradientEnd,
  getPerceivedLuminance,
  hasCustomGradient,
  hexToRgb,
  hslToHex,
  hueDistance,
  isVideoWallpaperUrl,
  rgbToHex,
  rgbToHsl,
  validateRemoteImageContentType,
} from '../services/palette/paletteColorMath';

describe('paletteColorMath', () => {
  it('converts between RGB, HEX, and luminance with clamping and shorthand parsing', () => {
    expect(rgbToHex(17, 34, 51)).toBe('#112233');
    expect(rgbToHex(-10, 300, 128.4)).toBe('#00ff80');

    expect(hexToRgb('#abc')).toEqual({ r: 170, g: 187, b: 204 });
    expect(hexToRgb('#112233')).toEqual({ r: 17, g: 34, b: 51 });
    expect(hexToRgb('#zz')).toEqual({ r: 0, g: 0, b: 0 });
    expect(hexToRgb('#zzz')).toEqual({ r: 0, g: 0, b: 0 });

    expect(getPerceivedLuminance(0, 0, 0)).toBe(0);
    expect(getPerceivedLuminance(255, 255, 255)).toBe(255);
  });

  it('converts across all HSL hue sectors and computes shortest hue distance', () => {
    expect(rgbToHsl(128, 128, 128).s).toBe(0);
    for (const [r, g, b] of [
      [255, 0, 0],
      [255, 200, 0],
      [180, 255, 100],
      [0, 255, 0],
      [0, 255, 200],
      [100, 180, 255],
      [0, 0, 255],
      [200, 0, 255],
      [255, 0, 80],
    ]) {
      const { h, s, l } = rgbToHsl(r, g, b);
      const hex = hslToHex(h, s, l);
      const round = hexToRgb(hex);
      expect(Math.abs(round.r - r)).toBeLessThanOrEqual(2);
      expect(Math.abs(round.g - g)).toBeLessThanOrEqual(2);
      expect(Math.abs(round.b - b)).toBeLessThanOrEqual(2);
    }

    expect(hueDistance(10, 350)).toBe(20);
    expect(hueDistance(10, 70)).toBe(60);
    expect(hslToHex(-30, 1, 0.5)).toBe('#ff0080');
  });

  it('adjusts brightness and detects custom vs derived gradients', () => {
    expect(adjustBrightness('#646464', 0.5)).toBe('#323232');
    const derived = derivedGradientEnd('#4b9aab');
    expect(hasCustomGradient(null)).toBe(false);
    expect(hasCustomGradient({ primary: '#4b9aab' })).toBe(false);
    expect(hasCustomGradient({ primary: '#4b9aab', primaryGradientEnd: derived })).toBe(false);
    expect(hasCustomGradient({ primary: '#4b9aab', primaryGradientEnd: '#ff00aa' })).toBe(true);
  });

  it('decodes standard and padded Base64 strings with or without data-URI prefix', () => {
    expect(Array.from(decodeBase64ToUint8('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(decodeBase64ToUint8('AQI='))).toEqual([1, 2]);
    expect(Array.from(decodeBase64ToUint8('AQ=='))).toEqual([1]);
    expect(Array.from(decodeBase64ToUint8('data:application/octet-stream;base64,AQID'))).toEqual([1, 2, 3]);
  });

  it('detects video wallpaper URLs and validates remote image MIME types', () => {
    expect(isVideoWallpaperUrl(null)).toBe(false);
    expect(isVideoWallpaperUrl('https://cdn.example.com/loop.mp4?v=1')).toBe(true);
    expect(isVideoWallpaperUrl('https://cdn.example.com/clip.WEBM#t=2')).toBe(true);
    expect(isVideoWallpaperUrl('https://cdn.example.com/wall.png')).toBe(false);

    expect(() => validateRemoteImageContentType(null)).not.toThrow();
    expect(() => validateRemoteImageContentType('')).not.toThrow();
    expect(() => validateRemoteImageContentType('application/octet-stream')).not.toThrow();
    expect(() => validateRemoteImageContentType('image/webp; charset=utf-8')).not.toThrow();
    expect(() => validateRemoteImageContentType('video/mp4')).toThrow(/Video links/);
    expect(() => validateRemoteImageContentType('text/html')).toThrow(/direct image/);
  });
});
