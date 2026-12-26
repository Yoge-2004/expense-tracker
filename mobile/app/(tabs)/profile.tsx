/**
 * @file profile.tsx
 * @description Settings, preferences, and account management screen.
 * Handles:
 * - Nickname and profile avatar customization.
 * - Global ledger currency selection (65+ world currencies).
 * - Theme switching (light / dark).
 * - Custom category manager modal.
 * - Monthly Financial Summary Modal (Month & Year picker, HTML View/Share, SMTP email).
 * - Safe permanent account deletion requiring explicit "DELETE" typed confirmation.
 * - In-app modern custom alert dialogs.
 */

import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Image,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../components/ThemedText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import { useIsFocused } from '@react-navigation/native';
import { useKeyboardShortcuts } from '../../hooks/useDesktopInteractions';
import { useCursorPreference } from '../../hooks/useDesktopInteractions';
import { CursorStyleModal } from '../../components/profile/CursorStyleModal';
import { useAlert } from '../../context/AlertContext';
import { apiRequest, ApiError, checkServerHealth, resolveAvatarUrl } from '../../services/api';
import { OfflineBanner } from '../../components/OfflineBanner';
import { WORLD_CURRENCIES } from '../../services/currency';
import { Colors, ensureColorContrast, radius } from '../../constants/theme';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Clipboard from 'expo-clipboard';
import { clearSavedPin, savedPinEmail, savePinForFingerprint } from '../../utils/pinVault';

import { AmbientAura } from '../../components/AmbientAura';
import { StaggeredView } from '../../components/StaggeredView';
import { ManageCategoriesModal } from '../../components/ManageCategoriesModal';
import { ThemedScrollView } from '../../components/ThemedScrollbar';
import { MonthlyReportModal } from '../../components/MonthlyReportModal';
import { HelpGuideModal } from '../../components/HelpGuideModal';
import { AboutModal } from '../../components/AboutModal';
import { ThemeStudioModal } from '../../components/ThemeStudioModal';
import { CurrencySelectorModal } from '../../components/profile/CurrencySelectorModal';
import { SecurityPinModal, PinChangeCredential } from '../../components/profile/SecurityPinModal';
import { AvatarEditModal } from '../../components/profile/AvatarEditModal';
import { DeleteAccountModal } from '../../components/profile/DeleteAccountModal';
import { NotificationCaptureCard } from '../../components/profile/NotificationCaptureCard';
import { AnimatedUnderlineTabs, AnimatedTabPanel } from '../../components/AnimatedUnderlineTabs';
import { SettingsRow, SettingsToggleRow } from '../../components/settings/SettingsRow';
import { SettingsSection } from '../../components/settings/SettingsSection';
import { checkForAppUpdate, AppReleaseInfo, DISPLAY_VERSION } from '../../services/appUpdate';
import { useUpdate } from '../../context/UpdateContext';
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

