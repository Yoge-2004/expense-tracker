/**
 * @file useProfileController.ts
 * @description State, effects, and action handlers for the Profile & Settings screen.
 * Composes focused sub-hooks for alerts/capture, avatar management, security PIN vault,
 * and server health/update checks while handling nickname edits, account deletion, and shortcuts.
 */

import { useMemo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScreenFocused } from '../useScreenFocused';
import { useAuth } from '../../context/auth/AuthContext';
import { useUpdate } from '../../context/update/UpdateContext';
import { useAlert } from '../../context/alert/AlertContext';
import { useWindowSizeClass } from '../desktop/useWindowSizeClass';
import { useKeyboardShortcuts, useCursorPreference } from '../desktop/useDesktopInteractions';
import { useProfileAlertsAndCapture } from './useProfileAlertsAndCapture';
import { useProfileAvatarActions } from './useProfileAvatarActions';
import { useProfileSecurityPin } from './useProfileSecurityPin';
import { useProfileHealthAndUpdate } from './useProfileHealthAndUpdate';
import { apiRequest, ApiError } from '../../services/api';
import { WORLD_CURRENCIES } from '../../services/currency';
import { Colors } from '../../constants/theme';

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
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'all' | 'appearance' | 'capture' | 'security' | 'app'>('all');
  const { cursorOption } = useCursorPreference();

  const alertsAndCapture = useProfileAlertsAndCapture({ userId, showAlert });
  const avatarActions = useProfileAvatarActions({
    userId,
    showAlert,
    updateUserProfile,
    refreshUserProfile,
  });
  const securityPin = useProfileSecurityPin({ userId, showAlert });
  const healthAndUpdate = useProfileHealthAndUpdate({
    showAlert,
    onOpenAboutModal: () => setShowAboutModal(true),
  });

  const currItem = WORLD_CURRENCIES.find((item) => item.code === currency);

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

  const isScreenFocused = useScreenFocused();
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
    ...avatarActions,
    ...securityPin,
    ...healthAndUpdate,
    autoUpdateConfig,
    c,
    canInstallPackages,
    contentPadding,
    currItem,
    currency,
    cursorOption,
    handleCancelEditNickname,
    handleExecuteDeleteAccount,
    handleSaveNickname,
    insets,
    isAtLeastExpanded,
    isAtLeastLarge,
    isBiometricEnabled,
    isBiometricsAvailable,
    isDeletingAccount,
    isEditing,
    isLargeScreen,
    isLight,
    logout,
    nickname,
    openUnknownAppsSettings,
    profilePicture,
    setAutoUpdateEnabled,
    setIsEditing,
    setNickname,
    setSettingsTab,
    setShowAboutModal,
    setShowCategoryModal,
    setShowCurrencyModal,
    setShowCursorModal,
    setShowDeleteModal,
    setShowHelpModal,
    setShowReportModal,
    setShowThemeStudioModal,
    settingsTab,
    showAboutModal,
    showAlert,
    showCategoryModal,
    showCurrencyModal,
    showCursorModal,
    showDeleteModal,
    showHelpModal,
    showReportModal,
    showThemeStudioModal,
    toggleBiometrics,
    toggleTheme,
    updateCurrency,
    userName,
  };
}
