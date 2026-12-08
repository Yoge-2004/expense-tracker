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
  Modal,
  StyleSheet,
  View,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { ThemedTextInput as TextInput , ThemedText as Text } from './ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { usePreferences, BackgroundAssetConfig } from '../context/PreferencesContext';
import * as Font from 'expo-font';
import { FontChoice, CategoryPalette } from '../constants/theme';
import {
  PRESET_BACKGROUNDS,
  PresetBackground,
  extractPaletteFromImageUri,
  ExtractedPalette,
  adjustBrightness,
  hasCustomGradient,
} from '../services/paletteExtractor';
import { ThemedScrollView } from './ThemedScrollbar';
import { safeStorageGet, safeStorageSet } from '../services/api';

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
type ThemeProfile = {
  id: string;
  name: string;
  fontChoice: FontChoice;
  customFontFamily: string | null;
  backgroundAsset: BackgroundAssetConfig;
  customPalette: ExtractedPalette | null;
  theme?: 'dark' | 'light';
};

export const ThemeStudioModal: React.FC<ThemeStudioModalProps> = ({ visible, onClose }) => {
  const {
    theme,
    toggleTheme,
    fontChoice,
    setFontChoice,
    customFontFamily,
    setCustomFont,
    backgroundAsset,
    setBackgroundAsset,
    customPalette,
    setCustomPalette,
    isCustomApplied,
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
  const [themeProfiles, setThemeProfiles] = useState<ThemeProfile[]>([]);
  const [profileName, setProfileName] = useState('');
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);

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
      fontChoice,
      customFontFamily,
      backgroundAsset: { ...backgroundAsset },
      customPalette: customPalette ? { ...customPalette } : null,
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
    await setCustomPalette(profile.customPalette);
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

      await setBackgroundAsset(newConfig);
      await handleExtractFromUri(persistedUri);
      await applyCustomTheme();
    } catch (err) {
      console.warn('[ThemeStudio] Failed picking image:', err);
    }
  };

  const handleApplyCustomUrl = async () => {
    const trimmed = customUrl.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setExtractSuccess('Please enter a valid http:// or https:// image URL.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    const newConfig: BackgroundAssetConfig = {
      type: 'custom',
      uri: trimmed,
      overlayOpacity: backgroundAsset.overlayOpacity ?? 0.35,
      blurIntensity: backgroundAsset.blurIntensity ?? 0,
    };

    await setBackgroundAsset(newConfig);
    await handleExtractFromUri(trimmed);
    await applyCustomTheme();
  };

  const handleExtractFromUri = async (uri: string): Promise<boolean> => {
    try {
      setIsExtracting(true);
      setExtractSuccess(null);
      const palette = await extractPaletteFromImageUri(uri, isLight);
      await setCustomPalette(palette);
      setExtractSuccess('Colors harmonized from wallpaper!');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return true;
    } catch (err) {
      console.warn('[ThemeStudio] Extraction failed:', err);
      setExtractSuccess(err instanceof Error ? err.message : 'Could not extract colors from this image.');
      return false;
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
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const picked = res.assets[0];
      const fileName = picked.name || 'custom-font.ttf';
      const ext = fileName.toLowerCase().split('.').pop();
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
      await FileSystem.copyAsync({ from: picked.uri, to: fontUri });

      await Font.loadAsync({
        [customFamilyKey]: fontUri,
      });

      await setCustomFont(customFamilyKey, fontUri);
      setFontStatusMsg(`Imported & applied font: ${baseName}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err: unknown) {
      console.warn('[ThemeStudio] Font load error:', err);
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setFontStatusMsg(`Failed to import font: ${msg}`);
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
    const basePalette = customPalette || {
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

  const handleResetDefaults = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    await resetAppearance();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: c.card,
              borderColor: c.borderAccent,
              maxWidth: isWide ? 620 : '100%',
              height: isWide ? 680 : '88%',
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.headerRow, { borderBottomColor: c.border }]}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="color-palette-outline" size={20} color={c.primary} />
                <Text style={[styles.title, { color: c.text }]}>Appearance & Studio</Text>
              </View>
              <Text style={[styles.subtitle, { color: c.textMuted }]}>
                Typography, custom atmospheres & dynamic extracted palettes
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={[styles.closeBtn, { backgroundColor: c.inputBg }]}
              accessibilityRole="button"
              accessibilityLabel="Close Studio"
            >
              <Ionicons name="close" size={18} color={c.text} />
            </TouchableOpacity>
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
                    isActive && { backgroundColor: c.card, borderColor: c.primary, borderWidth: 1 },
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
            {/* 1. TYPOGRAPHY TAB */}
            {activeTab === 'typography' && (
              <View style={styles.sectionWrap}>
                <Text style={[styles.sectionHeading, { color: c.text }]}>Font Family Selection</Text>
                <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
                  Choose the typographic personality that fits your financial workflow:
                </Text>

                <View style={styles.fontCardsList}>
                  {(
                    [
                      {
                        id: 'grotesk',
                        name: 'Modern Grotesk',
                        sub: 'Hanken Grotesk · Clean, crisp, high-density sans-serif',
                        sample: '₹1,234.50 · Grotesk sans-serif typography preview',
                        fontFamily: 'HankenGrotesk_600SemiBold',
                      },
                      {
                        id: 'fraunces',
                        name: 'Editorial Serif',
                        sub: 'Fraunces · High-contrast serif typography',
                        sample: '₹1,234.50 · Editorial serif typography preview',
                        fontFamily: 'Fraunces_600SemiBold',
                      },
                      {
                        id: 'mono',
                        name: 'Financial Monospace',
                        sub: 'IBM Plex Mono · Columnar accounting & tabular digits',
                        sample: '₹1,234.50 · 0123456789 monospace digits',
                        fontFamily: 'IBMPlexMono_600SemiBold',
                      },
                      {
                        id: 'system',
                        name: 'System Default',
                        sub: 'Platform Standard · Native iOS SF Pro / Android Roboto',
                        sample: '₹1,234.50 · System default font family',
                        fontFamily: Platform.select({ ios: 'System', android: 'Roboto' }),
                      },
                    ] as const
                  ).map((f) => {
                    const isSelected = fontChoice === f.id;
                    return (
                      <TouchableOpacity
                        key={f.id}
                        activeOpacity={0.8}
                        onPress={() => handleSelectFont(f.id)}
                        style={[
                          styles.fontCard,
                          {
                            backgroundColor: c.card,
                            borderColor: isSelected ? c.primary : c.border,
                            borderWidth: isSelected ? 2 : 1,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Font: ${f.name}`}
                      >
                        <View style={styles.fontCardHeader}>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.fontCardTitle, { color: c.text }]}>{f.name}</Text>
                            <Text style={[styles.fontCardSub, { color: c.textMuted }]}>{f.sub}</Text>
                          </View>
                          {isSelected && (
                            <View style={[styles.checkBadge, { backgroundColor: c.primary }]}>
                              <Ionicons name="checkmark" size={14} color={c.onPrimary} />
                            </View>
                          )}
                        </View>
                        <View style={[styles.sampleBox, { backgroundColor: c.inputBg }]}>
                          <Text
                            style={[
                              styles.sampleText,
                              { color: c.text, fontFamily: f.fontFamily || undefined },
                            ]}
                          >
                            {f.sample}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Outsourced Custom Font Import */}
                <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
                  OUTSOURCED / CUSTOM FONT IMPORT (.TTF / .OTF)
                </Text>
                <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
                    Exported fonts from Google Fonts, Adobe, or your design agency can be imported directly into the mobile app runtime.
                  </Text>

                  {customFontFamily && (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => handleSelectFont('custom')}
                      style={[
                        styles.fontCard,
                        {
                          backgroundColor: c.inputBg,
                          borderColor: fontChoice === 'custom' ? c.primary : c.border,
                          borderWidth: fontChoice === 'custom' ? 2 : 1,
                        },
                      ]}
                    >
                      <View style={styles.fontCardHeader}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.fontCardTitle, { color: c.text }]}>
                            {customFontFamily.replace('UserCustom_', '')} (Imported)
                          </Text>
                          <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
                            Active outsourced font family loaded into memory
                          </Text>
                        </View>
                        {fontChoice === 'custom' && (
                          <View style={[styles.checkBadge, { backgroundColor: c.primary }]}>
                            <Ionicons name="checkmark" size={14} color={c.onPrimary} />
                          </View>
                        )}
                      </View>
                      <View style={[styles.sampleBox, { backgroundColor: c.card }]}>
                        <Text style={[styles.sampleText, { color: c.text, fontFamily: customFontFamily || undefined }]}>
                          ₹1,234.50 · Custom font typography preview
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={handleImportCustomFont}
                    disabled={isFontLoading}
                    style={[styles.uploadButton, { backgroundColor: c.primary }]}
                    accessibilityRole="button"
                    accessibilityLabel="Import Custom Font File from Device"
                  >
                    {isFontLoading ? (
                      <ActivityIndicator size="small" color={c.onPrimary} />
                    ) : (
                      <Ionicons name="folder-open-outline" size={16} color={c.onPrimary} />
                    )}
                    <Text style={[styles.uploadButtonText, { color: c.onPrimary }]}>
                      {isFontLoading ? 'Loading Font...' : 'Import Font File from Device (.ttf / .otf)'}
                    </Text>
                  </TouchableOpacity>

                  {fontStatusMsg && (
                    <Text style={[styles.successBanner, { color: fontStatusMsg.includes('Failed') || fontStatusMsg.includes('valid') ? c.accent : c.success }]}>
                      {fontStatusMsg}
                    </Text>
                  )}
                </View>
              </View>
            )}

            {/* 2. ATMOSPHERE TAB */}
            {activeTab === 'atmosphere' && (
              <View style={styles.sectionWrap}>
                <Text style={[styles.sectionHeading, { color: c.text }]}>Atmospheric Wallpaper & Presets</Text>
                <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
                  Select from crafted ambient presets or upload a custom image/GIF wallpaper:
                </Text>

                {/* Preset Themes Carousel */}
                <Text style={[styles.subSectionTitle, { color: c.textMuted }]}>CURATED PRESETS</Text>
                <View style={styles.presetsGrid}>
                  {PRESET_BACKGROUNDS.map((preset) => {
                    const isSelected =
                      backgroundAsset.type === 'preset' &&
                      (backgroundAsset.presetId === preset.id ||
                        (!backgroundAsset.presetId && preset.id === 'default'));

                    return (
                      <TouchableOpacity
                        key={preset.id}
                        activeOpacity={0.8}
                        onPress={() => handleSelectPreset(preset)}
                        style={[
                          styles.presetCard,
                          {
                            backgroundColor: c.card,
                            borderColor: isSelected ? c.primary : c.border,
                            borderWidth: isSelected ? 2 : 1,
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Preset: ${preset.name}`}
                      >
                        <View
                          style={[
                            styles.presetThumb,
                            { backgroundColor: preset.previewBg },
                          ]}
                        >
                          <View
                            style={[
                              styles.thumbOrb,
                              { backgroundColor: preset.previewPrimary + '80', left: 4, top: 4 },
                            ]}
                          />
                          <View
                            style={[
                              styles.thumbOrb,
                              { backgroundColor: preset.previewAccent + '80', right: 4, bottom: 4 },
                            ]}
                          />
                          {isSelected && (
                            <View style={[styles.checkCircle, { backgroundColor: c.primary }]}>
                              <Ionicons name="checkmark" size={12} color={c.onPrimary} />
                            </View>
                          )}
                        </View>
                        <Text style={[styles.presetName, { color: c.text }]} numberOfLines={1}>
                          {preset.name}
                        </Text>
                        <Text style={[styles.presetSub, { color: c.textMuted }]} numberOfLines={1}>
                          {preset.subtitle}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Custom Wallpaper Section */}
                <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
                  CUSTOM WALLPAPER / GIF ASSET
                </Text>

                <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  {backgroundAsset.type === 'custom' && backgroundAsset.uri && (
                    <View style={styles.previewContainer}>
                      <Image
                        source={{ uri: backgroundAsset.uri }}
                        style={styles.previewImage}
                        resizeMode="cover"
                      />
                      <View
                        style={[
                          StyleSheet.absoluteFill,
                          {
                            backgroundColor: isLight ? '#FFFFFF' : '#000000',
                            opacity: backgroundAsset.overlayOpacity ?? 0.35,
                          },
                        ]}
                      />
                      <View style={styles.previewBadge}>
                        <Ionicons name="image" size={12} color="#FFF" />
                        <Text style={styles.previewBadgeText}>Active Wallpaper</Text>
                      </View>
                    </View>
                  )}

                  <View style={{ gap: 10 }}>
                    <Text style={[styles.fontCardSub, { color: c.textMuted }]}>Choose an image to open the crop editor, then move and resize the crop area freely.</Text>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={handlePickLocalImage}
                      style={[styles.uploadButton, { backgroundColor: c.primary }]}
                      accessibilityRole="button"
                      accessibilityLabel="Pick Wallpaper from Device"
                    >
                      <Ionicons name="cloud-upload-outline" size={16} color={c.onPrimary} />
                      <Text style={[styles.uploadButtonText, { color: c.onPrimary }]}>
                        Pick Image / Wallpaper from Device
                      </Text>
                    </TouchableOpacity>

                    {/* Direct Image/GIF URL Input */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      <TextInput
                        value={customUrl}
                        onChangeText={setCustomUrl}
                        placeholder="Or enter image / GIF URL..."
                        placeholderTextColor={c.textMuted}
                        style={[
                          styles.urlInput,
                          { backgroundColor: c.inputBg, color: c.text, borderColor: c.inputBorder },
                        ]}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <TouchableOpacity
                        onPress={handleApplyCustomUrl}
                        disabled={!customUrl.trim()}
                        style={[
                          styles.applyUrlBtn,
                          { backgroundColor: customUrl.trim() ? c.cardHover : c.inputBg },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Apply URL"
                      >
                        <Ionicons name="arrow-forward" size={16} color={customUrl.trim() ? c.primary : c.textMuted} />
                      </TouchableOpacity>
                    </View>

                    {/* Overlay Dimming Level */}
                    <Text style={[styles.dimmerLabel, { color: c.textMuted }]}>
                      WALLPAPER OVERLAY OPACITY
                    </Text>
                    <View style={styles.dimmerRow}>
                      {[0.15, 0.3, 0.45, 0.6, 0.75].map((val) => {
                        const isCurrent = Math.abs((backgroundAsset.overlayOpacity ?? 0.35) - val) < 0.08;
                        return (
                          <TouchableOpacity
                            key={val}
                            onPress={() => handleSetOverlayOpacity(val)}
                            style={[
                              styles.dimmerChip,
                              {
                                backgroundColor: isCurrent ? c.primary : c.inputBg,
                                borderColor: isCurrent ? c.primary : c.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dimmerChipText,
                                { color: isCurrent ? (c.onPrimary) : c.text },
                              ]}
                            >
                              {Math.round(val * 100)}%
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {backgroundAsset.uri && (
                      <TouchableOpacity
                        onPress={() => handleExtractFromUri(backgroundAsset.uri!)}
                        disabled={isExtracting}
                        style={[
                          styles.extractActionBtn,
                          { backgroundColor: c.fillSubtle, borderColor: c.primary },
                        ]}
                      >
                        {isExtracting ? (
                          <ActivityIndicator size="small" color={c.primary} />
                        ) : (
                          <Ionicons name="color-wand-outline" size={16} color={c.primary} />
                        )}
                        <Text style={[styles.extractActionText, { color: c.primary }]}>
                          {isExtracting ? 'Extracting Vibrant Palette...' : 'Re-Extract Colors from Wallpaper'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {extractSuccess && (
                      <Text style={[styles.successBanner, { color: c.success }]}>
                        {extractSuccess}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            )}

            {/* 3. ELEMENT COLORS TAB */}
            {activeTab === 'colors' && (
              <View style={styles.sectionWrap}>
                <Text style={[styles.sectionHeading, { color: c.text }]}>Element Colors & Palette</Text>
                <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
                  Harmonized element colors extracted from the background and active theme:
                </Text>

                {/* Custom Themes Management (Decoupled from Dark/Light Mode) */}
                <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Ionicons name="color-palette-outline" size={16} color={c.primary} />
                      <Text style={[styles.subSectionTitle, { color: c.text, marginTop: 0 }]}>SAVED CUSTOM THEMES</Text>
                    </View>
                    <Text style={{ fontSize: 11, color: c.textMuted }}>{themeProfiles.length} Saved</Text>
                  </View>
                  <Text style={[styles.fontCardSub, { color: c.textMuted, marginBottom: 12 }]}>
                    Store custom themes with full CRUD operations. Custom themes preserve your wallpaper, surface tints, palette colors, and typography independently of light/dark mode.
                  </Text>

                  {/* Create / Update Input Row */}
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <TextInput
                      value={profileName}
                      onChangeText={setProfileName}
                      placeholder="Theme name (e.g. Neon Cyber, Emerald Oasis)"
                      placeholderTextColor={c.textMuted}
                      maxLength={40}
                      style={[styles.urlInput, { flex: 1, backgroundColor: c.inputBg, color: c.text, borderColor: c.inputBorder }]}
                    />
                    <TouchableOpacity onPress={saveThemeProfile} style={[styles.applyHexBtn, { backgroundColor: c.primary }]}>
                      <Ionicons name={editingProfileId ? 'checkmark' : 'add'} size={15} color={c.onPrimary} />
                      <Text style={[styles.applyHexBtnText, { color: c.onPrimary }]}>{editingProfileId ? 'Update' : 'Save Theme'}</Text>
                    </TouchableOpacity>
                    {editingProfileId && (
                      <TouchableOpacity onPress={cancelEditProfile} style={[styles.applyHexBtn, { backgroundColor: c.inputBg, borderColor: c.border, borderWidth: 1 }]}>
                        <Ionicons name="close" size={15} color={c.textMuted} />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Themes List (Read / List, Update, Delete, Apply) */}
                  {themeProfiles.length === 0 ? (
                    <View style={{ paddingVertical: 12, alignItems: 'center' }}>
                      <Text style={[styles.fontCardSub, { color: c.textMuted, textAlign: 'center' }]}>
                        No custom themes created yet. Customize your colors, wallpaper, and fonts above, give it a name, and tap Save Theme.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 8, marginTop: 10 }}>
                      {themeProfiles.map((profile) => {
                        const pColors = profile.customPalette;
                        const dots = [
                          pColors?.primary || c.primary,
                          pColors?.accent || c.accent,
                          pColors?.highlight || c.highlight,
                          pColors?.card || c.card,
                        ];
                        const bgLabel = profile.backgroundAsset.type === 'custom'
                          ? 'Wallpaper'
                          : profile.backgroundAsset.type === 'preset'
                          ? (profile.backgroundAsset.presetId || 'Preset')
                          : 'Solid';

                        return (
                          <View
                            key={profile.id}
                            style={{
                              backgroundColor: c.inputBg,
                              borderRadius: 12,
                              padding: 10,
                              borderWidth: 1,
                              borderColor: editingProfileId === profile.id ? c.primary : c.border,
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                            }}
                          >
                            <View style={{ flex: 1, gap: 4 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={[styles.fontCardTitle, { color: c.text, fontSize: 14 }]}>
                                  {profile.name}
                                </Text>
                                <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
                                  {dots.map((hex, dotIdx) => (
                                    <View
                                      key={dotIdx}
                                      style={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: 5,
                                        backgroundColor: hex,
                                        borderWidth: 1,
                                        borderColor: 'rgba(0,0,0,0.15)',
                                      }}
                                    />
                                  ))}
                                </View>
                              </View>
                              <Text style={[styles.fontCardSub, { color: c.textMuted, fontSize: 11 }]}>
                                {bgLabel} · {profile.fontChoice}
                              </Text>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                              <TouchableOpacity
                                onPress={() => void applyThemeProfile(profile)}
                                style={[styles.dimmerChip, { backgroundColor: c.primary, borderColor: c.primary, paddingHorizontal: 10, paddingVertical: 5 }]}
                                accessibilityLabel={`Apply theme ${profile.name}`}
                              >
                                <Text style={[styles.dimmerChipText, { color: c.onPrimary, fontWeight: '700' }]}>Apply</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => editThemeProfile(profile)}
                                style={[styles.dimmerChip, { backgroundColor: c.card, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 5 }]}
                                accessibilityLabel={`Edit theme ${profile.name}`}
                              >
                                <Ionicons name="pencil-outline" size={13} color={c.text} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                onPress={() => void deleteThemeProfile(profile)}
                                style={[styles.dimmerChip, { backgroundColor: c.danger + '18', borderColor: c.danger + '40', paddingHorizontal: 8, paddingVertical: 5 }]}
                                accessibilityLabel={`Delete theme ${profile.name}`}
                              >
                                <Ionicons name="trash-outline" size={13} color={c.danger} />
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>

                {/* Swatches Grid (Tap to Select Target & Inspect) */}
                <View style={styles.swatchesCard}>
                  {[
                      { label: 'Primary Brand', hex: c.primary, role: 'Buttons, totals, active navigation', targetKey: 'primary' as const },
                    { label: 'Primary Gradient', hex: c.primaryGradientEnd, role: 'Shaded surfaces & card gradients', targetKey: 'gradient' as const },
                    { label: 'Dynamic Accent', hex: c.accent, role: 'Outflows, warnings, negative cash flow', targetKey: 'accent' as const },
                    { label: 'Highlight Glow', hex: c.highlight, role: 'Tags, streaks, ambient aura orbs', targetKey: 'highlight' as const },
                      { label: 'Card Surface', hex: customPalette?.card || c.card, role: 'Cards and grouped panels', targetKey: 'card' as const },
                      { label: 'App Surface', hex: customPalette?.surface || c.surface, role: 'Screen and page surface', targetKey: 'surface' as const },
                  ].map((swatch, idx) => {
                    const isTarget = colorTarget === swatch.targetKey;
                    return (
                      <TouchableOpacity
                        key={idx}
                        activeOpacity={0.8}
                        onPress={() => {
                          setColorTarget(swatch.targetKey);
                          setCustomHexInput(toPickerHex(swatch.hex));
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        }}
                        style={[
                          styles.swatchRow,
                          {
                            backgroundColor: c.card,
                            borderColor: isTarget ? c.primary : c.border,
                            borderWidth: isTarget ? 1.5 : 1,
                          },
                        ]}
                      >
                        <View style={[styles.swatchColorBox, { backgroundColor: swatch.hex }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.swatchTitle, { color: c.text }]}>{swatch.label}</Text>
                          <Text style={[styles.swatchRole, { color: c.textMuted }]}>{swatch.role}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 2 }}>
                          <Text style={[styles.swatchHex, { color: isTarget ? c.primary : c.textMuted }]}>
                            {swatch.hex.toUpperCase()}
                          </Text>
                          {isTarget && (
                            <Text style={{ fontSize: 9, fontWeight: '800', color: c.primary }}>SELECTED TARGET</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {!!customPalette?.paletteColors?.length && (
                  <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border, marginTop: 10 }]}>
                    <Text style={[styles.subSectionTitle, { color: c.textMuted }]}>COLORS EXTRACTED FROM WALLPAPER</Text>
                    <Text style={[styles.fontCardSub, { color: c.textMuted }]}>Choose a target above, then tap any color to apply it.</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                      {customPalette.paletteColors.map((hex) => (
                        <TouchableOpacity
                          key={hex}
                          onPress={() => { setCustomHexInput(hex); void handleApplyCustomHex(hex); }}
                          accessibilityRole="button"
                          accessibilityLabel={`Apply extracted color ${hex} to ${colorTarget}`}
                          style={{ minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 10, backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border }}
                        >
                          <View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: hex, borderWidth: 1, borderColor: c.border }} />
                          <Text style={{ color: c.text, fontSize: 9, fontWeight: '800', fontFamily: 'IBMPlexMono_600SemiBold' }}>{hex.toUpperCase()}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

                {/* ── CUSTOM COLOR PICKER & HEX INPUT ── */}
                <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
                  CUSTOM COLOR PICKER & HEX INPUT
                </Text>
                <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  {/* Target Selector Chips */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {(
                      [
                        { id: 'primary', label: 'Primary Brand' },
                        { id: 'gradient', label: 'Primary Gradient' },
                        { id: 'accent', label: 'Outflow Accent' },
                        { id: 'highlight', label: 'Highlight Glow' },
                        { id: 'card', label: 'Card Surface' },
                        { id: 'surface', label: 'App Surface' },
                      ] as const
                    ).map((t) => {
                      const isSelected = colorTarget === t.id;
                      return (
                        <TouchableOpacity
                          key={t.id}
                          onPress={() => {
                            setColorTarget(t.id);
                            if (t.id === 'primary') setCustomHexInput(c.primary);
                            else if (t.id === 'gradient') setCustomHexInput(c.primaryGradientEnd);
                            else if (t.id === 'accent') setCustomHexInput(c.accent);
                            else if (t.id === 'highlight') setCustomHexInput(c.highlight);
                            else setCustomHexInput(toPickerHex((customPalette?.[t.id] || c[t.id]) as string));
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          }}
                          style={[
                            styles.dimmerChip,
                            {
                              flex: 0,
                              paddingHorizontal: 10,
                              backgroundColor: isSelected ? c.primary : c.inputBg,
                              borderColor: isSelected ? c.primary : c.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.dimmerChipText,
                              { color: isSelected ? (c.onPrimary) : c.textMuted },
                            ]}
                          >
                            {t.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Hex Input & Live Color Preview */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View
                      style={[
                        styles.colorPreviewOrb,
                        { backgroundColor: customHexInput.startsWith('#') && customHexInput.length === 7 ? customHexInput : c.primary },
                      ]}
                    />
                    <TextInput
                      value={customHexInput}
                      onChangeText={(val) => setCustomHexInput(val.toUpperCase())}
                      placeholder="#C79A3E"
                      placeholderTextColor={c.textMuted}
                      maxLength={7}
                      style={[
                        styles.urlInput,
                        { backgroundColor: c.inputBg, color: c.text, borderColor: c.inputBorder, paddingHorizontal: 14, minWidth: 0, fontFamily: 'IBMPlexMono_600SemiBold' },
                      ]}
                      autoCapitalize="characters"
                      autoCorrect={false}
                    />
                    <TouchableOpacity
                      onPress={() => handleApplyCustomHex()}
                      style={[styles.applyHexBtn, { backgroundColor: c.primary }]}
                      accessibilityRole="button"
                      accessibilityLabel="Apply Hex Color"
                    >
                      <Ionicons name="checkmark" size={16} color={c.onPrimary} />
                      <Text style={[styles.applyHexBtnText, { color: c.onPrimary }]}>Apply</Text>
                    </TouchableOpacity>
                  </View>

                  {/* 24-Color Luxury Palette Grid */}
                  <Text style={[styles.dimmerLabel, { color: c.textMuted, marginTop: 4 }]}>
                    OR TAP TO APPLY LUXURY PALETTE SWATCH
                  </Text>
                  <View style={styles.quickColorsRow}>
                    {CategoryPalette.map((item, idx) => (
                      <TouchableOpacity
                        key={idx}
                        onPress={() => {
                          setCustomHexInput(item.color);
                          handleApplyCustomHex(item.color);
                        }}
                        style={[
                          styles.quickColorDot,
                          { backgroundColor: item.color },
                          customHexInput.toLowerCase() === item.color.toLowerCase() && {
                            borderColor: c.text,
                            borderWidth: 2.5,
                            transform: [{ scale: 1.15 }],
                          },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Apply color swatch ${idx + 1}`}
                      />
                    ))}
                  </View>

                  {extractSuccess && (
                    <Text style={[styles.successBanner, { color: extractSuccess.includes('Invalid') ? c.accent : c.success }]}>
                      {extractSuccess}
                    </Text>
                  )}
                </View>

                {/* Appearance Theme Toggle Card */}
                <View style={[styles.themeToggleCard, { backgroundColor: c.card, borderColor: c.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.fontCardTitle, { color: c.text }]}>
                      {isLight ? 'Light Theme Active' : 'Dark Theme Active'}
                    </Text>
                    <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
                      Switch between light and dark appearance modes
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={toggleTheme}
                    style={[styles.themeSwitchBtn, { backgroundColor: c.inputBg }]}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle Day/Night Theme"
                  >
                    <Ionicons
                      name={isLight ? 'moon-outline' : 'sunny-outline'}
                      size={18}
                      color={c.primary}
                    />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ThemedScrollView>

          {/* Footer Actions */}
          <View style={[styles.footerRow, { borderTopColor: c.border }]}>
            <TouchableOpacity
              onPress={handleResetDefaults}
              style={[styles.resetButton, { backgroundColor: c.inputBg }]}
              accessibilityRole="button"
              accessibilityLabel="Reset Appearance to Default"
            >
              <Ionicons name="refresh-outline" size={15} color={c.textMuted} />
              <Text style={[styles.resetButtonText, { color: c.textMuted }]}>Reset Defaults</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity
                onPress={async () => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  await applyCustomTheme();
                  setExtractSuccess('Theme applied to app successfully!');
                }}
                style={[
                  styles.applyButton,
                  {
                    backgroundColor: c.primary,
                    opacity: isCustomApplied ? 0.9 : 1,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Apply Theme"
              >
                <Ionicons name="checkmark-done" size={15} color={c.onPrimary} />
                <Text style={[styles.applyButtonText, { color: c.onPrimary }]}>
                  {isCustomApplied ? 'Theme Applied' : 'Apply Theme'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                style={[styles.doneButton, { backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border }]}
                accessibilityRole="button"
                accessibilityLabel="Done"
              >
                <Text style={[styles.doneButtonText, { color: c.text }]}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheetContainer: {
    width: '100%',
    height: '88%',
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsBar: {
    flexDirection: 'row',
    padding: 6,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  tabItemText: {
    fontSize: 12,
  },
  scrollArea: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
    flexGrow: 1,
  },
  sectionWrap: {
    gap: 10,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
  },
  sectionDescription: {
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 6,
  },
  fontCardsList: {
    gap: 10,
  },
  fontCard: {
    padding: 14,
    borderRadius: 14,
    gap: 8,
  },
  fontCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fontCardTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  fontCardSub: {
    fontSize: 11,
    marginTop: 2,
  },
  checkBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sampleBox: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  sampleText: {
    fontSize: 13,
  },
  subSectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  presetCard: {
    width: '48%',
    padding: 10,
    borderRadius: 14,
    gap: 4,
  },
  presetThumb: {
    height: 60,
    borderRadius: 10,
    position: 'relative',
    overflow: 'hidden',
    marginBottom: 4,
  },
  thumbOrb: {
    position: 'absolute',
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  checkCircle: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetName: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  presetSub: {
    fontSize: 10,
  },
  customBgCard: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  previewContainer: {
    height: 120,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 4,
  },
  previewImage: {
    ...StyleSheet.absoluteFill,
  },
  previewBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  previewBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '700',
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  uploadButtonText: {
    fontSize: 13,
    fontWeight: '700',
  },
  urlInput: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 12,
  },
  applyUrlBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyHexBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  applyHexBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  colorPreviewOrb: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  dimmerLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  dimmerRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dimmerChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  dimmerChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  extractActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  extractActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  successBanner: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  swatchesCard: {
    gap: 8,
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 10,
  },
  swatchColorBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  swatchTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  swatchRole: {
    fontSize: 10.5,
  },
  swatchHex: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  quickColorsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingVertical: 4,
  },
  quickColorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  themeToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 14,
  },
  themeSwitchBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    gap: 12,
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  resetButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  applyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  applyButtonText: {
    fontSize: 13,
    fontWeight: '800',
  },
  doneButton: {
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  doneButtonText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
