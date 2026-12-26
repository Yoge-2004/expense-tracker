/**
 * @file notificationDebitPipeline.ts
 * @description Real-time bank SMS & push debit/credit parser, deduplication cache,
 * automatic ledger categorization, and instant confirmation pipeline extracted from
 * {@link ./notifications} for SRP and DIP.
 */
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { apiRequest, getSession, invalidateApiCache } from './api';
import { parseFinancialMessage, ParsedTransaction } from './debitParser';
import { REMINDER_ID_PREFIX } from '../utils/reminderPlan';
import { NATURAL_DAILY_PREFIX } from '../utils/naturalReminders';
import type { NotificationCategory } from './notifications';

export interface IncomingMessageOptions {
  capturedAt?: number;
  /** Pre-fetched categories for batch syncing (avoids repeated GET calls per transaction). */
  cachedCategories?: NotificationCategory[];
  /** Skip ML classification (e.g. when a batch circuit-breaker tripped). */
  skipMlClassify?: boolean;
  /** Let batch callers invalidate API cache once at the end instead of after every row. */
  deferCacheInvalidation?: boolean;
  /** Suppress individual confirmation notification (caller sends a single batch summary instead). */
  suppressNotification?: boolean;
  /** Emit a notification even when persisting to the backend failed (default false to prevent fake floods). */
  notifyOnFailure?: boolean;
}

export type CaptureFailureKind = 'auth' | 'network' | 'server' | 'client';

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
  formatNotificationAmount: (amount: string | number | null | undefined, currency?: string, fixedDecimals?: number) => string;
}

/** Creates the real-time debit/credit capture pipeline bound to injected runtime deps. */
interface DebitCacheEntry {
  eventTs: number;
  seenAt: number;
}

const PROCESSED_DEBITS_CACHE = new Map<string, DebitCacheEntry[]>();

