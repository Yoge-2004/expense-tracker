/**
 * @file login.tsx
 * @description Secure Authentication / Sign-In Screen.
 * Features:
 * - Google Sign-In with official Google OAuth ID token verification.
 * - Ambient aura background and fluid staggered spring animations.
 * - Focused input glow and responsive exception handling.
 * - Full iOS and Android safe area adaptation.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Animated,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../components/ThemedText';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { exportAllDeviceCopies, listDeviceUserIds } from '../services/ledgerVault';
import { ApiError } from '../services/api';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../constants/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { AmbientAura } from '../components/AmbientAura';
import { StaggeredView } from '../components/StaggeredView';
import { AnimatedButton } from '../components/AnimatedButton';
import { ThemeToggleBtn } from '../components/ThemeToggleBtn';
import { performGoogleSignIn } from '../services/googleAuth';
import { getErrorMessage } from '../utils/errorMessage';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

const FEATURES = [
  { icon: 'trending-up', label: 'Real-time Analytics', token: 'primary' },
  { icon: 'shield-checkmark', label: 'Bank-Grade Security', token: 'highlight' },
  { icon: 'globe', label: 'Multi-Currency', token: 'success' },
  { icon: 'sparkles', label: 'Zero Ads', token: 'accent' },
] as const satisfies ReadonlyArray<{ icon: IoniconName; label: string; token: 'primary' | 'highlight' | 'success' | 'accent' }>;

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
}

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
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const [fadeAnim] = useState(() => new Animated.Value(0));
  const [slideAnim] = useState(() => new Animated.Value(40));
  const [scaleAnim] = useState(() => new Animated.Value(0.94));
  const [heroSlide] = useState(() => new Animated.Value(30));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.spring(slideAnim, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 7, tension: 50, useNativeDriver: true }),
      Animated.timing(heroSlide, { toValue: 0, duration: 600, useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, heroSlide, scaleAnim, slideAnim]);

    const handleBiometricSignIn = async () => {
    setIsBioLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const ok = await loginWithBiometrics();
      if (ok) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        showAlert('Biometric Unlock', 'Biometrics could not be verified or no active session saved. Please sign in with email/password once to enable quick unlock.');
      }
    } catch (err: unknown) {
      showAlert('Biometric Error', getErrorMessage(err, 'Unable to authenticate with biometrics.'));
    } finally {
      setIsBioLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    try {
      Haptics.selectionAsync().catch(() => {});
      const idToken = await performGoogleSignIn();
      if (idToken) {
        await loginWithGoogle(idToken, rememberMe);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } catch (err: unknown) {
      showAlert('Google Sign-In Failed', getErrorMessage(err, 'Google authentication failed.'), undefined, 'error');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleLogin = async () => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      showAlert('Missing Email', 'Please enter your registered email address.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      showAlert('Invalid Email', 'Please enter a valid email format (e.g. name@domain.com).');
      return;
    }
    if (!password) {
      showAlert('Missing Password', 'Please enter your account password.');
      return;
    }

    setIsLoading(true);
    try {
      await login(cleanEmail, password, rememberMe);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (error: unknown) {
      const isApiErr = error instanceof ApiError;
      let alertTitle = 'Sign In Failed';
      let alertMsg = getErrorMessage(error, 'Invalid email or password.');

      if (isApiErr) {
        if (error.code === 'NETWORK_OFFLINE') {
          alertTitle = 'Connection Error';
          alertMsg = 'Unable to reach backend server. Please check your internet connection.';
        } else if (error.code === 'TIMEOUT') {
          alertTitle = 'Request Timeout';
          alertMsg = 'Authentication request timed out. Please retry.';
        } else if (error.status === 401) {
          alertTitle = 'Invalid Credentials';
          alertMsg = 'The email or password entered is incorrect.';
        }
      }

      showAlert(alertTitle, alertMsg, undefined, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const inputBorder = (field: string) => (focusedField === field ? c.highlight : c.border);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: c.bg }]}
    >
      <AmbientAura />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          {
            paddingTop: Math.max(insets.top + 16, 48),
            paddingBottom: Math.max(insets.bottom + 20, 32),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 12 }}>
          <ThemeToggleBtn />
        </View>

        {/* HERO BRANDING SECTION */}
        <Animated.View
          style={[styles.heroSection, { opacity: fadeAnim, transform: [{ translateY: heroSlide }] }]}
        >
          <View style={styles.logoRow}>
            <View style={[styles.logoBox, { backgroundColor: c.primary }]}>
              <Ionicons name="wallet" size={28} color={c.onPrimary} />
            </View>
            <View style={styles.logoTextGroup}>
              <Text style={[styles.logoTitle, { color: c.text }]}>ExpenseTracker</Text>
              <View style={[styles.proBadge, { backgroundColor: c.accent }]}>
                <Text style={styles.proBadgeText}>PRO</Text>
              </View>
            </View>
          </View>

          <Text style={[styles.heroTitle, { color: c.text }]}>
            Master your cashflow with <Text style={{ color: c.highlight }}>clarity</Text>
          </Text>

          {/* Feature pills */}
          <View style={styles.featureRow}>
            {FEATURES.map((f, i) => {
              const featColor = c[f.token];
              return (
                <View
                  key={i}
                  style={[
                    styles.featurePill,
                    { backgroundColor: `${featColor}14`, borderColor: `${featColor}35` },
                  ]}
                >
                  <Ionicons name={f.icon} size={11} color={featColor} />
                  <Text style={[styles.featurePillText, { color: featColor }]}>{f.label}</Text>
                </View>
              );
            })}
          </View>
        </Animated.View>

        {/* AUTHENTICATION FORM CARD */}
        <Animated.View
          style={[
            styles.formCard,
            {
              backgroundColor: c.card,
              borderColor: c.border,
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
            },
          ]}
        >
          <StaggeredView delay={100} direction="down">
            <Text style={[styles.formTitle, { color: c.text }]}>Welcome back</Text>
            <Text style={[styles.formSubtitle, { color: c.textMuted }]}>Sign in to your private financial ledger</Text>
          </StaggeredView>

          {/* Biometric Face ID / Fingerprint Unlock */}
          {isBiometricsAvailable && isBiometricEnabled && (
            <StaggeredView delay={120} direction="up">
              <TouchableOpacity
                activeOpacity={0.85}
                disabled={isBioLoading}
                onPress={handleBiometricSignIn}
                style={[styles.biometricBtn, { backgroundColor: c.card, borderColor: c.highlight }]}
              >
                {isBioLoading ? (
                  <ActivityIndicator color={c.primary} size="small" />
                ) : (
                  <>
                    <Ionicons name="finger-print-outline" size={20} color={c.highlight} />
                    <Text style={[styles.biometricText, { color: c.text }]}>Unlock with Face ID / Fingerprint</Text>
                  </>
                )}
              </TouchableOpacity>
            </StaggeredView>
          )}

          {/* Google Sign-In One-Tap Button */}
          <StaggeredView delay={130} direction="up">
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isGoogleLoading}
              onPress={handleGoogleSignIn}
              style={[styles.googleOAuthBtn, { backgroundColor: c.inputBg, borderColor: c.border }]}
            >
              {isGoogleLoading ? (
                <ActivityIndicator color={c.primary} size="small" />
              ) : (
                <>
                  <Ionicons name="logo-google" size={19} color="#EA4335" />
                  <Text style={[styles.googleOAuthText, { color: c.text }]}>Continue with Google</Text>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
              <Text style={[styles.dividerText, { color: c.textMuted }]}>or sign in with email</Text>
              <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
            </View>
          </StaggeredView>

          {/* Form Fields */}
          <StaggeredView delay={160} direction="up">
            {/* Email */}
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Email Address</Text>
              <View style={[styles.inputWrapper, { backgroundColor: c.inputBg, borderColor: inputBorder('email') }]}>
                <Ionicons
                  name="mail-outline"
                  size={18}
                  color={focusedField === 'email' ? c.primary : c.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.input, { color: c.text }]}
                  placeholder="name@example.com"
                  placeholderTextColor={c.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>
            </View>

            {/* Password */}
            <View style={styles.fieldGroup}>
              <View style={styles.passwordHeader}>
                <Text style={[styles.fieldLabel, { color: c.textMuted }]}>Password</Text>
                <TouchableOpacity onPress={() => router.push('/forgot-password')}>
                  <Text style={[styles.forgotText, { color: c.highlight }]}>Forgot password?</Text>
                </TouchableOpacity>
              </View>

              <View
                style={[
                  styles.inputWrapper,
                  { backgroundColor: c.inputBg, borderColor: inputBorder('password') },
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={focusedField === 'password' ? c.primary : c.textMuted}
                  style={styles.inputIcon}
                />
                <TextInput
                  style={[styles.input, { color: c.text }]}
                  placeholder="••••••••"
                  placeholderTextColor={c.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => setFocusedField(null)}
                />
                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
                  <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={18} color={c.textMuted} />
                </TouchableOpacity>
              </View>
            </View>

            {/* Keep me logged in */}
            <TouchableOpacity
              activeOpacity={0.8}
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
                size={19}
                color={rememberMe ? c.primary : c.textMuted}
              />
              <Text style={[styles.rememberText, { color: c.text }]}>
                Keep me logged in{' '}
                <Text style={{ color: c.textMuted, fontSize: 11 }}>(on this device)</Text>
              </Text>
            </TouchableOpacity>

            {/* Offline safety copy: works even when the server cannot sign anyone in */}
            {deviceCopies > 0 && (
              <TouchableOpacity
                onPress={async () => {
                  try {
                    const r = await exportAllDeviceCopies();
                    showAlert(
                      r.files ? 'Copy saved' : 'Nothing to save',
                      r.files
                        ? `${r.records.toLocaleString()} records from this phone were saved to ${r.files} file(s). Keep them safe; they can be loaded back after you sign in.`
                        : 'No saved data was found on this phone.'
                    );
                  } catch (e: unknown) {
                    showAlert('Could not save', getErrorMessage(e, 'Please try again.'));
                  }
                }}
                style={{ alignSelf: 'center', paddingVertical: 10 }}
              >
                <Text style={[styles.forgotText, { color: c.primary }]}>Save a copy of the data stored on this phone</Text>
              </TouchableOpacity>
            )}

            {/* Sign In Button */}
            <AnimatedButton
              title="Sign In"
              onPress={handleLogin}
              loading={isLoading}
              disabled={isLoading}
              icon={<Ionicons name="arrow-forward" size={18} color={c.onPrimary} />}
              iconPosition="right"
              style={[styles.signInBtn, { backgroundColor: c.primary }]}
              textStyle={[styles.signInBtnText, { color: c.onPrimary }]}
            />

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
              <Text style={[styles.dividerText, { color: c.textMuted }]}>New to Ledger?</Text>
              <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
            </View>

            <TouchableOpacity
              onPress={() => router.push('/register')}
              style={StyleSheet.flatten([styles.createAccountBtn, { borderColor: c.border }])}
            >
              <Text style={[styles.createAccountText, { color: c.accent }]}>Create Free Account</Text>
            </TouchableOpacity>
          </StaggeredView>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  logoBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoTextGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logoTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  proBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  proBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroTitle: {
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 30,
    marginBottom: 16,
  },
  featureRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  featurePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  featurePillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  formCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 8,
  },
  formTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 4,
    textAlign: 'center',
  },
  formSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  biometricBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1.5,
    marginBottom: 12,
  },
  biometricText: {
    fontSize: 14,
    fontWeight: '700',
  },
  googleOAuthBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 4,
  },
  googleOAuthText: {
    fontSize: 14,
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  passwordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  forgotText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  eyeBtn: {
    padding: 6,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    marginBottom: 8,
  },
  rememberText: {
    fontSize: 13,
    fontWeight: '500',
  },
  signInBtn: {
    height: 48,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  signInBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  signInBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  createAccountBtn: {
    borderWidth: 1,
    borderRadius: 14,
    height: 46,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createAccountText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
