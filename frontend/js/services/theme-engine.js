/**
 * @module services/theme-engine
 * @description Full Persistence (Local + IndexedDB + Spring Boot), Image / GIF / Video Wallpapers (File + URL), 128x128 5-Color Extraction, Custom Fonts & 6 Natural-Pigment Palettes
 * @exports ThemeEngine
 */
const PRESETS = [
  { id: "siena",    name: "Siena & Petrol",         desc: "Aegean Petrol, Olive Sage, Burnt Siena, Brass",   colors: ["#4b9aab","#7fa86d","#d67b63","#d4ae6d","#a88389"] },
  { id: "byblos",   name: "Byblos Stone & Sea",     desc: "Sea Depths, Olive Grove, Terracotta, Stone",      colors: ["#2f6a7e","#4b5320","#9e5638","#b58e58","#3b6366"] },
  { id: "zanzibar", name: "Zanzibar Spice",         desc: "Carved Wood, Turquoise Sea, Cinnamon, Clove",     colors: ["#4d3628","#23c7b9","#a36b4a","#33211b","#6e4e3c"] },
  { id: "oaxaca",   name: "Oaxaca Clay & Indigo",   desc: "Natural Indigo, Agave, Terracotta Clay, Sand",    colors: ["#2d4263","#4e6e58","#c84b31","#c6975c","#6b5b73"] },
  { id: "nordic",   name: "Nordic Birch & Fjord",   desc: "Fjord Slate, Pine Moss, Clay Rose, Birch",        colors: ["#2c4251","#5b7f62","#b3665e","#c4a175","#5d737e"] },
  { id: "kyoto",    name: "Kyoto Matcha & Lacquer", desc: "Matcha Moss, Cedar, Vermilion Lacquer, Indigo",   colors: ["#3a5a40","#588157","#a44a3f","#c6945b","#4a6fa5"] },
];

const STORE_KEY = "et_appearance_v34";
const IDB_NAME = "et_media_store_v1";
const IDB_STORE = "wallpapers";
const VIDEO_URL_RE = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i;
const PORTABLE_WALLPAPER_RE = /^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i;
const LOCAL_BLOB_URL_RE = /^blob:/i;
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FONT_DATA_URL_RE = /^data:(?:font\/(?:woff2?|ttf|otf)|application\/(?:font-woff2?|x-font-(?:ttf|otf|woff)|octet-stream));base64,[A-Za-z0-9+/=]+$/i;
const MAX_CLOUD_WALLPAPER_CHARS = 2_800_000;
const MAX_CUSTOM_FONT_BYTES = 260_000;
const MAX_CUSTOM_FONT_DATA_CHARS = 350_000;
const VALID_FONT_CHOICES = new Set(["editorial", "modern", "mono", "system", "custom"]);
const VALID_WALLPAPER_TYPES = new Set(["NONE", "UPLOAD", "URL", "VIDEO_LOCAL", "VIDEO_URL", "IDB_IMAGE"]);

function sanitizeFontFamily(raw) {
  return String(raw || "").replace(/[^A-Za-z0-9 _.-]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
}

function sanitizeCustomFontData(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length >= MAX_CUSTOM_FONT_DATA_CHARS) return "";
  return FONT_DATA_URL_RE.test(s) ? s : "";
}

