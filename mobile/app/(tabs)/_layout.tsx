/**
 * @file _layout.tsx
 * @description Adaptive root tab navigation:
 * - Compact (< 600dp): Clean docked bottom tab bar with Material 3 spring pill.
 * - Medium / Expanded (600-1199dp): Compact left Navigation Rail (84dp).
 * - Large / Extra-Large (>= 1200dp): Persistent left Navigation Drawer (228dp)
 *   for tablets, ChromeOS, and Googlebook OS desktop windows.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { StatusBarScrim } from '../../components/StatusBarScrim';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import {
  useCursorPreference,
  useDesktopCursorAndFocusStyles,
  useKeyboardShortcuts,
  useMouseSideButtons,
} from '../../hooks/useDesktopInteractions';
import { KeyboardShortcutsModal } from '../../components/KeyboardShortcutsModal';
import {
  AdaptiveNavigationRail,
  CustomTabBarProps,
} from '../../components/navigation/AdaptiveNavigationRail';
import { M3Icon } from '../../components/navigation/M3TabIcon';
import { tabLayoutStyles as styles } from '../../components/navigation/tabLayoutStyles';

/** Adaptive Expo Router navigation shell switching between bottom tabs (compact), navigation rail (medium), and persistent drawer (expanded). */
export default function TabLayout() {
  const { theme, themeColors, toggleTheme, toggleStealthMode } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isCompact, navigationMode } = useWindowSizeClass();
  const c = themeColors || Colors[theme];

  const barBg = c.surface;
  const activeColor = ensureColorContrast(c.primary, barBg, 4.5);
  const inactiveColor = ensureColorContrast(c.textMuted, barBg, 4.5);
  const bottomPad = insets.bottom > 0 ? insets.bottom : Platform.OS === 'ios' ? 12 : 10;
  const tabHeight = 62 + bottomPad;

  const [shortcutsVisible, setShortcutsVisible] = useState(false);

  const { cursorStyle, customCursor } = useCursorPreference();
  useDesktopCursorAndFocusStyles(c, cursorStyle, customCursor);

  const fireTabHaptic = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const navigateAddNew = useCallback(() => {
    fireTabHaptic();
    router.replace({
      pathname: '/(tabs)/add-expense',
      params: {
        editId: '',
        editType: '',
        editDescription: '',
        editAmount: '',
        editCategoryId: '',
        editDate: '',
        editSource: '',
        editIsRecurring: '',
        editFrequency: '',
        editIntervalDays: '',
        editName: '',
        editTargetAmount: '',
        editCurrentAmount: '',
        editTargetDate: '',
        editRecurringAmount: '',
      },
    });
  }, [fireTabHaptic, router]);

  const cycleTab = useCallback(
    (delta: 1 | -1) => {
      const order = ['/', '/add-expense', '/subscriptions', '/profile'] as const;
      const currentIdx = Math.max(
        0,
        order.findIndex((p) => (p === '/' ? pathname === '/' || pathname === '/(tabs)' : pathname.endsWith(p)))
      );
      const next = order[(currentIdx + delta + order.length) % order.length];
      if (next === '/add-expense') navigateAddNew();
      else if (next === '/') router.replace('/(tabs)');
      else if (next === '/subscriptions') router.replace('/(tabs)/subscriptions');
      else router.replace('/(tabs)/profile');
    },
    [navigateAddNew, pathname, router]
  );

  const shortcuts = useMemo(
    () => [
      { key: '1', alt: true, handler: () => router.replace('/(tabs)') },
      { key: '2', alt: true, handler: navigateAddNew },
      { key: 'n', alt: true, handler: navigateAddNew },
      { key: '3', alt: true, handler: () => router.replace('/(tabs)/subscriptions') },
      { key: '4', alt: true, handler: () => router.replace('/(tabs)/profile') },
      { key: 'ArrowLeft', alt: true, handler: () => cycleTab(-1) },
      { key: 'ArrowRight', alt: true, handler: () => cycleTab(1) },
      { key: 't', alt: true, handler: () => { void toggleTheme(); } },
      { key: 's', alt: true, handler: () => { void toggleStealthMode(); } },
      { key: '/', alt: true, handler: () => setShortcutsVisible((prev) => !prev) },
      { key: '?', handler: () => setShortcutsVisible((prev) => !prev) },
    ],
    [cycleTab, navigateAddNew, router, toggleStealthMode, toggleTheme]
  );

  useKeyboardShortcuts(shortcuts);
  useMouseSideButtons({
    onBack: useCallback(() => {
      if (router.canGoBack()) router.back();
    }, [router]),
  });

  const renderAdaptiveTabBar = useCallback(
    (props: CustomTabBarProps) => (
      <AdaptiveNavigationRail
        {...props}
        mode={navigationMode}
        colors={c}
        activeColor={activeColor}
        inactiveColor={inactiveColor}
        insets={insets}
        onOpenShortcuts={() => setShortcutsVisible(true)}
      />
    ),
    [navigationMode, c, activeColor, inactiveColor, insets]
  );

  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <Tabs
        safeAreaInsets={{ bottom: 0 }}
        tabBar={isCompact ? undefined : renderAdaptiveTabBar}
        screenOptions={{
          sceneStyle: { backgroundColor: c.bg },
          tabBarPosition: isCompact ? 'bottom' : 'left',
          tabBarActiveTintColor: activeColor,
          tabBarInactiveTintColor: inactiveColor,
          tabBarShowLabel: true,
          tabBarLabelPosition: 'below-icon',
          tabBarLabelStyle: styles.bottomTabLabel,
          tabBarStyle: {
            backgroundColor: barBg,
            borderTopWidth: 0,
            height: tabHeight,
            minHeight: tabHeight,
            paddingTop: 8,
            paddingBottom: bottomPad,
            elevation: 0,
          },
          tabBarItemStyle: {
            height: tabHeight - bottomPad - 8,
            justifyContent: 'center',
            alignItems: 'center',
            paddingVertical: 0,
          },
          tabBarIconStyle: styles.bottomTabIcon,
          headerShown: false,
          animation: 'shift',
          tabBarHideOnKeyboard: isCompact,
        }}
      >
        <Tabs.Screen
          name="index"
          listeners={() => ({ tabPress: fireTabHaptic })}
          options={{
            title: 'Home',
            tabBarLabel: 'Home',
            tabBarAccessibilityLabel: 'Dashboard',
            tabBarIcon: ({ focused }) => (
              <M3Icon
                focused={focused}
                iconFocused="home"
                iconOutline="home-outline"
                color={focused ? activeColor : inactiveColor}
                pillBg={c.fillStrong}
              />
            ),
          }}
        />

        <Tabs.Screen
          name="add-expense"
          listeners={() => ({
            tabPress: (e) => {
              e.preventDefault();
              navigateAddNew();
            },
          })}
          options={{
            title: 'Add Record',
            tabBarLabel: 'Add',
            tabBarAccessibilityLabel: 'Add record',
            tabBarIcon: ({ focused }) => (
              <M3Icon
                focused={focused}
                iconFocused="add-circle"
                iconOutline="add-circle-outline"
                size={23}
                color={focused ? activeColor : inactiveColor}
                pillBg={c.fillStrong}
              />
            ),
          }}
        />

        <Tabs.Screen
          name="subscriptions"
          listeners={() => ({ tabPress: fireTabHaptic })}
          options={{
            title: 'Subscriptions',
            tabBarLabel: 'Subscriptions',
            tabBarAccessibilityLabel: 'Subscriptions',
            tabBarIcon: ({ focused }) => (
              <M3Icon
                focused={focused}
                iconFocused="repeat"
                iconOutline="repeat-outline"
                color={focused ? activeColor : inactiveColor}
                pillBg={c.fillStrong}
              />
            ),
          }}
        />

        <Tabs.Screen
          name="profile"
          listeners={() => ({ tabPress: fireTabHaptic })}
          options={{
            title: 'Profile',
            tabBarLabel: 'Profile',
            tabBarAccessibilityLabel: 'Profile and settings',
            tabBarIcon: ({ focused }) => (
              <M3Icon
                focused={focused}
                iconFocused="person"
                iconOutline="person-outline"
                color={focused ? activeColor : inactiveColor}
                pillBg={c.fillStrong}
              />
            ),
          }}
        />
      </Tabs>
      <KeyboardShortcutsModal
        visible={shortcutsVisible}
        onClose={() => setShortcutsVisible(false)}
        colors={c}
      />
      <StatusBarScrim backgroundColor={c.bg} />
    </View>
  );
}
