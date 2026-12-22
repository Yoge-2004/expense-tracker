import React, { memo, useEffect, useRef, useState } from 'react';
import { View, TouchableOpacity, StyleSheet, StyleProp, ViewStyle, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';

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

const TAB_GAP = 4;
const CONTAINER_PADDING = 4;

export const DashboardSegmentSwitcher = memo(function DashboardSegmentSwitcher({
  activeSegment,
  onSelectSegment,
  colors: c,
  theme,
  goalsCount = 0,
  loansCount = 0,
  style,
}: DashboardSegmentSwitcherProps) {
  const totalCommitments = (goalsCount || 0) + (loansCount || 0);
  const reducedMotion = useReducedMotion();
  const [containerWidth, setContainerWidth] = useState(0);
  const isDark = theme === 'dark';

  const tabs: Array<{
    id: DashboardSegment;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: 'sparkles-outline' },
    { id: 'analytics', label: 'Analytics', icon: 'stats-chart-outline' },
    {
      id: 'goals',
      label: 'Goals',
      icon: 'flag-outline',
      badge: totalCommitments > 0 ? totalCommitments : undefined,
    },
  ];

  const activeIndex = Math.max(0, tabs.findIndex((t) => t.id === activeSegment));
  const availableWidth = containerWidth > CONTAINER_PADDING * 2 ? containerWidth - CONTAINER_PADDING * 2 : 0;
  const totalGaps = (tabs.length - 1) * TAB_GAP;
  const tabWidth = availableWidth > totalGaps ? (availableWidth - totalGaps) / tabs.length : 0;
  const slideAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (tabWidth <= 0) return;
    const targetOffset = activeIndex * (tabWidth + TAB_GAP);

    if (reducedMotion) {
      slideAnim.setValue(targetOffset);
    } else {
      Animated.spring(slideAnim, {
        toValue: targetOffset,
        stiffness: 340,
        damping: 28,
        mass: 0.8,
        useNativeDriver: true,
      }).start();
    }
  }, [activeIndex, tabWidth, reducedMotion, slideAnim]);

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
      style={[
        styles.container,
        {
          backgroundColor: isDark ? 'rgba(18, 24, 36, 0.78)' : 'rgba(255, 255, 255, 0.85)',
          borderColor: c.border,
        },
        style,
      ]}
      accessibilityRole="tablist"
    >
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activeIndicator,
            {
              width: tabWidth,
              backgroundColor: c.primary,
              shadowColor: c.primary,
              transform: [{ translateX: slideAnim }],
            },
          ]}
        />
      )}

      {tabs.map((tab) => {
        const isActive = activeSegment === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            activeOpacity={0.85}
            onPress={() => handlePress(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`${tab.label} tab`}
            style={styles.tabBtn}
          >
            <Ionicons
              name={tab.icon}
              size={14}
              color={isActive ? c.onPrimary : c.textMuted}
            />
            <Text
              style={[
                styles.tabLabel,
                { color: isActive ? c.onPrimary : c.textMuted },
                isActive && styles.tabLabelActive,
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>

            {tab.badge !== undefined && tab.badge > 0 && (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: isActive ? 'rgba(255,255,255,0.24)' : c.accent + '24',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    { color: isActive ? c.onPrimary : c.accent },
                  ]}
                >
                  {tab.badge > 99 ? '99+' : tab.badge}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: CONTAINER_PADDING,
    gap: TAB_GAP,
    marginBottom: 16,
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: CONTAINER_PADDING,
    bottom: CONTAINER_PADDING,
    left: CONTAINER_PADDING,
    borderRadius: 999,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 999,
    zIndex: 1,
  },
  tabLabel: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  tabLabelActive: {
    fontWeight: '800',
  },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
});
