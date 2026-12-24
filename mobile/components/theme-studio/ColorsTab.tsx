/**
 * @file ColorsTab.tsx
 * @description Saved custom themes CRUD, palette swatches, hex picker, and dark/light mode card for ThemeStudioModal.
 */
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedTextInput as TextInput } from '../ThemedText';
import type { BackgroundAssetConfig } from '../../context/PreferencesContext';
import { CategoryPalette, type FontChoice, type ThemeColors } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/paletteExtractor';
import { themeStudioStyles as styles } from './styles';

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
    { label: 'Primary Brand', chipLabel: 'Primary Brand', hex: c.primary, role: 'Buttons, totals, active navigation', targetKey: 'primary' },
    { label: 'Primary Gradient', chipLabel: 'Primary Gradient', hex: c.primaryGradientEnd, role: 'Shaded surfaces & card gradients', targetKey: 'gradient' },
    { label: 'Dynamic Accent', chipLabel: 'Outflow Accent', hex: c.accent, role: 'Outflows, warnings, negative cash flow', targetKey: 'accent' },
    { label: 'Highlight Glow', chipLabel: 'Highlight Glow', hex: c.highlight, role: 'Tags, streaks, ambient aura orbs', targetKey: 'highlight' },
    { label: 'Card Surface', chipLabel: 'Card Surface', hex: customPalette?.card || c.card, role: 'Cards and grouped panels', targetKey: 'card' },
    { label: 'App Surface', chipLabel: 'App Surface', hex: customPalette?.surface || c.surface, role: 'Screen and page surface', targetKey: 'surface' },
  ];

  const selectTarget = (target: ColorTargetKey, rawHex: string) => {
    onSelectColorTarget(target, toPickerHex(rawHex));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  return (
    <View style={styles.sectionWrap}>
      <Text style={[styles.sectionHeading, { color: c.text }]}>Element Colors & Palette</Text>
      <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
        Harmonized element colors extracted from the background and active theme:
      </Text>

      <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={styles.savedHeaderRow}>
          <View style={styles.rowCenterSix}>
            <Ionicons name="color-palette-outline" size={16} color={c.primary} />
            <Text style={[styles.subSectionTitle, { color: c.text, marginTop: 0 }]}>SAVED CUSTOM THEMES</Text>
          </View>
          <Text style={[styles.savedCountText, { color: c.textMuted }]}>{themeProfiles.length} Saved</Text>
        </View>
        <Text style={[styles.fontCardSub, { color: c.textMuted, marginBottom: 12 }]}>
          Store custom themes with full CRUD operations. Custom themes preserve your wallpaper, surface tints, palette colors, and typography independently of light/dark mode.
        </Text>

        <View style={styles.rowCenterEight}>
          <TextInput
            value={profileName}
            onChangeText={onChangeProfileName}
            placeholder="Theme name (e.g. Neon Cyber, Emerald Oasis)"
            placeholderTextColor={c.textMuted}
            maxLength={40}
            style={[styles.urlInput, styles.flexOne, { backgroundColor: c.inputBg, color: c.text, borderColor: c.inputBorder }]}
          />
          <TouchableOpacity onPress={onSaveProfile} style={[styles.applyHexBtn, { backgroundColor: c.primary }]}>
            <Ionicons name={editingProfileId ? 'checkmark' : 'add'} size={15} color={c.onPrimary} />
            <Text style={[styles.applyHexBtnText, { color: c.onPrimary }]}>{editingProfileId ? 'Update' : 'Save Theme'}</Text>
          </TouchableOpacity>
          {editingProfileId && (
            <TouchableOpacity onPress={onCancelEditProfile} style={[styles.applyHexBtn, { backgroundColor: c.inputBg, borderColor: c.border, borderWidth: 1 }]}>
              <Ionicons name="close" size={15} color={c.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        {themeProfiles.length === 0 ? (
          <View style={styles.emptyProfilesBox}>
            <Text style={[styles.fontCardSub, { color: c.textMuted, textAlign: 'center' }]}>
              No custom themes created yet. Customize your colors, wallpaper, and fonts above, give it a name, and tap Save Theme.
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

              return (
                <View
                  key={profile.id}
                  style={[
                    styles.profileRow,
                    {
                      backgroundColor: c.inputBg,
                      borderColor: editingProfileId === profile.id ? c.primary : c.border,
                    },
                  ]}
                >
                  <View style={styles.profileMeta}>
                    <View style={styles.rowCenterSix}>
                      <Text style={[styles.fontCardTitle, { color: c.text, fontSize: 14 }]}>{profile.name}</Text>
                      <View style={styles.dotsRow}>
                        {dots.map((hex, dotIdx) => (
                          <View key={dotIdx} style={[styles.profileDot, { backgroundColor: hex }]} />
                        ))}
                      </View>
                    </View>
                    <Text style={[styles.fontCardSub, { color: c.textMuted, fontSize: 11 }]}>
                      {bgLabel} · {profile.fontChoice}
                    </Text>
                  </View>

                  <View style={styles.rowCenterSix}>
                    <TouchableOpacity
                      onPress={() => onApplyProfile(profile)}
                      style={[styles.dimmerChip, styles.profileApplyChip, { backgroundColor: c.primary, borderColor: c.primary }]}
                      accessibilityLabel={`Apply theme ${profile.name}`}
                    >
                      <Text style={[styles.dimmerChipText, { color: c.onPrimary, fontWeight: '700' }]}>Apply</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onEditProfile(profile)}
                      style={[styles.dimmerChip, styles.profileIconChip, { backgroundColor: c.card, borderColor: c.border }]}
                      accessibilityLabel={`Edit theme ${profile.name}`}
                    >
                      <Ionicons name="pencil-outline" size={13} color={c.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => onDeleteProfile(profile)}
                      style={[styles.dimmerChip, styles.profileIconChip, { backgroundColor: c.danger + '18', borderColor: c.danger + '40' }]}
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
                  backgroundColor: c.card,
                  borderColor: isTarget ? c.primary : c.border,
                  borderWidth: isTarget ? 1.5 : 1,
                },
              ]}
            >
              <View style={[styles.swatchColorBox, { backgroundColor: swatch.hex }]} />
              <View style={styles.flexOne}>
                <Text style={[styles.swatchTitle, { color: c.text }]}>{swatch.label}</Text>
                <Text style={[styles.swatchRole, { color: c.textMuted }]}>{swatch.role}</Text>
              </View>
              <View style={styles.swatchRight}>
                <Text style={[styles.swatchHex, { color: isTarget ? c.primary : c.textMuted }]}>
                  {swatch.hex.toUpperCase()}
                </Text>
                {isTarget && (
                  <Text style={[styles.selectedTargetLabel, { color: c.primary }]}>SELECTED TARGET</Text>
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
          <View style={styles.extractedColorsWrap}>
            {customPalette.paletteColors.map((hex) => (
              <TouchableOpacity
                key={hex}
                onPress={() => { onChangeCustomHex(hex); onApplyCustomHex(hex); }}
                accessibilityRole="button"
                accessibilityLabel={`Apply extracted color ${hex} to ${colorTarget}`}
                style={[styles.extractedChip, { backgroundColor: c.inputBg, borderColor: c.border }]}
              >
                <View style={[styles.extractedSwatch, { backgroundColor: hex, borderColor: c.border }]} />
                <Text style={[styles.extractedHexText, { color: c.text }]}>{hex.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
        CUSTOM COLOR PICKER & HEX INPUT
      </Text>
      <View style={[styles.customBgCard, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={styles.wrapRowSix}>
          {colorTargets.map((t) => {
            const isSelected = colorTarget === t.targetKey;
            return (
              <TouchableOpacity
                key={t.targetKey}
                onPress={() => selectTarget(t.targetKey, t.hex)}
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
              styles.hexInputMono,
              { backgroundColor: c.inputBg, color: c.text, borderColor: c.inputBorder },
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

        <Text style={[styles.dimmerLabel, { color: c.textMuted, marginTop: 4 }]}>
          OR TAP TO APPLY LUXURY PALETTE SWATCH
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

      <View style={[styles.themeToggleCard, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={styles.flexOne}>
          <Text style={[styles.fontCardTitle, { color: c.text }]}>
            {isLight ? 'Light Theme Active' : 'Dark Theme Active'}
          </Text>
          <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
            Switch between light and dark appearance modes
          </Text>
        </View>
        <TouchableOpacity
          onPress={onToggleTheme}
          style={[styles.themeSwitchBtn, { backgroundColor: c.inputBg }]}
          accessibilityRole="button"
          accessibilityLabel="Toggle Day/Night Theme"
        >
          <Ionicons name={isLight ? 'moon-outline' : 'sunny-outline'} size={18} color={c.primary} />
        </TouchableOpacity>
      </View>
    </View>
  );
};
