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

import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
  Image,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../components/ThemedText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { apiRequest, ApiError, checkServerHealth, resolveAvatarUrl } from '../../services/api';
import { OfflineBanner } from '../../components/OfflineBanner';
import { WORLD_CURRENCIES } from '../../services/currency';
import { Colors } from '../../constants/theme';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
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
import { ThemeToggleBtn } from '../../components/ThemeToggleBtn';
import { CurrencySelectorModal } from '../../components/profile/CurrencySelectorModal';
import { SecurityPinModal, PinChangeCredential } from '../../components/profile/SecurityPinModal';
import { AvatarEditModal } from '../../components/profile/AvatarEditModal';
import { DeleteAccountModal } from '../../components/profile/DeleteAccountModal';
import { NotificationCaptureCard } from '../../components/profile/NotificationCaptureCard';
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

  const { width } = useWindowDimensions();
  const isLargeScreen = width >= 700;
  const isDesktopOrTV = width >= 1024;

  const [nickname, setNickname] = useState(userName || '');
  const [isEditing, setIsEditing] = useState(false);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showThemeStudioModal, setShowThemeStudioModal] = useState(false);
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


  return (
    <View style={[styles.screenWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />

      <ThemedScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 10, 48),
            maxWidth: isDesktopOrTV ? 960 : isLargeScreen ? 720 : undefined,
            alignSelf: isLargeScreen ? 'center' : undefined,
            width: isLargeScreen ? '100%' : undefined,
            paddingLeft: Math.max(16, insets.left),
            paddingRight: Math.max(16, insets.right),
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
          <Text style={[styles.pageTitle, { color: c.text }]}>Settings & Profile</Text>
          <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
            Preferences, categories, currency, and security
          </Text>
        </View>

        {/* User Card */}
        <StaggeredView delay={100} direction="up">
          <View
            style={[
              styles.userCard,
              {
                backgroundColor: c.card,
                borderColor: c.borderAccent,
                overflow: 'hidden',
                shadowColor: c.primary,
                shadowOffset: { width: 0, height: 10 },
                shadowOpacity: isLight ? 0.08 : 0.16,
                shadowRadius: 20,
                elevation: 7,
              },
            ]}
          >
            <LinearGradient
              colors={isLight ? [c.primary + '14', c.surface, c.highlight + '0C'] : [c.primary + '1C', c.surface, c.highlight + '12']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              pointerEvents="none"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
            <View
              pointerEvents="none"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: c.primary, opacity: 0.9 }}
            />
            <View style={styles.userCardTop}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleOpenAvatarModal}
                style={styles.avatarWrapper}
                accessibilityRole="button"
                accessibilityLabel="Update profile picture"
              >
                <View style={[styles.bigAvatar, { backgroundColor: c.primary, borderColor: c.primary, borderWidth: 2.5, shadowColor: c.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.28, shadowRadius: 10, elevation: 5 }]}>
                  {profilePicture ? (
                    <Image source={{ uri: resolveAvatarUrl(profilePicture) || undefined }} style={styles.bigAvatarImg} />
                  ) : (
                    <Text style={[styles.avatarLetter, { color: c.onPrimary }]}>{(userName || 'U').charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <View style={[styles.avatarEditBadge, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Ionicons name="camera" size={12} color={c.primary} />
                </View>
              </TouchableOpacity>
              <View style={styles.userMeta}>
                {isEditing ? (
                  <View style={styles.editRow}>
                    <TextInput
                      style={[
                        styles.editInput,
                        { backgroundColor: c.inputBg, borderColor: c.border, color: c.text },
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
                      style={[styles.cancelNickBtn, { backgroundColor: c.inputBg, borderColor: c.border }]}
                      accessibilityLabel="Cancel editing display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="close" size={16} color={c.textMuted} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.nameRow}>
                    <Text style={[styles.userNameText, { color: c.text }]}>{userName || 'User'}</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setNickname(userName || '');
                        setIsEditing(true);
                      }}
                      accessibilityLabel="Edit display name"
                      accessibilityRole="button"
                    >
                      <Ionicons name="pencil" size={16} color={c.textMuted} />
                    </TouchableOpacity>
                  </View>
                )}
                <Text style={[styles.memberBadgeText, { color: c.primary }]}>Active Account</Text>
              </View>
            </View>
          </View>
        </StaggeredView>

        {/* Quick Settings Category Filter Rail */}
        <StaggeredView delay={120} direction="up">
          <View style={[styles.settingsFilterRail, { backgroundColor: c.card, borderColor: c.border }]}>
            {[
              { key: 'all' as const, label: 'All', color: c.primary, text: c.onPrimary },
              { key: 'appearance' as const, label: 'Style', color: c.highlight, text: c.onPrimary },
              { key: 'capture' as const, label: 'Alerts', color: c.accent, text: c.onAccent || '#FFFFFF' },
              { key: 'security' as const, label: 'Security', color: c.teal, text: '#FFFFFF' },
              { key: 'app' as const, label: 'App', color: c.primary, text: c.onPrimary },
            ].map((tab) => {
              const active = settingsTab === tab.key;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setSettingsTab(tab.key);
                  }}
                  style={[styles.settingsFilterPill, active && { backgroundColor: tab.color }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.settingsFilterText, { color: active ? tab.text : c.textMuted }]} numberOfLines={1}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </StaggeredView>

        {/* 1. Appearance & Ledger Section */}
        {(settingsTab === 'all' || settingsTab === 'appearance') && (
        <StaggeredView delay={150} direction="up">
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>APPEARANCE &amp; LEDGER</Text>
          <View style={[styles.menuBlock, { backgroundColor: c.card, borderColor: c.border }]}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                void toggleTheme();
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel={`Toggle Appearance Theme, currently ${isLight ? 'Light Elegance' : 'Dark Obsidian'}`}
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name={isLight ? 'sunny' : 'moon'} size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Appearance Theme</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Currently: {isLight ? 'Light Elegance' : 'Dark Obsidian'}
                  </Text>
                </View>
              </View>
              <View pointerEvents="none">
                <ThemeToggleBtn />
              </View>
            </TouchableOpacity>

            {/* Appearance & Theming Studio */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowThemeStudioModal(true);
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Open Appearance and Theme Studio"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + "18" }]}>
                  <Ionicons name="color-palette-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={[styles.menuRowTitle, { color: c.text }]}>Studio & Appearance</Text>
                    <View style={{ backgroundColor: c.primary + "22", paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                      <Text style={{ fontSize: 9.5, fontWeight: "800", color: c.primary }}>STUDIO</Text>
                    </View>
                  </View>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Fonts, atmospheric wallpapers & auto-extracted palettes
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowCurrencyModal(true);
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Select Primary Currency"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.teal + '18' }]}>
                  <Text style={[styles.menuCurrencySymbol, { color: c.teal }]}>
                    {currItem?.symbol || '₹'}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Primary Currency</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    {currItem ? `${currItem.code} (${currItem.name})` : currency}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowCategoryModal(true);
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Manage Categories"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="pricetags-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Manage Categories</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Create, rename, or color custom categories
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowReportModal(true);
              }}
              style={styles.menuRow}
              accessibilityRole="button"
              accessibilityLabel="Open Monthly Financial Report"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.accent + '18' }]}>
                  <Ionicons name="document-text-outline" size={18} color={c.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Monthly Financial Report</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Generate, share, and email executive statements
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>
          </View>
        </StaggeredView>

        )}

        {/* 2. Auto-Capture & Alerts */}
        {(settingsTab === 'all' || settingsTab === 'capture') && (
        <StaggeredView delay={180} direction="up">
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>AUTO-CAPTURE &amp; ALERTS</Text>
          <NotificationCaptureCard colors={c} />
          <View style={[styles.menuBlock, { backgroundColor: c.card, borderColor: c.border }]}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                setShowAlertSwitches((prev) => !prev);
              }}
              style={[styles.menuRow, showAlertSwitches && { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityState={{ expanded: showAlertSwitches }}
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.highlight + '18' }]}>
                  <Ionicons name="notifications-outline" size={18} color={c.highlight} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Reminders &amp; Alert Toggles</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    {showAlertSwitches ? 'Hide daily reminders, insights & debit alerts' : 'Daily check-ins, smart schedule & confirmations'}
                  </Text>
                </View>
              </View>
              <Ionicons name={showAlertSwitches ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} />
            </TouchableOpacity>
            {showAlertSwitches && (
              <>
            <View style={[styles.menuRow, { borderBottomColor: c.border }]}>
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="notifications-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Daily Reminders</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Twice-daily check-ins (1:30 PM & 8:30 PM)
                  </Text>
                </View>
              </View>
              <Switch
                value={remindersEnabled}
                onValueChange={handleToggleReminders}
                trackColor={{ false: c.border, true: c.primary }}
              />
            </View>

            <View style={[styles.menuRow, { borderBottomColor: c.border }]}>
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.teal + '18' }]}>
                  <Ionicons name="sparkles-outline" size={18} color={c.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Smart Insights & Schedule</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Morning plan, bills, weekend & monthly reviews
                  </Text>
                </View>
              </View>
              <Switch
                value={smartRemindersEnabled}
                onValueChange={handleToggleSmartReminders}
                trackColor={{ false: c.border, true: c.primary }}
              />
            </View>

            <View style={[styles.menuRow, { borderBottomColor: c.border }]}>
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="checkmark-done-circle-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Transaction Confirmations</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    In-app notification upon recording debits or credits
                  </Text>
                </View>
              </View>
              <Switch
                value={transactionAlertsEnabled}
                onValueChange={handleToggleTransactionAlerts}
                trackColor={{ false: c.border, true: c.primary }}
              />
            </View>

            <View style={[styles.menuRow, { borderBottomColor: c.border }]}>
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.accent + '18' }]}>
                  <Ionicons name="flash-outline" size={18} color={c.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Instant Bank Debit Detection</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Auto-capture expenses from SMS alerts
                  </Text>
                </View>
              </View>
              <Switch
                value={instantDebitEnabled}
                onValueChange={handleToggleInstantDebit}
                trackColor={{ false: c.border, true: c.primary }}
              />
            </View>

              </>
            )}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowSmsTools((prev) => !prev);
              }}
              style={[styles.menuRow, showSmsTools && { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityState={{ expanded: showSmsTools }}
              accessibilityLabel="SMS Tools & Diagnostics"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="construct-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>SMS Tools &amp; Diagnostics</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    {showSmsTools ? 'Hide clipboard ingest, test alert & system settings' : 'Clipboard ingest, test alert & system settings'}
                  </Text>
                </View>
              </View>
              <Ionicons name={showSmsTools ? 'chevron-up' : 'chevron-down'} size={18} color={c.textMuted} />
            </TouchableOpacity>

            {showSmsTools && (
              <>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleSimulateDebit}
                  style={[styles.menuRow, { borderBottomColor: c.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Test Debit Simulation"
                >
                  <View style={styles.menuRowLeft}>
                    <View style={[styles.menuIconBox, { backgroundColor: c.accent + '18' }]}>
                      <Ionicons name="play-outline" size={18} color={c.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuRowTitle, { color: c.text }]}>Test Debit Simulation</Text>
                      <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                        Simulate receiving a bank debit SMS
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handlePasteAndIngestSms}
                  style={[styles.menuRow, { borderBottomColor: c.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Ingest Copied Bank SMS"
                >
                  <View style={styles.menuRowLeft}>
                    <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                      <Ionicons name="clipboard-outline" size={18} color={c.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuRowTitle, { color: c.text }]}>Ingest Copied Bank SMS</Text>
                      <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                        Parse & record SMS text currently on clipboard
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={handleOpenNotificationAccess}
                  style={styles.menuRow}
                  accessibilityRole="button"
                  accessibilityLabel="Open System Notification Settings"
                >
                  <View style={styles.menuRowLeft}>
                    <View style={[styles.menuIconBox, { backgroundColor: c.accent + '18' }]}>
                      <Ionicons name="notifications-outline" size={18} color={c.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuRowTitle, { color: c.text }]}>System Notification Settings</Text>
                      <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                        Configure system notification & listener access
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </TouchableOpacity>

                <View style={{ padding: 12, backgroundColor: c.primary + '14', borderRadius: 10, margin: 12, borderWidth: 1, borderColor: c.primary + '40' }}>
                  <Text style={{ fontSize: 11.5, lineHeight: 17, color: c.text }}>
                    <Text style={{ fontWeight: '700' }}>How Bank SMS capture works:</Text> Whenever you receive a bank debit SMS, copy it or allow Notification Access. ExpenseTracker automatically parses the amount &amp; merchant when you open the app or tap &quot;Paste SMS&quot; on the Record screen.
                  </Text>
                </View>
              </>
            )}
          </View>
        </StaggeredView>

        )}

        {/* 3. App & Updates Section */}
        {(settingsTab === 'all' || settingsTab === 'app') && (
        <StaggeredView delay={210} direction="up">
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>APP &amp; UPDATES</Text>
          <View style={[styles.menuBlock, { backgroundColor: c.card, borderColor: c.border }]}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowHelpModal(true);
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Open User Guide and Help"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="book-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>User Guide & Help</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    How to use features, logging, and shortcuts
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleCheckUpdate}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Check for Updates"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="cloud-download-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>Check for Updates</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    {checkingUpdate
                      ? 'Checking GitHub releases...'
                      : updateInfo?.hasUpdate
                        ? 'New release available (' + updateInfo.latestVersion + ')'
                        : 'Version ' + DISPLAY_VERSION + ' • Latest'}
                  </Text>
                </View>
              </View>
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={c.primary} />
              ) : updateInfo?.hasUpdate ? (
                <View style={[styles.updateBadge, { backgroundColor: c.accent }]}>
                  <Text style={[styles.updateBadgeText, { color: c.onAccent }]}>UPDATE</Text>
                </View>
              ) : (
                <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
              )}
            </TouchableOpacity>

            {Platform.OS === 'android' && (
              <>
                <View
                  style={[
                    styles.menuRow,
                    { borderBottomColor: c.border, justifyContent: 'space-between' },
                  ]}
                >
                  <View style={styles.menuRowLeft}>
                    <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                      <Ionicons name="sync-outline" size={18} color={c.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuRowTitle, { color: c.text }]}>Auto-Update Daemon</Text>
                      <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                        {autoUpdateConfig.enabled
                          ? 'Background daemon checks, downloads & readies APK updates'
                          : 'Manual update checks only'}
                      </Text>
                    </View>
                  </View>
                  <Switch
                    value={autoUpdateConfig.enabled}
                    onValueChange={(val) => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      void setAutoUpdateEnabled(val);
                    }}
                    trackColor={{ false: c.border, true: c.primary }}
                  />
                </View>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    void openUnknownAppsSettings();
                  }}
                  style={[styles.menuRow, { borderBottomColor: c.border }]}
                  accessibilityRole="button"
                  accessibilityLabel="Install Unknown Apps Permission"
                >
                  <View style={styles.menuRowLeft}>
                    <View
                      style={[
                        styles.menuIconBox,
                        { backgroundColor: (canInstallPackages ? c.teal : c.accent) + '18' },
                      ]}
                    >
                      <Ionicons
                        name={canInstallPackages ? 'shield-checkmark-outline' : 'lock-open-outline'}
                        size={18}
                        color={canInstallPackages ? c.teal : c.accent}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuRowTitle, { color: c.text }]}>Install Unknown Apps</Text>
                      <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                        {canInstallPackages
                          ? 'Allowed • Ready for direct APK installs (Scan app on Play Protect prompt)'
                          : 'Action needed • Tap to allow installs from Expense Tracker'}
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </TouchableOpacity>
              </>
            )}

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowAboutModal(true);
              }}
              style={styles.menuRow}
              accessibilityRole="button"
              accessibilityLabel="About ExpenseTracker"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.teal + '18' }]}>
                  <Ionicons name="information-circle-outline" size={18} color={c.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>About ExpenseTracker</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    Executive Edition • {DISPLAY_VERSION}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>
          </View>
        </StaggeredView>

        )}

        {/* 4. Security & Account */}
        {(settingsTab === 'all' || settingsTab === 'security') && (
        <StaggeredView delay={240} direction="up">
          <Text style={[styles.sectionTitle, { color: c.textMuted }]}>SECURITY &amp; ACCOUNT</Text>
          <View style={[styles.menuBlock, { backgroundColor: c.card, borderColor: c.border }]}>
            {isBiometricsAvailable && (
              <View
                style={[
                  styles.menuRow,
                  { borderBottomColor: c.border, justifyContent: 'space-between' },
                ]}
              >
                <View style={styles.menuRowLeft}>
                  <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                    <Ionicons name="finger-print-outline" size={18} color={c.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuRowTitle, { color: c.text }]}>Biometric Unlock</Text>
                    <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                      {isBiometricEnabled
                        ? 'Enabled (Face ID / Fingerprint active)'
                        : 'Disabled (Tap to enable)'}
                    </Text>
                  </View>
                </View>
                <Switch
                  value={isBiometricEnabled}
                  onValueChange={async (val) => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
                    const ok = await toggleBiometrics(val);
                    if (!ok) showAlert('Biometrics', 'Biometric authentication failed or was cancelled.');
                  }}
                  trackColor={{ false: c.border, true: c.primary }}
                />
              </View>
            )}

            {isBiometricsAvailable && hasSecurityPin && (
              <View
                style={[
                  styles.menuRow,
                  { borderBottomColor: c.border, justifyContent: 'space-between' },
                ]}
              >
                <View style={styles.menuRowLeft}>
                  <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                    <Ionicons name="finger-print-outline" size={18} color={c.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuRowTitle, { color: c.text }]}>Fingerprint password reset</Text>
                    <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                      Fill in your PIN with your fingerprint
                    </Text>
                  </View>
                </View>
                <Switch
                  value={fingerprintResetEnabled}
                  onValueChange={async (on) => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => { });
                    if (on) {
                      setEnableFingerprintOnSave(true);
                      setShowPinModal(true);
                    } else {
                      await clearSavedPin();
                      setFingerprintResetEnabled(false);
                    }
                  }}
                  trackColor={{ false: c.border, true: c.primary }}
                />
              </View>
            )}

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
                setShowPinModal(true);
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Configure 6-Digit Security PIN"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.primary + '18' }]}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={c.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuRowTitle, { color: c.text }]}>6-Digit Security PIN</Text>
                  <Text style={[styles.menuRowSub, { color: c.textMuted }]}>
                    {hasSecurityPin
                      ? 'Active (Zero-email recovery enabled)'
                      : 'Not configured (Tap to setup)'}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                showAlert(
                  'Sign Out',
                  'Are you sure you want to sign out of your account?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Sign Out', style: 'default', onPress: () => logout() },
                  ],
                  'info'
                );
              }}
              style={[styles.menuRow, { borderBottomColor: c.border }]}
              accessibilityRole="button"
              accessibilityLabel="Sign Out"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.textMuted + '18' }]}>
                  <Ionicons name="log-out-outline" size={18} color={c.textMuted} />
                </View>
                <Text style={[styles.menuRowTitle, { color: c.text }]}>Sign Out</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                setShowDeleteModal(true);
              }}
              style={styles.menuRow}
              accessibilityRole="button"
              accessibilityLabel="Delete Account Permanently"
            >
              <View style={styles.menuRowLeft}>
                <View style={[styles.menuIconBox, { backgroundColor: c.danger + '1A' }]}>
                  <Ionicons name="trash-outline" size={18} color={c.danger} />
                </View>
                <Text style={[styles.menuRowTitle, { color: c.danger, fontWeight: '700' }]}>
                  Delete Account Permanently
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </StaggeredView>

        )}

        <View style={{ height: 40 }} />
      </ThemedScrollView>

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
    </View>
  );
}

