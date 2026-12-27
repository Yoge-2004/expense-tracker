/**
 * @module hooks/useThemeProfiles
 * @description Manages saved custom theme profiles and pending wallpaper-save prompts
 * for the Appearance Studio.
 */

import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import type { BackgroundAssetConfig } from '../../context/theme/PreferencesContext';
import type { FontChoice } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/palette/paletteExtractor';
import { safeStorageGet, safeStorageSet } from '../../services/api';
import type { ThemeProfile } from '../../components/theme-studio/ColorsTab';

export interface PendingSavePrompt {
  uri: string;
  palette: ExtractedPalette | null;
  bg: BackgroundAssetConfig;
  suggestedName: string;
}

export function clonePalette(palette: ExtractedPalette | null): ExtractedPalette | null {
  if (!palette) return null;
  return {
    ...palette,
    ...(palette.paletteColors ? { paletteColors: [...palette.paletteColors] } : {}),
  };
}

interface UseThemeProfilesParams {
  theme: string;
  isLight: boolean;
  fontChoice: FontChoice;
  customFontFamily: string | null;
  backgroundAsset: BackgroundAssetConfig;
  customPalette: ExtractedPalette | null;
  toggleTheme: () => Promise<void>;
  setFontChoice: (font: FontChoice) => Promise<void>;
  setCustomFont: (family: string, uri?: string) => Promise<void>;
  setBackgroundAsset: (config: BackgroundAssetConfig) => Promise<void>;
  setCustomPalette: (palette: ExtractedPalette | null) => Promise<void>;
  applyCustomTheme: () => Promise<void>;
  setExtractSuccess: (msg: string | null) => void;
}

/** Manages CRUD persistence and pending save prompts for saved Appearance Studio theme profiles. */
export function useThemeProfiles({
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
}: UseThemeProfilesParams) {
  const [themeProfiles, setThemeProfiles] = useState<ThemeProfile[]>([]);
  const [profileName, setProfileName] = useState('');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [pendingSavePrompt, setPendingSavePrompt] = useState<PendingSavePrompt | null>(null);
  const [pendingThemeName, setPendingThemeName] = useState('');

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

  const persistProfiles = async (profiles: ThemeProfile[]) => {
    setThemeProfiles(profiles);
    await safeStorageSet('app_theme_profiles', JSON.stringify(profiles));
  };

  const queuePendingSave = (uri: string, palette: ExtractedPalette | null, bg: BackgroundAssetConfig) => {
    const suggested = `Wallpaper theme ${themeProfiles.length + 1}`;
    setPendingThemeName(suggested);
    setPendingSavePrompt({ uri, palette, bg, suggestedName: suggested });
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

  const handleSavePendingTheme = async () => {
    if (!pendingSavePrompt) return;
    const name = (pendingThemeName || pendingSavePrompt.suggestedName).trim()
      || `Wallpaper theme ${themeProfiles.length + 1}`;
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

  return {
    themeProfiles,
    profileName,
    setProfileName,
    editingProfileId,
    pendingSavePrompt,
    setPendingSavePrompt,
    pendingThemeName,
    setPendingThemeName,
    queuePendingSave,
    saveThemeProfile,
    applyThemeProfile,
    editThemeProfile,
    cancelEditProfile,
    deleteThemeProfile,
    handleSavePendingTheme,
  };
}
