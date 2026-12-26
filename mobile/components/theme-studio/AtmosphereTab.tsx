/**
 * @file AtmosphereTab.tsx
 * @description Ambient wallpaper uploader (with automatic palette extraction & save prompt),
 * overlay opacity & blur controls, and feathered SVG radial-gradient preset previews.
 */
import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../ThemedText';
import type { BackgroundAssetConfig } from '../../context/PreferencesContext';
import type { ThemeColors } from '../../constants/theme';
import { PRESET_BACKGROUNDS, type PresetBackground } from '../../services/paletteExtractor';
import { PressScale } from '../ui/MotionPrimitives';
import { themeStudioStyles as styles } from './styles';

const OVERLAY_OPACITIES = [0.15, 0.3, 0.45, 0.6, 0.75] as const;
const BLUR_LEVELS = [0, 4, 8, 14] as const;

export interface AtmosphereTabProps {
  colors: ThemeColors;
  isLight: boolean;
  backgroundAsset: BackgroundAssetConfig;
  customUrl: string;
  isExtracting: boolean;
  extractSuccess: string | null;
  extractIsError?: boolean;
  onSelectPreset: (preset: PresetBackground) => void;
  onPickLocalImage: () => void;
  onChangeCustomUrl: (url: string) => void;
  onApplyCustomUrl: () => void;
  onSetOverlayOpacity: (opacity: number) => void;
  onSetBlurIntensity?: (blur: number) => void;
  onExtractFromUri: (uri: string) => void;
}

