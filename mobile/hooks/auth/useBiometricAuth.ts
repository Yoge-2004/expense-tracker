/**
 * @file useBiometricAuth.ts
 * @description Custom React hook encapsulating Face ID / Fingerprint hardware detection,
 * secure biometric credential persistence, biometric unlock verification, and toggle lifecycle.
 */
import { useState, useCallback } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
import {
  ApiError,
  apiRequest,
  isJwtExpired,
  safeStorageDelete,
  safeStorageGet,
  safeStorageSet,
  saveSession,
} from '../../services/api';

interface UseBiometricAuthParams {
  token: string | null;
  userId: string | null;
  userName: string | null;
  onSessionRestored: (savedToken: string, savedUserId: string, savedName: string) => void;
}

export function useBiometricAuth({
  token,
  userId,
  userName,
  onSessionRestored,
}: UseBiometricAuthParams) {
  const [isBiometricsAvailable, setIsBiometricsAvailable] = useState(false);
  const [isBiometricEnabled, setIsBiometricEnabled] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Biometrics');
  const [biometricIcon, setBiometricIcon] = useState<'scan-outline' | 'finger-print-outline'>('finger-print-outline');

  /** Removes the biometric unlock credential and preference completely. */
  const clearBiometricCredentials = useCallback(async () => {
    await Promise.all([
      safeStorageDelete('biometric_saved_token'),
      safeStorageDelete('biometric_saved_userId'),
      safeStorageDelete('biometric_saved_name'),
      safeStorageDelete('biometric_enabled'),
    ]);
    setIsBiometricEnabled(false);
  }, []);

  /**
   * Stores a separate credential for biometric unlock.
   * Called only after the user explicitly enables biometrics.
   */
  const saveBiometricCredentials = useCallback(async (jwtToken: string, uid: string, name: string) => {
    try {
      await safeStorageSet('biometric_saved_token', jwtToken);
      await safeStorageSet('biometric_saved_userId', uid);
      await safeStorageSet('biometric_saved_name', name || 'User');
      await safeStorageSet('biometric_enabled', 'true');
      setIsBiometricEnabled(true);
    } catch (e) {
      console.warn('[AuthContext] Could not store biometric credentials:', e);
      throw e;
    }
  }, []);

  const checkBiometricsSupport = useCallback(async () => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      setIsBiometricsAvailable(hasHardware && isEnrolled);
      if (hasHardware && typeof LocalAuthentication.supportedAuthenticationTypesAsync === 'function') {
        const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
        const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
        const hasFinger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
        if (hasFace && hasFinger) {
          setBiometricLabel('Face or Fingerprint');
          setBiometricIcon('finger-print-outline');
        } else if (hasFace) {
          setBiometricLabel('Face Unlock');
          setBiometricIcon('scan-outline');
        } else if (hasFinger) {
          setBiometricLabel('Fingerprint');
          setBiometricIcon('finger-print-outline');
        }
      }

      const savedPref = await safeStorageGet('biometric_enabled');
      const savedToken = await safeStorageGet('biometric_saved_token');
      const savedUserId = await safeStorageGet('biometric_saved_userId');
      if (savedToken && isJwtExpired(savedToken)) {
        await clearBiometricCredentials();
        return;
      }
      setIsBiometricEnabled(savedPref === 'true' && !!savedToken && !!savedUserId);
    } catch (e) {
      console.warn('[AuthContext] Error checking biometrics support:', e);
    }
  }, [clearBiometricCredentials]);

  const loginWithBiometrics = useCallback(async (): Promise<boolean> => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) return false;

      const savedToken = await safeStorageGet('biometric_saved_token');
      const savedUserId = await safeStorageGet('biometric_saved_userId');
      const savedName = await safeStorageGet('biometric_saved_name');
      const savedPref = await safeStorageGet('biometric_enabled');

      if (savedPref !== 'true' || !savedToken || !savedUserId) return false;
      if (isJwtExpired(savedToken)) {
        await clearBiometricCredentials();
        return false;
      }

      const authRes = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Expense Tracker',
        fallbackLabel: 'Use password',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
        biometricsSecurityLevel: 'weak',
      });

      if (!authRes.success) return false;

      // Verify saved credential is still accepted by the backend when online so revoked sessions don't loop.
      try {
        await apiRequest(`/users/${savedUserId}`, {
          headers: { Authorization: `Bearer ${savedToken}` },
          skipAuthRedirect: true,
          skipCache: true,
        });
      } catch (verifyErr) {
        if (verifyErr instanceof ApiError && (verifyErr.status === 401 || verifyErr.status === 403)) {
          await clearBiometricCredentials();
          throw new Error('Saved biometric session expired or was revoked. Please sign in with your password once.');
        }
      }

      const displayName = savedName || 'User';
      await saveSession(savedToken, savedUserId, displayName);
      onSessionRestored(savedToken, savedUserId, displayName);
      return true;
    } catch (e) {
      if (e instanceof Error && e.message.includes('revoked')) {
        throw e;
      }
      console.warn('[AuthContext] Biometric login error:', e);
      return false;
    }
  }, [clearBiometricCredentials, onSessionRestored]);

  const toggleBiometrics = useCallback(async (enabled: boolean): Promise<boolean> => {
    try {
      if (enabled) {
        if (!token || !userId) return false;

        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const isEnrolled = await LocalAuthentication.isEnrolledAsync();
        if (!hasHardware || !isEnrolled) return false;

        const authRes = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Confirm biometrics to enable quick unlock',
          biometricsSecurityLevel: 'weak',
        });
        if (!authRes.success) return false;

        await saveBiometricCredentials(token, userId, userName || 'User');
        return true;
      }

      await clearBiometricCredentials();
      return true;
    } catch (e) {
      console.warn('[AuthContext] Error toggling biometrics:', e);
      return false;
    }
  }, [token, userId, userName, saveBiometricCredentials, clearBiometricCredentials]);

  return {
    isBiometricsAvailable,
    isBiometricEnabled,
    biometricLabel,
    biometricIcon,
    checkBiometricsSupport,
    saveBiometricCredentials,
    clearBiometricCredentials,
    loginWithBiometrics,
    toggleBiometrics,
  };
}
