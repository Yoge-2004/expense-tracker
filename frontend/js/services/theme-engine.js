/**
 * @module services/theme-engine
 * @description Full Persistence (Local + IndexedDB + Spring Boot), Image / GIF / Video Wallpapers (File + URL), 128x128 5-Color Extraction, Custom Fonts & 6 Natural-Pigment Palettes.
 * Delegates validation to `theme-sanitizers.js` and DOM/canvas rendering to `theme-dom-applier.js`.
 * @exports ThemeEngine
 */
import { saveWallpaperBlob, loadWallpaperBlob, clearWallpaperBlob } from "./theme-media-store.js";
import {
  PRESETS,
  STORE_KEY,
  VIDEO_URL_RE,
  HEX_COLOR_RE,
  MAX_CLOUD_WALLPAPER_CHARS,
  MAX_CUSTOM_FONT_BYTES,
  VALID_FONT_CHOICES,
  VALID_WALLPAPER_TYPES,
  sanitizeFontFamily,
  sanitizeCustomFontData,
  sanitizeWallpaperUri,
  clampFinite,
} from "./theme-sanitizers.js";
import {
  clearCustomColorVars,
  applyExtractedColors,
  applyFontTokens,
  syncStudioControls,
  mountVideoWallpaper,
  clearVideoWallpaper,
  syncThemeIconsAndBrowserChrome,
  extractPaletteFromImage,
  extractPaletteFromVideo,
  compressImageForCloud,
} from "./theme-dom-applier.js";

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

  _applyState(emit = true, meta = {}) {
    const root = document.documentElement;
    const seq = ++this._applySeq;
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", this.state.mode === "light" ? "light" : "dark");
    root.setAttribute("data-palette", this.state.presetId);

    if (this.state.extractedColors) applyExtractedColors(this.state.extractedColors, this.state.mode === "light");
    else clearCustomColorVars();

    syncThemeIconsAndBrowserChrome(this.state);

    const isVideo = this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "VIDEO_URL";
    const safeWallpaperUri = sanitizeWallpaperUri(this.state.wallpaperUri, { allowBlob: true });
    root.style.setProperty("--wallpaper-opacity", String(clampFinite(this.state.overlayOpacity, 0, 1, 0.34)));
    root.style.setProperty("--wallpaper-blur", `${Math.round(clampFinite(this.state.blurIntensity, 0, 50, 2))}px`);

    if (safeWallpaperUri && isVideo) {
      root.style.removeProperty("--wallpaper-url");
      mountVideoWallpaper(safeWallpaperUri);
      document.body.classList.add("has-wallpaper", "has-video-wallpaper");
    } else if (safeWallpaperUri) {
      clearVideoWallpaper();
      root.style.setProperty("--wallpaper-url", `url("${safeWallpaperUri}")`);
      document.body.classList.add("has-wallpaper");
      document.body.classList.remove("has-video-wallpaper");
    } else {
      clearVideoWallpaper();
      root.style.removeProperty("--wallpaper-url");
      document.body.classList.remove("has-wallpaper", "has-video-wallpaper");
    }

    applyFontTokens(this.state);
    syncStudioControls(this.state);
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

  async applyWallpaper(file) {
    const rev = ++this._wallpaperRevision;
    const isVideo = (file.type || "").startsWith("video/") || VIDEO_URL_RE.test(file.name || "");
    if (isVideo || file.size > 1_800_000) {
      await saveWallpaperBlob(file, isVideo ? "video" : "image");
      if (rev !== this._wallpaperRevision) return null;
      if (this._objectUrl) URL.revokeObjectURL(this._objectUrl);
      const objectUrl = URL.createObjectURL(file);
      this._objectUrl = objectUrl;
      const extracted = isVideo
        ? await extractPaletteFromVideo(objectUrl)
        : await extractPaletteFromImage(objectUrl);
      if (rev !== this._wallpaperRevision) {
        URL.revokeObjectURL(objectUrl);
        return null;
      }
      const compressedCloudUri = isVideo ? "" : await compressImageForCloud(objectUrl);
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
    const extracted = await extractPaletteFromImage(dataUrl);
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
      ? await extractPaletteFromVideo(clean)
      : await extractPaletteFromImage(clean);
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
