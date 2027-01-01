/**
 * @file AdaptiveNavigationRail.tsx
 * @description Left-docked adaptive navigation rail (medium/expanded) and persistent
 * navigation drawer (large/desktop) for Expo Router `(tabs)` layouts.
 */

import React from 'react';
import { Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ThemeColors } from '../../constants/theme';
import {
  AdaptiveNavigationMode,
  NAVIGATION_DRAWER_WIDTH,
  NAVIGATION_RAIL_WIDTH,
} from '../../hooks/desktop/useWindowSizeClass';
import { TAB_META, tabLayoutStyles as styles } from './tabLayoutStyles';
import { NavigationRailItem, NavigationShortcutsButton } from './AdaptiveNavigationRailItem';

/** Standard custom tabBar props passed by Expo Router's `Tabs`. */
export type CustomTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

/** Legacy React Navigation v6 tabBar navigation contract (kept as fallback). */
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
  emitter,
  navigateToTab,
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
            const event = emitter
              ? emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                })
              : navigation?.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
            if (!focused && !event?.defaultPrevented) {
              if (navigateToTab) {
                navigateToTab(route.key);
              } else {
                navigation?.navigate(route.name, route.params);
              }
            }
          };

          const onLongPress = () => {
            if (emitter) {
              emitter.emit({
                type: 'tabLongPress',
                target: route.key,
              });
            } else {
              navigation?.emit({
                type: 'tabLongPress',
                target: route.key,
              });
            }
          };

          return (
            <NavigationRailItem
              key={route.key}
              isDrawer={isDrawer}
              focused={focused}
              label={label}
              a11yLabel={a11yLabel}
              meta={meta}
              colors={colors}
              activeColor={activeColor}
              tint={tint}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>

      <NavigationShortcutsButton
        isDrawer={isDrawer}
        colors={colors}
        activeColor={activeColor}
        inactiveColor={inactiveColor}
        onOpenShortcuts={onOpenShortcuts}
      />
    </View>
  );
}
