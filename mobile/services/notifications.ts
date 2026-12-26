/**
 * @file notifications.ts
 * @description Local notification scheduling service for ExpenseTracker.
 * Schedules a rolling 7-day plan of organic, non-clockwork daily check-in reminders
 * whose timing and conversational copy adapt to weekday vs weekend and user momentum.
 *
 * Includes intelligent real-time bank SMS and push notification debit detection,
 * automatic ledger categorization, instant push confirmation, and loop/deduplication guards.
 */

import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { REMINDER_ID_PREFIX } from '../utils/reminderPlan';
import { createSmartAlertsController } from './notificationSmartAlerts';
export type { RecordedTransaction } from './notificationSmartAlerts';
import {
  NATURAL_DAILY_PREFIX,
  ReminderMoodContext,
  buildNaturalDailyPlan,
  pickMorningCopy,
  pickWeeklyReviewCopy,
} from '../utils/naturalReminders';
import { getCurrencySymbol } from './currency';
import { apiRequest, getSession, invalidateApiCache } from './api';
import nativeCapture from '../modules/notification-capture';
import { parseFinancialMessage, ParsedTransaction } from './debitParser';
import { LoanAdjustment } from './loans';
import {
  NotificationRuntimeDeps,
  SERVER_PUSH_KEY,
  ensurePushPermissionsAndRegisterWithDeps,
  registerAppUpdateTapListenerWithDeps,
  registerPushTokenWithDeps,
  scheduleLoanRemindersWithDeps,
  unregisterPushTokenRemote,
} from './notificationPushAndLoans';

const REMINDERS_STORAGE_KEY = 'expense_tracker_daily_reminders_enabled';
const MIDDAY_NOTIFICATION_ID = 'daily_midday_expense_reminder';
const EVENING_NOTIFICATION_ID = 'daily_evening_expense_reminder';

const INSTANT_DEBIT_STORAGE_KEY = 'expense_tracker_instant_debit_alerts_enabled';
const NOTIFICATION_SOUND_KEY = 'expense_tracker_notification_sound_enabled';
export const CUSTOM_NOTIFICATION_SOUND = 'custom_chime.wav';
export const DEBIT_CHANNEL_ID = 'debit-alerts';
export const ALERTS_CHANNEL_ID = 'financial-alerts';
export const REMINDERS_CHANNEL_ID = 'expense-reminders';

export interface NotificationCategory {
  id: number;
  name: string;
  [key: string]: unknown;
}

/** Returns whether notification sound playback is enabled in user preferences. */
export async function getNotificationSoundEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(NOTIFICATION_SOUND_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

/** Persists the user's notification sound preference. */
export async function setNotificationSoundEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(NOTIFICATION_SOUND_KEY, String(enabled));
  try {
    const instantEnabled = await getInstantDebitAlertsEnabled();
    nativeCapture?.setCapturePreferences?.(instantEnabled, enabled);
  } catch {
    // non-fatal outside native build
  }
}

async function resolveNotificationSound(): Promise<string | boolean | undefined> {
  const enabled = await getNotificationSoundEnabled();
  return enabled ? CUSTOM_NOTIFICATION_SOUND : false;
}

/**
 * Formats a monetary amount for notifications without awkward whitespace after currency symbols.
 */
export function formatNotificationAmount(
  amount: number | string | null | undefined,
  currency: string = "₹",
  fixedDecimals?: number
): string {
  const num = typeof amount === "number" ? amount : Number.parseFloat(String(amount || 0));
  const safeNum = Number.isNaN(num) ? 0 : num;
  const rawCurr = (currency || "₹").trim();
  const symbol = getCurrencySymbol(rawCurr);
  const isAlphaCode = /^[A-Z]{3}$/.test(symbol);
  const minDecimals = fixedDecimals !== undefined ? fixedDecimals : (safeNum % 1 !== 0 ? 2 : 0);
  const maxDecimals = fixedDecimals !== undefined ? fixedDecimals : 2;
  const locale = rawCurr.toUpperCase() === 'INR' || symbol === '₹' ? 'en-IN' : undefined;
  const formatted = safeNum.toLocaleString(locale, {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  });
  return isAlphaCode ? `${symbol} ${formatted}` : `${symbol}${formatted}`;
}

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * True once this phone is registered for server push. The server then sends the budget, bill and goal
 * alerts itself (even when the app is closed), so the on-device versions below stand down instead of
 * showing the same alert twice.
 */
async function serverPushActive(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SERVER_PUSH_KEY)) === '1';
  } catch {
    return false;
  }
}

