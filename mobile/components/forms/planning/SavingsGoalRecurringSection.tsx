/**
 * @file SavingsGoalRecurringSection.tsx
 * @description Recurring installment configuration panel for SavingsGoalFormTab.
 */
import React, { memo } from 'react';
import { View, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { formStyles as styles } from '../formStyles';

const FREQUENCIES = ['MONTHLY', 'WEEKLY', 'BI_WEEKLY', 'YEARLY', 'CUSTOM'] as const;

export interface SavingsGoalRecurringSectionProps {
  colors: ThemeColors;
  currSymbol: string;
  warnInk: string;
  warnOnCard: string;
  goalRecurringAmount: string;
  setGoalRecurringAmount: (val: string) => void;
  goalFrequency: string;
  setGoalFrequency: (val: string) => void;
  goalIntervalDays: string;
  setGoalIntervalDays: (val: string) => void;
}

export const SavingsGoalRecurringSection = memo(function SavingsGoalRecurringSection({
  colors: c,
  currSymbol,
  warnInk,
  warnOnCard,
  goalRecurringAmount,
  setGoalRecurringAmount,
  goalFrequency,
  setGoalFrequency,
  goalIntervalDays,
  setGoalIntervalDays,
}: SavingsGoalRecurringSectionProps) {
  return (
    <View style={[styles.recurringBox, { backgroundColor: c.inputBg }]}>
      <View style={styles.fieldGroup}>
        <Text style={[styles.fieldLabel, { color: warnInk }]}>Installment amount ({currSymbol})</Text>
        <View style={[styles.amountInputWrap, { backgroundColor: c.card }]}>
          <Text style={[styles.currencyPrefix, { color: warnOnCard }]}>{currSymbol}</Text>
          <TextInput
            style={[styles.amountInput, { color: c.text }]}
            placeholder="1000.00"
            placeholderTextColor={c.textMuted}
            keyboardType="decimal-pad"
            value={goalRecurringAmount}
            onChangeText={setGoalRecurringAmount}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.recurringBoxLabel, { color: c.textMuted }]}>Deposit schedule</Text>
        <View style={styles.freqRow}>
          {FREQUENCIES.map((freq) => {
            const isSel = goalFrequency === freq;
            return (
              <TouchableOpacity
                key={freq}
                activeOpacity={0.8}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setGoalFrequency(freq);
                }}
                style={[styles.freqChip, { backgroundColor: isSel ? c.warning : c.card }]}
              >
                <Text
                  style={[
                    styles.freqChipText,
                    { color: isSel ? c.onWarning : c.text, fontWeight: isSel ? '700' : '500' },
                  ]}
                >
                  {(freq.charAt(0) + freq.slice(1).toLowerCase()).replace('_', '-')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {goalFrequency === 'CUSTOM' && (
        <View style={styles.fieldGroup}>
          <Text style={[styles.recurringBoxLabel, { color: c.textMuted }]}>Repeat every (days)</Text>
          <TextInput
            style={[styles.customDaysInput, { backgroundColor: c.card, color: c.text }]}
            placeholder="e.g. 30"
            placeholderTextColor={c.textMuted}
            keyboardType="number-pad"
            value={goalIntervalDays}
            onChangeText={setGoalIntervalDays}
          />
        </View>
      )}
    </View>
  );
});
