/**
 * @file add-expense.tsx
 * @description Screen for logging new/edited transactions, configuring recurring commitments,
 * and setting category spending caps. Composes isolated, domain-focused form tabs.
 */

import React, { useState, useCallback, useMemo, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  KeyboardAvoidingView,
  Platform,
  View,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { ThemedText as Text } from '../../components/ThemedText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import { useIsFocused } from '@react-navigation/native';
import { useKeyboardShortcuts } from '../../hooks/useDesktopInteractions';
import { useAlert } from '../../context/AlertContext';
import { getCurrencySymbol } from '../../services/currency';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { AmbientAura } from '../../components/AmbientAura';
import { ManageCategoriesModal } from '../../components/ManageCategoriesModal';
import { CalendarPickerModal } from '../../components/CalendarPickerModal';
import { ThemeToggleBtn } from '../../components/ThemeToggleBtn';
import { OfflineBanner } from '../../components/OfflineBanner';
import { ImmersiveLoader } from '../../components/ImmersiveLoader';
import { ThemedScrollView } from '../../components/ThemedScrollbar';

import { useCategories } from '../../hooks/useCategories';
import { useExpenseForm } from '../../hooks/useExpenseForm';
import { useIncomeForm } from '../../hooks/useIncomeForm';
import { useSavingsGoalForm } from '../../hooks/useSavingsGoalForm';
import { useBudgetForm } from '../../hooks/useBudgetForm';

import { ExpenseFormTab } from '../../components/forms/ExpenseFormTab';
import { LoggingMomentum, computeLoggingMomentum } from '../../utils/loggingMomentum';
import { IncomeFormTab } from '../../components/forms/IncomeFormTab';
import { SavingsGoalFormTab } from '../../components/forms/SavingsGoalFormTab';
import { BudgetFormTab } from '../../components/forms/BudgetFormTab';
import { screenStyles as styles } from '../../components/forms/screenStyles';

/** Multi-tab entry screen for creating or editing expenses, incomes, budgets, and savings goals. */
export default function AddExpenseScreen() {
  const { userId, theme, currency, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    contentPadding,
    isAtLeastExpanded,
  } = useWindowSizeClass();

  const params = useLocalSearchParams<{
    editType?: 'expense' | 'income' | 'savings' | 'budget';
    editId?: string;
    editDescription?: string;
    editAmount?: string;
    editCategoryId?: string;
    editDate?: string;
    // Income fields
    editSource?: string;
    editIsRecurring?: string;
    editFrequency?: string;
    editIntervalDays?: string;
    editKind?: string;
    editCountsToward?: string;
    editReimbursedCategoryId?: string;
    // Savings fields
    editName?: string;
    editTargetAmount?: string;
    editCurrentAmount?: string;
    editTargetDate?: string;
    editRecurringAmount?: string;
    // Budget fields
    editPeriod?: string;
    // Prefill params
    amount?: string;
    description?: string;
    merchant?: string;
    categoryId?: string;
  }>();

  const isEditMode = Boolean(params.editId && params.editId !== 'undefined' && params.editId !== '');
  const [activeTab, setActiveTab] = useState<'expense' | 'income' | 'savings' | 'budget'>(() => params.editType || 'expense');

  // Categories hook
  const {
    categories,
    isLoading: isCategoriesLoading,
    refreshing,
    setRefreshing,
    categoriesError,
    loadCategories,
  } = useCategories(userId);

  // Modal controls
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<'expense' | 'income' | 'savings'>('expense');
  const [momentum, setMomentum] = useState<LoggingMomentum | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void AsyncStorage.getItem(`expense_cache_v4_${userId}`)
      .catch(() => null)
      .then((cacheRaw) => {
        if (!active) return;
        try {
          if (!cacheRaw) {
            setMomentum(computeLoggingMomentum([]));
            return;
          }
          const parsed = JSON.parse(cacheRaw) as
            | { expenses?: { expenseDate?: string; date?: string }[]; incomes?: { incomeDate?: string; date?: string }[] }
            | { expenseDate?: string; date?: string }[];
          const expList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.expenses) ? parsed.expenses : [];
          const incList = !Array.isArray(parsed) && Array.isArray(parsed?.incomes) ? parsed.incomes : [];
          const dates = [
            ...expList.map((e) => e.expenseDate || e.date),
            ...incList.map((i) => i.incomeDate || i.date),
          ];
          setMomentum(computeLoggingMomentum(dates));
        } catch {
          setMomentum(null);
        }
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const currSymbol = getCurrencySymbol(currency);
  const c = themeColors || Colors[theme];

  const handleSuccessNavigate = useCallback(() => {
    router.replace('/(tabs)');
  }, [router]);

  // Form Hooks
  const expenseForm = useExpenseForm({
    userId,
    currSymbol,
    categories,
    isEditMode: isEditMode && (!params.editType || params.editType === 'expense'),
    editId: params.editId,
    initialParams: useMemo(
      () => ({
        description: params.editDescription || params.description || params.merchant || '',
        amount: params.editAmount || params.amount || '',
        categoryId: params.editCategoryId || params.categoryId,
        date: params.editDate,
        isRecurring:
          params.editIsRecurring === 'true' || params.editIsRecurring === '1'
            ? true
            : params.editIsRecurring === 'false' || params.editIsRecurring === '0'
            ? false
            : undefined,
      }),
      [params.editDescription, params.description, params.merchant, params.editAmount, params.amount, params.editCategoryId, params.categoryId, params.editDate, params.editIsRecurring]
    ),
    onSuccess: handleSuccessNavigate,
    showAlert,
  });

  const incomeForm = useIncomeForm({
    userId,
    currSymbol,
    isEditMode: isEditMode && params.editType === 'income',
    editId: params.editId,
    initialParams: useMemo(
      () => ({
        source: params.editSource,
        amount: params.editAmount,
        date: params.editDate,
        description: params.editDescription,
        isRecurring: params.editIsRecurring === 'true' || params.editIsRecurring === '1',
        frequency:
          params.editFrequency === 'DAILY' ||
          params.editFrequency === 'WEEKLY' ||
          params.editFrequency === 'MONTHLY' ||
          params.editFrequency === 'YEARLY' ||
          params.editFrequency === 'CUSTOM'
            ? params.editFrequency
            : undefined,
        intervalDays: params.editIntervalDays,
        kind: params.editKind,
        countsToward: params.editCountsToward,
        reimbursedCategoryId: params.editReimbursedCategoryId ? Number(params.editReimbursedCategoryId) : null,
      }),
      [params.editSource, params.editAmount, params.editDate, params.editDescription, params.editIsRecurring, params.editFrequency, params.editIntervalDays, params.editKind, params.editCountsToward, params.editReimbursedCategoryId]
    ),
    onSuccess: handleSuccessNavigate,
    showAlert,
  });

  const savingsGoalForm = useSavingsGoalForm({
    userId,
    currSymbol,
    isEditMode: isEditMode && params.editType === 'savings',
    editId: params.editId,
    initialParams: useMemo(
      () => ({
        name: params.editName,
        targetAmount: params.editTargetAmount,
        currentAmount: params.editCurrentAmount,
        targetDate: params.editTargetDate,
        isRecurring: params.editIsRecurring === 'true' || params.editIsRecurring === '1',
        recurringAmount: params.editRecurringAmount,
        frequency: params.editFrequency,
        intervalDays: params.editIntervalDays,
      }),
      [params.editName, params.editTargetAmount, params.editCurrentAmount, params.editTargetDate, params.editIsRecurring, params.editRecurringAmount, params.editFrequency, params.editIntervalDays]
    ),
    onSuccess: handleSuccessNavigate,
    showAlert,
  });

  const budgetForm = useBudgetForm({
    userId,
    categories,
    isEditMode: isEditMode && params.editType === 'budget',
    editId: params.editId,
    initialParams: useMemo(
      () => ({
        categoryId: params.editCategoryId,
        amount: params.editAmount,
        period: params.editPeriod,
        intervalDays: params.editIntervalDays,
      }),
      [params.editCategoryId, params.editAmount, params.editPeriod, params.editIntervalDays]
    ),
    onSuccess: handleSuccessNavigate,
    showAlert,
  });

  // Synchronize active tab from route query params
  const [prevEditType, setPrevEditType] = useState(params.editType);
  if (params.editType !== prevEditType) {
    setPrevEditType(params.editType);
    if (params.editType) {
      setActiveTab(params.editType);
    }
  }

  const resetToAddNew = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.setParams({
      editId: '',
      editType: '',
      editDescription: '',
      editAmount: '',
      editCategoryId: '',
      editDate: '',
      editSource: '',
      editIsRecurring: '',
      editFrequency: '',
      editIntervalDays: '',
      editKind: '',
      editCountsToward: '',
      editReimbursedCategoryId: '',
      editName: '',
      editTargetAmount: '',
      editCurrentAmount: '',
      editTargetDate: '',
      editRecurringAmount: '',
      editPeriod: '',
      amount: '',
      description: '',
      merchant: '',
      categoryId: '',
    });
    expenseForm.resetForm();
    incomeForm.resetForm();
    savingsGoalForm.resetForm();
    budgetForm.resetForm();
  }, [router, expenseForm, incomeForm, savingsGoalForm, budgetForm]);

  if (isCategoriesLoading) {
    return (
      <ImmersiveLoader
        message="Preparing Transaction Matrix..."
        subMessage="Synchronizing categories & financial tags"
        customColors={c}
        theme={theme}
      />
    );
  }

  const isScreenFocused = useIsFocused();
  const addShortcuts = useMemo(
    () => [
      { key: '1', handler: () => { if (!isEditMode) setActiveTab('expense'); } },
      { key: '2', handler: () => { if (!isEditMode) setActiveTab('income'); } },
      { key: '3', handler: () => { if (!isEditMode) setActiveTab('savings'); } },
      { key: '4', handler: () => { if (!isEditMode) setActiveTab('budget'); } },
      { key: 'c', alt: true, handler: () => setShowCategoryModal(true) },
      {
        key: 'Enter',
        mod: true,
        allowInInput: true,
        handler: () => {
          if (activeTab === 'expense') void expenseForm.handleSaveExpense();
          else if (activeTab === 'income') void incomeForm.handleSaveIncome();
          else if (activeTab === 'savings') void savingsGoalForm.handleSaveSavingsGoal();
          else void budgetForm.handleSaveBudget();
        },
      },
    ],
    [activeTab, budgetForm, expenseForm, incomeForm, isEditMode, savingsGoalForm]
  );

  useKeyboardShortcuts(addShortcuts, isScreenFocused);

  return (
    <View style={[styles.screenWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />

      <KeyboardAvoidingView
        style={styles.scrollView}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      >
      <ThemedScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 10, 48),
            maxWidth: isAtLeastExpanded ? 1160 : 900,
            width: '100%',
            alignSelf: 'center',
            paddingLeft: Math.max(contentPadding, insets.left),
            paddingRight: Math.max(contentPadding, insets.right),
            paddingBottom: Math.max(insets.bottom + 20, 36),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadCategories();
            }}
            tintColor={c.primary}
            title="Updating Categories..."
            titleColor={c.textMuted}
            colors={[c.primary, c.accent]}
            progressBackgroundColor={c.card}
            progressViewOffset={Math.max(insets.top + 10, 48)}
          />
        }
      >
        {categoriesError && (
          <OfflineBanner
            message={
              categories.length > 0
                ? 'Offline · showing saved categories'
                : "Couldn't load categories from the server"
            }
            onRetry={() => {
              setRefreshing(true);
              void loadCategories();
            }}
            retrying={refreshing}
          />
        )}

        {/* Top Header */}
        <View style={[styles.header, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }]}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text display style={[styles.pageTitle, { color: c.text }]}>
                {isEditMode
                  ? params.editType === 'income'
                    ? 'Edit income'
                    : params.editType === 'savings'
                    ? 'Edit goal'
                    : params.editType === 'budget'
                    ? 'Edit budget'
                    : 'Edit expense'
                  : 'Add record'}
              </Text>
              {isEditMode && (
                <View style={[styles.editBadge, { backgroundColor: c.warning + '22' }]}>
                  <Text style={{ color: ensureColorContrast(c.warning, c.bg, 4.5), fontSize: 11, fontWeight: '700' }}>
                    Editing
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
              {isEditMode
                ? 'Update the details below and save your changes.'
                : 'Log a purchase, income, savings goal, or spending cap.'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {isEditMode && (
              <TouchableOpacity
                onPress={resetToAddNew}
                activeOpacity={0.8}
                style={[styles.addNewBtn, { backgroundColor: c.cardHover }]}
              >
                <Ionicons name="add-circle-outline" size={16} color={c.primary} />
                <Text style={{ fontSize: 12.5, fontWeight: '600', color: ensureColorContrast(c.primary, c.cardHover, 4.5) }}>
                  New
                </Text>
              </TouchableOpacity>
            )}
            <ThemeToggleBtn />
          </View>
        </View>

        {/* Tab Switcher: hairline underline tabs */}
        {!isEditMode && (
          <View style={[styles.tabsWrap, { borderBottomColor: c.border }]} accessibilityRole="tablist">
            {(
              [
                { id: 'expense', label: 'Expense', icon: 'receipt-outline', color: c.primary },
                { id: 'income', label: 'Income', icon: 'arrow-down-circle-outline', color: c.success },
                { id: 'savings', label: 'Goal', icon: 'flag-outline', color: c.warning },
                { id: 'budget', label: 'Budget', icon: 'pie-chart-outline', color: c.primary },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              const ink = ensureColorContrast(tab.color, c.bg, 4.5);
              return (
                <TouchableOpacity
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setActiveTab(tab.id);
                  }}
                  style={[
                    styles.tabBtn,
                    isActive && { borderBottomColor: ink },
                  ]}
                >
                  <Ionicons
                    name={tab.icon}
                    size={15}
                    color={isActive ? ink : c.textMuted}
                  />
                  <Text
                    style={[
                      styles.tabBtnText,
                      {
                        color: isActive ? ink : c.textMuted,
                        fontWeight: isActive ? '700' : '500',
                      },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Tab Body Rendering (2-column form + contextual workspace panel on >= 840dp) */}
        <View
          style={
            isAtLeastExpanded
              ? { flexDirection: 'row', alignItems: 'flex-start', gap: 24 }
              : undefined
          }
        >
          <View style={isAtLeastExpanded ? { flex: 1.45, minWidth: 0 } : undefined}>
            {activeTab === 'income' ? (
              <IncomeFormTab
                colors={c}
                currSymbol={currSymbol}
                categories={categories}
                onPickDate={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setCalendarTarget('income');
                  setShowCalendarModal(true);
                }}
                form={incomeForm}
                isEditMode={isEditMode}
                editType={params.editType}
              />
            ) : activeTab === 'savings' ? (
              <SavingsGoalFormTab
                colors={c}
                currSymbol={currSymbol}
                onPickDate={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setCalendarTarget('savings');
                  setShowCalendarModal(true);
                }}
                form={savingsGoalForm}
                isEditMode={isEditMode}
                editType={params.editType}
              />
            ) : activeTab === 'expense' ? (
              <ExpenseFormTab
                colors={c}
                theme={theme}
                currSymbol={currSymbol}
                categories={categories}
                onOpenManageCategories={() => setShowCategoryModal(true)}
                onPickDate={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  setCalendarTarget('expense');
                  setShowCalendarModal(true);
                }}
                form={expenseForm}
                isEditMode={isEditMode}
                momentum={momentum}
              />
            ) : (
              <BudgetFormTab
                colors={c}
                theme={theme}
                currSymbol={currSymbol}
                categories={categories}
                form={budgetForm}
                isEditMode={isEditMode}
              />
            )}
          </View>

          {isAtLeastExpanded && (
            <View
              style={{
                flex: 0.85,
                minWidth: 260,
                backgroundColor: c.card,
                borderRadius: 20,
                borderWidth: 1,
                borderColor: c.border,
                padding: 20,
                gap: 14,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons
                  name={isEditMode ? 'create-outline' : 'sparkles-outline'}
                  size={17}
                  color={ensureColorContrast(c.primary, c.card, 4.5)}
                />
                <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>
                  {isEditMode ? 'Editing context' : 'Entry overview'}
                </Text>
              </View>

              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: c.textMuted, fontSize: 12.5 }}>Record type</Text>
                  <Text style={{ color: c.text, fontSize: 13, fontWeight: '600', textTransform: 'capitalize' }}>
                    {activeTab}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: c.textMuted, fontSize: 12.5 }}>Currency</Text>
                  <Text numeric style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
                    {currency} ({currSymbol})
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: c.textMuted, fontSize: 12.5 }}>Categories loaded</Text>
                  <Text numeric style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
                    {categories.length}
                  </Text>
                </View>
              </View>

              <View style={{ height: 1, backgroundColor: c.border }} />

              <Text style={{ color: c.textMuted, fontSize: 12.5, lineHeight: 18 }}>
                {activeTab === 'expense'
                  ? 'Log one-off or recurring expenses, attach receipts, or switch to a spending cap anytime.'
                  : activeTab === 'income'
                  ? 'Track salary inflows, reimbursements, or recurring credits to keep your monthly net accurate.'
                  : activeTab === 'savings'
                  ? 'Set a target amount and optional monthly deposit cadence to track goal momentum.'
                  : 'Assign a monthly spending limit per category to surface pacing alerts on your dashboard.'}
              </Text>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowCategoryModal(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 11,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: c.fillSubtle,
                  borderWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Ionicons name="pricetags-outline" size={16} color={ensureColorContrast(c.primary, c.fillSubtle, 4.5)} />
                <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
                  Manage categories
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ThemedScrollView>
      </KeyboardAvoidingView>

      {/* Category Management Modal */}
      <ManageCategoriesModal
        visible={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onCategoriesUpdated={() => loadCategories()}
      />

      {/* Interactive Calendar Date Picker Modal */}
      <CalendarPickerModal
        visible={showCalendarModal}
        allowClear={calendarTarget === 'savings'}
        title={
          calendarTarget === 'income'
            ? 'Select Inflow Date'
            : calendarTarget === 'savings'
            ? 'Select Target Due Date'
            : 'Select Expense Date'
        }
        initialDate={
          calendarTarget === 'income'
            ? incomeForm.incomeDate
            : calendarTarget === 'savings'
            ? savingsGoalForm.goalTargetDate
            : expenseForm.expenseDate
        }
        onClose={() => setShowCalendarModal(false)}
        onSelectDate={(selectedDate) => {
          if (calendarTarget === 'income') {
            incomeForm.setIncomeDate(selectedDate);
          } else if (calendarTarget === 'savings') {
            savingsGoalForm.setGoalTargetDate(selectedDate);
          } else {
            expenseForm.setExpenseDate(selectedDate);
            if (expenseForm.errors.date) {
              expenseForm.setErrors((prev) => ({ ...prev, date: '' }));
            }
          }
          setShowCalendarModal(false);
        }}
      />
    </View>
  );
}
