/**
 * @file login.tsx
 * @description Calm, monochrome utility sign-in screen following the minimal-auth block pattern.
 */

import React from 'react';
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

/** Authentication screen supporting username/email login, Google OAuth2 sign-in, and biometric unlock. */
export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const state = useLoginHandlers();
  const c = state.themeColors || Colors[state.theme];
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
            <Pressable
              disabled={state.isGoogleLoading}
              onPress={state.handleGoogleSignIn}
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

            {state.isBiometricsAvailable && state.isBiometricEnabled && (
              <Pressable
                disabled={state.isBioLoading}
                onPress={state.handleBiometricSignIn}
                accessibilityRole="button"
                accessibilityLabel="Unlock with biometrics"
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

          {state.deviceCopies > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={state.handleExportDeviceCopies}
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
