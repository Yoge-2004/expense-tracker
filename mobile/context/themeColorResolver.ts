/**
 * @file themeColorResolver.ts
 * @description Pure theme-color derivation, HSL/RGB contrast math, memoized theme cache,
 * and active font resolution extracted from {@link ./PreferencesContext} (SRP).
 */
import { Colors, ThemeColors, FontChoice, FontTokens, FontPresets, ensureColorContrast, buildCategoryPalette } from '../constants/theme';
import { ExtractedPalette, PRESET_BACKGROUNDS } from '../services/paletteExtractor';

function withColorAlpha(color: string, alpha: number): string {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const rgb = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})`;
  return color;
}

function parseRgbChannels(color: string): [number, number, number] {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
  const rgb = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : [23, 26, 20];
}

function rgbColorDistance(a: string, b: string): number {
  const [r1, g1, b1] = parseRgbChannels(a);
  const [r2, g2, b2] = parseRgbChannels(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

function toHsl(color: string): { h: number; s: number; l: number } {
  const [r, g, b] = parseRgbChannels(color).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: (h + 360) % 360, s, l };
}

function fromHsl(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hn < 60) { r1 = c; g1 = x; }
  else if (hn < 120) { r1 = x; g1 = c; }
  else if (hn < 180) { g1 = c; b1 = x; }
  else if (hn < 240) { g1 = x; b1 = c; }
  else if (hn < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round((v + m) * 255))).toString(16).padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hueDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function normalizeToHex(color: string): string {
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
  const [r, g, b] = parseRgbChannels(color);
  return `#${[r, g, b].map((v) => clampVal(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}

function readableTextForSurfaces(...surfaces: string[]): string {
  const luminance = (color: string) => {
    const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
    const rgb = hex
      ? [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)]
      : (color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)?.slice(1, 4).map(Number) || [23, 26, 20]);
    const linear = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const contrast = (foreground: string, background: string) => {
    const a = luminance(foreground), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const minimumContrast = (foreground: string) => Math.min(...surfaces.map((surface) => contrast(foreground, surface)));
  const preferred = minimumContrast('#FFFFFF') >= minimumContrast('#0F172A') ? '#FFFFFF' : '#0F172A';
  // Mid-tone colours (violet, orange...) can leave both white and slate under WCAG AA (4.5:1); pure black is the
  // only option that still reads, so use it only when it actually improves on the preferred colour.
  if (minimumContrast(preferred) >= 4.5) return preferred;
  return minimumContrast('#000000') > minimumContrast(preferred) ? '#000000' : preferred;
}

const THEME_CACHE_LIMIT = 60;
const themeColorsCache = new Map<string, ThemeColors>();

/** Clears the memoized theme color palette cache after palette or wallpaper changes. */
export function clearThemeColorsCache(): void {
  themeColorsCache.clear();
}

function getThemeCacheKey(
  theme: 'dark' | 'light',
  customPalette: ExtractedPalette | null,
  presetId = 'default'
): string {
  if (!customPalette) {
    return `${theme}::preset::${presetId}`;
  }
  return `${theme}::custom::${customPalette.primary || ''}_${customPalette.primaryGradientEnd || ''}_${customPalette.accent || ''}_${customPalette.highlight || ''}_${customPalette.card || ''}_${customPalette.surface || ''}_${customPalette.borderAccent || ''}_${(customPalette.paletteColors || []).join(',')}`;
}

