/**
 * @file _layout.tsx
 * @description Adaptive root tab navigation:
 * - Compact (< 600dp): Clean docked bottom tab bar with Material 3 spring pill.
 * - Medium / Expanded (600-1199dp): Compact left Navigation Rail (84dp).
 * - Large / Extra-Large (>= 1200dp): Persistent left Navigation Drawer (228dp)
 *   for tablets, ChromeOS, and Googlebook OS desktop windows.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { Colors, ThemeColors, ensureColorContrast } from '../../constants/theme';
import { SPRING } from '../../constants/motion';
import { StatusBarScrim } from '../../components/StatusBarScrim';
import { UI_EASE_OUT } from '../../components/ui/MotionPrimitives';
import {
  AdaptiveNavigationMode,
  NAVIGATION_DRAWER_WIDTH,
  NAVIGATION_RAIL_WIDTH,
  useWindowSizeClass,
} from '../../hooks/useWindowSizeClass';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  useCursorPreference,
  useDesktopCursorAndFocusStyles,
  useKeyboardShortcuts,
  useMouseSideButtons,
} from '../../hooks/useDesktopInteractions';
import { KeyboardShortcutsModal } from '../../components/KeyboardShortcutsModal';
import { AppTooltip } from '../../components/ui/AppTooltip';

type CustomTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

interface TabMeta {
  label: string;
  drawerLabel: string;
  accessibilityLabel: string;
  iconFocused: keyof typeof Ionicons.glyphMap;
  iconOutline: keyof typeof Ionicons.glyphMap;
  iconSize?: number;
  shortcut: string;
}

const TAB_META: Record<string, TabMeta> = {
  index: {
    label: 'Home',
    drawerLabel: 'Dashboard',
    accessibilityLabel: 'Dashboard',
    iconFocused: 'home',
    iconOutline: 'home-outline',
    shortcut: 'Alt+1',
  },
  'add-expense': {
    label: 'Add',
    drawerLabel: 'Add Record',
    accessibilityLabel: 'Add record',
    iconFocused: 'add-circle',
    iconOutline: 'add-circle-outline',
    iconSize: 23,
    shortcut: 'Alt+2',
  },
  subscriptions: {
    label: 'Subscriptions',
    drawerLabel: 'Subscriptions',
    accessibilityLabel: 'Subscriptions',
    iconFocused: 'repeat',
    iconOutline: 'repeat-outline',
    shortcut: 'Alt+3',
  },
  profile: {
    label: 'Profile',
    drawerLabel: 'Profile',
    accessibilityLabel: 'Profile and settings',
    iconFocused: 'person',
    iconOutline: 'person-outline',
    shortcut: 'Alt+4',
  },
};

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

type TabBarNavigationProp = {
  emit: (event: {
    type: string;
    target?: string;
    canPreventDefault?: boolean;
  }) => { defaultPrevented?: boolean };
  navigate: (name: string, params?: object) => void;
};

interface AdaptiveNavigationRailProps extends CustomTabBarProps {
  navigation?: TabBarNavigationProp;
  mode: AdaptiveNavigationMode;
  colors: ThemeColors;
  activeColor: string;
  inactiveColor: string;
  insets: { top: number; right: number; bottom: number; left: number };
  onOpenShortcuts: () => void;
}

function AdaptiveNavigationRail({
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

function M3Icon({
  focused,
  iconFocused,
  iconOutline,
  color,
  pillBg,
  size = 21,
}: {
  focused: boolean;
  iconFocused: keyof typeof Ionicons.glyphMap;
  iconOutline: keyof typeof Ionicons.glyphMap;
  color: string;
  pillBg: string;
  size?: number;
}) {
  const reduced = useReducedMotion();
  const pillProgress = useSharedValue(focused ? 1 : 0);
  const iconScale = useSharedValue(focused ? 1 : 0.92);
  const iconLift = useSharedValue(focused ? -1 : 0);

  useEffect(() => {
    if (reduced) {
      pillProgress.set(focused ? 1 : 0);
      iconScale.set(1);
      iconLift.set(0);
      return;
    }
    pillProgress.set(
      focused
        ? withSpring(1, SPRING.snap)
        : withTiming(0, { duration: 140, easing: UI_EASE_OUT })
    );
    iconScale.set(
      focused
        ? withSpring(1, SPRING.default)
        : withTiming(0.92, { duration: 120, easing: UI_EASE_OUT })
    );
    iconLift.set(
      focused
        ? withSpring(-1, SPRING.snap)
        : withTiming(0, { duration: 130, easing: UI_EASE_OUT })
    );
    return () => {
      cancelAnimation(pillProgress);
      cancelAnimation(iconScale);
      cancelAnimation(iconLift);
    };
  }, [focused, reduced, pillProgress, iconScale, iconLift]);

  const pillAnimStyle = useAnimatedStyle(() => ({
    opacity: pillProgress.get(),
    transform: [{ scaleX: 0.55 + pillProgress.get() * 0.45 }],
  }));

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: iconLift.get() },
      { scale: iconScale.get() },
    ],
  }));

  return (
    <View style={styles.m3IconWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.m3Pill,
          { backgroundColor: pillBg },
          pillAnimStyle,
        ]}
      />
      <Animated.View style={iconAnimStyle}>
        <Ionicons name={focused ? iconFocused : iconOutline} size={size} color={color} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bottomTabLabel: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginTop: 3,
    marginBottom: 0,
    includeFontPadding: false,
  },
  bottomTabIcon: {
    height: 32,
    width: 60,
    marginBottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  railContainer: {
    borderRightWidth: StyleSheet.hairlineWidth,
    flexDirection: 'column',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    marginBottom: 14,
  },
  brandRowCompact: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  brandBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  brandSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  railDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 6,
    marginBottom: 14,
  },
  railItems: {
    flex: 1,
    gap: 6,
  },
  railItem: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 14,
    minHeight: 56,
  },
  railAccentBar: {
    position: 'absolute',
    left: 0,
    top: 14,
    bottom: 14,
    width: 3,
    borderRadius: 2,
  },
  railLabel: {
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.1,
    marginTop: 4,
    includeFontPadding: false,
    textAlign: 'center',
  },
  drawerItem: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  drawerAccentBar: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
  },
  drawerLabel: {
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.05,
    flexShrink: 1,
  },
  pressedItem: {
    opacity: 0.82,
  },
  m3IconWrap: {
    width: 60,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  shortcutDrawerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  shortcutRailBtn: {
    alignSelf: 'center',
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    flex: 1,
  },
  shortcutKbd: {
    minWidth: 22,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutKbdText: {
    fontSize: 11,
    fontWeight: '700',
  },
  m3Pill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
  },
});
