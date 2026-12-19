/* ==========================================================================
   services/theme-engine.js — Full Persistence (Local + IndexedDB + Spring Boot),
   Image / GIF / Video Wallpapers (File + URL), 128x128 5-Color Extraction,
   Custom Fonts & 6 Natural-Pigment Palettes (v41)
   ========================================================================== */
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
const MAX_CLOUD_WALLPAPER_CHARS = 2_800_000;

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
  try {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({ blob, mediaKind }, "active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

async function loadWallpaperBlob() {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get("active");
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; }
}

async function clearWallpaperBlob() {
  try {
    const db = await openMediaDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete("active");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map(c => c + c).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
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
    if (lum > 48 && lum < 228 && sat > 0.16) candidates.push([r, g, b, sat]);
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
  while (picked.length < 5) picked.push(picked[picked.length % picked.length]);
  return picked.map(([r, g, b]) => rgbToHex(r, g, b));
}

export class ThemeEngine {
  constructor(bus) {
    this._bus = bus;
    this._objectUrl = null;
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
      if (saved) Object.assign(this.state, saved);
    } catch {}
    this._applyState(false);

    // Rehydrate large local GIF or Video wallpaper from IndexedDB
    if (this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "IDB_IMAGE") {
      loadWallpaperBlob().then((rec) => {
        if (!rec?.blob) return;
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
    const fontMap = { editorial: "fraunces", modern: "grotesk", mono: "mono", custom: "custom" };
    const safeFont = fontMap[this.state.fontChoice] || "fraunces";
    const safeFamily = (this.state.customFontFamily || "").replace(/[^A-Za-z0-9 _.-]/g, "").slice(0, 100);
    const candidateUri = isLocalBlob ? (this.state.cloudWallpaperUri || "") : (this.state.wallpaperUri || "");
    const uri = (candidateUri && PORTABLE_WALLPAPER_RE.test(candidateUri) && candidateUri.length < MAX_CLOUD_WALLPAPER_CHARS)
      ? candidateUri
      : null;

    return {
      fontChoice: safeFont,
      customFontFamily: safeFamily || null,
      customFontData: this.state.customFontData && this.state.customFontData.length < 350000 ? this.state.customFontData : null,
      presetId: `${this.state.presetId}_${this.state.mode === "light" ? "light" : "dark"}`,
      primaryColor: ec?.[0] || null,
      primaryGradientEnd: ec?.[1] || null,
      accentColor: ec?.[2] || null,
      highlightColor: ec?.[3] || null,
      cardSurface: this.state.mode === "light" ? "rgba(252, 250, 245, 0.9)" : "rgba(23, 33, 37, 0.84)",
      surface: this.state.mode === "light" ? "#f3efe6" : "#0f1619",
      borderAccent: this.state.mode === "light" ? "rgba(42, 111, 127, 0.22)" : "rgba(212, 174, 109, 0.28)",
      wallpaperType: uri ? "custom" : "none",
      wallpaperUri: uri ?? "",
      overlayOpacity: Math.max(0, Math.min(1, Number(this.state.overlayOpacity ?? 0.34))),
      blurIntensity: Math.max(0, Math.min(50, Math.round(Number(this.state.blurIntensity ?? 2)))),
    };
  }

  hydrateFromCloud(dto) {
    if (!dto || typeof dto !== "object") return;
    let basePreset = this.state.presetId;
    if (dto.presetId) {
      const m = String(dto.presetId).match(/^([a-z0-9-]+?)(?:_(light|dark))?$/i);
      if (m) {
        basePreset = m[1].toLowerCase();
        if (PRESETS.some(p => p.id === basePreset)) this.state.presetId = basePreset;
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

    const revFont = { fraunces: "editorial", grotesk: "modern", mono: "mono", custom: "custom" };
    if (dto.fontChoice && revFont[dto.fontChoice]) this.state.fontChoice = revFont[dto.fontChoice];
    if (dto.customFontFamily !== undefined) this.state.customFontFamily = dto.customFontFamily || "";
    if (dto.customFontData !== undefined) this.state.customFontData = dto.customFontData || "";

    if (dto.wallpaperType === "custom" && dto.wallpaperUri) {
      this.state.wallpaperUri = dto.wallpaperUri;
      this.state.cloudWallpaperUri = dto.wallpaperUri;
      this.state.wallpaperType = VIDEO_URL_RE.test(dto.wallpaperUri) ? "VIDEO_URL" : "URL";
      clearWallpaperBlob();
    } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
      if (this.state.wallpaperType !== "VIDEO_LOCAL") {
        clearWallpaperBlob();
        if (this._objectUrl) { URL.revokeObjectURL(this._objectUrl); this._objectUrl = null; }
        this.state.wallpaperType = "NONE";
        this.state.wallpaperUri = "";
        this.state.cloudWallpaperUri = "";
      }
    }

    if (dto.overlayOpacity != null) this.state.overlayOpacity = Number(dto.overlayOpacity);
    if (dto.blurIntensity != null) this.state.blurIntensity = Number(dto.blurIntensity);

    const primaryLow = String(dto.primaryColor || "").toLowerCase();
    const isMobileDefault = basePreset === "default" && (!primaryLow || primaryLow === "#c79a3e" || primaryLow === "#d4af37");
    if (dto.primaryColor && dto.accentColor && (dto.wallpaperType === "custom" || (!PRESETS.some(p => p.id === basePreset) && !isMobileDefault))) {
      this.state.extractedColors = [dto.primaryColor, dto.primaryGradientEnd || dto.primaryColor, dto.accentColor, dto.highlightColor || dto.primaryColor, dto.primaryColor];
    } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
      this.state.extractedColors = null;
    }

    this._persistLocal();
    this._applyState(true, { fromCloud: true });
  }

  get currentPreset() { return this.state.presetId; }
  get currentMode()   { return this.state.mode; }

  _harmonizeTabBg(accentHex, isLight) {
    if (!accentHex || !/^#[0-9a-fA-F]{3,6}$/.test(accentHex)) return isLight ? "#f3efe6" : "#0f1619";
    const [ar, ag, ab] = hexToRgb(accentHex);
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
    r.removeProperty("--bg");
    r.removeProperty("--scene-bg");
  }

  _applyExtractedColors(colors) {
    if (!Array.isArray(colors) || colors.length < 3) return;
    const r = document.documentElement.style;
    colors.slice(0, 5).forEach((hex, idx) => {
      const [rr, gg, bb] = hexToRgb(hex);
      r.setProperty(`--c${idx + 1}`, hex);
      r.setProperty(`--c${idx + 1}-rgb`, `${rr}, ${gg}, ${bb}`);
      r.setProperty(`--palette-${idx + 1}`, hex);
    });
    const harmonizedBg = this._harmonizeTabBg(colors[0], this.state.mode === "light");
    r.setProperty("--bg", harmonizedBg);
    r.setProperty("--scene-bg", harmonizedBg);
  }

  _applyFont() {
    const r = document.documentElement.style;
    if (this.state.customFontFamily) {
      if (this.state.customFontData) {
        try {
          const ff = new FontFace(this.state.customFontFamily, `url(${this.state.customFontData})`);
          ff.load().then(loaded => { document.fonts.add(loaded); }).catch(() => {});
        } catch {}
      } else {
        const id = "et-custom-gfont";
        let link = document.getElementById(id);
        if (!link) { link = document.createElement("link"); link.id = id; link.rel = "stylesheet"; document.head.appendChild(link); }
        link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(this.state.customFontFamily)}:wght@400;500;600;700&display=swap`;
      }
      r.setProperty("--font-display", `"${this.state.customFontFamily}", Georgia, serif`);
      r.setProperty("--font-sans", `"${this.state.customFontFamily}", system-ui, sans-serif`);
      return;
    }
    if (this.state.fontChoice === "modern") {
      r.setProperty("--font-display", '"DM Sans", system-ui, sans-serif');
      r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif');
    } else if (this.state.fontChoice === "mono") {
      r.setProperty("--font-display", '"IBM Plex Mono", monospace');
      r.setProperty("--font-sans", '"IBM Plex Mono", monospace');
    } else {
      r.setProperty("--font-display", '"Cormorant Garamond", Georgia, serif');
      r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif');
    }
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
    if (vid.src !== src) {
      vid.src = src;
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
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", this.state.mode === "light" ? "light" : "dark");
    root.setAttribute("data-palette", this.state.presetId);

    if (this.state.extractedColors) this._applyExtractedColors(this.state.extractedColors);
    else this._clearCustomColorVars();

    this._syncThemeIconsAndBrowserChrome();

    const isVideo = this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "VIDEO_URL";
    root.style.setProperty("--wallpaper-opacity", String(this.state.overlayOpacity ?? 0.34));
    root.style.setProperty("--wallpaper-blur", `${this.state.blurIntensity ?? 2}px`);

    if (this.state.wallpaperUri && isVideo) {
      root.style.removeProperty("--wallpaper-url");
      this._mountVideoWallpaper(this.state.wallpaperUri);
      document.body.classList.add("has-wallpaper", "has-video-wallpaper");
    } else if (this.state.wallpaperUri) {
      this._clearVideoWallpaper();
      root.style.setProperty("--wallpaper-url", `url("${this.state.wallpaperUri}")`);
      document.body.classList.add("has-wallpaper");
      document.body.classList.remove("has-video-wallpaper");
    } else {
      this._clearVideoWallpaper();
      root.style.removeProperty("--wallpaper-url");
      document.body.classList.remove("has-wallpaper", "has-video-wallpaper");
    }

    this._applyFont();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove("theme-switching");
        if (emit) this._bus?.emit("theme:changed", { ...this.state, fromCloud: Boolean(meta.fromCloud) });
      });
    });
  }

  toggleMode() {
    this.state.mode = this.state.mode === "light" ? "dark" : "light";
    if (this.state.activeSavedThemeId) {
      // Switching standard Dark/Light exits the isolated user-created custom theme without modifying it
      this.state.activeSavedThemeId = null;
      this.state.extractedColors = null;
      this.state.wallpaperType = "NONE";
      this.state.wallpaperUri = "";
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
    this.state.customFontFamily = familyName.trim();
    this.state.customFontData = "";
    this._persistLocal();
    this._applyState(true);
  }

  async uploadCustomFont(file) {
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file);
    });
    const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "CustomUserFont";
    this.state.fontChoice = "custom";
    this.state.customFontFamily = cleanName;
    this.state.customFontData = dataUrl;
    this._persistLocal();
    this._applyState(true);
    return cleanName;
  }

  setWallpaperControls({ overlayOpacity, blurIntensity }) {
    if (overlayOpacity != null) this.state.overlayOpacity = Number(overlayOpacity);
    if (blurIntensity != null) this.state.blurIntensity = Number(blurIntensity);
    this._persistLocal();
    this._applyState(true);
  }

  async _extractPaletteFromImage(src) {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = src;
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; setTimeout(rej, 4000); });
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
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim));
      const w = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      const dataUrl = c.toDataURL("image/jpeg", 0.78);
      return dataUrl && dataUrl.length < MAX_CLOUD_WALLPAPER_CHARS ? dataUrl : "";
    } catch { return ""; }
  }

  async applyWallpaper(file) {
    const isVideo = (file.type || "").startsWith("video/") || VIDEO_URL_RE.test(file.name || "");
    if (isVideo || file.size > 1_800_000) {
      // Persist large GIFs & all local videos in IndexedDB so they survive reload cleanly
      await saveWallpaperBlob(file, isVideo ? "video" : "image");
      if (this._objectUrl) URL.revokeObjectURL(this._objectUrl);
      this._objectUrl = URL.createObjectURL(file);
      const extracted = isVideo
        ? await this._extractPaletteFromVideo(this._objectUrl)
        : await this._extractPaletteFromImage(this._objectUrl);
      this.state.wallpaperType = isVideo ? "VIDEO_LOCAL" : "IDB_IMAGE";
      this.state.wallpaperUri = this._objectUrl;
      this.state.cloudWallpaperUri = isVideo ? "" : await this._compressImageForCloud(this._objectUrl);
      if (extracted) this.state.extractedColors = extracted;
      this._persistLocal();
      this._applyState(true);
      return extracted;
    }

    await clearWallpaperBlob();
    const dataUrl = await new Promise((res, rej) => {
      const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file);
    });
    const extracted = await this._extractPaletteFromImage(dataUrl);
    this.state.wallpaperType = "UPLOAD";
    this.state.wallpaperUri = dataUrl;
    this.state.cloudWallpaperUri = dataUrl;
    if (extracted) this.state.extractedColors = extracted;
    this._persistLocal();
    this._applyState(true);
    return extracted;
  }

  async applyWallpaperUrl(url) {
    const clean = String(url || "").trim();
    if (!/^https?:\/\//i.test(clean)) throw new Error("Enter a valid http:// or https:// image, GIF, or video URL");
    await clearWallpaperBlob();
    const isVideo = VIDEO_URL_RE.test(clean);
    const extracted = isVideo
      ? await this._extractPaletteFromVideo(clean)
      : await this._extractPaletteFromImage(clean);
    this.state.wallpaperType = isVideo ? "VIDEO_URL" : "URL";
    this.state.wallpaperUri = clean;
    this.state.cloudWallpaperUri = clean;
    if (extracted) this.state.extractedColors = extracted;
    this._persistLocal();
    this._applyState(true);
    return extracted;
  }

  clearWallpaper() {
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
    const item = {
      id: "th_" + Date.now(),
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
    localStorage.setItem("et_saved_themes_v1", JSON.stringify(list.slice(0, 20)));
    this.state.activeSavedThemeId = item.id;
    this._persistLocal();
    return item;
  }

  applySavedTheme(id) {
    const found = this.getSavedThemes().find(x => x.id === id);
    if (!found) return null;
    this.state = { ...this.state, ...found.state, activeSavedThemeId: found.id };
    this._persistLocal();
    this._applyState(true);
    return found;
  }

  deleteSavedTheme(id) {
    const next = this.getSavedThemes().filter(x => x.id !== id);
    localStorage.setItem("et_saved_themes_v1", JSON.stringify(next));
  }
}
