/**
 * @file ColorsTab.tsx
 * @description Saved custom themes CRUD, palette swatches, hex picker, and dark/light mode card for ThemeStudioModal.
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../ThemedText';
import type { BackgroundAssetConfig } from '../../context/PreferencesContext';
import { CategoryPalette, type FontChoice, type ThemeColors } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/paletteExtractor';
import { LuxurySwitch, PressScale } from '../ui/MotionPrimitives';
import { themeStudioStyles as styles } from './styles';

const FONT_LABELS: Record<FontChoice, string> = {
  fraunces: 'Editorial',
  grotesk: 'Grotesk',
  mono: 'Mono',
  system: 'System',
  custom: 'Custom',
};

export type ColorTargetKey = 'primary' | 'gradient' | 'accent' | 'highlight' | 'card' | 'surface';

export interface ThemeProfile {
  id: string;
  name: string;
  fontChoice: FontChoice;
  customFontFamily: string | null;
  backgroundAsset: BackgroundAssetConfig;
  customPalette: ExtractedPalette | null;
  theme?: 'dark' | 'light';
}

export interface ColorsTabProps {
  colors: ThemeColors;
  isLight: boolean;
  customPalette: ExtractedPalette | null;
  themeProfiles: ThemeProfile[];
  profileName: string;
  editingProfileId: string | null;
  colorTarget: ColorTargetKey;
  customHexInput: string;
  extractSuccess: string | null;
  toPickerHex: (value: string) => string;
  onChangeProfileName: (name: string) => void;
  onSaveProfile: () => void;
  onCancelEditProfile: () => void;
  onApplyProfile: (profile: ThemeProfile) => void;
  onEditProfile: (profile: ThemeProfile) => void;
  onDeleteProfile: (profile: ThemeProfile) => void;
  onSelectColorTarget: (target: ColorTargetKey, hex: string) => void;
  onChangeCustomHex: (hex: string) => void;
  onApplyCustomHex: (hexOverride?: string) => void;
  onToggleTheme: () => void;
}

export const ColorsTab: React.FC<ColorsTabProps> = ({
  colors: c,
  isLight,
  customPalette,
  themeProfiles,
  profileName,
  editingProfileId,
  colorTarget,
  customHexInput,
  extractSuccess,
  toPickerHex,
  onChangeProfileName,
  onSaveProfile,
  onCancelEditProfile,
  onApplyProfile,
  onEditProfile,
  onDeleteProfile,
  onSelectColorTarget,
  onChangeCustomHex,
  onApplyCustomHex,
  onToggleTheme,
}) => {
  const colorTargets: Array<{ label: string; chipLabel: string; hex: string; role: string; targetKey: ColorTargetKey }> = [
    { label: 'Primary Brand', chipLabel: 'Primary Brand', hex: customPalette?.primary || c.primary, role: 'Buttons, totals, active navigation', targetKey: 'primary' },
    { label: 'Primary Gradient', chipLabel: 'Primary Gradient', hex: customPalette?.primaryGradientEnd || c.primaryGradientEnd, role: 'Shaded surfaces & card gradients', targetKey: 'gradient' },
    { label: 'Dynamic Accent', chipLabel: 'Outflow Accent', hex: customPalette?.accent || c.accent, role: 'Outflows, warnings, negative cash flow', targetKey: 'accent' },
    { label: 'Highlight Glow', chipLabel: 'Highlight Glow', hex: customPalette?.highlight || c.highlight, role: 'Tags, streaks, ambient aura orbs', targetKey: 'highlight' },
    { label: 'Card Surface', chipLabel: 'Card Surface', hex: customPalette?.card || c.card, role: 'Cards and grouped panels', targetKey: 'card' },
    { label: 'App Surface', chipLabel: 'App Surface', hex: customPalette?.surface || c.surface, role: 'Screen and page surface', targetKey: 'surface' },
  ];

  const selectTarget = (target: ColorTargetKey, rawHex: string) => {
    onSelectColorTarget(target, toPickerHex(rawHex));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  return (
    <View style={styles.sectionWrap}>
      <Text style={[styles.sectionHeading, { color: c.text }]}>Element colors</Text>
      <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
        Save your active look or fine-tune individual color roles.
      </Text>

      <View style={[styles.customBgCard, { backgroundColor: c.inputBg }]}>
        <View style={styles.savedHeaderRow}>
          <View style={styles.rowCenterSix}>
            <Ionicons name="color-palette-outline" size={16} color={c.primary} />
            <Text style={[styles.subSectionTitle, { color: c.text, marginTop: 0 }]}>Saved themes</Text>
          </View>
          <Text numeric style={[styles.savedCountText, { color: c.textMuted }]}>{themeProfiles.length} saved</Text>
        </View>
        <Text style={[styles.fontCardSub, { color: c.textMuted, marginBottom: 10 }]}>
          Saves your wallpaper, palette, font pairing, and dark or light mode together.
        </Text>

        <View style={styles.rowCenterEight}>
          <TextInput
            value={profileName}
            onChangeText={onChangeProfileName}
            placeholder="Theme name"
            placeholderTextColor={c.textMuted}
            maxLength={40}
            style={[styles.urlInput, styles.flexOne, { backgroundColor: c.surface, color: c.text }]}
          />
          <TouchableOpacity onPress={onSaveProfile} style={[styles.applyHexBtn, { backgroundColor: c.primary }]}>
            <Ionicons name={editingProfileId ? 'checkmark' : 'add'} size={15} color={c.onPrimary} />
            <Text style={[styles.applyHexBtnText, { color: c.onPrimary }]}>{editingProfileId ? 'Update' : 'Save'}</Text>
          </TouchableOpacity>
          {editingProfileId && (
            <TouchableOpacity onPress={onCancelEditProfile} style={[styles.applyHexBtn, { backgroundColor: c.surface }]}>
              <Ionicons name="close" size={15} color={c.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {themeProfiles.length === 0 ? (
          <View style={styles.emptyProfilesBox}>
            <Text style={[styles.fontCardSub, { color: c.textMuted, textAlign: 'center' }]}>
              No saved themes yet. Upload a wallpaper or tweak colors, then save it here.
            </Text>
          </View>
        ) : (
          <View style={styles.profilesList}>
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

              const modeLabel = profile.theme ? (profile.theme === 'light' ? 'Light' : 'Dark') : null;
              const fontLabel = FONT_LABELS[profile.fontChoice] || profile.fontChoice;
              const metaSubtitle = [bgLabel, fontLabel, modeLabel].filter(Boolean).join(' · ');

              return (
                <View
                  key={profile.id}
                  style={[
                    styles.profileRow,
                    {
                      backgroundColor: editingProfileId === profile.id ? c.cardTotalBg : c.surface,
                    },
                  ]}
                >
                  <View style={styles.profileHeaderRow}>
                    <View style={styles.profileMeta}>
                      <Text
                        numberOfLines={1}
                        style={[styles.fontCardTitle, { color: c.text, fontSize: 14 }]}
                      >
                        {profile.name}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.fontCardSub, { color: c.textMuted, fontSize: 11 }]}
                      >
                        {metaSubtitle}
                      </Text>
                    </View>
                    <View style={styles.dotsRow}>
                      {dots.map((hex, dotIdx) => (
                        <View key={dotIdx} style={[styles.profileDot, { backgroundColor: hex }]} />
                      ))}
                    </View>
                  </View>

                  <View style={styles.profileActionsRow}>
                    <PressScale
                      onPress={() => onApplyProfile(profile)}
                      haptic="light"
                      style={[styles.profileApplyChip, { backgroundColor: c.primary }]}
                      accessibilityLabel={`Apply theme ${profile.name}`}
                    >
                      <Text style={[styles.profileApplyText, { color: c.onPrimary }]}>Apply</Text>
                    </PressScale>
                    <PressScale
                      onPress={() => onEditProfile(profile)}
                      haptic="light"
                      style={[styles.profileIconChip, { backgroundColor: c.inputBg }]}
                      accessibilityLabel={`Edit theme ${profile.name}`}
                    >
                      <Ionicons name="pencil-outline" size={14} color={c.text} />
                    </PressScale>
                    <PressScale
                      onPress={() => onDeleteProfile(profile)}
                      haptic="medium"
                      style={[styles.profileIconChip, { backgroundColor: c.danger + '1F' }]}
                      accessibilityLabel={`Delete theme ${profile.name}`}
                    >
                      <Ionicons name="trash-outline" size={14} color={c.danger} />
                    </PressScale>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      <View style={styles.swatchesCard}>
        {colorTargets.map((swatch) => {
          const isTarget = colorTarget === swatch.targetKey;
          return (
            <TouchableOpacity
              key={swatch.targetKey}
              activeOpacity={0.8}
              onPress={() => selectTarget(swatch.targetKey, swatch.hex)}
              style={[
                styles.swatchRow,
                {
                  backgroundColor: isTarget ? c.cardTotalBg : c.inputBg,
                  borderWidth: 0,
                  borderRadius: 14,
                },
              ]}
            >
              <View style={[styles.swatchColorBox, { backgroundColor: swatch.hex, borderWidth: 0 }]} />
              <View style={styles.flexOne}>
                <Text style={[styles.swatchTitle, { color: c.text }]}>{swatch.label}</Text>
                <Text style={[styles.swatchRole, { color: c.textMuted }]}>{swatch.role}</Text>
              </View>
              <View style={styles.swatchRight}>
                <Text numeric style={[styles.swatchHex, { color: isTarget ? c.primary : c.textMuted }]}>
                  {swatch.hex.toUpperCase()}
                </Text>
                {isTarget && (
                  <Text style={[styles.selectedTargetLabel, { color: c.primary }]}>Editing</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {!!customPalette?.paletteColors?.length && (
        <View style={[styles.customBgCard, { backgroundColor: c.inputBg, marginTop: 10 }]}>
          <Text style={[styles.subSectionTitle, { color: c.textMuted }]}>Extracted from wallpaper</Text>
          <Text style={[styles.fontCardSub, { color: c.textMuted }]}>Pick a role above, then tap a swatch to apply it.</Text>
          <View style={styles.extractedColorsWrap}>
            {customPalette.paletteColors.map((hex, idx) => (
              <TouchableOpacity
                key={`${hex}-${idx}`}
                onPress={() => { onChangeCustomHex(hex); onApplyCustomHex(hex); }}
                accessibilityRole="button"
                accessibilityLabel={`Apply extracted color ${hex} to ${colorTarget}`}
                style={[styles.extractedChip, { backgroundColor: c.surface, borderWidth: 0 }]}
              >
                <View style={[styles.extractedSwatch, { backgroundColor: hex, borderWidth: 0 }]} />
                <Text numeric style={[styles.extractedHexText, { color: c.text }]}>{hex.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
        Custom hex
      </Text>
      <View style={[styles.customBgCard, { backgroundColor: c.inputBg }]}>
        <View style={styles.wrapRowSix}>
          {colorTargets.map((t) => {
            const isSelected = colorTarget === t.targetKey;
            return (
              <TouchableOpacity
                key={t.targetKey}
                onPress={() => selectTarget(t.targetKey, t.hex)}
                style={[
                  styles.targetChip,
                  {
                    backgroundColor: isSelected ? c.primary : c.surface,
                  },
                ]}
              >
                <Text style={[styles.dimmerChipText, { color: isSelected ? c.onPrimary : c.textMuted }]}>
                  {t.chipLabel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.rowCenterEight}>
          <View
            style={[
              styles.colorPreviewOrb,
              { backgroundColor: customHexInput.startsWith('#') && customHexInput.length === 7 ? customHexInput : c.primary },
            ]}
          />
          <TextInput
            value={customHexInput}
            onChangeText={(val) => onChangeCustomHex(val.toUpperCase())}
            placeholder="#C79A3E"
            placeholderTextColor={c.textMuted}
            maxLength={7}
            style={[
              styles.urlInput,
              styles.flexOne,
              styles.hexInputMono,
              { backgroundColor: c.surface, color: c.text },
            ]}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <TouchableOpacity
            onPress={() => onApplyCustomHex()}
            style={[styles.applyHexBtn, { backgroundColor: c.primary }]}
            accessibilityRole="button"
            accessibilityLabel="Apply Hex Color"
          >
            <Ionicons name="checkmark" size={16} color={c.onPrimary} />
            <Text style={[styles.applyHexBtnText, { color: c.onPrimary }]}>Apply</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 4 }]}>
          Or pick a curated swatch
        </Text>
        <View style={styles.quickColorsRow}>
          {CategoryPalette.map((item, idx) => (
            <TouchableOpacity
              key={idx}
              onPress={() => {
                onChangeCustomHex(item.color);
                onApplyCustomHex(item.color);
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

      <View style={[styles.themeToggleCard, { backgroundColor: c.inputBg, borderWidth: 0 }]}>
        <View style={styles.flexOne}>
          <Text style={[styles.fontCardTitle, { color: c.text }]}>
            {isLight ? 'Light mode' : 'Dark mode'}
          </Text>
          <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
            Switch between light and dark surfaces
          </Text>
        </View>
        <LuxurySwitch
          value={!isLight}
          onValueChange={onToggleTheme}
          colors={c}
          accessibilityLabel="Toggle dark mode"
        />
      </View>
    </View>
  );
};
