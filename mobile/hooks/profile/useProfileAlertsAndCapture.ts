/**
 * @file useProfileAlertsAndCapture.ts
 * @description Manages notification reminder toggles and delegates debit simulation,
 * clipboard SMS ingestion, and notification listener navigation to profileCaptureActions.
 */

import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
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
} from '../../services/notifications/alerts/notifications';
import {
  type ProfileAlertFn,
  openOsNotificationAccess,
  pasteAndIngestSmsFromClipboard,
  simulateSampleDebit,
} from './profileCaptureActions';

interface UseProfileAlertsAndCaptureParams {
  userId: string | null;
  showAlert: ProfileAlertFn;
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
    void getDailyRemindersEnabled().then((enabled) => setRemindersEnabled(enabled)).catch(() => {});
    void getSmartRemindersEnabled().then((enabled) => setSmartRemindersEnabled(enabled)).catch(() => {});
    void getTransactionAlertsEnabled().then((enabled) => setTransactionAlertsOn(enabled)).catch(() => {});
    void getInstantDebitAlertsEnabled().then((enabled) => setInstantDebitEnabled(enabled)).catch(() => {});
  }, []);

  const handleToggleTransactionAlerts = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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

  const handleSimulateDebit = () => simulateSampleDebit(userId, showAlert);
  const handlePasteAndIngestSms = () => pasteAndIngestSmsFromClipboard(userId, showAlert);
  const handleOpenNotificationAccess = () => openOsNotificationAccess(showAlert);

  const handleToggleReminders = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
