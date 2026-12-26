/**
 * @file MotionPrimitives.tsx
 * @description Reusable UI-thread Reanimated 4 primitives replacing stock native widgets
 * with physics-based tactile springs, decoupled modal choreography, staggered entrances,
 * and reduced-motion safety.
 */

import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ThemeColors } from '../../constants/theme';
import { SPRING, staggerDelay } from '../../constants/motion';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../hooks/useDesktopInteractions';

export const UI_EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const UI_EASE_IN = Easing.bezier(0.4, 0, 1, 1);
export const SHEET_SPRING = { stiffness: 260, damping: 28, mass: 0.95 };
export const TOGGLE_SPRING = { stiffness: 320, damping: 24, mass: 0.9 };
export const PRESS_SPRING = SPRING.snap;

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

// ─────────────────────────────────────────────────────────────────────────────
// 2. PressScale — UI-thread press-in / press-out spring + opacity feedback
// ─────────────────────────────────────────────────────────────────────────────
export interface PressScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  scaleTo?: number;
  activeOpacity?: number;
  haptic?: 'none' | 'selection' | 'light' | 'medium';
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityRole?: 'button' | 'tab' | 'none';
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean; checked?: boolean };
  hitSlop?: number | { top?: number; bottom?: number; left?: number; right?: number };
  focusRingColor?: string;
}

export const PressScale: React.FC<PressScaleProps> = React.memo(({
  children,
  onPress,
  onLongPress,
  disabled = false,
  scaleTo = 0.96,
  activeOpacity = 0.88,
  haptic = 'none',
  style,
  accessibilityRole = 'button',
  accessibilityLabel,
  accessibilityState,
  hitSlop,
  focusRingColor = '#D4AF37',
}) => {
  const reduced = useReducedMotion();
  const pointerState = usePointerAndFocusState(disabled);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
    };
  }, [scale, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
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
        if (disabled) return;
        if (reduced) {
          opacity.set(activeOpacity);
          return;
        }
        scale.set(withTiming(scaleTo, { duration: 80, easing: UI_EASE_OUT }));
        opacity.set(withTiming(activeOpacity, { duration: 80, easing: UI_EASE_OUT }));
      }}
      onPressOut={() => {
        if (reduced) {
          opacity.set(1);
          return;
        }
        scale.set(withSpring(1, PRESS_SPRING));
        opacity.set(withTiming(1, { duration: 150, easing: UI_EASE_OUT }));
      }}
      disabled={disabled}
      focusable={!disabled}
      {...pointerState.interactiveHandlers}
      hitSlop={hitSlop}
      style={(pressState) => {
        const { hovered, focused } = readPressState(pressState, pointerState);
        const radiusVal = typeof innerStyle.borderRadius === 'number' ? innerStyle.borderRadius : 12;
        return [
          outerStyle,
          getPointerCursorStyle(disabled),
          hovered && !disabled && { opacity: 0.92 },
          getFocusRingStyle(focused, focusRingColor, radiusVal),
        ];
      }}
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
// 3. FadeSlideIn — capped staggered UI-thread entrance for cards & list rows
// ─────────────────────────────────────────────────────────────────────────────
export interface FadeSlideInProps {
  children: React.ReactNode;
  index?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
}

export const FadeSlideIn: React.FC<FadeSlideInProps> = React.memo(({
  children,
  index = 0,
  distance = 12,
  style,
}) => {
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      progress.set(1);
      return;
    }
    const delayMs = staggerDelay(index, 24, 8);
    progress.set(
      delayMs > 0
        ? withDelay(delayMs, withSpring(1, SPRING.soft))
        : withSpring(1, SPRING.soft)
    );
    return () => cancelAnimation(progress);
  }, [index, reduced, progress]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * distance }],
    };
  });

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
});

FadeSlideIn.displayName = 'FadeSlideIn';

// ─────────────────────────────────────────────────────────────────────────────
// 4. AnimatedSheetModal — decoupled backdrop fade + crisp spring bottom sheet
// ─────────────────────────────────────────────────────────────────────────────
export interface AnimatedSheetModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  sheetStyle?: StyleProp<ViewStyle>;
  backdropColor?: string;
  showHandle?: boolean;
  handleColor?: string;
  /**
   * Controls modal layout geometry:
   * - 'adaptive' (default): bottom sheet on compact (< 600dp), centered dialog on medium+ (>= 600dp) or short viewports (< 480dp).
   * - 'sheet': always bottom-anchored.
   * - 'dialog': always centered dialog.
   */
  presentation?: 'adaptive' | 'sheet' | 'dialog';
}

export const AnimatedSheetModal: React.FC<AnimatedSheetModalProps> = ({
  visible,
  onClose,
  children,
  sheetStyle,
  backdropColor = 'rgba(0, 0, 0, 0.62)',
  showHandle = true,
  handleColor = 'rgba(255, 255, 255, 0.24)',
  presentation = 'adaptive',
}) => {
  const reduced = useReducedMotion();
  const { isAtLeastMedium, isShortHeight } = useWindowSizeClass();
  const isDialog =
    presentation === 'dialog' ||
    (presentation === 'adaptive' && (isAtLeastMedium || isShortHeight));

  const [rendered, setRendered] = useState(visible);
  const sheetProgress = useSharedValue(visible ? 1 : 0);
  const backdropOpacity = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      backdropOpacity.set(withTiming(1, { duration: 150, easing: UI_EASE_OUT }));
      sheetProgress.set(
        reduced
          ? withTiming(1, { duration: 140, easing: UI_EASE_OUT })
          : withSpring(1, SHEET_SPRING)
      );
    } else if (rendered) {
      backdropOpacity.set(withTiming(0, { duration: 160, easing: UI_EASE_IN }));
      sheetProgress.set(withTiming(0, { duration: 180, easing: UI_EASE_IN }));
      const timer = setTimeout(() => setRendered(false), 195);
      return () => clearTimeout(timer);
    }
  }, [visible, rendered, reduced, sheetProgress, backdropOpacity]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const sheetAnimStyle = useAnimatedStyle(() => {
    const p = sheetProgress.get();
    if (reduced) {
      return { opacity: p };
    }
    return {
      opacity: Math.min(1, p * 1.6),
      transform: isDialog
        ? [
            { translateY: (1 - p) * 18 },
            { scale: 0.94 + p * 0.06 },
          ]
        : [
            { translateY: (1 - p) * 280 },
            { scale: 0.97 + p * 0.03 },
          ],
    };
  }, [isDialog, reduced]);

  if (!rendered) return null;

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.modalRoot, isDialog && styles.modalRootDialog]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: backdropColor }, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss dialog" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheetOuter,
            isDialog && styles.dialogDefaults,
            sheetStyle,
            isDialog && styles.dialogRadiusOverride,
            sheetAnimStyle,
          ]}
        >
          {showHandle && !isDialog && (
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
  modalRootDialog: {
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
  },
  sheetOuter: {
    width: '100%',
    overflow: 'hidden',
  },
  dialogDefaults: {
    maxWidth: 600,
    maxHeight: '88%',
  },
  dialogRadiusOverride: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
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
