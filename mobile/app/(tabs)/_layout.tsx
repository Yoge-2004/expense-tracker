/**
 * @file _layout.tsx
 * @description Bottom navigation tab bar layout with safe area handling and centered action button.
 * Uses native React Navigation tab bar labels and icons to ensure touch feedback and ripples
 * align symmetrically and encompass both icon and text on all screen sizes (phones, foldables,
 * tablets, and desktop/web) without vertical or horizontal label clipping.
 */

import React, { useRef, useEffect, useState } from "react";
import { StyleSheet, Platform, Animated, useWindowDimensions } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../context/AuthContext";
import { Colors } from "../../constants/theme";

interface AnimatedTabIconProps {
  focused: boolean;
  activeColor: string;
  inactiveColor: string;
  activePillBg: string;
  iconNameFocused: keyof typeof Ionicons.glyphMap;
  iconNameOutline: keyof typeof Ionicons.glyphMap;
  size?: number;
}

function AnimatedTabIcon({
  focused,
  activeColor,
  inactiveColor,
  activePillBg,
  iconNameFocused,
  iconNameOutline,
  size = 21,
}: AnimatedTabIconProps) {
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [liftAnim] = useState(() => new Animated.Value(focused ? -2 : 0));
  const prevFocused = useRef(focused);

  useEffect(() => {
    Animated.spring(liftAnim, {
      toValue: focused ? -2 : 0,
      friction: 6,
      tension: 120,
      useNativeDriver: true,
    }).start();
    if (focused && !prevFocused.current) {
      scaleAnim.setValue(0.78);
      Animated.spring(scaleAnim, {
        toValue: 1.06,
        friction: 4,
        tension: 140,
        useNativeDriver: true,
      }).start(() => {
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          tension: 110,
          useNativeDriver: true,
        }).start();
      });
    }
    prevFocused.current = focused;
  }, [focused, scaleAnim, liftAnim]);

  return (
    <Animated.View
      style={[
        styles.iconWrap,
        focused && { backgroundColor: activePillBg },
        { transform: [{ translateY: liftAnim }, { scale: scaleAnim }] },
      ]}
    >
      <Ionicons
        name={focused ? iconNameFocused : iconNameOutline}
        size={size}
        color={focused ? activeColor : inactiveColor}
      />
    </Animated.View>
  );
}

function AnimatedAddTabIcon({
  focused,
  activeColor,
  onPrimary,
}: {
  focused: boolean;
  activeColor: string;
  onPrimary: string;
}) {
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const prevFocused = useRef(focused);

  useEffect(() => {
    if (focused && !prevFocused.current) {
      scaleAnim.setValue(0.85);
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 4,
        tension: 120,
        useNativeDriver: true,
      }).start();
    }
    prevFocused.current = focused;
  }, [focused, scaleAnim]);

  return (
    <Animated.View
      style={[
        styles.iconWrap,
        {
          backgroundColor: activeColor,
          shadowColor: activeColor,
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.35,
          shadowRadius: 5,
          elevation: 5,
          transform: [{ scale: scaleAnim }],
        },
      ]}
    >
      <Ionicons name="add" size={22} color={onPrimary} />
    </Animated.View>
  );
}

