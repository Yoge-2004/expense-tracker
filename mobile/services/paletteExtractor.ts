/**
 * @file paletteExtractor.ts
 * @description Zero-native-dependency, client-side dynamic theming and color quantization engine.
 *
 * Extracts dominant vibrant colors (primary, accent, highlight, card surface tint, and border accents)
 * directly from background images, GIFs, and wallpapers on device with 100% offline capability.
 */

import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { ExtractedPalette, PRESET_BACKGROUNDS } from './palettePresets';

export type { ExtractedPalette, PresetBackground } from './palettePresets';
export { PRESET_BACKGROUNDS } from './palettePresets';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Converts `(r, g, b)` integer channels into a lowercase `#rrggbb` hex color string. */
export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Parses a `#rgb` or `#rrggbb` hex color string into `{ r, g, b }` numeric channels. */
export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: Number.parseInt(clean[0] + clean[0], 16) || 0,
      g: Number.parseInt(clean[1] + clean[1], 16) || 0,
      b: Number.parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  return {
    r: Number.parseInt(clean.substring(0, 2), 16) || 0,
    g: Number.parseInt(clean.substring(2, 4), 16) || 0,
    b: Number.parseInt(clean.substring(4, 6), 16) || 0,
  };
}

/** Computes WCAG relative luminance (`0..1`) for a hex color string. */
export function getPerceivedLuminance(r: number, g: number, b: number): number {
  return (r * 299 + g * 587 + b * 114) / 1000;
}

/** Converts `(r, g, b)` channels to `{ h, s, l }`. */
export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return { h: (h + 360) % 360, s, l };
}

/** Converts `(h, s, l)` color values into a `#rrggbb` hex color string. */
export function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (h >= 0 && h < 60) { r1 = c; g1 = x; b1 = 0; }
  else if (h >= 60 && h < 120) { r1 = x; g1 = c; b1 = 0; }
  else if (h >= 120 && h < 180) { r1 = 0; g1 = c; b1 = x; }
  else if (h >= 180 && h < 240) { r1 = 0; g1 = x; b1 = c; }
  else if (h >= 240 && h < 300) { r1 = x; g1 = 0; b1 = c; }
  else { r1 = c; g1 = 0; b1 = x; }
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255)));
  return '#' + [clamp(r1), clamp(g1), clamp(b1)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Computes the shortest angular distance (`0..180` degrees) between two HSL hues. */
export function hueDistance(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/** Derives a harmonious secondary gradient stop color from a primary hex swatch. */
export function derivedGradientEnd(primary: string): string {
  return adjustBrightness(primary, 0.85);
}

/** True when the palette's gradient was chosen by the user rather than derived from the primary. */
export function hasCustomGradient(palette: { primary: string; primaryGradientEnd?: string } | null | undefined): boolean {
  return !!palette && !!palette.primaryGradientEnd
    && palette.primaryGradientEnd.toLowerCase() !== derivedGradientEnd(palette.primary).toLowerCase();
}

export function adjustBrightness(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r * factor, g * factor, b * factor);
}

// Fast Base64 lookup table
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

/** Computes or performs `decode base64 to uint8`. */
export function decodeBase64ToUint8(base64: string): Uint8Array {
  const clean = base64.includes(',') ? base64.split(',')[1] : base64;
  let bufferLength = Math.floor(clean.length * 0.75);
  const len = clean.length;
  if (clean[len - 1] === '=') {
    bufferLength--;
    if (clean[len - 2] === '=') bufferLength--;
  }
  const bytes = new Uint8Array(bufferLength);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const e1 = B64_LOOKUP[clean.charCodeAt(i)];
    const e2 = B64_LOOKUP[clean.charCodeAt(i + 1)];
    const e3 = B64_LOOKUP[clean.charCodeAt(i + 2)];
    const e4 = B64_LOOKUP[clean.charCodeAt(i + 3)];
    bytes[p++] = (e1 << 2) | (e2 >> 4);
    if (clean[i + 2] !== '=') {
      bytes[p++] = ((e2 & 15) << 4) | (e3 >> 2);
    }
    if (clean[i + 3] !== '=') {
      bytes[p++] = ((e3 & 3) << 6) | (e4 & 63);
    }
  }
  return bytes;
}

