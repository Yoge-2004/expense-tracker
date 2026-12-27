/**
 * @file themeColorResolver.ts
 * @description Memoized theme token resolver and active font resolution extracted from
 * {@link ./PreferencesContext} (SRP).
 */
import {
  Colors,
  ThemeColors,
  FontChoice,
  FontTokens,
  FontPresets,
  ensureColorContrast,
  buildCategoryPalette,
} from '../../constants/theme';
import { ExtractedPalette, PRESET_BACKGROUNDS } from '../../services/palette/paletteExtractor';
import { clampVal, fromHsl, readableTextForSurfaces, withColorAlpha } from './themeColorMath';
import { deriveThemeSurfaces } from './themeSurfaceLadder';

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
  const {
    primaryHsl,
    isNeutral,
    appSurface,
    cardSurface,
    elevatedSurface,
    inputBg,
    cardHover,
    surfaceHover,
    keyBg,
    cardTotalBg,
    cardCountBg,
  } = deriveThemeSurfaces(isLight, baseColors, activePalette, !!customPalette);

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
  const primaryGradientEnd = ensureColorContrast(
    activePalette.primaryGradientEnd || baseColors.primaryGradientEnd,
    onPrimary
  );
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
