/**
 * @module services/theme-cloud-sync
 * @description Pure appearance DTO serialization and cloud-state hydration helpers
 * for ThemeEngine (Spring Boot appearance sync).
 */

import {
  PRESETS,
  VIDEO_URL_RE,
  HEX_COLOR_RE,
  MAX_CLOUD_WALLPAPER_CHARS,
  sanitizeFontFamily,
  sanitizeCustomFontData,
  sanitizeWallpaperUri,
  clampFinite,
} from "./theme-sanitizers.js";

const validHex = (v) => (typeof v === "string" && HEX_COLOR_RE.test(v.trim()) ? v.trim() : null);

/**
 * Converts local ThemeEngine state into the Spring Boot appearance DTO payload.
 * @param {object} state
 * @returns {object}
 */
export function serializeAppearanceDto(state) {
  const ec = state.extractedColors;
  const isLocalBlob = state.wallpaperType === "VIDEO_LOCAL" || state.wallpaperType === "IDB_IMAGE";
  const fontMap = { editorial: "fraunces", modern: "grotesk", mono: "mono", system: "system", custom: "custom" };
  const safeFont = fontMap[state.fontChoice] || "fraunces";
  const isCustomFont = safeFont === "custom";
  const safeFamily = isCustomFont ? sanitizeFontFamily(state.customFontFamily) : "";
  const safeFontData = isCustomFont ? sanitizeCustomFontData(state.customFontData) : "";
  const candidateUri = isLocalBlob ? (state.cloudWallpaperUri || "") : (state.wallpaperUri || "");
  const cleanCandidate = sanitizeWallpaperUri(candidateUri);
  const uri = cleanCandidate && cleanCandidate.length < MAX_CLOUD_WALLPAPER_CHARS ? cleanCandidate : null;

  return {
    fontChoice: safeFont,
    // Send empty string (not null) when cleared because the server ignores null fields on PUT.
    customFontFamily: safeFamily,
    customFontData: safeFontData,
    presetId: `${state.presetId}_${state.mode === "light" ? "light" : "dark"}`,
    primaryColor: validHex(ec?.[0]),
    primaryGradientEnd: validHex(ec?.[1]),
    accentColor: validHex(ec?.[2]),
    highlightColor: validHex(ec?.[3]),
    cardSurface: state.mode === "light" ? "rgba(252, 250, 245, 0.9)" : "rgba(23, 33, 37, 0.84)",
    surface: state.mode === "light" ? "#f3efe6" : "#0f1619",
    borderAccent: state.mode === "light" ? "rgba(42, 111, 127, 0.22)" : "rgba(212, 174, 109, 0.28)",
    wallpaperType: uri ? "custom" : "none",
    wallpaperUri: uri ?? "",
    overlayOpacity: clampFinite(state.overlayOpacity, 0, 1, 0.34),
    blurIntensity: Math.round(clampFinite(state.blurIntensity, 0, 50, 2)),
  };
}

/**
 * Merges a cloud appearance DTO into the current theme state and indicates
 * whether local IndexedDB/object-URL wallpaper state should be cleared.
 * @param {object} dto
 * @param {object} currentState
 * @returns {{ nextState: object, clearLocalBlob: boolean }}
 */
export function mergeCloudAppearanceDto(dto, currentState) {
  const next = { ...currentState };
  let clearLocalBlob = false;
  let basePreset = next.presetId;

  if (dto.presetId) {
    const m = String(dto.presetId).match(/^([a-z0-9-]+?)(?:_(light|dark))?$/i);
    if (m) {
      basePreset = m[1].toLowerCase();
      if (PRESETS.some((p) => p.id === basePreset)) {
        next.presetId = basePreset;
      } else if (basePreset === "default") {
        next.presetId = "siena";
      }
      if (m[2]) next.mode = m[2].toLowerCase() === "light" ? "light" : "dark";
    }
  }

  if (!dto.presetId || !/_(light|dark)$/i.test(String(dto.presetId))) {
    if (dto.surface === "#f3efe6" || dto.surface === "#FFFFFF" || dto.surface === "light") {
      next.mode = "light";
    } else if (dto.surface === "#171A14" || dto.surface === "#0f1619" || dto.surface === "dark") {
      next.mode = "dark";
    }
  }

  const revFont = { fraunces: "editorial", grotesk: "modern", mono: "mono", system: "system", custom: "custom" };
  if (dto.fontChoice && revFont[dto.fontChoice]) next.fontChoice = revFont[dto.fontChoice];
  if (next.fontChoice === "custom") {
    if (dto.customFontFamily !== undefined) next.customFontFamily = sanitizeFontFamily(dto.customFontFamily);
    if (dto.customFontData !== undefined) next.customFontData = sanitizeCustomFontData(dto.customFontData);
  } else {
    next.customFontFamily = "";
    next.customFontData = "";
  }

  const cloudUri = dto.wallpaperType === "custom" ? sanitizeWallpaperUri(dto.wallpaperUri) : "";
  if (cloudUri) {
    clearLocalBlob = true;
    next.wallpaperUri = cloudUri;
    next.cloudWallpaperUri = cloudUri;
    next.wallpaperType = VIDEO_URL_RE.test(cloudUri) ? "VIDEO_URL" : "URL";
  } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
    if (next.wallpaperType !== "VIDEO_LOCAL" && next.wallpaperType !== "IDB_IMAGE") {
      clearLocalBlob = true;
      next.wallpaperType = "NONE";
      next.wallpaperUri = "";
      next.cloudWallpaperUri = "";
    }
  }

  if (dto.overlayOpacity != null) next.overlayOpacity = clampFinite(dto.overlayOpacity, 0, 1, next.overlayOpacity);
  if (dto.blurIntensity != null) next.blurIntensity = Math.round(clampFinite(dto.blurIntensity, 0, 50, next.blurIntensity));

  const primaryHex = validHex(dto.primaryColor);
  const accentHex = validHex(dto.accentColor);
  const primaryLow = String(primaryHex || "").toLowerCase();
  const isMobileDefault = basePreset === "default" && (!primaryLow || primaryLow === "#c79a3e" || primaryLow === "#d4af37");
  if (primaryHex && (dto.wallpaperType === "custom" || (!PRESETS.some((p) => p.id === basePreset) && !isMobileDefault))) {
    const cloudHighlight = validHex(dto.highlightColor) || accentHex || primaryHex;
    const cloudTertiary = accentHex && accentHex.toLowerCase() !== cloudHighlight.toLowerCase()
      ? accentHex
      : (validHex(dto.primaryGradientEnd) || cloudHighlight);
    next.extractedColors = [
      primaryHex,
      cloudHighlight,
      cloudTertiary,
      validHex(dto.primaryGradientEnd) || primaryHex,
      accentHex || cloudHighlight,
    ];
  } else if (dto.wallpaperType === "none" || dto.wallpaperType === "preset") {
    next.extractedColors = null;
  }

  return { nextState: next, clearLocalBlob };
}
