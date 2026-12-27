/**
 * @file SavedThemesCard.tsx
 * @description Saved custom themes CRUD panel extracted from {@link ./ColorsTab} (SRP).
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../primitives/ThemedText';
import type { BackgroundAssetConfig } from '../../context/theme/PreferencesContext';
import type { FontChoice, ThemeColors } from '../../constants/theme';
import type { ExtractedPalette } from '../../services/palette/paletteExtractor';
import { PressScale } from '../ui/motion/MotionPrimitives';
import { themeStudioStyles as styles } from './styles';

const FONT_LABELS: Record<FontChoice, string> = {
  fraunces: 'Editorial',
  grotesk: 'Grotesk',
  mono: 'Mono',
  system: 'System',
  custom: 'Custom',
};

export interface ThemeProfile {
  id: string;
  name: string;
  fontChoice: FontChoice;
  customFontFamily: string | null;
  backgroundAsset: BackgroundAssetConfig;
  customPalette: ExtractedPalette | null;
  theme?: 'dark' | 'light';
}

export interface SavedThemesCardProps {
  colors: ThemeColors;
  themeProfiles: ThemeProfile[];
  profileName: string;
  editingProfileId: string | null;
  onChangeProfileName: (name: string) => void;
  onSaveProfile: () => void;
  onCancelEditProfile: () => void;
  onApplyProfile: (profile: ThemeProfile) => void;
  onEditProfile: (profile: ThemeProfile) => void;
  onDeleteProfile: (profile: ThemeProfile) => void;
}

export const SavedThemesCard: React.FC<SavedThemesCardProps> = ({
  colors: c,
  themeProfiles,
  profileName,
  editingProfileId,
  onChangeProfileName,
  onSaveProfile,
  onCancelEditProfile,
  onApplyProfile,
  onEditProfile,
  onDeleteProfile,
}) => (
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
                { backgroundColor: editingProfileId === profile.id ? c.cardTotalBg : c.surface },
              ]}
            >
              <View style={styles.profileHeaderRow}>
                <View style={styles.profileMeta}>
                  <Text numberOfLines={1} style={[styles.fontCardTitle, { color: c.text, fontSize: 14 }]}>
                    {profile.name}
                  </Text>
                  <Text numberOfLines={1} style={[styles.fontCardSub, { color: c.textMuted, fontSize: 11 }]}>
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
);
