/**
 * @file useProfileController.ts
 * @description State, effects, and action handlers for the Profile & Settings screen.
 * Encapsulates profile mutations, avatar uploads, PIN vault management, update checks,
 * account deletion, and desktop keyboard shortcuts, while delegating alert/SMS capture
 * controls to `useProfileAlertsAndCapture` (SRP).
 */

import React, { useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import * as DocumentPicker from 'expo-document-picker';
import { useAuth } from '../context/AuthContext';
import { useUpdate } from '../context/UpdateContext';
import { useAlert } from '../context/AlertContext';
import { useWindowSizeClass } from './useWindowSizeClass';
import { useKeyboardShortcuts, useCursorPreference } from './useDesktopInteractions';
import { useProfileAlertsAndCapture } from './profile/useProfileAlertsAndCapture';
import { apiRequest, ApiError, checkServerHealth } from '../services/api';
import { WORLD_CURRENCIES } from '../services/currency';
import { Colors } from '../constants/theme';
import { savedPinEmail, savePinForFingerprint } from '../utils/pinVault';
import { PinChangeCredential } from '../components/profile/SecurityPinModal';
import { checkForAppUpdate, AppReleaseInfo, DISPLAY_VERSION } from '../services/appUpdate';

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
  const [settingsTab, setSettingsTab] = useState<'all' | 'appearance' | 'capture' | 'security' | 'app'>('all');
  const { cursorOption } = useCursorPreference();

  const alertsAndCapture = useProfileAlertsAndCapture({ userId, showAlert });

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
        type: ['image/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }
      const asset = res.assets[0];
      if (asset.size && asset.size > 5 * 1024 * 1024) {
        showAlert('File Too Large', 'Please select an image smaller than 5MB.', undefined, 'warning');
        return;
      }
      setIsSavingAvatar(true);
      const formData = new FormData();
      const webFile = asset.file;
      if (Platform.OS === 'web' && webFile) {
        formData.append('file', webFile);
      } else {
        const filePayload = {
          uri: asset.uri,
          name: asset.name || 'avatar.jpg',
          type: asset.mimeType || 'image/jpeg',
        };
        formData.append('file', filePayload as unknown as Blob);
      }
      await apiRequest<{ profilePictureUrl: string; message: string }>(
        `/users/${userId}/avatar`,
        {
          method: 'POST',
          body: formData,
        }
      );
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      showAlert(
        'Profile Picture Updated',
        'Your profile picture has been updated from your device and synced.',
        undefined,
        'success'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not upload photo from device.';
      showAlert('Upload Failed', msg, undefined, 'error');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleSaveAvatar = async (cleanUrl: string) => {
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      showAlert(
        'Invalid URL',
        'Please enter a valid web image URL (starting with https://).',
        undefined,
        'warning'
      );
      return;
    }
    if (cleanUrl.length > 512) {
      showAlert('URL Too Long', 'Profile image URL cannot exceed 512 characters.', undefined, 'warning');
      return;
    }
    setIsSavingAvatar(true);
    try {
      await updateUserProfile({ profilePictureUrl: cleanUrl });
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      showAlert(
        'Profile Picture Updated',
        cleanUrl
          ? 'Your new profile picture has been synced and applied.'
          : 'Profile picture has been reset to default monogram.',
        undefined,
        'success'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not save profile picture.';
      showAlert('Update Failed', msg, undefined, 'error');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  const handleClearAvatar = async () => {
    setIsSavingAvatar(true);
    try {
      if (userId) {
        try {
          await apiRequest(`/users/${userId}/avatar`, { method: 'DELETE' });
        } catch {
          await updateUserProfile({ profilePictureUrl: '' });
        }
      } else {
        await updateUserProfile({ profilePictureUrl: '' });
      }
      await refreshUserProfile();
      setShowAvatarModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { });
      showAlert(
        'Avatar Removed',
        'Your profile picture has been reset to the default monogram.',
        undefined,
        'info'
      );
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not reset avatar.';
      showAlert('Reset Failed', msg, undefined, 'error');
    } finally {
      setIsSavingAvatar(false);
    }
  };

  // Delete account typed confirmation state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const currItem = WORLD_CURRENCIES.find((item) => item.code === currency);

  /** Updates user display name with validation. */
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

  const handleCancelEditNickname = () => {
    setNickname(userName || '');
    setIsEditing(false);
  };

  /** Executes permanent account deletion once confirmed. */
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
    ...alertsAndCapture,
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
    handlePickLocalAvatar,
    handleRetryProfile,
    handleSaveAvatar,
    handleSaveNickname,
    handleSavePin,
    hasSecurityPin,
    insets,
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
    retryingProfile,
    setAutoUpdateEnabled,
    setEnableFingerprintOnSave,
    setFingerprintResetEnabled,
    setIsEditing,
    setNickname,
    setSettingsTab,
    setShowAboutModal,
    setShowAvatarModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowDeleteModal,
    setShowHelpModal,
    setShowPinModal,
    setShowReportModal,
    setShowThemeStudioModal,
    settingsTab,
    showAboutModal,
    showAlert,
    showAvatarModal,
    showCategoryModal,
    showCurrencyModal,
    showCursorModal,
    showDeleteModal,
    showHelpModal,
    showPinModal,
    showReportModal,
    showThemeStudioModal,
    toggleBiometrics,
    toggleTheme,
    updateCurrency,
    updateInfo,
    userName,
  };
}