/** Computes the full semantic color token map for a given palette, light/dark mode, and optional wallpaper seed. */
export function createThemeColors(
  theme: 'dark' | 'light',
  customPalette: ExtractedPalette | null,
  presetId = 'default'
): ThemeColors {
  const cacheKey = getThemeCacheKey(theme, customPalette, presetId);
  const cached = themeColorsCache.get(cacheKey);
  if (cached) return cached;

  const baseColors = Colors[theme];
  // When no custom palette and default preset, strictly return the pristine default theme colors
  if (!customPalette && (!presetId || presetId === 'default')) {
    themeColorsCache.set(cacheKey, baseColors);
    return baseColors;
  }
  const preset = PRESET_BACKGROUNDS.find((item) => item.id === presetId) || PRESET_BACKGROUNDS[0];
  const activePalette = customPalette ?? (theme === 'light' ? preset.lightPalette : preset.darkPalette);
  if (!activePalette) {
    themeColorsCache.set(cacheKey, baseColors);
    return baseColors;
  }

  const isLight = theme === 'light';
  const colorLuminance = (color: string): number => {
    const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
    const rgb = hex
      ? [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)]
      : (color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)?.slice(1, 4).map(Number) || [23, 26, 20]);
    const linear = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };

  // Build a crisp, luminance-anchored elevation ladder from the active primary & secondary hues so
  // canvas -> card -> input well -> elevated sheet -> hero/stat cards never collapse into identical
  // tones, even on saturated, bright pastel, or near-monochrome wallpapers.
  const seedAccent = activePalette.primary || baseColors.primary;
  const secondarySeed = activePalette.accent || baseColors.accent;
  const primaryHsl = toHsl(seedAccent);
  const accentHsl = toHsl(secondarySeed);
  const isNeutral = primaryHsl.s < 0.14;
  const huesAreClose = hueDiff(primaryHsl.h, accentHsl.h) < 28;
  const secondaryHue = isNeutral
    ? (primaryHsl.h + 150) % 360
    : huesAreClose
      ? (primaryHsl.h + 42) % 360
      : accentHsl.h;

  const isExplicitHex = (value?: string): value is string => !!value && /^#[0-9a-f]{6}$/i.test(value.trim());
  const surfaceMatchesMode = (color: string) =>
    isLight ? colorLuminance(color) >= 0.48 : colorLuminance(color) < 0.40;

  let appSurface: string;
  let cardSurface: string;
  let elevatedSurface: string;
  let inputBg: string;
  let cardHover: string;
  let surfaceHover: string;
  let keyBg: string;
  let cardTotalBg: string;
  let cardCountBg: string;

  if (isLight) {
    const bgSat = isNeutral ? 0.05 : clampVal(primaryHsl.s * 0.30, 0.09, 0.24);
    const cardSat = isNeutral ? 0.04 : clampVal(primaryHsl.s * 0.22, 0.06, 0.18);
    appSurface = fromHsl(primaryHsl.h, bgSat, 0.858);
    const defaultCard = fromHsl(primaryHsl.h, cardSat, 0.968);
    const explicitCard =
      customPalette && isExplicitHex(activePalette.card) && surfaceMatchesMode(activePalette.card) && rgbColorDistance(appSurface, activePalette.card) >= 24
        ? normalizeToHex(activePalette.card)
        : null;
    cardSurface = explicitCard ?? defaultCard;
    const cardLightness = toHsl(cardSurface).l;
    const defaultElevated = fromHsl(
      primaryHsl.h,
      clampVal(cardSat * 0.75, 0.03, 0.14),
      clampVal(Math.max(0.982, cardLightness + 0.014), 0.96, 0.992)
    );
    const explicitSurface =
      customPalette &&
      isExplicitHex(activePalette.surface) &&
      surfaceMatchesMode(activePalette.surface) &&
      colorLuminance(activePalette.surface) >= colorLuminance(cardSurface) &&
      rgbColorDistance(cardSurface, activePalette.surface) >= 14
        ? normalizeToHex(activePalette.surface)
        : null;
    elevatedSurface = explicitSurface ?? defaultElevated;
    inputBg = fromHsl(primaryHsl.h, clampVal(bgSat + 0.03, 0.06, 0.26), 0.896);
    cardHover = fromHsl(primaryHsl.h, clampVal(bgSat + 0.04, 0.07, 0.28), 0.910);
    surfaceHover = fromHsl(primaryHsl.h, clampVal(bgSat + 0.04, 0.07, 0.28), 0.928);
    keyBg = cardSurface;
    cardTotalBg = fromHsl(primaryHsl.h, isNeutral ? 0.08 : clampVal(primaryHsl.s * 0.56, 0.18, 0.36), 0.842);
    cardCountBg = fromHsl(
      secondaryHue,
      isNeutral ? 0.20 : clampVal(Math.max(accentHsl.s, 0.36) * 0.56, 0.22, 0.38),
      0.898
    );
  } else {
    const bgSat = isNeutral ? 0.06 : clampVal(primaryHsl.s * 0.42, 0.16, 0.34);
    const cardSat = isNeutral ? 0.08 : clampVal(primaryHsl.s * 0.38, 0.16, 0.32);
    appSurface = fromHsl(primaryHsl.h, bgSat, 0.060);
    const defaultCard = fromHsl(primaryHsl.h, cardSat, 0.132);
    const explicitCard =
      customPalette && isExplicitHex(activePalette.card) && surfaceMatchesMode(activePalette.card) && rgbColorDistance(appSurface, activePalette.card) >= 24
        ? normalizeToHex(activePalette.card)
        : null;
    cardSurface = explicitCard ?? defaultCard;
    const cardLightness = toHsl(cardSurface).l;
    const defaultElevated = fromHsl(
      primaryHsl.h,
      clampVal(cardSat + 0.02, 0.08, 0.34),
      clampVal(Math.max(0.172, cardLightness + 0.042), 0.16, 0.34)
    );
    const explicitSurface =
      customPalette &&
      isExplicitHex(activePalette.surface) &&
      surfaceMatchesMode(activePalette.surface) &&
      colorLuminance(activePalette.surface) > colorLuminance(cardSurface) &&
      rgbColorDistance(cardSurface, activePalette.surface) >= 14
        ? normalizeToHex(activePalette.surface)
        : null;
    elevatedSurface = explicitSurface ?? defaultElevated;
    inputBg = fromHsl(primaryHsl.h, clampVal(bgSat + 0.04, 0.07, 0.32), 0.084);
    cardHover = fromHsl(primaryHsl.h, clampVal(cardSat + 0.05, 0.10, 0.36), 0.192);
    surfaceHover = fromHsl(primaryHsl.h, clampVal(cardSat + 0.06, 0.10, 0.38), 0.218);
    keyBg = fromHsl(primaryHsl.h, clampVal(cardSat + 0.03, 0.09, 0.34), 0.170);
    cardTotalBg = fromHsl(primaryHsl.h, isNeutral ? 0.10 : clampVal(primaryHsl.s * 0.62, 0.24, 0.44), 0.210);
    cardCountBg = fromHsl(
      secondaryHue,
      isNeutral ? 0.26 : clampVal(Math.max(accentHsl.s, 0.36) * 0.60, 0.24, 0.44),
      isNeutral ? 0.255 : 0.215
    );
  }
  if (rgbColorDistance(cardTotalBg, cardCountBg) < 20) {
    const countHsl = toHsl(cardCountBg);
    cardCountBg = fromHsl(
      (countHsl.h + 45) % 360,
      clampVal(Math.max(countHsl.s, 0.26), 0.26, 0.44),
      isLight ? 0.905 : 0.26
    );
  }

  // Ensure text readability stays crisp across canvas, cards, and featured hero surfaces.
  const primary = ensureColorContrast(
    ensureColorContrast(activePalette.primary || baseColors.primary, appSurface, 3.1),
    cardSurface,
    3.1
  );
  const accent = ensureColorContrast(
    ensureColorContrast(activePalette.accent || baseColors.accent, appSurface, 3.1),
    cardSurface,
    3.1
  );
  const highlight = ensureColorContrast(
    ensureColorContrast(activePalette.highlight || baseColors.highlight, appSurface, 3.1),
    cardSurface,
    3.1
  );
  // Semantic financial colors remain true to their financial meaning:
  // Inflows/Success = Green, Savings/Warning = Amber, Outflows/Danger = Rose/Red
  const success = ensureColorContrast(baseColors.success, cardSurface, 4.5);
  const warning = ensureColorContrast(baseColors.warning, cardSurface, 4.5);
  const danger = ensureColorContrast(baseColors.danger, cardSurface, 4.5);
  const onPrimary = readableTextForSurfaces(primary);
  const textColor = readableTextForSurfaces(appSurface, cardSurface, cardTotalBg);
  const mutedSeed = fromHsl(
    primaryHsl.h,
    isNeutral ? 0.04 : clampVal(primaryHsl.s * 0.20, 0.08, 0.16),
    isLight ? 0.34 : 0.72
  );
  const mutedText = ensureColorContrast(
    ensureColorContrast(mutedSeed, appSurface, 5.5),
    cardSurface,
    5.5
  );
  const primaryGradientEnd = ensureColorContrast(activePalette.primaryGradientEnd || baseColors.primaryGradientEnd, onPrimary);
  // Category/chart colours follow the user's theme colours plus fixed hues; the wallpaper's extracted swatches
  // (activePalette.paletteColors) are only a picker for the studio and must not recolour the app's data.
  const paletteColors = buildCategoryPalette([primary, accent, highlight, primaryGradientEnd], cardSurface);

  const computedColors: ThemeColors = {
    ...baseColors,
    primary,
    primaryGradientEnd,
    onPrimary,
    accent,
    highlight,
    paletteColors,
    success,
    warning,
    danger,
    gold: primary,
    oxblood: danger,
    teal: highlight,
    sage: success,
    text: textColor,
    ink: textColor,
    textMuted: mutedText,
    inkDim: mutedText,
    card: cardSurface,
    cardHover,
    surface: elevatedSurface,
    surfaceHover,
    bg: appSurface,
    inputBg,
    fillSubtle: withColorAlpha(primary, isLight ? 0.08 : 0.10),
    fillStrong: withColorAlpha(primary, isLight ? 0.17 : 0.22),
    keyBg,
    onSuccess: readableTextForSurfaces(success),
    onWarning: readableTextForSurfaces(warning),
    onDanger: readableTextForSurfaces(danger),
    onAccent: readableTextForSurfaces(accent),
    onHighlight: readableTextForSurfaces(highlight),
    border: withColorAlpha(primary, isLight ? 0.16 : 0.20),
    borderAccent: activePalette.borderAccent || withColorAlpha(primary, isLight ? 0.34 : 0.42),
    inputBorder: isLight ? withColorAlpha(primary, 0.20) : 'rgba(236, 231, 216, 0.10)',
    trackBg: withColorAlpha(primary, isLight ? 0.14 : 0.18),
    scrollTrack: withColorAlpha(appSurface, isLight ? 0.20 : 0.35),
    scrollThumb: withColorAlpha(primary, isLight ? 0.32 : 0.42),
    cardTotalBg,
    cardTotalBorder: withColorAlpha(primary, isLight ? 0.28 : 0.36),
    cardCountBg,
    cardCountBorder: withColorAlpha(isNeutral ? primary : accent, isLight ? 0.26 : 0.34),
  };

  if (themeColorsCache.size >= THEME_CACHE_LIMIT) {
    const firstKey = themeColorsCache.keys().next().value;
    if (firstKey) themeColorsCache.delete(firstKey);
  }
  themeColorsCache.set(cacheKey, computedColors);
  return computedColors;
}

// Pre-warm default and preset theme color schemes for instant 0ms toggle performance
for (const p of PRESET_BACKGROUNDS) {
  createThemeColors('dark', null, p.id);
  createThemeColors('light', null, p.id);
}

/** Resolves the effective display, heading, body, and mono font families for the selected typography preset. */
export function resolveActiveFonts(
  fontChoice: FontChoice,
  customFontFamily?: string | null
): FontTokens {
  if (fontChoice === 'custom') {
    if (customFontFamily && customFontFamily.trim()) {
      return {
        display: customFontFamily,
        displaySemiBold: customFontFamily,
        body: customFontFamily,
        bodyMedium: customFontFamily,
        bodySemiBold: customFontFamily,
        bodyBold: customFontFamily,
        mono: 'IBMPlexMono_400Regular',
        monoMedium: 'IBMPlexMono_500Medium',
        monoSemiBold: 'IBMPlexMono_600SemiBold',
      };
    }
    return FontPresets.grotesk;
  }
  return FontPresets[fontChoice] || FontPresets.grotesk;
}

/** Context provider persisting theme, currency, wallpaper, typography, and motion preferences across launches. */
