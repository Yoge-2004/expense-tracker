/**
 * @module components/forms/SavingsGoalFormTab
 * @description Form tab for defining or updating savings goals with target amounts, deadlines,
 * and optional automated recurring deposit rules.
 *
 * @example
 * ```tsx
 * <SavingsGoalFormTab form={savingsGoalForm} />
 * ```
 */
import React, { memo } from 'react';
import {
  View,
  TouchableOpacity,
} from 'react-native';
import { AppButton, LuxurySwitch } from '../ui';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { StaggeredView } from '../StaggeredView';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { formStyles as styles } from './formStyles';

import { useSavingsGoalForm } from '../../hooks/useSavingsGoalForm';

export interface SavingsGoalFormTabProps {
  colors: ThemeColors;
  currSymbol: string;
  onPickDate: () => void;
  form?: ReturnType<typeof useSavingsGoalForm>;
  goalName?: string;
  setGoalName?: (val: string) => void;
  goalTargetAmount?: string;
  setGoalTargetAmount?: (val: string) => void;
  goalInitialAmount?: string;
  setGoalInitialAmount?: (val: string) => void;
  goalTargetDate?: string;
  goalIsRecurring?: boolean;
  setGoalIsRecurring?: (val: boolean) => void;
  goalRecurringAmount?: string;
  setGoalRecurringAmount?: (val: string) => void;
  goalFrequency?: string;
  setGoalFrequency?: (val: string) => void;
  goalIntervalDays?: string;
  setGoalIntervalDays?: (val: string) => void;
  focusedField?: string | null;
  setFocusedField?: (field: string | null) => void;
  submitError?: string | null;
  handleSaveSavingsGoal?: () => void;
  isSubmitting?: boolean;
  isEditMode: boolean;
  editType?: string;
}

