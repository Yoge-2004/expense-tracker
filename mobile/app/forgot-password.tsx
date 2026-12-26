/**
 * @file forgot-password.tsx
 * @description Single-accent password recovery screen with inline validation errors,
 * live password strength meter, and SignaturePulseMark loading feedback.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../components/ThemedText';
import { PressScale, SignaturePulseMark } from '../components/ui';
import { AmbientAura } from '../components/AmbientAura';
import { ThemeToggleBtn } from '../components/ThemeToggleBtn';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { apiRequest } from '../services/api';
import { readPinWithFingerprint, savedPinEmail } from '../utils/pinVault';
import { getErrorMessage } from '../utils/errorMessage';
import { evaluatePasswordStrength, isValidEmailFormat } from '../utils/smartEntry';
import { Colors, ensureColorContrast, hitSlop, radius, spacing } from '../constants/theme';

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
    void savedPinEmail().then((saved) => {
      if (active) setSavedEmail(saved);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const fingerprintReady =
    step === 'verify' && hasSecurityPin && !!savedEmail && savedEmail === email.trim().toLowerCase();

  const clearError = () => {
    if (inlineError) setInlineError(null);
  };

  const handleInitiateRecovery = async () => {
    const trimmedEmail = email.trim();
    if (!isValidEmailFormat(trimmedEmail)) {
      setInlineError('Enter the email address registered to your account.');
      return;
    }

    setInlineError(null);
    setIsLoading(true);
    try {
      const res = await apiRequest<{ hasSecurityPin?: boolean; emailVerificationEnabled?: boolean }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: trimmedEmail }),
        }
      );

      const pinConfigured = !!res?.hasSecurityPin;
      const emailEnabled = !!res?.emailVerificationEnabled;
      setHasSecurityPin(pinConfigured);
      setIsEmailVerificationEnabled(emailEnabled);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      if (!pinConfigured && !emailEnabled) {
        setInlineError('No recovery PIN is set on this account and email recovery is offline right now.');
        return;
      }
      setStep('verify');
    } catch (e: unknown) {
      setInlineError(getErrorMessage(e, 'Could not start password recovery. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFingerprintReset = async () => {
    if (newPassword.length < 8) {
      setInlineError('Choose a new password (at least 8 characters) first.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setInlineError('Passwords do not match.');
      return;
    }
    const pin = await readPinWithFingerprint();
    if (!pin) {
      setInlineError('Fingerprint wasn’t confirmed. Enter your 6-digit PIN instead.');
      return;
    }
    setCode(pin);
    await handleResetPassword(pin);
  };

  const handleResetPassword = async (codeOverride?: unknown) => {
    const trimmedEmail = email.trim();
    const trimmedCode = (typeof codeOverride === 'string' ? codeOverride : code).trim();

    if (!isValidEmailFormat(trimmedEmail)) {
      setInlineError('Enter your account email address.');
      return;
    }
    if (!/^[0-9]{6}$/.test(trimmedCode)) {
      setInlineError(hasSecurityPin ? 'Enter your 6-digit recovery PIN.' : 'Enter the 6-digit code from your email.');
      return;
    }
    if (newPassword.length < 8) {
      setInlineError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setInlineError('Passwords do not match.');
      return;
    }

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
            <View style={styles.formStack}>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>Registered email</Text>
                <TextInput
                  nativeID="forgot-email"
                  style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('email'), color: c.text }]}
                  placeholder="name@example.com"
                  placeholderTextColor={c.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  value={email}
                  onChangeText={(v) => { setEmail(v); clearError(); }}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {inlineError && (
                <View accessibilityLiveRegion="polite" style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={dangerInk} />
                  <Text style={[styles.errorText, { color: dangerInk }]}>{inlineError}</Text>
                </View>
              )}

              <PressScale
                disabled={isLoading}
                onPress={() => void handleInitiateRecovery()}
                style={[styles.submitBtn, { backgroundColor: c.primary, opacity: isLoading ? 0.72 : 1 }]}
                accessibilityLabel="Continue"
              >
                {isLoading ? (
                  <SignaturePulseMark size="sm" color={c.onPrimary} />
                ) : (
                  <View style={styles.btnInner}>
                    <Text style={[styles.btnText, { color: c.onPrimary }]}>Continue</Text>
                    <Ionicons name="arrow-forward" size={18} color={c.onPrimary} />
                  </View>
                )}
              </PressScale>
            </View>
          ) : (
            <View style={styles.formStack}>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>
                  {hasSecurityPin ? '6-digit Security PIN' : '6-digit verification code'}
                </Text>
                <TextInput
                  nativeID="forgot-code"
                  style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('code'), color: c.text, letterSpacing: 6, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] }]}
                  placeholder="••••••"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={(v) => { setCode(v.replace(/[^0-9]/g, '')); clearError(); }}
                  secureTextEntry={hasSecurityPin}
                  onFocus={() => setFocusedField('code')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>New password</Text>
                <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('newPass') }]}>
                  <TextInput
                    nativeID="forgot-new-password"
                    style={[styles.passwordInput, { color: c.text }]}
                    placeholder="Min 8 characters"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showPassword}
                    value={newPassword}
                    onChangeText={(v) => { setNewPassword(v); clearError(); }}
                    onFocus={() => setFocusedField('newPass')}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable onPress={() => setShowPassword(!showPassword)} hitSlop={hitSlop.md} accessibilityRole="button" style={styles.eyeBtn}>
                    <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
                  </Pressable>
                </View>
                {newPassword.length > 0 && (
                  <View style={styles.strengthWrap}>
                    <View style={styles.strengthBars}>
                      {[1, 2, 3, 4].map((s) => (
                        <View
                          key={s}
                          style={[
                            styles.strengthBar,
                            { backgroundColor: s <= strength.score ? strengthColor : c.trackBg },
                          ]}
                        />
                      ))}
                    </View>
                    <Text style={[styles.strengthLabel, { color: ensureColorContrast(strengthColor, c.bg, 4.5) }]}>
                      {strength.label} · <Text style={{ color: c.textMuted }}>{strength.hint}</Text>
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>Confirm new password</Text>
                <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('confPass') }]}>
                  <TextInput
                    nativeID="forgot-confirm-password"
                    style={[styles.passwordInput, { color: c.text }]}
                    placeholder="Re-enter password"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showConfirmPassword}
                    value={confirmPassword}
                    onChangeText={(v) => { setConfirmPassword(v); clearError(); }}
                    onFocus={() => setFocusedField('confPass')}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable onPress={() => setShowConfirmPassword(!showConfirmPassword)} hitSlop={hitSlop.md} accessibilityRole="button" style={styles.eyeBtn}>
                    <Ionicons name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.rowBetween}>
                <Pressable onPress={() => { setStep('request'); clearError(); }} hitSlop={hitSlop.md} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: c.textMuted }]}>Change email</Text>
                </Pressable>
                {isEmailVerificationEnabled && !hasSecurityPin && (
                  <Pressable onPress={() => void handleInitiateRecovery()} disabled={isLoading} hitSlop={hitSlop.md} accessibilityRole="button">
                    <Text style={[styles.linkText, { color: primaryInk }]}>Resend code</Text>
                  </Pressable>
                )}
              </View>

              {inlineError && (
                <View accessibilityLiveRegion="polite" style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={dangerInk} />
                  <Text style={[styles.errorText, { color: dangerInk }]}>{inlineError}</Text>
                </View>
              )}

              {fingerprintReady && (
                <PressScale
                  disabled={isLoading}
                  onPress={() => void handleFingerprintReset()}
                  style={[styles.altBtn, { backgroundColor: c.cardTotalBg }]}
                  accessibilityLabel="Use fingerprint instead"
                >
                  <Ionicons name="finger-print-outline" size={19} color={linkInk} />
                  <Text style={[styles.altBtnText, { color: linkInk }]}>Use fingerprint instead</Text>
                </PressScale>
              )}

              <PressScale
                disabled={isLoading}
                onPress={() => void handleResetPassword()}
                style={[styles.submitBtn, { backgroundColor: c.primary, opacity: isLoading ? 0.72 : 1 }]}
                accessibilityLabel="Update password"
              >
                {isLoading ? (
                  <SignaturePulseMark size="sm" color={c.onPrimary} />
                ) : (
                  <Text style={[styles.btnText, { color: c.onPrimary }]}>Update password</Text>
                )}
              </PressScale>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.xl },
  inner: { flex: 1, width: '100%', maxWidth: 420, alignSelf: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xxl },
  backCircle: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.md },
  stepDot: { width: 18, height: 3.5, borderRadius: 2 },
  stepText: { fontSize: 12, fontWeight: '600', marginLeft: 4 },
  heroBlock: { marginBottom: 24, gap: 6 },
  title: { fontSize: 34, letterSpacing: -0.9, lineHeight: 39 },
  subtitle: { fontSize: 14.5, lineHeight: 21 },
  formStack: { gap: 16 },
  fieldGroup: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600' },
  inputBox: {
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    fontSize: 15.5,
    fontWeight: '500',
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingLeft: 14,
    paddingRight: 4,
  },
  passwordInput: { flex: 1, fontSize: 15.5, fontWeight: '500', height: '100%' },
  eyeBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  strengthWrap: { gap: 5, marginTop: 2 },
  strengthBars: { flexDirection: 'row', gap: 5 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 11.5, fontWeight: '600' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
  },
  errorText: { flex: 1, fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { fontSize: 13.5, fontWeight: '600' },
  altBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: radius.pill },
  altBtnText: { fontSize: 14.5, fontWeight: '600' },
  submitBtn: { height: 52, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnText: { fontSize: 15.5, fontWeight: '700' },
});
