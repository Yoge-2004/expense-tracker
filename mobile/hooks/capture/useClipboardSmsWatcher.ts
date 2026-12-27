/** Optional clipboard financial-SMS watcher hook with explicit user consent guards. */
import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  getInstantDebitAlertsEnabled,
  parseFinancialMessage,
  detectAndAddExpenseFromMessage,
  detectAndAddCreditFromMessage,
  formatNotificationAmount,
} from '../../services/notifications/alerts/notifications';
import { shouldAutoScanClipboardOnActive } from '../../utils/clipboardGuard';

interface ClipboardWatcherParams {
  enabled: boolean;
  userId: string | null;
  showAlert: (
    title: string,
    message: string,
    buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
    type?: 'info' | 'success' | 'error' | 'warning' | 'destructive'
  ) => void;
  onReviewDebit: (params: { amount: string; description: string; merchant: string }) => void;
}

export function useClipboardSmsWatcher({
  enabled,
  userId,
  showAlert,
  onReviewDebit,
}: ClipboardWatcherParams): void {
  const lastProcessedClipRef = useRef<string>('');

  useEffect(() => {
    if (!enabled || !userId) return;
    if (!shouldAutoScanClipboardOnActive(Platform.OS)) return;

    const checkClipboardForSms = async () => {
      try {
        const alertsEnabled = await getInstantDebitAlertsEnabled();
        if (!alertsEnabled) return;

        const hasString = await Clipboard.hasStringAsync();
        if (!hasString) return;

        const text = await Clipboard.getStringAsync();
        if (!text || text.length < 12 || text.length > 600) return;
        if (text === lastProcessedClipRef.current) return;
        lastProcessedClipRef.current = text;

        const parsed = parseFinancialMessage(text);
        if (parsed.isFinancial && parsed.amount != null && parsed.amount > 0) {
          const amountVal = parsed.amount;
          const formattedAmt = formatNotificationAmount(amountVal, parsed.currency, 2);

          if (parsed.direction === 'DEBIT') {
            const merchantStr = parsed.merchant ? ` at ${parsed.merchant}` : '';
            const accStr = parsed.accountTail ? ` (A/c xx${parsed.accountTail})` : '';
            showAlert(
              'Bank SMS Detected',
              `Found bank debit of ${formattedAmt}${merchantStr}${accStr}.\n\nWould you like to record this to your expense ledger?`,
              [
                { text: 'Dismiss', style: 'cancel' },
                {
                  text: 'Edit / Review',
                  onPress: () =>
                    onReviewDebit({
                      amount: String(amountVal),
                      description: parsed.merchant || 'Bank Debit',
                      merchant: parsed.merchant || '',
                    }),
                },
                {
                  text: 'Record Now',
                  onPress: async () => {
                    await detectAndAddExpenseFromMessage(text, userId);
                    showAlert('Recorded!', `Added ${formattedAmt} to your expenses.`, undefined, 'success');
                  },
                },
              ],
              'info'
            );
          } else if (parsed.direction === 'CREDIT') {
            const srcStr = parsed.merchant ? ` from ${parsed.merchant}` : '';
            showAlert(
              'Bank Credit Detected',
              `Found bank credit of ${formattedAmt}${srcStr}.\n\nWould you like to record this to your incomes?`,
              [
                { text: 'Dismiss', style: 'cancel' },
                {
                  text: 'Record Now',
                  onPress: async () => {
                    await detectAndAddCreditFromMessage(text, userId);
                    showAlert('Recorded!', `Added ${formattedAmt} to your incomes.`, undefined, 'success');
                  },
                },
              ],
              'info'
            );
          }
        }
      } catch (err) {
        console.debug('[AppLayout] Clipboard check error:', err);
      }
    };

    const timer = setTimeout(checkClipboardForSms, 800);
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        void checkClipboardForSms();
      }
    });

    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [enabled, userId, showAlert, onReviewDebit]);
}
