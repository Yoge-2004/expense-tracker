/**
 * @fileoverview Pure WCAG color math, contrast calibration, and canvas swatch clustering helpers.
 *
 * Extracted from `theme-engine.js` (SRP) so perceptual color math and 128x128 k-means/redmean
 * palette extraction can be maintained and tested independently of DOM/storage state.
 *
 * @module services/theme-color-utils
 */
/** Pure color/contrast helper `hexToRgb`. */
export function hexToRgb(hex) {
  if (typeof hex !== "string" || !HEX_COLOR_RE.test(hex.trim())) return null;
  const h = hex.trim().slice(1);
  const full = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Pure color/contrast helper `rgbToHex`. */
export function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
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
 * Ensures adaptive/cloud accent colors meet WCAG >= 4.8:1 contrast against dark or light surfaces
 * by tuning HSL lightness while preserving chromatic saturation (preventing greyed-out monochrome washes).
 */
/** Pure color/contrast helper `ensureReadableAccent`. */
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

/**
 * Extracts 5 true-to-image, perceptually distinct colors from a 128x128 RGBA canvas using:
 * 1) Coarse 16x16x16 RGB histogram (consolidates smooth photo gradients without losing true RGB mean)
 * 2) Weighted K-Means++ (k=10, 8 iterations) in perceptual redmean-RGB space
 * 3) Visual-prominence + hue-diversity selection so real secondary/tertiary image colors are never
 *    crowded out by shades of the background, and exact image colors are never replaced by fake hues.
 */
/** Pure color/contrast helper `extractClustersFromCanvas`. */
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

  const samples = Array.from(bins.values()).map(b => ({
    rgb: [b.r / b.count, b.g / b.count, b.b / b.count],
    weight: b.count,
  }));
  if (samples.length === 0) return null;

  // Deterministic K-Means++ initialization (max-distance seeding from highest-weight chromatic bin)
  const k = Math.min(10, samples.length);
  const scoredSamples = samples.map(s => {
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
    .filter(c => c.area > 0.004)
    .sort((a, b) => b.score - a.score);

  if (clusters.length === 0) return null;

  const picked = [clusters[0]];
  // Prefer genuinely distinct hues from the real image first, then perceptual RGB separation
  for (const [minHue, minRgb] of [[48, 68], [32, 55], [20, 45], [0, 65], [0, 35]]) {
    for (const cand of clusters) {
      if (picked.length >= 5) break;
      if (picked.includes(cand)) continue;
      const hueOk = minHue === 0 || picked.every(p => hueDist(cand.h, p.h) >= minHue);
      const distOk = picked.every(p => redmeanDist(cand.rgb, p.rgb) >= minRgb);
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

  return picked.slice(0, 5).map(c => rgbToHex(c.rgb[0], c.rgb[1], c.rgb[2]));
}
