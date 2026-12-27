/**
 * @fileoverview 128x128 canvas swatch clustering using coarse RGB histograms and weighted K-Means++
 * in perceptual redmean-RGB space.
 *
 * @module services/theme-palette-clusterer
 */
import { rgbToHsl, hslToRgb, hueDist, redmeanDist, rgbToHex } from "./theme-color-utils.js";

/**
 * Extracts 5 true-to-image, perceptually distinct colors from a 128x128 RGBA canvas using:
 * 1) Coarse 16x16x16 RGB histogram (consolidates smooth photo gradients without losing true RGB mean)
 * 2) Weighted K-Means++ (k=10, 8 iterations) in perceptual redmean-RGB space
 * 3) Visual-prominence + hue-diversity selection so real secondary/tertiary image colors are never
 *    crowded out by shades of the background, and exact image colors are never replaced by fake hues.
 */
export function extractClustersFromCanvas(ctx) {
  const data = ctx.getImageData(0, 0, 128, 128).data;
  const bins = new Map();
  for (let i = 0; i < data.length; i += 8) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 128) continue;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC < 16 || minC > 246) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const ex = bins.get(key);
    if (ex) {
      ex.r += r; ex.g += g; ex.b += b; ex.count += 1;
    } else {
      bins.set(key, { r, g, b, count: 1 });
    }
  }

  const samples = Array.from(bins.values()).map((b) => ({
    rgb: [b.r / b.count, b.g / b.count, b.b / b.count],
    weight: b.count,
  }));
  if (samples.length === 0) return null;

  // Deterministic K-Means++ initialization (max-distance seeding from highest-weight chromatic bin)
  const k = Math.min(10, samples.length);
  const scoredSamples = samples.map((s) => {
    const [, sat, lit] = rgbToHsl(s.rgb[0], s.rgb[1], s.rgb[2]);
    const midtone = 1 - Math.abs(lit - 0.52) * 0.65;
    return { s, initScore: Math.pow(s.weight, 0.7) * (0.4 + sat * 1.6) * Math.max(0.35, midtone) };
  }).sort((a, b) => b.initScore - a.initScore);

  const centroids = [[...scoredSamples[0].s.rgb]];
  while (centroids.length < k) {
    let bestSample = null;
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

  // 8 weighted K-Means refinement iterations
  const clusterWeights = new Array(centroids.length).fill(0);
  for (let iter = 0; iter < 8; iter++) {
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let bestIdx = 0;
      let bestD = Infinity;
      for (let ci = 0; ci < centroids.length; ci++) {
        const d = redmeanDist(s.rgb, centroids[ci]);
        if (d < bestD) { bestD = d; bestIdx = ci; }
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
  const clusters = centroids
    .map((rgb, idx) => {
      const r = Math.round(rgb[0]), g = Math.round(rgb[1]), b = Math.round(rgb[2]);
      const [h, s, l] = rgbToHsl(r, g, b);
      const area = clusterWeights[idx] / totalWeight;
      const midtone = 1 - Math.abs(l - 0.5) * 0.55;
      // Visually salient real image colors rank highest without discarding dominant muted tones
      const score = Math.pow(area, 0.55) * (0.35 + s * 1.9) * Math.max(0.4, midtone);
      return { rgb: [r, g, b], h, s, l, area, score };
    })
    .filter((c) => c.area > 0.004)
    .sort((a, b) => b.score - a.score);

  if (clusters.length === 0) return null;

  const picked = [clusters[0]];
  // Prefer genuinely distinct hues from the real image first, then perceptual RGB separation
  for (const [minHue, minRgb] of [[48, 68], [32, 55], [20, 45], [0, 65], [0, 35]]) {
    for (const cand of clusters) {
      if (picked.length >= 5) break;
      if (picked.includes(cand)) continue;
      const hueOk = minHue === 0 || picked.every((p) => hueDist(cand.h, p.h) >= minHue);
      const distOk = picked.every((p) => redmeanDist(cand.rgb, p.rgb) >= minRgb);
      if (hueOk && distOk) picked.push(cand);
    }
  }

  // Only add gentle tonal variations if the image itself has fewer than 5 real colors
  let idx = 0;
  while (picked.length < 5) {
    const src = picked[idx % picked.length];
    const shiftL = Math.max(0.26, Math.min(0.76, src.l + ((idx % 2 === 0 ? 1 : -1) * 0.1 * (Math.floor(idx / 2) + 1))));
    const shiftH = (src.h + (idx % 2 === 0 ? 14 : -14) + 360) % 360;
    picked.push({ rgb: hslToRgb(shiftH, src.s, shiftL), h: shiftH, s: src.s, l: shiftL });
    idx++;
  }

  return picked.slice(0, 5).map((c) => rgbToHex(c.rgb[0], c.rgb[1], c.rgb[2]));
}
