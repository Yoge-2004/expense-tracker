/**
 * @module hooks/useThemeStudioController
 * @description Stateful controller hook for `ThemeStudioModal`: saved theme profiles,
 * local/URL wallpaper selection & quantization, custom font import, and hex palette overrides.
 */

import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Font from 'expo-font';
import {
  BackgroundAssetConfig,
  usePreferences,
} from '../context/PreferencesContext';
import { FontChoice } from '../constants/theme';
import {
  ExtractedPalette,
  PresetBackground,
  adjustBrightness,
  extractPaletteFromImageUri,
  hasCustomGradient,
  isVideoWallpaperUrl,
} from '../services/paletteExtractor';
import { safeStorageGet, safeStorageSet } from '../services/api';
import { getErrorMessage } from '../utils/errorMessage';
import type { ThemeProfile } from '../components/theme-studio/ColorsTab';

export type StudioTab = 'typography' | 'atmosphere' | 'colors';
export type ColorTargetKey = 'primary' | 'gradient' | 'accent' | 'highlight' | 'card' | 'surface';

export interface PendingSavePrompt {
  uri: string;
  palette: ExtractedPalette | null;
  bg: BackgroundAssetConfig;
  suggestedName: string;
}

function buildWallpaperDestUri(documentDirectory: string, pickedUri: string): string {
  const cleanUri = pickedUri.split('?')[0].split('#')[0];
  const rawExt = cleanUri.includes('.') ? cleanUri.split('.').pop()?.toLowerCase() : 'jpg';
  const ext = rawExt && /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'jpg';
  return `${documentDirectory}appearance-wallpaper-${Date.now()}.${ext}`;
}

