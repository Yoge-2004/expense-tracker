/**
 * @module services/theme-sanitizers
 * @description Natural-pigment theme presets, validation constants, and strict sanitizers for
 * custom font families, font data URLs, wallpaper URIs, and numeric appearance controls.
 */

export const PRESETS = [
  { id: "siena",    name: "Siena & Petrol",         desc: "Aegean Petrol, Olive Sage, Burnt Siena, Brass",   colors: ["#4b9aab","#7fa86d","#d67b63","#d4ae6d","#a88389"] },
  { id: "byblos",   name: "Byblos Stone & Sea",     desc: "Sea Depths, Olive Grove, Terracotta, Stone",      colors: ["#2f6a7e","#4b5320","#9e5638","#b58e58","#3b6366"] },
  { id: "zanzibar", name: "Zanzibar Spice",         desc: "Carved Wood, Turquoise Sea, Cinnamon, Clove",     colors: ["#4d3628","#23c7b9","#a36b4a","#33211b","#6e4e3c"] },
  { id: "oaxaca",   name: "Oaxaca Clay & Indigo",   desc: "Natural Indigo, Agave, Terracotta Clay, Sand",    colors: ["#2d4263","#4e6e58","#c84b31","#c6975c","#6b5b73"] },
  { id: "nordic",   name: "Nordic Birch & Fjord",   desc: "Fjord Slate, Pine Moss, Clay Rose, Birch",        colors: ["#2c4251","#5b7f62","#b3665e","#c4a175","#5d737e"] },
  { id: "kyoto",    name: "Kyoto Matcha & Lacquer", desc: "Matcha Moss, Cedar, Vermilion Lacquer, Indigo",   colors: ["#3a5a40","#588157","#a44a3f","#c6945b","#4a6fa5"] },
];

export const STORE_KEY = "et_appearance_v34";
export const VIDEO_URL_RE = /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i;
export const PORTABLE_WALLPAPER_RE = /^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i;
export const LOCAL_BLOB_URL_RE = /^blob:/i;
export const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const FONT_DATA_URL_RE = /^data:(?:font\/(?:woff2?|ttf|otf)|application\/(?:font-woff2?|x-font-(?:ttf|otf|woff)|octet-stream));base64,[A-Za-z0-9+/=]+$/i;
export const MAX_CLOUD_WALLPAPER_CHARS = 2_800_000;
export const MAX_CUSTOM_FONT_BYTES = 260_000;
export const MAX_CUSTOM_FONT_DATA_CHARS = 350_000;
export const VALID_FONT_CHOICES = new Set(["editorial", "modern", "mono", "system", "custom"]);
export const VALID_WALLPAPER_TYPES = new Set(["NONE", "UPLOAD", "URL", "VIDEO_LOCAL", "VIDEO_URL", "IDB_IMAGE"]);

export function sanitizeFontFamily(raw) {
  return String(raw || "").replace(/[^A-Za-z0-9 _.-]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
}

export function sanitizeCustomFontData(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length >= MAX_CUSTOM_FONT_DATA_CHARS) return "";
  return FONT_DATA_URL_RE.test(s) ? s : "";
}

export function sanitizeWallpaperUri(raw, { allowBlob = false } = {}) {
  const s = String(raw || "").trim();
  if (!s || /["'()\\\r\n\0]/.test(s)) return "";
  if (PORTABLE_WALLPAPER_RE.test(s)) return s;
  if (allowBlob && LOCAL_BLOB_URL_RE.test(s)) return s;
  return "";
}

export function clampFinite(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
