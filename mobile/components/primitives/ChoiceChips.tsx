/**
 * ChoiceChips
 *
 * Single-choice selector rendered as a wrapping row of chips. Used for small option sets
 * (income type, which month an income counts toward, which category a refund pays back).
 */
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ThemedText as Text } from './ThemedText';
import { readableTextColor } from '../../constants/theme';

export interface ChoiceOption<T extends string | number> {
  value: T;
  label: string;
}

interface ChoiceChipsProps<T extends string | number> {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Colour of the selected chip. */
  accent?: string;
  /** Theme colours for unselected chips. */
  colors: { card: string; border: string; textMuted: string; inputBg?: string; success?: string; primary?: string };
}

export function ChoiceChips<T extends string | number>({
  options,
  value,
  onChange,
  accent,
  colors,
}: ChoiceChipsProps<T>) {
  const resolvedAccent = accent || colors.success || colors.primary || '#1E7A50';
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <TouchableOpacity
            key={String(option.value)}
            activeOpacity={0.8}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? resolvedAccent : (colors.inputBg || colors.card),
              },
            ]}
          >
            <Text style={[styles.label, { color: selected ? readableTextColor(resolvedAccent) : colors.textMuted }, selected && styles.labelSelected]}>
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  labelSelected: {
    fontWeight: '700',
  },
});
