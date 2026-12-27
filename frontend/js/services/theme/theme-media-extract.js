/**
 * @module services/theme-media-extract
 * @description Video wallpaper mounting, browser chrome/icon syncing, canvas palette extraction,
 * and cloud image compression helpers for ThemeEngine.
 */

import { hexToRgb, rgbToHex, extractClustersFromCanvas } from "./theme-color-utils.js";
import { MAX_CLOUD_WALLPAPER_CHARS } from "./theme-sanitizers.js";

const SUN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="rgba(212,174,109,0.22)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.2"/><path d="M12 19.8V22"/><path d="m4.93 4.93 1.55 1.55"/><path d="m17.52 17.52 1.55 1.55"/><path d="M2 12h2.2"/><path d="M19.8 12H22"/><path d="m6.48 17.52-1.55 1.55"/><path d="m19.07 4.93-1.55 1.55"/></svg>';
const MOON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="rgba(47,106,126,0.24)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

const TAB_COLORS = {
  siena: { dark: "#0f1619", light: "#f3efe6" },
  byblos: { dark: "#0e191d", light: "#f2ede3" },
  zanzibar: { dark: "#18100c", light: "#f5efe7" },
  oaxaca: { dark: "#121720", light: "#f6efe4" },
  nordic: { dark: "#141b20", light: "#f2f1ed" },
  kyoto: { dark: "#111713", light: "#f3f1ea" },
};

function harmonizeTabBg(accentHex, isLight) {
  const rgb = hexToRgb(accentHex);
  if (!rgb) return isLight ? "#f3efe6" : "#0f1619";
  const [ar, ag, ab] = rgb;
  const [br, bg, bb] = isLight ? [247, 244, 238] : [12, 16, 18];
  const mix = isLight ? 0.12 : 0.18;
  return rgbToHex(br * (1 - mix) + ar * mix, bg * (1 - mix) + ag * mix, bb * (1 - mix) + ab * mix);
}

export function mountVideoWallpaper(src) {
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

export function clearVideoWallpaper() {
  const vid = document.getElementById("wallpaperVideo");
  if (vid) {
    vid.pause();
    vid.removeAttribute("src");
    vid.remove();
  }
}

export function syncThemeIconsAndBrowserChrome(state) {
  const isLight = state.mode === "light";
  const label = isLight ? "Switch to Dark Mode" : "Switch to Light Mode";
  document.querySelectorAll("[data-toggle-theme].btn-icon").forEach((btn) => {
    btn.innerHTML = isLight ? MOON_SVG : SUN_SVG;
    btn.setAttribute("data-tooltip", label);
    btn.removeAttribute("title");
    btn.setAttribute("aria-label", label);
  });

  const tabHex = state.extractedColors?.[0]
    ? harmonizeTabBg(state.extractedColors[0], isLight)
    : (TAB_COLORS[state.presetId]?.[isLight ? "light" : "dark"] || (isLight ? "#f3efe6" : "#0f1619"));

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

export async function extractPaletteFromImage(src) {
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

export async function extractPaletteFromVideo(src) {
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

export async function compressImageForCloud(src) {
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
