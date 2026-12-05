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
import { Colors, ThemeColors, FontChoice, FontTokens, FontPresets, ensureColorContrast, buildCategoryPalette, withAlpha } from '../constants/theme';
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

function blendThemeSurface(base: string, requested: string, amount = 0.18): string {
  const parse = (value: string): [number, number, number, number] => {
    const s = (value || '').trim();
    const hex6 = s.match(/^#([0-9a-f]{6})$/i)?.[1];
    if (hex6) return [parseInt(hex6.slice(0, 2), 16), parseInt(hex6.slice(2, 4), 16), parseInt(hex6.slice(4, 6), 16), 1];
    const hex3 = s.match(/^#([0-9a-f]{3})$/i)?.[1];
    if (hex3) return [parseInt(hex3[0] + hex3[0], 16), parseInt(hex3[1] + hex3[1], 16), parseInt(hex3[2] + hex3[2], 16), 1];
    const rgb = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] !== undefined ? Number(rgb[4]) : 1];
    return [23, 26, 20, 1];
  };
  const a = parse(base), b = parse(requested);
  const r = Math.round(a[0] + (b[0] - a[0]) * amount);
  const g = Math.round(a[1] + (b[1] - a[1]) * amount);
  const bl = Math.round(a[2] + (b[2] - a[2]) * amount);
  const alpha = a[3] + (b[3] - a[3]) * amount;
  if (alpha < 0.995) {
    return `rgba(${r}, ${g}, ${bl}, ${Number(Math.max(0, Math.min(1, alpha)).toFixed(3))})`;
  }
  return '#' + [r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function readableTextForSurfaces(...surfaces: string[]): string {
  const luminance = (color: string) => {
    const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
    const rgb = hex
      ? [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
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
  return minimumContrast('#FFFFFF') >= minimumContrast('#0F172A') ? '#FFFFFF' : '#0F172A';
}

const THEME_CACHE_LIMIT = 60;
const themeColorsCache = new Map<string, ThemeColors>();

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
  return `${theme}::custom::${customPalette.primary || ''}_${customPalette.primaryGradientEnd || ''}_${customPalette.accent || ''}_${customPalette.highlight || ''}_${customPalette.card || ''}_${customPalette.surface || ''}_${customPalette.borderAccent || ''}`;
}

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
      ? [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
      : (color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)?.slice(1, 4).map(Number) || [23, 26, 20]);
    const linear = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };

  // Derive surfaces:
  // In light theme, the canvas and cards must ALWAYS remain light, clean, and radiant.
  // In dark theme, the canvas and cards remain deep obsidian and elevated frosted glass.
  let appSurface: string;
  let cardSurface: string;

  if (customPalette) {
    const surfaceMatchesMode = (color?: string) =>
      !!color && (isLight ? colorLuminance(color) >= 0.45 : colorLuminance(color) < 0.45);
    if (isLight) {
      appSurface = activePalette.surface && activePalette.surface !== '#FFFFFF' && surfaceMatchesMode(activePalette.surface)
        ? activePalette.surface
        : blendThemeSurface('#F6F8FA', activePalette.primary || baseColors.primary, 0.12);
      cardSurface = activePalette.card && !activePalette.card.startsWith('#FFFFFF') && surfaceMatchesMode(activePalette.card)
        ? activePalette.card
        : blendThemeSurface('#FFFFFF', activePalette.primary || baseColors.primary, 0.09);
    } else {
      appSurface = activePalette.surface && activePalette.surface !== '#10120E' && surfaceMatchesMode(activePalette.surface)
        ? activePalette.surface
        : blendThemeSurface('#0D1117', activePalette.primary || baseColors.primary, 0.25);
      cardSurface = activePalette.card && activePalette.card !== '#161814' && surfaceMatchesMode(activePalette.card)
        ? activePalette.card
        : blendThemeSurface(baseColors.card, activePalette.primary || baseColors.card, 0.30);
    }
  } else {
    // Preset: Use preset-calibrated surface and card
    const surfaceTint = isLight ? 0.10 : 0.18;
    appSurface = blendThemeSurface(baseColors.bg, activePalette.surface || baseColors.bg, surfaceTint);
    cardSurface = blendThemeSurface(baseColors.card, activePalette.card || baseColors.card, surfaceTint);
  }

  const primary = ensureColorContrast(
    ensureColorContrast(activePalette.primary || baseColors.primary, appSurface),
    cardSurface
  );
  const accent = ensureColorContrast(
    ensureColorContrast(activePalette.accent || baseColors.accent, appSurface),
    cardSurface
  );
  const highlight = ensureColorContrast(
    ensureColorContrast(activePalette.highlight || baseColors.highlight, appSurface),
    cardSurface
  );
  // Semantic financial colors remain true to their financial meaning:
  // Inflows/Success = Green, Savings/Warning = Amber, Outflows/Danger = Red
  const success = ensureColorContrast(baseColors.success, cardSurface, 3.5);
  const warning = ensureColorContrast(baseColors.warning, cardSurface, 3.5);
  const danger = ensureColorContrast(baseColors.danger, cardSurface, 3.5);
  const onPrimary = readableTextForSurfaces(primary);
  const textColor = readableTextForSurfaces(appSurface, cardSurface);
  const mutedText = ensureColorContrast(baseColors.textMuted, appSurface, 4.5);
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
    cardHover: blendThemeSurface(baseColors.cardHover, primary, 0.08),
    surface: appSurface,
    surfaceHover: blendThemeSurface(baseColors.surfaceHover, primary, 0.08),
    bg: appSurface,
    inputBg: isLight
      ? blendThemeSurface(cardSurface, primary, 0.05)
      : blendThemeSurface(cardSurface, primary, 0.12),
    fillSubtle: blendThemeSurface(cardSurface, primary, isLight ? 0.07 : 0.14),
    fillStrong: blendThemeSurface(cardSurface, primary, isLight ? 0.14 : 0.22),
    keyBg: isLight ? cardSurface : blendThemeSurface(cardSurface, textColor, 0.08),
    onSuccess: readableTextForSurfaces(success),
    onWarning: readableTextForSurfaces(warning),
    onDanger: readableTextForSurfaces(danger),
    onAccent: readableTextForSurfaces(accent),
    onHighlight: readableTextForSurfaces(highlight),
    border: isLight ? 'rgba(15, 23, 42, 0.07)' : 'rgba(236, 231, 216, 0.07)',
    borderAccent: activePalette.borderAccent || withAlpha(primary, 0.25),
    inputBorder: isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(236, 231, 216, 0.10)',
    trackBg: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)',
    scrollThumb: withAlpha(primary, 0.5),
    cardTotalBg: withAlpha(primary, 0.12),
    cardTotalBorder: withAlpha(primary, 0.32),
    cardCountBg: withAlpha(accent, 0.12),
    cardCountBorder: withAlpha(accent, 0.32),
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

  // Appearance Studio states
  const [fontChoice, setFontChoiceState] = useState<FontChoice>('grotesk');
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
  const lastLocalMutationAtRef = useRef<number>(0);

  // Push appearance to cloud backend (non-blocking, coalesced & serialized)
  const pushAppearanceToCloud = useCallback(
    (overrides?: {
      font?: FontChoice;
      customFont?: string | null;
      bg?: BackgroundAssetConfig;
      palette?: ExtractedPalette | null;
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
      }

      const executeTask = async () => {
        try {
          const session = await getSession();
          if (!session || !session.userId) return;

          const snap = latestAppearanceRef.current;
          const preset =
            PRESET_BACKGROUNDS.find((p) => p.id === snap.backgroundAsset.presetId) ||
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
            customFontFamily: snap.customFontFamily,
            presetId: snap.backgroundAsset?.presetId || 'default',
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

      return new Promise<void>((resolve) => {
        pushWaitersRef.current.push(resolve);
        if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
        pushTimerRef.current = setTimeout(() => {
          pushTimerRef.current = null;
          const waiters = pushWaitersRef.current.splice(0, pushWaitersRef.current.length);
          const next = pushChainRef.current.then(executeTask, executeTask).finally(() => {
            waiters.forEach((done) => done());
          });
          pushChainRef.current = next;
        }, 120);
      });
    },
    []
  );

  // Pull appearance from cloud backend
  const syncAppearanceFromCloud = useCallback(
    async (explicitUserId?: string | null) => {
      try {
        if (Date.now() - lastLocalMutationAtRef.current < 5_000) return;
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
        if (!remote || Date.now() - lastLocalMutationAtRef.current < 5_000) return;

        const nextFontChoice =
          remote.fontChoice &&
          ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(remote.fontChoice)
            ? (remote.fontChoice as FontChoice)
            : 'grotesk';

        if (
          remote.fontChoice &&
          ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(remote.fontChoice)
        ) {
          setFontChoiceState(nextFontChoice);
          safeStorageSet('app_font_choice', nextFontChoice).catch(() => {});
        }
        if (remote.customFontFamily) {
          setCustomFontFamilyState(remote.customFontFamily);
          safeStorageSet('app_custom_font_family', remote.customFontFamily).catch(() => {});
          if (remote.customFontData) {
            try {
              await Font.loadAsync({ [remote.customFontFamily]: remote.customFontData });
              safeStorageSet('app_custom_font_uri', remote.customFontData).catch(() => {});
            } catch (fontErr) {
              console.warn('[PreferencesContext] Remote custom font load skipped:', fontErr);
            }
          }
        } else if ('customFontFamily' in remote && !remote.customFontFamily) {
          setCustomFontFamilyState(null);
          safeStorageSet('app_custom_font_family', '').catch(() => {});
          safeStorageSet('app_custom_font_uri', '').catch(() => {});
        }

        const sameHex = (a?: string | null, b?: string | null) =>
          Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

        const remoteIsDarkDefault =
          (!remote.primaryColor || sameHex(remote.primaryColor, '#c79a3e')) &&
          (!remote.accentColor || sameHex(remote.accentColor, '#a23e32')) &&
          (!remote.highlightColor || sameHex(remote.highlightColor, '#4c7a78'));
        const remoteIsLightDefault =
          sameHex(remote.primaryColor, '#d4af37') &&
          (!remote.accentColor || sameHex(remote.accentColor, '#e74c3c')) &&
          (!remote.highlightColor || sameHex(remote.highlightColor, '#0ea5e9'));

        const remoteIsDefaultPalette =
          (!remote.presetId || remote.presetId === 'default') &&
          (remoteIsDarkDefault || remoteIsLightDefault);

        const matchedPreset =
          remote.presetId && remote.presetId !== 'default'
            ? PRESET_BACKGROUNDS.find((item) => item.id === remote.presetId)
            : undefined;
        const matchesPresetModePalette = Boolean(
          matchedPreset &&
          [matchedPreset.darkPalette, matchedPreset.lightPalette].some(
            (mp) =>
              sameHex(remote.primaryColor, mp.primary) &&
              (!remote.accentColor || sameHex(remote.accentColor, mp.accent)) &&
              (!remote.highlightColor || sameHex(remote.highlightColor, mp.highlight))
          )
        );

        if (remote.primaryColor && !remoteIsDefaultPalette && !matchesPresetModePalette) {
          const pal: ExtractedPalette = {
            primary: remote.primaryColor,
            primaryGradientEnd: remote.primaryGradientEnd || remote.primaryColor,
            accent: remote.accentColor || '#A23E32',
            highlight: remote.highlightColor || '#4C7A78',
            card: remote.cardSurface || 'rgba(23, 26, 20, 0.88)',
            surface: remote.surface || '#171A14',
            borderAccent: remote.borderAccent || 'rgba(199, 154, 62, 0.35)',
          };
          setCustomPaletteState(pal);
          safeStorageSet('app_custom_palette', JSON.stringify(pal)).catch(() => {});
        } else if ('primaryColor' in remote && (!remote.primaryColor || remoteIsDefaultPalette || matchesPresetModePalette)) {
          setCustomPaletteState(null);
          safeStorageSet('app_custom_palette', '').catch(() => {});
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
              presetId: remote.presetId || 'default',
              uri: localUri,
              overlayOpacity:
                typeof remote.overlayOpacity === 'number' ? remote.overlayOpacity : 0.35,
              blurIntensity:
                typeof remote.blurIntensity === 'number' ? remote.blurIntensity : 0,
            };
            setBackgroundAssetState(bg);
            safeStorageSet('app_bg_asset', JSON.stringify(bg)).catch(() => {});
          }
        }

        const hasNonDefaultAppearance =
          appliedCustomWallpaper ||
          remoteType === 'none' ||
          (!!remote.presetId && remote.presetId !== 'default') ||
          !remoteIsDefaultPalette ||
          nextFontChoice !== 'grotesk';

        if (hasNonDefaultAppearance) {
          setIsCustomApplied(true);
          safeStorageSet('app_custom_applied', 'true').catch(() => {});
        } else if (remoteType === 'preset' && (remote.presetId || 'default') === 'default' && remoteIsDefaultPalette && nextFontChoice === 'grotesk') {
          setIsCustomApplied(false);
          safeStorageSet('app_custom_applied', 'false').catch(() => {});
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
            safeStorageSet('app_custom_font_family', '').catch(() => {});
            safeStorageSet('app_custom_font_uri', '').catch(() => {});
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
          setFontChoiceState(savedFont === 'custom' && !customFontAvailable ? 'grotesk' : savedFont as FontChoice);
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
            ? (savedFont === 'custom' && !customFontAvailable ? 'grotesk' : (savedFont as FontChoice))
            : 'grotesk';
        const hasHydratedCustomizations =
          hydratedBg?.type === 'custom' ||
          hydratedBg?.type === 'none' ||
          (!!hydratedBg?.presetId && hydratedBg.presetId !== 'default') ||
          !!hydratedPalette ||
          resolvedFont !== 'grotesk';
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
              syncAppearanceFromCloud(session.userId).catch(() => {});
            }
          })
          .catch(() => {});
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
          if (session?.userId) syncAppearanceFromCloud(session.userId).catch(() => {});
        })
        .catch(() => {});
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

    // Preserve active custom theme, preset, palette, font, and wallpaper across Dark/Light mode switches.
    setTheme((prevTheme) => {
      const nextTheme = prevTheme === 'dark' ? 'light' : 'dark';
      persistSavedTheme(nextTheme).catch((e) => {
        console.warn('[PreferencesContext] Failed to persist theme preference:', e);
      });
      return nextTheme;
    });

    requestAnimationFrame(() => {
      isTogglingRef.current = false;
    });
  }, []);

  const toggleStealthMode = useCallback(async (): Promise<void> => {
    setIsStealthMode((prev) => {
      const next = !prev;
      safeStorageSet('app_stealth_mode', next ? 'true' : 'false').catch(() => {});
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
    lastLocalMutationAtRef.current = Date.now();
    setFontChoiceState(font);
    if (font !== 'grotesk') {
      setIsCustomApplied(true);
      safeStorageSet('app_custom_applied', 'true').catch(() => {});
    }
    try {
      await safeStorageSet('app_font_choice', font);
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save font choice:', e);
    }
    void pushAppearanceToCloud({ font });
  }, [pushAppearanceToCloud]);

  const setCustomFont = useCallback(async (fontFamily: string, fontUri?: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setCustomFontFamilyState(fontFamily);
    setFontChoiceState('custom');
    setIsCustomApplied(true);
    try {
      await safeStorageSet('app_custom_applied', 'true');
      await safeStorageSet('app_custom_font_family', fontFamily);
      await safeStorageSet('app_font_choice', 'custom');
      if (fontUri) await safeStorageSet('app_custom_font_uri', fontUri);
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save custom font:', e);
    }
    void pushAppearanceToCloud({ font: 'custom', customFont: fontFamily });
  }, [pushAppearanceToCloud]);

  const setBackgroundAsset = useCallback(async (config: BackgroundAssetConfig) => {
    lastLocalMutationAtRef.current = Date.now();
    setBackgroundAssetState(config);
    if (config.type !== 'preset' || (config.presetId && config.presetId !== 'default')) {
      setIsCustomApplied(true);
      safeStorageSet('app_custom_applied', 'true').catch(() => {});
    }
    try {
      await safeStorageSet('app_bg_asset', JSON.stringify(config));
    } catch (e) {
      console.warn('[PreferencesContext] Failed to save background asset:', e);
    }
    void pushAppearanceToCloud({ bg: config });
  }, [pushAppearanceToCloud]);

  const setCustomPalette = useCallback(async (palette: ExtractedPalette | null) => {
    lastLocalMutationAtRef.current = Date.now();
    setCustomPaletteState(palette);
    if (palette) {
      setIsCustomApplied(true);
      safeStorageSet('app_custom_applied', 'true').catch(() => {});
    }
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
    lastLocalMutationAtRef.current = Date.now();
    setIsCustomApplied(true);
    try {
      await safeStorageSet('app_custom_applied', 'true');
    } catch (e) {
      console.warn('[PreferencesContext] Failed to persist custom applied state:', e);
    }
    void pushAppearanceToCloud();
  }, [pushAppearanceToCloud]);

  const deactivateCustomTheme = useCallback(async (): Promise<void> => {
    lastLocalMutationAtRef.current = Date.now();
    setIsCustomApplied(false);
    try {
      await safeStorageSet('app_custom_applied', 'false');
    } catch (e) {
      console.warn('[PreferencesContext] Failed to persist custom applied state:', e);
    }
  }, []);

  const resetAppearance = useCallback(async () => {
    lastLocalMutationAtRef.current = Date.now();
    setIsCustomApplied(false);
    setFontChoiceState('grotesk');
    setCustomFontFamilyState(null);
    setBackgroundAssetState(DEFAULT_BG_ASSET);
    setCustomPaletteState(null);
    try {
      await safeStorageSet('app_custom_applied', 'false');
      await safeStorageSet('app_font_choice', 'grotesk');
      await safeStorageSet('app_custom_font_family', '');
      await safeStorageSet('app_custom_font_uri', '');
      await safeStorageSet('app_bg_asset', JSON.stringify(DEFAULT_BG_ASSET));
      await safeStorageSet('app_custom_palette', '');
    } catch (e) {
      console.warn('[PreferencesContext] Failed to reset appearance:', e);
    }
    void pushAppearanceToCloud({
      font: 'grotesk',
      customFont: null,
      bg: DEFAULT_BG_ASSET,
      palette: null,
    });
  }, [pushAppearanceToCloud]);

  const activeFonts = useMemo(
    () => (isCustomApplied ? resolveActiveFonts(fontChoice, customFontFamily) : FontPresets.grotesk),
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

export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return context;
}

export function useOptionalPreferences(): PreferencesContextType | null {
  const context = useContext(PreferencesContext);
  return context ?? null;
}

export function useOptionalActiveFonts(): FontTokens {
  const context = useContext(PreferencesContext);
  return context?.activeFonts || FontPresets.grotesk;
}
