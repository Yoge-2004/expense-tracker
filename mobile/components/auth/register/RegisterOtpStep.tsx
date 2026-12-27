/**
 * @file RegisterOtpStep.tsx
 * @description Email OTP verification step for the account registration flow.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { PressScale, SignaturePulseMark } from '../../ui';
import { registerStyles as styles } from './registerStyles';
import { hitSlop, ThemeColors } from '../../../constants/theme';

export interface RegisterOtpStepProps {
  colors: ThemeColors;
  primaryInk: string;
  dangerInk: string;
  otp: string;
  isLoading: boolean;
  inlineError: string | null;
  focusedField: string | null;
  onChangeOtp: (v: string) => void;
  onFocusField: (field: string | null) => void;
  onEditDetails: () => void;
  onResendOtp: () => void;
  onVerify: () => void;
}

/** 6-digit email verification code entry and submission step. */
export const RegisterOtpStep: React.FC<RegisterOtpStepProps> = ({
  colors: c,
  primaryInk,
  dangerInk,
  otp,
  isLoading,
  inlineError,
  focusedField,
  onChangeOtp,
  onFocusField,
  onEditDetails,
  onResendOtp,
  onVerify,
}) => (
  <View style={styles.formStack}>
    <View style={styles.fieldGroup}>
      <Text style={[styles.label, { color: c.text }]}>Verification code</Text>
      <TextInput
        nativeID="reg-otp"
        style={[
          styles.inputBox,
          {
            backgroundColor: c.inputBg,
            borderColor: focusedField === 'otp' ? c.primary : 'transparent',
            color: c.text,
            letterSpacing: 6,
            fontSize: 22,
            fontWeight: '700',
          },
        ]}
        placeholder="123456"
        placeholderTextColor={c.textMuted}
        keyboardType="number-pad"
        maxLength={6}
        value={otp}
        onChangeText={onChangeOtp}
        onFocus={() => onFocusField('otp')}
        onBlur={() => onFocusField(null)}
      />
    </View>

    <View style={styles.rowBetween}>
      <Pressable onPress={onEditDetails} hitSlop={hitSlop.md} accessibilityRole="button">
        <Text style={[styles.linkText, { color: c.textMuted }]}>Edit details</Text>
      </Pressable>
      <Pressable onPress={onResendOtp} disabled={isLoading} hitSlop={hitSlop.md} accessibilityRole="button">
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
      onPress={onVerify}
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
);
