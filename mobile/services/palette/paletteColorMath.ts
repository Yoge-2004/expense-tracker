/**
 * @file paletteColorMath.ts
 * @description Color space conversion, base64 decoding, and remote wallpaper MIME validation helpers (SRP).
 */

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

/** Computes perceived luminance (`0..255`) for `(r, g, b)` channels. */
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

export function adjustBrightness(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r * factor, g * factor, b * factor);
}

/** Derives a harmonious secondary gradient stop color from a primary hex swatch. */
export function derivedGradientEnd(primary: string): string {
  return adjustBrightness(primary, 0.85);
}

/** True when the palette's gradient was chosen by the user rather than derived from the primary. */
export function hasCustomGradient(
  palette: { primary: string; primaryGradientEnd?: string } | null | undefined
): boolean {
  return !!palette && !!palette.primaryGradientEnd
    && palette.primaryGradientEnd.toLowerCase() !== derivedGradientEnd(palette.primary).toLowerCase();
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = new Uint8Array(256);
for (let i = 0; i < B64_CHARS.length; i++) {
  B64_LOOKUP[B64_CHARS.charCodeAt(i)] = i;
}

/** Decodes a standard Base64 string (with or without data-URI prefix) into a Uint8Array. */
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
    if (clean[i + 2] !== '=') bytes[p++] = ((e2 & 15) << 4) | (e3 >> 2);
    if (clean[i + 3] !== '=') bytes[p++] = ((e3 & 3) << 6) | (e4 & 63);
  }
  return bytes;
}

const VIDEO_EXTENSION_RE = /\.(mp4|webm|mov|m4v|avi|mkv|m3u8|ogv)$/i;

/** Returns true if a wallpaper URL points to a video file extension. */
export function isVideoWallpaperUrl(uri?: string | null): boolean {
  if (!uri) return false;
  const cleanPath = uri.trim().split(/[?#]/)[0];
  return VIDEO_EXTENSION_RE.test(cleanPath);
}

/** Validates that a remote wallpaper HTTP response Content-Type is a supported image MIME. */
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
