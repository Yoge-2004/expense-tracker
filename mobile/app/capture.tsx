/**
 * @file capture.tsx
 * @description Deep-link handler for `expensetracker://capture?...` (e.g. Apple Shortcuts Transaction
 * or Bank SMS Automations on iOS, or external quick-log intents).
 */

import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, DeviceEventEmitter, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../context/auth/AuthContext';
import { useAlert } from '../context/alert/AlertContext';
import { Colors } from '../constants/theme';
import { processIncomingFinancialMessage } from '../services/notifications/alerts/notifications';
import { CAPTURED_TRANSACTIONS_EVENT } from '../services/notifications/capture/notificationCapture';
import { buildCaptureMessageFromParams, DeepLinkCaptureParams } from '../utils/ledger/captureQueue';

/** Deep-link handler screen that opens captured bank/SMS transactions for review and confirmation. */
export default function CaptureDeepLinkScreen() {
  const params = useLocalSearchParams() as unknown as DeepLinkCaptureParams;
  const router = useRouter();
  const { token, userId, isLoading, theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const handledRef = useRef(false);
  const c = themeColors || Colors[theme];

  useEffect(() => {
    if (isLoading || handledRef.current) return;
    if (!token || !userId) {
      handledRef.current = true;
      router.replace('/login');
      return;
    }

    handledRef.current = true;
    const payload = buildCaptureMessageFromParams(params);
    if (!payload) {
      router.replace('/(tabs)');
      return;
    }

    void (async () => {
      try {
        const res = await processIncomingFinancialMessage(payload.text, userId);
        if (res && (res.addedToExpense || res.addedToIncome)) {
          DeviceEventEmitter.emit(CAPTURED_TRANSACTIONS_EVENT, { count: 1 });
          showAlert(
            res.addedToIncome ? 'Credit Recorded' : 'Expense Recorded',
            `Logged ${payload.merchant ? `${payload.merchant} · ` : ''}${res.amount ?? payload.amount ?? ''}`.trim(),
            undefined,
            'success'
          );
          router.replace('/(tabs)');
          return;
        }
        if (res?.duplicate) {
          router.replace('/(tabs)');
          return;
        }
        if (payload.amount) {
          router.replace({
            pathname: '/(tabs)/add-expense',
            params: {
              amount: String(payload.amount),
              description: payload.merchant || 'Card Transaction',
              merchant: payload.merchant || '',
            },
          });
          return;
        }
      } catch {
        // Fallback to manual add or dashboard if offline
      }
      router.replace('/(tabs)');
    })();
  }, [isLoading, token, userId, params, router, showAlert]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg }}>
      <ActivityIndicator size="large" color={c.primary} />
    </View>
  );
}
