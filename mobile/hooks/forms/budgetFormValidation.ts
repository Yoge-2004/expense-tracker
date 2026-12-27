/**
 * @module hooks/budgetFormValidation
 * @description Types, pure validation, and API error mapping helpers for category budget forms.
 */

import { ApiError } from '../../services/api';
import { AlertButton, AlertType } from '../../context/alert/AlertContext';

export interface ExistingBudgetItem {
  budgetId?: number | string;
  categoryId: number | string;
  categoryName?: string;
  limit?: number | string;
  amount?: number | string;
  spent?: number | string;
  percentage?: number;
  period?: string;
  intervalDays?: number | string | null;
  [key: string]: unknown;
}

export interface UseBudgetFormOptions {
  userId: string | number | null;
  categories: { id: number; name: string }[];
  isEditMode: boolean;
  editId?: string;
  initialParams?: {
    categoryId?: string;
    amount?: string;
    period?: string;
    intervalDays?: string;
  };
  onSuccess: () => void;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

export interface BudgetFormInput {
  budgetCategoryId: number | null;
  budgetLimit: string;
  budgetPeriod: string;
  budgetIntervalDays: string;
}

export interface BudgetValidationResult {
  fieldErrors: Record<string, string>;
  parsedLimit: number;
  parsedIntervalDays: number;
}

const MAX_BUDGET_CAP = 100_000_000;
const MAX_CUSTOM_INTERVAL_DAYS = 365;

/** Extracts a user-facing error message from an unknown budget mutation failure. */
export function resolveBudgetErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

/** Validates category budget form inputs and returns parsed numeric values alongside field errors. */
export function validateBudgetForm({
  budgetCategoryId,
  budgetLimit,
  budgetPeriod,
  budgetIntervalDays,
}: BudgetFormInput): BudgetValidationResult {
  const fieldErrors: Record<string, string> = {};

  if (!budgetCategoryId) {
    fieldErrors.budgetCategory = 'Please select a category for this budget.';
  }

  const cleanLimit = budgetLimit.trim();
  let parsedLimit = Number.NaN;
  if (!cleanLimit) {
    fieldErrors.budgetLimit = 'Budget limit amount is required.';
  } else {
    parsedLimit = Number.parseFloat(cleanLimit);
    if (Number.isNaN(parsedLimit) || parsedLimit <= 0) {
      fieldErrors.budgetLimit = 'Please enter a valid positive budget amount.';
    } else if (parsedLimit > MAX_BUDGET_CAP) {
      fieldErrors.budgetLimit = 'Budget cap cannot exceed 100,000,000.';
    }
  }

  const parsedIntervalDays = Number.parseInt(budgetIntervalDays.trim(), 10);
  if (budgetPeriod === 'CUSTOM') {
    if (
      Number.isNaN(parsedIntervalDays) ||
      parsedIntervalDays <= 0 ||
      parsedIntervalDays > MAX_CUSTOM_INTERVAL_DAYS
    ) {
      fieldErrors.budgetIntervalDays = 'Please enter a valid number of days (1–365).';
    }
  }

  return { fieldErrors, parsedLimit, parsedIntervalDays };
}

/** Maps backend validation error keys onto local budget form field keys. */
export function mapBudgetApiValidationErrors(
  validationErrors?: Record<string, string>,
): Record<string, string> {
  if (!validationErrors) return {};
  const mapped: Record<string, string> = {};
  if (validationErrors.categoryId || validationErrors.category) {
    mapped.budgetCategory = validationErrors.categoryId || validationErrors.category;
  }
  if (validationErrors.limitAmount || validationErrors.amount) {
    mapped.budgetLimit = validationErrors.limitAmount || validationErrors.amount;
  }
  if (validationErrors.intervalDays) {
    mapped.budgetIntervalDays = validationErrors.intervalDays;
  }
  return mapped;
}
