/**
 * @fileoverview Synchronous pre-paint theme and color-scheme bootstrapper.
 *
 * Loaded as a render-blocking classic script in `<head>` (without inline JS, preserving strict
 * Content-Security-Policy compliance) to apply the persisted `data-palette`, `data-theme`, and
 * `<meta name="theme-color">` attributes before first paint so users never see a flash of
 * unstyled or mismatched theme colors (FOUC).
 *
 * Reads persisted appearance JSON from `localStorage.getItem("et_appearance_v34")`, falling back
 * to the OS `prefers-color-scheme` media query when no explicit preference is stored.
 *
 * @module core/theme-boot
 * @example
 * // Include synchronously inside <head> before stylesheets paint:
 * // <script src="./js/core/theme-boot.js"></script>
 */
(function () {
  var VALID_PALETTES = { siena: 1, byblos: 1, zanzibar: 1, oaxaca: 1, nordic: 1, kyoto: 1 };
  var TAB_COLORS = {
    siena: { dark: "#0f1619", light: "#f3efe6" },
    byblos: { dark: "#0e191d", light: "#f2ede3" },
    zanzibar: { dark: "#18100c", light: "#f5efe7" },
    oaxaca: { dark: "#121720", light: "#f6efe4" },
    nordic: { dark: "#141b20", light: "#f2f1ed" },
    kyoto: { dark: "#111713", light: "#f3f1ea" }
  };
  var mode = null;
  var preset = null;
  try {
    var saved = JSON.parse(localStorage.getItem("et_appearance_v34") || "null");
    if (saved && typeof saved === "object") {
      if (saved.mode === "light" || saved.mode === "dark") mode = saved.mode;
      if (saved.presetId && VALID_PALETTES[saved.presetId]) preset = saved.presetId;
    }
  } catch (_) {}

  var root = document.documentElement;
  var metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (mode) {
    root.setAttribute("data-theme", mode);
    root.style.colorScheme = mode;
    if (metaScheme) metaScheme.setAttribute("content", mode);
  } else {
    var prefersLight = false;
    try { prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches; } catch (_) {}
    var resolved = prefersLight ? "light" : "dark";
    root.setAttribute("data-theme", resolved);
    if (metaScheme) metaScheme.setAttribute("content", "light dark");
  }
  if (preset) root.setAttribute("data-palette", preset);

  var activeMode = mode || root.getAttribute("data-theme") || "dark";
  var activePreset = preset || root.getAttribute("data-palette") || "siena";
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta && TAB_COLORS[activePreset]) {
    themeMeta.setAttribute("content", TAB_COLORS[activePreset][activeMode]);
  }
})();