export function createDebitPipelineController(deps: DebitPipelineDeps) {
  const {
    isExpoGo,
    Notifications,
    debitChannelId: DEBIT_CHANNEL_ID,
    remindersChannelId: REMINDERS_CHANNEL_ID,
    alertsChannelId: ALERTS_CHANNEL_ID,
    customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
    notifySalaryCredit,
    getInstantDebitAlertsEnabled,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  } = deps;


  /** Builds a clean, human-readable transaction description without account tails or amounts. */
  function buildTransactionDescription(
    parsed: ParsedTransaction,
    fallbackCategoryName?: string | null,
    isCredit = false
  ): string {
    const merchant = (parsed.merchant || '').trim();
    if (merchant) {
      return isCredit ? `Credit from ${merchant}` : merchant;
    }
    const cat = (fallbackCategoryName || '').trim();
    if (cat) {
      return cat;
    }
    return isCredit ? 'Bank Credit' : 'Bank Debit';
  }

  /** Fetches global and user categories once so batch SMS syncing stays fast. */
  async function fetchNotificationCategories(uid: string): Promise<NotificationCategory[]> {
    try {
      const [globalCats, userCats] = await Promise.allSettled([
        apiRequest('/categories/global'),
        apiRequest(`/categories/user/${uid}`),
      ]);
      return [
        ...(globalCats.status === 'fulfilled' && Array.isArray(globalCats.value)
          ? (globalCats.value as NotificationCategory[])
          : []),
        ...(userCats.status === 'fulfilled' && Array.isArray(userCats.value)
          ? (userCats.value as NotificationCategory[])
          : []),
      ];
    } catch (e) {
      console.debug('[Notifications] Category fetch failed:', e);
      return [];
    }
  }

  function classifyApiFailure(err: unknown): CaptureFailureKind {
    const status = typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 0;
    const code = typeof (err as { code?: unknown })?.code === 'string'
      ? (err as { code: string }).code
      : '';
    if (status === 401 || status === 403 || code === 'UNAUTHORIZED' || code === 'FORBIDDEN') return 'auth';
    if (status === 0 || code === 'TIMEOUT' || code === 'NETWORK_OFFLINE') return 'network';
    if (status === 429 || status >= 500 || code === 'DATABASE_WARMUP' || code === 'SERVER_ERROR') return 'server';
    return 'client';
  }

  /** "YYYY-MM-DD" in the phone's local time (toISOString would use UTC and be a day off around midnight). */
  function localDateString(ms?: number): string {
    const d = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? new Date(ms) : new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const DEDUPLICATION_WINDOW_MS = 5 * 60 * 1000; // 5-minute sliding window

  function debitFingerprint(parsed: ParsedTransaction): string {
    return [
      parsed.direction,
      parsed.amount,
      parsed.currency,
      (parsed.merchant || '').toLowerCase(),
      parsed.accountTail || '',
      parsed.referenceNumber || '',
    ].join(':');
  }

  function pruneProcessedCache(now: number): void {
    for (const [key, entries] of PROCESSED_DEBITS_CACHE.entries()) {
      const fresh = entries.filter((entry) => now - entry.seenAt <= DEDUPLICATION_WINDOW_MS);
      if (fresh.length === 0) {
        PROCESSED_DEBITS_CACHE.delete(key);
      } else if (fresh.length !== entries.length) {
        PROCESSED_DEBITS_CACHE.set(key, fresh);
      }
    }
  }

  function isDebitDuplicate(parsed: ParsedTransaction, capturedAt?: number): boolean {
    const now = Date.now();
    pruneProcessedCache(now);
    const key = debitFingerprint(parsed);
    const entries = PROCESSED_DEBITS_CACHE.get(key);
    if (!entries || entries.length === 0) return false;

    const eventTs = typeof capturedAt === 'number' && Number.isFinite(capturedAt) && capturedAt > 0
      ? capturedAt
      : now;

    // Match only if another recorded copy occurred within the same 5-minute event window
    return entries.some((entry) => Math.abs(eventTs - entry.eventTs) <= DEDUPLICATION_WINDOW_MS);
  }

  function markDebitProcessed(parsed: ParsedTransaction, capturedAt?: number): void {
    const now = Date.now();
    pruneProcessedCache(now);
    const key = debitFingerprint(parsed);
    const eventTs = typeof capturedAt === 'number' && Number.isFinite(capturedAt) && capturedAt > 0
      ? capturedAt
      : now;
    const existing = PROCESSED_DEBITS_CACHE.get(key) || [];
    existing.push({ eventTs, seenAt: now });
    PROCESSED_DEBITS_CACHE.set(key, existing.slice(-10));
  }

  /**
   * Triggers an immediate local push notification for a detected debit / financial transaction.
   * Notifies the user then and there when a debit message or transaction is received.
   */
  async function notifyInstantDebit(transaction: ParsedTransaction, autoAdded = false): Promise<boolean> {
    if (isExpoGo || !Notifications) {
      return false;
    }

    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync(DEBIT_CHANNEL_ID, {
          name: "Instant Debit & Transaction Alerts",
          description: "Real-time alerts when debit/payment transactions occur.",
          importance: Notifications.AndroidImportance.MAX,
          sound: CUSTOM_NOTIFICATION_SOUND,
          vibrationPattern: [0, 200, 100, 200],
          lightColor: "#E05D5D",
          enableVibrate: true,
          showBadge: true,
        }).catch(() => { });
      }

      const formattedAmt = formatNotificationAmount(transaction.amount, transaction.currency, 2);
      const merchant = (transaction.merchant || '').trim();
      const isDebit = transaction.direction === 'DEBIT';
      const title = isDebit
        ? merchant
          ? `${formattedAmt} at ${merchant}`
          : `Spent ${formattedAmt}`
        : merchant
          ? `Received ${formattedAmt} from ${merchant}`
          : `Received ${formattedAmt}`;

      const tailStr = transaction.accountTail ? ` · ending ${transaction.accountTail}` : '';
      const body = isDebit
        ? autoAdded
          ? `Logged to your spending${tailStr}. Tap to edit or pick a category.`
          : `Looks like a new charge${tailStr}. Tap to save it.`
        : autoAdded
          ? `Added to your income${tailStr}. Tap to review.`
          : `Looks like a new deposit${tailStr}. Tap to confirm.`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: await resolveNotificationSound(),
          color: '#8C4E79',
          data: {
            appInternal: true,
            screen: "/(tabs)/index",
            amount: transaction.amount,
            merchant: transaction.merchant,
            direction: transaction.direction,
          },
          ...(Platform.OS === "android" ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null, // null trigger schedules it immediately!
      });

      return true;
    } catch (error) {
      console.warn("[Notifications] Failed to trigger instant debit notification:", error);
      return false;
    }
  }

  /** Emits a single clean summary notification when catching up multiple captured transactions. */
  async function notifyCapturedBatchSummary(expenseCount: number, incomeCount: number): Promise<boolean> {
    const total = expenseCount + incomeCount;
    if (total <= 0 || isExpoGo || !Notifications) return false;
    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

      const parts: string[] = [];
      if (expenseCount > 0) parts.push(`${expenseCount} ${expenseCount === 1 ? 'expense' : 'expenses'}`);
      if (incomeCount > 0) parts.push(`${incomeCount} ${incomeCount === 1 ? 'income' : 'incomes'}`);

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Caught up on ${total} ${total === 1 ? 'entry' : 'entries'}`,
          body: `Added ${parts.join(' and ')} from your recent bank alerts.`,
          sound: await resolveNotificationSound(),
          color: '#8C4E79',
          data: { appInternal: true, screen: '/(tabs)/index' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to emit batch capture summary:', error);
      return false;
    }
  }

  /**
   * Ingests raw SMS or push notification text, parses it, and if it is a debit:
   * 1. Checks if Real-time Debit Alerts are enabled.
   * 2. Checks deduplication cache (read-only) to avoid duplicate ledger entries without poisoning retries.
   * 3. Automatically records the expense to the user's ledger via API (if authenticated).
   * 4. Emits an instant confirmation notification only when actually recorded (unless suppressed/requested).
   */
  async function detectAndAddExpenseFromMessage(
    rawText: string,
    targetUserId?: string | null,
    options?: IncomingMessageOptions
  ): Promise<(ParsedTransaction & {
    addedToExpense: boolean;
    duplicate?: boolean;
    failureKind?: CaptureFailureKind;
    mlFailed?: boolean;
  }) | null> {
    const isEnabled = await getInstantDebitAlertsEnabled();
    if (!isEnabled) {
      return null;
    }

    const parsed = parseFinancialMessage(rawText);
    if (!parsed.isFinancial || parsed.direction !== 'DEBIT' || !parsed.amount || parsed.amount <= 0 || !Number.isFinite(parsed.amount) || parsed.amount > 10_000_000) {
      return null;
    }

    // Deduplication check: ignore only if this transaction was ALREADY recorded in the window
    if (isDebitDuplicate(parsed, options?.capturedAt)) {
      console.log('[Notifications] Duplicate debit alert suppressed:', parsed.amount, parsed.merchant);
      return { ...parsed, addedToExpense: false, duplicate: true };
    }

    let added = false;
    let failureKind: CaptureFailureKind | undefined;
    let mlFailed = false;
    try {
      let uid = targetUserId;
      if (!uid) {
        const session = await getSession();
        uid = session.userId;
      }

      if (uid) {
        // Find suitable category based on merchant text or use cached list from batch caller
        let matchedCategoryId: number | null = null;
        let matchedCategoryName: string | null = null;
        try {
          const allCats = options?.cachedCategories ?? (await fetchNotificationCategories(uid));

          const merchantLower = (parsed.merchant || '').toLowerCase();
          const queryText = parsed.merchant || rawText;

          // 1. Intelligent classification via ML Inference Engine (fast timeout so batch sync never stalls)
          if (!options?.skipMlClassify && allCats.length > 0) {
            const mlController = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const mlTimer = setTimeout(() => mlController?.abort(), 3500);
            try {
              const mlRes = await apiRequest<{ category?: string; confidence?: number }>('/ml/classify', {
                method: 'POST',
                body: JSON.stringify({ description: queryText, top_n: 3 }),
                signal: mlController?.signal,
              });
              if (mlRes?.category && (typeof mlRes.confidence !== 'number' || mlRes.confidence >= 0.40)) {
                const mlCatNormalized = String(mlRes.category).toLowerCase().replace(/[_-]/g, ' ').trim();
                const matched = mlCatNormalized.length > 0
                  ? allCats.find((c: NotificationCategory) => {
                      const name = (c.name || '').toLowerCase().replace(/[_-]/g, ' ').trim();
                      if (!name) return false;
                      if (name === mlCatNormalized) return true;
                      return name.length >= 3 && mlCatNormalized.length >= 3 &&
                        (name.includes(mlCatNormalized) || mlCatNormalized.includes(name));
                    })
                  : undefined;
                if (matched?.id) {
                  matchedCategoryId = matched.id;
                  matchedCategoryName = matched.name || null;
                }
              }
            } catch {
              mlFailed = true;
            } finally {
              clearTimeout(mlTimer);
            }
          }

          // 2. Keyword heuristic fallback
          if (!matchedCategoryId && allCats.length > 0) {
            const searchTarget = merchantLower || rawText.toLowerCase();
            const matched = allCats.find((c: NotificationCategory) => {
              const name = (c.name || '').toLowerCase().trim();
              return name.length >= 3 && (searchTarget.includes(name) || (merchantLower && name.includes(merchantLower)));
            });
            if (matched?.id) {
              matchedCategoryId = matched.id;
              matchedCategoryName = matched.name || null;
            }
          }

          if (!matchedCategoryId && allCats.length > 0) {
            const other = allCats.find((c) => /other|misc|general/i.test(c.name || ''));
            const fallbackCat = other?.id ? other : allCats.find((c) => typeof c.id === 'number' && c.id > 0);
            if (fallbackCat?.id) {
              matchedCategoryId = fallbackCat.id;
              matchedCategoryName = fallbackCat.name || null;
            }
          }
        } catch (e) {
          console.debug('[Notifications] Category matching failed:', e);
        }

        // Backend ExpenseRequest enforces @NotNull @Positive categoryId; if categories could not be fetched
        // (e.g. transient network/server outage), defer instead of sending an invalid HTTP 400 payload.
        if (matchedCategoryId == null || matchedCategoryId <= 0) {
          return { ...parsed, addedToExpense: false, failureKind: 'network', mlFailed };
        }

        const description = buildTransactionDescription(parsed, matchedCategoryName, false).slice(0, 500);

        const payload = {
          amount: parsed.amount,
          description,
          expenseDate: localDateString(options?.capturedAt),
          isRecurring: false,
          categoryId: matchedCategoryId,
        };

        await apiRequest(`/expenses/user/${uid}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        markDebitProcessed(parsed, options?.capturedAt);
        if (!options?.deferCacheInvalidation) {
          invalidateApiCache();
        }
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

  /**
   * Ingests raw SMS or push notification text, parses it, and if it is a credit (inflow/salary):
   * 1. Checks if Real-time Debit/Credit Alerts are enabled.
   * 2. Checks deduplication cache (read-only) to avoid duplicate ledger entries without poisoning retries.
   * 3. Automatically records the income to the user's ledger via API (if authenticated).
   * 4. Emits a confirmation notification only when actually recorded (unless suppressed/requested).
   */
  async function detectAndAddCreditFromMessage(
    rawText: string,
    targetUserId?: string | null,
    options?: IncomingMessageOptions
  ): Promise<(ParsedTransaction & {
    addedToIncome: boolean;
    duplicate?: boolean;
    failureKind?: CaptureFailureKind;
  }) | null> {
    const isEnabled = await getInstantDebitAlertsEnabled();
    if (!isEnabled) {
      return null;
    }

    const parsed = parseFinancialMessage(rawText);
    if (!parsed.isFinancial || parsed.direction !== 'CREDIT' || !parsed.amount || parsed.amount <= 0 || !Number.isFinite(parsed.amount) || parsed.amount > 10_000_000) {
      return null;
    }

    if (isDebitDuplicate(parsed, options?.capturedAt)) {
      console.log('[Notifications] Duplicate credit alert suppressed:', parsed.amount, parsed.merchant);
      return { ...parsed, addedToIncome: false, duplicate: true };
    }

    let added = false;
    let failureKind: CaptureFailureKind | undefined;
    try {
      let uid = targetUserId;
      if (!uid) {
        const session = await getSession();
        uid = session.userId;
      }

      if (uid) {
        const source = ((parsed.merchant || '').trim() || 'Bank Credit').slice(0, 150);
        const description = buildTransactionDescription(parsed, 'Bank Credit', true).slice(0, 500);

        const payload = {
          amount: parsed.amount,
          source,
          description,
          incomeDate: localDateString(options?.capturedAt),
          isRecurring: false,
        };

        await apiRequest(`/incomes/user/${uid}`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        markDebitProcessed(parsed, options?.capturedAt);
        if (!options?.deferCacheInvalidation) {
          invalidateApiCache();
        }
        added = true;
      } else {
        failureKind = 'auth';
      }
    } catch (err) {
      failureKind = classifyApiFailure(err);
      console.warn('[Notifications] Failed to auto-record credit to backend:', err);
    }

    if (!options?.suppressNotification && (added || options?.notifyOnFailure)) {
      await notifySalaryCredit(
        parsed.amount,
        parsed.currency,
        parsed.merchant || 'Inflow'
      );
    }
    return { ...parsed, addedToIncome: added, failureKind };
  }

  /**
   * Ingests raw SMS or push notification text and immediately dispatches a notification and adds expense if debit.
   */
  async function processIncomingMessageForDebitNotification(
    rawText: string,
    userId?: string | null
  ): Promise<ParsedTransaction | null> {
    const res = await detectAndAddExpenseFromMessage(rawText, userId);
    return res;
  }

  /**
   * Universal processor for financial notifications (both credit and debit).
   */
  async function processIncomingFinancialMessage(
    rawText: string,
    userId?: string | null,
    options?: IncomingMessageOptions
  ): Promise<(ParsedTransaction & {
    addedToExpense?: boolean;
    addedToIncome?: boolean;
    duplicate?: boolean;
    failureKind?: CaptureFailureKind;
    mlFailed?: boolean;
  }) | null> {
    const parsed = parseFinancialMessage(rawText);
    if (parsed.direction === 'CREDIT') {
      return await detectAndAddCreditFromMessage(rawText, userId, options);
    }
    return await detectAndAddExpenseFromMessage(rawText, userId, options);
  }

  /**
   * Registers an on-device listener for incoming push/local notifications outside Expo Go to auto-detect bank debit alerts.
   * Strictly guards against internal app notifications to prevent notification echoes and recursive loops.
   */
  function registerIncomingNotificationListener(userId?: string | null) {
    if (isExpoGo || !Notifications) return null;
    try {
      const handleNotification = async (notification: NotificationsType.Notification) => {
        if (!notification) return;

        // 1. Guard against internal app-generated payloads
        const data = notification?.request?.content?.data;
        if (data && typeof data === 'object' && 'appInternal' in data && data.appInternal) return;

        const identifier = notification?.request?.identifier;
        if (
          typeof identifier === 'string' &&
          (identifier.startsWith(REMINDER_ID_PREFIX) ||
            identifier.startsWith('daily_') ||
            identifier.startsWith(NATURAL_DAILY_PREFIX))
        ) {
          return;
        }

        // 2. Guard against app channels
        const content = notification?.request?.content;
        const channelId = content && 'channelId' in content ? (content as { channelId?: string | null }).channelId : undefined;
        if (channelId === DEBIT_CHANNEL_ID || channelId === REMINDERS_CHANNEL_ID || channelId === ALERTS_CHANNEL_ID) {
          return;
        }

        // 3. Guard against internal notification keywords (do not block standard bank 'Debit Alert' or 'Transaction Alert')
        const title = notification?.request?.content?.title || '';
        const body = notification?.request?.content?.body || '';
        const fullText = `${title} ${body}`.trim();

        if (/Auto-Added (?:Debit|Expense|Income)|Debit recorded:|Credit recorded:|Synced \d+ Transactions?|Budget Warning:|Budget Exceeded:|Goal Accomplished:|Upcoming Renewal:|ExpenseTracker|Midday Expense Check|Daily Ledger Wrap-up|Recorded to your expenses automatically|Recorded to your ledger|Allocate to savings goals/i.test(fullText)) {
          return;
        }

        if (fullText) {
          const parsed = parseFinancialMessage(fullText);
          if (parsed.isFinancial) {
            const rawDate = typeof notification.date === 'number' && Number.isFinite(notification.date) && notification.date > 0
              ? (notification.date < 1e12 ? notification.date * 1000 : notification.date)
              : undefined;
            const opts = rawDate ? { capturedAt: rawDate } : undefined;
            if (parsed.direction === 'DEBIT') {
              await detectAndAddExpenseFromMessage(fullText, userId, opts);
            } else if (parsed.direction === 'CREDIT') {
              await detectAndAddCreditFromMessage(fullText, userId, opts);
            }
          }
        }
      };

      const subReceived = Notifications.addNotificationReceivedListener(handleNotification);
      const subResponse = Notifications.addNotificationResponseReceivedListener((response: NotificationsType.NotificationResponse) => {
        if (response?.notification) {
          void handleNotification(response.notification);
        }
      });

      // Capture a recent bank notification tapped while app was closed or backgrounded (ignore stale taps > 10m old)
      Notifications.getLastNotificationResponseAsync?.().then((resp: NotificationsType.NotificationResponse | null) => {
        const notif = resp?.notification;
        if (!notif) return;
        const rawDate = typeof notif.date === 'number' ? (notif.date < 1e12 ? notif.date * 1000 : notif.date) : 0;
        if (rawDate > 0 && Date.now() - rawDate > 10 * 60_000) return;
        void handleNotification(notif);
      }).catch((e: unknown) => {
        console.debug('[Notifications] getLastNotificationResponse error:', e);
      });

      return {
        remove: () => {
          try {
            subReceived?.remove?.();
          } catch (e) {
            console.debug('[Notifications] subReceived removal error:', e);
          }
          try {
            subResponse?.remove?.();
          } catch (e) {
            console.debug('[Notifications] subResponse removal error:', e);
          }
        },
      };
    } catch (e) {
      console.warn('[Notifications] Failed to register incoming notification listener:', e);
      return null;
    }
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
