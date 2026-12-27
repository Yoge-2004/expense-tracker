/** OTP verification and new-password entry step for the Forgot Password flow. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { PressScale, SignaturePulseMark } from '../../ui';
import { ensureColorContrast, hitSlop, ThemeColors } from '../../../constants/theme';
import { forgotPasswordStyles as styles } from './forgotPasswordStyles';

interface PasswordStrength {
  score: number;
  label: string;
  hint: string;
}

export interface ForgotPasswordVerifyStepProps {
  colors: ThemeColors;
  primaryInk: string;
  linkInk: string;
  dangerInk: string;
  hasSecurityPin: boolean;
  isEmailVerificationEnabled: boolean;
  fingerprintReady: boolean;
  isLoading: boolean;
  code: string;
  newPassword: string;
  confirmPassword: string;
  showPassword: boolean;
  showConfirmPassword: boolean;
  inlineError: string | null;
  strength: PasswordStrength;
  strengthColor: string;
  fieldBorder: (field: string) => string;
  onChangeCode: (value: string) => void;
  onChangeNewPassword: (value: string) => void;
  onChangeConfirmPassword: (value: string) => void;
  onToggleShowPassword: () => void;
  onToggleShowConfirmPassword: () => void;
  onFocusField: (field: string | null) => void;
  onChangeEmail: () => void;
  onResendCode: () => void;
  onFingerprintReset: () => void;
  onSubmitReset: () => void;
}

/** Step 2 form for ForgotPasswordScreen: 6-digit PIN/OTP, new password + strength meter, and reset CTA. */
export function ForgotPasswordVerifyStep({
  colors: c,
  primaryInk,
  linkInk,
  dangerInk,
  hasSecurityPin,
  isEmailVerificationEnabled,
  fingerprintReady,
  isLoading,
  code,
  newPassword,
  confirmPassword,
  showPassword,
  showConfirmPassword,
  inlineError,
  strength,
  strengthColor,
  fieldBorder,
  onChangeCode,
  onChangeNewPassword,
  onChangeConfirmPassword,
  onToggleShowPassword,
  onToggleShowConfirmPassword,
  onFocusField,
  onChangeEmail,
  onResendCode,
  onFingerprintReset,
  onSubmitReset,
}: ForgotPasswordVerifyStepProps) {
  return (
    <View style={styles.formStack}>
      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: c.text }]}>
          {hasSecurityPin ? '6-digit Security PIN' : '6-digit verification code'}
        </Text>
        <TextInput
          nativeID="forgot-code"
          style={[
            styles.inputBox,
            {
              backgroundColor: c.inputBg,
              borderColor: fieldBorder('code'),
              color: c.text,
              letterSpacing: 6,
              fontSize: 20,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
            },
          ]}
          placeholder="••••••"
          placeholderTextColor={c.textMuted}
          keyboardType="number-pad"
          maxLength={6}
          value={code}
          onChangeText={onChangeCode}
          secureTextEntry={hasSecurityPin}
          onFocus={() => onFocusField('code')}
          onBlur={() => onFocusField(null)}
        />
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: c.text }]}>New password</Text>
        <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('newPass') }]}>
          <TextInput
            nativeID="forgot-new-password"
            style={[styles.passwordInput, { color: c.text }]}
            placeholder="Min 8 characters"
            placeholderTextColor={c.textMuted}
            secureTextEntry={!showPassword}
            value={newPassword}
            onChangeText={onChangeNewPassword}
            onFocus={() => onFocusField('newPass')}
            onBlur={() => onFocusField(null)}
          />
          <Pressable onPress={onToggleShowPassword} hitSlop={hitSlop.md} accessibilityRole="button" style={styles.eyeBtn}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
          </Pressable>
        </View>
        {newPassword.length > 0 && (
          <View style={styles.strengthWrap}>
            <View style={styles.strengthBars}>
              {[1, 2, 3, 4].map((s) => (
                <View
                  key={s}
                  style={[
                    styles.strengthBar,
                    { backgroundColor: s <= strength.score ? strengthColor : c.trackBg },
                  ]}
                />
              ))}
            </View>
            <Text style={[styles.strengthLabel, { color: ensureColorContrast(strengthColor, c.bg, 4.5) }]}>
              {strength.label} · <Text style={{ color: c.textMuted }}>{strength.hint}</Text>
            </Text>
          </View>
        )}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: c.text }]}>Confirm new password</Text>
        <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('confPass') }]}>
          <TextInput
            nativeID="forgot-confirm-password"
            style={[styles.passwordInput, { color: c.text }]}
            placeholder="Re-enter password"
            placeholderTextColor={c.textMuted}
            secureTextEntry={!showConfirmPassword}
            value={confirmPassword}
            onChangeText={onChangeConfirmPassword}
            onFocus={() => onFocusField('confPass')}
            onBlur={() => onFocusField(null)}
          />
          <Pressable onPress={onToggleShowConfirmPassword} hitSlop={hitSlop.md} accessibilityRole="button" style={styles.eyeBtn}>
            <Ionicons name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
          </Pressable>
        </View>
      </View>

      <View style={styles.rowBetween}>
        <Pressable onPress={onChangeEmail} hitSlop={hitSlop.md} accessibilityRole="button">
          <Text style={[styles.linkText, { color: c.textMuted }]}>Change email</Text>
        </Pressable>
        {isEmailVerificationEnabled && !hasSecurityPin && (
          <Pressable onPress={onResendCode} disabled={isLoading} hitSlop={hitSlop.md} accessibilityRole="button">
            <Text style={[styles.linkText, { color: primaryInk }]}>Resend code</Text>
          </Pressable>
        )}
      </View>

      {inlineError && (
        <View accessibilityLiveRegion="polite" style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
          <Ionicons name="alert-circle-outline" size={16} color={dangerInk} />
          <Text style={[styles.errorText, { color: dangerInk }]}>{inlineError}</Text>
        </View>
      )}

      {fingerprintReady && (
        <PressScale
          disabled={isLoading}
          onPress={onFingerprintReset}
          style={[styles.altBtn, { backgroundColor: c.cardTotalBg }]}
          accessibilityLabel="Use fingerprint instead"
        >
          <Ionicons name="finger-print-outline" size={19} color={linkInk} />
          <Text style={[styles.altBtnText, { color: linkInk }]}>Use fingerprint instead</Text>
        </PressScale>
      )}

      <PressScale
        disabled={isLoading}
        onPress={onSubmitReset}
        style={[styles.submitBtn, { backgroundColor: c.primary, opacity: isLoading ? 0.72 : 1 }]}
        accessibilityLabel="Update password"
      >
        {isLoading ? (
          <SignaturePulseMark size="sm" color={c.onPrimary} />
        ) : (
          <Text style={[styles.btnText, { color: c.onPrimary }]}>Update password</Text>
        )}
      </PressScale>
    </View>
  );
}
