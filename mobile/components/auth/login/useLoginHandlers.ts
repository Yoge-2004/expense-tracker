/**
 * @file useLoginHandlers.ts
 * @description State and authentication action handlers for LoginScreen
 * (email/password, Google OAuth2, biometric unlock, and local vault export).
 */

import { useState, useEffect, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../../context/auth/AuthContext';
import { useAlert } from '../../../context/alert/AlertContext';
import { exportAllDeviceCopies, listDeviceUserIds } from '../../../services/ledgerVault';
import { ApiError } from '../../../services/api';
import { performGoogleSignIn } from '../../../services/googleAuth';
import { getErrorMessage } from '../../../utils/errorMessage';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
}

export function useLoginHandlers() {
  const {
    login,
    loginWithGoogle,
    loginWithBiometrics,
    isBiometricsAvailable,
    isBiometricEnabled,
    biometricLabel,
    biometricIcon,
    theme,
    themeColors,
  } = useAuth();
  const { showAlert } = useAlert();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [deviceCopies, setDeviceCopies] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isBioLoading, setIsBioLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    void listDeviceUserIds().then((ids) => setDeviceCopies(ids.length));
  }, []);

  const handleBiometricSignIn = useCallback(async () => {
    setIsBioLoading(true);
    setInlineError(null);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const ok = await loginWithBiometrics();
      if (ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        setInlineError('Biometrics could not be verified. Sign in with your password once to enable unlock.');
      }
    } catch (err: unknown) {
      setInlineError(getErrorMessage(err, 'Unable to authenticate with biometrics.'));
    } finally {
      setIsBioLoading(false);
    }
  }, [loginWithBiometrics]);

  const handleGoogleSignIn = useCallback(async () => {
    setIsGoogleLoading(true);
    setInlineError(null);
    try {
      Haptics.selectionAsync().catch(() => {});
      const idToken = await performGoogleSignIn();
      if (idToken) {
        await loginWithGoogle(idToken, rememberMe);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } catch (err: unknown) {
      setInlineError(getErrorMessage(err, 'Google sign-in failed.'));
    } finally {
      setIsGoogleLoading(false);
    }
  }, [loginWithGoogle, rememberMe]);

  const handleLogin = useCallback(async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setInlineError('Enter your email address.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setInlineError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setInlineError('Enter your password.');
      return;
    }

    setInlineError(null);
    setIsLoading(true);
    try {
      await login(cleanEmail, password, rememberMe);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (error: unknown) {
      const isApiErr = error instanceof ApiError;
      if (isApiErr && error.code === 'NETWORK_OFFLINE') {
        setInlineError('Unable to reach server. Check your connection.');
      } else if (isApiErr && error.code === 'TIMEOUT') {
        setInlineError('Request timed out. Try again.');
      } else if (isApiErr && error.status === 401) {
        setInlineError('Incorrect email or password.');
      } else {
        setInlineError(getErrorMessage(error, 'Sign in failed. Try again.'));
      }
    } finally {
      setIsLoading(false);
    }
  }, [email, password, rememberMe, login]);

  const handleExportDeviceCopies = useCallback(async () => {
    try {
      const r = await exportAllDeviceCopies();
      showAlert(
        r.files ? 'Copy saved' : 'Nothing to save',
        r.files
          ? `${r.records.toLocaleString()} records from this phone were saved to ${r.files} file(s).`
          : 'No saved data was found on this phone.'
      );
    } catch (e: unknown) {
      showAlert('Could not save', getErrorMessage(e, 'Please try again.'));
    }
  }, [showAlert]);

  const toggleRememberMe = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    setRememberMe((prev) => !prev);
  }, []);

  return {
    theme,
    themeColors,
    isBiometricsAvailable,
    isBiometricEnabled,
    biometricLabel,
    biometricIcon,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    setShowPassword,
    rememberMe,
    toggleRememberMe,
    deviceCopies,
    isLoading,
    isGoogleLoading,
    isBioLoading,
    focusedField,
    setFocusedField,
    inlineError,
    setInlineError,
    handleLogin,
    handleGoogleSignIn,
    handleBiometricSignIn,
    handleExportDeviceCopies,
  };
}
