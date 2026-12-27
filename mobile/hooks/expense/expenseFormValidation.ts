/**
 * @module hooks/expense/expenseFormValidation
 * @description Pure validation, API error mapping, and post-save logging-momentum message
 * helpers used by `useExpenseForm`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { isValidCalendarDate } from '../../utils/date';
import { buildSaveCelebrationMessage, computeLoggingMomentum } from '../../utils/insights/loggingMomentum';

export interface ExpenseFormDraftValues {
  description: string;
  amount: string;
  categoryId: number | null;
  expenseDate: string;
  isRecurring: boolean;
  frequency: string;
  intervalDays: string;
}

/** Validates expense form fields and returns a map of field key -> validation message. */
export function validateExpenseFormDraft(values: ExpenseFormDraftValues): Record<string, string> {
  const fieldErrors: Record<string, string> = {};

  const cleanDesc = values.description.trim();
  if (!cleanDesc) {
    fieldErrors.description = 'Description is required.';
  } else if (cleanDesc.length > 255) {
    fieldErrors.description = 'Description cannot exceed 255 characters.';
  }

  const cleanAmount = values.amount.trim();
  if (!cleanAmount) {
    fieldErrors.amount = 'Amount is required.';
  } else {
    const numAmount = Number.parseFloat(cleanAmount);
    if (Number.isNaN(numAmount) || numAmount <= 0) {
      fieldErrors.amount = 'Please enter a valid positive amount.';
    } else if (numAmount > 100000000) {
      fieldErrors.amount = 'Amount cannot exceed 100,000,000.';
    }
  }

  if (!values.categoryId) {
    fieldErrors.category = 'Please select a category.';
  }

  if (!values.expenseDate.trim() || !isValidCalendarDate(values.expenseDate.trim())) {
    fieldErrors.date = 'Please enter a valid calendar date in YYYY-MM-DD format.';
  }

  if (values.isRecurring && values.frequency === 'CUSTOM') {
    const days = Number.parseInt(values.intervalDays.trim(), 10);
    if (Number.isNaN(days) || days < 1 || days > 365) {
      fieldErrors.intervalDays = 'Custom interval must be between 1 and 365 days.';
    }
  }

  return fieldErrors;
}

/** Maps backend validation error keys to expense form field error keys. */
export function mapExpenseValidationErrors(
  validationErrors: Record<string, string>
): Record<string, string> {
  const mapped: Record<string, string> = {};
  if (validationErrors.description) mapped.description = validationErrors.description;
  if (validationErrors.amount) mapped.amount = validationErrors.amount;
  if (validationErrors.categoryId || validationErrors.category) {
    mapped.category = validationErrors.categoryId || validationErrors.category;
  }
  if (validationErrors.expenseDate || validationErrors.date) {
    mapped.date = validationErrors.expenseDate || validationErrors.date;
  }
  if (validationErrors.intervalDays) mapped.intervalDays = validationErrors.intervalDays;
  return mapped;
}

/** Computes a streak/momentum confirmation message from cached expense dates. */
export async function buildExpenseSaveMessage(
  userId: string | number,
  expenseDate: string
): Promise<string> {
  try {
    const rawCached = await AsyncStorage.getItem(`expense_cache_v4_${userId}`);
    const parsed = rawCached
      ? (JSON.parse(rawCached) as
          | { expenses?: { expenseDate?: string; date?: string }[] }
          | { expenseDate?: string; date?: string }[])
      : [];
    const cachedList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.expenses)
      ? parsed.expenses
      : [];
    const existingDates = cachedList.map((e) => e.expenseDate || e.date).filter(Boolean);
    const before = computeLoggingMomentum(existingDates);
    const after = computeLoggingMomentum([...existingDates, expenseDate.trim()]);
    return buildSaveCelebrationMessage(after, before.entriesToday === 0 && after.entriesToday > 0);
  } catch {
    return 'Transaction recorded successfully.';
  }
}
