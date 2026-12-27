/**
 * @file ForgotPasswordRequestStep.tsx
 * @description Step 1 of password recovery: registered email entry, inline error banner, and continue CTA.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { PressScale, SignaturePulseMark } from '../../ui';
import { ThemeColors } from '../../../constants/theme';
import { forgotPasswordStyles as styles } from './forgotPasswordStyles';

interface ForgotPasswordRequestStepProps {
  colors: ThemeColors;
  dangerInk: string;
  email: string;
  inlineError: string | null;
  isLoading: boolean;
  fieldBorder: (field: string) => string;
  onChangeEmail: (value: string) => void;
  onFocusField: (field: string | null) => void;
  onSubmit: () => void;
}

/** Step 1 form collecting the user's registered email to initiate password recovery. */
export function ForgotPasswordRequestStep({
  colors: c,
  dangerInk,
  email,
  inlineError,
  isLoading,
  fieldBorder,
  onChangeEmail,
  onFocusField,
  onSubmit,
}: ForgotPasswordRequestStepProps) {
  return (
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
          onChangeText={onChangeEmail}
          onFocus={() => onFocusField('email')}
          onBlur={() => onFocusField(null)}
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
        onPress={onSubmit}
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
  );
}
