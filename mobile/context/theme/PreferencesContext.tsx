/**
 * @file PreferencesContext.tsx
 * @description React Context Provider managing theme, stealth mode, currency, and
 * Appearance Studio state. Delegates storage hydration to `preferencesHydration`
 * and cloud sync debouncing to `useAppearanceCloudBridge` (SRP, <= 250 LOC).
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useColorScheme } from 'react-native';
import { safeStorageSet, persistSavedTheme, apiRequest, getSession } from '../../services/api';
import { FontChoice, FontTokens, FontPresets } from '../../constants/theme';
import { ExtractedPalette } from '../../services/palette/paletteExtractor';
import { buildBootTheme, writeBootTheme } from '../../utils/bootTheme';
import { createThemeColors, resolveActiveFonts } from './themeColorResolver';
import type { BackgroundAssetConfig } from './appearanceCloudSync';
import { hydrateStoredPreferences } from './preferencesHydration';
import { useAppearanceCloudBridge } from './useAppearanceCloudBridge';
import { DEFAULT_BG_ASSET, type PreferencesContextType, type PreferencesProviderProps } from './preferencesTypes';
import { setActiveNotificationAccentColor } from '../../services/notifications/notificationThemeColor';

export type { BackgroundAssetConfig } from './appearanceCloudSync';
export type { PreferencesContextType } from './preferencesTypes';
export { DEFAULT_BG_ASSET } from './preferencesTypes';
export { clearThemeColorsCache, createThemeColors, resolveActiveFonts } from './themeColorResolver';

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

export function PreferencesProvider({
  children,
  initialTheme,
  initialPalette,
  initialBgAsset,
  initialCustomApplied,
}: PreferencesProviderProps) {
  const systemScheme = useColorScheme();
  const [theme, setTheme] = useState<'dark' | 'light'>(initialTheme ?? (systemScheme === 'light' ? 'light' : 'dark'));
  const [isStealthMode, setIsStealthMode] = useState(false);
  const [currency, setCurrency] = useState<string>('INR');
  const [fontChoice, setFontChoiceState] = useState<FontChoice>('fraunces');
  const [customFontFamily, setCustomFontFamilyState] = useState<string | null>(null);
  const [backgroundAsset, setBackgroundAssetState] = useState<BackgroundAssetConfig>(initialBgAsset ?? DEFAULT_BG_ASSET);
  const [customPalette, setCustomPaletteState] = useState<ExtractedPalette | null>(initialPalette ?? null);
  const [isCustomApplied, setIsCustomApplied] = useState<boolean>(initialCustomApplied ?? false);
  const [appearanceLoaded, setAppearanceLoaded] = useState(Boolean(initialTheme || initialPalette || initialBgAsset));
  const userToggledThemeRef = useRef(false);
  const isTogglingRef = useRef(false);

  useEffect(() => {
    if (initialTheme && !userToggledThemeRef.current && initialTheme !== theme) setTheme(initialTheme);
  }, [initialTheme, theme]);

  const { latestAppearanceRef, markLocalEdit, pushAppearanceToCloud, syncAppearanceFromCloud } = useAppearanceCloudBridge(
    { fontChoice, customFontFamily, backgroundAsset, customPalette, theme },
    { setFontChoiceState, setCustomFontFamilyState, setTheme, setCustomPaletteState, setBackgroundAssetState, setIsCustomApplied }
  );

  useEffect(() => {
    let mounted = true;
    hydrateStoredPreferences()
      .then((hydrated) => {
        if (!mounted) return;
        if (!userToggledThemeRef.current && hydrated.theme) setTheme(hydrated.theme);
        if (hydrated.isStealthMode) setIsStealthMode(true);
        if (hydrated.currency) setCurrency(hydrated.currency);
        if (hydrated.customFontFamily) setCustomFontFamilyState(hydrated.customFontFamily);
        if (hydrated.fontChoice) setFontChoiceState(hydrated.fontChoice);
        if (hydrated.backgroundAsset) setBackgroundAssetState(hydrated.backgroundAsset);
        if (hydrated.customPalette) setCustomPaletteState(hydrated.customPalette);
        if (hydrated.isCustomApplied !== undefined) setIsCustomApplied(hydrated.isCustomApplied);
        setAppearanceLoaded(true);

        getSession()
          .then((session) => {
            if (mounted && session?.userId) syncAppearanceFromCloud(session.userId).catch(() => {});
          })
          .catch(() => {});
      })
      .catch((e) => {
        console.warn('[PreferencesContext] Error hydrating preferences:', e);
        if (mounted) setAppearanceLoaded(true);
      });
    return () => { mounted = false; };
  }, [syncAppearanceFromCloud]);

  useEffect(() => {
    writeBootTheme(buildBootTheme({ theme, customApplied: isCustomApplied, palette: customPalette, bg: backgroundAsset }));
  }, [theme, isCustomApplied, customPalette, backgroundAsset]);

  const toggleTheme = useCallback(async (): Promise<void> => {
    if (isTogglingRef.current) return;
    isTogglingRef.current = true;
    userToggledThemeRef.current = true;
    const nextTheme: 'dark' | 'light' = latestAppearanceRef.current.theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    persistSavedTheme(nextTheme).catch((e) => console.warn('[PreferencesContext] Failed to persist theme preference:', e));
    void pushAppearanceToCloud({ theme: nextTheme });
    requestAnimationFrame(() => { isTogglingRef.current = false; });
  }, [latestAppearanceRef, pushAppearanceToCloud]);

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
      await apiRequest(`/users/${userId}/currency`, { method: 'PUT', body: JSON.stringify({ currency: code }) });
    }
    setCurrency(code);
    try { await safeStorageSet('user_currency', code); } catch (e) { console.warn('[PreferencesContext] Failed to persist currency code:', e); }
  }, []);

  const setCurrencyState = useCallback((code: string) => setCurrency(code), []);

  const setFontChoice = useCallback(async (font: FontChoice) => {
    setFontChoiceState(font);
    try { await safeStorageSet('app_font_choice', font); } catch (e) { console.warn('[PreferencesContext] Failed to save font choice:', e); }
    void pushAppearanceToCloud({ font });
  }, [pushAppearanceToCloud]);

  const setCustomFont = useCallback(async (fontFamily: string, fontUri?: string) => {
    setCustomFontFamilyState(fontFamily);
    setFontChoiceState('custom');
    try {
      await safeStorageSet('app_custom_font_family', fontFamily);
      await safeStorageSet('app_font_choice', 'custom');
      if (fontUri) await safeStorageSet('app_custom_font_uri', fontUri);
    } catch (e) { console.warn('[PreferencesContext] Failed to save custom font:', e); }
    void pushAppearanceToCloud({ font: 'custom', customFont: fontFamily });
  }, [pushAppearanceToCloud]);

  const setBackgroundAsset = useCallback(async (config: BackgroundAssetConfig) => {
    markLocalEdit();
    latestAppearanceRef.current.backgroundAsset = config;
    setBackgroundAssetState(config);
    try { await safeStorageSet('app_bg_asset', JSON.stringify(config)); } catch (e) { console.warn('[PreferencesContext] Failed to save background asset:', e); }
    void pushAppearanceToCloud({ bg: config });
  }, [latestAppearanceRef, markLocalEdit, pushAppearanceToCloud]);

  const setCustomPalette = useCallback(async (palette: ExtractedPalette | null) => {
    markLocalEdit();
    latestAppearanceRef.current.customPalette = palette;
    setCustomPaletteState(palette);
    try { await safeStorageSet('app_custom_palette', palette ? JSON.stringify(palette) : ''); } catch (e) { console.warn('[PreferencesContext] Failed to save custom palette:', e); }
    void pushAppearanceToCloud({ palette });
  }, [latestAppearanceRef, markLocalEdit, pushAppearanceToCloud]);

  const applyCustomTheme = useCallback(async (): Promise<void> => {
    markLocalEdit();
    setIsCustomApplied(true);
    try { await safeStorageSet('app_custom_applied', 'true'); } catch (e) { console.warn('[PreferencesContext] Failed to persist custom applied state:', e); }
    void pushAppearanceToCloud();
  }, [markLocalEdit, pushAppearanceToCloud]);

  const deactivateCustomTheme = useCallback(async (): Promise<void> => {
    setIsCustomApplied(false);
    try { await safeStorageSet('app_custom_applied', 'false'); } catch (e) { console.warn('[PreferencesContext] Failed to persist custom applied state:', e); }
  }, []);

  const resetAppearance = useCallback(async () => {
    markLocalEdit();
    Object.assign(latestAppearanceRef.current, { fontChoice: 'fraunces', customFontFamily: null, backgroundAsset: DEFAULT_BG_ASSET, customPalette: null });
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
    } catch (e) { console.warn('[PreferencesContext] Failed to reset appearance:', e); }
    void pushAppearanceToCloud({ font: 'fraunces', customFont: null, bg: DEFAULT_BG_ASSET, palette: null });
  }, [latestAppearanceRef, markLocalEdit, pushAppearanceToCloud]);

  const activeFonts = useMemo(
    () => (isCustomApplied ? resolveActiveFonts(fontChoice, customFontFamily) : FontPresets.fraunces),
    [isCustomApplied, fontChoice, customFontFamily]
  );

  const themeColors = useMemo(
    () => (isCustomApplied ? createThemeColors(theme, customPalette, backgroundAsset.presetId) : createThemeColors(theme, null, 'default')),
    [isCustomApplied, theme, customPalette, backgroundAsset.presetId]
  );
    useEffect(() => {
      setActiveNotificationAccentColor(themeColors.primary);
      }, [themeColors.primary]);
    
  const value = useMemo(
    () => ({
      theme, appearanceLoaded, toggleTheme, isStealthMode, toggleStealthMode, currency, updateCurrency, setCurrencyState,
      fontChoice, setFontChoice, customFontFamily, setCustomFont, activeFonts, backgroundAsset, setBackgroundAsset,
      customPalette, setCustomPalette, isCustomApplied, applyCustomTheme, deactivateCustomTheme, themeColors,
      resetAppearance, syncAppearanceFromCloud,
    }),
    [
      theme, appearanceLoaded, toggleTheme, isStealthMode, toggleStealthMode, currency, updateCurrency, setCurrencyState,
      fontChoice, setFontChoice, customFontFamily, setCustomFont, activeFonts, backgroundAsset, setBackgroundAsset,
      customPalette, setCustomPalette, isCustomApplied, applyCustomTheme, deactivateCustomTheme, themeColors,
      resetAppearance, syncAppearanceFromCloud,
    ]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

/** Hook returning the active `PreferencesContext` value (throws if called outside `PreferencesProvider`). */
export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used within a PreferencesProvider');
  return context;
}

/** Hook returning the active `PreferencesContext` value or `null` when mounted outside a provider. */
export function useOptionalPreferences(): PreferencesContextType | null {
  return useContext(PreferencesContext) ?? null;
}

/** React hook returning the active font tokens or the default preset outside a provider. */
export function useOptionalActiveFonts(): FontTokens {
  return useContext(PreferencesContext)?.activeFonts || FontPresets.fraunces;
}