export default function TabLayout() {
  const { theme, themeColors } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const c = themeColors || Colors[theme];

  const isTabletOrLarge = width >= 600;
  // Center the floating dock at an ergonomic width on tablets/foldables/desktop
  const dockMaxWidth = 540;
  const sideInset = isTabletOrLarge
    ? Math.max(16, Math.round((width - Math.min(width - 32, dockMaxWidth)) / 2))
    : 14;

  // High-contrast, WCAG AA/AAA-compliant colors for crisp visibility across light and dark themes
  const activeColor = c.primary;
  const inactiveColor = c.textMuted;
  const activePillBg = c.primary + "22";

  const bottomInset = insets.bottom > 0 ? insets.bottom : (Platform.OS === "ios" ? 14 : 10);
  // Generous vertical clearance so icon (28px) + gap (3px) + label (15px) + padding (16px) never clip
  const tabHeight = isTabletOrLarge || Platform.OS === "web" ? 76 : 70;

  return (
    <Tabs
      // Lift the entire floating pill via `bottom: bottomInset` and zero out internal bottom safe-area
      // padding so React Navigation never double-applies bottom insets and clips the labels on tablets.
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        sceneStyle: { backgroundColor: c.bg },
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
        tabBarShowLabel: true,
        tabBarAllowFontScaling: false,
        tabBarLabelPosition: "below-icon",
        tabBarLabelStyle: {
          fontSize: isTabletOrLarge ? 11.5 : 10.5,
          lineHeight: isTabletOrLarge ? 15 : 14,
          fontWeight: "700",
          letterSpacing: 0.15,
          marginTop: 3,
          marginBottom: 0,
          paddingHorizontal: 2,
          textAlign: "center",
          includeFontPadding: false,
        },
        tabBarStyle: {
          position: "absolute",
          left: sideInset,
          right: sideInset,
          bottom: bottomInset,
          backgroundColor: theme === "dark" ? "rgba(14, 19, 28, 0.95)" : "rgba(255, 255, 255, 0.96)",
          borderColor: c.borderAccent,
          borderTopColor: c.borderAccent,
          borderWidth: 1,
          borderTopWidth: 1,
          borderRadius: 28,
          height: tabHeight,
          minHeight: tabHeight,
          paddingBottom: 8,
          paddingTop: 8,
          paddingHorizontal: isTabletOrLarge ? 12 : 6,
          shadowColor: theme === "dark" ? "#000" : c.primary,
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: theme === "dark" ? 0.45 : 0.16,
          shadowRadius: 22,
          elevation: 18,
        },
        tabBarItemStyle: {
          flex: 1,
          height: tabHeight - 18,
          justifyContent: "center",
          alignItems: "center",
          paddingVertical: 0,
          paddingHorizontal: 2,
        },
        tabBarIconStyle: {
          width: 44,
          height: 28,
          marginBottom: 0,
          justifyContent: "center",
          alignItems: "center",
        },
        headerShown: false,
        animation: "shift",
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarLabel: "Home",
          tabBarAccessibilityLabel: "Dashboard",
          tabBarIcon: ({ focused }) => (
            <AnimatedTabIcon
              focused={focused}
              activeColor={activeColor}
              inactiveColor={inactiveColor}
              activePillBg={activePillBg}
              iconNameFocused="grid"
              iconNameOutline="grid-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="add-expense"
        listeners={() => ({
          tabPress: (e) => {
            e.preventDefault();
            router.replace({
              pathname: "/(tabs)/add-expense",
              params: {
                editId: "",
                editType: "",
                editDescription: "",
                editAmount: "",
                editCategoryId: "",
                editDate: "",
                editSource: "",
                editIsRecurring: "",
                editFrequency: "",
                editIntervalDays: "",
                editName: "",
                editTargetAmount: "",
                editCurrentAmount: "",
                editTargetDate: "",
                editRecurringAmount: "",
              },
            });
          },
        })}
        options={{
          title: "Add Record",
          tabBarLabel: "Add",
          tabBarAccessibilityLabel: "Add record",
          tabBarIcon: ({ focused }) => (
            <AnimatedAddTabIcon
              focused={focused}
              activeColor={activeColor}
              onPrimary={c.onPrimary}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="subscriptions"
        options={{
          title: "Subscriptions",
          tabBarLabel: "Subscriptions",
          tabBarAccessibilityLabel: "Subscriptions",
          tabBarActiveTintColor: c.accent,
          tabBarIcon: ({ focused }) => (
            <AnimatedTabIcon
              focused={focused}
              activeColor={c.accent}
              inactiveColor={inactiveColor}
              activePillBg={c.accent + "22"}
              iconNameFocused="repeat"
              iconNameOutline="repeat-outline"
            />
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarLabel: "Profile",
          tabBarAccessibilityLabel: "Profile and settings",
          tabBarIcon: ({ focused }) => (
            <AnimatedTabIcon
              focused={focused}
              activeColor={activeColor}
              inactiveColor={inactiveColor}
              activePillBg={activePillBg}
              iconNameFocused="person"
              iconNameOutline="person-outline"
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: 44,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
