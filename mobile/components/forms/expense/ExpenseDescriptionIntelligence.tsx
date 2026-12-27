/**
 * @module components/forms/ExpenseDescriptionIntelligence
 * @description Description input field with live ML auto-categorization, merchant
 * suggestions strip, AI category recommendation banner, and duplicate detection warning.
 */
import React, { memo } from 'react';
import { View, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, getCategoryIconName, radius } from '../../../constants/theme';
import { formStyles as styles } from '../formStyles';

export interface AiCategorySuggestion {
  category: string;
  confidence: number;
  matchedCatId?: number;
  matchedCatName?: string;
}

export interface ExpenseDescriptionIntelligenceProps {
  colors: ThemeColors;
  description: string;
  focusedField: string | null;
  setFocusedField: (field: string | null) => void;
  errors: Record<string, string>;
  isAiClassifying: boolean;
  merchantSuggestions: { merchant: string; similarity: number }[];
  aiSuggestion: AiCategorySuggestion | null;
  duplicateMatch: { text: string; similarity: number } | null;
  categoryId: number | null;
  setCategoryId: (val: number | null) => void;
  userOverrodeCategory: { current: boolean };
  applyMerchantSuggestion: (merchant: string) => void;
  handleSmsDetectionInDesc: (text: string) => void;
}

export const ExpenseDescriptionIntelligence = memo(function ExpenseDescriptionIntelligence({
  colors: c,
  description,
  focusedField,
  setFocusedField,
  errors,
  isAiClassifying,
  merchantSuggestions,
  aiSuggestion,
  duplicateMatch,
  categoryId,
  setCategoryId,
  userOverrodeCategory,
  applyMerchantSuggestion,
  handleSmsDetectionInDesc,
}: ExpenseDescriptionIntelligenceProps) {
  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const primaryOnCard = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);
  const warnInk = ensureColorContrast(c.warning, c.card, 4.5);

  return (
    <View style={styles.fieldGroup}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Description or merchant</Text>
        {isAiClassifying ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <ActivityIndicator size="small" color={primaryOnCard} />
            <Text style={{ fontSize: 11, color: c.textMuted, fontWeight: '500' }}>Matching category</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Ionicons name="sparkles-outline" size={12} color={primaryOnCard} />
            <Text style={{ fontSize: 11, color: primaryOnCard, fontWeight: '600' }}>Auto-categorize</Text>
          </View>
        )}
      </View>

      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: c.inputBg,
            borderColor: errors.description
              ? c.danger
              : focusedField === 'expenseDesc'
              ? c.primary
              : 'transparent',
          },
        ]}
      >
        <Ionicons
          name="pencil-outline"
          size={18}
          color={errors.description ? c.danger : focusedField === 'expenseDesc' ? primaryInk : c.textMuted}
          style={styles.inputIcon}
        />
        <TextInput
          style={[styles.textInput, { color: c.text }]}
          placeholder="e.g. Blue Tokai Coffee, Figma plan"
          placeholderTextColor={c.textMuted}
          value={description}
          maxLength={255}
          onChangeText={(v) => handleSmsDetectionInDesc(v)}
          onFocus={() => setFocusedField('expenseDesc')}
          onBlur={() => setFocusedField(null)}
        />
      </View>
      {!!errors.description && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.description}</Text>}

      {merchantSuggestions.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center', paddingTop: 2 }}>
          <Text style={{ fontSize: 11, color: c.textMuted, fontWeight: '500' }}>Matched:</Text>
          {merchantSuggestions.map((item, idx) => (
            <TouchableOpacity
              key={idx}
              activeOpacity={0.75}
              onPress={() => applyMerchantSuggestion(item.merchant)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: c.inputBg,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: radius.pill,
              }}
            >
              <Ionicons name="checkmark-circle-outline" size={12} color={primaryInk} />
              <Text style={{ fontSize: 11.5, fontWeight: '600', color: c.text }}>{item.merchant}</Text>
              <Text numeric style={{ fontSize: 10.5, color: primaryInk, fontWeight: '700' }}>
                {Math.round(item.similarity * 100)}%
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {aiSuggestion && (
        <View
          style={{
            backgroundColor: c.inputBg,
            borderRadius: 14,
            padding: 12,
            marginTop: 2,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, flexWrap: 'wrap' }}>
            <Ionicons name={getCategoryIconName(aiSuggestion.matchedCatName || aiSuggestion.category)} size={14} color={primaryInk} />
            <Text style={{ fontSize: 12.5, fontWeight: '600', color: c.text }}>
              Suggested:{' '}
              <Text style={{ fontWeight: '700', color: primaryInk }}>
                {aiSuggestion.matchedCatName ||
                  aiSuggestion.category.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())}
              </Text>
            </Text>
            <Text numeric style={{ fontSize: 11, fontWeight: '600', color: ensureColorContrast(c.success, c.inputBg, 4.5) }}>
              {Math.round(aiSuggestion.confidence * 100)}%
            </Text>
          </View>
          {aiSuggestion.matchedCatId && categoryId !== aiSuggestion.matchedCatId && (
            <TouchableOpacity
              onPress={() => {
                if (aiSuggestion.matchedCatId) {
                  setCategoryId(aiSuggestion.matchedCatId);
                  userOverrodeCategory.current = false;
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                }
              }}
              style={{
                backgroundColor: c.primary,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: radius.pill,
              }}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '700', color: c.onPrimary }}>Apply</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {duplicateMatch && (
        <View
          style={{
            backgroundColor: c.warning + '1A',
            borderRadius: 12,
            padding: 12,
            marginTop: 2,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Ionicons name="warning-outline" size={18} color={warnInk} />
          <View style={{ flex: 1 }}>
            <Text numeric style={{ fontSize: 12, fontWeight: '700', color: warnInk }}>
              Similar entry found ({Math.round(duplicateMatch.similarity * 100)}% match)
            </Text>
            <Text style={{ fontSize: 11.5, color: c.textMuted, marginTop: 2 }}>
              &quot;{duplicateMatch.text}&quot; was logged recently with this amount.
            </Text>
          </View>
        </View>
      )}
    </View>
  );
});