export const AtmosphereTab: React.FC<AtmosphereTabProps> = ({
  colors: c,
  isLight,
  backgroundAsset,
  customUrl,
  isExtracting,
  extractSuccess,
  extractIsError = false,
  onSelectPreset,
  onPickLocalImage,
  onChangeCustomUrl,
  onApplyCustomUrl,
  onSetOverlayOpacity,
  onSetBlurIntensity,
  onExtractFromUri,
}) => (
  <View style={styles.sectionWrap}>
    <Text style={[styles.sectionHeading, { color: c.text }]}>Wallpaper &amp; atmosphere</Text>
    <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
      Upload a wallpaper to extract matching colors and save it as a theme, or pick a curated look.
    </Text>

    <Text style={[styles.subSectionTitle, { color: c.textMuted }]}>Your wallpaper</Text>
    <View style={[styles.customBgCard, { backgroundColor: c.inputBg }]}>
      {backgroundAsset.type === 'custom' && backgroundAsset.uri && (
        <View style={styles.previewContainer}>
          <Image
            source={{ uri: backgroundAsset.uri }}
            style={styles.previewImage}
            blurRadius={Math.round(backgroundAsset.blurIntensity ?? 0)}
            resizeMode="cover"
          />
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: isLight ? c.card : c.bg,
                opacity: backgroundAsset.overlayOpacity ?? 0.35,
              },
            ]}
          />
          <View style={styles.previewBadge}>
            <Ionicons name="image" size={12} color="#FFF" />
            <Text style={styles.previewBadgeText}>Active wallpaper</Text>
          </View>
        </View>
      )}

      <View style={styles.gapTen}>
        <PressScale
          onPress={onPickLocalImage}
          haptic="light"
          style={[styles.uploadButton, { backgroundColor: c.primary }]}
          accessibilityLabel="Pick wallpaper from device"
        >
          <Ionicons name="cloud-upload-outline" size={16} color={c.onPrimary} />
          <Text style={[styles.uploadButtonText, { color: c.onPrimary }]}>
            Choose wallpaper
          </Text>
        </PressScale>

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput
            value={customUrl}
            onChangeText={onChangeCustomUrl}
            placeholder="Or paste an image URL"
            placeholderTextColor={c.textMuted}
            style={[styles.urlInput, styles.flexOne, { backgroundColor: c.surface, color: c.text }]}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <PressScale
            onPress={onApplyCustomUrl}
            disabled={!customUrl.trim()}
            haptic="light"
            style={[
              styles.applyUrlBtn,
              { backgroundColor: customUrl.trim() ? c.primary : c.surface },
            ]}
            accessibilityLabel="Apply wallpaper URL"
          >
            <Ionicons
              name="arrow-forward"
              size={16}
              color={customUrl.trim() ? c.onPrimary : c.textMuted}
            />
          </PressScale>
        </View>

        <Text style={[styles.dimmerLabel, { color: c.textMuted }]}>Dim overlay</Text>
        <View style={styles.dimmerRow}>
          {OVERLAY_OPACITIES.map((val) => {
            const isCurrent = Math.abs((backgroundAsset.overlayOpacity ?? 0.35) - val) < 0.08;
            return (
              <PressScale
                key={val}
                onPress={() => onSetOverlayOpacity(val)}
                haptic="selection"
                style={[
                  styles.dimmerChip,
                  {
                    backgroundColor: isCurrent ? c.primary : c.surface,
                    borderWidth: 0,
                  },
                ]}
              >
                <Text numeric style={[styles.dimmerChipText, { color: isCurrent ? c.onPrimary : c.text }]}>
                  {Math.round(val * 100)}%
                </Text>
              </PressScale>
            );
          })}
        </View>

        {onSetBlurIntensity && (
          <>
            <Text style={[styles.dimmerLabel, { color: c.textMuted }]}>Blur softness</Text>
            <View style={styles.dimmerRow}>
              {BLUR_LEVELS.map((val) => {
                const isCurrent = Math.round(backgroundAsset.blurIntensity ?? 0) === val;
                return (
                  <PressScale
                    key={val}
                    onPress={() => onSetBlurIntensity(val)}
                    haptic="selection"
                    style={[
                      styles.dimmerChip,
                      {
                        backgroundColor: isCurrent ? c.primary : c.surface,
                        borderWidth: 0,
                      },
                    ]}
                  >
                    <Text numeric style={[styles.dimmerChipText, { color: isCurrent ? c.onPrimary : c.text }]}>
                      {val === 0 ? 'None' : `${val}px`}
                    </Text>
                  </PressScale>
                );
              })}
            </View>
          </>
        )}

        {backgroundAsset.uri && (
          <PressScale
            onPress={() => onExtractFromUri(backgroundAsset.uri!)}
            disabled={isExtracting}
            haptic="light"
            style={[styles.extractActionBtn, { backgroundColor: c.cardTotalBg, borderWidth: 0 }]}
          >
            {isExtracting ? (
              <ActivityIndicator size="small" color={c.primary} />
            ) : (
              <Ionicons name="color-wand-outline" size={16} color={c.primary} />
            )}
            <Text style={[styles.extractActionText, { color: c.primary }]}>
              {isExtracting ? 'Extracting palette...' : 'Re-extract colors & save theme'}
            </Text>
          </PressScale>
        )}

        {extractSuccess && (
          <Text style={[styles.successBanner, { color: extractIsError ? c.danger : c.success }]}>
            {extractSuccess}
          </Text>
        )}
      </View>
    </View>

    <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>Curated presets</Text>
    <View style={styles.presetsGrid}>
      {PRESET_BACKGROUNDS.map((preset) => {
        const isSelected =
          backgroundAsset.type === 'preset' &&
          (backgroundAsset.presetId === preset.id ||
            (!backgroundAsset.presetId && preset.id === 'default'));
        const gradIdA = `preset-a-${preset.id}`;
        const gradIdB = `preset-b-${preset.id}`;

        return (
          <PressScale
            key={preset.id}
            onPress={() => onSelectPreset(preset)}
            haptic="selection"
            scaleTo={0.96}
            style={[
              styles.presetCard,
              { backgroundColor: isSelected ? c.cardTotalBg : c.inputBg },
            ]}
            accessibilityLabel={`Preset: ${preset.name}`}
            accessibilityState={{ selected: isSelected }}
          >
            <View style={[styles.presetThumb, { backgroundColor: preset.previewBg }]}>
              <Svg
                width="100%"
                height="100%"
                viewBox="0 0 120 60"
                preserveAspectRatio="xMidYMid slice"
                style={StyleSheet.absoluteFill}
              >
                <Defs>
                  <RadialGradient id={gradIdA} cx="20%" cy="22%" rx="60%" ry="80%">
                    <Stop offset="0" stopColor={preset.previewPrimary} stopOpacity="0.82" />
                    <Stop offset="1" stopColor={preset.previewPrimary} stopOpacity="0" />
                  </RadialGradient>
                  <RadialGradient id={gradIdB} cx="82%" cy="80%" rx="58%" ry="80%">
                    <Stop offset="0" stopColor={preset.previewAccent} stopOpacity="0.78" />
                    <Stop offset="1" stopColor={preset.previewAccent} stopOpacity="0" />
                  </RadialGradient>
                </Defs>
                <Rect x="0" y="0" width="120" height="60" fill={`url(#${gradIdA})`} />
                <Rect x="0" y="0" width="120" height="60" fill={`url(#${gradIdB})`} />
              </Svg>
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
          </PressScale>
        );
      })}
    </View>
  </View>
);
