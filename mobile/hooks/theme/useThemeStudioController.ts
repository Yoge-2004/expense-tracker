/**
 * @module hooks/useThemeStudioController
 * @description Stateful controller hook for `ThemeStudioModal`: composes saved theme profiles,
 * wallpaper & font media actions, and hex palette / atmosphere controls.
 */

import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import {
  BackgroundAssetConfig,
  usePreferences,
} from '../../context/theme/PreferencesContext';
import { FontChoice } from '../../constants/theme';
import {
  PresetBackground,
  adjustBrightness,
  hasCustomGradient,
} from '../../services/palette/paletteExtractor';
import { PendingSavePrompt, clonePalette, useThemeProfiles } from './useThemeProfiles';
import { useThemeMediaActions } from './useThemeMediaActions';

export type StudioTab = 'typography' | 'atmosphere' | 'colors';
export type ColorTargetKey = 'primary' | 'gradient' | 'accent' | 'highlight' | 'card' | 'surface';
export type { PendingSavePrompt };

/** Manages all Appearance Studio state, wallpaper extraction, font loading, and profile CRUD. */
export function useThemeStudioController(visible: boolean) {
  const {
    theme,
    toggleTheme,
    currency,
    fontChoice,
    setFontChoice,
    customFontFamily,
    setCustomFont,
    backgroundAsset,
    setBackgroundAsset,
    customPalette,
    setCustomPalette,
    applyCustomTheme,
    themeColors,
    resetAppearance,
    syncAppearanceFromCloud,
  } = usePreferences();

  const isLight = theme === 'light';
  const c = themeColors;

  const [activeTab, setActiveTab] = useState<StudioTab>('typography');
  const [extractSuccess, setExtractSuccess] = useState<string | null>(null);
  const [extractIsError, setExtractIsError] = useState(false);
  const [customHexInput, setCustomHexInput] = useState(c.primary);
  const [colorTarget, setColorTarget] = useState<ColorTargetKey>('primary');

  useEffect(() => {
    if (visible && typeof syncAppearanceFromCloud === 'function') {
      void syncAppearanceFromCloud();
    }
  }, [visible, syncAppearanceFromCloud]);

  const profiles = useThemeProfiles({
    theme,
    isLight,
    fontChoice,
    customFontFamily,
    backgroundAsset,
    customPalette,
    toggleTheme,
    setFontChoice,
    setCustomFont,
    setBackgroundAsset,
    setCustomPalette,
    applyCustomTheme,
    setExtractSuccess,
  });

  const media = useThemeMediaActions({
    isLight,
    backgroundAsset,
    setBackgroundAsset,
    setCustomPalette,
    setCustomFont,
    applyCustomTheme,
    setExtractSuccess,
    setExtractIsError,
    queuePendingSave: profiles.queuePendingSave,
  });

  const toPickerHex = (value: string) => {
    if (/^#[0-9a-f]{6}$/i.test(value)) return value;
    const rgb = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    return rgb
      ? `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`
      : '#171A14';
  };

  const handleSelectPreset = async (preset: PresetBackground) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const newConfig: BackgroundAssetConfig = {
      type: 'preset',
      presetId: preset.id,
      overlayOpacity: backgroundAsset.overlayOpacity ?? 0.35,
      blurIntensity: 0,
    };
    await setBackgroundAsset(newConfig);
    await setCustomPalette(null);
    await applyCustomTheme();
  };

  const handleApplyCustomHex = async (hexOverride?: string) => {
    let hex = (hexOverride || customHexInput).trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      setExtractSuccess('Invalid Hex color (must be 6 hex characters, e.g. #C79A3E)');
      setTimeout(() => setExtractSuccess(null), 3000);
      return;
    }

    setCustomHexInput(hex);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const basePalette = clonePalette(customPalette) ?? {
      primary: c.primary,
      primaryGradientEnd: c.primaryGradientEnd,
      accent: c.accent,
      highlight: c.highlight,
      card: c.card,
      surface: c.surface,
      borderAccent: c.borderAccent,
    };

    if (colorTarget === 'primary') {
      const gradientIsCustom = hasCustomGradient(customPalette);
      await setCustomPalette({
        ...basePalette,
        primary: hex,
        primaryGradientEnd: gradientIsCustom ? basePalette.primaryGradientEnd : adjustBrightness(hex, 0.85),
        borderAccent: hex + '55',
      });
      setExtractSuccess(`Primary Brand color applied: ${hex.toUpperCase()}`);
    } else if (colorTarget === 'gradient') {
      await setCustomPalette({ ...basePalette, primaryGradientEnd: hex });
      setExtractSuccess(`Primary Gradient color applied: ${hex.toUpperCase()}`);
    } else if (colorTarget === 'accent') {
      await setCustomPalette({ ...basePalette, accent: hex });
      setExtractSuccess(`Dynamic Accent color applied: ${hex.toUpperCase()}`);
    } else if (colorTarget === 'highlight') {
      await setCustomPalette({ ...basePalette, highlight: hex });
      setExtractSuccess(`Highlight Glow color applied: ${hex.toUpperCase()}`);
    } else {
      await setCustomPalette({ ...basePalette, [colorTarget]: hex });
      setExtractSuccess(`${colorTarget === 'card' ? 'Card' : 'Surface'} color applied: ${hex.toUpperCase()}`);
    }
    await applyCustomTheme();
    setTimeout(() => setExtractSuccess(null), 3000);
  };

  const handleSelectFont = async (font: FontChoice) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await setFontChoice(font);
    await applyCustomTheme();
  };

  const handleSetOverlayOpacity = async (opacity: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await setBackgroundAsset({ ...backgroundAsset, overlayOpacity: opacity });
    await applyCustomTheme();
  };

  const handleSetBlurIntensity = async (blur: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await setBackgroundAsset({ ...backgroundAsset, blurIntensity: blur });
    await applyCustomTheme();
  };

  const handleResetDefaults = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    profiles.setPendingSavePrompt(null);
    await resetAppearance();
  };

  return {
    theme,
    isLight,
    colors: c,
    currency,
    fontChoice,
    customFontFamily,
    backgroundAsset,
    customPalette,
    toggleTheme,
    applyCustomTheme,
    activeTab,
    setActiveTab,
    customUrl: media.customUrl,
    setCustomUrl: media.setCustomUrl,
    isExtracting: media.isExtracting,
    extractSuccess,
    extractIsError,
    themeProfiles: profiles.themeProfiles,
    profileName: profiles.profileName,
    setProfileName: profiles.setProfileName,
    editingProfileId: profiles.editingProfileId,
    pendingSavePrompt: profiles.pendingSavePrompt,
    setPendingSavePrompt: profiles.setPendingSavePrompt,
    pendingThemeName: profiles.pendingThemeName,
    setPendingThemeName: profiles.setPendingThemeName,
    customHexInput,
    setCustomHexInput,
    colorTarget,
    setColorTarget,
    isFontLoading: media.isFontLoading,
    fontStatusMsg: media.fontStatusMsg,
    toPickerHex,
    saveThemeProfile: profiles.saveThemeProfile,
    editThemeProfile: profiles.editThemeProfile,
    cancelEditProfile: profiles.cancelEditProfile,
    deleteThemeProfile: profiles.deleteThemeProfile,
    applyThemeProfile: profiles.applyThemeProfile,
    handlePickLocalImage: media.handlePickLocalImage,
    handleApplyCustomUrl: media.handleApplyCustomUrl,
    handleSavePendingTheme: profiles.handleSavePendingTheme,
    handleExtractFromUri: media.handleExtractFromUri,
    handleSelectPreset,
    handleImportCustomFont: media.handleImportCustomFont,
    handleApplyCustomHex,
    handleSelectFont,
    handleSetOverlayOpacity,
    handleSetBlurIntensity,
    handleResetDefaults,
  };
}
