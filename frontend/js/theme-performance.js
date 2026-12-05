/*
 * Theme performance guard & Universal Appearance Engine.
 *
 * Ensures theme transitions are atomic, prevents paint/compositing bursts,
 * and universally synchronizes customizable color palette, atmosphere, typography,
 * outlines, shadows, and theme-adaptive cursor across all pages and modes.
 */
(function () {
    "use strict";

    const THEME_SWITCH_CLASS = "theme-switching";
    const THEME_SETTLED_CLASS = "theme-settled";
    let switchTimer = null;

    function beginThemeSwitch() {
        document.documentElement.classList.add(THEME_SETTLED_CLASS);
        document.documentElement.classList.add(THEME_SWITCH_CLASS);
        clearTimeout(switchTimer);
        switchTimer = setTimeout(() => {
            document.documentElement.classList.remove(THEME_SWITCH_CLASS);
        }, 250);
    }

    if (typeof window !== "undefined") {
        window.addEventListener("load", () => {
            setTimeout(() => document.documentElement.classList.add(THEME_SETTLED_CLASS), 1200);
        }, { once: true });
    }

    function hexToRgb(hex) {
        if (!hex) return { r: 16, g: 24, b: 20 };
        const rgbaMatch = String(hex).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
        if (rgbaMatch) {
            return {
                r: parseInt(rgbaMatch[1], 10),
                g: parseInt(rgbaMatch[2], 10),
                b: parseInt(rgbaMatch[3], 10)
            };
        }
        let c = String(hex).replace('#', '').trim();
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        const num = parseInt(c, 16);
        if (isNaN(num) || c.length !== 6) return { r: 16, g: 24, b: 20 };
        return {
            r: (num >> 16) & 255,
            g: (num >> 8) & 255,
            b: num & 255
        };
    }

    function luminance(hex) {
        const { r, g, b } = hexToRgb(hex);
        const a = [r, g, b].map(v => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    }

    function contrastRatio(hex1, hex2) {
        const l1 = luminance(hex1);
        const l2 = luminance(hex2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function adjustBrightness(color, factor) {
        const rgb = hexToRgb(color);
        const r = Math.min(255, Math.max(0, Math.round(rgb.r * factor)));
        const g = Math.min(255, Math.max(0, Math.round(rgb.g * factor)));
        const b = Math.min(255, Math.max(0, Math.round(rgb.b * factor)));
        const alphaMatch = String(color || '').match(/rgba\(\d+,\s*\d+,\s*\d+,\s*([\d.]+)\)/i);
        if (alphaMatch) {
            return `rgba(${r}, ${g}, ${b}, ${alphaMatch[1]})`;
        }
        return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
    }

    function sanitizeColor(color) {
        if (typeof color !== "string") return "";
        const trimmed = color.trim();
        if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) return trimmed;
        if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/.test(trimmed)) return trimmed;
        return "";
    }

    function sanitizeFontFamily(name) {
        if (typeof name !== "string") return "";
        return name.replace(/[^a-zA-Z0-9_ -]/g, "").trim().slice(0, 80);
    }

    function sanitizeFontDataUri(uri) {
        if (typeof uri !== "string") return "";
        const trimmed = uri.trim();
        if (/^data:(font\/[a-z0-9.+-]+|application\/(?:font-[a-z0-9.+-]+|x-font-[a-z0-9.+-]+|vnd\.ms-fontobject|octet-stream));base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
            return trimmed.replace(/["'()\\]/g, "");
        }
        return "";
    }

    function sanitizeWallpaperUri(uri) {
        if (typeof uri !== "string") return "";
        const trimmed = uri.trim();
        if (!trimmed || trimmed.startsWith("__idb__:")) return "";
        if (/^https?:\/\/[^\s"'()<>\\]+$/i.test(trimmed)) return trimmed;
        if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
            return trimmed.replace(/["'()\\]/g, "");
        }
        return "";
    }

    function readStudioAssetFromIdb(key) {
        return new Promise((resolve) => {
            try {
                if (typeof indexedDB === "undefined") return resolve(null);
                const req = indexedDB.open("et_studio_assets", 1);
                req.onupgradeneeded = () => {
                    if (!req.result.objectStoreNames.contains("assets")) {
                        req.result.createObjectStore("assets");
                    }
                };
                req.onsuccess = () => {
                    try {
                        const tx = req.result.transaction("assets", "readonly");
                        const getReq = tx.objectStore("assets").get(key);
                        getReq.onsuccess = () => resolve(getReq.result || null);
                        getReq.onerror = () => resolve(null);
                    } catch { resolve(null); }
                };
                req.onerror = () => resolve(null);
            } catch { resolve(null); }
        });
    }

    function updateThemeCursor(primaryColor, accentColor, isLightMode) {
        if (typeof window === "undefined" || !document || !document.documentElement) return;
        if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return;
        try {
            const safePrimary = sanitizeColor(primaryColor) || (isLightMode ? "#0284C7" : "#10B981");
            const safeAccent = sanitizeColor(accentColor) || (isLightMode ? "#4F46E5" : "#34D399");
            const p = encodeURIComponent(safePrimary);
            const a = encodeURIComponent(safeAccent);
            const strokeColor = encodeURIComponent(isLightMode ? "#0F172A" : "#FFFFFF");
            const dotFill = encodeURIComponent("#FFFFFF");

            const defCursor = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28' fill='none'><path d='M4 3L20 11L12 14L9 22L4 3Z' fill='${p}' stroke='${strokeColor}' stroke-width='1.5' stroke-linejoin='round'/><circle cx='4' cy='3' r='1.5' fill='${dotFill}'/></svg>`;
            const ptrCursor = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28' fill='none'><path d='M4 3L18 10L11 13L8 20L4 3Z' fill='${p}' stroke='${strokeColor}' stroke-width='1.5' stroke-linejoin='round'/><circle cx='11' cy='13' r='2' fill='${dotFill}'/></svg>`;
            const txtCursor = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28' fill='none'><g stroke='${p}' stroke-width='2.2' stroke-linecap='round'><line x1='14' y1='4' x2='14' y2='24'/><line x1='9' y1='4' x2='19' y2='4'/><line x1='9' y1='24' x2='19' y2='24'/></g></svg>`;
            const clkCursor = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28' fill='none'><path d='M4 3L18 10L11 13L8 20L4 3Z' fill='${a}' stroke='${strokeColor}' stroke-width='1.6' stroke-linejoin='round'/><circle cx='11' cy='13' r='2.5' fill='${dotFill}'/></svg>`;

            const root = document.documentElement;
            root.style.setProperty("--cursor-default", `url("data:image/svg+xml,${defCursor}") 4 3, auto`);
            root.style.setProperty("--cursor-pointer", `url("data:image/svg+xml,${ptrCursor}") 4 3, pointer`);
            root.style.setProperty("--cursor-text", `url("data:image/svg+xml,${txtCursor}") 14 14, text`);
            root.style.setProperty("--cursor-clicked", `url("data:image/svg+xml,${clkCursor}") 4 3, pointer`);
        } catch {}
    }

    const FONT_PRESETS = {
        grotesk: '"Hanken Grotesk", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fraunces: '"Fraunces", Georgia, "Times New Roman", serif',
        mono: '"IBM Plex Mono", "JetBrains Mono", Consolas, monospace',
        system: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    };

    function applyFontToken(root, familyCss) {
        root.style.setProperty('--font-sans', familyCss);
        root.style.setProperty('--font-body', familyCss);
        root.style.setProperty('--font-main', familyCss);
        root.style.setProperty('--font-display', familyCss);
    }

    function restoreStoredAppearance() {
        try {
            const root = document.documentElement;
            const isLight = root.getAttribute('data-theme') === 'light' || document.body?.getAttribute('data-theme') === 'light';
            const customAppliedFlag = localStorage.getItem('app_custom_applied');

            // 1. Unified Palette Retrieval
            const rawPal = localStorage.getItem('app_custom_palette') || localStorage.getItem('et_appearance_palette');
            const savedBg = localStorage.getItem('app_bg_asset') || localStorage.getItem('et_appearance_bg');
            const customActive = customAppliedFlag === 'true' || (customAppliedFlag !== 'false' && Boolean(rawPal || savedBg));

            let pal = null;
            if (rawPal) {
                try { pal = JSON.parse(rawPal); } catch { pal = null; }
            }

            const inlineColorVars = [
                '--primary', '--primary-rgb', '--primary-gradient', '--primary-glow',
                '--border-accent', '--shadow-glow', '--shadow-premium',
                '--accent', '--accent-rgb', '--accent-glow', '--accent-text', '--accent-gradient',
                '--highlight', '--highlight-rgb', '--highlight-glow', '--highlight-gradient',
                '--text-main', '--text-muted', '--card-bg', '--card-bg-hover',
                '--bg-dark', '--input-bg', '--border', '--border-subtle', '--on-primary',
                '--metric-inflow', '--metric-outflow', '--metric-savings', '--metric-netflow', '--metric-subs',
                '--metric-inflow-rgb', '--metric-inflow-glow',
                '--metric-outflow-rgb', '--metric-outflow-glow',
                '--metric-savings-rgb', '--metric-savings-glow',
                '--metric-netflow-rgb', '--metric-netflow-glow',
                '--metric-subs-rgb', '--metric-subs-glow', '--metric-subs-text',
                '--danger', '--danger-rgb', '--danger-glow', '--danger-gradient',
                '--warning', '--warning-rgb', '--warning-glow', '--warning-gradient',
                '--success', '--success-rgb', '--success-glow', '--success-gradient',
                '--fill-subtle', '--fill-medium', '--fill-strong', '--fill-active', '--inset-bg', '--line-soft', '--on-success', '--on-warning', '--on-danger',
                '--cursor-default', '--cursor-pointer', '--cursor-text', '--cursor-clicked',
                '--palette-1', '--palette-1-rgb', '--palette-1-glow',
                '--palette-2', '--palette-2-rgb', '--palette-2-glow',
                '--palette-3', '--palette-3-rgb', '--palette-3-glow',
                '--palette-4', '--palette-4-rgb', '--palette-4-glow',
                '--palette-5', '--palette-5-rgb', '--palette-5-glow',
                '--palette-6', '--palette-6-rgb', '--palette-6-glow',
                '--palette-7', '--palette-7-rgb', '--palette-7-glow',
                '--palette-8', '--palette-8-rgb', '--palette-8-glow'
            ];

            const validPalPrimary = sanitizeColor(pal?.primary);
            const isDefault = !customActive || !validPalPrimary || (
                (pal.presetId === 'default' || !pal.presetId) &&
                validPalPrimary.toLowerCase() === '#c79a3e' &&
                String(pal.accent || '#a23e32').toLowerCase() === '#a23e32' &&
                String(pal.highlight || '#4c7a78').toLowerCase() === '#4c7a78' &&
                (!pal.cardSurface || String(pal.cardSurface).toLowerCase() === '#171a14' || String(pal.cardSurface).toLowerCase().includes('23, 26, 20')) &&
                (!pal.surface || String(pal.surface).toLowerCase() === '#10120e' || String(pal.surface).toLowerCase() === '#171a14')
            );

            if (isDefault) {
                inlineColorVars.forEach(v => root.style.removeProperty(v));
                updateThemeCursor(isLight ? '#0284C7' : '#10B981', isLight ? '#4F46E5' : '#34D399', isLight);
            } else {
                const primaryColor = validPalPrimary;
                const accentColor = sanitizeColor(pal.accent) || (isLight ? '#E11D48' : '#EC4899');
                const highlightColor = sanitizeColor(pal.highlight) || (isLight ? '#0284C7' : '#A855F7');
                const rgb = hexToRgb(primaryColor);
                const end = sanitizeColor(pal.primaryGradientEnd) || adjustBrightness(primaryColor, isLight ? 0.88 : 0.82);
                const onPrimary = contrastRatio('#FFFFFF', primaryColor) >= contrastRatio('#0F172A', primaryColor) ? '#FFFFFF' : '#0F172A';

                root.style.setProperty('--primary', primaryColor);
                root.style.setProperty('--primary-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
                root.style.setProperty('--primary-gradient', `linear-gradient(135deg, ${primaryColor} 0%, ${end} 100%)`);
                root.style.setProperty('--primary-glow', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLight ? 0.20 : 0.28})`);
                root.style.setProperty('--border-accent', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLight ? 0.45 : 0.50})`);
                root.style.setProperty('--shadow-glow', `0 12px 35px -8px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLight ? 0.22 : 0.32})`);
                root.style.setProperty('--shadow-premium', isLight
                    ? `0 20px 45px -12px rgba(15, 23, 42, 0.10), 0 0 20px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`
                    : `0 20px 40px -15px rgba(0, 0, 0, 0.5), 0 0 18px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`);

                const accRgb = hexToRgb(accentColor);
                root.style.setProperty('--accent', accentColor);
                root.style.setProperty('--accent-rgb', `${accRgb.r}, ${accRgb.g}, ${accRgb.b}`);
                root.style.setProperty('--accent-glow', `rgba(${accRgb.r}, ${accRgb.g}, ${accRgb.b}, 0.25)`);
                root.style.setProperty('--accent-text', accentColor);
                root.style.setProperty('--accent-gradient', `linear-gradient(135deg, ${accentColor} 0%, ${adjustBrightness(accentColor, 0.82)} 100%)`);

                const hlRgb = hexToRgb(highlightColor);
                root.style.setProperty('--highlight', highlightColor);
                root.style.setProperty('--highlight-rgb', `${hlRgb.r}, ${hlRgb.g}, ${hlRgb.b}`);
                root.style.setProperty('--highlight-glow', `rgba(${hlRgb.r}, ${hlRgb.g}, ${hlRgb.b}, 0.22)`);
                root.style.setProperty('--highlight-gradient', `linear-gradient(135deg, ${highlightColor} 0%, ${adjustBrightness(highlightColor, 0.82)} 100%)`);

                if (isLight) {
                    root.style.setProperty('--text-main', '#0F172A');
                    root.style.setProperty('--text-muted', '#475569');
                    root.style.setProperty('--card-bg', '#FFFFFF');
                    root.style.setProperty('--card-bg-hover', '#F8FAFC');
                    root.style.setProperty('--bg-dark', '#eef1f6');
                    root.style.setProperty('--input-bg', '#FFFFFF');
                    root.style.setProperty('--border', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.22)`);
                    root.style.setProperty('--border-subtle', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.12)`);
                    root.style.setProperty('--on-primary', onPrimary);
                } else {
                    root.style.setProperty('--text-main', '#ECE7D8');
                    root.style.setProperty('--text-muted', '#A8A395');
                    const sanitizedCardSurf = sanitizeColor(pal.cardSurface);
                    const cSurf = (sanitizedCardSurf && !sanitizedCardSurf.toLowerCase().startsWith('#c7') && !sanitizedCardSurf.toLowerCase().startsWith('#d4') && sanitizedCardSurf.toLowerCase() !== '#ffffff')
                        ? sanitizedCardSurf
                        : '#171A14';
                    root.style.setProperty('--card-bg', cSurf);
                    root.style.setProperty('--card-bg-hover', adjustBrightness(cSurf, 1.15));
                    root.style.setProperty('--bg-dark', sanitizeColor(pal.surface) || '#10120E');
                    root.style.setProperty('--input-bg', 'rgba(10, 14, 23, 0.60)');
                    root.style.setProperty('--border', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.25)`);
                    root.style.setProperty('--border-subtle', `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.10)`);
                    root.style.setProperty('--on-primary', onPrimary);
                }

                root.style.setProperty('--metric-inflow', isLight ? '#059669' : '#10B981');
                root.style.setProperty('--metric-inflow-rgb', isLight ? '5, 150, 105' : '16, 185, 129');
                root.style.setProperty('--metric-inflow-glow', isLight ? 'rgba(5, 150, 105, 0.15)' : 'rgba(16, 185, 129, 0.20)');
                root.style.setProperty('--metric-outflow', isLight ? '#DC2626' : '#EF4444');
                root.style.setProperty('--metric-outflow-rgb', isLight ? '220, 38, 38' : '239, 68, 68');
                root.style.setProperty('--metric-outflow-glow', isLight ? 'rgba(220, 38, 38, 0.15)' : 'rgba(239, 68, 68, 0.20)');
                root.style.setProperty('--metric-savings', isLight ? '#D97706' : '#F59E0B');
                root.style.setProperty('--metric-savings-rgb', isLight ? '217, 119, 6' : '245, 158, 11');
                root.style.setProperty('--metric-savings-glow', isLight ? 'rgba(217, 119, 6, 0.15)' : 'rgba(245, 158, 11, 0.20)');
                const netColor = isLight ? '#2563EB' : '#3B82F6';
                const netRgb = isLight ? '37, 99, 235' : '59, 130, 246';
                const subColor = isLight ? '#7C3AED' : '#8B5CF6';
                const subRgb = isLight ? '124, 58, 237' : '139, 92, 246';
                root.style.setProperty('--metric-netflow', netColor);
                root.style.setProperty('--metric-netflow-rgb', netRgb);
                root.style.setProperty('--metric-netflow-glow', isLight ? 'rgba(37, 99, 235, 0.15)' : 'rgba(59, 130, 246, 0.20)');
                root.style.setProperty('--metric-subs', subColor);
                root.style.setProperty('--metric-subs-rgb', subRgb);
                root.style.setProperty('--metric-subs-glow', isLight ? 'rgba(124, 58, 237, 0.15)' : 'rgba(139, 92, 246, 0.20)');
                root.style.setProperty('--metric-subs-text', subColor);

                root.style.setProperty('--success', isLight ? '#059669' : '#10B981');
                root.style.setProperty('--success-rgb', isLight ? '5, 150, 105' : '16, 185, 129');
                root.style.setProperty('--warning', isLight ? '#D97706' : '#F59E0B');
                root.style.setProperty('--warning-rgb', isLight ? '217, 119, 6' : '245, 158, 11');
                root.style.setProperty('--danger', isLight ? '#DC2626' : '#EF4444');
                root.style.setProperty('--danger-rgb', isLight ? '220, 38, 38' : '239, 68, 68');

                if (Array.isArray(pal.paletteColors) && pal.paletteColors.length > 0) {
                    pal.paletteColors.slice(0, 8).forEach((col, i) => {
                        const validCol = sanitizeColor(col);
                        if (!validCol) return;
                        root.style.setProperty(`--palette-${i + 1}`, validCol);
                        const cRgb = hexToRgb(validCol);
                        root.style.setProperty(`--palette-${i + 1}-rgb`, `${cRgb.r}, ${cRgb.g}, ${cRgb.b}`);
                        root.style.setProperty(`--palette-${i + 1}-glow`, `rgba(${cRgb.r}, ${cRgb.g}, ${cRgb.b}, 0.20)`);
                    });
                }

                updateThemeCursor(primaryColor, accentColor, isLight);
            }

            // 2. Typography
            const fontChoice = localStorage.getItem('app_font_choice') || localStorage.getItem('et_appearance_font') || 'grotesk';
            const customFamily = sanitizeFontFamily(localStorage.getItem('app_custom_font_family') || localStorage.getItem('et_appearance_custom_font_family'));
            const rawCustomData = localStorage.getItem('app_custom_font_data') || localStorage.getItem('et_appearance_custom_font_data');
            const customData = sanitizeFontDataUri(rawCustomData);
            if (fontChoice === 'custom' && customFamily) {
                const loadFontFromData = (dataUri) => {
                    const safeUri = sanitizeFontDataUri(dataUri);
                    if (!safeUri) return;
                    try {
                        const fontFace = new FontFace(customFamily, `url("${safeUri}")`);
                        fontFace.load().then(loaded => {
                            document.fonts.add(loaded);
                            applyFontToken(root, `"${customFamily}", ${FONT_PRESETS.grotesk}`);
                        }).catch(() => {});
                    } catch {}
                };
                if (customData) {
                    loadFontFromData(customData);
                } else if (rawCustomData === '__idb__:customFont') {
                    readStudioAssetFromIdb('customFont').then((storedData) => {
                        if (storedData) loadFontFromData(storedData);
                    });
                } else {
                    applyFontToken(root, `"${customFamily}", ${FONT_PRESETS.grotesk}`);
                }
            } else if (FONT_PRESETS[fontChoice]) {
                applyFontToken(root, FONT_PRESETS[fontChoice]);
            }

            // 3. Atmosphere / Wallpaper
            let wpType = 'preset';
            let rawWpUri = '';
            let wpUri = '';
            let opacity = 0.35;
            let blur = 0;

            if (savedBg) {
                try {
                    const parsedBg = JSON.parse(savedBg);
                    if (parsedBg.type) wpType = parsedBg.type;
                    if (parsedBg.uri) {
                        rawWpUri = String(parsedBg.uri);
                        wpUri = sanitizeWallpaperUri(rawWpUri);
                    }
                    if (typeof parsedBg.overlayOpacity === 'number') opacity = parsedBg.overlayOpacity;
                    if (typeof parsedBg.blurIntensity === 'number') blur = parsedBg.blurIntensity;
                } catch {}
            } else {
                wpType = localStorage.getItem('et_appearance_wallpaper_type') || 'preset';
                rawWpUri = localStorage.getItem('et_appearance_wallpaper_uri') || '';
                wpUri = sanitizeWallpaperUri(rawWpUri);
                opacity = parseFloat(localStorage.getItem('et_appearance_overlay_opacity') || '0.35');
                blur = parseInt(localStorage.getItem('et_appearance_blur_intensity') || '0', 10);
            }

            const applyBg = (resolvedUri) => {
                const bgs = document.querySelectorAll('.hero-bg, .auth-hero-bg');
                const safeUri = sanitizeWallpaperUri(resolvedUri || wpUri);
                const hasCustom = Boolean(customActive && safeUri && wpType === 'custom');
                const safeBlur = Number.isFinite(blur) ? Math.min(24, Math.max(0, blur)) : 0;
                const safeOpacity = Number.isFinite(opacity) ? Math.min(0.9, Math.max(0, opacity)) : 0.35;
                const tint = isLight ? '255, 255, 255' : '0, 0, 0';
                const bgRule = hasCustom
                    ? `linear-gradient(rgba(${tint}, ${safeOpacity}), rgba(${tint}, ${safeOpacity})), url("${safeUri}")`
                    : '';

                if (hasCustom) {
                    root.classList.add('has-custom-wallpaper');
                    document.body?.classList.add('has-custom-wallpaper');
                    root.style.setProperty('--custom-wallpaper-bg', bgRule);
                    root.style.setProperty('--card-bg', isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(23, 26, 20, 0.82)');
                    root.style.setProperty('--card-bg-hover', isLight ? 'rgba(255, 255, 255, 0.90)' : 'rgba(32, 36, 28, 0.90)');
                } else {
                    root.classList.remove('has-custom-wallpaper');
                    document.body?.classList.remove('has-custom-wallpaper');
                    root.style.removeProperty('--custom-wallpaper-bg');
                    if (!isDefault) {
                        if (isLight) {
                            root.style.setProperty('--card-bg', '#FFFFFF');
                            root.style.setProperty('--card-bg-hover', '#F8FAFC');
                        } else {
                            const sanitizedCardSurf = sanitizeColor(pal && pal.cardSurface);
                            const cSurf = (sanitizedCardSurf && !sanitizedCardSurf.toLowerCase().startsWith('#c7') && !sanitizedCardSurf.toLowerCase().startsWith('#d4') && sanitizedCardSurf.toLowerCase() !== '#ffffff')
                                ? sanitizedCardSurf : '#171A14';
                            root.style.setProperty('--card-bg', cSurf);
                            root.style.setProperty('--card-bg-hover', adjustBrightness(cSurf, 1.15));
                        }
                    } else {
                        root.style.removeProperty('--card-bg');
                        root.style.removeProperty('--card-bg-hover');
                    }
                }
                bgs.forEach(heroBg => {
                    if (wpType === 'none' && customActive) {
                        heroBg.style.setProperty('background-image', 'none', 'important');
                        heroBg.style.filter = 'none';
                    } else if (hasCustom) {
                        heroBg.style.setProperty('background-image', bgRule, 'important');
                        heroBg.style.setProperty('background-size', 'cover', 'important');
                        heroBg.style.setProperty('background-position', 'center', 'important');
                        heroBg.style.setProperty('background-repeat', 'no-repeat', 'important');
                        heroBg.style.setProperty('opacity', '1', 'important');
                        heroBg.style.filter = safeBlur > 0 ? `blur(${safeBlur}px)` : 'none';
                    } else {
                        heroBg.style.backgroundImage = '';
                        heroBg.style.opacity = '';
                        heroBg.style.filter = 'none';
                    }
                });
            };

            const triggerApplyBg = () => {
                if (customActive && wpType === 'custom' && !wpUri && rawWpUri === '__idb__:wallpaper') {
                    readStudioAssetFromIdb('wallpaper').then((stored) => {
                        applyBg(stored || '');
                    });
                } else {
                    applyBg(wpUri);
                }
            };

            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', triggerApplyBg, { once: true });
            } else {
                triggerApplyBg();
            }
        } catch {}
    }

    // Apply appearance immediately
    restoreStoredAppearance();

    if (typeof window !== "undefined") {
        window.beginThemeSwitch = beginThemeSwitch;
        window.restoreStoredAppearance = restoreStoredAppearance;
        window.updateThemeCursor = updateThemeCursor;
    }

    if (typeof document !== "undefined") {
        // Capture phase runs before the existing theme button listener in api.js.
        document.addEventListener("click", (event) => {
            const target = event.target instanceof Element ? event.target : null;
            const toggle = target?.closest("#themeToggle, .theme-toggle-btn");
            if (toggle) {
                beginThemeSwitch();
                if (!window.__etWebStudioHandlesTheme) {
                    setTimeout(restoreStoredAppearance, 10);
                }
            }
        }, true);

        // Programmatic theme changes also get the same guard.
        document.addEventListener("themechange", () => {
            beginThemeSwitch();
            if (!window.__etWebStudioHandlesTheme) {
                restoreStoredAppearance();
            }
        });

        // Re-apply on custom appearancechange events
        document.addEventListener("appearancechange", () => {
            if (!window.__etWebStudioHandlesTheme) {
                restoreStoredAppearance();
            }
        });

        if (typeof MutationObserver !== "undefined") {
            new MutationObserver((mutations) => {
                for (const m of mutations) {
                    if (m.type === "attributes" && m.attributeName === "data-theme") {
                        const nextTheme = document.documentElement.getAttribute("data-theme");
                        if (nextTheme && document.body && document.body.getAttribute("data-theme") !== nextTheme) {
                            document.body.setAttribute("data-theme", nextTheme);
                        }
                        if (m.oldValue && nextTheme && m.oldValue !== nextTheme) {
                            beginThemeSwitch();
                            if (!window.__etWebStudioHandlesTheme) {
                                restoreStoredAppearance();
                            }
                        }
                        break;
                    }
                }
            }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"], attributeOldValue: true });
        }

        window.addEventListener("storage", (e) => {
            if (e.key === 'app_custom_palette' || e.key === 'et_appearance_palette' ||
                e.key === 'app_bg_asset' || e.key === 'et_appearance_bg' ||
                e.key === 'app_font_choice' || e.key === 'et_appearance_font' ||
                e.key === 'app_custom_applied') {
                restoreStoredAppearance();
            }
        });
    }
})();
