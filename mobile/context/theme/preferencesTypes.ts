/**
 * @file preferencesTypes.ts
 * @description Shared types and default constants for PreferencesContext (ISP).
 */

import type React from 'react';
import type { FontChoice, FontTokens, ThemeColors } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/palette/paletteExtractor';
import type { BackgroundAssetConfig } from './appearanceCloudSync';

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
  syncAppearanceFromCloud: (explicitUserId?: string | null) => Promise<void>;
}

export interface PreferencesProviderProps {
  children: React.ReactNode;
  initialTheme?: 'dark' | 'light';
  initialPalette?: ExtractedPalette | null;
  initialBgAsset?: BackgroundAssetConfig | null;
  initialThemeColors?: ThemeColors;
  initialCustomApplied?: boolean;
}
