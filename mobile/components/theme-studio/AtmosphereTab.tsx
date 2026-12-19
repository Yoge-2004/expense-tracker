/**
 * @file AtmosphereTab.tsx
 * @description Ambient wallpaper presets, custom image/URL picker, overlay dimmer, and palette re-extraction tab.
 */
import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedTextInput as TextInput } from '../ThemedText';
import type { BackgroundAssetConfig } from '../../context/PreferencesContext';
import type { ThemeColors } from '../../constants/theme';
import { PRESET_BACKGROUNDS, type PresetBackground } from '../../services/paletteExtractor';
import { themeStudioStyles as styles } from './styles';

const OVERLAY_OPACITIES = [0.15, 0.3, 0.45, 0.6, 0.75] as const;

export interface AtmosphereTabProps {
  colors: ThemeColors;
  isLight: boolean;
  backgroundAsset: BackgroundAssetConfig;
  customUrl: string;
  isExtracting: boolean;
  extractSuccess: string | null;
  onSelectPreset: (preset: PresetBackground) => void;
  onPickLocalImage: () => void;
  onChangeCustomUrl: (url: string) => void;
  onApplyCustomUrl: () => void;
  onSetOverlayOpacity: (opacity: number) => void;
  onExtractFromUri: (uri: string) => void;
}

export const AtmosphereTab: React.FC<AtmosphereTabProps> = ({
  colors: c,
  isLight,
  backgroundAsset,
  customUrl,
  isExtracting,
  extractSuccess,
  onSelectPreset,
  onPickLocalImage,
  onChangeCustomUrl,
  onApplyCustomUrl,
  onSetOverlayOpacity,
  onExtractFromUri,
}) => (
  <View style={styles.sectionWrap}>
    <Text style={[styles.sectionHeading, { color: c.text }]}>Atmospheric Wallpaper & Presets</Text>
    <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
      Select from crafted ambient presets or upload a custom image/GIF wallpaper:
    </Text>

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
            onPress={() => onSelectPreset(preset)}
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
            <View style={[styles.presetThumb, { backgroundColor: preset.previewBg }]}>
              <View style={[styles.thumbOrb, { backgroundColor: preset.previewPrimary + '80', left: 4, top: 4 }]} />
              <View style={[styles.thumbOrb, { backgroundColor: preset.previewAccent + '80', right: 4, bottom: 4 }]} />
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

    <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
      CUSTOM WALLPAPER / GIF ASSET
    </Text>

    <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
      {backgroundAsset.type === 'custom' && backgroundAsset.uri && (
        <View style={styles.previewContainer}>
          <Image source={{ uri: backgroundAsset.uri }} style={styles.previewImage} resizeMode="cover" />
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

      <View style={styles.gapTen}>
        <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
          Choose an image to open the crop editor, then move and resize the crop area freely.
        </Text>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={onPickLocalImage}
          style={[styles.uploadButton, { backgroundColor: c.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Pick Wallpaper from Device"
        >
          <Ionicons name="cloud-upload-outline" size={16} color={c.onPrimary} />
          <Text style={[styles.uploadButtonText, { color: c.onPrimary }]}>
            Pick Image / Wallpaper from Device
          </Text>
        </TouchableOpacity>

        <View style={styles.wrapRowSix}>
          <TextInput
            value={customUrl}
            onChangeText={onChangeCustomUrl}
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
            onPress={onApplyCustomUrl}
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

        <Text style={[styles.dimmerLabel, { color: c.textMuted }]}>
          WALLPAPER OVERLAY OPACITY
        </Text>
        <View style={styles.dimmerRow}>
          {OVERLAY_OPACITIES.map((val) => {
            const isCurrent = Math.abs((backgroundAsset.overlayOpacity ?? 0.35) - val) < 0.08;
            return (
              <TouchableOpacity
                key={val}
                onPress={() => onSetOverlayOpacity(val)}
                style={[
                  styles.dimmerChip,
                  {
                    backgroundColor: isCurrent ? c.primary : c.inputBg,
                    borderColor: isCurrent ? c.primary : c.border,
                  },
                ]}
              >
                <Text style={[styles.dimmerChipText, { color: isCurrent ? c.onPrimary : c.text }]}>
                  {Math.round(val * 100)}%
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {backgroundAsset.uri && (
          <TouchableOpacity
            onPress={() => onExtractFromUri(backgroundAsset.uri!)}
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
          <Text style={[styles.successBanner, { color: c.success }]}>{extractSuccess}</Text>
        )}
      </View>
    </View>
  </View>
);
