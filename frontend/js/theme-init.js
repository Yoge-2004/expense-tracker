/* Theme & Wallpaper Anti-Flash Initializer (Executes in <head>) */
(function () {
    try {
        var savedTheme = localStorage.getItem("theme");
        var theme = savedTheme === "light" || savedTheme === "dark" ? savedTheme : "dark";
        document.documentElement.setAttribute("data-theme", theme);
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", theme === "light" ? "#eef1f6" : "#10120E");

        var root = document.documentElement;
        var fontChoice = localStorage.getItem("app_font_choice") || "";
        var fontPresets = {
            grotesk: '"Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
            fraunces: '"Fraunces", "Georgia", serif',
            mono: '"IBM Plex Mono", "Courier New", monospace',
            system: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
        };
        if (fontChoice === "custom") {
            var rawFam = localStorage.getItem("app_custom_font_family") || "";
            var safeFam = rawFam.replace(/[^a-zA-Z0-9_ -]/g, "").trim().slice(0, 80);
            if (safeFam) {
                var customCss = '"' + safeFam + '", ' + fontPresets.grotesk;
                root.style.setProperty("--font-sans", customCss);
                root.style.setProperty("--font-body", customCss);
                root.style.setProperty("--font-main", customCss);
                root.style.setProperty("--font-display", customCss);
            }
        } else if (fontChoice && fontChoice !== "grotesk" && fontPresets[fontChoice]) {
            root.style.setProperty("--font-sans", fontPresets[fontChoice]);
            root.style.setProperty("--font-body", fontPresets[fontChoice]);
            root.style.setProperty("--font-main", fontPresets[fontChoice]);
            root.style.setProperty("--font-display", fontPresets[fontChoice]);
        }

        var customApplied = localStorage.getItem("app_custom_applied");
        if (customApplied === "false") return;

        var isSafeColor = function (val) {
            return typeof val === "string" && (
                /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(val.trim()) ||
                /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/.test(val.trim())
            );
        };
        var toHex6 = function (val) {
            if (!val) return "";
            var s = String(val).trim().replace("#", "");
            if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
            return /^[0-9a-fA-F]{6}$/.test(s) ? s : "";
        };
        var isSafeWallpaperUri = function (uri) {
            if (typeof uri !== "string") return "";
            var trimmed = uri.trim();
            if (!trimmed || trimmed.indexOf("__idb__:") === 0) return "";
            if (/^https?:\/\/[^\s"'()<>\\]+$/i.test(trimmed)) return trimmed;
            if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
                return trimmed.replace(/["'()\\]/g, "");
            }
            return "";
        };

        var rawBg = localStorage.getItem("app_bg_asset");
        var bg = null;
        if (rawBg) {
            try { bg = JSON.parse(rawBg); } catch { bg = null; }
        }
        var safeWpUri = bg && bg.type === "custom" ? isSafeWallpaperUri(bg.uri || "") : "";
        var hasCustomWallpaper = Boolean(safeWpUri);

        var rawPalette = localStorage.getItem("app_custom_palette");
        var p = null;
        if (rawPalette) {
            try { p = JSON.parse(rawPalette); } catch { p = null; }
        }
        var isDefault = !p || ((p.presetId === "default" || !p.presetId)
            && String(p.primary || "").toUpperCase() === "#C79A3E"
            && String(p.accent || "#A23E32").toUpperCase() === "#A23E32"
            && String(p.highlight || "#4C7A78").toUpperCase() === "#4C7A78");

        if (p && isSafeColor(p.primary) && !isDefault) {
            var primary = p.primary.trim();
            root.style.setProperty("--primary", primary);
            var hex = toHex6(primary);
            var r = 199, g = 154, b = 62;
            if (hex) {
                r = parseInt(hex.substring(0, 2), 16);
                g = parseInt(hex.substring(2, 4), 16);
                b = parseInt(hex.substring(4, 6), 16);
                root.style.setProperty("--primary-rgb", r + ", " + g + ", " + b);
                root.style.setProperty("--primary-glow", "rgba(" + r + ", " + g + ", " + b + ", 0.22)");
                root.style.setProperty("--border-accent", "rgba(" + r + ", " + g + ", " + b + ", 0.55)");
                root.style.setProperty("--shadow-glow", "0 12px 35px -8px rgba(" + r + ", " + g + ", " + b + ", 0.3)");
            }
            if (isSafeColor(p.primaryGradientEnd)) {
                root.style.setProperty("--primary-gradient", "linear-gradient(135deg, " + primary + " 0%, " + p.primaryGradientEnd.trim() + " 100%)");
            }
            if (isSafeColor(p.accent)) {
                var accent = p.accent.trim();
                root.style.setProperty("--accent", accent);
                var ahex = toHex6(accent);
                if (ahex) {
                    var ar = parseInt(ahex.substring(0, 2), 16);
                    var ag = parseInt(ahex.substring(2, 4), 16);
                    var ab = parseInt(ahex.substring(4, 6), 16);
                    root.style.setProperty("--accent-rgb", ar + ", " + ag + ", " + ab);
                    root.style.setProperty("--accent-glow", "rgba(" + ar + ", " + ag + ", " + ab + ", 0.25)");
                    root.style.setProperty("--accent-text", accent);
                }
            }
            if (isSafeColor(p.highlight)) {
                var hl = p.highlight.trim();
                root.style.setProperty("--highlight", hl);
                var hhex = toHex6(hl);
                if (hhex) {
                    var hr = parseInt(hhex.substring(0, 2), 16);
                    var hg = parseInt(hhex.substring(2, 4), 16);
                    var hb = parseInt(hhex.substring(4, 6), 16);
                    root.style.setProperty("--highlight-rgb", hr + ", " + hg + ", " + hb);
                }
            }
            var lum = (r * 299 + g * 587 + b * 114) / 1000;
            root.style.setProperty("--on-primary", lum > 145 ? "#0F172A" : "#FFFFFF");
            if (theme === "light") {
                root.style.setProperty("--card-bg", "#FFFFFF");
                root.style.setProperty("--card-bg-hover", "#F8FAFC");
                root.style.setProperty("--border", "rgba(" + r + ", " + g + ", " + b + ", 0.22)");
                root.style.setProperty("--border-subtle", "rgba(" + r + ", " + g + ", " + b + ", 0.12)");
            } else if (isSafeColor(p.cardSurface)) {
                var rawCs = p.cardSurface.trim();
                var cs = (!rawCs.startsWith("#c7") && !rawCs.startsWith("#C7")) ? rawCs : "rgba(23, 26, 20, 0.90)";
                root.style.setProperty("--card-bg", cs);
                root.style.setProperty("--border", "rgba(" + r + ", " + g + ", " + b + ", 0.25)");
            }
            if (Array.isArray(p.paletteColors)) {
                p.paletteColors.slice(0, 8).forEach(function (col, i) {
                    if (!isSafeColor(col)) return;
                    var cleanCol = col.trim();
                    root.style.setProperty("--palette-" + (i + 1), cleanCol);
                    var ch = toHex6(cleanCol);
                    if (ch) {
                        var cr = parseInt(ch.substring(0, 2), 16);
                        var cg = parseInt(ch.substring(2, 4), 16);
                        var cb = parseInt(ch.substring(4, 6), 16);
                        root.style.setProperty("--palette-" + (i + 1) + "-rgb", cr + ", " + cg + ", " + cb);
                    }
                });
            }
        }

        if (hasCustomWallpaper) {
            var rawOp = bg && typeof bg.overlayOpacity === "number" ? bg.overlayOpacity : 0.35;
            var safeOp = Math.min(0.9, Math.max(0, isFinite(rawOp) ? rawOp : 0.35));
            var tint = theme === "light" ? "255, 255, 255" : "0, 0, 0";
            var bgRule = "linear-gradient(rgba(" + tint + ", " + safeOp + "), rgba(" + tint + ", " + safeOp + ")), url(\"" + safeWpUri + "\")";
            root.classList.add("has-custom-wallpaper");
            root.style.setProperty("--custom-wallpaper-bg", bgRule);
            root.style.setProperty("--card-bg", theme === "light" ? "rgba(255, 255, 255, 0.78)" : "rgba(23, 26, 20, 0.82)");
            root.style.setProperty("--card-bg-hover", theme === "light" ? "rgba(255, 255, 255, 0.90)" : "rgba(32, 36, 28, 0.90)");
        }
    } catch {
        document.documentElement.setAttribute("data-theme", "dark");
    }
})();
