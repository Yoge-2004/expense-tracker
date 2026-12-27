/**
 * @file RegisterFormFields.tsx
 * @description Account creation form fields: Google sign-up CTA, identity inputs,
 * currency selector trigger, security fields, inline error banner, and submit button.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { PressScale, SignaturePulseMark } from '../../ui';
import { registerStyles as styles } from './registerStyles';
import { RegisterSecurityFields } from './RegisterSecurityFields';
import type { ThemeColors } from '../../../constants/theme';
import type { PasswordStrength } from '../../../utils/ledger/smartEntry';

interface CurrencyOption {
  code: string;
  flag: string;
  symbol: string;
}

export interface RegisterFormFieldsProps {
  colors: ThemeColors;
  primaryInk: string;
  dangerInk: string;
  name: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  securityPin: string;
  showPassword: boolean;
  showConfirmPassword: boolean;
  isLoading: boolean;
  isGoogleLoading: boolean;
  isEmailVerificationEnabled: boolean;
  inlineError: string | null;
  focusedField: string | null;
  strength: PasswordStrength;
  selectedCurrItem: CurrencyOption;
  onChangeName: (v: string) => void;
  onChangeUsername: (v: string) => void;
  onChangeEmail: (v: string) => void;
  onChangePassword: (v: string) => void;
  onChangeConfirmPassword: (v: string) => void;
  onChangeSecurityPin: (v: string) => void;
  onToggleShowPassword: () => void;
  onToggleShowConfirmPassword: () => void;
  onFocusField: (field: string | null) => void;
  onOpenCurrencyModal: () => void;
  onGoogleSignIn: () => void;
  onSubmit: () => void;
}

/** Primary registration form body rendered prior to optional email OTP verification. */
export const RegisterFormFields: React.FC<RegisterFormFieldsProps> = ({
  colors: c,
  primaryInk,
  dangerInk,
  name,
  username,
  email,
  password,
  confirmPassword,
  securityPin,
  showPassword,
  showConfirmPassword,
  isLoading,
  isGoogleLoading,
  isEmailVerificationEnabled,
  inlineError,
  focusedField,
  strength,
  selectedCurrItem,
  onChangeName,
  onChangeUsername,
  onChangeEmail,
  onChangePassword,
  onChangeConfirmPassword,
  onChangeSecurityPin,
  onToggleShowPassword,
  onToggleShowConfirmPassword,
  onFocusField,
  onOpenCurrencyModal,
  onGoogleSignIn,
  onSubmit,
}) => {
  const fieldBorder = (field: string) => (focusedField === field ? c.primary : 'transparent');

  return (
    <View style={styles.formStack}>
      <PressScale
        disabled={isGoogleLoading}
        onPress={onGoogleSignIn}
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
          onChangeText={onChangeName}
          onFocus={() => onFocusField('name')}
          onBlur={() => onFocusField(null)}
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
            onChangeText={(val) => onChangeUsername(val.toLowerCase().replace(/[^a-z0-9_.]/g, ''))}
            onFocus={() => onFocusField('username')}
            onBlur={() => onFocusField(null)}
          />
        </View>

        <View style={[styles.fieldGroup, styles.half]}>
          <Text style={[styles.label, { color: c.text }]}>Currency</Text>
          <PressScale
            onPress={onOpenCurrencyModal}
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
          onChangeText={onChangeEmail}
          onFocus={() => onFocusField('email')}
          onBlur={() => onFocusField(null)}
        />
      </View>

      <RegisterSecurityFields
        colors={c}
        primaryInk={primaryInk}
        password={password}
        confirmPassword={confirmPassword}
        securityPin={securityPin}
        showPassword={showPassword}
        showConfirmPassword={showConfirmPassword}
        focusedField={focusedField}
        strength={strength}
        onChangePassword={onChangePassword}
        onChangeConfirmPassword={onChangeConfirmPassword}
        onChangeSecurityPin={onChangeSecurityPin}
        onToggleShowPassword={onToggleShowPassword}
        onToggleShowConfirmPassword={onToggleShowConfirmPassword}
        onFocusField={onFocusField}
      />

      {inlineError && (
        <View accessibilityLiveRegion="polite" style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
          <Ionicons name="alert-circle-outline" size={16} color={dangerInk} />
          <Text style={[styles.errorText, { color: dangerInk }]}>{inlineError}</Text>
        </View>
      )}

      <PressScale
        disabled={isLoading}
        onPress={onSubmit}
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
  );
};
