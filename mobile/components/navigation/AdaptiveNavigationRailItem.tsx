/**
 * @file AdaptiveNavigationRailItem.tsx
 * @description Drawer/rail navigation item buttons and shortcuts trigger extracted from AdaptiveNavigationRail (SRP).
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThemeColors } from '../../constants/theme';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
} from '../../hooks/desktop/useDesktopInteractions';
import { AppTooltip } from '../ui/AppTooltip';
import { M3Icon } from './M3TabIcon';
import { TAB_META, tabLayoutStyles as styles } from './tabLayoutStyles';

type TabMetaEntry = (typeof TAB_META)[string] | undefined;

export interface NavigationRailItemProps {
  isDrawer: boolean;
  focused: boolean;
  label: string;
  a11yLabel: string;
  meta: TabMetaEntry;
  colors: ThemeColors;
  activeColor: string;
  tint: string;
  onPress: () => void;
  onLongPress: () => void;
}

/** Renders an individual navigation tab item in either expanded drawer or compact rail presentation. */
export function NavigationRailItem({
  isDrawer,
  focused,
  label,
  a11yLabel,
  meta,
  colors,
  activeColor,
  tint,
  onPress,
  onLongPress,
}: NavigationRailItemProps) {
  if (isDrawer) {
    return (
      <Pressable
        focusable
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={a11yLabel}
        onPress={onPress}
        onLongPress={onLongPress}
        style={(pressState) => {
          const { pressed, hovered, focused: isKeyFocused } = readPressState(pressState);
          return [
            styles.drawerItem,
            getPointerCursorStyle(false),
            focused && { backgroundColor: colors.fillStrong },
            !focused && (hovered || pressed) && { backgroundColor: colors.fillSubtle },
            pressed && styles.pressedItem,
            getFocusRingStyle(isKeyFocused, activeColor, 12),
          ];
        }}
      >
        {focused ? <View style={[styles.drawerAccentBar, { backgroundColor: activeColor }]} /> : null}
        <Ionicons
          name={focused ? meta?.iconFocused ?? 'ellipse' : meta?.iconOutline ?? 'ellipse-outline'}
          size={meta?.iconSize ?? 21}
          color={tint}
        />
        <Text
          style={[styles.drawerLabel, { color: tint, fontWeight: focused ? '700' : '500' }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    );
  }

  return (
    <AppTooltip
      label={meta?.drawerLabel ?? label}
      shortcut={meta?.shortcut}
      colors={colors}
      placement="right"
    >
      <Pressable
        focusable
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={a11yLabel}
        onPress={onPress}
        onLongPress={onLongPress}
        style={(pressState) => {
          const { pressed, hovered, focused: isKeyFocused } = readPressState(pressState);
          return [
            styles.railItem,
            getPointerCursorStyle(false),
            !focused && (hovered || pressed) && { backgroundColor: colors.fillSubtle },
            pressed && styles.pressedItem,
            getFocusRingStyle(isKeyFocused, activeColor, 14),
          ];
        }}
      >
        {focused ? <View style={[styles.railAccentBar, { backgroundColor: activeColor }]} /> : null}
        <M3Icon
          focused={focused}
          iconFocused={meta?.iconFocused ?? 'ellipse'}
          iconOutline={meta?.iconOutline ?? 'ellipse-outline'}
          size={meta?.iconSize ?? 21}
          color={tint}
          pillBg={colors.fillStrong}
        />
        <Text
          style={[styles.railLabel, { color: tint, fontWeight: focused ? '700' : '600' }]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    </AppTooltip>
  );
}

interface ShortcutsButtonProps {
  isDrawer: boolean;
  colors: ThemeColors;
  activeColor: string;
  inactiveColor: string;
  onOpenShortcuts: () => void;
}

/** Footer button opening the keyboard shortcuts help sheet. */
export function NavigationShortcutsButton({
  isDrawer,
  colors,
  activeColor,
  inactiveColor,
  onOpenShortcuts,
}: ShortcutsButtonProps) {
  return (
    <AppTooltip
      label="Keyboard shortcuts"
      shortcut="?"
      colors={colors}
      placement="right"
      disabled={isDrawer}
    >
      <Pressable
        focusable
        accessibilityRole="button"
        accessibilityLabel="Keyboard shortcuts"
        onPress={onOpenShortcuts}
        style={(pressState) => {
          const { pressed, hovered, focused: isKeyFocused } = readPressState(pressState);
          return [
            isDrawer ? styles.shortcutDrawerBtn : styles.shortcutRailBtn,
            getPointerCursorStyle(false),
            {
              backgroundColor: hovered || pressed ? colors.fillSubtle : 'transparent',
              borderColor: colors.border,
            },
            getFocusRingStyle(isKeyFocused, activeColor, 10),
          ];
        }}
      >
        <Ionicons name="keypad-outline" size={16} color={inactiveColor} />
        {isDrawer ? (
          <>
            <Text style={[styles.shortcutLabel, { color: inactiveColor }]} numberOfLines={1}>
              Shortcuts
            </Text>
            <View style={[styles.shortcutKbd, { backgroundColor: colors.keyBg, borderColor: colors.border }]}>
              <Text style={[styles.shortcutKbdText, { color: inactiveColor }]}>?</Text>
            </View>
          </>
        ) : null}
      </Pressable>
    </AppTooltip>
  );
}
