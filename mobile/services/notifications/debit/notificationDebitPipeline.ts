/**
 * @file notificationDebitPipeline.ts
 * @description Real-time bank SMS & push debit/credit parser, automatic ledger
 * recording, and instant confirmation pipeline extracted from {@link ./notifications} (SRP + DIP).
 */
import type * as NotificationsType from 'expo-notifications';
import { apiRequest, getSession, invalidateApiCache } from '../../api';
import { parseFinancialMessage, ParsedTransaction } from '../../receipts/debitParser';
import type { NotificationCategory } from '../alerts/notifications';
import {
  buildTransactionDescription,
  classifyApiFailure,
  fetchNotificationCategories,
  isDebitDuplicate,
  localDateString,
  markDebitProcessed,
  resolveExpenseCategory,
  type CaptureFailureKind,
} from './notificationDebitHelpers';
import { createDebitAlertEmitters } from './notificationDebitAlerts';
import { registerIncomingNotificationListenerWithDeps } from './notificationIncomingListener';

export type { CaptureFailureKind };

export interface IncomingMessageOptions {
  capturedAt?: number;
  cachedCategories?: NotificationCategory[];
  skipMlClassify?: boolean;
  deferCacheInvalidation?: boolean;
  suppressNotification?: boolean;
  notifyOnFailure?: boolean;
}

/** Injected runtime dependencies for the debit-capture pipeline (DIP). */
export interface DebitPipelineDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  debitChannelId: string;
  remindersChannelId: string;
  alertsChannelId: string;
  customNotificationSound: string;
  notifySalaryCredit: (amount: number, currency?: string, source?: string) => Promise<boolean>;
  getInstantDebitAlertsEnabled: () => Promise<boolean>;
  requestNotificationPermissions: () => Promise<boolean>;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
  formatNotificationAmount: (
    amount: string | number | null | undefined,
    currency?: string,
    fixedDecimals?: number
  ) => string;
}

export type ExpenseCaptureResult = ParsedTransaction & {
  addedToExpense: boolean;
  duplicate?: boolean;
  failureKind?: CaptureFailureKind;
  mlFailed?: boolean;
};

export type CreditCaptureResult = ParsedTransaction & {
  addedToIncome: boolean;
  duplicate?: boolean;
  failureKind?: CaptureFailureKind;
};

export type FinancialCaptureResult = ParsedTransaction & {
  addedToExpense?: boolean;
  addedToIncome?: boolean;
  duplicate?: boolean;
  failureKind?: CaptureFailureKind;
  mlFailed?: boolean;
};

function isValidCaptureAmount(parsed: ParsedTransaction, direction: 'DEBIT' | 'CREDIT'): parsed is ParsedTransaction & { amount: number } {
  return Boolean(
    parsed.isFinancial &&
      parsed.direction === direction &&
      parsed.amount &&
      parsed.amount > 0 &&
      Number.isFinite(parsed.amount) &&
      parsed.amount <= 10_000_000
  );
}