export const SavingsGoalFormTab = memo(function SavingsGoalFormTab(props: SavingsGoalFormTabProps) {
  const { colors: c, currSymbol, onPickDate, form, isEditMode, editType } = props;

  const goalName = props.goalName ?? form?.goalName ?? '';
  const setGoalName = props.setGoalName ?? form?.setGoalName ?? (() => {});
  const goalTargetAmount = props.goalTargetAmount ?? form?.goalTargetAmount ?? '';
  const setGoalTargetAmount = props.setGoalTargetAmount ?? form?.setGoalTargetAmount ?? (() => {});
  const goalInitialAmount = props.goalInitialAmount ?? form?.goalInitialAmount ?? '';
  const setGoalInitialAmount = props.setGoalInitialAmount ?? form?.setGoalInitialAmount ?? (() => {});
  const goalTargetDate = props.goalTargetDate ?? form?.goalTargetDate ?? '';
  const goalIsRecurring = props.goalIsRecurring !== undefined ? props.goalIsRecurring : (form?.goalIsRecurring ?? false);
  const setGoalIsRecurring = props.setGoalIsRecurring ?? form?.setGoalIsRecurring ?? (() => {});
  const goalRecurringAmount = props.goalRecurringAmount ?? form?.goalRecurringAmount ?? '';
  const setGoalRecurringAmount = props.setGoalRecurringAmount ?? form?.setGoalRecurringAmount ?? (() => {});
  const goalFrequency = props.goalFrequency ?? form?.goalFrequency ?? 'MONTHLY';
  const setGoalFrequency = props.setGoalFrequency ?? form?.setGoalFrequency ?? (() => {});
  const goalIntervalDays = props.goalIntervalDays ?? form?.goalIntervalDays ?? '30';
  const setGoalIntervalDays = props.setGoalIntervalDays ?? form?.setGoalIntervalDays ?? (() => {});
  const focusedField = props.focusedField !== undefined ? props.focusedField : (form?.focusedField ?? null);
  const setFocusedField = props.setFocusedField ?? form?.setFocusedField ?? (() => {});
  const submitError = props.submitError !== undefined ? props.submitError : (form?.submitError ?? null);
  const handleSaveSavingsGoal = props.handleSaveSavingsGoal ?? form?.handleSaveSavingsGoal ?? (() => {});
  const isSubmitting = props.isSubmitting !== undefined ? props.isSubmitting : (form?.isSubmitting ?? false);

  const warnInk = ensureColorContrast(c.warning, c.inputBg, 4.5);
  const warnOnCard = ensureColorContrast(c.warning, c.card, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Goal name</Text>
          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: focusedField === 'goalName' ? c.warning : 'transparent',
              },
            ]}
          >
            <Ionicons name="flag-outline" size={18} color={warnInk} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: c.text }]}
              placeholder="e.g. Emergency fund, bike upgrade"
              placeholderTextColor={c.textMuted}
              value={goalName}
              onChangeText={setGoalName}
              onFocus={() => setFocusedField('goalName')}
              onBlur={() => setFocusedField(null)}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Target amount ({currSymbol})</Text>
          <View
            style={[
              styles.amountInputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: focusedField === 'goalTarget' ? c.warning : 'transparent',
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: warnInk }]}>{currSymbol}</Text>
            <TextInput
              style={[styles.amountInput, { color: c.text }]}
              placeholder="10000.00"
              placeholderTextColor={c.textMuted}
              keyboardType="decimal-pad"
              value={goalTargetAmount}
              onFocus={() => setFocusedField('goalTarget')}
              onBlur={() => setFocusedField(null)}
              onChangeText={setGoalTargetAmount}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Already saved ({currSymbol})</Text>
          <View style={[styles.amountInputWrap, { backgroundColor: c.inputBg }]}>
            <Text style={[styles.currencyPrefix, { color: c.textMuted }]}>{currSymbol}</Text>
            <TextInput
              style={[styles.amountInput, { color: c.text }]}
              placeholder="0.00"
              placeholderTextColor={c.textMuted}
              keyboardType="decimal-pad"
              value={goalInitialAmount}
              onChangeText={setGoalInitialAmount}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Target date</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onPickDate}
            style={[
              styles.inputWrap,
              {
                backgroundColor: c.inputBg,
                justifyContent: 'space-between',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="calendar-outline" size={18} color={warnInk} />
              <Text numeric style={{ fontSize: 14.5, fontWeight: '600', color: c.text }}>
                {goalTargetDate || 'Select date'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </TouchableOpacity>
        </View>

        {/* Recurring Chit / RD Switch */}
        <View style={[styles.recurringToggleRow, { backgroundColor: c.inputBg }]}>
          <View style={styles.recurringToggleLeft}>
            <Ionicons name="shield-checkmark-outline" size={20} color={goalIsRecurring ? warnInk : c.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.recurringTitle, { color: c.text }]}>Recurring chit or deposit</Text>
              <Text style={[styles.recurringSub, { color: c.textMuted }]}>
                Track scheduled RD, chit, or SIP deposits
              </Text>
            </View>
          </View>

          <LuxurySwitch
            value={goalIsRecurring}
            onValueChange={(nextVal) => {
              setGoalIsRecurring(nextVal);
              if (nextVal && !goalRecurringAmount && goalTargetAmount) {
                setGoalRecurringAmount(String(Math.round(Number.parseFloat(goalTargetAmount) / 12) || ''));
              }
            }}
            colors={c}
            activeColor={c.warning}
            accessibilityLabel="Recurring chit or deposit"
          />
        </View>

        {/* Recurring Installment Configuration Panel */}
        {goalIsRecurring && (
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
                {['MONTHLY', 'WEEKLY', 'BI_WEEKLY', 'YEARLY', 'CUSTOM'].map((freq) => {
                  const isSel = goalFrequency === freq;
                  return (
                    <TouchableOpacity
                      key={freq}
                      activeOpacity={0.8}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                        setGoalFrequency(freq);
                      }}
                      style={[
                        styles.freqChip,
                        {
                          backgroundColor: isSel ? c.warning : c.card,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.freqChipText,
                          {
                            color: isSel ? c.onWarning : c.text,
                            fontWeight: isSel ? '700' : '500',
                          },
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
                  style={[
                    styles.customDaysInput,
                    {
                      backgroundColor: c.card,
                      color: c.text,
                    },
                  ]}
                  placeholder="e.g. 30"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  value={goalIntervalDays}
                  onChangeText={setGoalIntervalDays}
                />
              </View>
            )}
          </View>
        )}

        {!!submitError && (
          <View style={[styles.submitErrorBanner, { backgroundColor: c.danger + '18' }]}>
            <Ionicons name="alert-circle" size={16} color={dangerOnCard} />
            <Text style={[styles.submitErrorText, { color: dangerOnCard }]}>{submitError}</Text>
          </View>
        )}

        <AppButton
          colors={c}
          label={
            isEditMode && editType === 'savings'
              ? 'Update goal'
              : goalIsRecurring
                ? 'Start recurring plan'
                : 'Save goal'
          }
          icon="flag-outline"
          iconPosition="right"
          size="lg"
          bgColor={c.warning}
          fgColor={c.onWarning}
          loading={isSubmitting}
          onPress={handleSaveSavingsGoal}
        />
      </View>
    </StaggeredView>
  );
});