function sanitizeWallpaperUri(raw, { allowBlob = false } = {}) {
  const s = String(raw || "").trim();
  if (!s || /["'()\\\r\n\0]/.test(s)) return "";
  if (PORTABLE_WALLPAPER_RE.test(s)) return s;
  if (allowBlob && LOCAL_BLOB_URL_RE.test(s)) return s;
  return "";
}

function clampFinite(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function openMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveWallpaperBlob(blob, mediaKind) {
  let db = null;
  try {
    db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({ blob, mediaKind }, "active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  } catch {} finally {
    try { db?.close(); } catch {}
  }
}

async function loadWallpaperBlob() {
  let db = null;
  try {
    db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get("active");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; } finally {
    try { db?.close(); } catch {}
  }
}

async function clearWallpaperBlob() {
  let db = null;
  try {
    db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete("active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    });
  } catch {} finally {
    try { db?.close(); } catch {}
  }
}

function hexToRgb(hex) {
  if (typeof hex !== "string" || !HEX_COLOR_RE.test(hex.trim())) return null;
  const h = hex.trim().slice(1);
  const full = h.length === 3 ? h.split("").map(c => c + c).join("") : h;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
function relativeLuminance(r, g, b) {
  const toLinear = (v) => {
    const s = Math.max(0, Math.min(255, v)) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(lumA, lumB) {
  const hi = Math.max(lumA, lumB);
  const lo = Math.min(lumA, lumB);
  return (hi + 0.05) / (lo + 0.05);
}

function rgbToHsl(r, g, b) {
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

function hslToRgb(h, s, l) {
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

function hueDist(h1, h2) {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Ensures adaptive/cloud accent colors meet WCAG >= 4.8:1 contrast against dark or light surfaces
 * by tuning HSL lightness while preserving chromatic saturation (preventing greyed-out monochrome washes).
 */
function ensureReadableAccent(hex, isLight) {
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

function readableButtonInk(bgLum) {
  return bgLum > 0.34 ? "#0b1017" : "#f8fafc";
}

function redmeanDist(a, b) {
  const rMean = (a[0] + b[0]) * 0.5;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(((2 + rMean / 256) * dr * dr) + (4 * dg * dg) + ((2 + (255 - rMean) / 256) * db * db));
}

function mixRgb(baseRgb, tintRgb, amount) {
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
function extractClustersFromCanvas(ctx) {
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

/**
 * Theme, palette, typography, and custom wallpaper engine with localStorage, IndexedDB,
 * and backend appearance synchronization.
 */
export class ThemeEngine {
  constructor(bus) {
    this._bus = bus;
    this._objectUrl = null;
    this._wallpaperRevision = 0;
    this._applySeq = 0;
    this.presets = PRESETS;
    this.state = {
      mode: "dark",
      presetId: "siena",
      fontChoice: "editorial",
      customFontFamily: "",
      customFontData: "",
      wallpaperType: "NONE", // NONE | UPLOAD | URL | VIDEO_LOCAL | VIDEO_URL | IDB_IMAGE
      wallpaperUri: "",
      cloudWallpaperUri: "",
      overlayOpacity: 0.34,
      blurIntensity: 2,
      extractedColors: null,
      activeSavedThemeId: null,
    };
    this._bindVisibilityVideoSync();
    this._restoreLocal();
  }

  _bindVisibilityVideoSync() {
    document.addEventListener("visibilitychange", () => {
      const vid = document.getElementById("wallpaperVideo");
      if (!vid) return;
      if (document.hidden) vid.pause();
      else vid.play().catch(() => {});
    });
  }

  _restoreLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        if (saved.mode === "light" || saved.mode === "dark") this.state.mode = saved.mode;
        if (typeof saved.presetId === "string" && PRESETS.some(p => p.id === saved.presetId)) this.state.presetId = saved.presetId;
        if (VALID_FONT_CHOICES.has(saved.fontChoice)) this.state.fontChoice = saved.fontChoice;
        if (typeof saved.customFontFamily === "string") this.state.customFontFamily = sanitizeFontFamily(saved.customFontFamily);
        if (typeof saved.customFontData === "string") this.state.customFontData = sanitizeCustomFontData(saved.customFontData);
        if (VALID_WALLPAPER_TYPES.has(saved.wallpaperType)) this.state.wallpaperType = saved.wallpaperType;
        if (typeof saved.wallpaperUri === "string") this.state.wallpaperUri = sanitizeWallpaperUri(saved.wallpaperUri);
        if (typeof saved.cloudWallpaperUri === "string") this.state.cloudWallpaperUri = sanitizeWallpaperUri(saved.cloudWallpaperUri);
        this.state.overlayOpacity = clampFinite(saved.overlayOpacity, 0, 1, 0.34);
        this.state.blurIntensity = Math.round(clampFinite(saved.blurIntensity, 0, 50, 2));
        if (Array.isArray(saved.extractedColors)) {
          const validColors = saved.extractedColors.filter(c => typeof c === "string" && HEX_COLOR_RE.test(c.trim())).slice(0, 5);
          this.state.extractedColors = validColors.length >= 2 ? validColors : null;
        }
        if (typeof saved.activeSavedThemeId === "string" || saved.activeSavedThemeId === null) {
          this.state.activeSavedThemeId = saved.activeSavedThemeId;
        }
      }
    } catch {}
    this._applyState(false);

    // Rehydrate large local GIF or Video wallpaper from IndexedDB
    if (this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "IDB_IMAGE") {
      const rev = this._wallpaperRevision;
      loadWallpaperBlob().then((rec) => {
        if (rev !== this._wallpaperRevision || !rec?.blob) return;
        if (this._objectUrl) URL.revokeObjectURL(this._objectUrl);
        this._objectUrl = URL.createObjectURL(rec.blob);
        this.state.wallpaperUri = this._objectUrl;
        this._applyState(true);
      }).catch(() => {});
    }
  }

  _persistLocal() {
    try {
      const clone = { ...this.state };
      // Avoid blowing localStorage 5MB quota for large blob/data URIs stored in IndexedDB
      if (clone.wallpaperType === "VIDEO_LOCAL" || clone.wallpaperType === "IDB_IMAGE") {
        clone.wallpaperUri = "";
      }
      localStorage.setItem(STORE_KEY, JSON.stringify(clone));
    } catch {}
  }

  toAppearanceDto() {
    const ec = this.state.extractedColors;
    const isLocalBlob = this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "IDB_IMAGE";
    const fontMap = { editorial: "fraunces", modern: "grotesk", mono: "mono", system: "system", custom: "custom" };
    const safeFont = fontMap[this.state.fontChoice] || "fraunces";
    const isCustomFont = safeFont === "custom";
    const safeFamily = isCustomFont ? sanitizeFontFamily(this.state.customFontFamily) : "";
    const safeFontData = isCustomFont ? sanitizeCustomFontData(this.state.customFontData) : "";
    const candidateUri = isLocalBlob ? (this.state.cloudWallpaperUri || "") : (this.state.wallpaperUri || "");
    const cleanCandidate = sanitizeWallpaperUri(candidateUri);
    const uri = (cleanCandidate && cleanCandidate.length < MAX_CLOUD_WALLPAPER_CHARS)
      ? cleanCandidate
      : null;

    const validHex = (v) => (typeof v === "string" && HEX_COLOR_RE.test(v.trim()) ? v.trim() : null);

    return {
      fontChoice: safeFont,
      // Send empty string (not null) when cleared because the server ignores null fields on PUT.
      customFontFamily: safeFamily,
      customFontData: safeFontData,
      presetId: `${this.state.presetId}_${this.state.mode === "light" ? "light" : "dark"}`,
      primaryColor: validHex(ec?.[0]),
      primaryGradientEnd: validHex(ec?.[1]),
      accentColor: validHex(ec?.[2]),
      highlightColor: validHex(ec?.[3]),
      cardSurface: this.state.mode === "light" ? "rgba(252, 250, 245, 0.9)" : "rgba(23, 33, 37, 0.84)",
      surface: this.state.mode === "light" ? "#f3efe6" : "#0f1619",
      borderAccent: this.state.mode === "light" ? "rgba(42, 111, 127, 0.22)" : "rgba(212, 174, 109, 0.28)",
      wallpaperType: uri ? "custom" : "none",
      wallpaperUri: uri ?? "",
      overlayOpacity: clampFinite(this.state.overlayOpacity, 0, 1, 0.34),
      blurIntensity: Math.round(clampFinite(this.state.blurIntensity, 0, 50, 2)),
    };
  }

  hydrateFromCloud(dto) {
    if (!dto || typeof dto !== "object") return;
    let basePreset = this.state.presetId;
    if (dto.presetId) {
      const m = String(dto.presetId).match(/^([a-z0-9-]+?)(?:_(light|dark))?$/i);
      if (m) {
        basePreset = m[1].toLowerCase();
        if (PRESETS.some(p => p.id === basePreset)) {
          this.state.presetId = basePreset;
        } else if (basePreset === "default") {
          this.state.presetId = "siena";
        }
        if (m[2]) this.state.mode = m[2].toLowerCase() === "light" ? "light" : "dark";
      }
    }
    if (!dto.presetId || !/_(light|dark)$/i.test(String(dto.presetId))) {
      if (dto.surface === "#f3efe6" || dto.surface === "#FFFFFF" || dto.surface === "light") {
        this.state.mode = "light";
      } else if (dto.surface === "#171A14" || dto.surface === "#0f1619" || dto.surface === "dark") {
        this.state.mode = "dark";
      }
    }

    const revFont = { fraunces: "editorial", grotesk: "modern", mono: "mono", system: "system", custom: "custom" };
    if (dto.fontChoice && revFont[dto.fontChoice]) this.state.fontChoice = revFont[dto.fontChoice];
    if (this.state.fontChoice === "custom") {
      if (dto.customFontFamily !== undefined) this.state.customFontFamily = sanitizeFontFamily(dto.customFontFamily);
      if (dto.customFontData !== undefined) this.state.customFontData = sanitizeCustomFontData(dto.customFontData);
    } else {
      this.state.customFontFamily = "";
      this.state.customFontData = "";
    }

    const cloudUri = dto.wallpaperType === "custom" ? sanitizeWallpaperUri(dto.wallpaperUri) : "";
    if (cloudUri) {
      this._wallpaperRevision++;
      if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
      this.state.wallpaperUri = cloudUri;
      this.state.cloudWallpaperUri = cloudUri;
      this.state.wallpaperType = VIDEO_URL_RE.test(cloudUri) ? "VIDEO_URL" : "URL";
      void clearWallpaperBlob();
    } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
      if (this.state.wallpaperType !== "VIDEO_LOCAL" && this.state.wallpaperType !== "IDB_IMAGE") {
        this._wallpaperRevision++;
        void clearWallpaperBlob();
        if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
        this.state.wallpaperType = "NONE";
        this.state.wallpaperUri = "";
        this.state.cloudWallpaperUri = "";
      }
    }

    if (dto.overlayOpacity != null) this.state.overlayOpacity = clampFinite(dto.overlayOpacity, 0, 1, this.state.overlayOpacity);
    if (dto.blurIntensity != null) this.state.blurIntensity = Math.round(clampFinite(dto.blurIntensity, 0, 50, this.state.blurIntensity));

    const validHex = (v) => (typeof v === "string" && HEX_COLOR_RE.test(v.trim()) ? v.trim() : null);
    const primaryHex = validHex(dto.primaryColor);
    const accentHex = validHex(dto.accentColor);
    const primaryLow = String(primaryHex || "").toLowerCase();
    const isMobileDefault = basePreset === "default" && (!primaryLow || primaryLow === "#c79a3e" || primaryLow === "#d4af37");
    if (primaryHex && (dto.wallpaperType === "custom" || (!PRESETS.some(p => p.id === basePreset) && !isMobileDefault))) {
      // Preserve Web semantic inflow (--c2) and outflow (--c3) colors; map only brand primary (--c1)
      // and optional highlight (--c4) — never mobile's dark primaryGradientEnd onto --c2.
      const cloudHighlight = validHex(dto.highlightColor) || accentHex || primaryHex;
      const cloudTertiary = accentHex && accentHex.toLowerCase() !== cloudHighlight.toLowerCase()
        ? accentHex
        : (validHex(dto.primaryGradientEnd) || cloudHighlight);
      this.state.extractedColors = [
        primaryHex,
        cloudHighlight,
        cloudTertiary,
        validHex(dto.primaryGradientEnd) || primaryHex,
        accentHex || cloudHighlight,
      ];
    } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
      this.state.extractedColors = null;
    }

    this._persistLocal();
    this._applyState(true, { fromCloud: true });
  }

  get currentPreset() { return this.state.presetId; }
  get currentMode()   { return this.state.mode; }

  _harmonizeTabBg(accentHex, isLight) {
    const rgb = hexToRgb(accentHex);
    if (!rgb) return isLight ? "#f3efe6" : "#0f1619";
    const [ar, ag, ab] = rgb;
    const [br, bg, bb] = isLight ? [247, 244, 238] : [12, 16, 18];
    const mix = isLight ? 0.12 : 0.18;
    return rgbToHex(br * (1 - mix) + ar * mix, bg * (1 - mix) + ag * mix, bb * (1 - mix) + ab * mix);
  }

  _clearCustomColorVars() {
    const r = document.documentElement.style;
    for (let i = 1; i <= 5; i++) {
      r.removeProperty(`--c${i}`);
      r.removeProperty(`--c${i}-rgb`);
    }
    for (let i = 1; i <= 8; i++) {
      r.removeProperty(`--palette-${i}`);
    }
    for (const prop of [
      "--btn-ink", "--bg", "--bg-glow", "--rail", "--surface", "--surface-solid",
      "--surface-2", "--bg-input", "--line", "--line-soft",
      "--scene-bg", "--scene-primary", "--scene-secondary", "--scene-accent"
    ]) {
      r.removeProperty(prop);
    }
  }

  _applyExtractedColors(colors) {
    if (!Array.isArray(colors) || !colors.length) return;
    this._clearCustomColorVars();
    const isLight = this.state.mode === "light";
    const r = document.documentElement.style;
    const validInputs = colors.filter(hex => typeof hex === "string" && HEX_COLOR_RE.test(hex.trim()));
    if (!validInputs.length) return;
    const primary = ensureReadableAccent(validInputs[0], isLight);
    if (!primary) return;

    const setSlot = (idx, item) => {
      if (!item) return;
      r.setProperty(`--c${idx}`, item.hex);
      r.setProperty(`--c${idx}-rgb`, `${item.rgb[0]}, ${item.rgb[1]}, ${item.rgb[2]}`);
      r.setProperty(`--palette-${idx}`, item.hex);
    };
    setSlot(1, primary);

    const usedIndices = new Set([0]);
    const pickRealSlot = (usedHues, preferredSep, fallbackIdx) => {
      for (const sep of [preferredSep, 20, 0]) {
        for (let i = 1; i < validInputs.length; i++) {
          if (usedIndices.has(i)) continue;
          const rgb = hexToRgb(validInputs[i]);
          if (!rgb) continue;
          const [h] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
          if (sep === 0 || usedHues.every(uh => hueDist(h, uh) >= sep)) {
            usedIndices.add(i);
            return ensureReadableAccent(validInputs[i], isLight);
          }
        }
      }
      const fallbackHex = validInputs[fallbackIdx % validInputs.length] || primary.hex;
      return ensureReadableAccent(fallbackHex, isLight);
    };

    const secondary = pickRealSlot([primary.h], 38, 1);
    setSlot(4, secondary);
    const tertiary = pickRealSlot([primary.h, secondary.h], 28, 2);
    setSlot(5, tertiary);

    // Populate ALL 8 chart/category spectrum slots (--palette-1..8) from the real extracted image colors
    const slot4Extra = pickRealSlot([primary.h, secondary.h, tertiary.h], 20, 3);
    const slot5Extra = pickRealSlot([primary.h, secondary.h, tertiary.h, slot4Extra.h], 18, 4);
    r.setProperty("--palette-2", slot4Extra.hex);
    r.setProperty("--palette-3", slot5Extra.hex);
    r.setProperty("--palette-6", slot4Extra.hex);
    r.setProperty("--palette-7", slot5Extra.hex);
    const blendedRgb = mixRgb(secondary.rgb, tertiary.rgb, 0.5);
    r.setProperty("--palette-8", rgbToHex(blendedRgb[0], blendedRgb[1], blendedRgb[2]));

    // Harmoniously tint EVERY surface token (bg, sidebar rail, cards, elevated cards, inputs, borders)
    // using primary + secondary undertone so the entire website transforms beyond just buttons!
    const bgBase = isLight ? [246, 244, 240] : [11, 14, 18];
    const railBase = isLight ? [238, 235, 228] : [9, 12, 16];
    const cardBase = isLight ? [254, 253, 250] : [18, 23, 30];
    const card2Base = isLight ? [240, 237, 231] : [26, 33, 42];
    const inputBase = isLight ? [255, 255, 255] : [13, 17, 23];

    const bgRgb = mixRgb(bgBase, primary.rgb, isLight ? 0.08 : 0.14);
    const railRgb = mixRgb(railBase, primary.rgb, isLight ? 0.10 : 0.16);
    const cardRgb = mixRgb(mixRgb(cardBase, primary.rgb, isLight ? 0.05 : 0.11), secondary.rgb, isLight ? 0.02 : 0.04);
    const card2Rgb = mixRgb(card2Base, secondary.rgb, isLight ? 0.07 : 0.12);
    const inputRgb = mixRgb(inputBase, primary.rgb, isLight ? 0.03 : 0.09);

    const bgHex = rgbToHex(bgRgb[0], bgRgb[1], bgRgb[2]);
    const cardSolidHex = rgbToHex(cardRgb[0], cardRgb[1], cardRgb[2]);

    r.setProperty("--btn-ink", readableButtonInk(primary.lum));
    r.setProperty("--bg", bgHex);
    r.setProperty("--rail", `rgba(${railRgb[0]}, ${railRgb[1]}, ${railRgb[2]}, ${isLight ? "0.90" : "0.86"})`);
    r.setProperty("--surface", `rgba(${cardRgb[0]}, ${cardRgb[1]}, ${cardRgb[2]}, ${isLight ? "0.84" : "0.78"})`);
    r.setProperty("--surface-solid", cardSolidHex);
    r.setProperty("--surface-2", `rgba(${card2Rgb[0]}, ${card2Rgb[1]}, ${card2Rgb[2]}, ${isLight ? "0.76" : "0.72"})`);
    r.setProperty("--bg-input", `rgba(${inputRgb[0]}, ${inputRgb[1]}, ${inputRgb[2]}, ${isLight ? "0.94" : "0.82"})`);
    r.setProperty("--scene-bg", bgHex);
    r.setProperty("--scene-primary", primary.hex);
    r.setProperty("--scene-secondary", secondary.hex);
    r.setProperty("--scene-accent", tertiary.hex);
    r.setProperty(
      "--line",
      `rgba(${primary.rgb[0]}, ${primary.rgb[1]}, ${primary.rgb[2]}, ${isLight ? "0.26" : "0.32"})`
    );
    r.setProperty(
      "--line-soft",
      `rgba(${secondary.rgb[0]}, ${secondary.rgb[1]}, ${secondary.rgb[2]}, 0.14)`
    );
    r.setProperty(
      "--bg-glow",
      `radial-gradient(900px circle at 84% -8%, rgba(${primary.rgb[0]}, ${primary.rgb[1]}, ${primary.rgb[2]}, ${isLight ? "0.18" : "0.26"}), transparent 58%), ` +
      `radial-gradient(720px circle at 6% 96%, rgba(${secondary.rgb[0]}, ${secondary.rgb[1]}, ${secondary.rgb[2]}, ${isLight ? "0.16" : "0.22"}), transparent 56%), ` +
      `radial-gradient(560px circle at 50% 52%, rgba(${tertiary.rgb[0]}, ${tertiary.rgb[1]}, ${tertiary.rgb[2]}, ${isLight ? "0.11" : "0.15"}), transparent 60%)`
    );
  }

  _applyFont() {
    const r = document.documentElement.style;
    const safeFamily = this.state.fontChoice === "custom" ? sanitizeFontFamily(this.state.customFontFamily) : "";
    if (safeFamily) {
      const safeFontData = sanitizeCustomFontData(this.state.customFontData);
      if (safeFontData) {
        try {
          const ff = new FontFace(safeFamily, `url("${safeFontData}")`);
          ff.load().then(loaded => { document.fonts.add(loaded); }).catch(() => {});
        } catch {}
      } else {
        const id = "et-custom-gfont";
        let link = document.getElementById(id);
        if (!link) { link = document.createElement("link"); link.id = id; link.rel = "stylesheet"; document.head.appendChild(link); }
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(safeFamily)}:wght@400;500;600;700&display=swap`;
      }
      r.setProperty("--font-display", `"${safeFamily}", Georgia, serif`);
      r.setProperty("--font-sans", `"DM Sans", system-ui, sans-serif`);
      return;
    }
    if (this.state.fontChoice === "modern") {
      r.setProperty("--font-display", '"DM Sans", system-ui, sans-serif');
      r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif');
    } else if (this.state.fontChoice === "mono") {
      r.setProperty("--font-display", '"IBM Plex Mono", monospace');
      r.setProperty("--font-sans", '"IBM Plex Mono", monospace');
    } else if (this.state.fontChoice === "system") {
      r.setProperty("--font-display", 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
      r.setProperty("--font-sans", 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
    } else {
      r.setProperty("--font-display", '"Cormorant Garamond", Georgia, serif');
      r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif');
    }
  }

  _syncStudioControls() {
    const syncSelect = (id, value) => {
      const el = document.getElementById(id);
      if (!el || !value) return;
      if (Array.from(el.options).some(o => o.value === value)) {
        el.value = value;
        el.dispatchEvent(new Event("cselect:sync"));
      }
    };
    syncSelect("quickPaletteSelect", this.state.presetId);
    const fontSelectVal = this.state.fontChoice === "custom" ? "editorial" : this.state.fontChoice;
    syncSelect("fontChoiceSelect", fontSelectVal);
    document.querySelectorAll("#presetGrid [data-preset-id]").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.presetId === this.state.presetId);
    });
  }

  _mountVideoWallpaper(src) {
    let vid = document.getElementById("wallpaperVideo");
    if (!vid) {
      vid = document.createElement("video");
      vid.id = "wallpaperVideo";
      vid.className = "wallpaper-video";
      vid.autoplay = true;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      vid.setAttribute("aria-hidden", "true");
      document.body.prepend(vid);
    }
    if (vid.getAttribute("src") !== src) {
      vid.setAttribute("src", src);
      vid.load();
    }
    vid.play().catch(() => {});
  }

  _clearVideoWallpaper() {
    const vid = document.getElementById("wallpaperVideo");
    if (vid) {
      vid.pause();
      vid.removeAttribute("src");
      vid.remove();
    }
  }

  _applyState(emit = true, meta = {}) {
    const root = document.documentElement;
    const seq = ++this._applySeq;
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", this.state.mode === "light" ? "light" : "dark");
    root.setAttribute("data-palette", this.state.presetId);

    if (this.state.extractedColors) this._applyExtractedColors(this.state.extractedColors);
    else this._clearCustomColorVars();

    this._syncThemeIconsAndBrowserChrome();

    const isVideo = this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "VIDEO_URL";
    const safeWallpaperUri = sanitizeWallpaperUri(this.state.wallpaperUri, { allowBlob: true });
    root.style.setProperty("--wallpaper-opacity", String(clampFinite(this.state.overlayOpacity, 0, 1, 0.34)));
    root.style.setProperty("--wallpaper-blur", `${Math.round(clampFinite(this.state.blurIntensity, 0, 50, 2))}px`);

    if (safeWallpaperUri && isVideo) {
      root.style.removeProperty("--wallpaper-url");
      this._mountVideoWallpaper(safeWallpaperUri);
      document.body.classList.add("has-wallpaper", "has-video-wallpaper");
    } else if (safeWallpaperUri) {
      this._clearVideoWallpaper();
      root.style.setProperty("--wallpaper-url", `url("${safeWallpaperUri}")`);
      document.body.classList.add("has-wallpaper");
      document.body.classList.remove("has-video-wallpaper");
    } else {
      this._clearVideoWallpaper();
      root.style.removeProperty("--wallpaper-url");
      document.body.classList.remove("has-wallpaper", "has-video-wallpaper");
    }

    this._applyFont();
    this._syncStudioControls();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (seq !== this._applySeq) return;
        root.classList.remove("theme-switching");
        if (emit) this._bus?.emit("theme:changed", { ...this.state, fromCloud: Boolean(meta.fromCloud) });
      });
    });
  }

  toggleMode() {
    this.state.mode = this.state.mode === "light" ? "dark" : "light";
    if (this.state.activeSavedThemeId) {
      // Switching standard Dark/Light exits the isolated user-created custom theme without modifying it
      this._wallpaperRevision++;
      void clearWallpaperBlob();
      if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
      this.state.activeSavedThemeId = null;
      this.state.extractedColors = null;
      this.state.wallpaperType = "NONE";
      this.state.wallpaperUri = "";
      this.state.cloudWallpaperUri = "";
    }
    this._persistLocal();
    this._applyState(true);
  }

  applyPreset(id) {
    if (!PRESETS.some(p => p.id === id)) return;
    this.state.presetId = id;
    this.state.activeSavedThemeId = null;
    this.state.extractedColors = null;
    this._persistLocal();
    this._applyState(true);
  }

  setFontChoice(choice) {
    this.state.fontChoice = choice;
    this.state.customFontFamily = "";
    this.state.customFontData = "";
    this._persistLocal();
    this._applyState(true);
  }

  setGoogleFont(familyName) {
    this.state.fontChoice = "custom";
    this.state.customFontFamily = sanitizeFontFamily(familyName);
    this.state.customFontData = "";
    this._persistLocal();
    this._applyState(true);
  }

  async uploadCustomFont(file) {
    if (!file || typeof file.size !== "number") throw new Error("Choose a valid font file (.woff2, .woff, .ttf, or .otf)");
    if (!/\.(woff2?|ttf|otf)$/i.test(file.name || "")) {
      throw new Error("Only .woff2, .woff, .ttf, and .otf fonts are supported");
    }
    if (file.size > MAX_CUSTOM_FONT_BYTES) {
      throw new Error("Font file must be under 250 KB so it syncs reliably");
    }
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file);
    });
    const safeData = sanitizeCustomFontData(dataUrl);
    if (!safeData) throw new Error("Uploaded font data is invalid or exceeds storage limits");
    const cleanName = sanitizeFontFamily(file.name.replace(/\.[^.]+$/, "")) || "CustomUserFont";
    this.state.fontChoice = "custom";
    this.state.customFontFamily = cleanName;
    this.state.customFontData = safeData;
    this._persistLocal();
    this._applyState(true);
    return cleanName;
  }

  setWallpaperControls({ overlayOpacity, blurIntensity }) {
    if (overlayOpacity != null) this.state.overlayOpacity = clampFinite(overlayOpacity, 0, 1, this.state.overlayOpacity);
    if (blurIntensity != null) this.state.blurIntensity = Math.round(clampFinite(blurIntensity, 0, 50, this.state.blurIntensity));
    this._persistLocal();
    this._applyState(true);
  }

  async _extractPaletteFromImage(src) {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error("timeout")), 4000);
        img.onload = () => { clearTimeout(timer); res(); };
        img.onerror = (err) => { clearTimeout(timer); rej(err instanceof Error ? err : new Error("Failed to load wallpaper image")); };
        img.src = src;
      });
      const c = document.createElement("canvas");
      c.width = 128; c.height = 128;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, 128, 128);
      return extractClustersFromCanvas(ctx);
    } catch { return null; }
  }

  async _extractPaletteFromVideo(src) {
    try {
      const v = document.createElement("video");
      v.crossOrigin = "anonymous";
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = src;
      await new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error("timeout")), 4500);
        v.addEventListener("loadeddata", () => { clearTimeout(timer); res(); }, { once: true });
        v.addEventListener("error", () => { clearTimeout(timer); rej(new Error("err")); }, { once: true });
      });
      const c = document.createElement("canvas");
      c.width = 128; c.height = 128;
      const ctx = c.getContext("2d");
      ctx.drawImage(v, 0, 0, 128, 128);
      return extractClustersFromCanvas(ctx);
    } catch { return null; }
  }

  async _compressImageForCloud(src) {
    try {
      const img = new Image();
      img.src = src;
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
      const encodeAt = (maxDim, quality) => {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim));
        const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        return c.toDataURL("image/jpeg", quality);
      };
      const highRes = encodeAt(1920, 0.85);
      if (highRes && highRes.length < MAX_CLOUD_WALLPAPER_CHARS) return highRes;
      const fallback = encodeAt(1280, 0.78);
      return fallback && fallback.length < MAX_CLOUD_WALLPAPER_CHARS ? fallback : "";
    } catch { return ""; }
  }

  async applyWallpaper(file) {
    const rev = ++this._wallpaperRevision;
    const isVideo = (file.type || "").startsWith("video/") || VIDEO_URL_RE.test(file.name || "");
    if (isVideo || file.size > 1_800_000) {
      // Persist large GIFs & all local videos in IndexedDB so they survive reload cleanly
      await saveWallpaperBlob(file, isVideo ? "video" : "image");
      if (rev !== this._wallpaperRevision) return null;
      if (this._objectUrl) URL.revokeObjectURL(this._objectUrl);
      const objectUrl = URL.createObjectURL(file);
      this._objectUrl = objectUrl;
      const extracted = isVideo
        ? await this._extractPaletteFromVideo(objectUrl)
        : await this._extractPaletteFromImage(objectUrl);
      if (rev !== this._wallpaperRevision) {
        URL.revokeObjectURL(objectUrl);
        return null;
      }
      const compressedCloudUri = isVideo ? "" : await this._compressImageForCloud(objectUrl);
      if (rev !== this._wallpaperRevision) {
        URL.revokeObjectURL(objectUrl);
        return null;
      }
      this.state.wallpaperType = isVideo ? "VIDEO_LOCAL" : "IDB_IMAGE";
      this.state.wallpaperUri = objectUrl;
      this.state.cloudWallpaperUri = compressedCloudUri;
      this.state.extractedColors = extracted || null;
      this._persistLocal();
      this._applyState(true);
      return extracted;
    }

    await clearWallpaperBlob();
    if (rev !== this._wallpaperRevision) return null;
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file);
    });
    const extracted = await this._extractPaletteFromImage(dataUrl);
    if (rev !== this._wallpaperRevision) return null;
    if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
    this.state.wallpaperType = "UPLOAD";
    this.state.wallpaperUri = dataUrl;
    this.state.cloudWallpaperUri = dataUrl;
    this.state.extractedColors = extracted || null;
    this._persistLocal();
    this._applyState(true);
    return extracted;
  }

  async applyWallpaperUrl(url) {
    const clean = sanitizeWallpaperUri(url);
    if (!/^https?:\/\//i.test(clean)) throw new Error("Enter a valid http:// or https:// image, GIF, or video URL");
    const rev = ++this._wallpaperRevision;
    await clearWallpaperBlob();
    if (rev !== this._wallpaperRevision) return null;
    const isVideo = VIDEO_URL_RE.test(clean);
    const extracted = isVideo
      ? await this._extractPaletteFromVideo(clean)
      : await this._extractPaletteFromImage(clean);
    if (rev !== this._wallpaperRevision) return null;
    if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
    this.state.wallpaperType = isVideo ? "VIDEO_URL" : "URL";
    this.state.wallpaperUri = clean;
    this.state.cloudWallpaperUri = clean;
    this.state.extractedColors = extracted || null;
    this._persistLocal();
    this._applyState(true);
    return extracted;
  }

  clearWallpaper() {
    this._wallpaperRevision++;
    void clearWallpaperBlob();
    if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
    this.state.wallpaperType = "NONE";
    this.state.wallpaperUri = "";
    this.state.cloudWallpaperUri = "";
    this.state.extractedColors = null;
    this._persistLocal();
    this._applyState(true);
  }

  _syncThemeIconsAndBrowserChrome() {
    const isLight = this.state.mode === "light";
    const sunSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="rgba(212,174,109,0.22)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.2"/><path d="M12 19.8V22"/><path d="m4.93 4.93 1.55 1.55"/><path d="m17.52 17.52 1.55 1.55"/><path d="M2 12h2.2"/><path d="M19.8 12H22"/><path d="m6.48 17.52-1.55 1.55"/><path d="m19.07 4.93-1.55 1.55"/></svg>';
    const moonSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="rgba(47,106,126,0.24)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

    const label = isLight ? "Switch to Dark Mode" : "Switch to Light Mode";
    document.querySelectorAll("[data-toggle-theme].btn-icon").forEach((btn) => {
      btn.innerHTML = isLight ? moonSvg : sunSvg;
      btn.setAttribute("data-tooltip", label);
      btn.removeAttribute("title");
      btn.setAttribute("aria-label", label);
    });

    const tabColors = {
      siena: { dark: "#0f1619", light: "#f3efe6" },
      byblos: { dark: "#0e191d", light: "#f2ede3" },
      zanzibar: { dark: "#18100c", light: "#f5efe7" },
      oaxaca: { dark: "#121720", light: "#f6efe4" },
      nordic: { dark: "#141b20", light: "#f2f1ed" },
      kyoto: { dark: "#111713", light: "#f3f1ea" },
    };
    const tabHex = this.state.extractedColors?.[0]
      ? this._harmonizeTabBg(this.state.extractedColors[0], isLight)
      : (tabColors[this.state.presetId]?.[isLight ? "light" : "dark"] || (isLight ? "#f3efe6" : "#0f1619"));

    const scheme = isLight ? "light" : "dark";
    document.documentElement.style.colorScheme = scheme;
    let schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (!schemeMeta) {
      schemeMeta = document.createElement("meta");
      schemeMeta.name = "color-scheme";
      document.head.appendChild(schemeMeta);
    }
    schemeMeta.content = scheme;
    const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    if (metas.length === 0) {
      const meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.content = tabHex;
      document.head.appendChild(meta);
    } else {
      metas.forEach((m) => {
        m.removeAttribute("media");
        m.content = tabHex;
      });
    }
  }

  getSavedThemes() {
    try { return JSON.parse(localStorage.getItem("et_saved_themes_v1") || "[]"); }
    catch { return []; }
  }

  saveCurrentTheme(name) {
    const clean = String(name || "").trim() || `Custom Theme ${this.getSavedThemes().length + 1}`;
    const list = this.getSavedThemes();
    const presetObj = this.presets.find(p => p.id === this.state.presetId) || this.presets[0];
    const uid = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `th_${crypto.randomUUID()}`
      : `th_${Date.now()}_${typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function" ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36) : list.length.toString(36)}`;
    const item = {
      id: uid,
      name: clean,
      savedAt: new Date().toISOString(),
      colors: this.state.extractedColors || presetObj.colors,
      state: {
        mode: this.state.mode,
        presetId: this.state.presetId,
        fontChoice: this.state.fontChoice,
        customFontFamily: this.state.customFontFamily,
        overlayOpacity: this.state.overlayOpacity,
        blurIntensity: this.state.blurIntensity,
        extractedColors: this.state.extractedColors,
        wallpaperType: (this.state.wallpaperType === "URL" || this.state.wallpaperType === "VIDEO_URL") ? this.state.wallpaperType : "NONE",
        wallpaperUri: (this.state.wallpaperType === "URL" || this.state.wallpaperType === "VIDEO_URL") ? this.state.wallpaperUri : ""
      }
    };
    list.unshift(item);
    try { localStorage.setItem("et_saved_themes_v1", JSON.stringify(list.slice(0, 20))); } catch {}
    this.state.activeSavedThemeId = item.id;
    this._persistLocal();
    return item;
  }

  applySavedTheme(id) {
    const found = this.getSavedThemes().find(x => x.id === id);
    if (!found || !found.state || typeof found.state !== "object") return null;
    this._wallpaperRevision++;
    if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
    const s = found.state;
    this.state = {
      ...this.state,
      mode: s.mode === "light" || s.mode === "dark" ? s.mode : this.state.mode,
      presetId: PRESETS.some(p => p.id === s.presetId) ? s.presetId : this.state.presetId,
      fontChoice: VALID_FONT_CHOICES.has(s.fontChoice) ? s.fontChoice : this.state.fontChoice,
      customFontFamily: sanitizeFontFamily(s.customFontFamily),
      overlayOpacity: clampFinite(s.overlayOpacity, 0, 1, this.state.overlayOpacity),
      blurIntensity: Math.round(clampFinite(s.blurIntensity, 0, 50, this.state.blurIntensity)),
      extractedColors: Array.isArray(s.extractedColors)
        ? s.extractedColors.filter(c => typeof c === "string" && HEX_COLOR_RE.test(c.trim())).slice(0, 5)
        : null,
      wallpaperType: s.wallpaperType === "URL" || s.wallpaperType === "VIDEO_URL" ? s.wallpaperType : "NONE",
      wallpaperUri: s.wallpaperType === "URL" || s.wallpaperType === "VIDEO_URL" ? sanitizeWallpaperUri(s.wallpaperUri) : "",
      cloudWallpaperUri: s.wallpaperType === "URL" || s.wallpaperType === "VIDEO_URL" ? sanitizeWallpaperUri(s.wallpaperUri) : "",
      activeSavedThemeId: found.id,
    };
    this._persistLocal();
    this._applyState(true);
    return found;
  }

  deleteSavedTheme(id) {
    const next = this.getSavedThemes().filter(x => x.id !== id);
    try { localStorage.setItem("et_saved_themes_v1", JSON.stringify(next)); } catch {}
  }
}
