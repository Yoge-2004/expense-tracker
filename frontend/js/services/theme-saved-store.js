/**
 * @module services/theme-saved-store
 * @description LocalStorage persistence and sanitization for user-saved custom theme snapshots.
 */

import {
  PRESETS,
  HEX_COLOR_RE,
  VALID_FONT_CHOICES,
  sanitizeFontFamily,
  sanitizeWallpaperUri,
  clampFinite,
} from "./theme-sanitizers.js";

const SAVED_THEMES_KEY = "et_saved_themes_v1";

/** Returns the list of locally saved theme snapshots. */
export function readSavedThemes() {
  try {
    return JSON.parse(localStorage.getItem(SAVED_THEMES_KEY) || "[]");
  } catch {
    return [];
  }
}

/** Creates and persists a new saved theme snapshot (capped at 20 entries). */
export function saveThemeSnapshot(name, state, presets) {
  const list = readSavedThemes();
  const clean = String(name || "").trim() || `Custom Theme ${list.length + 1}`;
  const presetObj = presets.find((p) => p.id === state.presetId) || presets[0];
  const uid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `th_${crypto.randomUUID()}`
      : `th_${Date.now()}_${
          typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function"
            ? crypto.getRandomValues(new Uint32Array(1))[0].toString(36)
            : list.length.toString(36)
        }`;
  const isRemoteWallpaper = state.wallpaperType === "URL" || state.wallpaperType === "VIDEO_URL";
  const item = {
    id: uid,
    name: clean,
    savedAt: new Date().toISOString(),
    colors: state.extractedColors || presetObj.colors,
    state: {
      mode: state.mode,
      presetId: state.presetId,
      fontChoice: state.fontChoice,
      customFontFamily: state.customFontFamily,
      overlayOpacity: state.overlayOpacity,
      blurIntensity: state.blurIntensity,
      extractedColors: state.extractedColors,
      wallpaperType: isRemoteWallpaper ? state.wallpaperType : "NONE",
      wallpaperUri: isRemoteWallpaper ? state.wallpaperUri : "",
    },
  };
  list.unshift(item);
  try {
    localStorage.setItem(SAVED_THEMES_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {}
  return item;
}

/** Sanitizes and merges a saved theme snapshot into the current engine state. */
export function mergeSavedThemeState(found, currentState) {
  const s = found.state;
  const isRemote = s.wallpaperType === "URL" || s.wallpaperType === "VIDEO_URL";
  const safeUri = isRemote ? sanitizeWallpaperUri(s.wallpaperUri) : "";
  return {
    ...currentState,
    mode: s.mode === "light" || s.mode === "dark" ? s.mode : currentState.mode,
    presetId: PRESETS.some((p) => p.id === s.presetId) ? s.presetId : currentState.presetId,
    fontChoice: VALID_FONT_CHOICES.has(s.fontChoice) ? s.fontChoice : currentState.fontChoice,
    customFontFamily: sanitizeFontFamily(s.customFontFamily),
    overlayOpacity: clampFinite(s.overlayOpacity, 0, 1, currentState.overlayOpacity),
    blurIntensity: Math.round(clampFinite(s.blurIntensity, 0, 50, currentState.blurIntensity)),
    extractedColors: Array.isArray(s.extractedColors)
      ? s.extractedColors.filter((c) => typeof c === "string" && HEX_COLOR_RE.test(c.trim())).slice(0, 5)
      : null,
    wallpaperType: isRemote ? s.wallpaperType : "NONE",
    wallpaperUri: safeUri,
    cloudWallpaperUri: safeUri,
    activeSavedThemeId: found.id,
  };
}

/** Removes a saved theme by ID from localStorage. */
export function removeSavedThemeById(id) {
  const next = readSavedThemes().filter((x) => x.id !== id);
  try {
    localStorage.setItem(SAVED_THEMES_KEY, JSON.stringify(next));
  } catch {}
}
