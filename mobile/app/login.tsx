/**
 * @file login.tsx
 * @description Calm, monochrome utility sign-in screen following the minimal-auth block pattern.
 */

import React, { useEffect, useRef } from 'react';
import { View, Pressable, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../components/primitives/ThemedText';
import { SignaturePulseMark } from '../components/ui';
import { Colors, ensureColorContrast } from '../constants/theme';
import { AmbientAura } from '../components/primitives/AmbientAura';
import { ThemeToggleBtn } from '../components/theme-studio/ThemeToggleBtn';
import { LoginFormSection } from '../components/auth/login/LoginFormSection';
import { useLoginHandlers } from '../components/auth/login/useLoginHandlers';
import { loginStyles as styles } from '../components/auth/login/loginStyles';
import { useOptionalAppKeyboard } from '../context/keyboard/AppKeyboardContext';

/** Authentication screen supporting username/email login, Google OAuth2 sign-in, and biometric unlock. */
export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const state = useLoginHandlers();
  const c = state.themeColors || Colors[state.theme];
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const appKeyboard = useOptionalAppKeyboard();
  const keyboardHeight = appKeyboard?.activeSession ? appKeyboard.keyboardHeight : 0;

  useEffect(() => {
    if (!state.focusedField) return;
    const timer = setTimeout(() => {
      if (state.focusedField === 'password') {
        scrollRef.current?.scrollToEnd({ animated: true });
      } else {
        scrollRef.current?.scrollTo({ y: 150, animated: true });
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [state.focusedField, keyboardHeight]);
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: c.bg }]}
    >
      <AmbientAura />

      <View style={[styles.topChrome, { top: Math.max(insets.top + 8, 16) }]}>
        <ThemeToggleBtn />
      </View>

      <ScrollView
        ref={scrollRef}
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
          <View style={styles.headerBlock}>
            <View style={[styles.mark, { backgroundColor: c.primary }]}>
              <Ionicons name="wallet-outline" size={20} color={c.onPrimary} />
            </View>
            <Text display style={[styles.title, { color: c.text }]}>ExpenseTracker</Text>
            <Text style={[styles.subtitle, { color: c.textMuted }]}>
              Sign in to your personal ledger.
            </Text>
          </View>

          <View style={styles.ssoStack}>
            {state.isBiometricsAvailable && state.isBiometricEnabled && (
              <Pressable
                disabled={state.isBioLoading}
                onPress={state.handleBiometricSignIn}
                android_ripple={{ color: c.fillStrong }}
                accessibilityRole="button"
                accessibilityLabel={`Unlock with ${state.biometricLabel || 'biometrics'}`}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  { backgroundColor: c.surface, borderColor: c.border },
                  pressed && { opacity: 0.78 },
                ]}
              >
                {state.isBioLoading ? (
                  <SignaturePulseMark size="sm" color={primaryInk} />
                ) : (
                  <>
                    <Ionicons name={state.biometricIcon || 'finger-print-outline'} size={18} color={c.text} />
                    <Text style={[styles.secondaryBtnText, { color: c.text }]}>
                      Unlock with {state.biometricLabel || 'biometrics'}
                    </Text>
                  </>
                )}
              </Pressable>
            )}

            <Pressable
              disabled={state.isGoogleLoading}
              onPress={state.handleGoogleSignIn}
              android_ripple={{ color: c.fillStrong }}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              style={({ pressed }) => [
                styles.secondaryBtn,
                { backgroundColor: c.surface, borderColor: c.border },
                pressed && { opacity: 0.78 },
              ]}
            >
              {state.isGoogleLoading ? (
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
          </View>

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
            <Text style={[styles.dividerText, { color: c.textMuted }]}>or email</Text>
            <View style={[styles.dividerLine, { backgroundColor: c.border }]} />
          </View>

          <LoginFormSection
            colors={c}
            primaryInk={primaryInk}
            email={state.email}
            onChangeEmail={(v) => {
              state.setEmail(v);
              if (state.inlineError) state.setInlineError(null);
            }}
            password={state.password}
            onChangePassword={(v) => {
              state.setPassword(v);
              if (state.inlineError) state.setInlineError(null);
            }}
            showPassword={state.showPassword}
            onToggleShowPassword={() => state.setShowPassword((prev) => !prev)}
            focusedField={state.focusedField}
            onFocusField={state.setFocusedField}
            inlineError={state.inlineError}
            rememberMe={state.rememberMe}
            onToggleRememberMe={state.toggleRememberMe}
            isLoading={state.isLoading}
            onSubmit={state.handleLogin}
            onForgotPassword={() => router.push('/forgot-password')}
            onCreateAccount={() => router.push('/register')}
          />

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