export default function ProfileScreen() {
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

  return (
    <View style={[styles.screenWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />

      <ThemedScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 10, 48),
            maxWidth: isAtLeastLarge ? 1240 : isAtLeastExpanded ? 1040 : isLargeScreen ? 720 : undefined,
            alignSelf: isLargeScreen ? 'center' : undefined,
            width: isLargeScreen ? '100%' : undefined,
            paddingLeft: Math.max(contentPadding, insets.left),
            paddingRight: Math.max(contentPadding, insets.right),
            paddingBottom: Math.max(insets.bottom + 20, 36),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Offline Banner */}
        {isOffline && (
          <View style={{ marginBottom: 16 }}>
            <OfflineBanner
              message="Server is offline · profile changes will sync when connected"
              onRetry={handleRetryProfile}
              retrying={retryingProfile}
            />
          </View>
        )}

        {/* Header */}
        <View style={styles.header}>
          <Text display style={[styles.pageTitle, { color: c.text }]}>Profile</Text>
          <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
            Appearance, alerts, currency, and security
          </Text>
        </View>

        {/* User Card (tonal M3 surface) */}
        <StaggeredView delay={80} direction="up">
          <View style={[styles.userCard, { backgroundColor: c.cardTotalBg }]}>
            <View style={styles.userCardTop}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleOpenAvatarModal}
                style={styles.avatarWrapper}
                accessibilityRole="button"
                accessibilityLabel="Update profile picture"
              >
                <View style={[styles.bigAvatar, { backgroundColor: c.primary }]}>
                  {profilePicture ? (
                    <Image source={{ uri: resolveAvatarUrl(profilePicture) || undefined }} style={styles.bigAvatarImg} />
                  ) : (
                    <Text style={[styles.avatarLetter, { color: c.onPrimary }]}>{(userName || 'U').charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <View style={[styles.avatarEditBadge, { backgroundColor: c.card }]}>
                  <Ionicons name="camera" size={12} color={ensureColorContrast(c.primary, c.card, 4.5)} />
                </View>
              </TouchableOpacity>
              <View style={styles.userMeta}>
                {isEditing ? (
                  <View style={styles.editRow}>
                    <TextInput
                      style={[
                        styles.editInput,
                        { backgroundColor: c.card, color: c.text },
                      ]}
                      value={nickname}
                      onChangeText={setNickname}
                      maxLength={50}
                      autoFocus
                    />
                    <TouchableOpacity
                      onPress={handleSaveNickname}
                      style={[styles.saveNickBtn, { backgroundColor: c.primary }]}
                      accessibilityLabel="Save display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="checkmark" size={16} color={c.onPrimary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleCancelEditNickname}
                      style={[styles.cancelNickBtn, { backgroundColor: c.card }]}
                      accessibilityLabel="Cancel editing display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="close" size={16} color={c.textMuted} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.nameRow}>
                    <Text display style={[styles.userNameText, { color: c.text }]}>{userName || 'User'}</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setNickname(userName || '');
                        setIsEditing(true);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Edit display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="pencil-outline" size={16} color={c.textMuted} />
                    </TouchableOpacity>
                  </View>
                )}
                <View style={styles.profileSummaryRow}>
                  <Text
                    style={[
                      styles.memberBadgeText,
                      { color: ensureColorContrast(c.primary, c.cardTotalBg, 4.5) },
                    ]}
                    numberOfLines={1}
                  >
                    {isLight ? 'Light' : 'Dark'} · {currItem?.code || currency} · {hasSecurityPin ? 'PIN active' : 'No PIN'}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </StaggeredView>

        {/* Quick Settings Filter (animated hairline underline tabs) */}
        <AnimatedUnderlineTabs
          tabs={[
            { key: 'all', label: 'All' },
            { key: 'appearance', label: 'Style' },
            { key: 'capture', label: 'Alerts' },
            { key: 'security', label: 'Security' },
            { key: 'app', label: 'App' },
          ]}
          activeKey={settingsTab}
          onChange={setSettingsTab}
          colors={c}
          style={{ marginBottom: 20 }}
        />

        <AnimatedTabPanel
          tabKey={settingsTab}
          tabIndex={['all', 'appearance', 'capture', 'security', 'app'].indexOf(settingsTab)}
        >

        {isAtLeastExpanded && settingsTab === 'all' ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 20 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
{/* 1. Appearance & ledger */}
        {(settingsTab === 'all' || settingsTab === 'appearance') && (
          <StaggeredView key={`appearance-${settingsTab}`} delay={0} duration={240} direction="up">
            <SettingsSection colors={c} title="Appearance & ledger">
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon={isLight ? 'sunny-outline' : 'moon-outline'}
                iconTone="muted"
                title="Dark mode"
                subtitle={isLight ? 'Light paper surface' : 'Dark obsidian surface'}
                value={!isLight}
                onValueChange={() => { void toggleTheme(); }}
              />
              <SettingsRow
                colors={c}
                icon="color-palette-outline"
                iconTone="primary"
                title="Appearance studio"
                subtitle="Fonts, wallpapers, and custom colors"
                showChevron
                onPress={() => setShowThemeStudioModal(true)}
                accessibilityLabel="Open Appearance studio"
              />
              <SettingsRow
                colors={c}
                icon="navigate-outline"
                iconTone="muted"
                title="Pointer & tooltips"
                subtitle="Custom cursor design and touch long-press hints"
                value={cursorOption.shortLabel}
                showChevron
                onPress={() => setShowCursorModal(true)}
                accessibilityLabel="Customize pointer cursor and tooltips"
              />
              <SettingsRow
                colors={c}
                leading={<Text style={[styles.menuCurrencySymbol, { color: c.text }]}>{currItem?.symbol || '₹'}</Text>}
                title="Currency"
                subtitle={currItem?.name || currency}
                value={currItem ? `${currItem.symbol} ${currItem.code}` : currency}
                showChevron
                onPress={() => setShowCurrencyModal(true)}
                accessibilityLabel="Select primary currency"
              />
              <SettingsRow
                colors={c}
                icon="pricetags-outline"
                title="Categories"
                subtitle="Create, rename, or remove categories"
                showChevron
                onPress={() => setShowCategoryModal(true)}
                accessibilityLabel="Manage categories"
              />
              <SettingsRow
                colors={c}
                icon="document-text-outline"
                title="Monthly report"
                subtitle="Export, share, or email summaries"
                showChevron
                isLast
                onPress={() => setShowReportModal(true)}
                accessibilityLabel="Open monthly financial report"
              />
            </SettingsSection>
          </StaggeredView>
        )}

        {/* 3. App & updates */}
        {(settingsTab === 'all' || settingsTab === 'app') && (
          <StaggeredView key={`app-${settingsTab}`} delay={settingsTab === 'all' ? 80 : 0} duration={240} direction="up">
            <SettingsSection colors={c} title="App & updates">
              <SettingsRow
                colors={c}
                icon="book-outline"
                title="User guide & help"
                subtitle="Features, logging tips, and shortcuts"
                showChevron
                onPress={() => setShowHelpModal(true)}
              />
              <SettingsRow
                colors={c}
                icon="cloud-download-outline"
                iconTone="primary"
                title="Check for updates"
                subtitle={
                  checkingUpdate
                    ? 'Checking latest release...'
                    : updateInfo?.hasUpdate
                      ? `New release available (${updateInfo.latestVersion})`
                      : `${DISPLAY_VERSION} · Up to date`
                }
                showChevron={!checkingUpdate && !updateInfo?.hasUpdate}
                trailing={
                  checkingUpdate ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : updateInfo?.hasUpdate ? (
                    <View style={[styles.updateBadge, { backgroundColor: c.primary }]}>
                      <Text style={[styles.updateBadgeText, { color: c.onPrimary }]}>Update</Text>
                    </View>
                  ) : undefined
                }
                onPress={handleCheckUpdate}
              />
              {Platform.OS === 'android' && (
                <>
                  <SettingsToggleRow
                    colors={c}
                    isLight={isLight}
                    icon="sync-outline"
                    iconTone="muted"
                    title="Auto-update"
                    subtitle={
                      autoUpdateConfig.enabled
                        ? 'Checks and prepares updates in the background'
                        : 'Manual update checks only'
                    }
                    value={autoUpdateConfig.enabled}
                    onValueChange={(val) => { void setAutoUpdateEnabled(val); }}
                  />
                  <SettingsRow
                    colors={c}
                    icon={canInstallPackages ? 'shield-checkmark-outline' : 'lock-open-outline'}
                    iconTone={canInstallPackages ? 'success' : 'warning'}
                    title="Install unknown apps"
                    subtitle={
                      canInstallPackages
                        ? 'Allowed · Ready for direct updates'
                        : 'Action needed · Allow installs from this app'
                    }
                    showChevron
                    onPress={() => { void openUnknownAppsSettings(); }}
                  />
                </>
              )}
              <SettingsRow
                colors={c}
                icon="information-circle-outline"
                title="About ExpenseTracker"
                subtitle={`Version ${DISPLAY_VERSION}`}
                showChevron
                isLast
                onPress={() => setShowAboutModal(true)}
              />
            </SettingsSection>
          </StaggeredView>
        )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
        {/* 2. Auto-capture & alerts */}
        {(settingsTab === 'all' || settingsTab === 'capture') && (() => {
          const alertsExpanded = settingsTab === 'capture' || showAlertSwitches;
          const smsExpanded = settingsTab === 'capture' || showSmsTools;

          const reminderRows = (
            <>
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="notifications-outline"
                title="Daily reminders"
                subtitle="Twice-daily check-ins (1:30 PM & 8:30 PM)"
                value={remindersEnabled}
                onValueChange={handleToggleReminders}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="sparkles-outline"
                title="Smart insights & schedule"
                subtitle="Morning plan, bills, weekend & monthly reviews"
                value={smartRemindersEnabled}
                onValueChange={handleToggleSmartReminders}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="checkmark-done-circle-outline"
                title="Transaction confirmations"
                subtitle="In-app notice after recording debits or credits"
                value={transactionAlertsEnabled}
                onValueChange={handleToggleTransactionAlerts}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="flash-outline"
                title="Instant bank debit detection"
                subtitle="Auto-capture expenses from SMS alerts"
                value={instantDebitEnabled}
                onValueChange={handleToggleInstantDebit}
                isLast={settingsTab === 'capture'}
              />
            </>
          );

          const smsToolRows = (
            <>
              <SettingsRow
                colors={c}
                icon="play-outline"
                iconTone="primary"
                title="Test debit simulation"
                subtitle="Simulate receiving a bank debit SMS"
                showChevron
                onPress={handleSimulateDebit}
              />
              <SettingsRow
                colors={c}
                icon="clipboard-outline"
                iconTone="primary"
                title="Ingest copied bank SMS"
                subtitle="Parse SMS text currently on clipboard"
                showChevron
                onPress={handlePasteAndIngestSms}
              />
              <SettingsRow
                colors={c}
                icon="options-outline"
                title="System notification settings"
                subtitle="Manage notification listener access"
                showChevron
                isLast
                onPress={handleOpenNotificationAccess}
              />
            </>
          );

          return (
            <StaggeredView key={`capture-${settingsTab}`} delay={settingsTab === 'all' ? 40 : 0} duration={240} direction="up">
              <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
                {settingsTab === 'capture' ? 'Reminders & notifications' : 'Auto-capture & alerts'}
              </Text>
              <NotificationCaptureCard colors={c} />
              <SettingsSection colors={c}>
                {settingsTab !== 'capture' && (
                  <SettingsRow
                    colors={c}
                    icon="notifications-outline"
                    iconTone="primary"
                    title="Reminders & alert toggles"
                    subtitle={alertsExpanded ? 'Hide daily check-ins, insights & debit alerts' : 'Daily check-ins, smart schedule & confirmations'}
                    showChevron
                    chevronIcon={alertsExpanded ? 'chevron-up' : 'chevron-down'}
                    accessibilityExpanded={alertsExpanded}
                    onPress={() => setShowAlertSwitches((prev) => !prev)}
                  />
                )}
                {alertsExpanded && reminderRows}
                {settingsTab !== 'capture' && (
                  <SettingsRow
                    colors={c}
                    icon="construct-outline"
                    iconTone="primary"
                    title="SMS tools & diagnostics"
                    subtitle={smsExpanded ? 'Hide clipboard ingest, test alert & system settings' : 'Clipboard ingest, test alert & system settings'}
                    showChevron
                    chevronIcon={smsExpanded ? 'chevron-up' : 'chevron-down'}
                    isLast={!smsExpanded}
                    accessibilityExpanded={smsExpanded}
                    onPress={() => setShowSmsTools((prev) => !prev)}
                  />
                )}
                {settingsTab !== 'capture' && smsExpanded && smsToolRows}
              </SettingsSection>

              {settingsTab === 'capture' && (
                <>
                  <SettingsSection colors={c} title="SMS tools & diagnostics">
                    {smsToolRows}
                  </SettingsSection>
                  <View style={[styles.infoCallout, { backgroundColor: c.cardTotalBg }]}>
                    <Text style={[styles.infoCalloutText, { color: c.text }]}>
                      <Text style={{ fontWeight: '700' }}>How bank SMS capture works: </Text>
                      {Platform.OS === 'ios'
                        ? 'Copy a debit alert or set up Apple Shortcuts. ExpenseTracker parses the amount and merchant when you open the app or tap Paste SMS on Add.'
                        : 'Enable Notification Access and Bank SMS permission for automatic background capture, or tap Paste SMS on Add / Ingest copied bank SMS above.'}
                    </Text>
                  </View>
                </>
              )}
            </StaggeredView>
          );
        })()}

        {/* 4. Security & account */}
        {(settingsTab === 'all' || settingsTab === 'security') && (
          <StaggeredView key={`security-${settingsTab}`} delay={settingsTab === 'all' ? 120 : 0} duration={240} direction="up">
            <SettingsSection colors={c} title="Security">
              {isBiometricsAvailable && (
                <SettingsToggleRow
                  colors={c}
                  isLight={isLight}
                  icon="finger-print-outline"
                  title="Biometric unlock"
                  subtitle={
                    isBiometricEnabled
                      ? 'Face ID or fingerprint enabled'
                      : 'Off · Use face or fingerprint to unlock'
                  }
                  value={isBiometricEnabled}
                  onValueChange={async (val) => {
                    const ok = await toggleBiometrics(val);
                    if (!ok) showAlert('Biometrics', 'Biometric authentication failed or was cancelled.');
                  }}
                />
              )}
              {isBiometricsAvailable && hasSecurityPin && (
                <SettingsToggleRow
                  colors={c}
                  isLight={isLight}
                  icon="key-outline"
                  iconTone="muted"
                  title="Fingerprint PIN fill"
                  subtitle="Fill your recovery PIN with fingerprint"
                  value={fingerprintResetEnabled}
                  onValueChange={async (on) => {
                    if (on) {
                      setEnableFingerprintOnSave(true);
                      setShowPinModal(true);
                    } else {
                      await clearSavedPin();
                      setFingerprintResetEnabled(false);
                    }
                  }}
                />
              )}
              <SettingsRow
                colors={c}
                icon="shield-checkmark-outline"
                iconTone="primary"
                title="6-digit security PIN"
                subtitle={hasSecurityPin ? 'Recovery without email enabled' : 'Set up for account recovery'}
                value={hasSecurityPin ? 'Active' : 'Off'}
                valueTone={hasSecurityPin ? 'success' : 'muted'}
                showChevron
                isLast
                onPress={() => setShowPinModal(true)}
              />
            </SettingsSection>

            <SettingsSection colors={c} title="Account">
              <SettingsRow
                colors={c}
                icon="log-out-outline"
                title="Sign out"
                onPress={() => {
                  showAlert(
                    'Sign out',
                    'Are you sure you want to sign out of your account?',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Sign out', style: 'default', onPress: () => logout() },
                    ],
                    'info'
                  );
                }}
              />
              <SettingsRow
                colors={c}
                icon="trash-outline"
                title="Delete account"
                destructive
                isLast
                onPress={() => setShowDeleteModal(true)}
              />
            </SettingsSection>
          </StaggeredView>
        )}
            </View>
          </View>
        ) : (
          <>
{/* 1. Appearance & ledger */}
        {(settingsTab === 'all' || settingsTab === 'appearance') && (
          <StaggeredView key={`appearance-${settingsTab}`} delay={0} duration={240} direction="up">
            <SettingsSection colors={c} title="Appearance & ledger">
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon={isLight ? 'sunny-outline' : 'moon-outline'}
                iconTone="muted"
                title="Dark mode"
                subtitle={isLight ? 'Light paper surface' : 'Dark obsidian surface'}
                value={!isLight}
                onValueChange={() => { void toggleTheme(); }}
              />
              <SettingsRow
                colors={c}
                icon="color-palette-outline"
                iconTone="primary"
                title="Appearance studio"
                subtitle="Fonts, wallpapers, and custom colors"
                showChevron
                onPress={() => setShowThemeStudioModal(true)}
                accessibilityLabel="Open Appearance studio"
              />
              <SettingsRow
                colors={c}
                icon="navigate-outline"
                iconTone="muted"
                title="Pointer & tooltips"
                subtitle="Custom cursor design and touch long-press hints"
                value={cursorOption.shortLabel}
                showChevron
                onPress={() => setShowCursorModal(true)}
                accessibilityLabel="Customize pointer cursor and tooltips"
              />
              <SettingsRow
                colors={c}
                leading={<Text style={[styles.menuCurrencySymbol, { color: c.text }]}>{currItem?.symbol || '₹'}</Text>}
                title="Currency"
                subtitle={currItem?.name || currency}
                value={currItem ? `${currItem.symbol} ${currItem.code}` : currency}
                showChevron
                onPress={() => setShowCurrencyModal(true)}
                accessibilityLabel="Select primary currency"
              />
              <SettingsRow
                colors={c}
                icon="pricetags-outline"
                title="Categories"
                subtitle="Create, rename, or remove categories"
                showChevron
                onPress={() => setShowCategoryModal(true)}
                accessibilityLabel="Manage categories"
              />
              <SettingsRow
                colors={c}
                icon="document-text-outline"
                title="Monthly report"
                subtitle="Export, share, or email summaries"
                showChevron
                isLast
                onPress={() => setShowReportModal(true)}
                accessibilityLabel="Open monthly financial report"
              />
            </SettingsSection>
          </StaggeredView>
        )}

        {/* 2. Auto-capture & alerts */}
        {(settingsTab === 'all' || settingsTab === 'capture') && (() => {
          const alertsExpanded = settingsTab === 'capture' || showAlertSwitches;
          const smsExpanded = settingsTab === 'capture' || showSmsTools;

          const reminderRows = (
            <>
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="notifications-outline"
                title="Daily reminders"
                subtitle="Twice-daily check-ins (1:30 PM & 8:30 PM)"
                value={remindersEnabled}
                onValueChange={handleToggleReminders}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="sparkles-outline"
                title="Smart insights & schedule"
                subtitle="Morning plan, bills, weekend & monthly reviews"
                value={smartRemindersEnabled}
                onValueChange={handleToggleSmartReminders}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="checkmark-done-circle-outline"
                title="Transaction confirmations"
                subtitle="In-app notice after recording debits or credits"
                value={transactionAlertsEnabled}
                onValueChange={handleToggleTransactionAlerts}
              />
              <SettingsToggleRow
                colors={c}
                isLight={isLight}
                icon="flash-outline"
                title="Instant bank debit detection"
                subtitle="Auto-capture expenses from SMS alerts"
                value={instantDebitEnabled}
                onValueChange={handleToggleInstantDebit}
                isLast={settingsTab === 'capture'}
              />
            </>
          );

          const smsToolRows = (
            <>
              <SettingsRow
                colors={c}
                icon="play-outline"
                iconTone="primary"
                title="Test debit simulation"
                subtitle="Simulate receiving a bank debit SMS"
                showChevron
                onPress={handleSimulateDebit}
              />
              <SettingsRow
                colors={c}
                icon="clipboard-outline"
                iconTone="primary"
                title="Ingest copied bank SMS"
                subtitle="Parse SMS text currently on clipboard"
                showChevron
                onPress={handlePasteAndIngestSms}
              />
              <SettingsRow
                colors={c}
                icon="options-outline"
                title="System notification settings"
                subtitle="Manage notification listener access"
                showChevron
                isLast
                onPress={handleOpenNotificationAccess}
              />
            </>
          );

          return (
            <StaggeredView key={`capture-${settingsTab}`} delay={settingsTab === 'all' ? 40 : 0} duration={240} direction="up">
              <Text style={[styles.sectionTitle, { color: c.textMuted }]}>
                {settingsTab === 'capture' ? 'Reminders & notifications' : 'Auto-capture & alerts'}
              </Text>
              <NotificationCaptureCard colors={c} />
              <SettingsSection colors={c}>
                {settingsTab !== 'capture' && (
                  <SettingsRow
                    colors={c}
                    icon="notifications-outline"
                    iconTone="primary"
                    title="Reminders & alert toggles"
                    subtitle={alertsExpanded ? 'Hide daily check-ins, insights & debit alerts' : 'Daily check-ins, smart schedule & confirmations'}
                    showChevron
                    chevronIcon={alertsExpanded ? 'chevron-up' : 'chevron-down'}
                    accessibilityExpanded={alertsExpanded}
                    onPress={() => setShowAlertSwitches((prev) => !prev)}
                  />
                )}
                {alertsExpanded && reminderRows}
                {settingsTab !== 'capture' && (
                  <SettingsRow
                    colors={c}
                    icon="construct-outline"
                    iconTone="primary"
                    title="SMS tools & diagnostics"
                    subtitle={smsExpanded ? 'Hide clipboard ingest, test alert & system settings' : 'Clipboard ingest, test alert & system settings'}
                    showChevron
                    chevronIcon={smsExpanded ? 'chevron-up' : 'chevron-down'}
                    isLast={!smsExpanded}
                    accessibilityExpanded={smsExpanded}
                    onPress={() => setShowSmsTools((prev) => !prev)}
                  />
                )}
                {settingsTab !== 'capture' && smsExpanded && smsToolRows}
              </SettingsSection>

              {settingsTab === 'capture' && (
                <>
                  <SettingsSection colors={c} title="SMS tools & diagnostics">
                    {smsToolRows}
                  </SettingsSection>
                  <View style={[styles.infoCallout, { backgroundColor: c.cardTotalBg }]}>
                    <Text style={[styles.infoCalloutText, { color: c.text }]}>
                      <Text style={{ fontWeight: '700' }}>How bank SMS capture works: </Text>
                      {Platform.OS === 'ios'
                        ? 'Copy a debit alert or set up Apple Shortcuts. ExpenseTracker parses the amount and merchant when you open the app or tap Paste SMS on Add.'
                        : 'Enable Notification Access and Bank SMS permission for automatic background capture, or tap Paste SMS on Add / Ingest copied bank SMS above.'}
                    </Text>
                  </View>
                </>
              )}
            </StaggeredView>
          );
        })()}

        {/* 3. App & updates */}
        {(settingsTab === 'all' || settingsTab === 'app') && (
          <StaggeredView key={`app-${settingsTab}`} delay={settingsTab === 'all' ? 80 : 0} duration={240} direction="up">
            <SettingsSection colors={c} title="App & updates">
              <SettingsRow
                colors={c}
                icon="book-outline"
                title="User guide & help"
                subtitle="Features, logging tips, and shortcuts"
                showChevron
                onPress={() => setShowHelpModal(true)}
              />
              <SettingsRow
                colors={c}
                icon="cloud-download-outline"
                iconTone="primary"
                title="Check for updates"
                subtitle={
                  checkingUpdate
                    ? 'Checking latest release...'
                    : updateInfo?.hasUpdate
                      ? `New release available (${updateInfo.latestVersion})`
                      : `${DISPLAY_VERSION} · Up to date`
                }
                showChevron={!checkingUpdate && !updateInfo?.hasUpdate}
                trailing={
                  checkingUpdate ? (
                    <ActivityIndicator size="small" color={c.primary} />
                  ) : updateInfo?.hasUpdate ? (
                    <View style={[styles.updateBadge, { backgroundColor: c.primary }]}>
                      <Text style={[styles.updateBadgeText, { color: c.onPrimary }]}>Update</Text>
                    </View>
                  ) : undefined
                }
                onPress={handleCheckUpdate}
              />
              {Platform.OS === 'android' && (
                <>
                  <SettingsToggleRow
                    colors={c}
                    isLight={isLight}
                    icon="sync-outline"
                    iconTone="muted"
                    title="Auto-update"
                    subtitle={
                      autoUpdateConfig.enabled
                        ? 'Checks and prepares updates in the background'
                        : 'Manual update checks only'
                    }
                    value={autoUpdateConfig.enabled}
                    onValueChange={(val) => { void setAutoUpdateEnabled(val); }}
                  />
                  <SettingsRow
                    colors={c}
                    icon={canInstallPackages ? 'shield-checkmark-outline' : 'lock-open-outline'}
                    iconTone={canInstallPackages ? 'success' : 'warning'}
                    title="Install unknown apps"
                    subtitle={
                      canInstallPackages
                        ? 'Allowed · Ready for direct updates'
                        : 'Action needed · Allow installs from this app'
                    }
                    showChevron
                    onPress={() => { void openUnknownAppsSettings(); }}
                  />
                </>
              )}
              <SettingsRow
                colors={c}
                icon="information-circle-outline"
                title="About ExpenseTracker"
                subtitle={`Version ${DISPLAY_VERSION}`}
                showChevron
                isLast
                onPress={() => setShowAboutModal(true)}
              />
            </SettingsSection>
          </StaggeredView>
        )}

        {/* 4. Security & account */}
        {(settingsTab === 'all' || settingsTab === 'security') && (
          <StaggeredView key={`security-${settingsTab}`} delay={settingsTab === 'all' ? 120 : 0} duration={240} direction="up">
            <SettingsSection colors={c} title="Security">
              {isBiometricsAvailable && (
                <SettingsToggleRow
                  colors={c}
                  isLight={isLight}
                  icon="finger-print-outline"
                  title="Biometric unlock"
                  subtitle={
                    isBiometricEnabled
                      ? 'Face ID or fingerprint enabled'
                      : 'Off · Use face or fingerprint to unlock'
                  }
                  value={isBiometricEnabled}
                  onValueChange={async (val) => {
                    const ok = await toggleBiometrics(val);
                    if (!ok) showAlert('Biometrics', 'Biometric authentication failed or was cancelled.');
                  }}
                />
              )}
              {isBiometricsAvailable && hasSecurityPin && (
                <SettingsToggleRow
                  colors={c}
                  isLight={isLight}
                  icon="key-outline"
                  iconTone="muted"
                  title="Fingerprint PIN fill"
                  subtitle="Fill your recovery PIN with fingerprint"
                  value={fingerprintResetEnabled}
                  onValueChange={async (on) => {
                    if (on) {
                      setEnableFingerprintOnSave(true);
                      setShowPinModal(true);
                    } else {
                      await clearSavedPin();
                      setFingerprintResetEnabled(false);
                    }
                  }}
                />
              )}
              <SettingsRow
                colors={c}
                icon="shield-checkmark-outline"
                iconTone="primary"
                title="6-digit security PIN"
                subtitle={hasSecurityPin ? 'Recovery without email enabled' : 'Set up for account recovery'}
                value={hasSecurityPin ? 'Active' : 'Off'}
                valueTone={hasSecurityPin ? 'success' : 'muted'}
                showChevron
                isLast
                onPress={() => setShowPinModal(true)}
              />
            </SettingsSection>

            <SettingsSection colors={c} title="Account">
              <SettingsRow
                colors={c}
                icon="log-out-outline"
                title="Sign out"
                onPress={() => {
                  showAlert(
                    'Sign out',
                    'Are you sure you want to sign out of your account?',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Sign out', style: 'default', onPress: () => logout() },
                    ],
                    'info'
                  );
                }}
              />
              <SettingsRow
                colors={c}
                icon="trash-outline"
                title="Delete account"
                destructive
                isLast
                onPress={() => setShowDeleteModal(true)}
              />
            </SettingsSection>
          </StaggeredView>
        )}
          </>
        )}

        </AnimatedTabPanel>

        <Text numeric style={[styles.versionFooter, { color: c.textMuted }]}>
          ExpenseTracker · {DISPLAY_VERSION}
        </Text>

        <View style={{ height: 28 }} />
      </ThemedScrollView>

      {insets.top > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: c.bg,
            opacity: 0.92,
          }}
        />
      )}

      {/* Profile Avatar Modal */}
      <AvatarEditModal
        visible={showAvatarModal}
        colors={c}
        userName={userName}
        profilePicture={profilePicture}
        isSaving={isSavingAvatar}
        onClose={() => setShowAvatarModal(false)}
        onPickLocalAvatar={handlePickLocalAvatar}
        onSaveAvatarUrl={handleSaveAvatar}
        onClearAvatar={handleClearAvatar}
      />

      {/* Currency Picker Modal */}
      <CurrencySelectorModal
        visible={showCurrencyModal}
        currency={currency}
        colors={c}
        onClose={() => setShowCurrencyModal(false)}
        onSelectCurrency={async (code) => {
          try {
            await updateCurrency(code);
            setShowCurrencyModal(false);
          } catch (e: unknown) {
            const msg = e instanceof ApiError ? e.message : 'Could not update your currency.';
            showAlert('Currency Update Failed', msg, undefined, 'error');
          }
        }}
      />

      {/* Security PIN Setup Modal */}
      <SecurityPinModal
        visible={showPinModal}
        colors={c}
        hasExistingPin={hasSecurityPin}
        onClose={closePinModal}
        onSavePin={handleSavePin}
        showAlert={showAlert}
      />

      {/* Delete Account Modal */}
      <DeleteAccountModal
        visible={showDeleteModal}
        colors={c}
        isDeleting={isDeletingAccount}
        onClose={() => setShowDeleteModal(false)}
        onDeleteAccount={handleExecuteDeleteAccount}
      />

      <MonthlyReportModal visible={showReportModal} onClose={() => setShowReportModal(false)} />
      <ManageCategoriesModal
        visible={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        onCategoriesUpdated={() => { }}
      />
      <HelpGuideModal visible={showHelpModal} onClose={() => setShowHelpModal(false)} />
      <AboutModal visible={showAboutModal} onClose={() => setShowAboutModal(false)} />
      <ThemeStudioModal visible={showThemeStudioModal} onClose={() => setShowThemeStudioModal(false)} />
      <CursorStyleModal
        visible={showCursorModal}
        onClose={() => setShowCursorModal(false)}
        colors={c}
        isLight={isLight}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  settingsFilterRail: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 20,
    gap: 2,
  },
  settingsFilterPill: {
    flex: 1,
    paddingVertical: 11,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  settingsFilterText: {
    fontSize: 13,
  },
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 30 },
  header: { marginBottom: 18 },
  pageTitle: { fontSize: 30, lineHeight: 36, fontWeight: '600', letterSpacing: -0.6 },
  pageSubtitle: { fontSize: 13.5, marginTop: 2 },
  userCard: {
    padding: 18,
    borderRadius: radius.xl,
    marginBottom: 18,
  },
  userCardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarWrapper: {
    position: 'relative',
    width: 56,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bigAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  bigAvatarImg: { width: '100%', height: '100%', borderRadius: 27 },
  avatarLetter: { fontSize: 22, fontWeight: '700' },
  avatarEditBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  userMeta: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  userNameText: { fontSize: 22, lineHeight: 28, fontWeight: '600' },
  profileSummaryRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  memberBadgeText: { fontSize: 12.5, fontWeight: '600' },
  rowValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 8 },
  rowValueText: { fontSize: 13, fontWeight: '500' },
  infoCallout: { borderRadius: radius.lg, padding: 14, marginBottom: 20 },
  infoCalloutText: { fontSize: 12.5, lineHeight: 18 },
  versionFooter: { textAlign: 'center', fontSize: 12, marginTop: 4, marginBottom: 8 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editInput: {
    flex: 1,
    height: 38,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontSize: 14.5,
  },
  saveNickBtn: { width: 38, height: 38, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center' },
  cancelNickBtn: { width: 38, height: 38, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center' },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginBottom: 8,
    marginLeft: 4,
  },
  menuBlock: { borderRadius: radius.lg, marginBottom: 20, overflow: 'hidden' },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent',
  },
  menuRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 },
  menuIconBox: { width: 24, height: 24, justifyContent: 'center', alignItems: 'center' },
  themeIndicator: { width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center' },
  menuCurrencySymbol: { fontSize: 17, fontWeight: '700' },
  menuRowTitle: { fontSize: 14.5, fontWeight: '600' },
  menuRowSub: { fontSize: 12, marginTop: 2 },
  updateBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  updateBadgeText: {
    color: '#FFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
