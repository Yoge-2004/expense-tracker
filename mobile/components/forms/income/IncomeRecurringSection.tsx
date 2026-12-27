/**
 * @module components/forms/IncomeRecurringSection
 * @description Recurring income toggle, frequency selector, and custom interval input for IncomeFormTab.
 */
import React, { memo } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LuxurySwitch } from '../../ui';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { IncomeKind } from '../../../utils/insights/moneyFlow';
import { formStyles as styles } from '../formStyles';

export type IncomeFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';

interface IncomeRecurringSectionProps {
  colors: ThemeColors;
  successInk: string;
  incomeKind: '' | IncomeKind;
  incomeIsRecurring: boolean;
  setIncomeIsRecurring: (val: boolean) => void;
  incomeFrequency: IncomeFrequency;
  setIncomeFrequency: (val: IncomeFrequency) => void;
  incomeIntervalDays: string;
  setIncomeIntervalDays: (val: string) => void;
}

const FREQUENCIES: readonly IncomeFrequency[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'];

export const IncomeRecurringSection = memo(function IncomeRecurringSection({
  colors: c,
  successInk,
  incomeKind,
  incomeIsRecurring,
  setIncomeIsRecurring,
  incomeFrequency,
  setIncomeFrequency,
  incomeIntervalDays,
  setIncomeIntervalDays,
}: IncomeRecurringSectionProps) {
  const isNonRecurringKind = incomeKind === 'REIMBURSEMENT' || incomeKind === 'CUSTODY';

  return (
    <>
      <View style={[styles.recurringToggleRow, { backgroundColor: c.inputBg }, isNonRecurringKind && styles.hiddenGroup]}>
        <View style={styles.recurringToggleLeft}>
          <Ionicons name="repeat" size={20} color={incomeIsRecurring ? successInk : c.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.recurringTitle, { color: c.text }]}>Repeat automatically</Text>
            <Text style={[styles.recurringSub, { color: c.textMuted }]}>Salary, retainer, or fixed income</Text>
          </View>
        </View>
        <LuxurySwitch
          value={incomeIsRecurring}
          onValueChange={setIncomeIsRecurring}
          colors={c}
          activeColor={c.success}
          accessibilityLabel="Repeat automatically"
        />
      </View>

      {incomeIsRecurring && !isNonRecurringKind && (
        <View style={[styles.recurringBox, { backgroundColor: c.inputBg }]}>
          <Text style={[styles.recurringBoxLabel, { color: successInk }]}>Payment schedule</Text>
          <View style={styles.freqRow}>
            {FREQUENCIES.map((freq) => {
              const isSelected = incomeFrequency === freq;
              return (
                <TouchableOpacity
                  key={freq}
                  activeOpacity={0.8}
                  onPress={() => setIncomeFrequency(freq)}
                  style={[styles.freqChip, { backgroundColor: isSelected ? c.success : c.card }]}
                >
                  <Text
                    style={[
                      styles.freqChipText,
                      { color: isSelected ? c.onSuccess : c.text, fontWeight: isSelected ? '700' : '500' },
                    ]}
                  >
                    {freq.charAt(0) + freq.slice(1).toLowerCase()}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {incomeFrequency === 'CUSTOM' && (
            <View style={{ marginTop: 4 }}>
              <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Repeat every (days)</Text>
              <TextInput
                style={[styles.customDaysInput, { backgroundColor: c.card, color: c.text }]}
                keyboardType="number-pad"
                placeholder="e.g. 14, 30, 45"
                placeholderTextColor={c.textMuted}
                value={incomeIntervalDays}
                onChangeText={setIncomeIntervalDays}
              />
            </View>
          )}
        </View>
      )}
    </>
  );
});
