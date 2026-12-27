/**
 * @file M3TabIcon.tsx
 * @description Material 3 spring-animated tab icon with an expanding active pill indicator.
 */

import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { SPRING } from '../../constants/motion';
import { UI_EASE_OUT } from '../ui/motion/MotionPrimitives';
import { tabLayoutStyles as styles } from './tabLayoutStyles';

/** Props for {@link M3Icon}. */
export interface M3TabIconProps {
  focused: boolean;
  iconFocused: keyof typeof Ionicons.glyphMap;
  iconOutline: keyof typeof Ionicons.glyphMap;
  color: string;
  pillBg: string;
  size?: number;
}

/** Material 3 animated tab icon with reduced-motion fallback. */
export function M3Icon({
  focused,
  iconFocused,
  iconOutline,
  color,
  pillBg,
  size = 21,
}: M3TabIconProps) {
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
