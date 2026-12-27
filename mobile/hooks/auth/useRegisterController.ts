/**
 * @module hooks/useRegisterController
 * @description State, validation, Google Sign-In, and OTP/direct registration handlers for `RegisterScreen`.
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { apiRequest } from '../../services/api';
import { WORLD_CURRENCIES } from '../../services/currency';
import { performGoogleSignIn } from '../../services/googleAuth';
import { requestNotificationPermissions, scheduleDailyExpenseReminders } from '../../services/notifications/alerts/notifications';
import { getErrorMessage } from '../../utils/errorMessage';
import { evaluatePasswordStrength, isValidEmailFormat, isValidUsernameFormat } from '../../utils/ledger/smartEntry';

/** Encapsulates registration form state, input validation, Google OAuth, and OTP flows. */
export function useRegisterController() {
  const { register, loginWithGoogle, theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [otp, setOtp] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);

  const [isEmailVerificationEnabled, setIsEmailVerificationEnabled] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const selectedCurrItem = WORLD_CURRENCIES.find((item) => item.code === currency) || WORLD_CURRENCIES[0];

  useEffect(() => {
    async function checkAuthConfig() {
      try {
        const config = await apiRequest<{ emailVerificationEnabled?: boolean }>('/auth/config');
        if (config && typeof config.emailVerificationEnabled === 'boolean') {
          setIsEmailVerificationEnabled(config.emailVerificationEnabled);
        }
      } catch {
        setIsEmailVerificationEnabled(false);
      }
    }
    void checkAuthConfig();
  }, []);

  const clearError = () => {
    if (inlineError) setInlineError(null);
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setInlineError(null);
    try {
      Haptics.selectionAsync().catch(() => {});
      const idToken = await performGoogleSignIn();
      if (idToken) {
        await loginWithGoogle(idToken);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Welcome!', 'Google sign-in successful.', undefined, 'success');
      }
    } catch (err: unknown) {
      setInlineError(getErrorMessage(err, 'Google sign-up failed. Please try again.'));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const validateBaseInputs = (): boolean => {
    if (name.trim().length < 2) {
      setInlineError('Enter your name (at least 2 characters).');
      return false;
    }
    if (!isValidUsernameFormat(username)) {
      setInlineError('Username must be 3–30 characters (letters, numbers, dots, or underscores).');
      return false;
    }
    if (!isValidEmailFormat(email)) {
      setInlineError('Enter a valid email address.');
      return false;
    }
    if (password.length < 8) {
      setInlineError('Password must be at least 8 characters.');
      return false;
    }
    if (password !== confirmPassword) {
      setInlineError('Passwords do not match.');
      return false;
    }
    if (securityPin.trim() && !/^[0-9]{6}$/.test(securityPin.trim())) {
      setInlineError('Recovery PIN must be exactly 6 digits (or leave it blank).');
      return false;
    }
    setInlineError(null);
    return true;
  };

  const handleSendOtp = async () => {
    if (!validateBaseInputs()) return;
    setIsLoading(true);
    try {
      await apiRequest('/auth/signup/send-otp', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), name: name.trim() }),
      });
      setOtpSent(true);
      setInlineError(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert('Code sent', `We sent a 6-digit code to ${email.trim()}.`, undefined, 'success');
    } catch (error: unknown) {
      setInlineError(getErrorMessage(error, 'Could not send verification code.'));
    } finally {
      setIsLoading(false);
    }
  };

  const finishRegister = async (otpCode: string) => {
    setIsLoading(true);
    setInlineError(null);
    try {
      await register(name.trim(), username.trim(), email.trim(), password, otpCode, currency, securityPin.trim());
      try {
        const granted = await requestNotificationPermissions();
        if (granted) await scheduleDailyExpenseReminders();
      } catch (e) {
        console.debug('[Register] Notification setup skipped:', e);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert('Welcome aboard', 'Your account is ready. Sign in to get started.', [
        { text: 'Sign in', onPress: () => router.replace('/login') },
      ], 'success');
    } catch (error: unknown) {
      setInlineError(getErrorMessage(error, 'Could not create your account right now. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterDirect = async () => {
    if (!validateBaseInputs()) return;
    await finishRegister('');
  };

  const handleRegisterWithOtp = async () => {
    if (otp.trim().length !== 6) {
      setInlineError('Enter the 6-digit verification code from your email.');
      return;
    }
    await finishRegister(otp.trim());
  };

  return {
    theme, themeColors, router,
    name, setName, username, setUsername, email, setEmail,
    currency, setCurrency, password, setPassword, confirmPassword, setConfirmPassword,
    securityPin, setSecurityPin, otp, setOtp,
    showPassword, setShowPassword, showConfirmPassword, setShowConfirmPassword,
    showCurrencyModal, setShowCurrencyModal,
    isEmailVerificationEnabled, otpSent, setOtpSent,
    isLoading, isGoogleLoading, focusedField, setFocusedField,
    inlineError, strength, selectedCurrItem, clearError,
    handleGoogleSignIn, handleSendOtp, handleRegisterDirect, handleRegisterWithOtp,
  };
}
