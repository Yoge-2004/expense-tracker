import React, { memo, useEffect, useState } from 'react';
import { View, Pressable, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, hitSlop, radius, spacing } from '../../constants/theme';

export type DashboardSegment = 'overview' | 'analytics' | 'goals';

export interface DashboardSegmentSwitcherProps {
  activeSegment: DashboardSegment;
  onSelectSegment: (segment: DashboardSegment) => void;
  colors: ThemeColors;
  theme: 'dark' | 'light';
  goalsCount?: number;
  loansCount?: number;
  style?: StyleProp<ViewStyle>;
}

/** Calm monochrome hairline underline tabs. */
export const DashboardSegmentSwitcher = memo(function DashboardSegmentSwitcher({
  activeSegment,
  onSelectSegment,
  colors: c,
  goalsCount = 0,
  loansCount = 0,
  style,
}: DashboardSegmentSwitcherProps) {
  const totalCommitments = (goalsCount || 0) + (loansCount || 0);
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);
  const reducedMotion = useReducedMotion();
  const [containerWidth, setContainerWidth] = useState(0);

  const tabs: Array<{ id: DashboardSegment; label: string; badge?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'analytics', label: 'Analytics' },
    {
      id: 'goals',
      label: 'Goals',
      badge: totalCommitments > 0 ? totalCommitments : undefined,
    },
  ];

  const activeIndex = Math.max(0, tabs.findIndex((t) => t.id === activeSegment));
  const tabWidth = containerWidth > 0 ? containerWidth / tabs.length : 0;
  const slideX = useSharedValue(0);

  useEffect(() => {
    if (tabWidth <= 0) return;
    const targetOffset = activeIndex * tabWidth;
    if (reducedMotion) {
      slideX.set(targetOffset);
    } else {
      slideX.set(withSpring(targetOffset, { duration: 280, dampingRatio: 0.85 }));
    }
  }, [activeIndex, tabWidth, reducedMotion, slideX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.get() }],
  }));

  const handlePress = (segment: DashboardSegment) => {
    if (segment !== activeSegment) {
      Haptics.selectionAsync().catch(() => {});
      onSelectSegment(segment);
    }
  };

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - containerWidth) > 1) {
          setContainerWidth(w);
        }
      }}
      style={[styles.bar, { borderBottomColor: c.border }, style]}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const isActive = activeSegment === tab.id;
        return (
          <Pressable
            key={tab.id}
            hitSlop={hitSlop.sm}
            onPress={() => handlePress(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`${tab.label} tab`}
            style={({ pressed }) => [styles.tab, pressed && { opacity: 0.65 }]}
          >
            <Text
              maxFontSizeMultiplier={1.35}
              style={[
                styles.label,
                { color: isActive ? c.text : c.textMuted },
                isActive && styles.labelActive,
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
            {tab.badge !== undefined && tab.badge > 0 && (
              <Text
                numeric
                maxFontSizeMultiplier={1.35}
                style={[styles.badgeCount, { color: isActive ? primaryInk : c.textMuted }]}
              >
                {tab.badge > 99 ? '99+' : tab.badge}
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
              left: 0,
              backgroundColor: c.primary,
            },
            indicatorStyle,
          ]}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: spacing.xl,
    position: 'relative',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  labelActive: {
    fontWeight: '600',
  },
  badgeCount: {
    fontSize: 12,
    fontWeight: '500',
  },
  indicator: {
    position: 'absolute',
    bottom: -1,
    height: 2,
    borderRadius: radius.pill,
  },
});
