/**
 * @file AdaptiveNavigationRail.tsx
 * @description Left-docked adaptive navigation rail (medium/expanded) and persistent
 * navigation drawer (large/desktop) for Expo Router `(tabs)` layouts.
 */

import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ThemeColors } from '../../constants/theme';
import {
  AdaptiveNavigationMode,
  NAVIGATION_DRAWER_WIDTH,
  NAVIGATION_RAIL_WIDTH,
} from '../../hooks/useWindowSizeClass';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
} from '../../hooks/useDesktopInteractions';
import { AppTooltip } from '../ui/AppTooltip';
import { M3Icon } from './M3TabIcon';
import { TAB_META, tabLayoutStyles as styles } from './tabLayoutStyles';

/** Standard custom tabBar props passed by Expo Router's `Tabs`. */
export type CustomTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

/** Minimal navigation contract used by {@link AdaptiveNavigationRail}. */
export type TabBarNavigationProp = {
  emit: (event: {
    type: string;
    target?: string;
    canPreventDefault?: boolean;
  }) => { defaultPrevented?: boolean };
  navigate: (name: string, params?: object) => void;
};

/** Props for {@link AdaptiveNavigationRail}. */
export interface AdaptiveNavigationRailProps extends CustomTabBarProps {
  navigation?: TabBarNavigationProp;
  mode: AdaptiveNavigationMode;
  colors: ThemeColors;
  activeColor: string;
  inactiveColor: string;
  insets: { top: number; right: number; bottom: number; left: number };
  onOpenShortcuts: () => void;
}

/** Adaptive left navigation rail / persistent drawer for tablet and desktop viewports. */
export function AdaptiveNavigationRail({
  state,
  descriptors,
  navigation,
  mode,
  colors,
  activeColor,
  inactiveColor,
  insets,
  onOpenShortcuts,
}: AdaptiveNavigationRailProps) {
  const isDrawer = mode === 'drawer';
  const railWidth = (isDrawer ? NAVIGATION_DRAWER_WIDTH : NAVIGATION_RAIL_WIDTH) + insets.left;

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.railContainer,
        {
          width: railWidth,
          backgroundColor: colors.surface,
          borderRightColor: colors.border,
          paddingLeft: insets.left + (isDrawer ? 12 : 6),
          paddingRight: isDrawer ? 12 : 6,
          paddingTop: Math.max(insets.top + 16, 20),
          paddingBottom: Math.max(insets.bottom + 16, 20),
        },
      ]}
    >
      <View style={[styles.brandRow, !isDrawer && styles.brandRowCompact]}>
        <View
          style={[
            styles.brandBadge,
            { backgroundColor: colors.fillStrong, borderColor: colors.border },
          ]}
        >
          <Ionicons name="wallet-outline" size={20} color={activeColor} />
        </View>
        {isDrawer ? (
          <View style={styles.brandTextWrap}>
            <Text style={[styles.brandTitle, { color: colors.text }]} numberOfLines={1}>
              Expense Tracker
            </Text>
            <Text style={[styles.brandSubtitle, { color: colors.textMuted }]} numberOfLines={1}>
              Ledger &amp; Lumina
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.railDivider, { backgroundColor: colors.border }]} />

      <View style={styles.railItems}>
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const options = descriptors[route.key]?.options;
          const meta = TAB_META[route.name];
          const label = isDrawer
            ? meta?.drawerLabel ?? options?.title ?? route.name
            : meta?.label ?? options?.title ?? route.name;
          const a11yLabel =
            meta?.accessibilityLabel ?? options?.tabBarAccessibilityLabel ?? label;
          const tint = focused ? activeColor : inactiveColor;

          const onPress = () => {
            const event = navigation?.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event?.defaultPrevented) {
              navigation?.navigate(route.name, route.params);
            }
          };

          const onLongPress = () => {
            navigation?.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          if (isDrawer) {
            return (
              <Pressable
                key={route.key}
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
                {focused ? (
                  <View style={[styles.drawerAccentBar, { backgroundColor: activeColor }]} />
                ) : null}
                <Ionicons
                  name={focused ? meta?.iconFocused ?? 'ellipse' : meta?.iconOutline ?? 'ellipse-outline'}
                  size={meta?.iconSize ?? 21}
                  color={tint}
                />
                <Text
                  style={[
                    styles.drawerLabel,
                    { color: tint, fontWeight: focused ? '700' : '500' },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            );
          }

          return (
            <AppTooltip
              key={route.key}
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
                {focused ? (
                  <View style={[styles.railAccentBar, { backgroundColor: activeColor }]} />
                ) : null}
                <M3Icon
                  focused={focused}
                  iconFocused={meta?.iconFocused ?? 'ellipse'}
                  iconOutline={meta?.iconOutline ?? 'ellipse-outline'}
                  size={meta?.iconSize ?? 21}
                  color={tint}
                  pillBg={colors.fillStrong}
                />
                <Text
                  style={[
                    styles.railLabel,
                    { color: tint, fontWeight: focused ? '700' : '600' },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </Pressable>
            </AppTooltip>
          );
        })}
      </View>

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
    </View>
  );
}
