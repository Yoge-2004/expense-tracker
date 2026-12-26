/**
 * @module services/theme-dom-applier
 * @description DOM token application, custom font loading, video wallpaper mounting, browser
 * chrome/icon synchronization, and canvas palette/cloud-compression helpers for ThemeEngine.
 */

import {
  hexToRgb,
  rgbToHex,
  rgbToHsl,
  hueDist,
  ensureReadableAccent,
  readableButtonInk,
  mixRgb,
  extractClustersFromCanvas,
} from "./theme-color-utils.js";
import {
  HEX_COLOR_RE,
  MAX_CLOUD_WALLPAPER_CHARS,
  sanitizeFontFamily,
  sanitizeCustomFontData,
} from "./theme-sanitizers.js";

function harmonizeTabBg(accentHex, isLight) {
  const rgb = hexToRgb(accentHex);
  if (!rgb) return isLight ? "#f3efe6" : "#0f1619";
  const [ar, ag, ab] = rgb;
  const [br, bg, bb] = isLight ? [247, 244, 238] : [12, 16, 18];
  const mix = isLight ? 0.12 : 0.18;
  return rgbToHex(br * (1 - mix) + ar * mix, bg * (1 - mix) + ag * mix, bb * (1 - mix) + ab * mix);
}

export function clearCustomColorVars() {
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

export function applyExtractedColors(colors, isLight) {
  if (!Array.isArray(colors) || !colors.length) return;
  clearCustomColorVars();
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

export function applyFontTokens(state) {
  const r = document.documentElement.style;
  const safeFamily = state.fontChoice === "custom" ? sanitizeFontFamily(state.customFontFamily) : "";
  if (safeFamily) {
    const safeFontData = sanitizeCustomFontData(state.customFontData);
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
  if (state.fontChoice === "modern") {
    r.setProperty("--font-display", '"DM Sans", system-ui, sans-serif');
    r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif');
  } else if (state.fontChoice === "mono") {
    r.setProperty("--font-display", '"IBM Plex Mono", monospace');
    r.setProperty("--font-sans", '"IBM Plex Mono", monospace');
  } else if (state.fontChoice === "system") {
    r.setProperty("--font-display", 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
    r.setProperty("--font-sans", 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif');
  } else {
    r.setProperty("--font-display", '"Cormorant Garamond", Georgia, serif');
    r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif');
  }
}

export function syncStudioControls(state) {
  const syncSelect = (id, value) => {
    const el = document.getElementById(id);
    if (!el || !value) return;
    if (Array.from(el.options).some(o => o.value === value)) {
      el.value = value;
      el.dispatchEvent(new Event("cselect:sync"));
    }
  };
  syncSelect("quickPaletteSelect", state.presetId);
  const fontSelectVal = state.fontChoice === "custom" ? "editorial" : state.fontChoice;
  syncSelect("fontChoiceSelect", fontSelectVal);
  document.querySelectorAll("#presetGrid [data-preset-id]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.presetId === state.presetId);
  });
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
  const tabHex = state.extractedColors?.[0]
    ? harmonizeTabBg(state.extractedColors[0], isLight)
    : (tabColors[state.presetId]?.[isLight ? "light" : "dark"] || (isLight ? "#f3efe6" : "#0f1619"));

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
