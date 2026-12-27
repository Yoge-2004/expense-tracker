/**
 * @file TypographyTab.tsx
 * @description Typography selector and custom TTF/OTF font importer tab for ThemeStudioModal.
 */
import React from 'react';
import { Platform, TouchableOpacity, View } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { SignaturePulseMark } from '../ui/motion/SignatureLoader';
import { Ionicons } from '@expo/vector-icons';
import type { FontChoice, ThemeColors } from '../../constants/theme';
import { themeStudioStyles as styles } from './styles';

const SYMBOL_PREVIEW = '₹ € £ ¥ ₿ · → ← × ÷ ± ≈ ≤ ≥ ✓ ★';

const FONT_OPTIONS = [
  {
    id: 'fraunces',
    name: 'Editorial Luxury',
    sub: 'Fraunces display serif · Hanken Grotesk body · IBM Plex Mono',
    sample: '84,053.00 · Private-bank editorial pairing',
    fontFamily: 'Fraunces_600SemiBold',
  },
  {
    id: 'grotesk',
    name: 'Modern Grotesk',
    sub: 'Hanken Grotesk · Clean, crisp, high-density sans-serif',
    sample: '1,234.50 · Grotesk sans-serif typography preview',
    fontFamily: 'HankenGrotesk_600SemiBold',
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
    <Text style={[styles.sectionHeading, { color: c.text }]}>Font pairing</Text>
    <Text style={[styles.sectionDescription, { color: c.textMuted }]}>
      Changes apply immediately across headings, rows, and balances.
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
                backgroundColor: isSelected ? c.cardTotalBg : c.inputBg,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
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
            <View style={[styles.sampleBox, { backgroundColor: c.surface, gap: 4 }]}>
              <Text
                style={[
                  styles.sampleText,
                  { color: c.text, fontFamily: f.fontFamily || undefined, fontWeight: undefined },
                ]}
              >
                {currencySymbol}{f.sample}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: c.textMuted,
                  fontFamily: f.fontFamily || undefined,
                }}
              >
                {SYMBOL_PREVIEW}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>

    <Text style={[styles.subSectionTitle, { color: c.textMuted, marginTop: 18 }]}>
      Custom font (.ttf or .otf)
    </Text>
    <View style={[styles.customBgCard, { backgroundColor: c.inputBg }]}>
      <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
        Import any font file from Google Fonts, Adobe, or your own files.
      </Text>

      {customFontFamily && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => onSelectFont('custom')}
          style={[
            styles.fontCard,
            {
              backgroundColor: fontChoice === 'custom' ? c.cardTotalBg : c.surface,
            },
          ]}
        >
          <View style={styles.fontCardHeader}>
            <View style={styles.flexOne}>
              <Text style={[styles.fontCardTitle, { color: c.text }]}>
                {customFontFamily.replace('UserCustom_', '')} (imported)
              </Text>
              <Text style={[styles.fontCardSub, { color: c.textMuted }]}>
                Loaded custom font
              </Text>
            </View>
            {fontChoice === 'custom' && (
              <View style={[styles.checkBadge, { backgroundColor: c.primary }]}>
                <Ionicons name="checkmark" size={14} color={c.onPrimary} />
              </View>
            )}
          </View>
          <View style={[styles.sampleBox, { backgroundColor: c.card, gap: 4 }]}>
            <Text style={[styles.sampleText, { color: c.text, fontFamily: customFontFamily || undefined }]}>
              {currencySymbol}1,234.50 · Custom font preview
            </Text>
            <Text style={{ fontSize: 12, color: c.textMuted, fontFamily: customFontFamily || undefined }}>
              {SYMBOL_PREVIEW}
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
        accessibilityLabel="Import custom font file"
      >
        {isFontLoading ? (
          <SignaturePulseMark size="sm" color={c.onPrimary} />
        ) : (
          <Ionicons name="folder-open-outline" size={16} color={c.onPrimary} />
        )}
        <Text style={[styles.uploadButtonText, { color: c.onPrimary }]}>
          {isFontLoading ? 'Loading font...' : 'Import font file'}
        </Text>
      </TouchableOpacity>

      {fontStatusMsg && (
        <Text
          style={[
            styles.successBanner,
            {
              color:
                /failed|valid|aren’t supported|could not|error/i.test(fontStatusMsg)
                  ? c.danger
                  : c.success,
            },
          ]}
        >
          {fontStatusMsg}
        </Text>
      )}
    </View>
  </View>
);
