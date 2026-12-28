/**
 * @module tests/frontend.theme-currencies.unit
 * @description Unit tests for theme sanitizers, WCAG color/contrast math, K-Means++ palette
 * clustering, and the ISO-4217 currency catalog + select population helper.
 * Run with: node --test frontend/tests/frontend.theme-currencies.unit.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  let src = fs.readFileSync(norm, "utf8");
  // Break the barrel re-export cycle between theme-color-utils and theme-palette-clusterer
  // so data-URL ESM loading can resolve both modules without infinite recursion.
  if (norm.endsWith("theme-color-utils.js")) {
    src = src.replace(/^export\s+\{\s*extractClustersFromCanvas\s*\}\s+from\s+["']\.\/theme-palette-clusterer\.js["'];?\s*$/m, "");
  }
  const dir = path.dirname(norm);
  for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
    const depUrl = await toDataUrl(path.resolve(dir, m[2]));
    src = src.replace(m[0], `${m[1]}${depUrl}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}

async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const {
  PRESETS,
  clampFinite,
  sanitizeCustomFontData,
  sanitizeFontFamily,
  sanitizeWallpaperUri,
} = await loadBrowserEsm("services/theme/theme-sanitizers.js");
const {
  contrastRatio,
  ensureReadableAccent,
  hexToRgb,
  hslToRgb,
  hueDist,
  mixRgb,
  readableButtonInk,
  redmeanDist,
  relativeLuminance,
  rgbToHex,
  rgbToHsl,
} = await loadBrowserEsm("services/theme/theme-color-utils.js");
const { extractClustersFromCanvas } = await loadBrowserEsm("services/theme/theme-palette-clusterer.js");
const { CURRENCIES, populateCurrencySelect } = await loadBrowserEsm("core/currencies.js");

test("theme-sanitizers: validates presets, font names, font data URIs, wallpaper URIs, and clamping", () => {
  assert.ok(PRESETS.length >= 6);
  assert.equal(sanitizeFontFamily("  Inter<script>  2026! "), "Interscript 2026");
  assert.equal(sanitizeFontFamily("a".repeat(120)).length, 100);

  const validFont = "data:font/woff2;base64,AAAA";
  assert.equal(sanitizeCustomFontData(validFont), validFont);
  assert.equal(sanitizeCustomFontData("data:text/plain;base64,AAAA"), "");
  assert.equal(sanitizeCustomFontData(""), "");
  assert.equal(sanitizeCustomFontData("data:font/woff2;base64," + "A".repeat(350_000)), "");

  assert.equal(sanitizeWallpaperUri("https://example.com/bg.png"), "https://example.com/bg.png");
  assert.equal(sanitizeWallpaperUri("data:image/jpeg;base64,abcd"), "data:image/jpeg;base64,abcd");
  assert.equal(sanitizeWallpaperUri("javascript:alert(1)"), "");
  assert.equal(sanitizeWallpaperUri('https://example.com/a"b.png'), "");
  assert.equal(sanitizeWallpaperUri("blob:https://app/123"), "");
  assert.equal(sanitizeWallpaperUri("blob:https://app/123", { allowBlob: true }), "blob:https://app/123");

  assert.equal(clampFinite("5", 1, 10, 3), 5);
  assert.equal(clampFinite(-2, 0, 10, 3), 0);
  assert.equal(clampFinite(99, 0, 10, 3), 10);
  assert.equal(clampFinite("NaN", 0, 10, 3), 3);
});

test("theme-color-utils: hex/rgb/hsl conversions, contrast ratio, hueDist, and ink helpers", () => {
  assert.deepEqual(hexToRgb("#abc"), [170, 187, 204]);
  assert.deepEqual(hexToRgb("#112233"), [17, 34, 51]);
  assert.equal(hexToRgb("not-a-hex"), null);
  assert.equal(hexToRgb(123), null);
  assert.equal(rgbToHex(17, 34, 51), "#112233");
  assert.equal(rgbToHex(-10, 300, 128), "#00ff80");

  assert.equal(relativeLuminance(0, 0, 0), 0);
  assert.ok(contrastRatio(relativeLuminance(255, 255, 255), relativeLuminance(0, 0, 0)) > 20.9);
  assert.equal(readableButtonInk(0.5), "#0b1017");
  assert.equal(readableButtonInk(0.1), "#f8fafc");

  for (const [r, g, b] of [[255, 0, 0], [0, 255, 0], [0, 0, 255], [200, 200, 50], [50, 200, 200], [200, 50, 200], [128, 128, 128]]) {
    const [h, s, l] = rgbToHsl(r, g, b);
    const [r2, g2, b2] = hslToRgb(h, s, l);
    assert.ok(Math.abs(r - r2) <= 2 && Math.abs(g - g2) <= 2 && Math.abs(b - b2) <= 2);
  }
  assert.equal(hueDist(10, 350), 20);
  assert.equal(hueDist(10, 40), 30);
  assert.ok(redmeanDist([255, 0, 0], [0, 0, 255]) > 0);
  assert.deepEqual(mixRgb([0, 0, 0], [100, 200, 50], 0.5), [50, 100, 25]);
});

test("theme-color-utils: ensureReadableAccent nudges low-contrast accents on light and dark surfaces", () => {
  assert.equal(ensureReadableAccent("bad", true), null);
  const darkAdjusted = ensureReadableAccent("#050505", false);
  assert.ok(darkAdjusted && contrastRatio(darkAdjusted.lum, relativeLuminance(15, 20, 26)) >= 3.0);
  const lightAdjusted = ensureReadableAccent("#fafafa", true);
  assert.ok(lightAdjusted && contrastRatio(lightAdjusted.lum, relativeLuminance(248, 246, 242)) >= 3.0);
  const alreadyReadable = ensureReadableAccent("#4b9aab", false);
  assert.equal(alreadyReadable.hex, "#4b9aab");
});

test("theme-palette-clusterer: returns null for empty/extreme pixels and extracts 5 hex swatches", () => {
  const transparent = new Uint8ClampedArray(128 * 128 * 4);
  assert.equal(extractClustersFromCanvas({ getImageData: () => ({ data: transparent }) }), null);

  const single = new Uint8ClampedArray(128 * 128 * 4);
  for (let i = 0; i < single.length; i += 4) {
    single[i] = 75; single[i + 1] = 154; single[i + 2] = 171; single[i + 3] = 255;
  }
  const padded = extractClustersFromCanvas({ getImageData: () => ({ data: single }) });
  assert.equal(padded.length, 5);
  assert.ok(padded.every((c) => /^#[0-9a-f]{6}$/i.test(c)));

  const palette = [
    [200, 60, 40],
    [40, 140, 170],
    [80, 160, 80],
    [210, 175, 70],
    [130, 80, 150],
    [180, 110, 60],
  ];
  const rich = new Uint8ClampedArray(128 * 128 * 4);
  for (let i = 0; i < rich.length; i += 4) {
    const c = palette[(i / 4) % palette.length];
    rich[i] = c[0]; rich[i + 1] = c[1]; rich[i + 2] = c[2]; rich[i + 3] = 255;
  }
  const extracted = extractClustersFromCanvas({ getImageData: () => ({ data: rich }) });
  assert.equal(extracted.length, 5);
  assert.equal(new Set(extracted).size, 5);
});

test("currencies: exposes 48 valid ISO-4217 entries and populates select elements cleanly", () => {
  assert.equal(CURRENCIES.length, 48);
  assert.ok(CURRENCIES.every((c) => /^[A-Z]{3}$/.test(c.code) && c.symbol && c.name));

  assert.doesNotThrow(() => populateCurrencySelect(null));
  const fullEl = { innerHTML: "", value: "" };
  populateCurrencySelect(fullEl, "usd", false);
  assert.equal(fullEl.value, "USD");
  assert.ok(fullEl.innerHTML.includes("USD ($) — US Dollar"));
  assert.ok(fullEl.innerHTML.includes('value="USD" selected'));

  const compactEl = { innerHTML: "", value: "eur" };
  populateCurrencySelect(compactEl, "", true);
  assert.equal(compactEl.value, "EUR");
  assert.ok(compactEl.innerHTML.includes("EUR (€)"));
  assert.ok(!compactEl.innerHTML.includes("— Euro"));
});
