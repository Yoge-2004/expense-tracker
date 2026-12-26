/**
 * @module components/forms/ExpenseFormTab
 * @description Form tab for logging or editing expenses with ML auto-categorization, receipt
 * OCR scan autofill, recurrence options, and category pill selection.
 *
 * @example
 * ```tsx
 * <ExpenseFormTab form={expenseForm} categories={categories} />
 * ```
 */
import React, { memo } from 'react';
import {
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { LuxurySwitch } from '../ui/MotionPrimitives';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { StaggeredView } from '../StaggeredView';
import { ThemeColors, ensureColorContrast, getCategoryColor, getCategoryIconName, radius } from '../../constants/theme';
import { AppChip, AppButton } from '../ui';
import { SampleReceiptsPicker } from '../SampleReceiptsPicker';
import { ParsedReceipt } from '../../services/receiptOcr';
import { LoggingMomentum } from '../../utils/loggingMomentum';
import { formStyles as styles } from './formStyles';

import { useExpenseForm } from '../../hooks/useExpenseForm';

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
  aiSuggestion?: {
    category: string;
    confidence: number;
    matchedCatId?: number;
    matchedCatName?: string;
  } | null;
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

export const ExpenseFormTab = memo(function ExpenseFormTab(props: ExpenseFormTabProps) {
  const {
    colors: c,
    currSymbol,
    categories,
    onOpenManageCategories,
    onPickDate,
    form,
    isEditMode,
  } = props;

  const description = props.description ?? form?.description ?? '';
  const setDescription = props.setDescription ?? form?.setDescription ?? (() => {});
  const amount = props.amount ?? form?.amount ?? '';
  const setAmount = props.setAmount ?? form?.setAmount ?? (() => {});
  const categoryId = props.categoryId !== undefined ? props.categoryId : (form?.categoryId ?? null);
  const setCategoryId = props.setCategoryId ?? form?.setCategoryId ?? (() => {});
  const expenseDate = props.expenseDate ?? form?.expenseDate ?? '';
  const isRecurring = props.isRecurring !== undefined ? props.isRecurring : (form?.isRecurring ?? false);
  const toggleRecurring = props.toggleRecurring ?? form?.toggleRecurring ?? (() => {});
  const frequency = props.frequency ?? form?.frequency ?? 'MONTHLY';
  const setFrequency = props.setFrequency ?? form?.setFrequency ?? (() => {});
  const intervalDays = props.intervalDays ?? form?.intervalDays ?? '30';
  const setIntervalDays = props.setIntervalDays ?? form?.setIntervalDays ?? (() => {});
  const aiSuggestion = props.aiSuggestion !== undefined ? props.aiSuggestion : (form?.aiSuggestion ?? null);
  const isAiClassifying = props.isAiClassifying !== undefined ? props.isAiClassifying : (form?.isAiClassifying ?? false);
  const merchantSuggestions = props.merchantSuggestions ?? form?.merchantSuggestions ?? [];
  const duplicateMatch = props.duplicateMatch !== undefined ? props.duplicateMatch : (form?.duplicateMatch ?? null);
  const applyMerchantSuggestion = props.applyMerchantSuggestion ?? form?.applyMerchantSuggestion ?? ((m: string) => setDescription(m));
  const userOverrodeCategory = props.userOverrodeCategory ?? form?.userOverrodeCategory ?? { current: false };
  const isScanningOcr = props.isScanningOcr !== undefined ? props.isScanningOcr : (form?.isScanningOcr ?? false);
  const ocrSuccessData = props.ocrSuccessData !== undefined ? props.ocrSuccessData : (form?.ocrSuccessData ?? null);
  const setOcrSuccessData = props.setOcrSuccessData ?? form?.setOcrSuccessData ?? (() => {});
  const showSampleReceipts = props.showSampleReceipts !== undefined ? props.showSampleReceipts : (form?.showSampleReceipts ?? false);
  const setShowSampleReceipts = props.setShowSampleReceipts ?? form?.setShowSampleReceipts ?? (() => {});
  const handlePickReceipt = props.handlePickReceipt ?? form?.handlePickReceipt ?? (() => {});
  const handlePasteBankSms = props.handlePasteBankSms ?? form?.handlePasteBankSms ?? (() => {});
  const handleTestSampleReceipt = props.handleTestSampleReceipt ?? form?.handleTestSampleReceipt ?? (() => {});
  const handleSmsDetectionInDesc = props.handleSmsDetectionInDesc ?? form?.handleSmsDetectionInDesc ?? ((v: string) => setDescription(v));
  const focusedField = props.focusedField !== undefined ? props.focusedField : (form?.focusedField ?? null);
  const setFocusedField = props.setFocusedField ?? form?.setFocusedField ?? (() => {});
  const errors = props.errors ?? form?.errors ?? {};
  const setErrors = props.setErrors ?? form?.setErrors ?? (() => {});
  const submitError = props.submitError !== undefined ? props.submitError : (form?.submitError ?? null);
  const handleSaveExpense = props.handleSaveExpense ?? form?.handleSaveExpense ?? (() => {});
  const isSubmitting = props.isSubmitting !== undefined ? props.isSubmitting : (form?.isSubmitting ?? false);

  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const primaryOnCard = ensureColorContrast(c.primary, c.card, 4.5);
  const successOnCard = ensureColorContrast(c.success, c.card, 4.5);
  const dangerOnCard = ensureColorContrast(c.danger, c.card, 4.5);
  const warnInk = ensureColorContrast(c.warning, c.card, 4.5);

  return (
    <StaggeredView delay={60} direction="up">
      <View style={[styles.formCard, { backgroundColor: c.card }]}>
        {!isEditMode && props.momentum ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: radius.pill,
              backgroundColor: c.inputBg,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
              <Ionicons
                name={props.momentum.currentStreak >= 2 ? 'flame-outline' : 'sparkles-outline'}
                size={14}
                color={primaryInk}
              />
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text, flexShrink: 1 }}>
                {props.momentum.currentStreak >= 2
                  ? `${props.momentum.currentStreak}-day streak`
                  : props.momentum.entriesToday > 0
                  ? 'Off to a good start'
                  : 'Start your streak'}
                {props.momentum.entriesToday > 0 ? ` · ${props.momentum.entriesToday} today` : ''}
              </Text>
            </View>
            <Text numeric style={{ fontSize: 11.5, fontWeight: '700', color: primaryInk }}>
              {props.momentum.activeDaysThisWeek}/{props.momentum.weeklyGoal}d wk
            </Text>
          </View>
        ) : null}

        {/* Quick Fill: Receipt OCR & SMS */}
        <View
          style={{
            backgroundColor: c.cardTotalBg,
            borderRadius: 18,
            padding: 14,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="scan-outline" size={20} color={ensureColorContrast(c.primary, c.cardTotalBg, 4.5)} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '700', color: c.text }}>
                Quick fill from bill or SMS
              </Text>
              <Text style={{ fontSize: 12, color: c.textMuted, marginTop: 1 }}>
                Scan a receipt, paste a bank alert, or try a sample.
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handlePickReceipt}
              disabled={isScanningOcr}
              style={{
                flex: 1.15,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 10,
                minHeight: 40,
                borderRadius: radius.pill,
                backgroundColor: c.primary,
                opacity: isScanningOcr ? 0.7 : 1,
              }}
            >
              {isScanningOcr ? (
                <ActivityIndicator size="small" color={c.onPrimary} />
              ) : (
                <>
                  <Ionicons name="camera-outline" size={15} color={c.onPrimary} />
                  <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: c.onPrimary }}>
                    Scan bill
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handlePasteBankSms}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 10,
                minHeight: 40,
                borderRadius: radius.pill,
                backgroundColor: c.card,
              }}
            >
              <Ionicons name="clipboard-outline" size={14} color={primaryOnCard} />
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: primaryOnCard }}>
                Paste SMS
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setShowSampleReceipts(!showSampleReceipts)}
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: 14,
                paddingVertical: 10,
                minHeight: 40,
                borderRadius: radius.pill,
                backgroundColor: c.card,
              }}
            >
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: c.text }}>
                Sample
              </Text>
            </TouchableOpacity>
          </View>

          <SampleReceiptsPicker visible={showSampleReceipts} onSelect={handleTestSampleReceipt} colors={c} />

          {ocrSuccessData && (
            <View
              style={{
                marginTop: 2,
                paddingTop: 10,
                borderTopWidth: 1,
                borderTopColor: c.border,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 }}>
                  <Ionicons name="sparkles" size={13} color={ensureColorContrast(c.success, c.cardTotalBg, 4.5)} />
                  <Text numeric numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: ensureColorContrast(c.success, c.cardTotalBg, 4.5), flexShrink: 1 }}>
                    {ocrSuccessData.merchant} · {currSymbol}{ocrSuccessData.amount} ({ocrSuccessData.confidence}%)
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setOcrSuccessData(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="close" size={16} color={c.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {ocrSuccessData.breakdown.grandTotal ? (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => setAmount(String(ocrSuccessData.breakdown.grandTotal))}
                    style={{
                      backgroundColor: amount === String(ocrSuccessData.breakdown.grandTotal) ? c.primary : c.card,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: radius.pill,
                    }}
                  >
                    <Text
                      numeric
                      style={{
                        fontSize: 11.5,
                        fontWeight: '600',
                        color: amount === String(ocrSuccessData.breakdown.grandTotal) ? c.onPrimary : c.text,
                      }}
                    >
                      Total {currSymbol}{ocrSuccessData.breakdown.grandTotal}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {ocrSuccessData.breakdown.subtotal ? (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => setAmount(String(ocrSuccessData.breakdown.subtotal))}
                    style={{
                      backgroundColor: amount === String(ocrSuccessData.breakdown.subtotal) ? c.primary : c.card,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: radius.pill,
                    }}
                  >
                    <Text
                      numeric
                      style={{
                        fontSize: 11.5,
                        fontWeight: '600',
                        color: amount === String(ocrSuccessData.breakdown.subtotal) ? c.onPrimary : c.text,
                      }}
                    >
                      Subtotal {currSymbol}{ocrSuccessData.breakdown.subtotal}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {ocrSuccessData.breakdown.totalTax ? (
                  <View style={{ backgroundColor: c.card, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill }}>
                    <Text numeric style={{ fontSize: 11.5, color: c.textMuted }}>
                      Tax {currSymbol}{ocrSuccessData.breakdown.totalTax}
                    </Text>
                  </View>
                ) : null}

                {ocrSuccessData.breakdown.discount ? (
                  <View style={{ backgroundColor: c.card, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill }}>
                    <Text numeric style={{ fontSize: 11.5, fontWeight: '600', color: successOnCard }}>
                      Discount -{currSymbol}{ocrSuccessData.breakdown.discount}
                    </Text>
                  </View>
                ) : null}
              </ScrollView>
            </View>
          )}
        </View>

        {/* Description Input */}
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
              onChangeText={(v) => {
                handleSmsDetectionInDesc(v);
              }}
              onFocus={() => setFocusedField('expenseDesc')}
              onBlur={() => setFocusedField(null)}
            />
          </View>
          {!!errors.description && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.description}</Text>}

          {merchantSuggestions && merchantSuggestions.length > 0 && (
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

        {/* Amount Input */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Amount ({currSymbol})</Text>
          <View
            style={[
              styles.amountInputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: errors.amount
                  ? c.danger
                  : focusedField === 'expenseAmount'
                  ? c.primary
                  : 'transparent',
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: primaryInk }]}>{currSymbol}</Text>
            <TextInput
              style={[styles.amountInput, { color: c.text }]}
              placeholder="0.00"
              placeholderTextColor={c.textMuted}
              keyboardType="decimal-pad"
              value={amount}
              onFocus={() => setFocusedField('expenseAmount')}
              onBlur={() => setFocusedField(null)}
              onChangeText={(v) => {
                setAmount(v);
                if (errors.amount) setErrors((prev) => ({ ...prev, amount: '' }));
              }}
            />
          </View>
          {!!errors.amount && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.amount}</Text>}
        </View>

        {/* Category Selector */}
        <View style={styles.fieldGroup}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Category</Text>
            <TouchableOpacity onPress={onOpenManageCategories} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name="options-outline" size={14} color={primaryOnCard} />
              <Text style={{ fontSize: 12.5, fontWeight: '600', color: primaryOnCard }}>Manage</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catChipsScroll}>
            {categories.map((cat) => {
              const isSelected = categoryId === cat.id;
              const catColor = getCategoryColor(cat.name, undefined, c.paletteColors).color;
              return (
                <AppChip
                  key={cat.id}
                  colors={c}
                  label={cat.name}
                  selected={isSelected}
                  icon={getCategoryIconName(cat.name)}
                  accentColor={catColor}
                  onPress={() => {
                    userOverrodeCategory.current = true;
                    setCategoryId(cat.id);
                    if (errors.category) setErrors((prev) => ({ ...prev, category: '' }));
                  }}
                />
              );
            })}
          </ScrollView>
        </View>

        {/* Date Input */}
        <View style={styles.fieldGroup}>
          <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Date</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={onPickDate}
            style={[
              styles.inputWrap,
              {
                backgroundColor: c.inputBg,
                borderColor: errors.date ? c.danger : 'transparent',
                justifyContent: 'space-between',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <Ionicons name="calendar-outline" size={18} color={primaryInk} />
              <Text numeric style={{ fontSize: 14.5, fontWeight: '600', color: c.text }}>
                {expenseDate || 'Select date'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.textMuted} />
          </TouchableOpacity>
          {!!errors.date && <Text style={[styles.errorMsg, { color: dangerOnCard }]}>{errors.date}</Text>}
        </View>

        {/* Recurring Switch */}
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
            isLight={props.theme === 'light'}
            accessibilityLabel="Repeat automatically"
          />
        </View>

        {/* Recurring Interval Configuration Panel */}
        {isRecurring && !isEditMode && (
          <View style={[styles.recurringBox, { backgroundColor: c.inputBg }]}>
            <Text style={[styles.recurringBoxLabel, { color: c.textMuted }]}>Billing cycle</Text>
            <View style={styles.freqRow}>
              {['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM'].map((freq) => {
                const isSelected = frequency === freq;
                return (
                  <TouchableOpacity
                    key={freq}
                    activeOpacity={0.8}
                    onPress={() => setFrequency(freq)}
                    style={[
                      styles.freqChip,
                      {
                        backgroundColor: isSelected ? c.primary : c.card,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.freqChipText,
                        {
                          color: isSelected ? c.onPrimary : c.text,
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

        {!!submitError && (
          <View style={[styles.submitErrorBanner, { backgroundColor: c.danger + '18' }]}>
            <Ionicons name="alert-circle" size={16} color={dangerOnCard} />
            <Text style={[styles.submitErrorText, { color: dangerOnCard }]}>{submitError}</Text>
          </View>
        )}

        {/* Submit Button */}
        <AppButton
          colors={c}
          label={isEditMode ? 'Update expense' : 'Save expense'}
          icon={isEditMode ? 'checkmark-circle-outline' : 'add-circle-outline'}
          iconPosition="right"
          size="lg"
          loading={isSubmitting}
          onPress={handleSaveExpense}
        />
      </View>
    </StaggeredView>
  );
});
