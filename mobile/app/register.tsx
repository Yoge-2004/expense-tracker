/**
 * @file register.tsx
 * @description Open editorial account creation screen matching Login's left-aligned layout.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Modal,
  FlatList,
} from 'react-native';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../components/ThemedText';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { apiRequest, ApiError } from '../services/api';
import { WORLD_CURRENCIES } from '../services/currency';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, ensureColorContrast, hitSlop, radius, spacing } from '../constants/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { AmbientAura } from '../components/AmbientAura';
import { ThemeToggleBtn } from '../components/ThemeToggleBtn';
import { performGoogleSignIn } from '../services/googleAuth';
import { requestNotificationPermissions, scheduleDailyExpenseReminders } from '../services/notifications';

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email);
}

function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9._]{3,30}$/.test(username);
}

export default function RegisterScreen() {
  const { register, loginWithGoogle, theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const c = themeColors || Colors[theme];
  const primaryInk = ensureColorContrast(c.primary, c.bg, 5.2);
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

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    try {
      Haptics.selectionAsync().catch(() => {});
      const idToken = await performGoogleSignIn();
      if (idToken) {
        await loginWithGoogle(idToken);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Welcome!', 'Google Sign-In successful!', undefined, 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : (err instanceof Error && err.message) || 'Google registration failed.';
      showAlert('Google Sign-In Failed', msg, undefined, 'error');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const validateBaseInputs = (): boolean => {
    const cleanName = name.trim();
    if (!cleanName || cleanName.length < 2) {
      showAlert('Invalid Name', 'Name must be at least 2 characters.');
      return false;
    }
    const cleanUsername = username.trim();
    if (!cleanUsername || !isValidUsername(cleanUsername)) {
      showAlert('Invalid Username', 'Username must be 3-30 characters (letters, numbers, dots, or underscores).');
      return false;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      showAlert('Invalid Email', 'Please enter a valid email address.');
      return false;
    }
    if (!password || password.length < 6) {
      showAlert('Weak Password', 'Password must be at least 6 characters.');
      return false;
    }
    if (password !== confirmPassword) {
      showAlert('Password Mismatch', 'Password and confirmation password do not match.');
      return false;
    }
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
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert('Code Sent', `A 6-digit verification code was sent to ${email.trim()}.`);
    } catch (error: unknown) {
      const msg = error instanceof ApiError ? error.message : 'Could not send verification email.';
      showAlert('Failed to Send Code', msg, undefined, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const finishRegister = async (otpCode: string) => {
    setIsLoading(true);
    try {
      await register(name.trim(), username.trim(), email.trim(), password, otpCode, currency, securityPin.trim());
      try {
        const granted = await requestNotificationPermissions();
        if (granted) await scheduleDailyExpenseReminders();
      } catch (e) {
        console.debug('[Register] Notification setup skipped:', e);
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert('Welcome!', 'Account created successfully! Please sign in.', [
        { text: 'Sign In', onPress: () => router.replace('/login') },
      ], 'success');
    } catch (error: unknown) {
      const msg = error instanceof ApiError ? error.message : 'Something went wrong during registration.';
      showAlert('Registration Failed', msg, undefined, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegisterDirect = async () => {
    if (!validateBaseInputs()) return;
    await finishRegister('');
  };

  const handleRegisterWithOtp = async () => {
    if (!otp || otp.trim().length !== 6) {
      showAlert('Invalid Code', 'Please enter the 6-digit code received in your email.');
      return;
    }
    await finishRegister(otp.trim());
  };

  const underlineColor = (field: string) => (focusedField === field ? c.primary : c.border);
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
            <Pressable
              onPress={() => router.replace('/login')}
              hitSlop={hitSlop.md}
              accessibilityRole="button"
              accessibilityLabel="Back to Sign in"
              style={({ pressed }) => [
                styles.backCircle,
                { borderColor: c.border, backgroundColor: c.fillSubtle },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Ionicons name="arrow-back" size={18} color={c.text} />
            </Pressable>
            <ThemeToggleBtn />
          </View>

          <View style={styles.heroBlock}>
            <Text display style={[styles.title, { color: c.text }]}>
              {isEmailVerificationEnabled && otpSent ? 'Verify email.' : 'Create\naccount.'}
            </Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              {isEmailVerificationEnabled && otpSent
                ? `Enter the 6-digit code sent to ${email.trim()}.`
                : 'Start tracking your cash flow in under a minute.'}
            </Text>
          </View>

          {(!isEmailVerificationEnabled || !otpSent) ? (
            <View style={styles.formStack}>
              <Pressable
                disabled={isGoogleLoading}
                onPress={handleGoogleSignIn}
                accessibilityRole="button"
                accessibilityLabel="Sign up with Google"
                style={({ pressed }) => [
                  styles.altBtn,
                  { backgroundColor: c.fillSubtle, borderColor: c.border },
                  pressed && { opacity: 0.78 },
                ]}
              >
                {isGoogleLoading ? (
                  <ActivityIndicator color={primaryInk} size="small" />
                ) : (
                  <>
                    <Ionicons name="logo-google" size={18} color="#EA4335" />
                    <Text style={[styles.altBtnText, { color: c.text }]}>Sign up with Google</Text>
                  </>
                )}
              </Pressable>

              <View style={styles.dividerRow}>
                <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
                <Text style={[styles.dividerText, { color: c.textMuted }]}>or with email</Text>
                <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor('name') }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Full name</Text>
                <TextInput
                  nativeID="reg-name"
                  style={[styles.input, { color: c.text }]}
                  placeholder="Asha Rao"
                  placeholderTextColor={c.textMuted}
                  autoComplete="name"
                  value={name}
                  onChangeText={setName}
                  onFocus={() => setFocusedField('name')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={styles.row2}>
                <View style={[styles.fieldBlock, styles.half, { borderBottomColor: underlineColor('username') }]}>
                  <Text style={[styles.label, { color: c.textMuted }]}>Username</Text>
                  <TextInput
                    nativeID="reg-username"
                    style={[styles.input, { color: c.text }]}
                    placeholder="asha_rao"
                    placeholderTextColor={c.textMuted}
                    autoCapitalize="none"
                    value={username}
                    onChangeText={(val) => setUsername(val.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
                    onFocus={() => setFocusedField('username')}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>

                <Pressable
                  onPress={() => setShowCurrencyModal(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Select currency"
                  style={[styles.fieldBlock, styles.half, { borderBottomColor: c.border }]}
                >
                  <Text style={[styles.label, { color: c.textMuted }]}>Currency</Text>
                  <View style={styles.currValueRow}>
                    <Text style={[styles.inputStatic, { color: c.text }]}>
                      {selectedCurrItem.flag} {selectedCurrItem.code}
                    </Text>
                    <Ionicons name="chevron-down" size={16} color={c.textMuted} />
                  </View>
                </Pressable>
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor('email') }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Email</Text>
                <TextInput
                  nativeID="reg-email"
                  style={[styles.input, { color: c.text }]}
                  placeholder="name@example.com"
                  placeholderTextColor={c.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor('password') }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Password</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    nativeID="reg-password"
                    style={[styles.input, { color: c.text }]}
                    placeholder="Min 6 characters"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showPassword}
                    value={password}
                    onChangeText={setPassword}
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
                    <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor('confirmPassword') }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Confirm password</Text>
                <View style={styles.inputRow}>
                  <TextInput
                    nativeID="reg-confirm-password"
                    style={[styles.input, { color: c.text }]}
                    placeholder="Re-enter password"
                    placeholderTextColor={c.textMuted}
                    secureTextEntry={!showConfirmPassword}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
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
                    <Ionicons name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor('securityPin') }]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.label, { color: c.textMuted }]}>6-digit recovery PIN</Text>
                  <Text style={[styles.optionalTag, { color: primaryInk }]}>Optional</Text>
                </View>
                <TextInput
                  nativeID="reg-pin"
                  style={[styles.input, { color: c.text, letterSpacing: 3, fontVariant: ['tabular-nums'] }]}
                  placeholder="••••••"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  secureTextEntry
                  value={securityPin}
                  onChangeText={(val) => setSecurityPin(val.replace(/[^0-9]/g, ''))}
                  onFocus={() => setFocusedField('securityPin')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: c.primary, opacity: isLoading ? 0.7 : pressed ? 0.88 : 1 },
                ]}
                onPress={isEmailVerificationEnabled ? handleSendOtp : handleRegisterDirect}
                disabled={isLoading}
                accessibilityRole="button"
              >
                {isLoading ? (
                  <ActivityIndicator color={c.onPrimary} size="small" />
                ) : (
                  <View style={styles.btnInner}>
                    <Text style={[styles.btnText, { color: c.onPrimary }]}>
                      {isEmailVerificationEnabled ? 'Send verification code' : 'Create account'}
                    </Text>
                    <Ionicons name="arrow-forward" size={18} color={c.onPrimary} />
                  </View>
                )}
              </Pressable>
            </View>
          ) : (
            <View style={styles.formStack}>
              <View style={[styles.fieldBlock, { borderBottomColor: underlineColor('otp') }]}>
                <Text style={[styles.label, { color: c.textMuted }]}>Verification code</Text>
                <TextInput
                  nativeID="reg-otp"
                  style={[styles.input, { color: c.text, letterSpacing: 6, fontSize: 22, fontWeight: '700' }]}
                  placeholder="123456"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={otp}
                  onChangeText={setOtp}
                  onFocus={() => setFocusedField('otp')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              <View style={styles.rowBetween}>
                <Pressable onPress={() => setOtpSent(false)} hitSlop={hitSlop.md} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: c.textMuted }]}>Edit details</Text>
                </Pressable>
                <Pressable onPress={handleSendOtp} disabled={isLoading} hitSlop={hitSlop.md} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: primaryInk }]}>Resend code</Text>
                </Pressable>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { backgroundColor: c.primary, opacity: isLoading ? 0.7 : pressed ? 0.88 : 1 },
                ]}
                onPress={handleRegisterWithOtp}
                disabled={isLoading}
                accessibilityRole="button"
              >
                {isLoading ? (
                  <ActivityIndicator color={c.onPrimary} size="small" />
                ) : (
                  <Text style={[styles.btnText, { color: c.onPrimary }]}>Verify & create account</Text>
                )}
              </Pressable>
            </View>
          )}

          <View style={[styles.footer, { borderTopColor: c.border }]}>
            <Text style={[styles.footerText, { color: c.textMuted }]}>Already registered?</Text>
            <Pressable
              onPress={() => router.replace('/login')}
              hitSlop={hitSlop.md}
              accessibilityRole="button"
              style={styles.footerCta}
            >
              <Text style={[styles.footerLink, { color: primaryInk }]}>Sign in</Text>
              <Ionicons name="arrow-forward" size={15} color={primaryInk} />
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={showCurrencyModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCurrencyModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: c.text }]}>Choose currency</Text>
              <Pressable onPress={() => setShowCurrencyModal(false)} hitSlop={hitSlop.md} accessibilityRole="button">
                <Ionicons name="close" size={22} color={c.textMuted} />
              </Pressable>
            </View>
            <FlatList
              data={WORLD_CURRENCIES}
              keyExtractor={(item) => item.code}
              style={{ maxHeight: 380 }}
              renderItem={({ item }) => {
                const isSelected = item.code === currency;
                return (
                  <Pressable
                    style={[
                      styles.currencyModalItem,
                      {
                        backgroundColor: isSelected ? c.primary + '1A' : 'transparent',
                        borderColor: isSelected ? c.primary : c.border,
                      },
                    ]}
                    onPress={() => {
                      setCurrency(item.code);
                      setShowCurrencyModal(false);
                    }}
                  >
                    <View style={styles.modalItemLeft}>
                      <Text style={styles.modalItemFlag}>{item.flag}</Text>
                      <View>
                        <Text style={[styles.modalItemName, { color: c.text }]}>{item.name}</Text>
                        <Text style={[styles.modalItemCode, { color: c.textMuted }]}>{item.code}</Text>
                      </View>
                    </View>
                    <Text style={[styles.modalItemSymbol, { color: isSelected ? primaryInk : c.text }]}>
                      {item.symbol}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.xxl },
  inner: { flex: 1, width: '100%', maxWidth: 420, alignSelf: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  backCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBlock: { marginBottom: spacing.xl },
  title: { fontSize: 36, fontWeight: '700', letterSpacing: -1.3, lineHeight: 40, marginBottom: 8 },
  subtitle: { fontSize: 14.5, lineHeight: 20 },
  formStack: { gap: 16 },
  row2: { flexDirection: 'row', gap: spacing.lg },
  half: { flex: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldBlock: { borderBottomWidth: 1.5, paddingBottom: 6 },
  label: { fontSize: 12.5, fontWeight: '600', marginBottom: 2 },
  optionalTag: { fontSize: 12, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', minHeight: 42 },
  input: { flex: 1, fontSize: 16, fontWeight: '500', minHeight: 40, paddingVertical: 4 },
  currValueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40 },
  inputStatic: { fontSize: 15.5, fontWeight: '600' },
  eyeBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  altBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 50,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  altBtnText: { fontSize: 15, fontWeight: '600' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerText: { fontSize: 12, fontWeight: '500' },
  primaryBtn: { height: 54, borderRadius: radius.pill, justifyContent: 'center', alignItems: 'center', marginTop: 6 },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnText: { fontSize: 16, fontWeight: '700' },
  linkText: { fontSize: 13.5, fontWeight: '600' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.lg,
    marginTop: spacing.xxl,
  },
  footerText: { fontSize: 14, fontWeight: '500' },
  footerCta: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  footerLink: { fontSize: 14, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, padding: 20 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 16, fontWeight: '700' },
  currencyModalItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    marginBottom: 8,
  },
  modalItemLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modalItemFlag: { fontSize: 20 },
  modalItemName: { fontSize: 14, fontWeight: '600' },
  modalItemCode: { fontSize: 12 },
  modalItemSymbol: { fontSize: 15, fontWeight: '700' },
});
