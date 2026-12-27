/**
 * @module services/theme-engine
 * @description Full Persistence (Local + IndexedDB + Spring Boot), Image / GIF / Video Wallpapers (File + URL),
 * 128x128 5-Color Extraction, Custom Fonts & 6 Natural-Pigment Palettes.
 * Delegates validation to `theme-sanitizers.js`, DOM/media loading to `theme-wallpaper-loader.js`,
 * cloud DTO mapping to `theme-cloud-sync.js`, and saved theme snapshots to `theme-saved-store.js`.
 * @exports ThemeEngine
 */
import { loadWallpaperBlob, clearWallpaperBlob } from "./theme-media-store.js";
import {
  PRESETS,
  STORE_KEY,
  MAX_CUSTOM_FONT_BYTES,
  sanitizeFontFamily,
  sanitizeCustomFontData,
  clampFinite,
} from "./theme-sanitizers.js";
import { serializeAppearanceDto, mergeCloudAppearanceDto } from "./theme-cloud-sync.js";
import {
  hydrateLocalThemeState,
  applyThemeStateToDom,
  readFileAsDataUrl,
  loadWallpaperFilePayload,
  loadWallpaperUrlPayload,
} from "./theme-wallpaper-loader.js";
import {
  readSavedThemes,
  saveThemeSnapshot,
  mergeSavedThemeState,
  removeSavedThemeById,
} from "./theme-saved-store.js";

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

  _revokeObjectUrl() {
    if (this._objectUrl) {
      URL.revokeObjectURL(this._objectUrl);
      this._objectUrl = null;
    }
  }

  _restoreLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      this.state = hydrateLocalThemeState(saved, this.state);
    } catch {}
    this._applyState(false);

    if (this.state.wallpaperType === "VIDEO_LOCAL" || this.state.wallpaperType === "IDB_IMAGE") {
      const rev = this._wallpaperRevision;
      loadWallpaperBlob().then((rec) => {
        if (rev !== this._wallpaperRevision || !rec?.blob) return;
        this._revokeObjectUrl();
        this._objectUrl = URL.createObjectURL(rec.blob);
        this.state.wallpaperUri = this._objectUrl;
        this._applyState(true);
      }).catch(() => {});
    }
  }

  _persistLocal() {
    try {
      const clone = { ...this.state };
      if (clone.wallpaperType === "VIDEO_LOCAL" || clone.wallpaperType === "IDB_IMAGE") {
        clone.wallpaperUri = "";
      }
      localStorage.setItem(STORE_KEY, JSON.stringify(clone));
    } catch {}
  }

  toAppearanceDto() { return serializeAppearanceDto(this.state); }

  hydrateFromCloud(dto) {
    if (!dto || typeof dto !== "object") return;
    const { nextState, clearLocalBlob } = mergeCloudAppearanceDto(dto, this.state);
    if (clearLocalBlob) {
      this._wallpaperRevision++;
      void clearWallpaperBlob();
      this._revokeObjectUrl();
    }
    this.state = nextState;
    this._persistLocal();
    this._applyState(true, { fromCloud: true });
  }

  get currentPreset() { return this.state.presetId; }
  get currentMode() { return this.state.mode; }

  _applyState(emit = true, meta = {}) {
    const root = document.documentElement;
    const seq = ++this._applySeq;
    root.classList.add("theme-switching");
    applyThemeStateToDom(this.state);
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
      this._revokeObjectUrl();
      Object.assign(this.state, {
        activeSavedThemeId: null, extractedColors: null,
        wallpaperType: "NONE", wallpaperUri: "", cloudWallpaperUri: "",
      });
    }
    this._persistLocal();
    this._applyState(true);
  }

  applyPreset(id) {
    if (!PRESETS.some((p) => p.id === id)) return;
    Object.assign(this.state, { presetId: id, activeSavedThemeId: null, extractedColors: null });
    this._persistLocal();
    this._applyState(true);
  }

  setFontChoice(choice) {
    Object.assign(this.state, { fontChoice: choice, customFontFamily: "", customFontData: "" });
    this._persistLocal();
    this._applyState(true);
  }

  setGoogleFont(familyName) {
    Object.assign(this.state, { fontChoice: "custom", customFontFamily: sanitizeFontFamily(familyName), customFontData: "" });
    this._persistLocal();
    this._applyState(true);
  }

  async uploadCustomFont(file) {
    if (!file || typeof file.size !== "number") throw new Error("Choose a valid font file (.woff2, .woff, .ttf, or .otf)");
    if (!/\.(woff2?|ttf|otf)$/i.test(file.name || "")) throw new Error("Only .woff2, .woff, .ttf, and .otf fonts are supported");
    if (file.size > MAX_CUSTOM_FONT_BYTES) throw new Error("Font file must be under 250 KB so it syncs reliably");
    const safeData = sanitizeCustomFontData(await readFileAsDataUrl(file));
    if (!safeData) throw new Error("Uploaded font data is invalid or exceeds storage limits");
    const cleanName = sanitizeFontFamily(file.name.replace(/\.[^.]+$/, "")) || "CustomUserFont";
    Object.assign(this.state, { fontChoice: "custom", customFontFamily: cleanName, customFontData: safeData });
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
    const result = await loadWallpaperFilePayload(file, () => rev === this._wallpaperRevision);
    if (!result) return null;
    this._revokeObjectUrl();
    if (result.objectUrl) this._objectUrl = result.objectUrl;
    Object.assign(this.state, result.patch);
    this._persistLocal();
    this._applyState(true);
    return result.extracted;
  }

  async applyWallpaperUrl(url) {
    const rev = ++this._wallpaperRevision;
    const result = await loadWallpaperUrlPayload(url, () => rev === this._wallpaperRevision);
    if (!result) return null;
    this._revokeObjectUrl();
    Object.assign(this.state, result.patch);
    this._persistLocal();
    this._applyState(true);
    return result.extracted;
  }

  clearWallpaper() {
    this._wallpaperRevision++;
    void clearWallpaperBlob();
    this._revokeObjectUrl();
    Object.assign(this.state, { wallpaperType: "NONE", wallpaperUri: "", cloudWallpaperUri: "", extractedColors: null });
    this._persistLocal();
    this._applyState(true);
  }

  getSavedThemes() { return readSavedThemes(); }

  saveCurrentTheme(name) {
    const item = saveThemeSnapshot(name, this.state, this.presets);
    this.state.activeSavedThemeId = item.id;
    this._persistLocal();
    return item;
  }

  applySavedTheme(id) {
    const found = this.getSavedThemes().find((x) => x.id === id);
    if (!found || !found.state || typeof found.state !== "object") return null;
    this._wallpaperRevision++;
    this._revokeObjectUrl();
    this.state = mergeSavedThemeState(found, this.state);
    this._persistLocal();
    this._applyState(true);
    return found;
  }

  deleteSavedTheme(id) { removeSavedThemeById(id); }
}
