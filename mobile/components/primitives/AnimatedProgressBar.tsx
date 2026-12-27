/**
 * @module components/AnimatedProgressBar
 * @description Smoothly animated horizontal progress bar used across budget utilization cards
 * and savings goal milestone trackers.
 *
 * @example
 * ```tsx
 * <AnimatedProgressBar progress={0.72} color="#10b981" height={8} />
 * ```
 */
import React, { useEffect, useState } from 'react';
import { View, Animated, StyleSheet, ViewStyle, StyleProp } from 'react-native';
import { useReducedMotion } from '../../hooks/desktop/useReducedMotion';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors } from '../../constants/theme';

interface AnimatedProgressBarProps {
  progress: number;
  height?: number;
  backgroundColor?: string;
  fillColor?: string;
  style?: StyleProp<ViewStyle>;
}

export const AnimatedProgressBar: React.FC<AnimatedProgressBarProps> = ({
  progress,
  height = 8,
  backgroundColor,
  fillColor,
  style,
}) => {
  const { theme, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const resolvedTrackBg = backgroundColor ?? c.trackBg;
  const [animatedWidth] = useState(() => new Animated.Value(0));
  const reducedMotion = useReducedMotion();
  const numericProgress = Number(progress);
  const clampedProgress = Number.isFinite(numericProgress) ? Math.min(Math.max(numericProgress, 0), 100) : 0;

  useEffect(() => {
    animatedWidth.stopAnimation();

    if (reducedMotion) {
      animatedWidth.setValue(clampedProgress);
      return;
    }

    const animation = Animated.timing(animatedWidth, {
      toValue: clampedProgress,
      duration: 800,
      useNativeDriver: false,
    });
    animation.start();

    return () => animation.stop();
  }, [animatedWidth, clampedProgress, reducedMotion]);

  const getDynamicColor = () => {
    if (fillColor) return fillColor;
    if (clampedProgress >= 100) return c.danger;
    if (clampedProgress >= 80) return c.warning;
    return c.success;
  };

  const widthInterpolated = animatedWidth.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: clampedProgress }}
      style={[styles.container, { height, backgroundColor: resolvedTrackBg }, style]}
    >
      <Animated.View
        style={[styles.fill, { height, backgroundColor: getDynamicColor(), width: widthInterpolated }]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', borderRadius: 999, overflow: 'hidden' },
  fill: { borderRadius: 999 },
});
