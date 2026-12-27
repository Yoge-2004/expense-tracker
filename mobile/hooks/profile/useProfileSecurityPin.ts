/**
 * @file useProfileSecurityPin.ts
 * @description Manages 6-digit recovery PIN status, biometric vault linkage,
 * and PIN save/update flow for the Profile & Settings screen.
 */

import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { apiRequest, ApiError } from '../../services/api';
import { savedPinEmail, savePinForFingerprint } from '../../utils/pinVault';
import { PinChangeCredential } from '../../components/profile/modals/SecurityPinModal';

type ShowAlertFn = (
  title: string,
  message?: string,
  buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

export interface UseProfileSecurityPinParams {
  userId: string | null;
  showAlert: ShowAlertFn;
}

/** Hook encapsulating security PIN configuration and fingerprint vault sync. */
export function useProfileSecurityPin({ userId, showAlert }: UseProfileSecurityPinParams) {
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

  useEffect(() => {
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
            .catch(() => {});
        }
      })
      .catch(() => {});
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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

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

  return {
    showPinModal,
    setShowPinModal,
    hasSecurityPin,
    fingerprintResetEnabled,
    setFingerprintResetEnabled,
    setEnableFingerprintOnSave,
    closePinModal,
    handleSavePin,
  };
}
