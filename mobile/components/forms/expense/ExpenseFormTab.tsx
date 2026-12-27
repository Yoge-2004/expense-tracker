/**
 * @module components/forms/ExpenseFormTab
 * @description Form tab for logging or editing expenses with ML auto-categorization, receipt
 * OCR scan autofill, recurrence options, and category pill selection.
 */
import React, { memo } from 'react';
import { View, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { StaggeredView } from '../../primitives/StaggeredView';
import { ThemeColors, ensureColorContrast, getCategoryColor, getCategoryIconName, radius } from '../../../constants/theme';
import { AppChip, AppButton } from '../../ui';
import { ParsedReceipt } from '../../../services/receipts/receiptOcr';
import { LoggingMomentum } from '../../../utils/insights/loggingMomentum';
import { ExpenseQuickFillCard } from './ExpenseQuickFillCard';
import { ExpenseDescriptionIntelligence, AiCategorySuggestion } from './ExpenseDescriptionIntelligence';
import { ExpenseRecurringSection } from './ExpenseRecurringSection';
import { formStyles as styles } from '../formStyles';
import { useExpenseForm } from '../../../hooks/forms/useExpenseForm';

export interface ExpenseFormTabProps {
  colors: ThemeColors;
  theme: 'dark' | 'light';
  currSymbol: string;
  categories: { id: number; name: string }[];
  onOpenManageCategories: () => void;
  onPickDate: () => void;
  form?: ReturnType<typeof useExpenseForm>;
  description?: string;
  setDescription?: (val: string) => void;
  amount?: string;
  setAmount?: (val: string) => void;
  categoryId?: number | null;
  setCategoryId?: (val: number | null) => void;
  expenseDate?: string;
  isRecurring?: boolean;
  toggleRecurring?: (val: boolean) => void;
  frequency?: string;
  setFrequency?: (val: string) => void;
  intervalDays?: string;
  setIntervalDays?: (val: string) => void;
  aiSuggestion?: AiCategorySuggestion | null;
  isAiClassifying?: boolean;
  merchantSuggestions?: { merchant: string; similarity: number }[];
  isMatchingMerchant?: boolean;
  duplicateMatch?: { text: string; similarity: number } | null;
  isCheckingDuplicates?: boolean;
  applyMerchantSuggestion?: (merchant: string) => void;
  userOverrodeCategory?: { current: boolean };
  isScanningOcr?: boolean;
  ocrSuccessData?: ParsedReceipt | null;
  setOcrSuccessData?: (data: ParsedReceipt | null) => void;
  showSampleReceipts?: boolean;
  setShowSampleReceipts?: (show: boolean) => void;
  handlePickReceipt?: () => void;
  handlePasteBankSms?: () => void;
  handleTestSampleReceipt?: (index: number) => void;
  handleSmsDetectionInDesc?: (text: string) => void;
  focusedField?: string | null;
  setFocusedField?: (field: string | null) => void;
  errors?: Record<string, string>;
  setErrors?: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  submitError?: string | null;
  setSubmitError?: React.Dispatch<React.SetStateAction<string | null>>;
  handleSaveExpense?: () => void;
  isSubmitting?: boolean;
  isEditMode: boolean;
  momentum?: LoggingMomentum | null;
}

const NOOP = () => {};

export const ExpenseFormTab = memo(function ExpenseFormTab(props: ExpenseFormTabProps) {
  const { colors: c, currSymbol, categories, onOpenManageCategories, onPickDate, form, isEditMode } = props;

  const description = props.description ?? form?.description ?? '';
  const setDescription = props.setDescription ?? form?.setDescription ?? NOOP;
  const amount = props.amount ?? form?.amount ?? '';
  const setAmount = props.setAmount ?? form?.setAmount ?? NOOP;
  const categoryId = props.categoryId !== undefined ? props.categoryId : (form?.categoryId ?? null);
  const setCategoryId = props.setCategoryId ?? form?.setCategoryId ?? NOOP;
  const expenseDate = props.expenseDate ?? form?.expenseDate ?? '';
  const isRecurring = props.isRecurring !== undefined ? props.isRecurring : (form?.isRecurring ?? false);
  const toggleRecurring = props.toggleRecurring ?? form?.toggleRecurring ?? NOOP;
  const frequency = props.frequency ?? form?.frequency ?? 'MONTHLY';
  const setFrequency = props.setFrequency ?? form?.setFrequency ?? NOOP;
  const intervalDays = props.intervalDays ?? form?.intervalDays ?? '30';
  const setIntervalDays = props.setIntervalDays ?? form?.setIntervalDays ?? NOOP;
  const aiSuggestion = props.aiSuggestion !== undefined ? props.aiSuggestion : (form?.aiSuggestion ?? null);
  const isAiClassifying = props.isAiClassifying !== undefined ? props.isAiClassifying : (form?.isAiClassifying ?? false);
  const merchantSuggestions = props.merchantSuggestions ?? form?.merchantSuggestions ?? [];
  const duplicateMatch = props.duplicateMatch !== undefined ? props.duplicateMatch : (form?.duplicateMatch ?? null);
  const applyMerchantSuggestion = props.applyMerchantSuggestion ?? form?.applyMerchantSuggestion ?? ((m: string) => setDescription(m));
  const userOverrodeCategory = props.userOverrodeCategory ?? form?.userOverrodeCategory ?? { current: false };
  const isScanningOcr = props.isScanningOcr !== undefined ? props.isScanningOcr : (form?.isScanningOcr ?? false);
  const ocrSuccessData = props.ocrSuccessData !== undefined ? props.ocrSuccessData : (form?.ocrSuccessData ?? null);
  const setOcrSuccessData = props.setOcrSuccessData ?? form?.setOcrSuccessData ?? NOOP;
  const showSampleReceipts = props.showSampleReceipts !== undefined ? props.showSampleReceipts : (form?.showSampleReceipts ?? false);
  const setShowSampleReceipts = props.setShowSampleReceipts ?? form?.setShowSampleReceipts ?? NOOP;
  const handlePickReceipt = props.handlePickReceipt ?? form?.handlePickReceipt ?? NOOP;
  const handlePasteBankSms = props.handlePasteBankSms ?? form?.handlePasteBankSms ?? NOOP;
  const handleTestSampleReceipt = props.handleTestSampleReceipt ?? form?.handleTestSampleReceipt ?? NOOP;
  const handleSmsDetectionInDesc = props.handleSmsDetectionInDesc ?? form?.handleSmsDetectionInDesc ?? ((v: string) => setDescription(v));
  const focusedField = props.focusedField !== undefined ? props.focusedField : (form?.focusedField ?? null);
  const setFocusedField = props.setFocusedField ?? form?.setFocusedField ?? NOOP;
  const errors = props.errors ?? form?.errors ?? {};
  const setErrors = props.setErrors ?? form?.setErrors ?? NOOP;
  const submitError = props.submitError !== undefined ? props.submitError : (form?.submitError ?? null);
  const handleSaveExpense = props.handleSaveExpense ?? form?.handleSaveExpense ?? NOOP;
  const isSubmitting = props.isSubmitting !== undefined ? props.isSubmitting : (form?.isSubmitting ?? false);

  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const primaryOnCard = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        {!isEditMode && props.momentum ? (
          <View
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: c.inputBg,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
              <Ionicons name={props.momentum.currentStreak >= 2 ? 'flame-outline' : 'sparkles-outline'} size={14} color={primaryInk} />
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text, flexShrink: 1 }}>
                {props.momentum.currentStreak >= 2
                  ? `${props.momentum.currentStreak}-day streak`
                  : props.momentum.entriesToday > 0 ? 'Off to a good start' : 'Start your streak'}
                {props.momentum.entriesToday > 0 ? ` · ${props.momentum.entriesToday} today` : ''}
              </Text>
            </View>
            <Text numeric style={{ fontSize: 11.5, fontWeight: '700', color: primaryInk }}>
              {props.momentum.activeDaysThisWeek}/{props.momentum.weeklyGoal}d wk
            </Text>
          </View>
        ) : null}

        <ExpenseQuickFillCard
          colors={c} currSymbol={currSymbol} amount={amount} setAmount={setAmount}
          isScanningOcr={isScanningOcr} ocrSuccessData={ocrSuccessData} setOcrSuccessData={setOcrSuccessData}
          showSampleReceipts={showSampleReceipts} setShowSampleReceipts={setShowSampleReceipts}
          handlePickReceipt={handlePickReceipt} handlePasteBankSms={handlePasteBankSms} handleTestSampleReceipt={handleTestSampleReceipt}
        />

        <ExpenseDescriptionIntelligence
          colors={c} description={description} focusedField={focusedField} setFocusedField={setFocusedField}
          errors={errors} isAiClassifying={isAiClassifying} merchantSuggestions={merchantSuggestions}
          aiSuggestion={aiSuggestion} duplicateMatch={duplicateMatch} categoryId={categoryId}
          setCategoryId={setCategoryId} userOverrodeCategory={userOverrodeCategory}
          applyMerchantSuggestion={applyMerchantSuggestion} handleSmsDetectionInDesc={handleSmsDetectionInDesc}
        />

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Amount ({currSymbol})</Text>
          <View
            style={[
              styles.amountInputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: errors.amount ? c.danger : focusedField === 'expenseAmount' ? c.primary : 'transparent',
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: primaryInk }]}>{currSymbol}</Text>
            <TextInput
              style={[styles.amountInput, { color: c.text }]}
              placeholder="0.00" placeholderTextColor={c.textMuted} keyboardType="decimal-pad"
              value={amount} onFocus={() => setFocusedField('expenseAmount')} onBlur={() => setFocusedField(null)}
              onChangeText={(v) => { setAmount(v); if (errors.amount) setErrors((prev) => ({ ...prev, amount: '' })); }}
            />
          </View>
          {!!errors.amount && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.amount}</Text>}
        </View>

        <View style={styles.fieldGroup}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Category</Text>
            <TouchableOpacity onPress={onOpenManageCategories} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="options-outline" size={14} color={primaryOnCard} />
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: primaryOnCard }}>Manage</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChipsScroll}>
            {categories.map((cat) => (
              <AppChip
                key={cat.id} colors={c} label={cat.name} selected={categoryId === cat.id}
                icon={getCategoryIconName(cat.name)} accentColor={getCategoryColor(cat.name, undefined, c.paletteColors).color}
                onPress={() => {
                  userOverrodeCategory.current = true;
                  setCategoryId(cat.id);
                  if (errors.category) setErrors((prev) => ({ ...prev, category: '' }));
                }}
              />
            ))}
          </ScrollView>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Date</Text>
          <TouchableOpacity
            activeOpacity={0.8} onPress={onPickDate}
            style={[styles.inputWrap, { backgroundColor: c.inputBg, borderColor: errors.date ? c.danger : 'transparent', justifyContent: 'space-between' }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="calendar-outline" size={18} color={primaryInk} />
              <Text numeric style={{ fontSize: 14.5, fontWeight: '600', color: c.text }}>{expenseDate || 'Select date'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </TouchableOpacity>
          {!!errors.date && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.date}</Text>}
        </View>

        <ExpenseRecurringSection
          colors={c} theme={props.theme} isRecurring={isRecurring} toggleRecurring={toggleRecurring}
          isEditMode={isEditMode} frequency={frequency} setFrequency={setFrequency}
          intervalDays={intervalDays} setIntervalDays={setIntervalDays} errors={errors} setErrors={setErrors}
        />

        {!!submitError && (
          <View style={[styles.submitErrorBanner, { backgroundColor: c.danger + '18' }]}>
            <Ionicons name="alert-circle" size={16} color={dangerOnCard} />
            <Text style={[styles.submitErrorText, { color: dangerOnCard }]}>{submitError}</Text>
          </View>
        )}

        <AppButton
          colors={c} label={isEditMode ? 'Update expense' : 'Save expense'}
          icon={isEditMode ? 'checkmark-circle-outline' : 'add-circle-outline'}
          iconPosition="right" size="lg" loading={isSubmitting} onPress={handleSaveExpense}
        />
      </View>
    </StaggeredView>
  );
});