const styles = StyleSheet.create({
  settingsFilterRail: {
    flexDirection: 'row',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 4,
    gap: 3,
    marginBottom: 18,
  },
  settingsFilterPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsFilterText: {
    fontSize: 12,
    fontWeight: '800',
  },
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 30 },
  header: { marginBottom: 20 },
  pageTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 13, marginTop: 4 },
  userCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  userCardTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarWrapper: {
    position: 'relative',
    width: 54,
    height: 54,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bigAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    overflow: 'hidden',
  },
  bigAvatarImg: { width: '100%', height: '100%', borderRadius: 26 },
  avatarLetter: { color: '#10120E', fontSize: 22, fontWeight: '900' },
  avatarEditBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2.5,
    elevation: 4,
    zIndex: 10,
  },
  userMeta: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  userNameText: { fontSize: 18, fontWeight: '800' },
  memberBadgeText: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editInput: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  saveNickBtn: { width: 36, height: 36, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  cancelNickBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  menuBlock: { borderRadius: 18, borderWidth: 1, marginBottom: 20, overflow: 'hidden' },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
  },
  menuRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  menuIconBox: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  menuCurrencySymbol: { fontSize: 16, fontWeight: '800' },
  menuRowTitle: { fontSize: 14, fontWeight: '700' },
  menuRowSub: { fontSize: 11.5, marginTop: 2 },
  updateBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  updateBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
});
