/**
 * @file MotionPrimitives.tsx
 * @description Reusable UI-thread Reanimated 4 primitives replacing stock native widgets
 * with physics-based tactile springs, staggered entrances, and reduced-motion safety.
 * Re-exports extracted motion constants, LuxurySwitch, and AnimatedSheetModal for compatibility.
 */

import React, { useEffect, useId, useRef } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { SPRING, staggerDelay } from '../../../constants/motion';
import {
  getFocusRingStyle,
  getPointerCursorStyle,
  readPressState,
  usePointerAndFocusState,
} from '../../../hooks/desktop/useDesktopInteractions';
import { PRESS_SPRING, UI_EASE_OUT } from './motionConstants';
import { hideHoverTooltip, showHoverTooltip } from '../../../services/ui/hoverTooltipStore';
import type { TooltipPlacement } from '../appTooltipLayout';

export { UI_EASE_OUT, UI_EASE_IN, SHEET_SPRING, TOGGLE_SPRING, PRESS_SPRING } from './motionConstants';
export { LuxurySwitch, type LuxurySwitchProps } from '../LuxurySwitch';
export { AnimatedSheetModal, type AnimatedSheetModalProps } from './AnimatedSheetModal';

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
  /** Custom hover tooltip text, or false to opt out (defaults to accessibilityLabel). */
  tooltip?: string | false;
  tooltipShortcut?: string;
  tooltipPlacement?: TooltipPlacement;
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
  tooltip,
  tooltipShortcut,
  tooltipPlacement = 'top',
}) => {
  const tooltipOwnerId = useId();
  const anchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const resolvedTooltip = tooltip === false ? '' : (tooltip ?? accessibilityLabel ?? '').trim();
  const reduced = useReducedMotion();
  const pointerState = usePointerAndFocusState(disabled);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  useEffect(() => {
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      hideHoverTooltip(tooltipOwnerId);
    };
  }, [scale, opacity, tooltipOwnerId]);

  useEffect(() => {
    if (disabled || !resolvedTooltip || !pointerState.isHovered) {
      hideHoverTooltip(tooltipOwnerId);
      return;
    }
    const node = anchorRef.current;
    if (!node || typeof node.measureInWindow !== 'function') return;
    node.measureInWindow((x: number, y: number, w: number, h: number) => {
      if (Number.isFinite(x) && Number.isFinite(y) && w > 0 && h > 0) {
        showHoverTooltip({
          ownerId: tooltipOwnerId,
          label: resolvedTooltip,
          shortcut: tooltipShortcut,
          placement: tooltipPlacement,
          anchorRect: { x, y, width: w, height: h },
        });
      }
    });
  }, [disabled, pointerState.isHovered, resolvedTooltip, tooltipOwnerId, tooltipPlacement, tooltipShortcut]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ scale: scale.get() }],
  }));

  const flat = StyleSheet.flatten(style) || {};
  const {
    flex, flexGrow, flexShrink, flexBasis, width, minWidth, maxWidth, alignSelf,
    margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical,
    ...innerStyle
  } = flat;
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
      ref={anchorRef}
      onPress={() => {
        hideHoverTooltip(tooltipOwnerId);
        if (disabled) return;
        fireHaptic();
        onPress?.();
      }}
      onLongPress={disabled ? undefined : onLongPress}
      onPressIn={() => {
        hideHoverTooltip(tooltipOwnerId);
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
