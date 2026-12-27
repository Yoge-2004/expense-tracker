/**
 * @module services/theme-dom-applier
 * @description DOM token application, custom font loading, and studio control synchronization
 * for ThemeEngine, re-exporting media/chrome helpers from theme-media-extract.js.
 */

import {
  hexToRgb,
  rgbToHex,
  rgbToHsl,
  hueDist,
  ensureReadableAccent,
  readableButtonInk,
  mixRgb,
} from "./theme-color-utils.js";
import {
  HEX_COLOR_RE,
  sanitizeFontFamily,
  sanitizeCustomFontData,
} from "./theme-sanitizers.js";

export {
  mountVideoWallpaper,
  clearVideoWallpaper,
  syncThemeIconsAndBrowserChrome,
  extractPaletteFromImage,
  extractPaletteFromVideo,
  compressImageForCloud,
} from "./theme-media-extract.js";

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
