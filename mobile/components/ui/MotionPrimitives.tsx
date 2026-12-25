/**
 * @file MotionPrimitives.tsx
 * @description Reusable UI-thread Reanimated 4 primitives replacing stock native widgets
 * with tactile springs, reduced-motion safety, and theme-native aesthetics.
 */

import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ThemeColors } from '../../constants/theme';

export const UI_EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const SHEET_SPRING = { duration: 300, dampingRatio: 0.88 };
export const TOGGLE_SPRING = { duration: 220, dampingRatio: 0.82 };
export const PRESS_SPRING = { duration: 140, dampingRatio: 0.88 };

// ─────────────────────────────────────────────────────────────────────────────
// 1. LuxurySwitch — custom Reanimated spring toggle replacing stock Android Switch
// ─────────────────────────────────────────────────────────────────────────────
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
    ? [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)]
    : (color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)?.slice(1, 4).map(Number) ?? [18, 20, 19]);
  return (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) > 140;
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
        if (!reduced) pressScale.set(withTiming(0.88, { duration: 90, easing: UI_EASE_OUT }));
      }}
      onPressOut={() => {
        if (!reduced) pressScale.set(withSpring(1, PRESS_SPRING));
      }}
      disabled={disabled}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      style={[
        styles.switchTrack,
        {
          backgroundColor: value ? onTrack : offTrack,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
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

// ─────────────────────────────────────────────────────────────────────────────
// 2. PressScale — UI-thread press-in / press-out spring feedback
// ─────────────────────────────────────────────────────────────────────────────
export interface PressScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  haptic?: 'none' | 'selection' | 'light' | 'medium';
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: 'button' | 'tab' | 'none';
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean; checked?: boolean };
  hitSlop?: number | { top?: number; bottom?: number; left?: number; right?: number };
}

export const PressScale: React.FC<PressScaleProps> = React.memo(({
  children,
  onPress,
  onLongPress,
  disabled = false,
  scaleTo = 0.94,
  haptic = 'none',
  style,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  hitSlop,
}) => {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  const flat = StyleSheet.flatten(style) || {};
  const { flex, flexGrow, flexShrink, flexBasis, width, minWidth, maxWidth, alignSelf, margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, ...innerStyle } = flat;
  const outerStyle: ViewStyle = {
    ...(flex !== undefined ? { flex } : null),
    ...(flexGrow !== undefined ? { flexGrow } : null),
    ...(flexShrink !== undefined ? { flexShrink } : null),
    ...(flexBasis !== undefined ? { flexBasis } : null),
    ...(width !== undefined ? { width } : null),
    ...(minWidth !== undefined ? { minWidth } : null),
    ...(maxWidth !== undefined ? { maxWidth } : null),
    ...(alignSelf !== undefined ? { alignSelf } : null),
    ...(margin !== undefined ? { margin } : null),
    ...(marginTop !== undefined ? { marginTop } : null),
    ...(marginBottom !== undefined ? { marginBottom } : null),
    ...(marginLeft !== undefined ? { marginLeft } : null),
    ...(marginRight !== undefined ? { marginRight } : null),
    ...(marginHorizontal !== undefined ? { marginHorizontal } : null),
    ...(marginVertical !== undefined ? { marginVertical } : null),
  };

  const fireHaptic = () => {
    if (haptic === 'selection') Haptics.selectionAsync().catch(() => {});
    else if (haptic === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    else if (haptic === 'medium') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  };

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        fireHaptic();
        onPress?.();
      }}
      onLongPress={disabled ? undefined : onLongPress}
      onPressIn={() => {
        if (!reduced && !disabled) {
          scale.set(withTiming(scaleTo, { duration: 90, easing: UI_EASE_OUT }));
        }
      }}
      onPressOut={() => {
        if (!reduced) {
          scale.set(withSpring(1, PRESS_SPRING));
        }
      }}
      disabled={disabled}
      hitSlop={hitSlop}
      style={outerStyle}
      pressRetentionOffset={{ top: 12, bottom: 12, left: 12, right: 12 }}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState ?? (disabled ? { disabled: true } : undefined)}
    >
      <Animated.View style={[innerStyle, animStyle]}>
        {children}
      </Animated.View>
    </Pressable>
  );
});

PressScale.displayName = 'PressScale';

// ─────────────────────────────────────────────────────────────────────────────
// 3. AnimatedSheetModal — synchronized backdrop fade + spring bottom sheet
// ─────────────────────────────────────────────────────────────────────────────
export interface AnimatedSheetModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  sheetStyle?: StyleProp<ViewStyle>;
  backdropColor?: string;
  showHandle?: boolean;
  handleColor?: string;
}

export const AnimatedSheetModal: React.FC<AnimatedSheetModalProps> = ({
  visible,
  onClose,
  children,
  sheetStyle,
  backdropColor = 'rgba(0, 0, 0, 0.62)',
  showHandle = true,
  handleColor = 'rgba(255, 255, 255, 0.22)',
}) => {
  const reduced = useReducedMotion();
  const [rendered, setRendered] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      progress.set(
        reduced
          ? withTiming(1, { duration: 160, easing: UI_EASE_OUT })
          : withSpring(1, SHEET_SPRING)
      );
    } else if (rendered) {
      progress.set(withTiming(0, { duration: 190, easing: UI_EASE_OUT }));
      const timer = setTimeout(() => setRendered(false), 210);
      return () => clearTimeout(timer);
    }
  }, [visible, rendered, reduced, progress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));

  const sheetAnimStyle = useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced) {
      return { opacity: p };
    }
    return {
      opacity: Math.min(1, p * 1.4),
      transform: [
        { translateY: (1 - p) * 320 },
        { scale: 0.96 + p * 0.04 },
      ],
    };
  });

  if (!rendered) return null;

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: backdropColor }, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss sheet" />
        </Animated.View>
        <Animated.View style={[styles.sheetOuter, sheetStyle, sheetAnimStyle]}>
          {showHandle && (
            <View style={styles.handleWrap}>
              <View style={[styles.handle, { backgroundColor: handleColor }]} />
            </View>
          )}
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
};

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
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheetOuter: {
    width: '100%',
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
});