/** Creates the real-time debit/credit capture pipeline bound to injected runtime deps. */
export function createDebitPipelineController(deps: DebitPipelineDeps) {
  const { notifySalaryCredit, getInstantDebitAlertsEnabled } = deps;
  const { notifyInstantDebit, notifyCapturedBatchSummary } = createDebitAlertEmitters(deps);

  async function detectAndAddExpenseFromMessage(
    rawText: string,
    targetUserId?: string | null,
    options?: IncomingMessageOptions
  ): Promise<ExpenseCaptureResult | null> {
    if (!(await getInstantDebitAlertsEnabled())) return null;

    const parsed = parseFinancialMessage(rawText);
    if (!isValidCaptureAmount(parsed, 'DEBIT')) return null;

    if (isDebitDuplicate(parsed, options?.capturedAt)) {
      console.log('[Notifications] Duplicate debit alert suppressed:', parsed.amount, parsed.merchant);
      return { ...parsed, addedToExpense: false, duplicate: true };
    }

    let added = false;
    let failureKind: CaptureFailureKind | undefined;
    let mlFailed = false;
    try {
      const uid = targetUserId || (await getSession()).userId;
      if (uid) {
        const resolved = await resolveExpenseCategory(parsed, rawText, uid, options);
        mlFailed = resolved.mlFailed;

        if (resolved.categoryId == null || resolved.categoryId <= 0) {
          return { ...parsed, addedToExpense: false, failureKind: 'network', mlFailed };
        }

        const payload = {
          amount: parsed.amount,
          description: buildTransactionDescription(parsed, resolved.categoryName, false).slice(0, 500),
          expenseDate: localDateString(options?.capturedAt),
          isRecurring: false,
          categoryId: resolved.categoryId,
        };

        await apiRequest(`/expenses/user/${uid}`, { method: 'POST', body: JSON.stringify(payload) });
        markDebitProcessed(parsed, options?.capturedAt);
        if (!options?.deferCacheInvalidation) invalidateApiCache();
        added = true;
      } else {
        failureKind = 'auth';
      }
    } catch (err) {
      failureKind = classifyApiFailure(err);
      console.warn('[Notifications] Failed to auto-record debit to backend:', err);
    }

    if (!options?.suppressNotification && (added || options?.notifyOnFailure)) {
      await notifyInstantDebit(parsed, added);
    }
    return { ...parsed, addedToExpense: added, failureKind, mlFailed };
  }

  async function detectAndAddCreditFromMessage(
    rawText: string,
    targetUserId?: string | null,
    options?: IncomingMessageOptions
  ): Promise<CreditCaptureResult | null> {
    if (!(await getInstantDebitAlertsEnabled())) return null;

    const parsed = parseFinancialMessage(rawText);
    if (!isValidCaptureAmount(parsed, 'CREDIT')) return null;

    if (isDebitDuplicate(parsed, options?.capturedAt)) {
      console.log('[Notifications] Duplicate credit alert suppressed:', parsed.amount, parsed.merchant);
      return { ...parsed, addedToIncome: false, duplicate: true };
    }

    let added = false;
    let failureKind: CaptureFailureKind | undefined;
    try {
      const uid = targetUserId || (await getSession()).userId;
      if (uid) {
        const payload = {
          amount: parsed.amount,
          source: ((parsed.merchant || '').trim() || 'Bank Credit').slice(0, 150),
          description: buildTransactionDescription(parsed, 'Bank Credit', true).slice(0, 500),
          incomeDate: localDateString(options?.capturedAt),
          isRecurring: false,
        };

        await apiRequest(`/incomes/user/${uid}`, { method: 'POST', body: JSON.stringify(payload) });
        markDebitProcessed(parsed, options?.capturedAt);
        if (!options?.deferCacheInvalidation) invalidateApiCache();
        added = true;
      } else {
        failureKind = 'auth';
      }
    } catch (err) {
      failureKind = classifyApiFailure(err);
      console.warn('[Notifications] Failed to auto-record credit to backend:', err);
    }

    if (!options?.suppressNotification && (added || options?.notifyOnFailure)) {
      await notifySalaryCredit(parsed.amount, parsed.currency, parsed.merchant || 'Inflow');
    }
    return { ...parsed, addedToIncome: added, failureKind };
  }

  async function processIncomingMessageForDebitNotification(
    rawText: string,
    userId?: string | null
  ): Promise<ParsedTransaction | null> {
    return detectAndAddExpenseFromMessage(rawText, userId);
  }

  async function processIncomingFinancialMessage(
    rawText: string,
    userId?: string | null,
    options?: IncomingMessageOptions
  ): Promise<FinancialCaptureResult | null> {
    const parsed = parseFinancialMessage(rawText);
    if (parsed.direction === 'CREDIT') {
      return detectAndAddCreditFromMessage(rawText, userId, options);
    }
    return detectAndAddExpenseFromMessage(rawText, userId, options);
  }

  function registerIncomingNotificationListener(userId?: string | null) {
    return registerIncomingNotificationListenerWithDeps(
      { ...deps, onDebitMessage: detectAndAddExpenseFromMessage, onCreditMessage: detectAndAddCreditFromMessage },
      userId
    );
  }

  return {
    buildTransactionDescription,
    fetchNotificationCategories,
    localDateString,
    notifyInstantDebit,
    notifyCapturedBatchSummary,
    detectAndAddExpenseFromMessage,
    detectAndAddCreditFromMessage,
    processIncomingMessageForDebitNotification,
    processIncomingFinancialMessage,
    registerIncomingNotificationListener,
  };
}
