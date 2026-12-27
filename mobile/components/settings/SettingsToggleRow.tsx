/**
 * @file SettingsToggleRow.tsx
 * @description Toggle row variant wrapping `SettingsRow` with `LuxurySwitch`.
 */

import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ThemeColors } from '../../constants/theme';
import { LuxurySwitch } from '../ui/motion/MotionPrimitives';
import { SettingsRow } from './SettingsRow';

export interface SettingsToggleRowProps {
  colors: ThemeColors;
  isLight?: boolean;
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconTone?: 'muted' | 'primary' | 'success' | 'warning' | 'danger';
  value: boolean;
  onValueChange: (next: boolean) => void;
  isLast?: boolean;
  accessibilityLabel?: string;
  activeColor?: string;
}

export const SettingsToggleRow: React.FC<SettingsToggleRowProps> = React.memo(({
  colors: c,
  isLight,
  title,
  subtitle,
  icon,
  iconTone = 'primary',
  value,
  onValueChange,
  isLast = false,
  accessibilityLabel,
  activeColor,
}) => (
  <SettingsRow
    colors={c}
    title={title}
    subtitle={subtitle}
    icon={icon}
    iconTone={iconTone}
    isLast={isLast}
    onPress={() => onValueChange(!value)}
    accessibilityLabel={accessibilityLabel ?? title}
    trailing={
      <LuxurySwitch
        value={value}
        onValueChange={onValueChange}
        colors={c}
        isLight={isLight}
        activeColor={activeColor}
        accessibilityLabel={accessibilityLabel ?? title}
      />
    }
  />
));

SettingsToggleRow.displayName = 'SettingsToggleRow';