/**
 * Quantizes RGBA pixel buffer into dominant vibrant and complementary colors.
 */
export function quantizePixels(
  data: Uint8Array | Uint8ClampedArray,
  isLight: boolean
): ExtractedPalette {
  const bins = new Map<number, { r: number; g: number; b: number; count: number }>();
  const totalPixels = Math.floor(data.length / 4);
  const step = Math.max(1, Math.floor(totalPixels / 6000)) * 4;

  for (let i = 0; i < data.length; i += step) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 128) continue;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC < 16 || minC > 246) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const ex = bins.get(key);
    if (ex) {
      ex.r += r;
      ex.g += g;
      ex.b += b;
      ex.count += 1;
    } else {
      bins.set(key, { r, g, b, count: 1 });
    }
  }

  const samples = Array.from(bins.values()).map((b) => ({
    rgb: [b.r / b.count, b.g / b.count, b.b / b.count] as [number, number, number],
    weight: b.count,
  }));

  if (samples.length === 0) {
    return isLight ? PRESET_BACKGROUNDS[0].lightPalette : PRESET_BACKGROUNDS[0].darkPalette;
  }

  const redmeanDist = (a: [number, number, number], b: [number, number, number]): number => {
    const rMean = (a[0] + b[0]) * 0.5;
    const dr = a[0] - b[0];
    const dg = a[1] - b[1];
    const db = a[2] - b[2];
    return Math.sqrt(((2 + rMean / 256) * dr * dr) + (4 * dg * dg) + ((2 + (255 - rMean) / 256) * db * db));
  };

  const k = Math.min(16, samples.length);
  const scoredSamples = samples
    .map((s) => {
      const hsl = rgbToHsl(s.rgb[0], s.rgb[1], s.rgb[2]);
      const midtone = 1 - Math.abs(hsl.l - 0.52) * 0.65;
      return { s, initScore: Math.pow(s.weight, 0.7) * (0.4 + hsl.s * 1.6) * Math.max(0.35, midtone) };
    })
    .sort((a, b) => b.initScore - a.initScore);

  const centroids: Array<[number, number, number]> = [[...scoredSamples[0].s.rgb]];
  while (centroids.length < k) {
    let bestSample: (typeof samples)[number] | null = null;
    let bestVal = -1;
    for (const s of samples) {
      let minD = Infinity;
      for (const c of centroids) {
        const d = redmeanDist(s.rgb, c);
        if (d < minD) minD = d;
      }
      const val = minD * Math.pow(s.weight, 0.35);
      if (val > bestVal) {
        bestVal = val;
        bestSample = s;
      }
    }
    if (!bestSample || bestVal <= 1) break;
    centroids.push([...bestSample.rgb]);
  }

  const clusterWeights = new Array<number>(centroids.length).fill(0);
  for (let iter = 0; iter < 8; iter++) {
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let ci = 0; ci < centroids.length; ci++) {
        const d = redmeanDist(s.rgb, centroids[ci]);
        if (d < bestD) {
          bestD = d;
          bestIdx = ci;
        }
      }
      sums[bestIdx][0] += s.rgb[0] * s.weight;
      sums[bestIdx][1] += s.rgb[1] * s.weight;
      sums[bestIdx][2] += s.rgb[2] * s.weight;
      sums[bestIdx][3] += s.weight;
    }
    for (let ci = 0; ci < centroids.length; ci++) {
      const w = sums[ci][3];
      clusterWeights[ci] = w;
      if (w > 0) {
        centroids[ci] = [sums[ci][0] / w, sums[ci][1] / w, sums[ci][2] / w];
      }
    }
  }

  const totalWeight = clusterWeights.reduce((acc, w) => acc + w, 0) || 1;
  const rawClusters = centroids
    .map((rgb, idx) => {
      const r = Math.round(rgb[0]);
      const g = Math.round(rgb[1]);
      const b = Math.round(rgb[2]);
      const hsl = rgbToHsl(r, g, b);
      const area = clusterWeights[idx] / totalWeight;
      const midtone = 1 - Math.abs(hsl.l - 0.5) * 0.55;
      const score = Math.pow(area, 0.55) * (0.35 + hsl.s * 1.9) * Math.max(0.4, midtone);
      return { r, g, b, rgb: [r, g, b] as [number, number, number], h: hsl.h, s: hsl.s, l: hsl.l, area, score };
    })
    .filter((c) => c.area > 0.004)
    .sort((a, b) => b.score - a.score);

  if (rawClusters.length === 0) {
    return isLight ? PRESET_BACKGROUNDS[0].lightPalette : PRESET_BACKGROUNDS[0].darkPalette;
  }

  const picked: typeof rawClusters = [rawClusters[0]];
  for (const [minHue, minRgb] of [[42, 62], [28, 50], [18, 42], [10, 34], [0, 52], [0, 28]] as const) {
    for (const cand of rawClusters) {
      if (picked.length >= 12) break;
      if (picked.includes(cand)) continue;
      const hueOk = minHue === 0 || picked.every((p) => hueDistance(cand.h, p.h) >= minHue);
      const distOk = picked.every((p) => redmeanDist(cand.rgb, p.rgb) >= minRgb);
      if (hueOk && distOk) picked.push(cand);
    }
  }

  const usable = picked.filter((c) => c.l >= 0.28 && c.l <= 0.78 && c.s >= 0.16);
  const rest = picked.filter((c) => !usable.includes(c));
  const ordered = usable.length > 0 ? [...usable, ...rest] : picked;
  const paletteColors = ordered.map((c) => rgbToHex(c.r, c.g, c.b));

  const base = picked[0];
  let idx = 0;
  while (paletteColors.length < 12) {
    const src = picked[idx % picked.length] || base;
    const shiftL = isLight
      ? Math.max(0.24, Math.min(0.66, src.l + ((idx % 2 === 0 ? -1 : 1) * 0.09 * (Math.floor(idx / 2) + 1))))
      : Math.max(0.32, Math.min(0.76, src.l + ((idx % 2 === 0 ? 1 : -1) * 0.09 * (Math.floor(idx / 2) + 1))));
    const shiftH = (src.h + (idx % 2 === 0 ? 14 : -14) + 360) % 360;
    paletteColors.push(hslToHex(shiftH, src.s, shiftL));
    idx++;
  }

  const primaryHex = paletteColors[0];
  const accentHex = paletteColors[1] || primaryHex;
  const highlightHex = paletteColors[2] || accentHex;

  const pRgb = hexToRgb(primaryHex);
  const hRgb = hexToRgb(highlightHex);
  const aRgb = hexToRgb(accentHex);
  const gradientEndHex = rgbToHex(
    pRgb.r * 0.55 + hRgb.r * 0.45,
    pRgb.g * 0.55 + hRgb.g * 0.45,
    pRgb.b * 0.55 + hRgb.b * 0.45
  );

  const cardSurface = isLight
    ? `rgba(${Math.round(252 * 0.92 + pRgb.r * 0.06 + aRgb.r * 0.02)}, ${Math.round(252 * 0.92 + pRgb.g * 0.06 + aRgb.g * 0.02)}, ${Math.round(252 * 0.92 + pRgb.b * 0.06 + aRgb.b * 0.02)}, 0.92)`
    : `rgba(${Math.round(14 * 0.86 + pRgb.r * 0.10 + aRgb.r * 0.04)}, ${Math.round(18 * 0.86 + pRgb.g * 0.10 + aRgb.g * 0.04)}, ${Math.round(24 * 0.86 + pRgb.b * 0.10 + aRgb.b * 0.04)}, 0.88)`;

  const opaqueSurface = isLight
    ? rgbToHex(244 * 0.92 + pRgb.r * 0.08, 246 * 0.92 + pRgb.g * 0.08, 250 * 0.92 + pRgb.b * 0.08)
    : rgbToHex(10 * 0.86 + pRgb.r * 0.14, 13 * 0.86 + pRgb.g * 0.14, 18 * 0.86 + pRgb.b * 0.14);

  return {
    primary: primaryHex,
    primaryGradientEnd: gradientEndHex,
    accent: accentHex,
    highlight: highlightHex,
    card: cardSurface,
    surface: opaqueSurface,
    borderAccent: `rgba(${aRgb.r}, ${aRgb.g}, ${aRgb.b}, 0.44)`,
    paletteColors,
  };
}

