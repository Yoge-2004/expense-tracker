/**
 * @file useProfileController.ts
 * @description State, effects, and action handlers for the Profile & Settings screen.
 * Encapsulates profile mutations, avatar uploads, PIN vault management, notification
 * capture toggles, update checks, account deletion, and desktop keyboard shortcuts
 * so `profile.tsx` remains a focused presentation component (SRP).
 */

import React, { useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Clipboard from 'expo-clipboard';
import { useAuth } from '../context/AuthContext';
import { useUpdate } from '../context/UpdateContext';
import { useAlert } from '../context/AlertContext';
import { useWindowSizeClass } from './useWindowSizeClass';
import { useKeyboardShortcuts, useCursorPreference } from './useDesktopInteractions';
import { apiRequest, ApiError, checkServerHealth } from '../services/api';
import { WORLD_CURRENCIES } from '../services/currency';
import { Colors } from '../constants/theme';
import { clearSavedPin, savedPinEmail, savePinForFingerprint } from '../utils/pinVault';
import { PinChangeCredential } from '../components/profile/SecurityPinModal';
import { checkForAppUpdate, AppReleaseInfo, DISPLAY_VERSION } from '../services/appUpdate';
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
} from '../services/notifications';

/** Controller hook managing ProfileScreen state, side effects, and action handlers. */
export function useProfileController() {
  const {
    userId,
    userName,
    theme,
    toggleTheme,
    currency,
    updateCurrency,
    logout,
    updateUserName,
    isBiometricsAvailable,
    isBiometricEnabled,
    toggleBiometrics,
    profilePicture,
    updateUserProfile,
    refreshUserProfile,
    themeColors,
  } = useAuth();
  const {
    canInstallPackages,
    autoUpdateConfig,
    setAutoUpdateEnabled,
    openUnknownAppsSettings,
  } = useUpdate();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();
  const isLight = theme === 'light';
  const c = themeColors || Colors[theme];

  const {
    contentPadding,
    isAtLeastMedium: isLargeScreen,
    isAtLeastExpanded,
    isAtLeastLarge,
  } = useWindowSizeClass();

  const [nickname, setNickname] = useState(userName || '');
  const [isEditing, setIsEditing] = useState(false);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showThemeStudioModal, setShowThemeStudioModal] = useState(false);
  const [showCursorModal, setShowCursorModal] = useState(false);
  const { cursorOption } = useCursorPreference();
  const [remindersEnabled, setRemindersEnabled] = useState(true);

  // Profile Avatar Modal State
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);

  const [updateInfo, setUpdateInfo] = useState<AppReleaseInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [retryingProfile, setRetryingProfile] = useState(false);

  const handleRetryProfile = async () => {
    setRetryingProfile(true);
    try {
      const healthy = await checkServerHealth();
      setIsOffline(!healthy);
      if (healthy) {
        void checkForAppUpdate().then((info) => setUpdateInfo(info)).catch(() => { });
      }
    } finally {
      setRetryingProfile(false);
    }
  };

  React.useEffect(() => {
    let active = true;
    checkServerHealth()
      .then((healthy) => {
        if (active) setIsOffline(!healthy);
      })
      .catch(() => {
        if (active) setIsOffline(true);
      });
    checkForAppUpdate()
      .then((info) => {
        if (active) setUpdateInfo(info);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  const handleCheckUpdate = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    setCheckingUpdate(true);
    try {
      const info = await checkForAppUpdate();
      setUpdateInfo(info);
      if (info.hasUpdate) {
        showAlert(
          'Update Available',
          'A new version (' + info.latestVersion + ') is available.',
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Update Now',
              onPress: () => {
                setShowAboutModal(true);
              },
            },
          ],
          'info'
        );
      } else {
        showAlert(
          'Up to Date',
          'ExpenseTracker is on the latest release (' + DISPLAY_VERSION + ').',
          undefined,
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Unable to check for updates right now.';
      showAlert('Update Check Failed', msg, undefined, 'error');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const [smartRemindersEnabled, setSmartRemindersEnabled] = useState(true);
  const [transactionAlertsEnabled, setTransactionAlertsOn] = useState(true);
  const [instantDebitEnabled, setInstantDebitEnabled] = useState(true);
  const [showSmsTools, setShowSmsTools] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'all' | 'appearance' | 'capture' | 'security' | 'app'>('all');
  const [showAlertSwitches, setShowAlertSwitches] = useState(false);

  React.useEffect(() => {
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

  // Security PIN setup state
  const [showPinModal, setShowPinModal] = useState(false);
  const [hasSecurityPin, setHasSecurityPin] = useState(false);
  const [accountEmail, setAccountEmail] = useState('');
  /** A fingerprint-protected copy of the PIN is saved on this phone for this account. */
  const [fingerprintResetEnabled, setFingerprintResetEnabled] = useState(false);
  /** Set when the switch was turned on: the next PIN save also stores it behind the fingerprint. */
  const [enableFingerprintOnSave, setEnableFingerprintOnSave] = useState(false);

  const [prevPinUserId, setPrevPinUserId] = useState(userId);
  if (prevPinUserId !== userId) {
    setPrevPinUserId(userId);
    setHasSecurityPin(false);
    setAccountEmail('');
    setFingerprintResetEnabled(false);
  }

  React.useEffect(() => {
    let active = true;
    if (!userId) {
      return () => {
        active = false;
      };
    }
    apiRequest<{ hasSecurityPin?: boolean; email?: string }>(`/users/${userId}`)
      .then((u) => {
        if (!active || !u) return;
        setHasSecurityPin(Boolean(u.hasSecurityPin));
        if (u.email) {
          setAccountEmail(u.email);
          void savedPinEmail()
            .then((saved) => {
              if (active) {
                setFingerprintResetEnabled(!!saved && saved === String(u.email).trim().toLowerCase());
              }
            })
            .catch(() => { });
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [userId]);

  const closePinModal = () => {
    setShowPinModal(false);
    setEnableFingerprintOnSave(false);
  };

  const handleSavePin = async (pin: string, current?: PinChangeCredential) => {
    try {
      await apiRequest(`/users/${userId}/security-pin`, {
        method: 'PUT',
        body: JSON.stringify({ pin, ...current }),
      });
      setHasSecurityPin(true);
      setShowPinModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });

      let fingerprintNote = '';
      if ((fingerprintResetEnabled || enableFingerprintOnSave) && accountEmail) {
        const stored = await savePinForFingerprint(accountEmail, pin);
        setFingerprintResetEnabled(stored);
        fingerprintNote = stored
          ? ' Your fingerprint can now fill it in when you reset your password.'
          : ' Your fingerprint could not be linked on this device.';
      }
      setEnableFingerprintOnSave(false);
      showAlert(
        'Security PIN Saved',
        `Your 6-digit recovery PIN has been configured successfully.${fingerprintNote}`,
        undefined,
        'success'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not save Security PIN.';
      showAlert('Save Failed', msg, undefined, 'error');
      throw e;
    }
  };

  // Avatar Management
  const handleOpenAvatarModal = () => {
    setShowAvatarModal(true);
  };

  const handlePickLocalAvatar = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["image/*"],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }
      const asset = res.assets[0];
      if (asset.size && asset.size > 5 * 1024 * 1024) {
        showAlert("File Too Large", "Please select an image smaller than 5MB.", undefined, "warning");
        return;
      }
      setIsSavingAvatar(true);
      const formData = new FormData();
      const webFile = asset.file;
      if (Platform.OS === "web" && webFile) {
        formData.append("file", webFile);
      } else {
        const filePayload = {
          uri: asset.uri,
          name: asset.name || "avatar.jpg",
          type: asset.mimeType || "image/jpeg",
        };
        formData.append("file", filePayload as unknown as Blob);
      }
      await apiRequest<{ profilePictureUrl: string; message: string }>(
        `/users/${userId}/avatar`,
        {
          method: "POST",
          body: formData,
        }
      );
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      showAlert(
        "Profile Picture Updated",
        "Your profile picture has been updated from your device and synced.",
        undefined,
        "success"
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "Could not upload photo from device.";
      showAlert("Upload Failed", msg, undefined, "error");
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleSaveAvatar = async (cleanUrl: string) => {
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      showAlert(
        "Invalid URL",
        "Please enter a valid web image URL (starting with https://).",
        undefined,
        "warning"
      );
      return;
    }
    if (cleanUrl.length > 512) {
      showAlert("URL Too Long", "Profile image URL cannot exceed 512 characters.", undefined, "warning");
      return;
    }
    setIsSavingAvatar(true);
    try {
      await updateUserProfile({ profilePictureUrl: cleanUrl });
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      showAlert(
        "Profile Picture Updated",
        cleanUrl
          ? "Your new profile picture has been synced and applied."
          : "Profile picture has been reset to default monogram.",
        undefined,
        "success"
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "Could not save profile picture.";
      showAlert("Update Failed", msg, undefined, "error");
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleClearAvatar = async () => {
    setIsSavingAvatar(true);
    try {
      if (userId) {
        try {
          await apiRequest(`/users/${userId}/avatar`, { method: "DELETE" });
        } catch {
          await updateUserProfile({ profilePictureUrl: "" });
        }
      } else {
        await updateUserProfile({ profilePictureUrl: "" });
      }
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      showAlert(
        "Avatar Removed",
        "Your profile picture has been reset to the default monogram.",
        undefined,
        "info"
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : "Could not reset avatar.";
      showAlert("Reset Failed", msg, undefined, "error");
    } finally {
      setIsSavingAvatar(false);
    }
  };

  // Delete account typed confirmation state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const currItem = WORLD_CURRENCIES.find((item) => item.code === currency);

  /**
   * Updates user display name with validation.
   */
  const handleSaveNickname = async () => {
    const cleanName = nickname.trim();
    if (cleanName === (userName || '').trim()) {
      setIsEditing(false);
      return;
    }
    if (!cleanName) {
      showAlert('Invalid Name', 'Display name cannot be empty.', undefined, 'warning');
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 50) {
      showAlert('Invalid Name', 'Display name must be between 2 and 50 characters.', undefined, 'warning');
      return;
    }
    try {
      await updateUserName(cleanName);
      setIsEditing(false);
      showAlert('Profile Updated', `Your display name has been saved as "${cleanName}".`, undefined, 'success');
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Could not save profile name.';
      showAlert('Update Failed', msg, undefined, 'error');
    }
  };

  /**
   * Executes permanent account deletion once confirmation text matches "DELETE".
   */
  const handleCancelEditNickname = () => {
    setNickname(userName || '');
    setIsEditing(false);
  };

  const handleExecuteDeleteAccount = async (password: string) => {
    setIsDeletingAccount(true);
    try {
      await apiRequest(`/users/${userId}`, {
        method: 'DELETE',
        body: JSON.stringify({ password }),
        skipAuthRedirect: true,
      });
      setShowDeleteModal(false);
      await logout();
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Could not delete account.';
      showAlert('Deletion Error', msg, undefined, 'error');
    } finally {
      setIsDeletingAccount(false);
    }
  };


  const isScreenFocused = useIsFocused();
  const profileShortcuts = useMemo(
    () => [
      { key: '1', handler: () => setSettingsTab('all') },
      { key: '2', handler: () => setSettingsTab('appearance') },
      { key: '3', handler: () => setSettingsTab('capture') },
      { key: '4', handler: () => setSettingsTab('security') },
      { key: '5', handler: () => setSettingsTab('app') },
      { key: 'p', alt: true, handler: () => setShowCursorModal(true) },
    ],
    []
  );

  useKeyboardShortcuts(profileShortcuts, isScreenFocused);


  return {
    autoUpdateConfig,
    c,
    canInstallPackages,
    checkingUpdate,
    closePinModal,
    contentPadding,
    currItem,
    currency,
    cursorOption,
    fingerprintResetEnabled,
    handleCancelEditNickname,
    handleCheckUpdate,
    handleClearAvatar,
    handleExecuteDeleteAccount,
    handleOpenAvatarModal,
    handleOpenNotificationAccess,
    handlePasteAndIngestSms,
    handlePickLocalAvatar,
    handleRetryProfile,
    handleSaveAvatar,
    handleSaveNickname,
    handleSavePin,
    handleSimulateDebit,
    handleToggleInstantDebit,
    handleToggleReminders,
    handleToggleSmartReminders,
    handleToggleTransactionAlerts,
    hasSecurityPin,
    insets,
    instantDebitEnabled,
    isAtLeastExpanded,
    isAtLeastLarge,
    isBiometricEnabled,
    isBiometricsAvailable,
    isDeletingAccount,
    isEditing,
    isLargeScreen,
    isLight,
    isOffline,
    isSavingAvatar,
    logout,
    nickname,
    openUnknownAppsSettings,
    profilePicture,
    remindersEnabled,
    retryingProfile,
    setAutoUpdateEnabled,
    setEnableFingerprintOnSave,
    setFingerprintResetEnabled,
    setIsEditing,
    setNickname,
    setSettingsTab,
    setShowAboutModal,
    setShowAlertSwitches,
    setShowAvatarModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowDeleteModal,
    setShowHelpModal,
    setShowPinModal,
    setShowReportModal,
    setShowSmsTools,
    setShowThemeStudioModal,
    settingsTab,
    showAboutModal,
    showAlert,
    showAlertSwitches,
    showAvatarModal,
    showCategoryModal,
    showCurrencyModal,
    showCursorModal,
    showDeleteModal,
    showHelpModal,
    showPinModal,
    showReportModal,
    showSmsTools,
    showThemeStudioModal,
    smartRemindersEnabled,
    toggleBiometrics,
    toggleTheme,
    transactionAlertsEnabled,
    updateCurrency,
    updateInfo,
    userName,
  };
}
