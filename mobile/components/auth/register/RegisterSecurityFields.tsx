/**
 * @file RegisterSecurityFields.tsx
 * @description Password, strength meter, confirm password, and optional 6-digit recovery PIN inputs.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../../primitives/ThemedText';
import { registerStyles as styles } from './registerStyles';
import { ensureColorContrast, hitSlop, ThemeColors } from '../../../constants/theme';
import type { PasswordStrength } from '../../../utils/ledger/smartEntry';

export interface RegisterSecurityFieldsProps {
  colors: ThemeColors;
  primaryInk: string;
  password: string;
  confirmPassword: string;
  securityPin: string;
  showPassword: boolean;
  showConfirmPassword: boolean;
  focusedField: string | null;
  strength: PasswordStrength;
  onChangePassword: (v: string) => void;
  onChangeConfirmPassword: (v: string) => void;
  onChangeSecurityPin: (v: string) => void;
  onToggleShowPassword: () => void;
  onToggleShowConfirmPassword: () => void;
  onFocusField: (field: string | null) => void;
}

/** Password, live strength feedback, confirmation, and optional 6-digit PIN section. */
export const RegisterSecurityFields: React.FC<RegisterSecurityFieldsProps> = ({
  colors: c,
  primaryInk,
  password,
  confirmPassword,
  securityPin,
  showPassword,
  showConfirmPassword,
  focusedField,
  strength,
  onChangePassword,
  onChangeConfirmPassword,
  onChangeSecurityPin,
  onToggleShowPassword,
  onToggleShowConfirmPassword,
  onFocusField,
}) => {
  const fieldBorder = (field: string) => (focusedField === field ? c.primary : 'transparent');
  const strengthColor = c[strength.toneKey];

  return (
    <>
      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: c.text }]}>Password</Text>
        <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('password') }]}>
          <TextInput
            nativeID="reg-password"
            style={[styles.passwordInput, { color: c.text }]}
            placeholder="Min 8 characters"
            placeholderTextColor={c.textMuted}
            secureTextEntry={!showPassword}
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
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
          </Pressable>
        </View>
        {password.length > 0 && (
          <View style={styles.strengthWrap}>
            <View style={styles.strengthBars}>
              {[1, 2, 3, 4].map((step) => (
                <View
                  key={step}
                  style={[styles.strengthBar, { backgroundColor: step <= strength.score ? strengthColor : c.trackBg }]}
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
        <Text style={[styles.label, { color: c.text }]}>Confirm password</Text>
        <View style={[styles.passwordWrap, { backgroundColor: c.inputBg, borderColor: fieldBorder('confirmPassword') }]}>
          <TextInput
            nativeID="reg-confirm-password"
            style={[styles.passwordInput, { color: c.text }]}
            placeholder="Re-enter password"
            placeholderTextColor={c.textMuted}
            secureTextEntry={!showConfirmPassword}
            value={confirmPassword}
            onChangeText={onChangeConfirmPassword}
            onFocus={() => onFocusField('confirmPassword')}
            onBlur={() => onFocusField(null)}
          />
          <Pressable
            onPress={onToggleShowConfirmPassword}
            hitSlop={hitSlop.md}
            accessibilityRole="button"
            accessibilityLabel={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            style={styles.eyeBtn}
          >
            <Ionicons name={showConfirmPassword ? 'eye-off-outline' : 'eye-outline'} size={19} color={c.textMuted} />
          </Pressable>
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.rowBetween}>
          <Text style={[styles.label, { color: c.text }]}>6-digit recovery PIN</Text>
          <Text style={[styles.optionalTag, { color: primaryInk }]}>Optional</Text>
        </View>
        <TextInput
          nativeID="reg-pin"
          style={[styles.inputBox, { backgroundColor: c.inputBg, borderColor: fieldBorder('securityPin'), color: c.text, letterSpacing: 4, fontVariant: ['tabular-nums'] }]}
          placeholder="••••••"
          placeholderTextColor={c.textMuted}
          keyboardType="number-pad"
          maxLength={6}
          secureTextEntry
          value={securityPin}
          onChangeText={(val) => onChangeSecurityPin(val.replace(/[^0-9]/g, ''))}
          onFocus={() => onFocusField('securityPin')}
          onBlur={() => onFocusField(null)}
        />
      </View>
    </>
  );
};
