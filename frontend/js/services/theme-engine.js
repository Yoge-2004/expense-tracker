/**
 * @module services/theme-engine
 * @description Full Persistence (Local + IndexedDB + Spring Boot), Image / GIF / Video Wallpapers (File + URL), 128x128 5-Color Extraction, Custom Fonts & 6 Natural-Pigment Palettes (v41)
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
  const n = parseInt(full, 16);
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

/** Ensures adaptive/cloud accent colors meet WCAG >= 4.5:1 contrast against dark or light surfaces. */
function ensureReadableAccent(hex, isLight) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  let [r, g, b] = rgb;
  const surfaceLum = isLight ? relativeLuminance(246, 242, 234) : relativeLuminance(20, 28, 32);
  let lum = relativeLuminance(r, g, b);
  if (!isLight) {
    for (let step = 0; step < 14 && contrastRatio(lum, surfaceLum) < 4.5; step++) {
      r = r * 0.78 + 242 * 0.22;
      g = g * 0.78 + 246 * 0.22;
      b = b * 0.78 + 248 * 0.22;
      lum = relativeLuminance(r, g, b);
    }
  } else {
    for (let step = 0; step < 14 && contrastRatio(lum, surfaceLum) < 4.5; step++) {
      r = r * 0.78 + 18 * 0.22;
      g = g * 0.78 + 24 * 0.22;
      b = b * 0.78 + 28 * 0.22;
      lum = relativeLuminance(r, g, b);
    }
  }
  const safeHex = rgbToHex(r, g, b);
  return { hex: safeHex, rgb: [Math.round(r), Math.round(g), Math.round(b)], lum };
}

function readableButtonInk(bgLum) {
  return bgLum > 0.36 ? "#0f1619" : "#fcfaf5";
}

function colorDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function extractClustersFromCanvas(ctx) {
  const data = ctx.getImageData(0, 0, 128, 128).data;
  const candidates = [];
  for (let i = 0; i < data.length; i += 24) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const sat = max ? (max - min) / max : 0;
    if (lum > 78 && lum < 225 && sat > 0.18) candidates.push([r, g, b, sat]);
  }
  candidates.sort((a, b) => b[3] - a[3]);
  const picked = [];
  for (const cand of candidates) {
    if (picked.every(p => colorDist(p, cand) > 58)) {
      picked.push(cand);
      if (picked.length === 5) break;
    }
  }
  if (picked.length < 3) return null;
  const baseCount = picked.length;
  while (picked.length < 5) picked.push(picked[picked.length % baseCount]);
  return picked.map(([r, g, b]) => rgbToHex(r, g, b));
}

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
          this.state.extractedColors = validColors.length >= 3 ? validColors : null;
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
      });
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
      clearWallpaperBlob();
    } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
      if (this.state.wallpaperType !== "VIDEO_LOCAL" && this.state.wallpaperType !== "IDB_IMAGE") {
        this._wallpaperRevision++;
        clearWallpaperBlob();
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
      this.state.extractedColors = [
        primaryHex,
        null,
        null,
        validHex(dto.highlightColor) || accentHex || primaryHex,
        null,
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
      r.removeProperty(`--palette-${i}`);
    }
    r.removeProperty("--btn-ink");
    r.removeProperty("--bg");
    r.removeProperty("--scene-bg");
  }

  _applyExtractedColors(colors) {
    if (!Array.isArray(colors) || !colors.length) return;
    this._clearCustomColorVars();
    const isLight = this.state.mode === "light";
    const r = document.documentElement.style;
    const primary = ensureReadableAccent(colors[0], isLight);
    if (!primary) return;

    // Override brand primary (--c1) and contrast-clamped highlight (--c4) only; keep semantic
    // inflow (--c2) and outflow (--c3) palette tokens intact so financial meaning stays clear.
    const setSlot = (idx, item) => {
      if (!item) return;
      r.setProperty(`--c${idx}`, item.hex);
      r.setProperty(`--c${idx}-rgb`, `${item.rgb[0]}, ${item.rgb[1]}, ${item.rgb[2]}`);
      r.setProperty(`--palette-${idx}`, item.hex);
    };
    setSlot(1, primary);
    const highlightSrc = colors[3] || colors[1] || colors[0];
    setSlot(4, ensureReadableAccent(highlightSrc, isLight));
    r.setProperty("--btn-ink", readableButtonInk(primary.lum));
    const harmonizedBg = this._harmonizeTabBg(primary.hex, isLight);
    r.setProperty("--bg", harmonizedBg);
    r.setProperty("--scene-bg", harmonizedBg);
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
      clearWallpaperBlob();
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
        img.onerror = (err) => { clearTimeout(timer); rej(err); };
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
    clearWallpaperBlob();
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

    document.documentElement.style.colorScheme = isLight ? "light" : "dark";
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
      : `th_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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
