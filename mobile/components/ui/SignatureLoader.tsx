/**
 * @file SignatureLoader.tsx
 * @description Signature 4-bar rhythmic ledger waveform mark built on Reanimated 4 UI-thread
 * scaleY transforms with full reduced-motion support. Re-exports extracted SyncStatusRibbon,
 * DashboardSkeleton, and AnimatedCurrencyText primitives for consumer compatibility.
 */

import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

export { SyncStatusRibbon, type SyncStatusRibbonProps } from './SyncStatusRibbon';
export { DashboardSkeleton, type DashboardSkeletonProps } from './DashboardSkeleton';
export { AnimatedCurrencyText, type AnimatedCurrencyTextProps } from './AnimatedCurrencyText';

const WAVE_EASE = Easing.bezier(0.37, 0, 0.63, 1);

export interface SignaturePulseMarkProps {
  color: string;
  accentColor?: string;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

const BAR_HEIGHT_RATIOS = [0.55, 0.92, 0.72, 1.0] as const;

interface PulseBarProps {
  width: number;
  maxHeight: number;
  ratio: number;
  delayMs: number;
  color: string;
  reduced: boolean;
}

const PulseBar: React.FC<PulseBarProps> = ({ width, maxHeight, ratio, delayMs, color, reduced }) => {
  const scale = useSharedValue(ratio);

  useEffect(() => {
    if (reduced) {
      scale.set(ratio);
      return;
    }
    scale.set(
      withDelay(
        delayMs,
        withRepeat(
          withSequence(
            withTiming(1.0, { duration: 420, easing: WAVE_EASE }),
            withTiming(0.28, { duration: 420, easing: WAVE_EASE })
          ),
          -1,
          false
        )
      )
    );
    return () => cancelAnimation(scale);
  }, [delayMs, ratio, reduced, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: scale.get() }],
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height: maxHeight,
          borderRadius: width,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
};

/**
 * 4-bar rhythmic ledger waveform mark (UI-thread scaleY transforms).
 * Replaces stock Material spinners and generic double-ring loaders across the app.
 */
export const SignaturePulseMark: React.FC<SignaturePulseMarkProps> = React.memo(({
  color,
  accentColor,
  size = 'md',
  style,
}) => {
  const reduced = useReducedMotion();
  const dims =
    size === 'sm'
      ? { barW: 2.5, maxH: 13, gap: 2.5 }
      : size === 'lg'
        ? { barW: 6, maxH: 34, gap: 5 }
        : { barW: 4, maxH: 22, gap: 3.5 };

  return (
    <View
      style={[styles.pulseRow, { gap: dims.gap, height: dims.maxH }, style]}
      accessibilityRole="progressbar"
    >
      {BAR_HEIGHT_RATIOS.map((ratio, idx) => (
        <PulseBar
          key={idx}
          width={dims.barW}
          maxHeight={dims.maxH}
          ratio={ratio}
          delayMs={idx * 110}
          color={accentColor && idx % 2 === 1 ? accentColor : color}
          reduced={reduced}
        />
      ))}
    </View>
  );
});
SignaturePulseMark.displayName = 'SignaturePulseMark';

const styles = StyleSheet.create({
  pulseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
