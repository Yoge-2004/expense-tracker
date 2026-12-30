/**
 * @file profileCaptureActions.ts
 * @description Debit simulation, clipboard SMS ingestion, and Android notification-access intent helpers
 * extracted from useProfileAlertsAndCapture.ts (SRP).
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Clipboard from 'expo-clipboard';
import { detectAndAddExpenseFromMessage } from '../../services/notifications/alerts/notifications';

export type ProfileAlertFn = (
  title: string,
  message?: string,
  buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

/** Reads a copied bank SMS from the clipboard and ingests it as an expense if parseable. */
export async function pasteAndIngestSmsFromClipboard(
  userId: string | null,
  showAlert: ProfileAlertFn
): Promise<void> {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
}

/** Opens OS notification-listener settings on Android or guides iOS users to Settings. */
export async function openOsNotificationAccess(showAlert: ProfileAlertFn): Promise<void> {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
}
