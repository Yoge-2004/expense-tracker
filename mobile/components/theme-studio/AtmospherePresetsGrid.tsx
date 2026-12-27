/**
 * @file AtmospherePresetsGrid.tsx
 * @description Curated SVG radial-gradient atmosphere preset cards for AtmosphereTab.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { BackgroundAssetConfig } from '../../context/theme/PreferencesContext';
import type { ThemeColors } from '../../constants/theme';
import { PRESET_BACKGROUNDS, type PresetBackground } from '../../services/palette/paletteExtractor';
import { PressScale } from '../ui/motion/MotionPrimitives';
import { themeStudioStyles as styles } from './styles';

export interface AtmospherePresetsGridProps {
  colors: ThemeColors;
  backgroundAsset: BackgroundAssetConfig;
  onSelectPreset: (preset: PresetBackground) => void;
}

export const AtmospherePresetsGrid: React.FC<AtmospherePresetsGridProps> = ({
  colors: c,
  backgroundAsset,
  onSelectPreset,
}) => (
  <>
    <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
      Curated presets
    </Text>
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
  </>
);
