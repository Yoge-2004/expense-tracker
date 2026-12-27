/**
 * @file AppInput.tsx
 * @description Standardized borderless tonal input with leading icon, label, focus ring,
 * error line, and optional trailing slot (SRP & OCP).
 */

import React, { useState } from 'react';
import { StyleProp, StyleSheet, TextInputProps, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text, ThemedTextInput as TextInput } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';

export interface AppInputProps extends Omit<TextInputProps, 'style'> {
  colors: ThemeColors;
  label?: string;
  labelRight?: React.ReactNode;
  icon?: keyof typeof Ionicons.glyphMap;
  error?: string;
  numeric?: boolean;
  accentColor?: string;
  trailing?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

export const AppInput: React.FC<AppInputProps> = React.memo(({
  colors: c,
  label,
  labelRight,
  icon,
  error,
  numeric = false,
  accentColor,
  trailing,
  containerStyle,
  onFocus,
  onBlur,
  ...rest
}) => {
  const [focused, setFocused] = useState(false);
  const accent = accentColor || c.primary;
  const accentInk = ensureColorContrast(accent, c.inputBg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <View style={[styles.group, containerStyle]}>
      {(label || labelRight) && (
        <View style={styles.labelRow}>
          {!!label && <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text>}
          {labelRight}
        </View>
      )}
      <View
        style={[
          styles.field,
          {
            backgroundColor: c.inputBg,
            borderColor: error ? c.danger : focused ? accent : 'transparent',
          },
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={18}
            color={error ? c.danger : focused ? accentInk : c.textMuted}
          />
        )}
        <TextInput
          {...rest}
          placeholderTextColor={c.textMuted}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            { color: c.text },
            numeric && { fontVariant: ['tabular-nums'], fontFamily: 'IBMPlexMono_500Medium' },
          ]}
        />
        {trailing}
      </View>
      {!!error && <Text style={[styles.error, { color: dangerInk }]}>{error}</Text>}
    </View>
  );
});

AppInput.displayName = 'AppInput';

const styles = StyleSheet.create({
  group: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1.5,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 10,
  },
  error: {
    fontSize: 12,
    fontWeight: '500',
  },
});
