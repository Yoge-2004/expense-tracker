/**
 * @file AppKeypadView.tsx
 * @description Numeric and decimal currency keypad grid rendered inside `AppKeyboardSheet`.
 */

import React from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import type { ThemeColors } from '../../constants/theme';
import { DECIMAL_KEYPAD_ROWS, NUMERIC_KEYPAD_ROWS } from './keyboardLayouts';
import { appKeyboardStyles as styles } from './appKeyboardStyles';

interface AppKeypadViewProps {
  mode: 'numeric' | 'decimal';
  colors: ThemeColors;
  submitLabel: string;
  onInsert: (token: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onSubmit: () => void;
}

/** Tactile 4-row numeric/decimal keypad with backspace, clear, and primary submit button. */
export const AppKeypadView: React.FC<AppKeypadViewProps> = ({
  mode,
  colors: c,
  submitLabel,
  onInsert,
  onBackspace,
  onClear,
  onSubmit,
}) => {
  const rows = mode === 'decimal' ? DECIMAL_KEYPAD_ROWS : NUMERIC_KEYPAD_ROWS;

  return (
    <>
      {rows.map((row, rowIdx) => (
        <View key={rowIdx} style={styles.row}>
          {row.map((token) => {
            const isBack = token === 'BKSP';
            const isClr = token === 'CLR';
            return (
              <Pressable
                key={token}
                onPress={isBack ? onBackspace : isClr ? onClear : () => onInsert(token)}
                onLongPress={isBack ? onClear : undefined}
                accessibilityRole="button"
                accessibilityLabel={isBack ? 'Backspace' : isClr ? 'Clear' : token}
                style={({ pressed }) => [
                  styles.keypadKey,
                  {
                    backgroundColor: isBack || isClr ? c.surface : c.card,
                    borderColor: c.border,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                {isBack ? (
                  <Ionicons name="backspace-outline" size={22} color={c.text} />
                ) : (
                  <Text style={[styles.keypadText, { color: c.text }]}>{token}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={styles.keypadActionRow}>
        <Pressable
          onPress={onSubmit}
          accessibilityRole="button"
          accessibilityLabel={submitLabel}
          style={({ pressed }) => [
            styles.keypadSubmitBtn,
            { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Ionicons name="checkmark-outline" size={18} color={c.onPrimary} />
          <Text style={[styles.keyTextSm, { color: c.onPrimary }]}>{submitLabel}</Text>
        </Pressable>
      </View>
    </>
  );
};
