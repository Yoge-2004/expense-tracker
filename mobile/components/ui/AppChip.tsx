/**
 * @file AppChip.tsx
 * @description Standardized borderless pill chip with Reanimated press scale and optional
 * custom accent color (e.g. per-category colors).
 */

import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { PressScale } from './motion/MotionPrimitives';
import type { TooltipPlacement } from './appTooltipLayout';

export interface AppChipProps {
  colors: ThemeColors;
  label: string;
  selected?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Optional custom tint hue for icon/active pill (e.g. category color). */
  accentColor?: string;
  numeric?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  tooltip?: string | false;
  tooltipPlacement?: TooltipPlacement;
}

export const AppChip: React.FC<AppChipProps> = React.memo(({
  colors: c,
  label,
  selected = false,
  icon,
  accentColor,
  numeric = false,
  onPress,
  style,
  accessibilityLabel,
  tooltip,
  tooltipPlacement,
}) => {
  const activeBg = accentColor || c.primary;
  const idleBg = c.inputBg;
  const activeFg = accentColor ? ensureColorContrast(c.onPrimary, activeBg, 4.5) : c.onPrimary;
  const idleIconFg = accentColor
    ? ensureColorContrast(accentColor, idleBg, 3.6)
    : c.textMuted;

  return (
    <PressScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.94}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      tooltip={tooltip}
      tooltipPlacement={tooltipPlacement}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? activeBg : idleBg,
        },
        style,
      ]}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={14}
          color={selected ? activeFg : idleIconFg}
        />
      )}
      <Text
        numeric={numeric}
        numberOfLines={1}
        style={[
          styles.label,
          {
            color: selected ? activeFg : c.text,
            fontWeight: selected ? '700' : '500',
          },
        ]}
      >
        {label}
      </Text>
    </PressScale>
  );
});

AppChip.displayName = 'AppChip';

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: radius.pill,
  },
  label: {
    fontSize: 12.5,
  },
});
