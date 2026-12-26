/**
 * @file register.tsx
 * @description Single-accent account creation screen with inline field errors, live password
 * strength feedback, AnimatedSheetModal currency picker, and SignaturePulseMark loading states.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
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
import { RegisterCurrencyModal } from '../components/auth/RegisterCurrencyModal';
import { registerStyles as styles } from '../components/auth/registerStyles';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { apiRequest } from '../services/api';
import { WORLD_CURRENCIES } from '../services/currency';
import { performGoogleSignIn } from '../services/googleAuth';
import { requestNotificationPermissions, scheduleDailyExpenseReminders } from '../services/notifications';
import { getErrorMessage } from '../utils/errorMessage';
import { evaluatePasswordStrength, isValidEmailFormat, isValidUsernameFormat } from '../utils/smartEntry';
import { Colors, ensureColorContrast, hitSlop } from '../constants/theme';

/** Account registration screen with live username availability checks and email OTP verification. */
export default function RegisterScreen() {
  const { register, loginWithGoogle, theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const c = themeColors || Colors[theme];
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);
  const insets = useSafeAreaInsets();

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
  const strengthColor = c[strength.toneKey];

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

  const fieldBorder = (field: string) => (focusedField === field ? c.primary : 'transparent');
  const selectedCurrItem = WORLD_CURRENCIES.find((item) => item.code === currency) || WORLD_CURRENCIES[0];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: c.bg }]}
    >
      <AmbientAura />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 14, 24),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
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

          <View style={styles.heroBlock}>
            <Text display style={[styles.title, { color: c.text }]}>
              {isEmailVerificationEnabled && otpSent ? 'Verify email' : 'Create account'}
            </Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              {isEmailVerificationEnabled && otpSent
                ? `Enter the 6-digit code sent to ${email.trim()}.`
                : 'Track spending, goals, and bills in under a minute.'}
            </Text>
          </View>

          {(!isEmailVerificationEnabled || !otpSent) ? (
            <View style={styles.formStack}>
              <PressScale
                disabled={isGoogleLoading}
                onPress={() => void handleGoogleSignIn()}
                accessibilityLabel="Sign up with Google"
                style={[styles.altBtn, { backgroundColor: c.card }]}
              >
                {isGoogleLoading ? (
                  <SignaturePulseMark size="sm" color={primaryInk} />
                ) : (
                  <>
                    <Ionicons name="logo-google" size={18} color={c.text} />
                    <Text style={[styles.altBtnText, { color: c.text }]}>Continue with Google</Text>
                  </>
                )}
              </PressScale>

              <View style={styles.dividerRow}>
                <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
                <Text style={[styles.dividerText, { color: c.textMuted }]}>or email</Text>
                <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>Full name</Text>
                <TextInput
                  nativeID="reg-name"
                  style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('name'), color: c.text }]}
                  placeholder="Asha Rao"
                  placeholderTextColor={c.textMuted}
                  autoComplete="name"
                  value={name}
                  onChangeText={(v) => { setName(v); clearError(); }}
                  onFocus={() => setFocusedField('name')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={styles.row2}>
                <View style={[styles.fieldGroup, styles.half]}>
                  <Text style={[styles.label, { color: c.text }]}>Username</Text>
                  <TextInput
                    nativeID="reg-username"
                    style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('username'), color: c.text }]}
                    placeholder="asha_rao"
                    placeholderTextColor={c.textMuted}
                    autoCapitalize="none"
                    value={username}
                    onChangeText={(val) => {
                      setUsername(val.toLowerCase().replace(/[^a-z0-9_.]/g, ''));
                      clearError();
                    }}
                    onFocus={() => setFocusedField('username')}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>

                <View style={[styles.fieldGroup, styles.half]}>
                  <Text style={[styles.label, { color: c.text }]}>Currency</Text>
                  <PressScale
                    onPress={() => setShowCurrencyModal(true)}
                    accessibilityLabel="Select currency"
                    style={[styles.currBox, { backgroundColor: c.inputBg }]}
                  >
                    <Text style={[styles.currText, { color: c.text }]}>
                      {selectedCurrItem.flag} {selectedCurrItem.code} ({selectedCurrItem.symbol})
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={c.textMuted} />
                  </PressScale>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>Email</Text>
                <TextInput
                  nativeID="reg-email"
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

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>Password</Text>
                <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('password') }]}>
                  <TextInput
                    nativeID="reg-password"
                    style={[styles.passwordInput, { color: c.text }]}
                    placeholder="Min 8 characters"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={(v) => { setPassword(v); clearError(); }}
                    onFocus={() => setFocusedField('password')}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={hitSlop.md}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                    style={styles.eyeBtn}
                  >
                    <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
                  </Pressable>
                </View>
                {password.length > 0 && (
                  <View style={styles.strengthWrap}>
                    <View style={styles.strengthBars}>
                      {[1, 2, 3, 4].map((step) => (
                        <View
                          key={step}
                          style={[
                            styles.strengthBar,
                            { backgroundColor: step <= strength.score ? strengthColor : c.trackBg },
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
                <Text style={[styles.label, { color: c.text }]}>Confirm password</Text>
                <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('confirmPassword') }]}>
                  <TextInput
                    nativeID="reg-confirm-password"
                    style={[styles.passwordInput, { color: c.text }]}
                    placeholder="Re-enter password"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showConfirmPassword}
                    value={confirmPassword}
                    onChangeText={(v) => { setConfirmPassword(v); clearError(); }}
                    onFocus={() => setFocusedField('confirmPassword')}
                    onBlur={() => setFocusedField(null)}
                  />
                  <Pressable
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                    hitSlop={hitSlop.md}
                    accessibilityRole="button"
                    accessibilityLabel={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    style={styles.eyeBtn}
                  >
                    <Ionicons name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.label, { color: c.text }]}>6-digit recovery PIN</Text>
                  <Text style={[styles.optionalTag, { color: primaryInk }]}>Optional</Text>
                </View>
                <TextInput
                  nativeID="reg-pin"
                  style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('securityPin'), color: c.text, letterSpacing: 4, fontVariant: ['tabular-nums'] }]}
                  placeholder="••••••"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  value={securityPin}
                  onChangeText={(val) => {
                    setSecurityPin(val.replace(/[^0-9]/g, ''));
                    clearError();
                  }}
                  onFocus={() => setFocusedField('securityPin')}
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
                onPress={() => void (isEmailVerificationEnabled ? handleSendOtp() : handleRegisterDirect())}
                style={[styles.primaryBtn, { backgroundColor: c.primary, opacity: isLoading ? 0.72 : 1 }]}
                accessibilityLabel="Create account"
              >
                {isLoading ? (
                  <SignaturePulseMark size="sm" color={c.onPrimary} />
                ) : (
                  <View style={styles.btnInner}>
                    <Text style={[styles.btnText, { color: c.onPrimary }]}>
                      {isEmailVerificationEnabled ? 'Send verification code' : 'Create account'}
                    </Text>
                    <Ionicons name="arrow-forward" size={18} color={c.onPrimary} />
                  </View>
                )}
              </PressScale>
            </View>
          ) : (
            <View style={styles.formStack}>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: c.text }]}>Verification code</Text>
                <TextInput
                  nativeID="reg-otp"
                  style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('otp'), color: c.text, letterSpacing: 6, fontSize: 22, fontWeight: '700' }]}
                  placeholder="123456"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={otp}
                  onChangeText={(v) => { setOtp(v); clearError(); }}
                  onFocus={() => setFocusedField('otp')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={styles.rowBetween}>
                <Pressable onPress={() => setOtpSent(false)} hitSlop={hitSlop.md} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: c.textMuted }]}>Edit details</Text>
                </Pressable>
                <Pressable onPress={() => void handleSendOtp()} disabled={isLoading} hitSlop={hitSlop.md} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: primaryInk }]}>Resend code</Text>
                </Pressable>
              </View>

              {inlineError && (
                <View accessibilityLiveRegion="polite" style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
                  <Ionicons name="alert-circle-outline" size={16} color={dangerInk} />
                  <Text style={[styles.errorText, { color: dangerInk }]}>{inlineError}</Text>
                </View>
              )}

              <PressScale
                disabled={isLoading}
                onPress={() => void handleRegisterWithOtp()}
                style={[styles.primaryBtn, { backgroundColor: c.primary, opacity: isLoading ? 0.72 : 1 }]}
                accessibilityLabel="Verify and create account"
              >
                {isLoading ? (
                  <SignaturePulseMark size="sm" color={c.onPrimary} />
                ) : (
                  <Text style={[styles.btnText, { color: c.onPrimary }]}>Verify &amp; create account</Text>
                )}
              </PressScale>
            </View>
          )}

          <View style={[styles.footer, { borderTopColor: c.border }]}>
            <Text style={[styles.footerText, { color: c.textMuted }]}>Already have an account?</Text>
            <PressScale
              onPress={() => router.replace('/login')}
              hitSlop={hitSlop.md}
              style={styles.footerCta}
              accessibilityLabel="Sign in"
            >
              <Text style={[styles.footerLink, { color: primaryInk }]}>Sign in</Text>
              <Ionicons name="arrow-forward" size={15} color={primaryInk} />
            </PressScale>
          </View>
        </View>
      </ScrollView>

      <RegisterCurrencyModal
        visible={showCurrencyModal}
        currency={currency}
        colors={c}
        primaryInk={primaryInk}
        bottomInset={insets.bottom}
        onSelect={setCurrency}
        onClose={() => setShowCurrencyModal(false)}
      />
    </KeyboardAvoidingView>
  );
}
