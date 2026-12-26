/**
 * @file login.tsx
 * @description Calm, monochrome utility sign-in screen following the minimal-auth block pattern.
 * Centered vertically, filled neutral inputs with labels above, monochrome primary CTA,
 * inline links, and full autofill/accessibility support.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../components/ThemedText';
import { SignaturePulseMark } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { exportAllDeviceCopies, listDeviceUserIds } from '../services/ledgerVault';
import { ApiError } from '../services/api';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, ensureColorContrast, hitSlop, radius, spacing } from '../constants/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { AmbientAura } from '../components/AmbientAura';
import { AnimatedButton } from '../components/AnimatedButton';
import { ThemeToggleBtn } from '../components/ThemeToggleBtn';
import { performGoogleSignIn } from '../services/googleAuth';
import { getErrorMessage } from '../utils/errorMessage';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
}

/** Authentication screen supporting username/email login, Google OAuth2 sign-in, and biometric unlock. */
export default function LoginScreen() {
  const {
    login,
    loginWithGoogle,
    loginWithBiometrics,
    isBiometricsAvailable,
    isBiometricEnabled,
    theme,
    themeColors,
  } = useAuth();
  const [isBioLoading, setIsBioLoading] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [deviceCopies, setDeviceCopies] = useState(0);

  useEffect(() => {
    void listDeviceUserIds().then((ids) => setDeviceCopies(ids.length));
  }, []);

  const { showAlert } = useAlert();
  const router = useRouter();
  const c = themeColors || Colors[theme];
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const handleBiometricSignIn = async () => {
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
  };

  const handleGoogleSignIn = async () => {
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
  };

  const handleLogin = async () => {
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
  };

  const fieldBorder = (field: string) => (focusedField === field ? c.primary : c.border);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: c.bg }]}
    >
      <AmbientAura />

      <View
        style={[
          styles.topChrome,
          { top: Math.max(insets.top + 8, 16) },
        ]}
      >
        <ThemeToggleBtn />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          {
            paddingTop: Math.max(insets.top + 56, 68),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.column}>
          {/* Compact Wordmark Header (utility auth, not a billboard) */}
          <View style={styles.headerBlock}>
            <View style={[styles.mark, { backgroundColor: c.primary }]}>
              <Ionicons name="wallet-outline" size={20} color={c.onPrimary} />
            </View>
            <Text display style={[styles.title, { color: c.text }]}>ExpenseTracker</Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              Sign in to your personal ledger.
            </Text>
          </View>

          {/* Primary Google SSO + Biometric Option */}
          <View style={styles.ssoStack}>
            <Pressable
              disabled={isGoogleLoading}
              onPress={handleGoogleSignIn}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              style={({ pressed }) => [
                styles.secondaryBtn,
                { backgroundColor: c.surface, borderColor: c.border },
                pressed && { opacity: 0.78 },
              ]}
            >
              {isGoogleLoading ? (
                <SignaturePulseMark size="sm" color={primaryInk} />
              ) : (
                <>
                  <Ionicons name="logo-google" size={18} color={c.text} />
                  <Text style={[styles.secondaryBtnText, { color: c.text }]}>
                    Continue with Google
                  </Text>
                </>
              )}
            </Pressable>

            {isBiometricsAvailable && isBiometricEnabled && (
              <Pressable
                disabled={isBioLoading}
                onPress={handleBiometricSignIn}
                accessibilityRole="button"
                accessibilityLabel="Unlock with biometrics"
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  { backgroundColor: c.surface, borderColor: c.border },
                  pressed && { opacity: 0.78 },
                ]}
              >
                {isBioLoading ? (
                  <SignaturePulseMark size="sm" color={primaryInk} />
                ) : (
                  <>
                    <Ionicons name="finger-print-outline" size={18} color={c.text} />
                    <Text style={[styles.secondaryBtnText, { color: c.text }]}>
                      Unlock with biometrics
                    </Text>
                  </>
                )}
              </Pressable>
            )}
          </View>

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
            <Text style={[styles.dividerText, { color: c.textMuted }]}>or email</Text>
            <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
          </View>

          {/* Filled Neutral Form Fields */}
          <View style={styles.formStack}>
            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: c.text }]}>Email</Text>
              <TextInput
                nativeID="login-email"
                style={[
                  styles.input,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: fieldBorder('email'),
                    color: c.text,
                  },
                ]}
                placeholder="name@example.com"
                placeholderTextColor={c.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="username"
                returnKeyType="next"
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (inlineError) setInlineError(null);
                }}
                onFocus={() => setFocusedField('email')}
                onBlur={() => setFocusedField(null)}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: c.text }]}>Password</Text>
              <View
                style={[
                  styles.passwordWrap,
                  {
                    backgroundColor: c.inputBg,
                    borderColor: fieldBorder('password'),
                  },
                ]}
              >
                <TextInput
                  nativeID="login-password"
                  style={[styles.passwordInput, { color: c.text }]}
                  placeholder="Enter your password"
                  placeholderTextColor={c.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                  value={password}
                  onChangeText={(v) => {
                    setPassword(v);
                    if (inlineError) setInlineError(null);
                  }}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => setFocusedField(null)}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={hitSlop.md}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeBtn}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={19}
                    color={c.textMuted}
                  />
                </Pressable>
              </View>
            </View>

            {inlineError && (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.errorText, { color: c.danger }]}
              >
                {inlineError}
              </Text>
            )}

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setRememberMe((prev) => !prev);
              }}
              style={styles.rememberRow}
            >
              <Ionicons
                name={rememberMe ? 'checkbox' : 'square-outline'}
                size={18}
                color={rememberMe ? primaryInk : c.textMuted}
              />
              <Text style={[styles.rememberText, { color: c.textMuted }]}>
                Keep me signed in
              </Text>
            </Pressable>

            <AnimatedButton
              title="Continue"
              onPress={handleLogin}
              loading={isLoading}
              disabled={isLoading}
              style={[styles.primaryBtn, { backgroundColor: c.primary }]}
              textStyle={[styles.primaryBtnText, { color: c.onPrimary }]}
            />
          </View>

          {/* Compact Inline Footer Links */}
          <View style={styles.footerLinks}>
            <Pressable
              onPress={() => router.push('/forgot-password')}
              hitSlop={hitSlop.md}
              accessibilityRole="button"
              accessibilityLabel="Forgot password"
            >
              <Text style={[styles.linkMuted, { color: c.textMuted }]}>Forgot password?</Text>
            </Pressable>
            <Text style={[styles.dotSep, { color: c.textMuted }]}>·</Text>
            <Pressable
              onPress={() => router.push('/register')}
              hitSlop={hitSlop.md}
              accessibilityRole="button"
              accessibilityLabel="Create account"
            >
              <Text style={[styles.linkStrong, { color: primaryInk }]}>Create account</Text>
            </Pressable>
          </View>

          {deviceCopies > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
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
              }}
              style={styles.backupLink}
            >
              <Text style={[styles.linkMuted, { color: c.textMuted }]}>
                Save local data copy
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  topChrome: {
    position: 'absolute',
    right: spacing.xl,
    zIndex: 10,
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  column: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  headerBlock: {
    marginBottom: spacing.xxl,
    gap: 6,
  },
  mark: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 32,
    letterSpacing: -0.9,
    lineHeight: 38,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
  },
  ssoStack: {
    gap: 10,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 0,
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginVertical: spacing.xl,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  formStack: {
    gap: spacing.lg,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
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
  passwordInput: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '500',
    height: '100%',
  },
  eyeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: -4,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
    marginTop: -4,
  },
  rememberText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  primaryBtn: {
    height: 52,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  primaryBtnText: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  footerLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: spacing.xxl,
    minHeight: 40,
  },
  linkMuted: {
    fontSize: 14,
    fontWeight: '500',
  },
  dotSep: {
    fontSize: 14,
  },
  linkStrong: {
    fontSize: 14,
    fontWeight: '600',
  },
  backupLink: {
    alignSelf: 'center',
    marginTop: spacing.sm,
    paddingVertical: spacing.xs,
  },
});