// Conditionally load expo-notifications only outside Expo Go to prevent top-level console error
let Notifications: typeof NotificationsType | null = null;
if (!isExpoGo) {
  try {
    Notifications = require('expo-notifications') as typeof NotificationsType;
    Notifications.setNotificationHandler({
      handleNotification: async () => {
        let playSound = true;
        try {
          const val = await AsyncStorage.getItem(NOTIFICATION_SOUND_KEY);
          playSound = val === null ? true : val === 'true';
        } catch (e) {
          console.debug('[Notifications] Sound pref lookup error:', e);
        }
        return {
          shouldShowAlert: true,
          shouldPlaySound: playSound,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        };
      },
    });
  } catch {
    console.log('[Notifications] Module not available in this runtime.');
  }
}

/**
 * Ensures all Android notification channels are registered with system sound, vibration, and gold lightColor.
 */
export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android' || isExpoGo || !Notifications) return;
  try {
    await Promise.all([
      Notifications.setNotificationChannelAsync("expense-reminders", {
        name: "Daily check-ins",
        description: "Gentle midday and evening nudges to keep spending up to date.",
        importance: Notifications.AndroidImportance.HIGH,
        sound: CUSTOM_NOTIFICATION_SOUND,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#8C4E79",
        enableVibrate: true,
        showBadge: true,
      }).catch(() => { }),
      Notifications.setNotificationChannelAsync(DEBIT_CHANNEL_ID, {
        name: "Bank & UPI alerts",
        description: "Quiet confirmations when a payment or deposit is logged for you.",
        importance: Notifications.AndroidImportance.MAX,
        sound: CUSTOM_NOTIFICATION_SOUND,
        vibrationPattern: [0, 200, 100, 200],
        lightColor: "#8C4E79",
        enableVibrate: true,
        showBadge: true,
      }).catch(() => { }),
      Notifications.setNotificationChannelAsync(ALERTS_CHANNEL_ID, {
        name: "Budgets, bills & goals",
        description: "Heads-ups for upcoming bills, budget pacing, and goal wins.",
        importance: Notifications.AndroidImportance.HIGH,
        sound: CUSTOM_NOTIFICATION_SOUND,
        lightColor: "#8C4E79",
        enableVibrate: true,
        showBadge: true,
      }).catch(() => { }),
    ]);
  } catch (e) {
    console.log("[Notifications] Channel initialization failed:", e);
  }
}

/**
 * Requests local notification permissions.
 */
export async function requestNotificationPermissions(): Promise<boolean> {
  if (isExpoGo || !Notifications) {
    return false;
  }
  try {
    const settings = await Notifications.getPermissionsAsync();
    let granted = settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

    if (!granted) {
      const request = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      granted = request.granted || request.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
    }

    if (Platform.OS === 'android') {
      await ensureNotificationChannels().catch(() => { });
    }

    return Boolean(granted);
  } catch (error) {
    console.warn('[Notifications] Failed to request permissions:', error);
    return false;
  }
}

/**
 * Schedules a rolling 7-day plan of organic, non-clockwork check-in reminders
 * whose timing and conversational copy adapt to weekday vs weekend and real user momentum.
 */
export async function scheduleDailyExpenseReminders(context?: ReminderMoodContext): Promise<boolean> {
  if (isExpoGo || !Notifications) {
    return false;
  }
  try {
    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) {
      return false;
    }

    await cancelDailyExpenseReminders();

    const plan = buildNaturalDailyPlan(new Date(), context);
    const sound = await resolveNotificationSound();

    for (const item of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound,
          color: '#D4AF37',
          data: { appInternal: true, screen: item.screen },
          ...(Platform.OS === 'android' ? { channelId: REMINDERS_CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.date,
        },
      });
    }

    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'true');
    return true;
  } catch (error) {
    if (Notifications) {
      await cancelDailyExpenseReminders().catch(() => { });
    }
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false').catch(() => { });
    console.warn('[Notifications] Failed to schedule daily reminders:', error);
    return false;
  }
}

/**
 * Cancels scheduled daily check-in reminders (both legacy fixed IDs and organic natural IDs).
 */
export async function cancelDailyExpenseReminders(): Promise<void> {
  if (isExpoGo || !Notifications) {
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
    return;
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(MIDDAY_NOTIFICATION_ID).catch(() => { });
    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIFICATION_ID).catch(() => { });
    if (typeof Notifications.getAllScheduledNotificationsAsync === 'function') {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
      await Promise.all(
        scheduled
          .filter((n: NotificationsType.NotificationRequest) => typeof n.identifier === 'string' && n.identifier.startsWith(NATURAL_DAILY_PREFIX))
          .map((n: NotificationsType.NotificationRequest) => Notifications!.cancelScheduledNotificationAsync(n.identifier).catch(() => { }))
      );
    }
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
  } catch (error) {
    console.warn('[Notifications] Failed to cancel scheduled reminders:', error);
  }
}

