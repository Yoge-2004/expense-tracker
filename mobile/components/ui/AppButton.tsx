/**
 * @file AppButton.tsx
 * @description Standardized pill button with Reanimated spring press feedback,
 * contrast-safe semantic variants, loading indicator, and optional icon slot.
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { PressScale } from './motion/MotionPrimitives';
import type { TooltipPlacement } from './appTooltipLayout';
import { SignaturePulseMark } from './motion/SignatureLoader';

export interface AppButtonProps {
  colors: ThemeColors;
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'tonal' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: keyof typeof Ionicons.glyphMap;
  iconPosition?: 'left' | 'right';
  /** Optional custom background/foreground pair (OCP extension for semantic form CTAs). */
  bgColor?: string;
  fgColor?: string;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  tooltip?: string | false;
  tooltipShortcut?: string;
  tooltipPlacement?: TooltipPlacement;
}

export const AppButton: React.FC<AppButtonProps> = React.memo(({
  colors: c,
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconPosition = 'left',
  bgColor,
  fgColor,
  loading = false,
  disabled = false,
  style,
  accessibilityLabel,
  tooltip,
  tooltipShortcut,
  tooltipPlacement,
}) => {
  const isDisabled = disabled || loading;

  const bg =
    bgColor ||
    (variant === 'primary'
      ? c.primary
      : variant === 'tonal'
        ? c.cardTotalBg
        : variant === 'danger'
          ? c.danger + '1A'
          : c.inputBg);

  const fg =
    fgColor ||
    (variant === 'primary'
      ? c.onPrimary
      : variant === 'tonal'
        ? ensureColorContrast(c.primary, c.cardTotalBg, 4.5)
        : variant === 'danger'
          ? ensureColorContrast(c.danger, c.card, 4.5)
          : c.text);

  const metrics =
    size === 'sm'
      ? { minHeight: 36, paddingHorizontal: 14, fontSize: 12.5, iconSize: 14 }
      : size === 'lg'
        ? { minHeight: 50, paddingHorizontal: 22, fontSize: 15, iconSize: 18 }
        : { minHeight: 42, paddingHorizontal: 18, fontSize: 13.5, iconSize: 16 };

  return (
    <PressScale
      onPress={onPress}
      disabled={isDisabled}
      haptic={variant === 'primary' ? 'medium' : 'light'}
      scaleTo={0.95}
      accessibilityLabel={accessibilityLabel ?? label}
      tooltip={tooltip}
      tooltipShortcut={tooltipShortcut}
      tooltipPlacement={tooltipPlacement}
      style={[
        styles.base,
        {
          minHeight: metrics.minHeight,
          paddingHorizontal: metrics.paddingHorizontal,
          backgroundColor: bg,
          opacity: isDisabled ? 0.6 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <SignaturePulseMark size="sm" color={fg} />
      ) : (
        <View style={styles.inner}>
          {icon && iconPosition === 'left' && (
            <Ionicons name={icon} size={metrics.iconSize} color={fg} />
          )}
          <Text numberOfLines={1} style={[styles.label, { color: fg, fontSize: metrics.fontSize }]}>
            {label}
          </Text>
          {icon && iconPosition === 'right' && (
            <Ionicons name={icon} size={metrics.iconSize} color={fg} />
          )}
        </View>
      )}
    </PressScale>
  );
});

AppButton.displayName = 'AppButton';

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  label: {
    fontWeight: '700',
  },
});
