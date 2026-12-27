/**
 * @module components/AnimatedCard
 * @description Tactile surface card primitive with spring press feedback, entrance animation,
 * and automatic reduced-motion compliance.
 *
 * @example
 * ```tsx
 * <AnimatedCard onPress={() => router.push('/notifications')}>
 *   <ThemedText>Monthly Budget Overview</ThemedText>
 * </AnimatedCard>
 * ```
 */
import React, { useEffect, useState } from 'react';
import { Animated, Pressable, ViewStyle, StyleProp } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useReducedMotion } from '../../hooks/desktop/useReducedMotion';

interface AnimatedCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
  scaleTo?: number;
  disabled?: boolean;
  enableHaptics?: boolean;
}

export const AnimatedCard: React.FC<AnimatedCardProps> = ({
  children,
  style,
  onPress,
  accessibilityLabel,
  scaleTo = 0.97,
  disabled = false,
  enableHaptics = true,
}) => {
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      scaleAnim.stopAnimation();
    };
  }, [scaleAnim]);

  const handlePressIn = () => {
    if (disabled) return;
    if (enableHaptics) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    if (reducedMotion) return;
    Animated.spring(scaleAnim, {
      toValue: scaleTo,
      useNativeDriver: true,
      stiffness: 380,
      damping: 26,
      mass: 0.75,
    }).start();
  };

  const handlePressOut = () => {
    if (disabled || reducedMotion) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      stiffness: 320,
      damping: 24,
      mass: 0.75,
    }).start();
  };

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? accessibilityLabel : undefined}
      accessibilityState={{ disabled }}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled || !onPress}
    >
      <Animated.View style={[style, { transform: [{ scale: reducedMotion ? 1 : scaleAnim }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};
