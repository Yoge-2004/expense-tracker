/**
 * @module components/forms/ExpenseRecurringSection
 * @description Recurring subscription toggle row and billing-cycle frequency selector
 * for ExpenseFormTab.
 */
import React, { memo } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LuxurySwitch } from '../../ui/motion/MotionPrimitives';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { formStyles as styles } from '../formStyles';

const BILLING_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'] as const;

export interface ExpenseRecurringSectionProps {
  colors: ThemeColors;
  theme: 'dark' | 'light';
  isRecurring: boolean;
  toggleRecurring: (val: boolean) => void;
  isEditMode: boolean;
  frequency: string;
  setFrequency: (val: string) => void;
  intervalDays: string;
  setIntervalDays: (val: string) => void;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

export const ExpenseRecurringSection = memo(function ExpenseRecurringSection({
  colors: c,
  theme,
  isRecurring,
  toggleRecurring,
  isEditMode,
  frequency,
  setFrequency,
  intervalDays,
  setIntervalDays,
  errors,
  setErrors,
}: ExpenseRecurringSectionProps) {
  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <>
      <View style={[styles.recurringToggleRow, { backgroundColor: c.inputBg }]}>
        <View style={styles.recurringToggleLeft}>
          <Ionicons name="repeat" size={20} color={isRecurring ? primaryInk : c.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.recurringTitle, { color: c.text }]}>Repeat automatically</Text>
            <Text style={[styles.recurringSub, { color: c.textMuted }]}>Track this as a subscription</Text>
          </View>
        </View>

        <LuxurySwitch
          value={isRecurring}
          onValueChange={(val) => toggleRecurring(val)}
          colors={c}
          isLight={theme === 'light'}
          accessibilityLabel="Repeat automatically"
        />
      </View>

      {isRecurring && !isEditMode && (
        <View style={[styles.recurringBox, { backgroundColor: c.inputBg }]}>
          <Text style={[styles.recurringBoxLabel, { color: c.textMuted }]}>Billing cycle</Text>
          <View style={styles.freqRow}>
            {BILLING_FREQUENCIES.map((freq) => {
              const isSelected = frequency === freq;
              return (
                <TouchableOpacity
                  key={freq}
                  activeOpacity={0.8}
                  onPress={() => setFrequency(freq)}
                  style={[styles.freqChip, { backgroundColor: isSelected ? c.primary : c.card }]}
                >
                  <Text
                    style={[
                      styles.freqChipText,
                      { color: isSelected ? c.onPrimary : c.text, fontWeight: isSelected ? '700' : '500' },
                    ]}
                  >
                    {freq.charAt(0) + freq.slice(1).toLowerCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {frequency === 'CUSTOM' && (
            <View style={{ marginTop: 4 }}>
              <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Repeat every (days)</Text>
              <TextInput
                style={[
                  styles.customDaysInput,
                  {
                    backgroundColor: c.card,
                    borderColor: errors.intervalDays ? c.danger : 'transparent',
                    color: c.text,
                  },
                ]}
                keyboardType="number-pad"
                placeholder="e.g. 14, 45, 90"
                placeholderTextColor={c.textMuted}
                value={intervalDays}
                onChangeText={(v) => {
                  setIntervalDays(v);
                  if (errors.intervalDays) setErrors((prev) => ({ ...prev, intervalDays: '' }));
                }}
              />
              {!!errors.intervalDays && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.intervalDays}</Text>}
            </View>
          )}
        </View>
      )}
    </>
  );
});
