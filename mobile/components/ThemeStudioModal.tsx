/**
 * @file ThemeStudioModal.tsx
 * @description Interactive Appearance & Theming Studio modal for the mobile app.
 *
 * Allows users to customize:
 * 1. Typography: Modern Grotesk, Editorial Serif, Financial Monospace, and System default fonts.
 * 2. Atmospheric Backgrounds: Curated background mesh presets or custom user-uploaded wallpapers / GIFs.
 * 3. Smart Palette Extraction: Zero-native-dependency client-side quantization extracting vibrant
 *    primary, accent, card surface tint, and border accents directly from background assets.
 * 4. Element Colors Customizer: Fine-tune or override individual UI element colors.
 */

import React, { useState, useEffect } from 'react';
import {
  Image,
  View,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { ThemedText as Text, ThemedTextInput as TextInput } from './ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { usePreferences, createThemeColors, BackgroundAssetConfig } from '../context/PreferencesContext';
import * as Font from 'expo-font';
import { FontChoice } from '../constants/theme';
import {
  PresetBackground,
  ExtractedPalette,
  extractPaletteFromImageUri,
  isVideoWallpaperUrl,
  adjustBrightness,
  hasCustomGradient,
} from '../services/paletteExtractor';
import { ThemedScrollView } from './ThemedScrollbar';
import { safeStorageGet, safeStorageSet } from '../services/api';
import { getErrorMessage } from '../utils/errorMessage';
import { getCurrencySymbol } from '../services/currency';
import { TypographyTab } from './theme-studio/TypographyTab';
import { AtmosphereTab } from './theme-studio/AtmosphereTab';
import { ColorsTab, type ThemeProfile } from './theme-studio/ColorsTab';
import { themeStudioStyles as styles } from './theme-studio/styles';
import { AnimatedSheetModal, ModalHeader, PressScale } from './ui';

function buildWallpaperDestUri(documentDirectory: string, pickedUri: string): string {
  const cleanUri = pickedUri.split('?')[0].split('#')[0];
  const rawExt = cleanUri.includes('.') ? cleanUri.split('.').pop()?.toLowerCase() : 'jpg';
  const ext = rawExt && /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'jpg';
  return `${documentDirectory}appearance-wallpaper-${Date.now()}.${ext}`;
}

interface ThemeStudioModalProps {
  visible: boolean;
  onClose: () => void;
}

type StudioTab = 'typography' | 'atmosphere' | 'colors';

export const ThemeStudioModal: React.FC<ThemeStudioModalProps> = ({ visible, onClose }) => {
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

  const { width } = useWindowDimensions();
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
  const [pendingSavePrompt, setPendingSavePrompt] = useState<{
    uri: string;
    palette: ExtractedPalette | null;
    bg: BackgroundAssetConfig;
    suggestedName: string;
  } | null>(null);
  const [pendingThemeName, setPendingThemeName] = useState('');

  useEffect(() => {
    safeStorageGet('app_theme_profiles').then((stored) => {
      if (stored) {
        try { setThemeProfiles(JSON.parse(stored)); } catch { setThemeProfiles([]); }
      }
    }).catch(() => {});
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
    if (!name) { setExtractSuccess('Enter a name for this custom theme.'); return; }
    const profile: ThemeProfile = {
      id: editingProfileId || `${Date.now()}`,
      name,
      theme: isLight ? 'light' : 'dark',
      fontChoice,
      customFontFamily,
      backgroundAsset: { ...backgroundAsset },
      customPalette: customPalette
        ? {
            ...customPalette,
            ...(customPalette.paletteColors ? { paletteColors: [...customPalette.paletteColors] } : {}),
          }
        : null,
    };
    const next = editingProfileId
      ? themeProfiles.map((item) => (item.id === editingProfileId ? profile : item))
      : [...themeProfiles, profile];
    await persistProfiles(next);
    setEditingProfileId(null);
    setProfileName('');
    setExtractSuccess(`Saved custom theme “${name}”.`);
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

  const applyThemeProfile = async (profile: ThemeProfile) => {
    if (profile.customFontFamily) await setCustomFont(profile.customFontFamily);
    await setFontChoice(profile.fontChoice);
    await setBackgroundAsset(profile.backgroundAsset);
    await setCustomPalette(
      profile.customPalette
        ? {
            ...profile.customPalette,
            ...(profile.customPalette.paletteColors ? { paletteColors: [...profile.customPalette.paletteColors] } : {}),
          }
        : null
    );
    if (profile.theme && profile.theme !== theme) {
      await toggleTheme();
    }
    await applyCustomTheme();
    setExtractSuccess(`Applied custom theme “${profile.name}”.`);
  };

  // Custom Color Picker & Target States
  const [customHexInput, setCustomHexInput] = useState(c.primary);
  const [colorTarget, setColorTarget] = useState<'primary' | 'gradient' | 'accent' | 'highlight' | 'card' | 'surface'>('primary');

  // Custom Font Import States
  const [isFontLoading, setIsFontLoading] = useState(false);
  const [fontStatusMsg, setFontStatusMsg] = useState<string | null>(null);

  const isWide = width >= 640;

  const toPickerHex = (value: string) => {
    if (/^#[0-9a-f]{6}$/i.test(value)) return value;
    const rgb = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    return rgb ? `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}` : '#171A14';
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

      // Extract first so wallpaper + extracted palette commit cleanly together without a stale cloud push in between.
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

    // Validate & extract BEFORE overwriting the user's active wallpaper so invalid/HTML/video links fail safely.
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
      customPalette: pendingSavePrompt.palette
        ? {
            ...pendingSavePrompt.palette,
            ...(pendingSavePrompt.palette.paletteColors
              ? { paletteColors: [...pendingSavePrompt.palette.paletteColors] }
              : {}),
          }
        : customPalette
          ? {
              ...customPalette,
              ...(customPalette.paletteColors ? { paletteColors: [...customPalette.paletteColors] } : {}),
            }
          : null,
    };
    await persistProfiles([...themeProfiles, newProfile]);
    await applyCustomTheme();
    setPendingSavePrompt(null);
    setPendingThemeName('');
    setExtractSuccess(`Saved & applied “${name}”.`);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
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

  const handleSelectPreset = async (preset: PresetBackground) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const newConfig: BackgroundAssetConfig = {
      type: 'preset',
      presetId: preset.id,
      overlayOpacity: backgroundAsset.overlayOpacity ?? 0.35,
      blurIntensity: 0,
    };
    await setBackgroundAsset(newConfig);
    // Clearing custom palette allows preset-calibrated palette to shine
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
        // Fallback for scoped content:// URIs or Expo Go multi-experience caches where copyAsync rejects.
        const base64Data = await FileSystem.readAsStringAsync(picked.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await FileSystem.writeAsStringAsync(fontUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });
      }

      await Font.loadAsync({
        [customFamilyKey]: fontUri,
      });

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
    const basePalette = customPalette
      ? {
          ...customPalette,
          ...(customPalette.paletteColors ? { paletteColors: [...customPalette.paletteColors] } : {}),
        }
      : {
          primary: c.primary,
          primaryGradientEnd: c.primaryGradientEnd,
          accent: c.accent,
          highlight: c.highlight,
          card: c.card,
          surface: c.surface,
          borderAccent: c.borderAccent,
        };

    if (colorTarget === 'primary') {
      // The gradient follows the primary only while it is still the auto-derived shade. Once the user has picked
      // a gradient colour of their own, changing the primary must not overwrite it.
      const gradientIsCustom = hasCustomGradient(customPalette);
      await setCustomPalette({
        ...basePalette,
        primary: hex,
        primaryGradientEnd: gradientIsCustom ? basePalette.primaryGradientEnd : adjustBrightness(hex, 0.85),
        borderAccent: hex + '55',
      });
      setExtractSuccess(`Primary Brand color applied: ${hex.toUpperCase()}`);
    } else if (colorTarget === 'gradient') {
      await setCustomPalette({
        ...basePalette,
        primaryGradientEnd: hex,
      });
      setExtractSuccess(`Primary Gradient color applied: ${hex.toUpperCase()}`);
    } else if (colorTarget === 'accent') {
      await setCustomPalette({
        ...basePalette,
        accent: hex,
      });
      setExtractSuccess(`Dynamic Accent color applied: ${hex.toUpperCase()}`);
    } else if (colorTarget === 'highlight') {
      await setCustomPalette({
        ...basePalette,
        highlight: hex,
      });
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
    await setBackgroundAsset({
      ...backgroundAsset,
      overlayOpacity: opacity,
    });
    await applyCustomTheme();
  };

  const handleSetBlurIntensity = async (blur: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await setBackgroundAsset({
      ...backgroundAsset,
      blurIntensity: blur,
    });
    await applyCustomTheme();
  };

  const handleResetDefaults = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setPendingSavePrompt(null);
    await resetAppearance();
  };

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheetContainer,
        {
          backgroundColor: c.surface,
          maxWidth: isWide ? 620 : '100%',
          height: isWide ? 680 : '89%',
        },
      ]}
    >
          {/* Header */}
          <View style={[styles.headerRow, { borderBottomColor: c.border, paddingBottom: 0 }]}>
            <View style={{ flex: 1 }}>
              <ModalHeader
                colors={c}
                title="Appearance studio"
                subtitle="Fonts, wallpapers, and custom color palettes"
                icon="color-palette-outline"
                onClose={onClose}
                closeLabel="Close Studio"
              />
            </View>
          </View>

          {/* Studio Navigation Tabs */}
          <View style={[styles.tabsBar, { backgroundColor: c.inputBg }]}>
            {(
              [
                { id: 'typography', label: 'Typography', icon: 'text-outline' },
                { id: 'atmosphere', label: 'Atmosphere', icon: 'image-outline' },
                { id: 'colors', label: 'Palette', icon: 'sparkles-outline' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setActiveTab(tab.id);
                  }}
                  style={[
                    styles.tabItem,
                    isActive && { backgroundColor: c.cardTotalBg },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Studio Tab: ${tab.label}`}
                >
                  <Ionicons
                    name={tab.icon}
                    size={14}
                    color={isActive ? c.primary : c.textMuted}
                  />
                  <Text
                    style={[
                      styles.tabItemText,
                      { color: isActive ? c.text : c.textMuted, fontWeight: isActive ? '700' : '500' },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Tab Content */}
          <ThemedScrollView
            style={styles.scrollArea}
            containerStyle={{ flex: 1, width: '100%' }}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Save-as-theme prompt shown immediately after picking/extracting a wallpaper */}
            {pendingSavePrompt && (
              <Animated.View
                entering={FadeInDown.duration(220)}
                style={{
                  backgroundColor: c.cardTotalBg,
                  borderRadius: 20,
                  padding: 14,
                  marginBottom: 16,
                  gap: 10,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Image
                    source={{ uri: pendingSavePrompt.uri }}
                    style={{ width: 44, height: 44, borderRadius: 12 }}
                    resizeMode="cover"
                  />
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: '700', color: c.text }}>
                      Save this wallpaper theme?
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 5, flexWrap: 'wrap' }}>
                      {(() => {
                        const preview = pendingSavePrompt.palette
                          ? createThemeColors(theme, pendingSavePrompt.palette)
                          : c;
                        return [
                          preview.primary,
                          preview.accent,
                          preview.highlight,
                          preview.cardTotalBg,
                          preview.cardCountBg,
                          preview.card,
                        ].map((hex, i) => (
                          <View
                            key={`${hex}-${i}`}
                            style={{
                              width: 16,
                              height: 16,
                              borderRadius: 8,
                              backgroundColor: hex,
                              borderWidth: 1,
                              borderColor: c.border,
                            }}
                          />
                        ));
                      })()}
                    </View>
                  </View>
                </View>
                <TextInput
                  value={pendingThemeName}
                  onChangeText={setPendingThemeName}
                  placeholder="Theme name"
                  placeholderTextColor={c.textMuted}
                  maxLength={40}
                  style={[styles.urlInput, { backgroundColor: c.surface, color: c.text }]}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <PressScale
                    onPress={() => setPendingSavePrompt(null)}
                    style={[styles.resetButton, { flex: 1, justifyContent: 'center', backgroundColor: c.surface }]}
                    accessibilityLabel="Keep wallpaper without saving"
                  >
                    <Text style={[styles.resetButtonText, { color: c.textMuted }]}>Not now</Text>
                  </PressScale>
                  <PressScale
                    onPress={() => void handleSavePendingTheme()}
                    haptic="medium"
                    style={[styles.doneButton, { flex: 1.4, alignItems: 'center', backgroundColor: c.primary }]}
                    accessibilityLabel="Save wallpaper theme"
                  >
                    <Text style={[styles.doneButtonText, { color: c.onPrimary }]}>Save theme</Text>
                  </PressScale>
                </View>
              </Animated.View>
            )}

            {/* 1. TYPOGRAPHY TAB */}
            {activeTab === 'typography' && (
              <Animated.View key="tab-typography" entering={FadeIn.duration(180)}>
              <TypographyTab
                colors={c}
                currencySymbol={getCurrencySymbol(currency)}
                fontChoice={fontChoice}
                customFontFamily={customFontFamily}
                isFontLoading={isFontLoading}
                fontStatusMsg={fontStatusMsg}
                onSelectFont={handleSelectFont}
                onImportCustomFont={handleImportCustomFont}
              />
              </Animated.View>
            )}

            {/* 2. ATMOSPHERE TAB */}
            {activeTab === 'atmosphere' && (
              <Animated.View key="tab-atmosphere" entering={FadeIn.duration(180)}>
              <AtmosphereTab
                colors={c}
                isLight={isLight}
                backgroundAsset={backgroundAsset}
                customUrl={customUrl}
                isExtracting={isExtracting}
                extractSuccess={extractSuccess}
                extractIsError={extractIsError}
                onSelectPreset={handleSelectPreset}
                onPickLocalImage={handlePickLocalImage}
                onChangeCustomUrl={setCustomUrl}
                onApplyCustomUrl={handleApplyCustomUrl}
                onSetOverlayOpacity={handleSetOverlayOpacity}
                onSetBlurIntensity={handleSetBlurIntensity}
                onExtractFromUri={handleExtractFromUri}
              />
              </Animated.View>
            )}

            {/* 3. ELEMENT COLORS TAB */}
            {activeTab === 'colors' && (
              <Animated.View key="tab-colors" entering={FadeIn.duration(180)}>
              <ColorsTab
                colors={c}
                isLight={isLight}
                customPalette={customPalette}
                themeProfiles={themeProfiles}
                profileName={profileName}
                editingProfileId={editingProfileId}
                colorTarget={colorTarget}
                customHexInput={customHexInput}
                extractSuccess={extractSuccess}
                toPickerHex={toPickerHex}
                onChangeProfileName={setProfileName}
                onSaveProfile={saveThemeProfile}
                onCancelEditProfile={cancelEditProfile}
                onApplyProfile={(profile) => void applyThemeProfile(profile)}
                onEditProfile={editThemeProfile}
                onDeleteProfile={(profile) => void deleteThemeProfile(profile)}
                onSelectColorTarget={(target, hex) => {
                  setColorTarget(target);
                  setCustomHexInput(hex);
                }}
                onChangeCustomHex={setCustomHexInput}
                onApplyCustomHex={(hexOverride) => void handleApplyCustomHex(hexOverride)}
                onToggleTheme={toggleTheme}
              />
              </Animated.View>
            )}
          </ThemedScrollView>

          {/* Footer Actions */}
          <View style={[styles.footerRow, { borderTopColor: c.border }]}>
            <PressScale
              onPress={handleResetDefaults}
              style={[styles.resetButton, { backgroundColor: c.inputBg }]}
              accessibilityLabel="Reset appearance to defaults"
            >
              <Ionicons name="refresh-outline" size={15} color={c.textMuted} />
              <Text style={[styles.resetButtonText, { color: c.textMuted }]}>Reset</Text>
            </PressScale>

            <PressScale
              onPress={async () => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                await applyCustomTheme();
                onClose();
              }}
              style={[styles.doneButton, { backgroundColor: c.primary }]}
              accessibilityLabel="Done"
            >
              <Text style={[styles.doneButtonText, { color: c.onPrimary }]}>Done</Text>
            </PressScale>
          </View>
    </AnimatedSheetModal>
  );
};
