/**
 * @module services/theme-wallpaper-loader
 * @description LocalStorage state hydration, DOM wallpaper application, and wallpaper file/URL
 * media loading helpers for ThemeEngine.
 */

import { saveWallpaperBlob, clearWallpaperBlob } from "./theme-media-store.js";
import {
  PRESETS,
  VIDEO_URL_RE,
  HEX_COLOR_RE,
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

/** Merges sanitized localStorage JSON into the base ThemeEngine state. */
export function hydrateLocalThemeState(saved, baseState) {
  const next = { ...baseState };
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return next;
  if (saved.mode === "light" || saved.mode === "dark") next.mode = saved.mode;
  if (typeof saved.presetId === "string" && PRESETS.some((p) => p.id === saved.presetId)) next.presetId = saved.presetId;
  if (VALID_FONT_CHOICES.has(saved.fontChoice)) next.fontChoice = saved.fontChoice;
  if (typeof saved.customFontFamily === "string") next.customFontFamily = sanitizeFontFamily(saved.customFontFamily);
  if (typeof saved.customFontData === "string") next.customFontData = sanitizeCustomFontData(saved.customFontData);
  if (VALID_WALLPAPER_TYPES.has(saved.wallpaperType)) next.wallpaperType = saved.wallpaperType;
  if (typeof saved.wallpaperUri === "string") next.wallpaperUri = sanitizeWallpaperUri(saved.wallpaperUri);
  if (typeof saved.cloudWallpaperUri === "string") next.cloudWallpaperUri = sanitizeWallpaperUri(saved.cloudWallpaperUri);
  next.overlayOpacity = clampFinite(saved.overlayOpacity, 0, 1, 0.34);
  next.blurIntensity = Math.round(clampFinite(saved.blurIntensity, 0, 50, 2));
  if (Array.isArray(saved.extractedColors)) {
    const validColors = saved.extractedColors.filter((c) => typeof c === "string" && HEX_COLOR_RE.test(c.trim())).slice(0, 5);
    next.extractedColors = validColors.length >= 2 ? validColors : null;
  }
  if (typeof saved.activeSavedThemeId === "string" || saved.activeSavedThemeId === null) {
    next.activeSavedThemeId = saved.activeSavedThemeId;
  }
  return next;
}

/** Applies theme attributes, palette CSS variables, wallpaper media, fonts, and studio controls to the DOM. */
export function applyThemeStateToDom(state) {
  const root = document.documentElement;
  root.setAttribute("data-theme", state.mode === "light" ? "light" : "dark");
  root.setAttribute("data-palette", state.presetId);

  if (state.extractedColors) applyExtractedColors(state.extractedColors, state.mode === "light");
  else clearCustomColorVars();
  syncThemeIconsAndBrowserChrome(state);

  const isVideo = state.wallpaperType === "VIDEO_LOCAL" || state.wallpaperType === "VIDEO_URL";
  const safeWallpaperUri = sanitizeWallpaperUri(state.wallpaperUri, { allowBlob: true });
  root.style.setProperty("--wallpaper-opacity", String(clampFinite(state.overlayOpacity, 0, 1, 0.34)));
  root.style.setProperty("--wallpaper-blur", `${Math.round(clampFinite(state.blurIntensity, 0, 50, 2))}px`);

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

  applyFontTokens(state);
  syncStudioControls(state);
}

/** Reads a File/Blob as a data URL. */
export function readFileAsDataUrl(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}

/**
 * Processes an uploaded wallpaper File (video or large image via IndexedDB, small image via data URL).
 * Returns null if superseded by a newer wallpaper revision.
 */
export async function loadWallpaperFilePayload(file, isCurrent) {
  const isVideo = (file.type || "").startsWith("video/") || VIDEO_URL_RE.test(file.name || "");
  if (isVideo || file.size > 1_800_000) {
    await saveWallpaperBlob(file, isVideo ? "video" : "image");
    if (!isCurrent()) return null;
    const objectUrl = URL.createObjectURL(file);
    const extracted = isVideo
      ? await extractPaletteFromVideo(objectUrl)
      : await extractPaletteFromImage(objectUrl);
    if (!isCurrent()) {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
    const compressedCloudUri = isVideo ? "" : await compressImageForCloud(objectUrl);
    if (!isCurrent()) {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
    return {
      objectUrl,
      extracted: extracted || null,
      patch: {
        wallpaperType: isVideo ? "VIDEO_LOCAL" : "IDB_IMAGE",
        wallpaperUri: objectUrl,
        cloudWallpaperUri: compressedCloudUri,
        extractedColors: extracted || null,
      },
    };
  }

  await clearWallpaperBlob();
  if (!isCurrent()) return null;
  const dataUrl = await readFileAsDataUrl(file);
  const extracted = await extractPaletteFromImage(dataUrl);
  if (!isCurrent()) return null;
  return {
    objectUrl: null,
    extracted: extracted || null,
    patch: {
      wallpaperType: "UPLOAD",
      wallpaperUri: dataUrl,
      cloudWallpaperUri: dataUrl,
      extractedColors: extracted || null,
    },
  };
}

/** Validates a remote wallpaper URL, clears any local blob, and extracts its color palette. */
export async function loadWallpaperUrlPayload(url, isCurrent) {
  const clean = sanitizeWallpaperUri(url);
  if (!/^https?:\/\//i.test(clean)) {
    throw new Error("Enter a valid http:// or https:// image, GIF, or video URL");
  }
  await clearWallpaperBlob();
  if (!isCurrent()) return null;
  const isVideo = VIDEO_URL_RE.test(clean);
  const extracted = isVideo
    ? await extractPaletteFromVideo(clean)
    : await extractPaletteFromImage(clean);
  if (!isCurrent()) return null;
  return {
    extracted: extracted || null,
    patch: {
      wallpaperType: isVideo ? "VIDEO_URL" : "URL",
      wallpaperUri: clean,
      cloudWallpaperUri: clean,
      extractedColors: extracted || null,
    },
  };
}
