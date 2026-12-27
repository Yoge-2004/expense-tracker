/**
 * @file AppCard.tsx
 * @description Reusable borderless tonal surface card (SRP & OCP).
 * Supports static or interactive cards (`PressScale`) across variants.
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { ThemeColors, radius } from '../../constants/theme';
import { PressScale } from './motion/MotionPrimitives';

export interface AppCardProps {
  colors: ThemeColors;
  variant?: 'default' | 'tonal' | 'inset';
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  children: React.ReactNode;
}

export const AppCard: React.FC<AppCardProps> = React.memo(({
  colors: c,
  variant = 'default',
  size = 'md',
  style,
  onPress,
  accessibilityLabel,
  children,
}) => {
  const bg =
    variant === 'tonal'
      ? c.cardTotalBg
      : variant === 'inset'
        ? c.inputBg
        : c.card;

  const sizeStyle =
    size === 'sm'
      ? styles.sm
      : size === 'lg'
        ? styles.lg
        : styles.md;

  if (onPress) {
    return (
      <PressScale
        onPress={onPress}
        haptic="light"
        scaleTo={0.98}
        accessibilityLabel={accessibilityLabel}
        style={[sizeStyle, { backgroundColor: bg }, style]}
      >
        {children}
      </PressScale>
    );
  }

  return (
    <View style={[sizeStyle, { backgroundColor: bg }, style]}>
      {children}
    </View>
  );
});

AppCard.displayName = 'AppCard';

const styles = StyleSheet.create({
  sm: {
    borderRadius: radius.md,
    padding: 12,
  },
  md: {
    borderRadius: radius.lg,
    padding: 16,
  },
  lg: {
    borderRadius: radius.xl,
    padding: 20,
  },
});
