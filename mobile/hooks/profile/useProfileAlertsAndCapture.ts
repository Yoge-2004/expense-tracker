/**
 * @file useProfileAlertsAndCapture.ts
 * @description Manages notification reminder toggles, instant bank debit detection,
 * clipboard SMS ingestion, debit simulation, and Android notification listener navigation
 * for the Profile & Settings screen.
 */

import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Clipboard from 'expo-clipboard';
import {
  enableSmartReminders,
  disableSmartReminders,
  getSmartRemindersEnabled,
  getTransactionAlertsEnabled,
  setTransactionAlertsEnabled,
  getInstantDebitAlertsEnabled,
  setInstantDebitAlertsEnabled,
  scheduleDailyExpenseReminders,
  cancelDailyExpenseReminders,
  getDailyRemindersEnabled,
  detectAndAddExpenseFromMessage,
} from '../../services/notifications';

type ShowAlertFn = (
  title: string,
  message?: string,
  buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

interface UseProfileAlertsAndCaptureParams {
  userId: string | null;
  showAlert: ShowAlertFn;
}

/** Hook encapsulating reminder toggles and SMS/notification capture actions for ProfileScreen. */
export function useProfileAlertsAndCapture({ userId, showAlert }: UseProfileAlertsAndCaptureParams) {
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [smartRemindersEnabled, setSmartRemindersEnabled] = useState(true);
  const [transactionAlertsEnabled, setTransactionAlertsOn] = useState(true);
  const [instantDebitEnabled, setInstantDebitEnabled] = useState(true);
  const [showSmsTools, setShowSmsTools] = useState(false);
  const [showAlertSwitches, setShowAlertSwitches] = useState(false);

  useEffect(() => {
    void getDailyRemindersEnabled().then((enabled) => setRemindersEnabled(enabled)).catch(() => { });
    void getSmartRemindersEnabled().then((enabled) => setSmartRemindersEnabled(enabled)).catch(() => { });
    void getTransactionAlertsEnabled().then((enabled) => setTransactionAlertsOn(enabled)).catch(() => { });
    void getInstantDebitAlertsEnabled().then((enabled) => setInstantDebitEnabled(enabled)).catch(() => { });
  }, []);

  const handleToggleTransactionAlerts = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    const next = !transactionAlertsEnabled;
    await setTransactionAlertsEnabled(next);
    setTransactionAlertsOn(next);
    showAlert(
      next ? 'Confirmations On' : 'Confirmations Off',
      next
        ? 'You will get a notification each time you record a debit or a credit.'
        : 'You will no longer get a notification when you record a transaction.',
      undefined,
      next ? 'success' : 'info'
    );
  };

  const handleToggleSmartReminders = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    if (smartRemindersEnabled) {
      await disableSmartReminders();
      setSmartRemindersEnabled(false);
      showAlert(
        'Reminders Paused',
        'Bill, salary, weekly and monthly reminders have been turned off.',
        undefined,
        'info'
      );
    } else {
      const success = await enableSmartReminders();
      if (success) {
        setSmartRemindersEnabled(true);
        showAlert(
          'Reminders Active ⏰',
          'You will get a morning plan, bill and salary reminders, a Sunday-evening review, and month-start and month-end check-ins.',
          undefined,
          'success'
        );
      } else {
        showAlert(
          'Permission Needed',
          'Please allow notification permissions in your device settings to receive reminders.',
          undefined,
          'warning'
        );
      }
    }
  };

  const handleToggleInstantDebit = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    const next = !instantDebitEnabled;
    await setInstantDebitAlertsEnabled(next);
    setInstantDebitEnabled(next);
    showAlert(
      next ? 'Debit Detection Active' : 'Debit Detection Paused',
      next
        ? 'Bank debit SMS and transaction notifications will be automatically detected and added to your ledger.'
        : 'Automatic expense creation from debit alerts is paused.',
      undefined,
      next ? 'success' : 'info'
    );
  };

  const handleSimulateDebit = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
    const sampleSms =
      'Alert: Your A/c ending 4589 debited by INR 350.00 on 24-Sep-26 at Starbucks Coffee ref txn882910.';
    const result = await detectAndAddExpenseFromMessage(sampleSms, userId);
    if (result) {
      if (result.duplicate) {
        showAlert(
          'Duplicate Suppressed',
          `This debit (${result.currency} ${result.amount?.toFixed(2)} at ${result.merchant}) was already recorded recently and was suppressed to prevent duplicates.`,
          undefined,
          'info'
        );
      } else {
        showAlert(
          'Instant Debit Triggered',
          `Parsed & added expense to ledger: ${result.currency} ${result.amount?.toFixed(2)} at ${result.merchant}.`,
          undefined,
          'success'
        );
      }
    } else {
      showAlert(
        'Simulation Result',
        'Debit detection is currently disabled in your preferences, or message could not be parsed.',
        undefined,
        'info'
      );
    }
  };

  const handlePasteAndIngestSms = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    try {
      const hasStr = await Clipboard.hasStringAsync();
      if (!hasStr) {
        showAlert(
          'Clipboard Empty',
          'Please copy a bank transaction SMS from your SMS app first, then tap here to ingest.',
          undefined,
          'info'
        );
        return;
      }
      const text = await Clipboard.getStringAsync();
      if (!text || text.trim().length === 0) {
        showAlert(
          'Clipboard Empty',
          'Please copy a bank transaction SMS from your SMS app first, then tap here to ingest.',
          undefined,
          'info'
        );
        return;
      }
      const result = await detectAndAddExpenseFromMessage(text, userId);
      if (result) {
        if (result.duplicate) {
          showAlert(
            'Duplicate Suppressed',
            `This transaction (${result.currency} ${result.amount?.toFixed(2)} at ${result.merchant || 'merchant'}) was already recorded recently.`,
            undefined,
            'info'
          );
        } else {
          showAlert(
            'Expense Recorded!',
            `Successfully captured ${result.currency} ${result.amount?.toFixed(2)} at ${result.merchant || 'merchant'} to your expense ledger.`,
            undefined,
            'success'
          );
        }
      } else {
        showAlert(
          'No Debit Found',
          'The copied text did not contain a recognizable bank debit message or amount.',
          undefined,
          'warning'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error && err.message ? err.message : 'Could not access clipboard.';
      showAlert('Error Reading SMS', msg);
    }
  };

  const handleOpenNotificationAccess = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    if (Platform.OS === 'android') {
      try {
        await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.NOTIFICATION_LISTENER_SETTINGS);
      } catch {
        try {
          await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS, {
            data: 'package:com.yoge.expensetracker',
          });
        } catch {
          showAlert('Notification Settings', 'Open your device Settings -> Apps -> ExpenseTracker -> Notifications.', undefined, 'info');
        }
      }
    } else {
      showAlert('Notification Settings', 'Please manage ExpenseTracker notification permissions in iOS Settings.', undefined, 'info');
    }
  };

  const handleToggleReminders = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    if (remindersEnabled) {
      await cancelDailyExpenseReminders();
      setRemindersEnabled(false);
      showAlert(
        'Reminders Paused',
        'Daily 2x expense notifications have been turned off.',
        undefined,
        'info'
      );
    } else {
      const success = await scheduleDailyExpenseReminders();
      if (success) {
        setRemindersEnabled(true);
        showAlert(
          'Reminders Active ⏰',
          'You will receive reminders twice daily at 1:30 PM (lunch) and 8:30 PM (evening wrap-up) to log your expenses.',
          undefined,
          'success'
        );
      } else {
        showAlert(
          'Permission Needed',
          'Please allow notification permissions in your device settings to receive expense reminders.',
          undefined,
          'warning'
        );
      }
    }
  };

  return {
    handleOpenNotificationAccess,
    handlePasteAndIngestSms,
    handleSimulateDebit,
    handleToggleInstantDebit,
    handleToggleReminders,
    handleToggleSmartReminders,
    handleToggleTransactionAlerts,
    instantDebitEnabled,
    remindersEnabled,
    setShowAlertSwitches,
    setShowSmsTools,
    showAlertSwitches,
    showSmsTools,
    smartRemindersEnabled,
    transactionAlertsEnabled,
  };
}
