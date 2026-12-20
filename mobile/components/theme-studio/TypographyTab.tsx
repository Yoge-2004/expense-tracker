/**
 * @file TypographyTab.tsx
 * @description Typography selector and custom TTF/OTF font importer tab for ThemeStudioModal.
 */
import React from 'react';
import { ActivityIndicator, Platform, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { FontChoice, ThemeColors } from '../../constants/theme';
import { themeStudioStyles as styles } from './styles';

const FONT_OPTIONS = [
  {
    id: 'grotesk',
    name: 'Modern Grotesk',
    sub: 'Hanken Grotesk · Clean, crisp, high-density sans-serif',
    sample: '1,234.50 · Grotesk sans-serif typography preview',
    fontFamily: 'HankenGrotesk_600SemiBold',
  },
  {
    id: 'fraunces',
    name: 'Editorial Serif',
    sub: 'Fraunces · High-contrast serif typography',
    sample: '1,234.50 · Editorial serif typography preview',
    fontFamily: 'Fraunces_600SemiBold',
  },
  {
    id: 'mono',
    name: 'Financial Monospace',
    sub: 'IBM Plex Mono · Columnar accounting & tabular digits',
    sample: '1,234.50 · 0123456789 monospace digits',
    fontFamily: 'IBMPlexMono_600SemiBold',
  },
  {
    id: 'system',
    name: 'System Default',
    sub: 'Platform Standard · Native iOS SF Pro / Android Roboto',
    sample: '1,234.50 · System default font family',
    fontFamily: Platform.select({ ios: 'System', android: 'Roboto' }),
  },
] as const;

export interface TypographyTabProps {
  colors: ThemeColors;
  currencySymbol?: string;
  fontChoice: FontChoice;
  customFontFamily: string | null;
  isFontLoading: boolean;
  fontStatusMsg: string | null;
  onSelectFont: (font: FontChoice) => void;
  onImportCustomFont: () => void;
}

export const TypographyTab: React.FC<TypographyTabProps> = ({
  colors: c,
  currencySymbol = '$',
  fontChoice,
  customFontFamily,
  isFontLoading,
  fontStatusMsg,
  onSelectFont,
  onImportCustomFont,
}) => (
  <View style={styles.sectionWrap}>
    <Text style={[styles.sectionHeading, { color: c.text }]}>Font Family Selection</Text>
    <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
      Choose the typographic personality that fits your financial workflow:
    </Text>

    <View style={styles.fontCardsList}>
      {FONT_OPTIONS.map((f) => {
        const isSelected = fontChoice === f.id;
        return (
          <TouchableOpacity
            key={f.id}
            activeOpacity={0.8}
            onPress={() => onSelectFont(f.id)}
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
              <View style={styles.flexOne}>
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
                {currencySymbol}{f.sample}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>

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
          onPress={() => onSelectFont('custom')}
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
            <View style={styles.flexOne}>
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
              {currencySymbol}1,234.50 · Custom font typography preview
            </Text>
          </View>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onImportCustomFont}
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
        <Text
          style={[
            styles.successBanner,
            { color: fontStatusMsg.includes('Failed') || fontStatusMsg.includes('valid') ? c.accent : c.success },
          ]}
        >
          {fontStatusMsg}
        </Text>
      )}
    </View>
  </View>
);
