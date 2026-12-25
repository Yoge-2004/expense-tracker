/**
 * @file CategoryIcon.tsx
 * @description Single source of truth for multi-color category iconography across ledger rows,
 * forms, recurring items, and category managers. Automatically guarantees readable contrast.
 */

import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ThemeColors,
  ensureColorContrast,
  getCategoryColor,
  getCategoryIconName,
} from '../../constants/theme';

export interface CategoryIconProps {
  colors: ThemeColors;
  name?: string | null;
  /** Optional explicit override icon (e.g. arrow-down for income, shield for deposit). */
  iconOverride?: keyof typeof Ionicons.glyphMap;
  /** Optional explicit semantic color (e.g. c.success for income, c.textMuted for custody). */
  colorOverride?: string;
  size?: 'sm' | 'md' | 'lg';
  shape?: 'squircle' | 'circle';
  /** Surface behind this badge so icon tint passes contrast cleanly. */
  surface?: string;
  style?: StyleProp<ViewStyle>;
}

export const CategoryIcon: React.FC<CategoryIconProps> = React.memo(({
  colors: c,
  name,
  iconOverride,
  colorOverride,
  size = 'md',
  shape = 'squircle',
  surface,
  style,
}) => {
  const dims =
    size === 'sm'
      ? { box: 32, icon: 16, r: 10 }
      : size === 'lg'
        ? { box: 44, icon: 21, r: 14 }
        : { box: 38, icon: 18, r: 12 };

  const baseColor = colorOverride || getCategoryColor(name, undefined, c.paletteColors).color;
  const badgeBg = baseColor + '20';
  const contrastSurface = surface || c.card;
  const iconColor = ensureColorContrast(baseColor, contrastSurface, 4.0);
  const iconName = iconOverride || getCategoryIconName(name);

  return (
    <View
      style={[
        styles.badge,
        {
          width: dims.box,
          height: dims.box,
          borderRadius: shape === 'circle' ? dims.box / 2 : dims.r,
          backgroundColor: badgeBg,
        },
        style,
      ]}
    >
      <Ionicons name={iconName} size={dims.icon} color={iconColor} />
    </View>
  );
});

CategoryIcon.displayName = 'CategoryIcon';

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
