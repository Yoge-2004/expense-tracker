/**
 * @file preferencesHydration.ts
 * @description Hydrates locally persisted appearance, currency, stealth mode, and custom font
 * preferences on startup without coupling storage parsing to the React Provider (SRP).
 */

import * as Font from 'expo-font';
import { readSavedTheme, safeStorageGet, safeStorageSet } from '../../services/api';
import type { FontChoice } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/palette/paletteExtractor';
import type { BackgroundAssetConfig } from './appearanceCloudSync';

const VALID_FONTS: readonly FontChoice[] = ['grotesk', 'fraunces', 'mono', 'system', 'custom'];

export interface HydratedPreferences {
  theme?: 'dark' | 'light';
  isStealthMode: boolean;
  currency?: string;
  customFontFamily: string | null;
  fontChoice?: FontChoice;
  backgroundAsset?: BackgroundAssetConfig;
  customPalette?: ExtractedPalette;
  isCustomApplied?: boolean;
}

function parseJsonObject<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/** Reads all locally persisted preference keys in parallel and restores any saved custom font. */
export async function hydrateStoredPreferences(): Promise<HydratedPreferences> {
  const [
    savedTheme,
    savedCurrency,
    savedStealth,
    savedFont,
    savedCustomFont,
    savedCustomFontUri,
    savedBg,
    savedPalette,
    savedCustomApplied,
  ] = await Promise.all([
    readSavedTheme(),
    safeStorageGet('user_currency'),
    safeStorageGet('app_stealth_mode'),
    safeStorageGet('app_font_choice'),
    safeStorageGet('app_custom_font_family'),
    safeStorageGet('app_custom_font_uri'),
    safeStorageGet('app_bg_asset'),
    safeStorageGet('app_custom_palette'),
    safeStorageGet('app_custom_applied'),
  ]);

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

  const isKnownFont = Boolean(savedFont && VALID_FONTS.includes(savedFont as FontChoice));
  const resolvedFont: FontChoice = isKnownFont
    ? savedFont === 'custom' && !customFontAvailable
      ? 'fraunces'
      : (savedFont as FontChoice)
    : 'fraunces';

  const hydratedBg = parseJsonObject<BackgroundAssetConfig>(savedBg);
  const hydratedPalette = parseJsonObject<ExtractedPalette>(savedPalette);

  const hasHydratedCustomizations =
    hydratedBg?.type === 'custom' ||
    hydratedBg?.type === 'none' ||
    (Boolean(hydratedBg?.presetId) && hydratedBg?.presetId !== 'default') ||
    Boolean(hydratedPalette) ||
    resolvedFont !== 'fraunces';

  let isCustomApplied: boolean | undefined;
  if (savedCustomApplied === 'true' || (savedCustomApplied !== 'false' && hasHydratedCustomizations)) {
    isCustomApplied = true;
  } else if (savedCustomApplied === 'false') {
    isCustomApplied = false;
  }

  return {
    theme: savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : undefined,
    isStealthMode: savedStealth === 'true',
    currency: savedCurrency || undefined,
    customFontFamily: savedCustomFont && customFontAvailable ? savedCustomFont : null,
    fontChoice: isKnownFont ? resolvedFont : undefined,
    backgroundAsset: hydratedBg ?? undefined,
    customPalette: hydratedPalette ?? undefined,
    isCustomApplied,
  };
}