function clonePalette(palette: ExtractedPalette | null): ExtractedPalette | null {
  if (!palette) return null;
  return {
    ...palette,
    ...(palette.paletteColors ? { paletteColors: [...palette.paletteColors] } : {}),
  };
}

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
  const [customUrl, setCustomUrl] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractSuccess, setExtractSuccess] = useState<string | null>(null);
  const [extractIsError, setExtractIsError] = useState(false);
  const [themeProfiles, setThemeProfiles] = useState<ThemeProfile[]>([]);
  const [profileName, setProfileName] = useState('');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [pendingSavePrompt, setPendingSavePrompt] = useState<PendingSavePrompt | null>(null);
  const [pendingThemeName, setPendingThemeName] = useState('');

  const [customHexInput, setCustomHexInput] = useState(c.primary);
  const [colorTarget, setColorTarget] = useState<ColorTargetKey>('primary');

  const [isFontLoading, setIsFontLoading] = useState(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    safeStorageGet('app_theme_profiles')
      .then((stored) => {
        if (stored) {
          try {
            setThemeProfiles(JSON.parse(stored));
          } catch {
            setThemeProfiles([]);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (visible && typeof syncAppearanceFromCloud === 'function') {
      void syncAppearanceFromCloud();
    }
  }, [visible, syncAppearanceFromCloud]);

  const persistProfiles = async (profiles: ThemeProfile[]) => {
    setThemeProfiles(profiles);
    await safeStorageSet('app_theme_profiles', JSON.stringify(profiles));
  };

  const saveThemeProfile = async () => {
    const name = profileName.trim();
    if (!name) {
      setExtractSuccess('Enter a name for this custom theme.');
      return;
    }
    const profile: ThemeProfile = {
      id: editingProfileId || `${Date.now()}`,
      name,
      theme: isLight ? 'light' : 'dark',
      fontChoice,
      customFontFamily,
      backgroundAsset: { ...backgroundAsset },
      customPalette: clonePalette(customPalette),
    };
    const next = editingProfileId
      ? themeProfiles.map((item) => (item.id === editingProfileId ? profile : item))
      : [...themeProfiles, profile];
    await persistProfiles(next);
    setEditingProfileId(null);
    setProfileName('');
    setExtractSuccess(`Saved custom theme “${name}”.`);
  };

  const applyThemeProfile = async (profile: ThemeProfile) => {
    if (profile.customFontFamily) await setCustomFont(profile.customFontFamily);
    await setFontChoice(profile.fontChoice);
    await setBackgroundAsset(profile.backgroundAsset);
    await setCustomPalette(clonePalette(profile.customPalette));
    if (profile.theme && profile.theme !== theme) {
      await toggleTheme();
    }
    await applyCustomTheme();
    setExtractSuccess(`Applied custom theme “${profile.name}”.`);
  };

  const editThemeProfile = (profile: ThemeProfile) => {
    setEditingProfileId(profile.id);
    setProfileName(profile.name);
    void applyThemeProfile(profile);
  };

  const cancelEditProfile = () => {
    setEditingProfileId(null);
    setProfileName('');
  };

  const deleteThemeProfile = async (profile: ThemeProfile) => {
    await persistProfiles(themeProfiles.filter((item) => item.id !== profile.id));
    if (editingProfileId === profile.id) {
      setEditingProfileId(null);
      setProfileName('');
    }
    setExtractSuccess(`Deleted “${profile.name}”.`);
  };

  const toPickerHex = (value: string) => {
    if (/^#[0-9a-f]{6}$/i.test(value)) return value;
    const rgb = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    return rgb
      ? `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`
      : '#171A14';
  };

  const handleExtractFromUri = async (uri: string, persistAndApply = true) => {
    try {
      setIsExtracting(true);
      setExtractIsError(false);
      setExtractSuccess(null);
      const palette = await extractPaletteFromImageUri(uri, isLight);
      if (persistAndApply) {
        await setCustomPalette(palette);
        await applyCustomTheme();
        const suggested = `Wallpaper theme ${themeProfiles.length + 1}`;
        setPendingThemeName(suggested);
        setPendingSavePrompt({ uri, palette, bg: backgroundAsset, suggestedName: suggested });
      }
      setExtractIsError(false);
      setExtractSuccess('Colors harmonized from wallpaper.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return palette;
    } catch (err) {
      console.warn('[ThemeStudio] Extraction failed:', err);
      setExtractIsError(true);
      setExtractSuccess(
        getErrorMessage(err, 'Could not extract colors from this image. Try a direct JPG, PNG, WebP, or GIF link.')
      );
      return null;
    } finally {
      setIsExtracting(false);
      setTimeout(() => setExtractSuccess(null), 5000);
    }
  };

  const handlePickLocalImage = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setExtractSuccess('Allow photo access to choose and crop a wallpaper.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.9,
      });

      if (res.canceled || !res.assets?.length) return;
      const picked = res.assets[0];
      let persistedUri = picked.uri;

      if (FileSystem.documentDirectory) {
        try {
          const destUri = buildWallpaperDestUri(FileSystem.documentDirectory, picked.uri);
          const existing = await FileSystem.readDirectoryAsync(FileSystem.documentDirectory).catch(() => []);
          await Promise.all(
            existing
              .filter((name) => name.startsWith('appearance-wallpaper-'))
              .map((name) => FileSystem.deleteAsync(`${FileSystem.documentDirectory}${name}`, { idempotent: true }).catch(() => {}))
          );

          await FileSystem.copyAsync({ from: picked.uri, to: destUri });
          persistedUri = destUri;
        } catch (copyErr) {
          console.warn('[ThemeStudio] Could not copy wallpaper to documentDirectory, using picked URI:', copyErr);
        }
      }

      const newConfig: BackgroundAssetConfig = {
        type: 'custom',
        uri: persistedUri,
        overlayOpacity: backgroundAsset.overlayOpacity ?? 0.35,
        blurIntensity: backgroundAsset.blurIntensity ?? 0,
      };

      const extracted = await handleExtractFromUri(persistedUri, false);
      await setBackgroundAsset(newConfig);
      if (extracted) {
        await setCustomPalette(extracted);
      }
      await applyCustomTheme();
      const suggested = `Wallpaper theme ${themeProfiles.length + 1}`;
      setPendingThemeName(suggested);
      setPendingSavePrompt({ uri: persistedUri, palette: extracted, bg: newConfig, suggestedName: suggested });
    } catch (err) {
      console.warn('[ThemeStudio] Failed picking image:', err);
    }
  };

  const handleApplyCustomUrl = async () => {
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setExtractIsError(true);
      setExtractSuccess('Please enter a valid http:// or https:// image link.');
      return;
    }
    if (isVideoWallpaperUrl(trimmed)) {
      setExtractIsError(true);
      setExtractSuccess('Video links aren’t supported as wallpapers yet. Use a JPG, PNG, WebP, or GIF image link.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    const extracted = await handleExtractFromUri(trimmed, false);
    if (!extracted) return;

    const newConfig: BackgroundAssetConfig = {
      type: 'custom',
      uri: trimmed,
      overlayOpacity: backgroundAsset.overlayOpacity ?? 0.35,
      blurIntensity: backgroundAsset.blurIntensity ?? 0,
    };

    await setBackgroundAsset(newConfig);
    await setCustomPalette(extracted);
    await applyCustomTheme();
    const suggested = `Wallpaper theme ${themeProfiles.length + 1}`;
    setPendingThemeName(suggested);
    setPendingSavePrompt({ uri: trimmed, palette: extracted, bg: newConfig, suggestedName: suggested });
  };

  const handleSavePendingTheme = async () => {
    if (!pendingSavePrompt) return;
    const name = (pendingThemeName || pendingSavePrompt.suggestedName).trim() || `Wallpaper theme ${themeProfiles.length + 1}`;
    const newProfile: ThemeProfile = {
      id: `${Date.now()}`,
      name,
      theme: isLight ? 'light' : 'dark',
      fontChoice,
      customFontFamily,
      backgroundAsset: { ...pendingSavePrompt.bg },
      customPalette: clonePalette(pendingSavePrompt.palette ?? customPalette),
    };
    await persistProfiles([...themeProfiles, newProfile]);
    await applyCustomTheme();
    setPendingSavePrompt(null);
    setPendingThemeName('');
    setExtractSuccess(`Saved & applied “${name}”.`);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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

  const handleImportCustomFont = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const res = await DocumentPicker.getDocumentAsync({
        type: ['*/*'],
        copyToCacheDirectory: false,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const picked = res.assets[0];
      const fileName = picked.name || 'custom-font.ttf';
      const ext = fileName.toLowerCase().split('.').pop();
      if (ext === 'woff' || ext === 'woff2') {
        setFontStatusMsg('Web fonts (.woff/.woff2) aren’t supported on Android & iOS. Please pick a .ttf or .otf file.');
        setTimeout(() => setFontStatusMsg(null), 4500);
        return;
      }
      if (ext !== 'ttf' && ext !== 'otf') {
        setFontStatusMsg('Please select a valid .ttf or .otf font file');
        setTimeout(() => setFontStatusMsg(null), 3500);
        return;
      }

      setIsFontLoading(true);
      setFontStatusMsg(`Loading ${fileName}...`);

      const baseName = fileName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const customFamilyKey = `UserCustom_${baseName}`;
      if (!FileSystem.documentDirectory) throw new Error('Persistent font storage is unavailable');
      const fontUri = `${FileSystem.documentDirectory}appearance-font-${baseName}.${ext}`;
      await FileSystem.deleteAsync(fontUri, { idempotent: true });

      try {
        await FileSystem.copyAsync({ from: picked.uri, to: fontUri });
      } catch {
        const base64Data = await FileSystem.readAsStringAsync(picked.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await FileSystem.writeAsStringAsync(fontUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });
      }

      await Font.loadAsync({ [customFamilyKey]: fontUri });
      await setCustomFont(customFamilyKey, fontUri);
      setFontStatusMsg(`Imported & applied font: ${baseName}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err: unknown) {
      console.warn('[ThemeStudio] Font load error:', err);
      setFontStatusMsg(
        getErrorMessage(err, 'Could not import that font file. Try choosing a local .ttf or .otf file.')
      );
    } finally {
      setIsFontLoading(false);
      setTimeout(() => setFontStatusMsg(null), 4000);
    }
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
    setPendingSavePrompt(null);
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
    customUrl,
    setCustomUrl,
    isExtracting,
    extractSuccess,
    extractIsError,
    themeProfiles,
    profileName,
    setProfileName,
    editingProfileId,
    pendingSavePrompt,
    setPendingSavePrompt,
    pendingThemeName,
    setPendingThemeName,
    customHexInput,
    setCustomHexInput,
    colorTarget,
    setColorTarget,
    isFontLoading,
    fontStatusMsg,
    toPickerHex,
    saveThemeProfile,
    editThemeProfile,
    cancelEditProfile,
    deleteThemeProfile,
    applyThemeProfile,
    handlePickLocalImage,
    handleApplyCustomUrl,
    handleSavePendingTheme,
    handleExtractFromUri,
    handleSelectPreset,
    handleImportCustomFont,
    handleApplyCustomHex,
    handleSelectFont,
    handleSetOverlayOpacity,
    handleSetBlurIntensity,
    handleResetDefaults,
  };
}