const VIDEO_EXTENSION_RE = /\.(mp4|webm|mov|m4v|avi|mkv|m3u8|ogv)$/i;

/** Computes or performs `is video wallpaper url`. */
export function isVideoWallpaperUrl(uri?: string | null): boolean {
  if (!uri) return false;
  const cleanPath = uri.trim().split(/[?#]/)[0];
  return VIDEO_EXTENSION_RE.test(cleanPath);
}

/** Computes or performs `validate remote image content type`. */
export function validateRemoteImageContentType(contentType?: string | null): void {
  if (!contentType) return;
  const mime = contentType.split(';')[0].trim().toLowerCase();
  if (!mime || mime === 'application/octet-stream') return;
  if (mime.startsWith('video/')) {
    throw new Error('Video links aren’t supported as wallpapers yet. Use a JPG, PNG, WebP, or GIF image link.');
  }
  if (!mime.startsWith('image/')) {
    throw new Error('That link doesn’t point to a direct image. Use a direct JPG, PNG, WebP, or GIF link.');
  }
}

/** Computes or performs `extract palette from image uri`. */
export async function extractPaletteFromImageUri(
  uri: string,
  isLight: boolean
): Promise<ExtractedPalette> {
  try {
    if (isVideoWallpaperUrl(uri)) {
      throw new Error('Video links aren’t supported as wallpapers yet. Use a JPG, PNG, WebP, or GIF image link.');
    }
    if (Platform.OS === 'web') {
      return await new Promise<ExtractedPalette>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const maxDim = 80;
            const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
            canvas.width = Math.max(1, Math.floor(img.width * scale));
            canvas.height = Math.max(1, Math.floor(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('Image processing is unavailable.'));
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            resolve(quantizePixels(imgData.data, isLight));
          } catch {
            reject(new Error('This image URL does not allow palette extraction. Try downloading the image first.'));
          }
        };
        img.onerror = () => reject(new Error('Image could not be loaded. Check the URL and access permissions.'));
        img.src = uri;
      });
    }

    let sourceUri = uri;
    let downloadedUri: string | null = null;
    if (/^https?:\/\//i.test(uri)) {
      if (!FileSystem.cacheDirectory) throw new Error('Image cache is unavailable.');
      const extension = uri.split(/[?#]/)[0].match(/\.(jpe?g|png|webp|gif)$/i)?.[1]?.toLowerCase() || 'img';
      const destination = `${FileSystem.cacheDirectory}palette-${Date.now()}.${extension}`;
      const download = await FileSystem.downloadAsync(uri, destination);
      if (download.status < 200 || download.status >= 300) {
        await FileSystem.deleteAsync(download.uri, { idempotent: true }).catch(() => {});
        throw new Error(`Couldn’t download that image (HTTP ${download.status}). Check the link and try again.`);
      }
      const headers = (download.headers ?? {}) as Record<string, string>;
      const contentType = headers['content-type'] ?? headers['Content-Type'] ?? null;
      try {
        validateRemoteImageContentType(contentType);
      } catch (typeErr) {
        await FileSystem.deleteAsync(download.uri, { idempotent: true }).catch(() => {});
        throw typeErr;
      }
      sourceUri = download.uri;
      downloadedUri = download.uri;
    }

    let normalized: Awaited<ReturnType<typeof ImageManipulator.manipulateAsync>>;
    try {
      normalized = await ImageManipulator.manipulateAsync(
        sourceUri,
        [{ resize: { width: 160 } }],
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
    } finally {
      if (downloadedUri) await FileSystem.deleteAsync(downloadedUri, { idempotent: true }).catch(() => {});
    }
    const base64 = normalized.base64;
    if (!base64) throw new Error('Could not decode image pixels.');

    const bytes = decodeBase64ToUint8(base64);
    const jpeg = require('jpeg-js');
    const rawImage = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 64 });

    if (rawImage && rawImage.data) {
      return quantizePixels(rawImage.data, isLight);
    }
    throw new Error('Could not decode image pixels.');
  } catch (err) {
    console.warn('[PaletteExtractor] Image decode failed:', err);
    throw err instanceof Error ? err : new Error('Could not extract colors from this image.');
  }
}
