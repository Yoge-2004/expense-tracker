/**
 * @file AnimatedUnderlineTabs.tsx
 * @description Reusable hairline underline tab strip with smooth native-driver sliding indicator
 * and a companion subtle panel transition wrapper respecting reduced-motion preferences.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from './ThemedText';
import { ThemeColors, ensureColorContrast, hitSlop, radius } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/desktop/useReducedMotion';

export interface UnderlineTabOption<T extends string> {
  key: T;
  label: string;
  count?: number;
}

export interface AnimatedUnderlineTabsProps<T extends string> {
  tabs: ReadonlyArray<UnderlineTabOption<T>>;
  activeKey: T;
  onChange: (key: T) => void;
  colors: ThemeColors;
  style?: StyleProp<ViewStyle>;
  surfaceColor?: string;
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/** Animated horizontal tab bar with a sliding active indicator underline. */
export function AnimatedUnderlineTabs<T extends string>({
  tabs,
  activeKey,
  onChange,
  colors: c,
  style,
  surfaceColor,
}: AnimatedUnderlineTabsProps<T>) {
  const reducedMotion = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);
  const bg = surfaceColor || c.bg;
  const activeInk = ensureColorContrast(c.primary, bg, 4.5);

  const activeIndex = Math.max(0, tabs.findIndex((t) => t.key === activeKey));
  const tabWidth = barWidth > 0 ? barWidth / tabs.length : 0;
  const slideX = useRef(new Animated.Value(0)).current;
  const hasMeasuredRef = useRef(false);

  useEffect(() => {
    if (tabWidth <= 0) return;
    const target = activeIndex * tabWidth;
    if (!hasMeasuredRef.current || reducedMotion) {
      hasMeasuredRef.current = true;
      slideX.setValue(target);
      return;
    }
    Animated.spring(slideX, {
      toValue: target,
      stiffness: 380,
      damping: 32,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, tabWidth, reducedMotion, slideX]);

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - barWidth) > 1) setBarWidth(w);
      }}
      style={[styles.bar, { borderBottomColor: c.border }, style]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        return (
          <Pressable
            key={tab.key}
            hitSlop={hitSlop.sm}
            onPress={() => {
              if (tab.key !== activeKey) {
                Haptics.selectionAsync().catch(() => {});
                onChange(tab.key);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            style={({ pressed }) => [styles.tab, pressed && { opacity: 0.65 }]}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.35}
              style={[
                styles.label,
                {
                  color: isActive ? c.text : c.textMuted,
                  fontWeight: isActive ? '700' : '500',
                },
              ]}
            >
              {tab.label}
            </Text>
            {tab.count !== undefined && (
              <Text
                numeric
                maxFontSizeMultiplier={1.35}
                style={[styles.count, { color: isActive ? activeInk : c.textMuted }]}
              >
                {tab.count}
              </Text>
            )}
          </Pressable>
        );
      })}

      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            {
              width: tabWidth,
              backgroundColor: activeInk,
              transform: [{ translateX: slideX }],
            },
          ]}
        />
      )}
    </View>
  );
}

export interface AnimatedTabPanelProps {
  tabKey: string;
  /** Optional ordered index so transitions slide left/right consistently with the tab bar. */
  tabIndex?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Directional slide + opacity + micro-scale transition whenever tabKey changes. */
export function AnimatedTabPanel({ tabKey, tabIndex, children, style }: AnimatedTabPanelProps) {
  const reducedMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const prevKeyRef = useRef(tabKey);
  const prevIndexRef = useRef<number | undefined>(tabIndex);

  useEffect(() => {
    if (prevKeyRef.current === tabKey) return;
    const prevIdx = prevIndexRef.current;
    const dir =
      tabIndex !== undefined && prevIdx !== undefined && tabIndex !== prevIdx
        ? tabIndex > prevIdx
          ? 1
          : -1
        : 1;
    prevKeyRef.current = tabKey;
    prevIndexRef.current = tabIndex;

    if (reducedMotion) {
      opacity.setValue(0.85);
      translateX.setValue(0);
      scale.setValue(1);
      Animated.timing(opacity, {
        toValue: 1,
        duration: 110,
        useNativeDriver: true,
      }).start();
      return;
    }

    opacity.setValue(0);
    translateX.setValue(dir * 20);
    scale.setValue(0.985);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 210,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: 0,
        duration: 230,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 230,
        easing: EASE_OUT,
        useNativeDriver: true,
      }),
    ]).start();
  }, [tabKey, tabIndex, reducedMotion, opacity, translateX, scale]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateX }, { scale }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 18,
    position: 'relative',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 11,
    minHeight: 44,
  },
  label: {
    fontSize: 13.5,
    letterSpacing: -0.1,
  },
  count: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  indicator: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    height: 2,
    borderRadius: radius.pill,
  },
});
