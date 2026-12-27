/**
 * @file register.tsx
 * @description Single-accent account creation screen with inline field errors, live password
 * strength feedback, AnimatedSheetModal currency picker, and SignaturePulseMark loading states.
 */

import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../components/primitives/ThemedText';
import { PressScale } from '../components/ui';
import { AmbientAura } from '../components/primitives/AmbientAura';
import { ThemeToggleBtn } from '../components/theme-studio/ThemeToggleBtn';
import { RegisterCurrencyModal } from '../components/auth/register/RegisterCurrencyModal';
import { RegisterFormFields } from '../components/auth/register/RegisterFormFields';
import { RegisterOtpStep } from '../components/auth/register/RegisterOtpStep';
import { registerStyles as styles } from '../components/auth/register/registerStyles';
import { useRegisterController } from '../hooks/auth/useRegisterController';
import { Colors, ensureColorContrast, hitSlop } from '../constants/theme';

/** Account registration screen with live username availability checks and email OTP verification. */
export default function RegisterScreen() {
  const ctrl = useRegisterController();
  const c = ctrl.themeColors || Colors[ctrl.theme];
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);
  const insets = useSafeAreaInsets();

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
              onPress={() => ctrl.router.replace('/login')}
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
              {ctrl.isEmailVerificationEnabled && ctrl.otpSent ? 'Verify email' : 'Create account'}
            </Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              {ctrl.isEmailVerificationEnabled && ctrl.otpSent
                ? `Enter the 6-digit code sent to ${ctrl.email.trim()}.`
                : 'Track spending, goals, and bills in under a minute.'}
            </Text>
          </View>

          {(!ctrl.isEmailVerificationEnabled || !ctrl.otpSent) ? (
            <RegisterFormFields
              colors={c}
              primaryInk={primaryInk}
              dangerInk={dangerInk}
              name={ctrl.name}
              username={ctrl.username}
              email={ctrl.email}
              password={ctrl.password}
              confirmPassword={ctrl.confirmPassword}
              securityPin={ctrl.securityPin}
              showPassword={ctrl.showPassword}
              showConfirmPassword={ctrl.showConfirmPassword}
              isLoading={ctrl.isLoading}
              isGoogleLoading={ctrl.isGoogleLoading}
              isEmailVerificationEnabled={ctrl.isEmailVerificationEnabled}
              inlineError={ctrl.inlineError}
              focusedField={ctrl.focusedField}
              strength={ctrl.strength}
              selectedCurrItem={ctrl.selectedCurrItem}
              onChangeName={(v) => { ctrl.setName(v); ctrl.clearError(); }}
              onChangeUsername={(v) => { ctrl.setUsername(v); ctrl.clearError(); }}
              onChangeEmail={(v) => { ctrl.setEmail(v); ctrl.clearError(); }}
              onChangePassword={(v) => { ctrl.setPassword(v); ctrl.clearError(); }}
              onChangeConfirmPassword={(v) => { ctrl.setConfirmPassword(v); ctrl.clearError(); }}
              onChangeSecurityPin={(v) => { ctrl.setSecurityPin(v); ctrl.clearError(); }}
              onToggleShowPassword={() => ctrl.setShowPassword(!ctrl.showPassword)}
              onToggleShowConfirmPassword={() => ctrl.setShowConfirmPassword(!ctrl.showConfirmPassword)}
              onFocusField={ctrl.setFocusedField}
              onOpenCurrencyModal={() => ctrl.setShowCurrencyModal(true)}
              onGoogleSignIn={() => void ctrl.handleGoogleSignIn()}
              onSubmit={() => void (ctrl.isEmailVerificationEnabled ? ctrl.handleSendOtp() : ctrl.handleRegisterDirect())}
            />
          ) : (
            <RegisterOtpStep
              colors={c}
              primaryInk={primaryInk}
              dangerInk={dangerInk}
              otp={ctrl.otp}
              isLoading={ctrl.isLoading}
              inlineError={ctrl.inlineError}
              focusedField={ctrl.focusedField}
              onChangeOtp={(v) => { ctrl.setOtp(v); ctrl.clearError(); }}
              onFocusField={ctrl.setFocusedField}
              onEditDetails={() => ctrl.setOtpSent(false)}
              onResendOtp={() => void ctrl.handleSendOtp()}
              onVerify={() => void ctrl.handleRegisterWithOtp()}
            />
          )}

          <View style={[styles.footer, { borderTopColor: c.border }]}>
            <Text style={[styles.footerText, { color: c.textMuted }]}>Already have an account?</Text>
            <PressScale
              onPress={() => ctrl.router.replace('/login')}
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
        visible={ctrl.showCurrencyModal}
        currency={ctrl.currency}
        colors={c}
        primaryInk={primaryInk}
        bottomInset={insets.bottom}
        onSelect={ctrl.setCurrency}
        onClose={() => ctrl.setShowCurrencyModal(false)}
      />
    </KeyboardAvoidingView>
  );
}