/**
 * Checks if daily reminders are currently enabled in storage.
 */
export async function getDailyRemindersEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(REMINDERS_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------
// Real-time Debit Alerts & Notification-based Expense Tracking
// ---------------------------------------------------------------------------------------------------

export { parseFinancialMessage, ParsedTransaction };

/**
 * Checks if automatic real-time debit detection and alerts are enabled.
 */
export async function getInstantDebitAlertsEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(INSTANT_DEBIT_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

/**
 * Enables or disables automatic real-time debit detection and alerts.
 */
export async function setInstantDebitAlertsEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(INSTANT_DEBIT_STORAGE_KEY, String(enabled));
  try {
    const soundEnabled = await getNotificationSoundEnabled();
    nativeCapture?.setCapturePreferences?.(enabled, soundEnabled);
  } catch {
    // non-fatal outside native build
  }
}

// In-memory deduplication cache: fingerprint -> recent { eventTs, seenAt } entries
// (pruning by seenAt ensures identical backlog items older than 5 min still dedupe within a batch)
interface DebitCacheEntry {
  eventTs: number;
  seenAt: number;
}
const PROCESSED_DEBITS_CACHE = new Map<string, DebitCacheEntry[]>();
/** Optional extras for recording a message: when it actually arrived (a captured notification can be recorded later). */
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

/** Builds a clean, human-readable transaction description without account tails or amounts. */
export function buildTransactionDescription(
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
export async function fetchNotificationCategories(uid: string): Promise<NotificationCategory[]> {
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
export function localDateString(ms?: number): string {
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
export async function notifyInstantDebit(transaction: ParsedTransaction, autoAdded = false): Promise<boolean> {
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
export async function notifyCapturedBatchSummary(expenseCount: number, incomeCount: number): Promise<boolean> {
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
export async function detectAndAddExpenseFromMessage(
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
export async function detectAndAddCreditFromMessage(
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
export async function processIncomingMessageForDebitNotification(
  rawText: string,
  userId?: string | null
): Promise<ParsedTransaction | null> {
  const res = await detectAndAddExpenseFromMessage(rawText, userId);
  return res;
}

/**
 * Universal processor for financial notifications (both credit and debit).
 */
export async function processIncomingFinancialMessage(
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
export function registerIncomingNotificationListener(userId?: string | null) {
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

const smartAlerts = createSmartAlertsController({
  isExpoGo,
  Notifications,
  remindersChannelId: REMINDERS_CHANNEL_ID,
  debitChannelId: DEBIT_CHANNEL_ID,
  customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
  serverPushActive,
  requestNotificationPermissions,
  resolveNotificationSound,
  formatNotificationAmount,
});

export const {
  notifySalaryCredit,
  notifyBudgetThresholdAlert,
  notifySubscriptionDue,
  notifySavingsGoalMilestone,
  scheduleSmartReminders,
  getSmartRemindersEnabled,
  enableSmartReminders,
  disableSmartReminders,
  getTransactionAlertsEnabled,
  setTransactionAlertsEnabled,
  notifyTransactionRecorded,
} = smartAlerts;

/** Builds the runtime dependency bag passed to extracted push/loan notification modules (DIP). */
function buildNotificationRuntimeDeps(): NotificationRuntimeDeps {
  return {
    isExpoGo,
    Notifications,
    remindersChannelId: REMINDERS_CHANNEL_ID,
    ensureNotificationChannels,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  };
}

/** Registers this phone with the server for push notifications when permission is granted. */
export async function registerPushToken(userId: string): Promise<boolean> {
  return registerPushTokenWithDeps(userId, buildNotificationRuntimeDeps());
}

/** Prompts once per install for notification permissions before registering the push token. */
export async function ensurePushPermissionsAndRegister(userId: string): Promise<boolean> {
  return ensurePushPermissionsAndRegisterWithDeps(userId, buildNotificationRuntimeDeps());
}

/** Subscribes to tap responses on server "update available" push notifications. */
export function registerAppUpdateTapListener(onTap: () => void): (() => void) | null {
  return registerAppUpdateTapListenerWithDeps(onTap, { isExpoGo, Notifications });
}

/** Stops server push to this phone (call while still signed in, e.g. on logout). */
export async function unregisterPushToken(userId: string): Promise<void> {
  return unregisterPushTokenRemote(userId);
}

/** Schedules customized collection/repayment reminders for unsettled peer loans & friend adjustments. */
export async function scheduleLoanReminders(loans: LoanAdjustment[], currSymbol: string = '₹'): Promise<void> {
  return scheduleLoanRemindersWithDeps(loans, currSymbol, buildNotificationRuntimeDeps());
}
