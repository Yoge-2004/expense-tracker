/**
 * @file forgot-password.tsx
 * @description Single-accent password recovery screen with inline validation errors,
 * live password strength meter, and SignaturePulseMark loading feedback.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../components/primitives/ThemedText';
import { PressScale } from '../components/ui';
import { AmbientAura } from '../components/primitives/AmbientAura';
import { ThemeToggleBtn } from '../components/theme-studio/ThemeToggleBtn';
import { ForgotPasswordRequestStep } from '../components/auth/recovery/ForgotPasswordRequestStep';
import { ForgotPasswordVerifyStep } from '../components/auth/recovery/ForgotPasswordVerifyStep';
import { forgotPasswordStyles as styles } from '../components/auth/recovery/forgotPasswordStyles';
import { useAuth } from '../context/auth/AuthContext';
import { useAlert } from '../context/alert/AlertContext';
import { apiRequest } from '../services/api';
import { readPinWithFingerprint, savedPinEmail } from '../utils/pinVault';
import { getErrorMessage } from '../utils/errorMessage';
import { evaluatePasswordStrength, isValidEmailFormat } from '../utils/ledger/smartEntry';
import { Colors, ensureColorContrast, hitSlop } from '../constants/theme';

/** Two-step password recovery screen handling OTP dispatch and verified password reset. */
export default function ForgotPasswordScreen() {
  const { theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const c = themeColors || Colors[theme];
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);
  const linkInk = ensureColorContrast(c.highlight, c.bg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSecurityPin, setHasSecurityPin] = useState(false);
  const [isEmailVerificationEnabled, setIsEmailVerificationEnabled] = useState(false);
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const strengthColor = c[strength.toneKey];

  useEffect(() => {
    let active = true;
    void savedPinEmail()
      .then((saved) => { if (active) setSavedEmail(saved); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const fingerprintReady =
    step === 'verify' && hasSecurityPin && !!savedEmail && savedEmail === email.trim().toLowerCase();

  const clearError = () => { if (inlineError) setInlineError(null); };

  const handleInitiateRecovery = async () => {
    const trimmedEmail = email.trim();
    if (!isValidEmailFormat(trimmedEmail)) {
      return setInlineError('Enter the email address registered to your account.');
    }

    setInlineError(null);
    setIsLoading(true);
    try {
      const res = await apiRequest<{ hasSecurityPin?: boolean; emailVerificationEnabled?: boolean }>(
        '/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email: trimmedEmail }) }
      );
      const pinConfigured = !!res?.hasSecurityPin;
      const emailEnabled = !!res?.emailVerificationEnabled;
      setHasSecurityPin(pinConfigured);
      setIsEmailVerificationEnabled(emailEnabled);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      if (!pinConfigured && !emailEnabled) {
        return setInlineError('No recovery PIN is set on this account and email recovery is offline right now.');
      }
      setStep('verify');
    } catch (e: unknown) {
      setInlineError(getErrorMessage(e, 'Could not start password recovery. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFingerprintReset = async () => {
    if (newPassword.length < 8) return setInlineError('Choose a new password (at least 8 characters) first.');
    if (newPassword !== confirmPassword) return setInlineError('Passwords do not match.');
    const pin = await readPinWithFingerprint();
    if (!pin) return setInlineError('Fingerprint wasn’t confirmed. Enter your 6-digit PIN instead.');
    setCode(pin);
    await handleResetPassword(pin);
  };

  const handleResetPassword = async (codeOverride?: unknown) => {
    const trimmedEmail = email.trim();
    const trimmedCode = (typeof codeOverride === 'string' ? codeOverride : code).trim();

    if (!isValidEmailFormat(trimmedEmail)) return setInlineError('Enter your account email address.');
    if (!/^[0-9]{6}$/.test(trimmedCode)) {
      return setInlineError(hasSecurityPin ? 'Enter your 6-digit recovery PIN.' : 'Enter the 6-digit code from your email.');
    }
    if (newPassword.length < 8) return setInlineError('New password must be at least 8 characters.');
    if (newPassword !== confirmPassword) return setInlineError('Passwords do not match.');

    setInlineError(null);
    setIsLoading(true);
    try {
      await apiRequest('/auth/reset-password', {
        method: 'PUT',
        body: JSON.stringify({
          email: trimmedEmail,
          securityPin: trimmedCode,
          otp: trimmedCode,
          newPassword,
        }),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert('Password updated', 'Sign in with your new password to continue.', [
        { text: 'Sign in', onPress: () => router.replace('/login') },
      ], 'success');
    } catch (e: unknown) {
      setInlineError(getErrorMessage(e, 'Could not update password. Double-check your PIN or code.'));
    } finally {
      setIsLoading(false);
    }
  };

  const fieldBorder = (field: string) => (focusedField === field ? c.primary : 'transparent');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: c.bg }]}
    >
      <AmbientAura />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top + 14, 24), paddingBottom: Math.max(insets.bottom + 24, 32) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.inner}>
          <View style={styles.topBar}>
            <PressScale
              onPress={() => router.replace('/login')}
              hitSlop={hitSlop.md}
              accessibilityLabel="Back to Sign in"
              style={[styles.backCircle, { backgroundColor: c.card }]}
            >
              <Ionicons name="arrow-back" size={18} color={c.text} />
            </PressScale>
            <ThemeToggleBtn />
          </View>

          <View style={styles.stepRow}>
            <View style={[styles.stepDot, { backgroundColor: c.primary }]} />
            <View style={[styles.stepDot, { backgroundColor: step === 'verify' ? c.primary : c.trackBg }]} />
            <Text style={[styles.stepText, { color: c.textMuted }]} numeric>
              Step {step === 'request' ? '1' : '2'} of 2
            </Text>
          </View>

          <View style={styles.heroBlock}>
            <Text display style={[styles.title, { color: c.text }]}>
              {step === 'request' ? 'Reset password' : 'Choose a new password'}
            </Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              {step === 'request'
                ? 'Enter your account email to verify with your Security PIN or OTP.'
                : hasSecurityPin
                  ? 'Enter your 6-digit Security PIN below.'
                  : 'Enter the 6-digit code sent to your email.'}
            </Text>
          </View>

          {step === 'request' ? (
            <ForgotPasswordRequestStep
              colors={c}
              dangerInk={dangerInk}
              email={email}
              inlineError={inlineError}
              isLoading={isLoading}
              fieldBorder={fieldBorder}
              onChangeEmail={(v) => { setEmail(v); clearError(); }}
              onFocusField={setFocusedField}
              onSubmit={() => void handleInitiateRecovery()}
            />
          ) : (
            <ForgotPasswordVerifyStep
              colors={c}
              primaryInk={primaryInk}
              linkInk={linkInk}
              dangerInk={dangerInk}
              hasSecurityPin={hasSecurityPin}
              isEmailVerificationEnabled={isEmailVerificationEnabled}
              fingerprintReady={fingerprintReady}
              isLoading={isLoading}
              code={code}
              newPassword={newPassword}
              confirmPassword={confirmPassword}
              showPassword={showPassword}
              showConfirmPassword={showConfirmPassword}
              inlineError={inlineError}
              strength={strength}
              strengthColor={strengthColor}
              fieldBorder={fieldBorder}
              onChangeCode={(v) => { setCode(v.replace(/[^0-9]/g, '')); clearError(); }}
              onChangeNewPassword={(v) => { setNewPassword(v); clearError(); }}
              onChangeConfirmPassword={(v) => { setConfirmPassword(v); clearError(); }}
              onToggleShowPassword={() => setShowPassword(!showPassword)}
              onToggleShowConfirmPassword={() => setShowConfirmPassword(!showConfirmPassword)}
              onFocusField={setFocusedField}
              onChangeEmail={() => { setStep('request'); clearError(); }}
              onResendCode={() => void handleInitiateRecovery()}
              onFingerprintReset={() => void handleFingerprintReset()}
              onSubmitReset={() => void handleResetPassword()}
            />
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
