/**
 * @file _layout.tsx
 * @description Clean docked bottom navigation bar aligned to platform idioms.
 * Replaces the oversized floating pill dock and glowing FAB so content rows are never obscured.
 */

import React, { useEffect } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { Colors, ensureColorContrast } from '../../constants/theme';
import { StatusBarScrim } from '../../components/StatusBarScrim';
import { UI_EASE_OUT } from '../../components/ui/MotionPrimitives';

export default function TabLayout() {
  const { theme, themeColors } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const c = themeColors || Colors[theme];

  const isWide = width >= 600;
  const barBg = c.surface;
  const activeColor = ensureColorContrast(c.primary, barBg, 4.5);
  const inactiveColor = ensureColorContrast(c.textMuted, barBg, 4.5);
  const bottomPad = insets.bottom > 0 ? insets.bottom : Platform.OS === 'ios' ? 12 : 10;
  const tabHeight = (isWide ? 66 : 62) + bottomPad;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Tabs
        safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        sceneStyle: { backgroundColor: c.bg },
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
        tabBarShowLabel: true,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: {
          fontSize: isWide ? 11.5 : 10.5,
          lineHeight: 14,
          fontWeight: '600',
          letterSpacing: 0.1,
          marginTop: 3,
          marginBottom: 0,
          includeFontPadding: false,
        },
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
        tabBarIconStyle: {
          height: 32,
          width: 60,
          marginBottom: 0,
          justifyContent: 'center',
          alignItems: 'center',
        },
        headerShown: false,
        animation: 'fade',
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarLabel: 'Home',
          tabBarAccessibilityLabel: 'Dashboard',
          tabBarIcon: ({ focused }) => (
            <M3Icon focused={focused} iconFocused="home" iconOutline="home-outline" color={focused ? activeColor : inactiveColor} pillBg={c.fillStrong} />
          ),
        }}
      />

      <Tabs.Screen
        name="add-expense"
        listeners={() => ({
          tabPress: (e) => {
            e.preventDefault();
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
            <M3Icon focused={focused} iconFocused="add-circle" iconOutline="add-circle-outline" size={23} color={focused ? activeColor : inactiveColor} pillBg={c.fillStrong} />
          ),
        }}
      />

      <Tabs.Screen
        name="subscriptions"
        options={{
          title: 'Subscriptions',
          tabBarLabel: 'Subscriptions',
          tabBarAccessibilityLabel: 'Subscriptions',
          tabBarIcon: ({ focused }) => (
            <M3Icon focused={focused} iconFocused="repeat" iconOutline="repeat-outline" color={focused ? activeColor : inactiveColor} pillBg={c.fillStrong} />
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarLabel: 'Profile',
          tabBarAccessibilityLabel: 'Profile and settings',
          tabBarIcon: ({ focused }) => (
            <M3Icon focused={focused} iconFocused="person" iconOutline="person-outline" color={focused ? activeColor : inactiveColor} pillBg={c.fillStrong} />
          ),
        }}
      />
      </Tabs>
      <StatusBarScrim backgroundColor={c.bg} />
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
  const iconScale = useSharedValue(focused ? 1 : 0.94);

  useEffect(() => {
    if (reduced) {
      pillProgress.set(focused ? 1 : 0);
      iconScale.set(1);
      return;
    }
    pillProgress.set(withTiming(focused ? 1 : 0, { duration: 180, easing: UI_EASE_OUT }));
    iconScale.set(
      focused
        ? withSpring(1, { duration: 240, dampingRatio: 0.72 })
        : withTiming(0.94, { duration: 120, easing: UI_EASE_OUT })
    );
  }, [focused, reduced, pillProgress, iconScale]);

  const pillAnimStyle = useAnimatedStyle(() => ({
    opacity: pillProgress.get(),
    transform: [{ scaleX: 0.65 + pillProgress.get() * 0.35 }],
  }));

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.get() }],
  }));

  return (
    <View
      style={{
        width: 60,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            borderRadius: 16,
            backgroundColor: pillBg,
          },
          pillAnimStyle,
        ]}
      />
      <Animated.View style={iconAnimStyle}>
        <Ionicons name={focused ? iconFocused : iconOutline} size={size} color={color} />
      </Animated.View>
    </View>
  );
}
