/**
 * @file SettingsRow.tsx
 * @description Reusable settings row adhering to SRP and Open/Closed principles.
 * Supports navigation rows (with chevron), value rows, toggle rows (`LuxurySwitch`),
 * custom leading/trailing slots, and destructive actions without duplicating layout styles.
 */

import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { LuxurySwitch } from './../ui/MotionPrimitives';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../hooks/useDesktopInteractions';

export interface SettingsRowProps {
  colors: ThemeColors;
  title: string;
  subtitle?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Optional custom leading visual (e.g. currency symbol text). */
  leading?: React.ReactNode;
  iconTone?: 'muted' | 'primary' | 'success' | 'warning' | 'danger';
  /** Right-aligned muted value label (e.g. "₹ INR" or "Active"). */
  value?: string;
  valueTone?: 'muted' | 'success' | 'danger';
  /** Renders a custom trailing control (takes precedence over chevron). */
  trailing?: React.ReactNode;
  /** Renders a chevron only when the row pushes/opens another surface. */
  showChevron?: boolean;
  /** Optional chevron icon override for collapsible rows. */
  chevronIcon?: 'chevron-forward' | 'chevron-up' | 'chevron-down';
  /** Renders a destructive action row. */
  destructive?: boolean;
  /** Omits bottom hairline divider for the last row in a section. */
  isLast?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityExpanded?: boolean;
}

export const SettingsRow: React.FC<SettingsRowProps> = React.memo(({
  colors: c,
  title,
  subtitle,
  icon,
  leading,
  iconTone = 'muted',
  value,
  valueTone = 'muted',
  trailing,
  showChevron = false,
  chevronIcon = 'chevron-forward',
  destructive = false,
  isLast = false,
  onPress,
  accessibilityLabel,
  accessibilityExpanded,
}) => {
  const pointerState = usePointerAndFocusState(!onPress);

  const resolveIconColor = () => {
    if (destructive || iconTone === 'danger') return ensureColorContrast(c.danger, c.card, 4.5);
    if (iconTone === 'primary') return ensureColorContrast(c.primary, c.card, 4.5);
    if (iconTone === 'success') return ensureColorContrast(c.success, c.card, 4.5);
    if (iconTone === 'warning') return ensureColorContrast(c.warning, c.card, 4.5);
    return c.textMuted;
  };

  const resolveValueColor = () => {
    if (valueTone === 'success') return ensureColorContrast(c.success, c.card, 4.5);
    if (valueTone === 'danger') return ensureColorContrast(c.danger, c.card, 4.5);
    return c.textMuted;
  };

  const titleColor = destructive ? ensureColorContrast(c.danger, c.card, 4.5) : c.text;

  const content = (
    <View
      style={[
        styles.row,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
      ]}
    >
      <View style={styles.left}>
        {(leading || icon) && (
          <View style={styles.iconBox}>
            {leading ?? (icon ? <Ionicons name={icon} size={18} color={resolveIconColor()} /> : null)}
          </View>
        )}
        <View style={styles.texts}>
          <Text style={[styles.title, { color: titleColor, fontWeight: destructive ? '600' : '600' }]}>
            {title}
          </Text>
          {!!subtitle && (
            <Text style={[styles.subtitle, { color: c.textMuted }]}>{subtitle}</Text>
          )}
        </View>
      </View>

      {trailing ? (
        trailing
      ) : (value || showChevron) ? (
        <View style={styles.right}>
          {!!value && (
            <Text numeric style={[styles.valueText, { color: resolveValueColor() }]}>
              {value}
            </Text>
          )}
          {showChevron && (
            <Ionicons name={chevronIcon} size={18} color={c.textMuted} />
          )}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <Pressable
      focusable
      {...pointerState.interactiveHandlers}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={accessibilityExpanded !== undefined ? { expanded: accessibilityExpanded } : undefined}
      style={(pressState) => {
        const { pressed, hovered, focused } = readPressState(pressState, pointerState);
        return [
          getPointerCursorStyle(false),
          (pressed || hovered) && { backgroundColor: c.fillSubtle },
          pressed && { opacity: 0.88 },
          getFocusRingStyle(focused, c.primary, 10),
        ];
      }}
    >
      {content}
    </Pressable>
  );
});

SettingsRow.displayName = 'SettingsRow';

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

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 52,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  iconBox: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  texts: {
    flex: 1,
  },
  title: {
    fontSize: 14.5,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
  },
  valueText: {
    fontSize: 13,
    fontWeight: '500',
  },
});
