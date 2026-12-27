/**
 * @file add-expense.tsx
 * @description Screen for logging new/edited transactions, configuring recurring commitments,
 * and setting category spending caps. Composes isolated, domain-focused form tabs.
 */

import React from 'react';
import { KeyboardAvoidingView, Platform, View, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowSizeClass } from '../../hooks/desktop/useWindowSizeClass';
import { useAddExpenseScreen } from '../../hooks/forms/useAddExpenseScreen';

import { AmbientAura } from '../../components/primitives/AmbientAura';
import { ManageCategoriesModal } from '../../components/categories/ManageCategoriesModal';
import { CalendarPickerModal } from '../../components/calendar/CalendarPickerModal';
import { OfflineBanner } from '../../components/OfflineBanner';
import { ThemedScrollView } from '../../components/primitives/ThemedScrollbar';

import { ExpenseFormTab } from '../../components/forms/expense/ExpenseFormTab';
import { IncomeFormTab } from '../../components/forms/income/IncomeFormTab';
import { SavingsGoalFormTab } from '../../components/forms/planning/SavingsGoalFormTab';
import { BudgetFormTab } from '../../components/forms/planning/BudgetFormTab';
import { AddExpenseSidePanel } from '../../components/forms/expense/AddExpenseSidePanel';
import { AddExpenseTabBar } from '../../components/forms/expense/AddExpenseTabBar';
import { AddExpenseHeader } from '../../components/forms/expense/AddExpenseHeader';
import { AddExpenseStickySaveBar } from '../../components/forms/expense/AddExpenseStickySaveBar';
import { screenStyles as styles } from '../../components/forms/screenStyles';

/** Multi-tab entry screen for creating or editing expenses, incomes, budgets, and savings goals. */
export default function AddExpenseScreen() {
  const insets = useSafeAreaInsets();
  const { contentPadding, isAtLeastExpanded } = useWindowSizeClass();
  const s = useAddExpenseScreen();
  const c = s.colors;

  const handleRefreshCategories = () => {
    s.setRefreshing(true);
    void s.loadCategories();
  };

  const stickySave =
    s.activeTab === 'expense'
      ? {
          label: s.isEditMode ? 'Update expense' : 'Save expense',
          loading: s.expenseForm.isSubmitting,
          onPress: s.expenseForm.handleSaveExpense,
        }
      : s.activeTab === 'income'
      ? {
          label: s.isEditMode && s.params.editType === 'income' ? 'Update income' : 'Save income',
          loading: s.incomeForm.isSubmitting,
          onPress: s.incomeForm.handleSaveIncome,
        }
      : s.activeTab === 'savings'
      ? {
          label: s.isEditMode && s.params.editType === 'savings' ? 'Update goal' : 'Save goal',
          loading: s.savingsGoalForm.isSubmitting,
          onPress: s.savingsGoalForm.handleSaveSavingsGoal,
        }
      : {
          label: s.isEditMode ? 'Update budget' : 'Save budget',
          loading: s.budgetForm.isSubmitting,
          onPress: s.budgetForm.handleSaveBudget,
        };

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
              refreshing={s.refreshing}
              onRefresh={handleRefreshCategories}
              tintColor={c.primary}
              title="Updating Categories..."
              titleColor={c.textMuted}
              colors={[c.primary, c.accent]}
              progressBackgroundColor={c.card}
              progressViewOffset={Math.max(insets.top + 10, 48)}
            />
          }
        >
          {s.categoriesError && (
            <OfflineBanner
              message={
                s.categories.length > 0
                  ? 'Offline · showing saved categories'
                  : "Couldn't load categories from the server"
              }
              onRetry={handleRefreshCategories}
              retrying={s.refreshing}
            />
          )}

          <AddExpenseHeader
            colors={c}
            isEditMode={s.isEditMode}
            editType={s.params.editType}
            onResetToAddNew={s.resetToAddNew}
          />

          {!s.isEditMode && (
            <AddExpenseTabBar colors={c} activeTab={s.activeTab} onSelectTab={s.setActiveTab} />
          )}

          <View
            style={
              isAtLeastExpanded
                ? { flexDirection: 'row', alignItems: 'flex-start', gap: 24 }
                : undefined
            }
          >
            <View style={isAtLeastExpanded ? { flex: 1.45, minWidth: 0 } : undefined}>
              {s.activeTab === 'income' ? (
                <IncomeFormTab
                  colors={c}
                  currSymbol={s.currSymbol}
                  categories={s.categories}
                  onPickDate={() => s.openCalendar('income')}
                  form={s.incomeForm}
                  isEditMode={s.isEditMode}
                  editType={s.params.editType}
                />
              ) : s.activeTab === 'savings' ? (
                <SavingsGoalFormTab
                  colors={c}
                  currSymbol={s.currSymbol}
                  onPickDate={() => s.openCalendar('savings')}
                  form={s.savingsGoalForm}
                  isEditMode={s.isEditMode}
                  editType={s.params.editType}
                />
              ) : s.activeTab === 'expense' ? (
                <ExpenseFormTab
                  colors={c}
                  theme={s.theme}
                  currSymbol={s.currSymbol}
                  categories={s.categories}
                  onOpenManageCategories={() => s.setShowCategoryModal(true)}
                  onPickDate={() => s.openCalendar('expense')}
                  form={s.expenseForm}
                  isEditMode={s.isEditMode}
                  momentum={s.momentum}
                />
              ) : (
                <BudgetFormTab
                  colors={c}
                  theme={s.theme}
                  currSymbol={s.currSymbol}
                  categories={s.categories}
                  form={s.budgetForm}
                  isEditMode={s.isEditMode}
                />
              )}
            </View>

            {isAtLeastExpanded && (
              <AddExpenseSidePanel
                colors={c}
                activeTab={s.activeTab}
                isEditMode={s.isEditMode}
                currency={s.currency}
                currSymbol={s.currSymbol}
                categoryCount={s.categories.length}
                onManageCategories={() => s.setShowCategoryModal(true)}
              />
            )}
          </View>
        </ThemedScrollView>

        <AddExpenseStickySaveBar
          colors={c}
          label={stickySave.label}
          loading={stickySave.loading}
          onPress={stickySave.onPress}
          paddingHorizontal={Math.max(contentPadding, insets.left, insets.right)}
        />
      </KeyboardAvoidingView>

      <ManageCategoriesModal
        visible={s.showCategoryModal}
        onClose={() => s.setShowCategoryModal(false)}
        onCategoriesUpdated={() => s.loadCategories()}
      />

      <CalendarPickerModal
        visible={s.showCalendarModal}
        allowClear={s.calendarTarget === 'savings'}
        title={
          s.calendarTarget === 'income'
            ? 'Select Income Date'
            : s.calendarTarget === 'savings'
            ? 'Select Target Due Date'
            : 'Select Expense Date'
        }
        initialDate={
          s.calendarTarget === 'income'
            ? s.incomeForm.incomeDate
            : s.calendarTarget === 'savings'
            ? s.savingsGoalForm.goalTargetDate
            : s.expenseForm.expenseDate
        }
        onClose={() => s.setShowCalendarModal(false)}
        onSelectDate={s.handleSelectDate}
      />
    </View>
  );
}
