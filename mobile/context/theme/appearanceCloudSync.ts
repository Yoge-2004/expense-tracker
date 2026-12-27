/**
 * @module context/appearanceCloudSync
 * @description Bidirectional appearance cloud-sync payload builder and remote-state parser
 * used by `PreferencesContext`.
 */

import * as Font from 'expo-font';
import { apiRequest, getSession, persistSavedTheme, safeStorageSet } from '../../services/api';
import { Colors, FontChoice } from '../../constants/theme';
import { ExtractedPalette, PRESET_BACKGROUNDS } from '../../services/palette/paletteExtractor';
import { cloudUriToLocalWallpaper, wallpaperToCloudUri } from '../../utils/wallpaperSync';

export interface BackgroundAssetConfig {
  type: 'preset' | 'custom' | 'none';
  presetId?: string;
  uri?: string;
  overlayOpacity: number; // 0.0 - 0.9
  blurIntensity?: number; // 0 - 20
}

export interface AppearanceSnapshot {
  fontChoice: FontChoice;
  customFontFamily: string | null;
  backgroundAsset: BackgroundAssetConfig;
  customPalette: ExtractedPalette | null;
  theme: 'dark' | 'light';
}

export interface CloudAppearancePayload {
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

const VALID_FONT_CHOICES: readonly string[] = ['grotesk', 'fraunces', 'mono', 'system', 'custom'];

const DEFAULT_PRIMARY_COLORS = [
  '#c79a3e', '#d4af37', '#e0b454', '#fafafa', '#111113', '#f5f4f0',
  '#181816', '#0f766e', '#36c2b0', '#1456d9', '#72a4ff', '#6d3b5e', '#daa5cb',
];
const DEFAULT_ACCENT_COLORS = [
  '#a23e32', '#e74c3c', '#fb7185', '#a1a1aa', '#52525b', '#f0645c',
  '#c0392b', '#b45309', '#e59a4b', '#1456d9', '#72a4ff', '#8e6546', '#d2aa87',
];
const DEFAULT_HIGHLIGHT_COLORS = [
  '#4c7a78', '#0ea5e9', '#38bdf8', '#d4d4d8', '#3f3f46', '#59b4aa',
  '#2a6f68', '#0e7490', '#5bc0de', '#0a7b52', '#34d399',
];

/** Serializes the current appearance snapshot and PUTs it to `/users/{id}/appearance`. */
export async function pushAppearanceSnapshotToCloud(snap: AppearanceSnapshot): Promise<void> {
  const session = await getSession();
  if (!session || !session.userId) return;

  const basePresetId =
    String(snap.backgroundAsset?.presetId || 'default').replace(/_(light|dark)$/i, '') || 'default';
  const modeSuffix = snap.theme === 'light' ? 'light' : 'dark';
  const preset =
    PRESET_BACKGROUNDS.find((p) => p.id === basePresetId) || PRESET_BACKGROUNDS[0];
  const activePal =
    snap.customPalette ?? (snap.theme === 'light' ? preset.lightPalette : preset.darkPalette);

  const isCustomWallpaper = snap.backgroundAsset?.type === 'custom' && !!snap.backgroundAsset.uri;
  const cloudWallpaperUri = isCustomWallpaper
    ? await wallpaperToCloudUri(snap.backgroundAsset?.uri)
    : '';
  const wallpaperUnsyncable = isCustomWallpaper && cloudWallpaperUri === null;

  const payload = {
    fontChoice: snap.fontChoice,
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
}

export interface RemoteAppearanceCallbacks {
  setFontChoiceState: (font: FontChoice) => void;
  setCustomFontFamilyState: (family: string | null) => void;
  setTheme: (updater: (prev: 'dark' | 'light') => 'dark' | 'light') => void;
  setCustomPaletteState: (palette: ExtractedPalette | null) => void;
  setBackgroundAssetState: (bg: BackgroundAssetConfig) => void;
  setIsCustomApplied: (applied: boolean) => void;
}

/** Applies a pulled cloud appearance payload to local state and AsyncStorage. */
export async function applyRemoteAppearancePayload(
  remote: CloudAppearancePayload,
  localSnap: AppearanceSnapshot,
  callbacks: RemoteAppearanceCallbacks
): Promise<void> {
  const nextFontChoice: FontChoice =
    remote.fontChoice && VALID_FONT_CHOICES.includes(remote.fontChoice)
      ? (remote.fontChoice as FontChoice)
      : 'fraunces';

  if (remote.fontChoice && VALID_FONT_CHOICES.includes(remote.fontChoice)) {
    callbacks.setFontChoiceState(nextFontChoice);
    safeStorageSet('app_font_choice', nextFontChoice).catch(() => {});
  }
  if (nextFontChoice === 'custom' && remote.customFontFamily) {
    callbacks.setCustomFontFamilyState(remote.customFontFamily);
    safeStorageSet('app_custom_font_family', remote.customFontFamily).catch(() => {});
    if (remote.customFontData) {
      try {
        await Font.loadAsync({ [remote.customFontFamily]: remote.customFontData });
        safeStorageSet('app_custom_font_uri', remote.customFontData).catch(() => {});
      } catch (fontErr) {
        console.warn('[PreferencesContext] Remote custom font load skipped:', fontErr);
      }
    }
  } else {
    callbacks.setCustomFontFamilyState(null);
    safeStorageSet('app_custom_font_family', '').catch(() => {});
    safeStorageSet('app_custom_font_uri', '').catch(() => {});
  }

  const presetMatch = remote.presetId
    ? String(remote.presetId).match(/^([a-z0-9-]+?)(?:_(light|dark))?$/i)
    : null;
  const remoteBasePreset = presetMatch?.[1] || 'default';
  const remoteMode: 'light' | 'dark' | null =
    presetMatch?.[2] === 'light' || presetMatch?.[2] === 'dark'
      ? (presetMatch[2].toLowerCase() as 'light' | 'dark')
      : remote.surface === '#f3efe6' || remote.surface === '#FFFFFF' || remote.surface === 'light'
        ? 'light'
        : null;

  if (remoteMode) {
    callbacks.setTheme((prev) => (prev === remoteMode ? prev : remoteMode));
    persistSavedTheme(remoteMode).catch(() => {});
  }

  const remoteIsDefaultPalette =
    remoteBasePreset === 'default' &&
    (!remote.primaryColor || DEFAULT_PRIMARY_COLORS.includes(String(remote.primaryColor).toLowerCase())) &&
    (!remote.accentColor || DEFAULT_ACCENT_COLORS.includes(String(remote.accentColor).toLowerCase())) &&
    (!remote.highlightColor || DEFAULT_HIGHLIGHT_COLORS.includes(String(remote.highlightColor).toLowerCase()));

  if (remote.primaryColor && !remoteIsDefaultPalette) {
    const fallbackColors = Colors[remoteMode ?? localSnap.theme];
    const localPal = localSnap.customPalette;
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
      ...(samePaletteColors && localPal?.paletteColors?.length ? { paletteColors: localPal.paletteColors } : {}),
    };
    callbacks.setCustomPaletteState(pal);
    safeStorageSet('app_custom_palette', JSON.stringify(pal)).catch(() => {});
  } else if ('primaryColor' in remote && (!remote.primaryColor || remoteIsDefaultPalette)) {
    callbacks.setCustomPaletteState(null);
    safeStorageSet('app_custom_palette', '').catch(() => {});
  }

  let appliedCustomWallpaper = false;
  const remoteType = (remote.wallpaperType as 'preset' | 'custom' | 'none') || 'preset';
  if (remote.wallpaperType) {
    const localUri = remoteType === 'custom' ? await cloudUriToLocalWallpaper(remote.wallpaperUri) : undefined;
    if (remoteType !== 'custom' || localUri) {
      appliedCustomWallpaper = remoteType === 'custom' && !!localUri;
      const bg: BackgroundAssetConfig = {
        type: remoteType,
        presetId: remoteBasePreset,
        uri: localUri,
        overlayOpacity: typeof remote.overlayOpacity === 'number' ? remote.overlayOpacity : 0.35,
        blurIntensity: typeof remote.blurIntensity === 'number' ? remote.blurIntensity : 0,
      };
      callbacks.setBackgroundAssetState(bg);
      safeStorageSet('app_bg_asset', JSON.stringify(bg)).catch(() => {});
    }
  }

  const hasNonDefaultAppearance =
    appliedCustomWallpaper ||
    remoteType === 'none' ||
    remoteBasePreset !== 'default' ||
    !remoteIsDefaultPalette ||
    (nextFontChoice !== 'fraunces' && nextFontChoice !== 'grotesk');

  if (hasNonDefaultAppearance) {
    callbacks.setIsCustomApplied(true);
    safeStorageSet('app_custom_applied', 'true').catch(() => {});
  } else if (
    remoteType === 'preset' &&
    remoteBasePreset === 'default' &&
    remoteIsDefaultPalette &&
    (nextFontChoice === 'fraunces' || nextFontChoice === 'grotesk')
  ) {
    callbacks.setIsCustomApplied(false);
    safeStorageSet('app_custom_applied', 'false').catch(() => {});
  }
}
