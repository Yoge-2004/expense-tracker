/**
 * @module components/forms/IncomeFormTab
 * @description Form tab for recording salary, freelance, dividend, or reimbursement income
 * entries with optional recurring schedules.
 *
 * @example
 * ```tsx
 * <IncomeFormTab form={incomeForm} />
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
import { StaggeredView } from '../StaggeredView';
import { ChoiceChips } from '../ChoiceChips';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { IncomeKind } from '../../utils/moneyFlow';
import { formStyles as styles } from './formStyles';

import { useIncomeForm } from '../../hooks/useIncomeForm';

export interface IncomeFormTabProps {
  colors: ThemeColors;
  currSymbol: string;
  categories: { id: number; name: string }[];
  onPickDate: () => void;
  form?: ReturnType<typeof useIncomeForm>;
  incomeSource?: string;
  setIncomeSource?: (val: string) => void;
  incomeAmount?: string;
  setIncomeAmount?: (val: string) => void;
  incomeDate?: string;
  incomeDesc?: string;
  setIncomeDesc?: (val: string) => void;
  incomeKind?: '' | IncomeKind;
  setIncomeKind?: (val: '' | IncomeKind) => void;
  incomeCountsToward?: string;
  setIncomeCountsToward?: (val: string) => void;
  incomeMonthOptions?: { value: string; label: string }[];
  incomeReimbursedCategoryId?: number | null;
  setIncomeReimbursedCategoryId?: (val: number | null) => void;
  incomeIsRecurring?: boolean;
  setIncomeIsRecurring?: (val: boolean) => void;
  incomeFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
  setIncomeFrequency?: (val: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM') => void;
  incomeIntervalDays?: string;
  setIncomeIntervalDays?: (val: string) => void;
  focusedField?: string | null;
  setFocusedField?: (field: string | null) => void;
  submitError?: string | null;
  handleSaveIncome?: () => void;
  isSubmitting?: boolean;
  isEditMode: boolean;
  editType?: string;
}

export const IncomeFormTab = memo(function IncomeFormTab(props: IncomeFormTabProps) {
  const { colors: c, currSymbol, categories, onPickDate, form, isEditMode, editType } = props;

  const incomeSource = props.incomeSource ?? form?.incomeSource ?? '';
  const setIncomeSource = props.setIncomeSource ?? form?.setIncomeSource ?? (() => {});
  const incomeAmount = props.incomeAmount ?? form?.incomeAmount ?? '';
  const setIncomeAmount = props.setIncomeAmount ?? form?.setIncomeAmount ?? (() => {});
  const incomeDate = props.incomeDate ?? form?.incomeDate ?? '';
  const incomeDesc = props.incomeDesc ?? form?.incomeDesc ?? '';
  const setIncomeDesc = props.setIncomeDesc ?? form?.setIncomeDesc ?? (() => {});
  const incomeKind = props.incomeKind !== undefined ? props.incomeKind : (form?.incomeKind ?? '');
  const setIncomeKind = props.setIncomeKind ?? form?.setIncomeKind ?? (() => {});
  const incomeCountsToward = props.incomeCountsToward ?? form?.incomeCountsToward ?? '';
  const setIncomeCountsToward = props.setIncomeCountsToward ?? form?.setIncomeCountsToward ?? (() => {});
  const incomeMonthOptions = props.incomeMonthOptions ?? form?.incomeMonthOptions ?? [];
  const incomeReimbursedCategoryId = props.incomeReimbursedCategoryId !== undefined ? props.incomeReimbursedCategoryId : (form?.incomeReimbursedCategoryId ?? null);
  const setIncomeReimbursedCategoryId = props.setIncomeReimbursedCategoryId ?? form?.setIncomeReimbursedCategoryId ?? (() => {});
  const incomeIsRecurring = props.incomeIsRecurring !== undefined ? props.incomeIsRecurring : (form?.incomeIsRecurring ?? false);
  const setIncomeIsRecurring = props.setIncomeIsRecurring ?? form?.setIncomeIsRecurring ?? (() => {});
  const incomeFrequency = props.incomeFrequency ?? form?.incomeFrequency ?? 'MONTHLY';
  const setIncomeFrequency = props.setIncomeFrequency ?? form?.setIncomeFrequency ?? (() => {});
  const incomeIntervalDays = props.incomeIntervalDays ?? form?.incomeIntervalDays ?? '1';
  const setIncomeIntervalDays = props.setIncomeIntervalDays ?? form?.setIncomeIntervalDays ?? (() => {});
  const focusedField = props.focusedField !== undefined ? props.focusedField : (form?.focusedField ?? null);
  const setFocusedField = props.setFocusedField ?? form?.setFocusedField ?? (() => {});
  const submitError = props.submitError !== undefined ? props.submitError : (form?.submitError ?? null);
  const handleSaveIncome = props.handleSaveIncome ?? form?.handleSaveIncome ?? (() => {});
  const isSubmitting = props.isSubmitting !== undefined ? props.isSubmitting : (form?.isSubmitting ?? false);

  const successInk = ensureColorContrast(c.success, c.inputBg, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Source or payer</Text>
          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: focusedField === 'incomeSource' ? c.success : 'transparent',
              },
            ]}
          >
            <Ionicons name="cash-outline" size={18} color={successInk} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: c.text }]}
              placeholder="e.g. Salary, consulting invoice"
              placeholderTextColor={c.textMuted}
              value={incomeSource}
              onChangeText={setIncomeSource}
              onFocus={() => setFocusedField('incomeSource')}
              onBlur={() => setFocusedField(null)}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Amount ({currSymbol})</Text>
          <View
            style={[
              styles.amountInputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: focusedField === 'incomeAmount' ? c.success : 'transparent',
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: successInk }]}>{currSymbol}</Text>
            <TextInput
              style={[styles.amountInput, { color: c.text }]}
              placeholder="0.00"
              placeholderTextColor={c.textMuted}
              keyboardType="decimal-pad"
              value={incomeAmount}
              onFocus={() => setFocusedField('incomeAmount')}
              onBlur={() => setFocusedField(null)}
              onChangeText={setIncomeAmount}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Date received</Text>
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
              <Ionicons name="calendar-outline" size={18} color={successInk} />
              <Text numeric style={{ fontSize: 14.5, fontWeight: '600', color: c.text }}>
                {incomeDate || 'Select date'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </TouchableOpacity>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Note (optional)</Text>
          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: focusedField === 'incomeDesc' ? c.success : 'transparent',
              },
            ]}
          >
            <Ionicons name="document-text-outline" size={18} color={c.textMuted} style={styles.inputIcon} />
            <TextInput
              style={[styles.textInput, { color: c.text }]}
              placeholder="e.g. Monthly direct deposit"
              placeholderTextColor={c.textMuted}
              value={incomeDesc}
              onChangeText={setIncomeDesc}
              onFocus={() => setFocusedField('incomeDesc')}
              onBlur={() => setFocusedField(null)}
            />
          </View>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Type</Text>
          <ChoiceChips
            options={[
              { value: '', label: 'Automatic' },
              { value: 'SALARY', label: 'Salary' },
              { value: 'OTHER', label: 'Other income' },
              { value: 'REIMBURSEMENT', label: 'Money back' },
              { value: 'CUSTODY', label: 'Safekeeping' },
            ]}
            value={incomeKind}
            onChange={(next) => {
              setIncomeKind(next as '' | IncomeKind);
              if (next === 'REIMBURSEMENT' || next === 'CUSTODY') setIncomeIsRecurring(false);
            }}
            colors={c}
          />
          {incomeKind === 'CUSTODY' && (
            <Text style={{ color: c.textMuted, fontSize: 12, marginTop: 4, lineHeight: 17 }}>
              Safekeeping stays logged with a badge and is excluded from monthly and total inflows and outflows.
            </Text>
          )}
        </View>

        {incomeKind !== 'CUSTODY' && (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Counts toward</Text>
            <ChoiceChips
              options={incomeMonthOptions}
              value={incomeCountsToward}
              onChange={setIncomeCountsToward}
              colors={c}
            />
          </View>
        )}

        {incomeKind === 'REIMBURSEMENT' && categories.length > 0 && (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Pays back spending on</Text>
            <ChoiceChips
              options={[
                { value: 0, label: 'The month as a whole' },
                ...categories.map((cat) => ({ value: cat.id, label: cat.name })),
              ]}
              value={incomeReimbursedCategoryId ?? 0}
              onChange={(next) => setIncomeReimbursedCategoryId(next === 0 ? null : next)}
              colors={c}
            />
          </View>
        )}

        <View style={[styles.recurringToggleRow, { backgroundColor: c.inputBg }, (incomeKind === 'REIMBURSEMENT' || incomeKind === 'CUSTODY') && styles.hiddenGroup]}>
          <View style={styles.recurringToggleLeft}>
            <Ionicons name="repeat" size={20} color={incomeIsRecurring ? successInk : c.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.recurringTitle, { color: c.text }]}>Repeat automatically</Text>
              <Text style={[styles.recurringSub, { color: c.textMuted }]}>Salary, retainer, or fixed income</Text>
            </View>
          </View>
          <LuxurySwitch
            value={incomeIsRecurring}
            onValueChange={(nextVal) => setIncomeIsRecurring(nextVal)}
            colors={c}
            activeColor={c.success}
            accessibilityLabel="Repeat automatically"
          />
        </View>

        {incomeIsRecurring && incomeKind !== 'REIMBURSEMENT' && incomeKind !== 'CUSTODY' && (
          <View style={[styles.recurringBox, { backgroundColor: c.inputBg }]}>
            <Text style={[styles.recurringBoxLabel, { color: successInk }]}>Payment schedule</Text>
            <View style={styles.freqRow}>
              {(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'] as const).map((freq) => {
                const isSelected = incomeFrequency === freq;
                return (
                  <TouchableOpacity
                    key={freq}
                    activeOpacity={0.8}
                    onPress={() => setIncomeFrequency(freq)}
                    style={[
                      styles.freqChip,
                      {
                        backgroundColor: isSelected ? c.success : c.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.freqChipText,
                        {
                          color: isSelected ? c.onSuccess : c.text,
                          fontWeight: isSelected ? '700' : '500',
                        },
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
                  style={[
                    styles.customDaysInput,
                    {
                      backgroundColor: c.card,
                      color: c.text,
                    },
                  ]}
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

        {!!submitError && (
          <View style={[styles.submitErrorBanner, { backgroundColor: c.danger + '18' }]}>
            <Ionicons name="alert-circle" size={16} color={dangerOnCard} />
            <Text style={[styles.submitErrorText, { color: dangerOnCard }]}>{submitError}</Text>
          </View>
        )}

        <AppButton
          colors={c}
          label={isEditMode && editType === 'income' ? 'Update income' : 'Save income'}
          icon="arrow-down-circle-outline"
          iconPosition="right"
          size="lg"
          bgColor={c.success}
          fgColor={c.onSuccess}
          loading={isSubmitting}
          onPress={handleSaveIncome}
        />
      </View>
    </StaggeredView>
  );
});
