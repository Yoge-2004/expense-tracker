/**
 * @file PreferencesContext.tsx
 * @description React Context Provider managing UI preferences:
 * - Theme selection (dark / light) with system color scheme detection and persistence
 * - Stealth mode toggle for privacy in public spaces
 * - Currency preference (e.g. INR, USD, EUR)
 * - Dynamic Theming & Appearance Studio (Fonts, Background Assets & Auto-Extracted Palettes)
 * - Bidirectional Cross-Device Cloud Synchronization with Spring Boot backend
 *
 * Decoupled from AuthContext so UI cosmetic toggles do not trigger cascading
 * re-renders of authentication-dependent components.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AppState, useColorScheme } from 'react-native';
import * as Font from 'expo-font';
import { safeStorageGet, safeStorageSet, readSavedTheme, persistSavedTheme, apiRequest, getSession } from '../services/api';
import { Colors, ThemeColors, FontChoice, FontTokens, FontPresets, ensureColorContrast, buildCategoryPalette } from '../constants/theme';
import { ExtractedPalette, PRESET_BACKGROUNDS } from '../services/paletteExtractor';
import { buildBootTheme, writeBootTheme } from '../utils/bootTheme';
import { cloudUriToLocalWallpaper, wallpaperToCloudUri } from '../utils/wallpaperSync';

export interface BackgroundAssetConfig {
  type: 'preset' | 'custom' | 'none';
  presetId?: string;
  uri?: string;
  overlayOpacity: number; // 0.0 - 0.9
  blurIntensity?: number; // 0 - 20
}

export const DEFAULT_BG_ASSET: BackgroundAssetConfig = {
  type: 'preset',
  presetId: 'default',
  overlayOpacity: 0.35,
  blurIntensity: 0,
};

export interface PreferencesContextType {
  theme: 'dark' | 'light';
  appearanceLoaded: boolean;
  toggleTheme: () => Promise<void>;
  isStealthMode: boolean;
  toggleStealthMode: () => Promise<void>;
  currency: string;
  updateCurrency: (currency: string, userId?: string | null) => Promise<void>;
  setCurrencyState: (currency: string) => void;

  // Appearance & Studio properties
  fontChoice: FontChoice;
  setFontChoice: (font: FontChoice) => Promise<void>;
  customFontFamily: string | null;
  setCustomFont: (fontFamily: string, fontUri?: string) => Promise<void>;
  activeFonts: FontTokens;

  backgroundAsset: BackgroundAssetConfig;
  setBackgroundAsset: (config: BackgroundAssetConfig) => Promise<void>;

  customPalette: ExtractedPalette | null;
  setCustomPalette: (palette: ExtractedPalette | null) => Promise<void>;

  isCustomApplied: boolean;
  applyCustomTheme: () => Promise<void>;
  deactivateCustomTheme: () => Promise<void>;

  themeColors: ThemeColors;
  resetAppearance: () => Promise<void>;

  // Cloud sync
  syncAppearanceFromCloud: (explicitUserId?: string | null) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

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
export function PreferencesProvider({
  children,
  initialTheme,
  initialPalette,
  initialBgAsset,
  initialThemeColors,
  initialCustomApplied,
}: {
  children: React.ReactNode;
  initialTheme?: 'dark' | 'light';
  initialPalette?: ExtractedPalette | null;
  initialBgAsset?: BackgroundAssetConfig | null;
  initialThemeColors?: ThemeColors;
  initialCustomApplied?: boolean;
}) {
  const systemScheme = useColorScheme();
  const [theme, setTheme] = useState<'dark' | 'light'>(
    initialTheme ?? (systemScheme === 'light' ? 'light' : 'dark')
  );
  const [isStealthMode, setIsStealthMode] = useState(false);
  const [currency, setCurrency] = useState<string>('INR');
  const userToggledThemeRef = useRef(false);

  // Appearance Studio states — default to the Editorial Luxury pairing (Fraunces display + Hanken Grotesk UI).
  const [fontChoice, setFontChoiceState] = useState<FontChoice>('fraunces');
  const [customFontFamily, setCustomFontFamilyState] = useState<string | null>(null);
  const [backgroundAsset, setBackgroundAssetState] = useState<BackgroundAssetConfig>(
    initialBgAsset ?? DEFAULT_BG_ASSET
  );
  const [customPalette, setCustomPaletteState] = useState<ExtractedPalette | null>(
    initialPalette ?? null
  );
  const [isCustomApplied, setIsCustomApplied] = useState<boolean>(
    initialCustomApplied ?? false
  );
  const [appearanceLoaded, setAppearanceLoaded] = useState(
    Boolean(initialTheme || initialPalette || initialBgAsset)
  );

  useEffect(() => {
    if (initialTheme && !userToggledThemeRef.current && initialTheme !== theme) {
      setTheme(initialTheme);
    }
  }, [initialTheme, theme]);

  const latestAppearanceRef = useRef({
    fontChoice,
    customFontFamily,
    backgroundAsset,
    customPalette,
    theme,
  });
  useEffect(() => {
    latestAppearanceRef.current = {
      fontChoice,
      customFontFamily,
      backgroundAsset,
      customPalette,
      theme,
    };
  }, [fontChoice, customFontFamily, backgroundAsset, customPalette, theme]);
  const pushChainRef = useRef<Promise<void>>(Promise.resolve());
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pushWaitersRef = useRef<(() => void)[]>([]);
  const pushInFlightRef = useRef(false);
  const lastLocalEditAtRef = useRef(0);

  // Push appearance to cloud backend (non-blocking, coalesced & serialized)
  const pushAppearanceToCloud = useCallback(
    (overrides?: {
      font?: FontChoice;
      customFont?: string | null;
      bg?: BackgroundAssetConfig;
      palette?: ExtractedPalette | null;
      theme?: 'dark' | 'light';
    }) => {
      if (overrides) {
        if ('font' in overrides && overrides.font !== undefined) {
          latestAppearanceRef.current.fontChoice = overrides.font;
        }
        if ('customFont' in overrides) {
          latestAppearanceRef.current.customFontFamily = overrides.customFont ?? null;
        }
        if ('bg' in overrides && overrides.bg !== undefined) {
          latestAppearanceRef.current.backgroundAsset = overrides.bg;
        }
        if ('palette' in overrides) {
          latestAppearanceRef.current.customPalette = overrides.palette ?? null;
        }
        if ('theme' in overrides && overrides.theme !== undefined) {
          latestAppearanceRef.current.theme = overrides.theme;
        }
      }

      const executeTask = async () => {
        try {
          const session = await getSession();
          if (!session || !session.userId) return;

          const snap = latestAppearanceRef.current;
          const basePresetId = String(snap.backgroundAsset?.presetId || 'default')
            .replace(/_(light|dark)$/i, '') || 'default';
          const modeSuffix = snap.theme === 'light' ? 'light' : 'dark';
          const preset =
            PRESET_BACKGROUNDS.find((p) => p.id === basePresetId) ||
            PRESET_BACKGROUNDS[0];
          const activePal =
            snap.customPalette ?? (snap.theme === 'light' ? preset.lightPalette : preset.darkPalette);

          // A wallpaper picked in the app is a local file the website cannot load: send a compressed copy.
          // '' clears a previous cloud wallpaper (the server only overwrites non-null fields). If a custom
          // wallpaper cannot be prepared, leave the cloud's wallpaper fields alone rather than send a path.
          const isCustomWallpaper = snap.backgroundAsset?.type === 'custom' && !!snap.backgroundAsset.uri;
          const cloudWallpaperUri = isCustomWallpaper
            ? await wallpaperToCloudUri(snap.backgroundAsset?.uri)
            : '';
          const wallpaperUnsyncable = isCustomWallpaper && cloudWallpaperUri === null;

          const payload = {
            fontChoice: snap.fontChoice,
            // Send empty string when using a built-in preset so the server clears any previous custom font.
            customFontFamily: snap.fontChoice === 'custom' ? (snap.customFontFamily ?? '') : '',
            presetId: `${basePresetId}_${modeSuffix}`,
            primaryColor: activePal?.primary,
            primaryGradientEnd: activePal?.primaryGradientEnd,
            accentColor: activePal?.accent,
            highlightColor: activePal?.highlight,
            cardSurface: activePal?.card,
            surface: activePal?.surface,
            borderAccent: activePal?.borderAccent,
            wallpaperType: wallpaperUnsyncable ? undefined : snap.backgroundAsset?.type || 'preset',
            wallpaperUri: wallpaperUnsyncable ? undefined : cloudWallpaperUri,
            overlayOpacity: snap.backgroundAsset?.overlayOpacity ?? 0.35,
            blurIntensity: snap.backgroundAsset?.blurIntensity ?? 0,
          };

          await apiRequest(`/users/${session.userId}/appearance`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
        } catch (e) {
          console.warn('[PreferencesContext] Cloud appearance push skipped/failed:', e);
        }
      };

      lastLocalEditAtRef.current = Date.now();
      return new Promise<void>((resolve) => {
        pushWaitersRef.current.push(resolve);
        if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
        pushTimerRef.current = setTimeout(() => {
          pushTimerRef.current = null;
          pushInFlightRef.current = true;
          const waiters = pushWaitersRef.current.splice(0, pushWaitersRef.current.length);
          const next = pushChainRef.current.then(executeTask, executeTask).finally(() => {
            pushInFlightRef.current = false;
            waiters.forEach((done) => done());
          });
          pushChainRef.current = next;
        }, 120);
      });
    },
    []
  );

  // Pull appearance from cloud backend (skips stale overwrites while local edits are pending/recent)
  const syncAppearanceFromCloud = useCallback(
    async (explicitUserId?: string | null) => {
      try {
        if (pushTimerRef.current !== null || pushInFlightRef.current) return;
        const editStartedAt = lastLocalEditAtRef.current;
        if (editStartedAt > 0 && Date.now() - editStartedAt < 8_000) return;

        const uid = explicitUserId || (await getSession()).userId;
        if (!uid) return;

        interface CloudAppearancePayload {
          fontChoice?: string | null;
          customFontFamily?: string | null;
          customFontData?: string | null;
          presetId?: string | null;
          primaryColor?: string | null;
          primaryGradientEnd?: string | null;
          accentColor?: string | null;
          highlightColor?: string | null;
          cardSurface?: string | null;
          surface?: string | null;
          borderAccent?: string | null;
          wallpaperType?: string | null;
          wallpaperUri?: string | null;
          overlayOpacity?: number | null;
          blurIntensity?: number | null;
        }

        const remote = await apiRequest<CloudAppearancePayload>(`/users/${uid}/appearance`, { skipCache: true });
        if (!remote) return;
        // Abort applying this pull if the user edited appearance locally while the request was in flight.
        if (pushTimerRef.current !== null || pushInFlightRef.current || lastLocalEditAtRef.current !== editStartedAt) {
          return;
        }

        const nextFontChoice =
          remote.fontChoice &&
            ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(remote.fontChoice)
            ? (remote.fontChoice as FontChoice)
            : 'fraunces';

        if (
          remote.fontChoice &&
          ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(remote.fontChoice)
        ) {
          setFontChoiceState(nextFontChoice);
          safeStorageSet('app_font_choice', nextFontChoice).catch(() => { });
        }
        if (nextFontChoice === 'custom' && remote.customFontFamily) {
          setCustomFontFamilyState(remote.customFontFamily);
          safeStorageSet('app_custom_font_family', remote.customFontFamily).catch(() => { });
          if (remote.customFontData) {
            try {
              await Font.loadAsync({ [remote.customFontFamily]: remote.customFontData });
              safeStorageSet('app_custom_font_uri', remote.customFontData).catch(() => { });
            } catch (fontErr) {
              console.warn('[PreferencesContext] Remote custom font load skipped:', fontErr);
            }
          }
        } else {
          setCustomFontFamilyState(null);
          safeStorageSet('app_custom_font_family', '').catch(() => { });
          safeStorageSet('app_custom_font_uri', '').catch(() => { });
        }

        const presetMatch = remote.presetId
          ? String(remote.presetId).match(/^([a-z0-9-]+?)(?:_(light|dark))?$/i)
          : null;
        const remoteBasePreset = presetMatch?.[1] || 'default';
        const remoteMode: 'light' | 'dark' | null =
          presetMatch?.[2] === 'light' || presetMatch?.[2] === 'dark'
            ? (presetMatch[2].toLowerCase() as 'light' | 'dark')
            : (remote.surface === '#f3efe6' || remote.surface === '#FFFFFF' || remote.surface === 'light' ? 'light' : null);

        if (remoteMode) {
          setTheme((prev) => (prev === remoteMode ? prev : remoteMode));
          persistSavedTheme(remoteMode).catch(() => { });
        }

        const remoteIsDefaultPalette =
          remoteBasePreset === 'default' &&
          (!remote.primaryColor || ['#c79a3e', '#d4af37', '#e0b454', '#fafafa', '#111113', '#f5f4f0', '#181816', '#0f766e', '#36c2b0', '#1456d9', '#72a4ff', '#6d3b5e', '#daa5cb'].includes(String(remote.primaryColor).toLowerCase())) &&
          (!remote.accentColor || ['#a23e32', '#e74c3c', '#fb7185', '#a1a1aa', '#52525b', '#f0645c', '#c0392b', '#b45309', '#e59a4b', '#1456d9', '#72a4ff', '#8e6546', '#d2aa87'].includes(String(remote.accentColor).toLowerCase())) &&
          (!remote.highlightColor || ['#4c7a78', '#0ea5e9', '#38bdf8', '#d4d4d8', '#3f3f46', '#59b4aa', '#2a6f68', '#0e7490', '#5bc0de', '#0a7b52', '#34d399'].includes(String(remote.highlightColor).toLowerCase()));

        if (remote.primaryColor && !remoteIsDefaultPalette) {
          const fallbackColors = Colors[remoteMode ?? latestAppearanceRef.current.theme];
          const localPal = latestAppearanceRef.current.customPalette;
          const samePaletteColors =
            !!localPal &&
            localPal.primary.toLowerCase() === String(remote.primaryColor).toLowerCase() &&
            (!remote.accentColor || localPal.accent.toLowerCase() === String(remote.accentColor).toLowerCase()) &&
            (!remote.highlightColor || localPal.highlight.toLowerCase() === String(remote.highlightColor).toLowerCase());
          const pal: ExtractedPalette = {
            primary: remote.primaryColor,
            primaryGradientEnd: remote.primaryGradientEnd || remote.primaryColor,
            accent: remote.accentColor || fallbackColors.accent,
            highlight: remote.highlightColor || fallbackColors.highlight,
            card: remote.cardSurface || fallbackColors.card,
            surface: remote.surface || fallbackColors.surface,
            borderAccent: remote.borderAccent || fallbackColors.borderAccent,
            // Preserve locally extracted wallpaper swatches because the cloud schema does not persist paletteColors yet.
            ...(samePaletteColors && localPal?.paletteColors?.length ? { paletteColors: localPal.paletteColors } : {}),
          };
          setCustomPaletteState(pal);
          safeStorageSet('app_custom_palette', JSON.stringify(pal)).catch(() => { });
        } else if ('primaryColor' in remote && (!remote.primaryColor || remoteIsDefaultPalette)) {
          setCustomPaletteState(null);
          safeStorageSet('app_custom_palette', '').catch(() => { });
        }

        let appliedCustomWallpaper = false;
        const remoteType = (remote.wallpaperType as 'preset' | 'custom' | 'none') || 'preset';
        if (remote.wallpaperType) {
          // A cloud wallpaper arrives as a data URI or URL; a data URI is stored as a file so only a short
          // path is kept. One that cannot be used on this device (another device's file path, pushed by an
          // older version) is ignored and the local wallpaper stays.
          const localUri = remoteType === 'custom' ? await cloudUriToLocalWallpaper(remote.wallpaperUri) : undefined;
          if (remoteType !== 'custom' || localUri) {
            appliedCustomWallpaper = remoteType === 'custom' && !!localUri;
            const bg: BackgroundAssetConfig = {
              type: remoteType,
              presetId: remoteBasePreset,
              uri: localUri,
              overlayOpacity:
                typeof remote.overlayOpacity === 'number' ? remote.overlayOpacity : 0.35,
              blurIntensity:
                typeof remote.blurIntensity === 'number' ? remote.blurIntensity : 0,
            };
            setBackgroundAssetState(bg);
            safeStorageSet('app_bg_asset', JSON.stringify(bg)).catch(() => { });
          }
        }

        const hasNonDefaultAppearance =
          appliedCustomWallpaper ||
          remoteType === 'none' ||
          remoteBasePreset !== 'default' ||
          !remoteIsDefaultPalette ||
          (nextFontChoice !== 'fraunces' && nextFontChoice !== 'grotesk');

        if (hasNonDefaultAppearance) {
          setIsCustomApplied(true);
          safeStorageSet('app_custom_applied', 'true').catch(() => { });
        } else if (remoteType === 'preset' && remoteBasePreset === 'default' && remoteIsDefaultPalette && (nextFontChoice === 'fraunces' || nextFontChoice === 'grotesk')) {
          setIsCustomApplied(false);
          safeStorageSet('app_custom_applied', 'false').catch(() => { });
        }
      } catch (e) {
        console.warn('[PreferencesContext] Cloud appearance pull skipped/failed:', e);
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;

    // Hydrate saved currency, stealth, and appearance preferences
    Promise.all([
      readSavedTheme(),
      safeStorageGet('user_currency'),
      safeStorageGet('app_stealth_mode'),
      safeStorageGet('app_font_choice'),
      safeStorageGet('app_custom_font_family'),
      safeStorageGet('app_custom_font_uri'),
      safeStorageGet('app_bg_asset'),
      safeStorageGet('app_custom_palette'),
      safeStorageGet('app_custom_applied'),
    ])
      .then(async ([savedTheme, savedCurrency, savedStealth, savedFont, savedCustomFont, savedCustomFontUri, savedBg, savedPalette, savedCustomApplied]) => {
        if (!mounted) return;
        let customFontAvailable = false;
        if (savedCustomFont && savedCustomFontUri) {
          try {
            await Font.loadAsync({ [savedCustomFont]: savedCustomFontUri });
            customFontAvailable = true;
          } catch (e) {
            console.warn('[PreferencesContext] Saved custom font could not be restored:', e);
            safeStorageSet('app_custom_font_family', '').catch(() => { });
            safeStorageSet('app_custom_font_uri', '').catch(() => { });
          }
        }
        if (!mounted) return;
        if (!userToggledThemeRef.current && (savedTheme === 'light' || savedTheme === 'dark')) setTheme(savedTheme);
        if (savedStealth === 'true') {
          setIsStealthMode(true);
        }
        if (savedCurrency) {
          setCurrency(savedCurrency);
        }
        if (savedCustomFont && customFontAvailable) {
          setCustomFontFamilyState(savedCustomFont);
        }
        if (savedFont && ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(savedFont)) {
          setFontChoiceState(savedFont === 'custom' && !customFontAvailable ? 'fraunces' : savedFont as FontChoice);
        }
        let hydratedBg: BackgroundAssetConfig | null = null;
        if (savedBg) {
          try {
            const parsed = JSON.parse(savedBg);
            if (parsed && typeof parsed === 'object') {
              hydratedBg = parsed as BackgroundAssetConfig;
              setBackgroundAssetState(hydratedBg);
            }
          } catch {
            // Ignore parse errors
          }
        }
        let hydratedPalette: ExtractedPalette | null = null;
        if (savedPalette) {
          try {
            const parsed = JSON.parse(savedPalette);
            if (parsed && typeof parsed === 'object') {
              hydratedPalette = parsed as ExtractedPalette;
              setCustomPaletteState(hydratedPalette);
            }
          } catch {
            // Ignore parse errors
          }
        }
        const resolvedFont =
          savedFont && ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(savedFont)
            ? (savedFont === 'custom' && !customFontAvailable ? 'fraunces' : (savedFont as FontChoice))
            : 'fraunces';
        const hasHydratedCustomizations =
          hydratedBg?.type === 'custom' ||
          hydratedBg?.type === 'none' ||
          (!!hydratedBg?.presetId && hydratedBg.presetId !== 'default') ||
          !!hydratedPalette ||
          resolvedFont !== 'fraunces';
        if (savedCustomApplied === 'true' || (savedCustomApplied !== 'false' && hasHydratedCustomizations)) {
          setIsCustomApplied(true);
        } else if (savedCustomApplied === 'false') {
          setIsCustomApplied(false);
        }

        // Let the app render once local theme, colors and wallpaper are in place.
        setAppearanceLoaded(true);

        // Check if authenticated session can pull remote appearance
        getSession()
          .then((session) => {
            if (mounted && session?.userId) {
              syncAppearanceFromCloud(session.userId).catch(() => { });
            }
          })
          .catch(() => { });
      })
      .catch((e) => {
        console.warn('[PreferencesContext] Error hydrating preferences:', e);
        if (mounted) setAppearanceLoaded(true);
      });

    return () => {
      mounted = false;
    };
  }, [syncAppearanceFromCloud]);

  // Pull again when the app returns to the foreground (at most once every 10s), so a change made on the
  // website or another device shows up promptly without restarting the app.
  const lastCloudPullRef = useRef(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = Date.now();
      if (now - lastCloudPullRef.current < 10_000) return;
      lastCloudPullRef.current = now;
      getSession()
        .then((session) => {
          if (session?.userId) syncAppearanceFromCloud(session.userId).catch(() => { });
        })
        .catch(() => { });
    });
    return () => {
      subscription.remove();
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    };
  }, [syncAppearanceFromCloud]);

  // Keep the start-up snapshot current: the next launch reads it synchronously so even the first frame
  // (the loader) already wears this theme and wallpaper.
  useEffect(() => {
    writeBootTheme(
      buildBootTheme({ theme, customApplied: isCustomApplied, palette: customPalette, bg: backgroundAsset })
    );
  }, [theme, isCustomApplied, customPalette, backgroundAsset]);

  const isTogglingRef = useRef(false);
  const toggleTheme = useCallback(async (): Promise<void> => {
    if (isTogglingRef.current) return;
    isTogglingRef.current = true;
    userToggledThemeRef.current = true;

    const nextTheme: 'dark' | 'light' = latestAppearanceRef.current.theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    persistSavedTheme(nextTheme).catch((e) => {
      console.warn('[PreferencesContext] Failed to persist theme preference:', e);
    });
    void pushAppearanceToCloud({ theme: nextTheme });

    requestAnimationFrame(() => {
      isTogglingRef.current = false;
    });
  }, [pushAppearanceToCloud]);

  const toggleStealthMode = useCallback(async (): Promise<void> => {
    setIsStealthMode((prev) => {
      const next = !prev;
      safeStorageSet('app_stealth_mode', next ? 'true' : 'false').catch(() => { });
      return next;
    });
  }, []);

  const updateCurrency = useCallback(async (newCurrency: string, userId?: string | null): Promise<void> => {
    const code = newCurrency.trim().toUpperCase();
    if (!code) return;

    if (userId) {
      await apiRequest(`/users/${userId}/currency`, {
        method: 'PUT',
        body: JSON.stringify({ currency: code }),
      });
    }

    setCurrency(code);
    try {
      await safeStorageSet('user_currency', code);
    } catch (e) {
      console.warn('[PreferencesContext] Failed to persist currency code:', e);
    }
  }, []);

  const setCurrencyState = useCallback((code: string) => {
    setCurrency(code);
  }, []);

  const setFontChoice = useCallback(async (font: FontChoice) => {
    setFontChoiceState(font);
    try {
      await safeStorageSet('app_font_choice', font);
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save font choice:', e);
    }
    void pushAppearanceToCloud({ font });
  }, [pushAppearanceToCloud]);

  const setCustomFont = useCallback(async (fontFamily: string, fontUri?: string) => {
    setCustomFontFamilyState(fontFamily);
    setFontChoiceState('custom');
    try {
      await safeStorageSet('app_custom_font_family', fontFamily);
      await safeStorageSet('app_font_choice', 'custom');
      if (fontUri) await safeStorageSet('app_custom_font_uri', fontUri);
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save custom font:', e);
    }
    void pushAppearanceToCloud({ font: 'custom', customFont: fontFamily });
  }, [pushAppearanceToCloud]);

  const setBackgroundAsset = useCallback(async (config: BackgroundAssetConfig) => {
    lastLocalEditAtRef.current = Date.now();
    latestAppearanceRef.current.backgroundAsset = config;
    setBackgroundAssetState(config);
    try {
      await safeStorageSet('app_bg_asset', JSON.stringify(config));
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save background asset:', e);
    }
    void pushAppearanceToCloud({ bg: config });
  }, [pushAppearanceToCloud]);

  const setCustomPalette = useCallback(async (palette: ExtractedPalette | null) => {
    lastLocalEditAtRef.current = Date.now();
    latestAppearanceRef.current.customPalette = palette;
    setCustomPaletteState(palette);
    try {
      if (palette) {
        await safeStorageSet('app_custom_palette', JSON.stringify(palette));
      } else {
        await safeStorageSet('app_custom_palette', '');
      }
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save custom palette:', e);
    }
    void pushAppearanceToCloud({ palette });
  }, [pushAppearanceToCloud]);

  const applyCustomTheme = useCallback(async (): Promise<void> => {
    lastLocalEditAtRef.current = Date.now();
    setIsCustomApplied(true);
    try {
      await safeStorageSet('app_custom_applied', 'true');
    } catch (e) {
      console.warn('[PreferencesContext] Failed to persist custom applied state:', e);
    }
    void pushAppearanceToCloud();
  }, [pushAppearanceToCloud]);

  const deactivateCustomTheme = useCallback(async (): Promise<void> => {
    setIsCustomApplied(false);
    try {
      await safeStorageSet('app_custom_applied', 'false');
    } catch (e) {
      console.warn('[PreferencesContext] Failed to persist custom applied state:', e);
    }
  }, []);

  const resetAppearance = useCallback(async () => {
    lastLocalEditAtRef.current = Date.now();
    latestAppearanceRef.current.fontChoice = 'fraunces';
    latestAppearanceRef.current.customFontFamily = null;
    latestAppearanceRef.current.backgroundAsset = DEFAULT_BG_ASSET;
    latestAppearanceRef.current.customPalette = null;
    setIsCustomApplied(false);
    setFontChoiceState('fraunces');
    setCustomFontFamilyState(null);
    setBackgroundAssetState(DEFAULT_BG_ASSET);
    setCustomPaletteState(null);
    try {
      await safeStorageSet('app_custom_applied', 'false');
      await safeStorageSet('app_font_choice', 'fraunces');
      await safeStorageSet('app_custom_font_family', '');
      await safeStorageSet('app_custom_font_uri', '');
      await safeStorageSet('app_bg_asset', JSON.stringify(DEFAULT_BG_ASSET));
      await safeStorageSet('app_custom_palette', '');
    } catch (e) {
      console.warn('[PreferencesContext] Failed to reset appearance:', e);
    }
    void pushAppearanceToCloud({
      font: 'fraunces',
      customFont: null,
      bg: DEFAULT_BG_ASSET,
      palette: null,
    });
  }, [pushAppearanceToCloud]);

  const activeFonts = useMemo(
    () => (isCustomApplied ? resolveActiveFonts(fontChoice, customFontFamily) : FontPresets.fraunces),
    [isCustomApplied, fontChoice, customFontFamily]
  );

  const themeColors = useMemo(
    () => {
      if (!isCustomApplied) {
        return createThemeColors(theme, null, 'default');
      }
      return createThemeColors(theme, customPalette, backgroundAsset.presetId);
    },
    [isCustomApplied, theme, customPalette, backgroundAsset.presetId]
  );

  const value = useMemo(
    () => ({
      theme,
      appearanceLoaded,
      toggleTheme,
      isStealthMode,
      toggleStealthMode,
      currency,
      updateCurrency,
      setCurrencyState,
      fontChoice,
      setFontChoice,
      customFontFamily,
      setCustomFont,
      activeFonts,
      backgroundAsset,
      setBackgroundAsset,
      customPalette,
      setCustomPalette,
      isCustomApplied,
      applyCustomTheme,
      deactivateCustomTheme,
      themeColors,
      resetAppearance,
      syncAppearanceFromCloud,
    }),
    [
      theme,
      appearanceLoaded,
      toggleTheme,
      isStealthMode,
      toggleStealthMode,
      currency,
      updateCurrency,
      setCurrencyState,
      fontChoice,
      setFontChoice,
      customFontFamily,
      setCustomFont,
      activeFonts,
      backgroundAsset,
      setBackgroundAsset,
      customPalette,
      setCustomPalette,
      isCustomApplied,
      applyCustomTheme,
      deactivateCustomTheme,
      themeColors,
      resetAppearance,
      syncAppearanceFromCloud,
    ]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

/** Hook returning the active `PreferencesContext` value (throws if called outside `PreferencesProvider`). */
export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return context;
}

/** Hook returning the active `PreferencesContext` value or `null` when mounted outside a provider. */
export function useOptionalPreferences(): PreferencesContextType | null {
  const context = useContext(PreferencesContext);
  return context ?? null;
}

/** React hook implementing `optional active fonts` state and side effects. */
export function useOptionalActiveFonts(): FontTokens {
  const context = useContext(PreferencesContext);
  return context?.activeFonts || FontPresets.fraunces;
}
