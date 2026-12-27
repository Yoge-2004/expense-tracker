/**
 * @file LuxurySwitch.tsx
 * @description Custom Reanimated spring toggle replacing stock native Switch
 * with reduced-motion safety and desktop pointer/focus states.
 */

import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ThemeColors } from '../../constants/theme';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../hooks/desktop/useDesktopInteractions';
import { PRESS_SPRING, TOGGLE_SPRING, UI_EASE_OUT } from './motion/motionConstants';

export interface LuxurySwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  colors: ThemeColors;
  isLight?: boolean;
  disabled?: boolean;
  accessibilityLabel: string;
  activeColor?: string;
}

const TRACK_W = 52;
const TRACK_H = 30;
const THUMB_SIZE = 22;
const TRACK_PAD = 4;
const TRAVEL = TRACK_W - THUMB_SIZE - TRACK_PAD * 2;

function isLightSurface(color: string): boolean {
  const hex = color.match(/^#([0-9a-f]{6})$/i)?.[1];
  const rgb = hex
    ? [
        Number.parseInt(hex.slice(0, 2), 16),
        Number.parseInt(hex.slice(2, 4), 16),
        Number.parseInt(hex.slice(4, 6), 16),
      ]
    : (color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)?.slice(1, 4).map(Number) ?? [18, 20, 19]);
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 140;
}

export const LuxurySwitch: React.FC<LuxurySwitchProps> = React.memo(({
  value,
  onValueChange,
  colors: c,
  isLight,
  disabled = false,
  accessibilityLabel,
  activeColor,
}) => {
  const resolvedLight = isLight ?? isLightSurface(c.bg);
  const reduced = useReducedMotion();
  const pointerState = usePointerAndFocusState(disabled);
  const progress = useSharedValue(value ? 1 : 0);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    progress.set(
      reduced
        ? value ? 1 : 0
        : withSpring(value ? 1 : 0, TOGGLE_SPRING)
    );
  }, [value, reduced, progress]);

  const accent = activeColor || c.primary;
  const offTrack = c.trackBg;
  const onTrack = resolvedLight ? accent : accent + '4D';
  const thumbOn = resolvedLight ? c.onPrimary : accent;
  const thumbOff = c.textMuted;

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.get() * TRAVEL },
      { scale: pressScale.get() },
    ],
  }));

  const handlePress = () => {
    if (disabled) return;
    Haptics.selectionAsync().catch(() => {});
    onValueChange(!value);
  };

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={() => {
        if (!reduced) pressScale.set(withTiming(0.88, { duration: 85, easing: UI_EASE_OUT }));
      }}
      onPressOut={() => {
        if (!reduced) pressScale.set(withSpring(1, PRESS_SPRING));
      }}
      disabled={disabled}
      focusable={!disabled}
      {...pointerState.interactiveHandlers}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      style={(pressState) => {
        const { hovered, focused } = readPressState(pressState, pointerState);
        return [
          styles.switchTrack,
          getPointerCursorStyle(disabled),
          {
            backgroundColor: value ? onTrack : offTrack,
            opacity: disabled ? 0.5 : hovered ? 0.92 : 1,
          },
          getFocusRingStyle(focused, accent, TRACK_H / 2),
        ];
      }}
    >
      <Animated.View
        style={[
          styles.switchThumb,
          { backgroundColor: value ? thumbOn : thumbOff },
          thumbStyle,
        ]}
      />
    </Pressable>
  );
});

LuxurySwitch.displayName = 'LuxurySwitch';

const styles = StyleSheet.create({
  switchTrack: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    padding: TRACK_PAD,
    justifyContent: 'center',
  },
  switchThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
});
