/**
 * @module components/forms/BudgetFormTab
 * @description Form tab for creating or editing category spending budgets and alert thresholds
 * inside the Add/Edit Entry screen.
 *
 * @example
 * ```tsx
 * <BudgetFormTab form={budgetForm} categories={categories} />
 * ```
 */
import React, { memo } from 'react';
import {
  View,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { StaggeredView } from '../StaggeredView';
import { ThemeColors, ensureColorContrast, getCategoryColor, getCategoryIconName } from '../../constants/theme';
import { AppButton, AppCard, AppChip, CategoryIcon, SectionHeader } from '../ui';
import { formStyles as styles } from './formStyles';

import { useBudgetForm, ExistingBudgetItem } from '../../hooks/useBudgetForm';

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

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        {/* Category Selector */}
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

        {/* Limit Input */}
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

        {/* Budget Period Selector */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Period</Text>
          <View style={styles.freqRow}>
            {[
              { id: 'MONTHLY', label: 'Monthly' },
              { id: 'WEEKLY', label: 'Weekly' },
              { id: 'YEARLY', label: 'Yearly' },
              { id: 'CUSTOM', label: 'Custom days' },
            ].map((p) => (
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

        {/* Custom Number of Days */}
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

        {/* Submit Budget */}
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

      {/* Existing Active Budgets List */}
      {existingBudgets.length > 0 && (
        <View style={{ marginTop: 22 }}>
          <SectionHeader
            colors={c}
            title="Active budgets"
            count={existingBudgets.length}
            style={{ marginBottom: 12 }}
          />
          <View style={{ gap: 10 }}>
            {existingBudgets.map((b: ExistingBudgetItem, idx: number) => {
              const limitVal = Number(b.limit || 0);
              const spentVal = Number(b.spent || 0);
              const pct = limitVal > 0 ? Math.min(Math.round((spentVal / limitVal) * 100), 100) : 0;
              const barColor = pct >= 100 ? c.danger : pct >= 80 ? c.warning : c.primary;
              return (
                <AppCard
                  key={b.budgetId || b.categoryId || idx}
                  colors={c}
                  style={{ gap: 10 }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <CategoryIcon colors={c} name={b.categoryName} size="md" />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{b.categoryName}</Text>
                        <Text style={{ fontSize: 12, color: c.textMuted }}>
                          {b.period === 'CUSTOM'
                            ? `Every ${b.intervalDays || 30} days`
                            : (b.period || 'Monthly').charAt(0) + (b.period || 'Monthly').slice(1).toLowerCase()}
                        </Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <TouchableOpacity
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setBudgetCategoryId(Number(b.categoryId));
                          setBudgetLimit(String(b.limit || ''));
                          setBudgetPeriod(b.period || 'MONTHLY');
                          if (b.intervalDays) setBudgetIntervalDays(String(b.intervalDays));
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="pencil-outline" size={17} color={primaryOnCard} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeleteBudgetFromList(b)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        style={{ padding: 6 }}
                      >
                        <Ionicons name="trash-outline" size={17} color={dangerOnCard} />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text numeric style={{ fontSize: 12.5, color: c.textMuted }}>
                      {currSymbol}{Math.round(spentVal).toLocaleString()} spent
                    </Text>
                    <Text numeric style={{ fontSize: 12.5, fontWeight: '700', color: ensureColorContrast(barColor, c.card, 4.5) }}>
                      {currSymbol}{Math.round(limitVal).toLocaleString()} · {pct}%
                    </Text>
                  </View>
                  <View style={{ height: 6, backgroundColor: c.inputBg, borderRadius: 3, overflow: 'hidden' }}>
                    <View style={{ width: `${pct}%`, height: '100%', backgroundColor: barColor, borderRadius: 3 }} />
                  </View>
                </AppCard>
              );
            })}
          </View>
        </View>
      )}
    </StaggeredView>
  );
});
