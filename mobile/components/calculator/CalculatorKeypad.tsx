/**
 * @file CalculatorKeypad.tsx
 * @description Tactile 5-row borderless keypad grid for `FloatingCalculator`.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import type { ThemeColors } from '../../constants/theme';
import { floatingCalculatorStyles as styles } from './floatingCalculatorStyles';

export interface CalculatorKeypadProps {
  colors: ThemeColors;
  isLight: boolean;
  compact?: boolean;
  primaryInk: string;
  dangerInk: string;
  opActive: (op: string) => boolean;
  onClear: () => void;
  onNegate: () => void;
  onPercent: () => void;
  onOperator: (op: string) => void;
  onDigit: (d: string) => void;
  onDecimal: () => void;
  onBackspace: () => void;
  onEquals: () => void;
}

const DIGIT_ROWS: readonly (readonly [string, string, string, string])[] = [
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
];

/** Five-row calculator keypad with active operator highlighting and tactile press feedback. */
export const CalculatorKeypad: React.FC<CalculatorKeypadProps> = ({
  colors: c,
  isLight,
  compact = false,
  primaryInk,
  dangerInk,
  opActive,
  onClear,
  onNegate,
  onPercent,
  onOperator,
  onDigit,
  onDecimal,
  onBackspace,
  onEquals,
}) => {
  const keyStyle = compact ? [styles.key, styles.keyCompact] : styles.key;
  const digitStyle = compact ? [styles.digitText, styles.digitTextCompact] : styles.digitText;
  const funcStyle = compact ? [styles.funcText, styles.funcTextCompact] : styles.funcText;
  const opStyle = compact ? [styles.opText, styles.opTextCompact] : styles.opText;

  return (
    <View style={[styles.keypad, compact && styles.keypadCompact]}>
      <View style={[styles.keyRow, compact && styles.keyRowCompact]}>
        <PressScale
          onPress={onClear}
          haptic="medium"
          scaleTo={0.92}
          style={[keyStyle, { backgroundColor: isLight ? c.danger + '16' : c.cardTotalBg }]}
        >
          <Text style={[funcStyle, { color: dangerInk }]}>AC</Text>
        </PressScale>
        <PressScale onPress={onNegate} haptic="light" scaleTo={0.92} style={[keyStyle, { backgroundColor: c.fillStrong }]}>
          <Text style={[funcStyle, { color: c.text }]}>±</Text>
        </PressScale>
        <PressScale onPress={onPercent} haptic="light" scaleTo={0.92} style={[keyStyle, { backgroundColor: c.fillStrong }]}>
          <Text style={[funcStyle, { color: c.text }]}>%</Text>
        </PressScale>
        <PressScale
          onPress={() => onOperator('÷')}
          haptic="light"
          scaleTo={0.92}
          style={[keyStyle, { backgroundColor: opActive('÷') ? c.primary : c.cardTotalBg }]}
        >
          <Text style={[opStyle, { color: opActive('÷') ? c.onPrimary : primaryInk }]}>÷</Text>
        </PressScale>
      </View>

      {DIGIT_ROWS.map(([d1, d2, d3, op]) => (
        <View key={op} style={[styles.keyRow, compact && styles.keyRowCompact]}>
          {[d1, d2, d3].map((d) => (
            <PressScale
              key={d}
              onPress={() => onDigit(d)}
              haptic="light"
              scaleTo={0.92}
              style={[keyStyle, { backgroundColor: c.inputBg }]}
            >
              <Text numeric style={[digitStyle, { color: c.text }]}>{d}</Text>
            </PressScale>
          ))}
          <PressScale
            onPress={() => onOperator(op)}
            haptic="light"
            scaleTo={0.92}
            style={[keyStyle, { backgroundColor: opActive(op) ? c.primary : c.cardTotalBg }]}
          >
            <Text style={[opStyle, { color: opActive(op) ? c.onPrimary : primaryInk }]}>{op}</Text>
          </PressScale>
        </View>
      ))}

      <View style={[styles.keyRow, compact && styles.keyRowCompact]}>
        <PressScale onPress={() => onDigit('0')} haptic="light" scaleTo={0.92} style={[keyStyle, { backgroundColor: c.inputBg }]}>
          <Text numeric style={[digitStyle, { color: c.text }]}>0</Text>
        </PressScale>
        <PressScale onPress={onDecimal} haptic="light" scaleTo={0.92} style={[keyStyle, { backgroundColor: c.inputBg }]}>
          <Text numeric style={[digitStyle, { color: c.text }]}>.</Text>
        </PressScale>
        <PressScale
          onPress={onBackspace}
          haptic="light"
          scaleTo={0.92}
          style={[keyStyle, { backgroundColor: c.fillStrong }]}
          accessibilityLabel="Backspace"
        >
          <Ionicons name="backspace-outline" size={compact ? 19 : 22} color={c.text} />
        </PressScale>
        <PressScale
          onPress={onEquals}
          haptic="medium"
          scaleTo={0.92}
          style={[keyStyle, { backgroundColor: c.primary }]}
          accessibilityLabel="Equals"
        >
          <Text style={[opStyle, { color: c.onPrimary }]}>=</Text>
        </PressScale>
      </View>
    </View>
  );
};
