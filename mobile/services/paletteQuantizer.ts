/**
 * @file paletteQuantizer.ts
 * @description K-means redmean RGBA pixel quantization and dynamic palette synthesis (SRP).
 */

import { ExtractedPalette, PRESET_BACKGROUNDS } from './palettePresets';
import { hexToRgb, hslToHex, hueDistance, rgbToHex, rgbToHsl } from './paletteColorMath';

function redmeanDist(a: [number, number, number], b: [number, number, number]): number {
  const rMean = (a[0] + b[0]) * 0.5;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(((2 + rMean / 256) * dr * dr) + (4 * dg * dg) + ((2 + (255 - rMean) / 256) * db * db));
}

/**
 * Quantizes an RGBA pixel buffer into dominant vibrant and complementary theme colors.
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
