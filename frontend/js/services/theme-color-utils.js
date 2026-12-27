/**
 * @fileoverview Pure WCAG color math and contrast calibration helpers.
 * Re-exports `extractClustersFromCanvas` from `theme-palette-clusterer.js`.
 *
 * @module services/theme-color-utils
 */
export { extractClustersFromCanvas } from "./theme-palette-clusterer.js";

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Pure color/contrast helper `hexToRgb`. */
export function hexToRgb(hex) {
  if (typeof hex !== "string" || !HEX_COLOR_RE.test(hex.trim())) return null;
  const h = hex.trim().slice(1);
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Pure color/contrast helper `rgbToHex`. */
export function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

/** Pure color/contrast helper `relativeLuminance`. */
export function relativeLuminance(r, g, b) {
  const toLinear = (v) => {
    const s = Math.max(0, Math.min(255, v)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Pure color/contrast helper `contrastRatio`. */
export function contrastRatio(lumA, lumB) {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

/** Pure color/contrast helper `rgbToHsl`. */
export function rgbToHsl(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return [(h + 360) % 360, s, l];
}

/** Pure color/contrast helper `hslToRgb`. */
export function hslToRgb(h, s, l) {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hn < 60) { r1 = c; g1 = x; }
  else if (hn < 120) { r1 = x; g1 = c; }
  else if (hn < 180) { g1 = c; b1 = x; }
  else if (hn < 240) { g1 = x; b1 = c; }
  else if (hn < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  return [
    Math.max(0, Math.min(255, Math.round((r1 + m) * 255))),
    Math.max(0, Math.min(255, Math.round((g1 + m) * 255))),
    Math.max(0, Math.min(255, Math.round((b1 + m) * 255))),
  ];
}

/** Pure color/contrast helper `hueDist`. */
export function hueDist(h1, h2) {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Ensures adaptive/cloud accent colors meet legible UI contrast against dark or light surfaces
 * by tuning HSL lightness while preserving chromatic saturation.
 */
export function ensureReadableAccent(hex, isLight) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  let [r, g, b] = rgb;
  let [h, s, l] = rgbToHsl(r, g, b);
  const surfaceLum = isLight ? relativeLuminance(248, 246, 242) : relativeLuminance(15, 20, 26);
  let lum = relativeLuminance(r, g, b);
  // Keep the EXACT extracted image color untouched when already legible (>= 3.2:1 UI contrast);
  // otherwise nudge ONLY lightness by the smallest step needed — never alter hue or saturation.
  if (contrastRatio(lum, surfaceLum) < 3.2) {
    for (let step = 0; step < 24 && contrastRatio(lum, surfaceLum) < 3.2; step++) {
      l = isLight ? Math.max(0.18, l - 0.025) : Math.min(0.82, l + 0.025);
      [r, g, b] = hslToRgb(h, s, l);
      lum = relativeLuminance(r, g, b);
    }
  }
  const safeHex = rgbToHex(r, g, b);
  return { hex: safeHex, rgb: [r, g, b], lum, h, s, l };
}

/** Pure color/contrast helper `readableButtonInk`. */
export function readableButtonInk(bgLum) {
  return bgLum > 0.34 ? "#0b1017" : "#f8fafc";
}

/** Pure color/contrast helper `redmeanDist`. */
export function redmeanDist(a, b) {
  const rMean = (a[0] + b[0]) * 0.5;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(((2 + rMean / 256) * dr * dr) + (4 * dg * dg) + ((2 + (255 - rMean) / 256) * db * db));
}

/** Pure color/contrast helper `mixRgb`. */
export function mixRgb(baseRgb, tintRgb, amount) {
  return [
    Math.round(baseRgb[0] * (1 - amount) + tintRgb[0] * amount),
    Math.round(baseRgb[1] * (1 - amount) + tintRgb[1] * amount),
    Math.round(baseRgb[2] * (1 - amount) + tintRgb[2] * amount),
  ];
}
