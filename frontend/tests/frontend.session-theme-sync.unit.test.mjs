/**
 * @module tests/frontend.session-theme-sync.unit
 * @description Unit tests for SessionStore, category/passkey mapping helpers,
 * saved theme snapshot storage, and theme cloud DTO serialization/hydration.
 * Run with: node --test frontend/tests/frontend.session-theme-sync.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
function makeStorage(throwOn = false) {
  const map = new Map();
  return {
    getItem(k) { if (throwOn) throw new Error("read fail"); return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { if (throwOn) throw new Error("write fail"); map.set(k, String(v)); },
    removeItem(k) { if (throwOn) throw new Error("del fail"); map.delete(k); },
    clear() { map.clear(); },
  };
}
globalThis.localStorage = makeStorage();
globalThis.sessionStorage = makeStorage();
let mockUA = "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0";
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { get userAgent() { return mockUA; } },
});
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  let src = fs.readFileSync(norm, "utf8");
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
const { SessionStore } = await loadBrowserEsm("core/session-store.js");
const {
  canonicalCategoryKey,
  mergeAndDedupeCategories,
  canonicalMlCategory,
  defaultPasskeyLabel,
  serializePasskeyCredential,
} = await loadBrowserEsm("services/finance-category-map.js");
const {
  readSavedThemes,
  saveThemeSnapshot,
  mergeSavedThemeState,
  removeSavedThemeById,
} = await loadBrowserEsm("services/theme/theme-saved-store.js");
const {
  serializeAppearanceDto,
  mergeCloudAppearanceDto,
} = await loadBrowserEsm("services/theme/theme-cloud-sync.js");
const { PRESETS } = await loadBrowserEsm("services/theme/theme-sanitizers.js");
const makeJwt = (payload) => {
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "HS256" })}.${enc(payload)}.sig`;
};
test("SessionStore: handles localStorage, sessionStorage, roles, JWT expiry, and currency updates", () => {
  localStorage.clear();
  sessionStorage.clear();
  const s = new SessionStore();
  assert.equal(s.userId, null);
  assert.equal(s.userName, "User");
  assert.equal(s.email, "");
  assert.equal(s.role, "USER");
  assert.equal(s.currency, "INR");
  assert.equal(s.token, "");
  assert.equal(s.isAdmin, false);
  assert.equal(s.isTokenExpired, false);
  assert.equal(s.isAuthed, false);
  const validJwt = makeJwt({ exp: Math.floor(Date.now() / 1000) + 3600 });
  s.save({ id: 42, fullName: "Alex", email: "a@b.com", role: "ROLE_ADMIN", currency: "USD", jwt: validJwt }, { rememberMe: false, replace: true });
  assert.equal(s.userId, "42");
  assert.equal(s.userName, "Alex");
  assert.equal(s.isAdmin, true);
  assert.equal(s.isAuthed, true);
  s.setCurrency("EUR");
  assert.equal(sessionStorage.getItem("userCurrency"), "EUR");
  s.save({ userId: 7, username: "Sam", accessToken: "bad.token" });
  assert.equal(s.isTokenExpired, true);
  assert.equal(s.isAuthed, false);
  assert.equal(s.userId, null);
  const expiredJwt = makeJwt({ exp: Math.floor(Date.now() / 1000) - 5 });
  s.save({ userId: 8, token: expiredJwt });
  assert.equal(s.isTokenExpired, true);
  s.save({ userId: 9, token: "a.!!!.c" });
  assert.equal(s.isTokenExpired, true);
  s.clear();
  localStorage.setItem("userId", "10");
  localStorage.setItem("jwtToken", makeJwt({ sub: "10" }));
  assert.equal(s.isTokenExpired, false);
  assert.equal(s.isAuthed, true);
  const origLocal = globalThis.localStorage;
  globalThis.localStorage = makeStorage(true);
  assert.equal(s._get("userId"), null);
  assert.doesNotThrow(() => s.save({ userId: 1 }));
  assert.doesNotThrow(() => s.setCurrency("GBP"));
  assert.doesNotThrow(() => s.clear());
  globalThis.localStorage = origLocal;
});
test("finance-category-map: canonicalizes aliases, dedupes categories, maps ML, and serializes passkeys", () => {
  assert.equal(canonicalCategoryKey("  Food & Dining "), "food");
  assert.equal(canonicalCategoryKey("CustomHobby"), "customhobby");
  const merged = mergeAndDedupeCategories(
    [{ id: 2, name: "Food & Dining" }, { id: 3, name: "" }, { id: null, name: "NoId" }],
    [{ id: 1, name: "Food" }, { id: 4, name: "Dining" }, { id: 5, name: "Pets" }]
  );
  assert.deepEqual(merged.map((c) => c.id), [1, 5]);
  assert.deepEqual(mergeAndDedupeCategories(null, "bad"), []);
  assert.equal(canonicalMlCategory("groceries"), "food_dining");
  assert.equal(canonicalMlCategory("unknown_xyz"), "financial_services");
  mockUA = "Mozilla/5.0 (Linux; Android 14) Edg/120";
  assert.equal(defaultPasskeyLabel(), "Android (Edge)");
  mockUA = "Mozilla/5.0 (iPhone) Safari/605";
  assert.equal(defaultPasskeyLabel(), "Apple Device (Safari)");
  mockUA = "Mozilla/5.0 (Macintosh; Mac OS X) Firefox/122";
  assert.equal(defaultPasskeyLabel(), "Mac (Firefox)");
  mockUA = "Mozilla/5.0 (Windows NT 10.0) Chrome/120";
  assert.equal(defaultPasskeyLabel(), "Windows PC (Chrome)");
  mockUA = "X11; Linux x86_64";
  assert.equal(defaultPasskeyLabel(), "Linux (Browser)");
  const serialized = JSON.parse(serializePasskeyCredential({
    id: "cred-1",
    rawId: new Uint8Array([1, 2, 3]).buffer,
    type: "public-key",
    response: {
      clientDataJSON: new Uint8Array([4, 5]).buffer,
      attestationObject: new Uint8Array([6, 7]).buffer,
      getTransports: () => ["internal"],
    },
    getClientExtensionResults: () => ({ credProps: { rk: true } }),
  }));
  assert.equal(serialized.id, "cred-1");
  assert.deepEqual(serialized.response.transports, ["internal"]);
  assert.deepEqual(serialized.clientExtensionResults, { credProps: { rk: true } });
  const minimal = JSON.parse(serializePasskeyCredential({
    id: "cred-2",
    rawId: new Uint8Array([1]).buffer,
    type: "public-key",
    response: { clientDataJSON: new Uint8Array([2]).buffer, attestationObject: new Uint8Array([3]).buffer },
  }));
  assert.equal(minimal.response.transports, undefined);
  assert.deepEqual(minimal.clientExtensionResults, {});
});
test("theme-saved-store: reads, saves (capped at 20), merges safely, and deletes snapshots", () => {
  localStorage.clear();
  localStorage.setItem("et_saved_themes_v1", "{bad");
  assert.deepEqual(readSavedThemes(), []);
  localStorage.clear();
  const baseState = {
    mode: "dark", presetId: PRESETS[0].id, fontChoice: "editorial", customFontFamily: "",
    overlayOpacity: 0.35, blurIntensity: 4, extractedColors: null, wallpaperType: "NONE", wallpaperUri: "",
  };
  const snap = saveThemeSnapshot("", { ...baseState, wallpaperType: "URL", wallpaperUri: "https://cdn.example.com/a.jpg" }, PRESETS);
  assert.equal(snap.name, "Custom Theme 1");
  for (let i = 0; i < 22; i++) {
    saveThemeSnapshot(`T${i}`, { ...baseState, wallpaperType: "IDB_IMAGE", wallpaperUri: "idb://1" }, PRESETS);
  }
  assert.equal(readSavedThemes().length, 20);
  const merged = mergeSavedThemeState(
    {
      id: "x",
      state: {
        mode: "light", presetId: "invalid-preset", fontChoice: "mono", customFontFamily: "Inter",
        overlayOpacity: 99, blurIntensity: -5, extractedColors: ["#112233", "not-hex", "#abcdef"],
        wallpaperType: "URL", wallpaperUri: "https://cdn.example.com/w.png",
      },
    },
    baseState
  );
  assert.equal(merged.mode, "light");
  assert.equal(merged.presetId, baseState.presetId);
  assert.equal(merged.overlayOpacity, 1);
  assert.equal(merged.blurIntensity, 0);
  assert.deepEqual(merged.extractedColors, ["#112233", "#abcdef"]);
  assert.equal(merged.wallpaperUri, "https://cdn.example.com/w.png");
  const targetId = readSavedThemes()[0].id;
  const expectedLeft = readSavedThemes().filter((x) => x.id !== targetId).length;
  removeSavedThemeById(targetId);
  assert.equal(readSavedThemes().length, expectedLeft);
});
test("theme-cloud-sync: serializes appearance DTO and merges cloud DTOs accurately", () => {
  const dto = serializeAppearanceDto({
    mode: "light",
    presetId: PRESETS[0].id,
    fontChoice: "custom",
    customFontFamily: "MyFont",
    customFontData: "",
    extractedColors: ["#112233", "#445566", "#778899", "#aabbcc"],
    wallpaperType: "VIDEO_LOCAL",
    cloudWallpaperUri: "https://cdn.example.com/loop.mp4",
    wallpaperUri: "blob:local",
    overlayOpacity: 0.4,
    blurIntensity: 6.4,
  });
  assert.equal(dto.fontChoice, "custom");
  assert.equal(dto.presetId, `${PRESETS[0].id}_light`);
  assert.equal(dto.wallpaperType, "custom");
  assert.equal(dto.wallpaperUri, "https://cdn.example.com/loop.mp4");
  assert.equal(dto.blurIntensity, 6);
  const base = {
    mode: "dark", presetId: PRESETS[0].id, fontChoice: "editorial", customFontFamily: "Old",
    customFontData: "old", overlayOpacity: 0.3, blurIntensity: 2, extractedColors: null,
    wallpaperType: "NONE", wallpaperUri: "", cloudWallpaperUri: "",
  };
  const merged = mergeCloudAppearanceDto(
    {
      presetId: "default",
      surface: "#f3efe6",
      fontChoice: "grotesk",
      wallpaperType: "custom",
      wallpaperUri: "https://cdn.example.com/bg.mp4",
      overlayOpacity: 0.6,
      blurIntensity: 10,
      primaryColor: "#112233",
      accentColor: "#445566",
      highlightColor: "#778899",
      primaryGradientEnd: "#aabbcc",
    },
    base
  );
  assert.equal(merged.clearLocalBlob, true);
  assert.equal(merged.nextState.mode, "light");
  assert.equal(merged.nextState.presetId, "siena");
  assert.equal(merged.nextState.fontChoice, "modern");
  assert.equal(merged.nextState.wallpaperType, "VIDEO_URL");
  assert.equal(merged.nextState.extractedColors[0], "#112233");
  const cleared = mergeCloudAppearanceDto({ surface: "dark", wallpaperType: "none" }, merged.nextState);
  assert.equal(cleared.clearLocalBlob, true);
  assert.equal(cleared.nextState.wallpaperType, "NONE");
  assert.equal(cleared.nextState.extractedColors, null);
  const keepLocal = mergeCloudAppearanceDto(
    { wallpaperType: "preset" },
    { ...base, wallpaperType: "IDB_IMAGE", wallpaperUri: "idb://1" }
  );
  assert.equal(keepLocal.clearLocalBlob, false);
  assert.equal(keepLocal.nextState.wallpaperType, "IDB_IMAGE");
});
