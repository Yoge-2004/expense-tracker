/**
 * @module components/forms/ExpenseFormTab
 * @description Form tab for logging or editing expenses with amount-first entry, ML
 * auto-categorization, receipt OCR scan autofill, recurrence options, and category pills.
 */
import React, { memo } from 'react';
import { View, TouchableOpacity, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { StaggeredView } from '../../primitives/StaggeredView';
import { ThemeColors, ensureColorContrast, getCategoryColor, getCategoryIconName, radius } from '../../../constants/theme';
import { AppChip, AppButton } from '../../ui';
import { LoggingMomentum } from '../../../utils/insights/loggingMomentum';
import { ExpenseQuickFillCard } from './ExpenseQuickFillCard';
import { ExpenseDescriptionIntelligence } from './ExpenseDescriptionIntelligence';
import { ExpenseRecurringSection } from './ExpenseRecurringSection';
import { formStyles as styles } from '../formStyles';
import { useExpenseForm } from '../../../hooks/forms/useExpenseForm';
import { toLocalDateString } from '../../../utils/date';

function formatFriendlyDate(iso: string): string {
  if (!iso) return 'Select date';
  const today = toLocalDateString();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = toLocalDateString(y);
  if (iso === today) return 'Today';
  if (iso === yesterday) return 'Yesterday';
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export interface ExpenseFormTabProps {
  colors: ThemeColors;
  theme: 'dark' | 'light';
  currSymbol: string;
  categories: { id: number; name: string }[];
  onOpenManageCategories: () => void;
  onPickDate: () => void;
  form: ReturnType<typeof useExpenseForm>;
  isEditMode: boolean;
  momentum?: LoggingMomentum | null;
}

export const ExpenseFormTab = memo(function ExpenseFormTab({
  colors: c,
  theme,
  currSymbol,
  categories,
  onOpenManageCategories,
  onPickDate,
  form,
  isEditMode,
  momentum,
}: ExpenseFormTabProps) {
  const {
    description,
    amount,
    setAmount,
    categoryId,
    setCategoryId,
    expenseDate,
    setExpenseDate,
    isRecurring,
    toggleRecurring,
    frequency,
    setFrequency,
    intervalDays,
    setIntervalDays,
    aiSuggestion,
    isAiClassifying,
    merchantSuggestions,
    duplicateMatch,
    applyMerchantSuggestion,
    userOverrodeCategory,
    isScanningOcr,
    ocrSuccessData,
    setOcrSuccessData,
    showSampleReceipts,
    setShowSampleReceipts,
    handlePickReceipt,
    handlePasteBankSms,
    handleTestSampleReceipt,
    handleSmsDetectionInDesc,
    focusedField,
    setFocusedField,
    errors,
    setErrors,
    submitError,
    handleSaveExpense,
    isSubmitting,
  } = form;

  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const primaryOnCard = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);
  const showStreak = !isEditMode && Boolean(momentum) && focusedField === null;

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        {showStreak && momentum ? (
          <View
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.pill, backgroundColor: c.inputBg,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
              <Ionicons name={momentum.currentStreak >= 2 ? 'flame-outline' : 'sparkles-outline'} size={14} color={primaryInk} />
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text, flexShrink: 1 }}>
                {momentum.currentStreak >= 2
                  ? `${momentum.currentStreak}-day streak`
                  : momentum.entriesToday > 0 ? 'Off to a good start' : 'Start your streak'}
                {momentum.entriesToday > 0 ? ` · ${momentum.entriesToday} today` : ''}
              </Text>
            </View>
            <Text numeric style={{ fontSize: 11.5, fontWeight: '700', color: primaryInk }}>
              {momentum.activeDaysThisWeek}/{momentum.weeklyGoal}d wk
            </Text>
          </View>
        ) : null}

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
              autoFocus={!isEditMode && !amount}
              value={amount} onFocus={() => setFocusedField('expenseAmount')} onBlur={() => setFocusedField(null)}
              onChangeText={(v) => { setAmount(v); if (errors.amount) setErrors((prev) => ({ ...prev, amount: '' })); }}
            />
          </View>
          {!!errors.amount && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.amount}</Text>}
        </View>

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
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Category</Text>
            <TouchableOpacity
              onPress={onOpenManageCategories}
              accessibilityRole="button"
              accessibilityLabel="Manage categories"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Ionicons name="options-outline" size={14} color={primaryOnCard} />
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: primaryOnCard }}>Manage</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChipsScroll}>
            {categories.length === 0 ? (
              <Text style={{ fontSize: 13, color: c.textMuted, paddingVertical: 8 }}>Loading categories...</Text>
            ) : categories.map((cat) => (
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
            accessibilityRole="button" accessibilityLabel="Select expense date"
            style={[styles.inputWrap, { backgroundColor: c.inputBg, borderColor: errors.date ? c.danger : 'transparent', justifyContent: 'space-between' }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="calendar-outline" size={18} color={primaryInk} />
              <Text style={{ fontSize: 14.5, fontWeight: '600', color: c.text }}>{formatFriendlyDate(expenseDate)}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <AppChip
              colors={c} label="Today" selected={expenseDate === toLocalDateString()}
              onPress={() => { setExpenseDate(toLocalDateString()); if (errors.date) setErrors((prev) => ({ ...prev, date: '' })); }}
            />
            <AppChip
              colors={c} label="Yesterday"
              selected={expenseDate === toLocalDateString(new Date(Date.now() - 86400000))}
              onPress={() => { setExpenseDate(toLocalDateString(new Date(Date.now() - 86400000))); if (errors.date) setErrors((prev) => ({ ...prev, date: '' })); }}
            />
          </View>
          {!!errors.date && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.date}</Text>}
        </View>

        <ExpenseRecurringSection
          colors={c} theme={theme} isRecurring={isRecurring} toggleRecurring={toggleRecurring}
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
