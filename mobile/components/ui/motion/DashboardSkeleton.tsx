/**
 * @file DashboardSkeleton.tsx
 * @description Layout-mirrored shimmering skeleton replacing the blocking initial loading screen on Home.
 */

import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ThemeColors, spacing } from '../../../constants/theme';

const WAVE_EASE = Easing.bezier(0.37, 0, 0.63, 1);

export interface DashboardSkeletonProps {
  colors: ThemeColors;
  paddingTop?: number;
  paddingHorizontal?: number;
}

export const DashboardSkeleton: React.FC<DashboardSkeletonProps> = React.memo(({
  colors: c,
  paddingTop = 52,
  paddingHorizontal = 16,
}) => {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0.92);

  useEffect(() => {
    if (reduced) {
      pulse.set(0.85);
      return;
    }
    pulse.set(
      withRepeat(
        withSequence(
          withTiming(0.48, { duration: 750, easing: WAVE_EASE }),
          withTiming(0.96, { duration: 750, easing: WAVE_EASE })
        ),
        -1,
        false
      )
    );
    return () => cancelAnimation(pulse);
  }, [pulse, reduced]);

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: pulse.get(),
  }));

  return (
    <View style={[styles.skelWrap, { backgroundColor: c.bg, paddingTop, paddingHorizontal }]}>
      <Animated.View style={[styles.skelStack, shimmerStyle]}>
        {/* Header bar */}
        <View style={styles.skelHeader}>
          <View style={[styles.skelAvatar, { backgroundColor: c.card }]} />
          <View style={[styles.skelPill, { width: 140, height: 18, backgroundColor: c.card }]} />
          <View style={{ flex: 1 }} />
          <View style={[styles.skelPill, { width: 84, height: 18, backgroundColor: c.card }]} />
        </View>

        {/* Segment bar */}
        <View style={styles.skelTabs}>
          {[76, 72, 60].map((w, i) => (
            <View key={i} style={[styles.skelPill, { width: w, height: 14, backgroundColor: c.card }]} />
          ))}
        </View>

        {/* Hero balance card */}
        <View style={[styles.skelHero, { backgroundColor: c.cardTotalBg }]}>
          <View style={[styles.skelPill, { width: 110, height: 12, backgroundColor: c.card + '90' }]} />
          <View style={[styles.skelPill, { width: 196, height: 38, marginTop: 12, backgroundColor: c.card + '90' }]} />
          <View style={[styles.skelPill, { width: '100%', height: 40, marginTop: 16, borderRadius: 12, backgroundColor: c.card + '70' }]} />
          <View style={styles.skelHeroFoot}>
            <View style={[styles.skelPill, { width: 88, height: 16, backgroundColor: c.card + '90' }]} />
            <View style={[styles.skelPill, { width: 88, height: 16, backgroundColor: c.card + '90' }]} />
          </View>
        </View>

        {/* 2-up Bento */}
        <View style={styles.skelBentoRow}>
          <View style={[styles.skelBento, { backgroundColor: c.card }]} />
          <View style={[styles.skelBento, { backgroundColor: c.card }]} />
        </View>

        {/* Top spend strip */}
        <View style={[styles.skelStrip, { backgroundColor: c.card }]} />

        {/* Activity rows */}
        <View style={[styles.skelFeed, { backgroundColor: c.card }]}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={[styles.skelTxRow, i < 3 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }]}>
              <View style={[styles.skelIcon, { backgroundColor: c.inputBg }]} />
              <View style={{ flex: 1, gap: 6 }}>
                <View style={[styles.skelPill, { width: `${55 + (i % 2) * 18}%`, height: 13, backgroundColor: c.inputBg }]} />
                <View style={[styles.skelPill, { width: 72, height: 10, backgroundColor: c.inputBg }]} />
              </View>
              <View style={[styles.skelPill, { width: 64, height: 14, backgroundColor: c.inputBg }]} />
            </View>
          ))}
        </View>
      </Animated.View>
    </View>
  );
});
DashboardSkeleton.displayName = 'DashboardSkeleton';

const styles = StyleSheet.create({
  skelWrap: {
    flex: 1,
  },
  skelStack: {
    gap: 14,
  },
  skelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 4,
  },
  skelAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  skelTabs: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 10,
  },
  skelPill: {
    borderRadius: 999,
  },
  skelHero: {
    borderRadius: 24,
    padding: 18,
  },
  skelHeroFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  skelBentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  skelBento: {
    flex: 1,
    height: 92,
    borderRadius: 18,
  },
  skelStrip: {
    height: 52,
    borderRadius: 16,
  },
  skelFeed: {
    borderRadius: 20,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  skelTxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  skelIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
  },
});
