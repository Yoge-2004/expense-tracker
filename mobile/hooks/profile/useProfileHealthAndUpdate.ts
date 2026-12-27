/**
 * @file useProfileHealthAndUpdate.ts
 * @description Manages backend connectivity checks, retry actions, and app release update checks
 * for the Profile & Settings screen.
 */

import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { ApiError, checkServerHealth } from '../../services/api';
import { checkForAppUpdate, AppReleaseInfo, DISPLAY_VERSION } from '../../services/appUpdate';

type ShowAlertFn = (
  title: string,
  message?: string,
  buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

export interface UseProfileHealthAndUpdateParams {
  showAlert: ShowAlertFn;
  onOpenAboutModal: () => void;
}

/** Hook encapsulating server health polling, manual retry, and release update checks. */
export function useProfileHealthAndUpdate({
  showAlert,
  onOpenAboutModal,
}: UseProfileHealthAndUpdateParams) {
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
        void checkForAppUpdate().then((info) => setUpdateInfo(info)).catch(() => {});
      }
    } finally {
      setRetryingProfile(false);
    }
  };

  useEffect(() => {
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
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleCheckUpdate = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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
            { text: 'Update Now', onPress: onOpenAboutModal },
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

  return {
    updateInfo,
    checkingUpdate,
    isOffline,
    retryingProfile,
    handleRetryProfile,
    handleCheckUpdate,
  };
}
