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
import { ThemeColors, FontChoice, FontTokens, FontPresets } from '../constants/theme';
import { ExtractedPalette } from '../services/paletteExtractor';
import { buildBootTheme, writeBootTheme } from '../utils/bootTheme';
import { createThemeColors, resolveActiveFonts } from './themeColorResolver';
import {
  BackgroundAssetConfig,
  CloudAppearancePayload,
  applyRemoteAppearancePayload,
  pushAppearanceSnapshotToCloud,
} from './appearanceCloudSync';

export type { BackgroundAssetConfig } from './appearanceCloudSync';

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

export { clearThemeColorsCache, createThemeColors, resolveActiveFonts } from './themeColorResolver';

export function PreferencesProvider({
  children,
  initialTheme,
  initialPalette,
  initialBgAsset,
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
          await pushAppearanceSnapshotToCloud(latestAppearanceRef.current);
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

        const remote = await apiRequest<CloudAppearancePayload>(`/users/${uid}/appearance`, { skipCache: true });
        if (!remote) return;
        if (pushTimerRef.current !== null || pushInFlightRef.current || lastLocalEditAtRef.current !== editStartedAt) {
          return;
        }

        await applyRemoteAppearancePayload(remote, latestAppearanceRef.current, {
          setFontChoiceState,
          setCustomFontFamilyState,
          setTheme,
          setCustomPaletteState,
          setBackgroundAssetState,
          setIsCustomApplied,
        });
      } catch (e) {
        console.warn('[PreferencesContext] Cloud appearance pull skipped/failed:', e);
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;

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
        if (savedStealth === 'true') setIsStealthMode(true);
        if (savedCurrency) setCurrency(savedCurrency);
        if (savedCustomFont && customFontAvailable) setCustomFontFamilyState(savedCustomFont);
        if (savedFont && ['grotesk', 'fraunces', 'mono', 'system', 'custom'].includes(savedFont)) {
          setFontChoiceState(savedFont === 'custom' && !customFontAvailable ? 'fraunces' : (savedFont as FontChoice));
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

        setAppearanceLoaded(true);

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
      await safeStorageSet('app_custom_palette', palette ? JSON.stringify(palette) : '');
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
    () =>
      isCustomApplied
        ? createThemeColors(theme, customPalette, backgroundAsset.presetId)
        : createThemeColors(theme, null, 'default'),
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
