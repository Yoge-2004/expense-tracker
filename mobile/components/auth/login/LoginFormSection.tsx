/**
 * @file LoginFormSection.tsx
 * @description Email/password form, inline validation feedback, remember-me toggle,
 * submit CTA, and auth footer links for LoginScreen.
 */

import React, { useRef } from 'react';
import { View, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedTextInput as TextInput, ThemedText as Text } from '../../primitives/ThemedText';
import { AnimatedButton } from '../../primitives/AnimatedButton';
import { hitSlop, ThemeColors } from '../../../constants/theme';
import { loginStyles as styles } from './loginStyles';

export interface LoginFormSectionProps {
  colors: ThemeColors;
  primaryInk: string;
  email: string;
  onChangeEmail: (value: string) => void;
  password: string;
  onChangePassword: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  focusedField: string | null;
  onFocusField: (field: string | null) => void;
  inlineError: string | null;
  rememberMe: boolean;
  onToggleRememberMe: () => void;
  isLoading: boolean;
  onSubmit: () => void;
  onForgotPassword: () => void;
  onCreateAccount: () => void;
}

export const LoginFormSection = React.memo(function LoginFormSection({
  colors: c,
  primaryInk,
  email,
  onChangeEmail,
  password,
  onChangePassword,
  showPassword,
  onToggleShowPassword,
  focusedField,
  onFocusField,
  inlineError,
  rememberMe,
  onToggleRememberMe,
  isLoading,
  onSubmit,
  onForgotPassword,
  onCreateAccount,
}: LoginFormSectionProps) {
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const fieldBorder = (field: string) => (focusedField === field ? c.primary : c.border);

  return (
    <>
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
            onSubmitEditing={() => passwordRef.current?.focus()}
            value={email}
            onChangeText={onChangeEmail}
            onFocus={() => onFocusField('email')}
            onBlur={() => onFocusField(null)}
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
              ref={passwordRef}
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
              onSubmitEditing={onSubmit}
              value={password}
              onChangeText={onChangePassword}
              onFocus={() => onFocusField('password')}
              onBlur={() => onFocusField(null)}
            />
            <Pressable
              onPress={onToggleShowPassword}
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
          <Text accessibilityLiveRegion="polite" style={[styles.errorText, { color: c.danger }]}>
            {inlineError}
          </Text>
        )}

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: rememberMe }}
          onPress={onToggleRememberMe}
          style={styles.rememberRow}
        >
          <Ionicons
            name={rememberMe ? 'checkbox' : 'square-outline'}
            size={18}
            color={rememberMe ? primaryInk : c.textMuted}
          />
          <Text style={[styles.rememberText, { color: c.textMuted }]}>Keep me signed in</Text>
        </Pressable>

        <AnimatedButton
          title="Continue"
          onPress={onSubmit}
          loading={isLoading}
          disabled={isLoading}
          style={[styles.primaryBtn, { backgroundColor: c.primary }]}
          textStyle={[styles.primaryBtnText, { color: c.onPrimary }]}
        />
      </View>

      <View style={styles.footerLinks}>
        <Pressable
          onPress={onForgotPassword}
          hitSlop={hitSlop.md}
          accessibilityRole="button"
          accessibilityLabel="Forgot password"
        >
          <Text style={[styles.linkMuted, { color: c.textMuted }]}>Forgot password?</Text>
        </Pressable>
        <Text style={[styles.dotSep, { color: c.textMuted }]}>·</Text>
        <Pressable
          onPress={onCreateAccount}
          hitSlop={hitSlop.md}
          accessibilityRole="button"
          accessibilityLabel="Create account"
        >
          <Text style={[styles.linkStrong, { color: primaryInk }]}>Create account</Text>
        </Pressable>
      </View>
    </>
  );
});
