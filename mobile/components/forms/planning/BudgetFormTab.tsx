/**
 * @module components/forms/BudgetFormTab
 * @description Form tab for creating or editing category spending budgets and alert thresholds
 * inside the Add/Edit Entry screen. Delegates active budgets rendering to ActiveBudgetsList.
 */
import React, { memo } from 'react';
import { ScrollView, View } from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { StaggeredView } from '../../primitives/StaggeredView';
import { ThemeColors, ensureColorContrast, getCategoryColor, getCategoryIconName } from '../../../constants/theme';
import { AppButton, AppChip } from '../../ui';
import { formStyles as styles } from '../formStyles';
import { ActiveBudgetsList } from './ActiveBudgetsList';
import { useBudgetForm, ExistingBudgetItem } from '../../../hooks/forms/useBudgetForm';

export interface BudgetFormTabProps {
  colors: ThemeColors;
  theme: 'dark' | 'light';
  currSymbol: string;
  categories: { id: number; name: string }[];
  form?: ReturnType<typeof useBudgetForm>;
  budgetCategoryId?: number | null;
  setBudgetCategoryId?: (val: number) => void;
  budgetLimit?: string;
  setBudgetLimit?: (val: string) => void;
  budgetPeriod?: string;
  setBudgetPeriod?: (val: string) => void;
  budgetIntervalDays?: string;
  setBudgetIntervalDays?: (val: string) => void;
  errors?: Record<string, string>;
  setErrors?: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  submitError?: string | null;
  handleSaveBudget?: () => void;
  handleDeleteBudgetFromList?: (budget: ExistingBudgetItem) => void;
  existingBudgets?: ExistingBudgetItem[];
  isSubmitting?: boolean;
  isEditMode: boolean;
}

const BUDGET_PERIODS = [
  { id: 'MONTHLY', label: 'Monthly' },
  { id: 'WEEKLY', label: 'Weekly' },
  { id: 'YEARLY', label: 'Yearly' },
  { id: 'CUSTOM', label: 'Custom days' },
] as const;

export const BudgetFormTab = memo(function BudgetFormTab(props: BudgetFormTabProps) {
  const { colors: c, currSymbol, categories, form, isEditMode } = props;

  const budgetCategoryId = props.budgetCategoryId !== undefined ? props.budgetCategoryId : (form?.budgetCategoryId ?? null);
  const setBudgetCategoryId = props.setBudgetCategoryId ?? form?.setBudgetCategoryId ?? (() => {});
  const budgetLimit = props.budgetLimit ?? form?.budgetLimit ?? '';
  const setBudgetLimit = props.setBudgetLimit ?? form?.setBudgetLimit ?? (() => {});
  const budgetPeriod = props.budgetPeriod ?? form?.budgetPeriod ?? 'MONTHLY';
  const setBudgetPeriod = props.setBudgetPeriod ?? form?.setBudgetPeriod ?? (() => {});
  const budgetIntervalDays = props.budgetIntervalDays ?? form?.budgetIntervalDays ?? '30';
  const setBudgetIntervalDays = props.setBudgetIntervalDays ?? form?.setBudgetIntervalDays ?? (() => {});
  const errors = props.errors ?? form?.errors ?? {};
  const setErrors = props.setErrors ?? form?.setErrors ?? (() => {});
  const submitError = props.submitError !== undefined ? props.submitError : (form?.submitError ?? null);
  const handleSaveBudget = props.handleSaveBudget ?? form?.handleSaveBudget ?? (() => {});
  const handleDeleteBudgetFromList = props.handleDeleteBudgetFromList ?? form?.handleDeleteBudgetFromList ?? (() => {});
  const existingBudgets = props.existingBudgets ?? form?.existingBudgets ?? [];
  const isSubmitting = props.isSubmitting !== undefined ? props.isSubmitting : (form?.isSubmitting ?? false);

  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const primaryOnCard = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);

  const handleEditExisting = (b: ExistingBudgetItem) => {
    setBudgetCategoryId(Number(b.categoryId));
    setBudgetLimit(String(b.limit || ''));
    setBudgetPeriod(b.period || 'MONTHLY');
    if (b.intervalDays) setBudgetIntervalDays(String(b.intervalDays));
  };

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Target category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChipsScroll}>
            {categories.map((cat) => {
              const isSelected = budgetCategoryId === cat.id;
              const catColor = getCategoryColor(cat.name, undefined, c.paletteColors).color;
              return (
                <AppChip
                  key={cat.id}
                  colors={c}
                  label={cat.name}
                  icon={getCategoryIconName(cat.name)}
                  accentColor={catColor}
                  selected={isSelected}
                  onPress={() => {
                    setBudgetCategoryId(cat.id);
                    if (errors.budgetCategory) setErrors((prev) => ({ ...prev, budgetCategory: '' }));
                  }}
                />
              );
            })}
          </ScrollView>
          {!!errors.budgetCategory && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.budgetCategory}</Text>}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Spending cap ({currSymbol})</Text>
          <View
            style={[
              styles.amountInputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: errors.budgetLimit ? c.danger : 'transparent',
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: primaryInk }]}>{currSymbol}</Text>
            <TextInput
              style={[styles.amountInput, { color: c.text }]}
              placeholder="0.00"
              placeholderTextColor={c.textMuted}
              keyboardType="decimal-pad"
              value={budgetLimit}
              onChangeText={(v) => {
                setBudgetLimit(v);
                if (errors.budgetLimit) setErrors((prev) => ({ ...prev, budgetLimit: '' }));
              }}
            />
          </View>
          {!!errors.budgetLimit && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.budgetLimit}</Text>}
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Period</Text>
          <View style={styles.freqRow}>
            {BUDGET_PERIODS.map((p) => (
              <AppChip
                key={p.id}
                colors={c}
                label={p.label}
                selected={budgetPeriod === p.id}
                onPress={() => setBudgetPeriod(p.id)}
              />
            ))}
          </View>
        </View>

        {budgetPeriod === 'CUSTOM' && (
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Number of days</Text>
            <TextInput
              style={[
                styles.customDaysInput,
                {
                  backgroundColor: c.inputBg,
                  borderColor: errors.budgetIntervalDays ? c.danger : 'transparent',
                  color: c.text,
                },
              ]}
              placeholder="e.g. 30"
              placeholderTextColor={c.textMuted}
              keyboardType="number-pad"
              value={budgetIntervalDays}
              onChangeText={(v) => {
                setBudgetIntervalDays(v);
                if (errors.budgetIntervalDays) setErrors((prev) => ({ ...prev, budgetIntervalDays: '' }));
              }}
            />
            {!!errors.budgetIntervalDays && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.budgetIntervalDays}</Text>}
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
          label={isEditMode ? 'Update budget' : 'Save budget'}
          icon="shield-checkmark-outline"
          iconPosition="right"
          size="lg"
          loading={isSubmitting}
          onPress={handleSaveBudget}
        />
      </View>

      <ActiveBudgetsList
        colors={c}
        currSymbol={currSymbol}
        existingBudgets={existingBudgets}
        primaryOnCard={primaryOnCard}
        dangerOnCard={dangerOnCard}
        onEditBudget={handleEditExisting}
        onDeleteBudget={handleDeleteBudgetFromList}
      />
    </StaggeredView>
  );
});
