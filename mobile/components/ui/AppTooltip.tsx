/**
 * @file AppTooltip.tsx
 * @description Universal tooltip that works seamlessly on both desktop/mouse/keyboard
 * (hover after 220ms or keyboard focus) and touchscreens (long-press with light haptic
 * feedback and automatic dismissal after 2.4s), with viewport edge clamping so narrow
 * screens never clip tooltips off-screen.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  StyleProp,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors } from '../../constants/theme';
import { useCursorPreference } from '../../hooks/desktop/useDesktopInteractions';
import {
  AnchorRect,
  HOVER_DELAY_MS,
  TOUCH_AUTO_HIDE_MS,
  TooltipPlacement,
  VIEWPORT_MARGIN,
  appTooltipStyles as styles,
  computeTooltipHorizontalShift,
  resolveTooltipPlacement,
} from './appTooltipLayout';

export interface AppTooltipProps {
  label: string;
  shortcut?: string;
  colors: ThemeColors;
  placement?: TooltipPlacement;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactElement;
}

export const AppTooltip: React.FC<AppTooltipProps> = ({
  label,
  shortcut,
  colors: c,
  placement = 'top',
  disabled = false,
  style,
  children,
}) => {
  const { touchTooltipsEnabled } = useCursorPreference();
  const { width: viewportWidth } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const [anchorRect, setAnchorRect] = useState<AnchorRect | null>(null);
  const [bubbleWidth, setBubbleWidth] = useState(0);
  const anchorRef = useRef<React.ComponentRef<typeof View>>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const measureAnchor = useCallback(() => {
    const node = anchorRef.current;
    if (!node || typeof node.measureInWindow !== 'function') return;
    node.measureInWindow((x: number, y: number, width: number, height: number) => {
      if (
        Number.isFinite(x) &&
        Number.isFinite(y) &&
        Number.isFinite(width) &&
        Number.isFinite(height)
      ) {
        setAnchorRect({ x, y, width, height });
      }
    });
  }, []);

  useEffect(() => {
    if (visible && !disabled) {
      measureAnchor();
    }
  }, [visible, disabled, viewportWidth, measureAnchor]);

  const showAfterDelay = useCallback(() => {
    if (disabled) return;
    clearTimers();
    hoverTimerRef.current = setTimeout(() => {
      measureAnchor();
      setVisible(true);
    }, HOVER_DELAY_MS);
  }, [clearTimers, disabled, measureAnchor]);

  const showImmediate = useCallback(
    (autoHideMs?: number) => {
      if (disabled) return;
      clearTimers();
      measureAnchor();
      setVisible(true);
      if (autoHideMs) {
        hideTimerRef.current = setTimeout(() => {
          setVisible(false);
        }, autoHideMs);
      }
    },
    [clearTimers, disabled, measureAnchor]
  );

  const hide = useCallback(() => {
    clearTimers();
    setVisible(false);
  }, [clearTimers]);

  const handleBubbleLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (Number.isFinite(nextWidth) && nextWidth > 0) {
      setBubbleWidth(nextWidth);
    }
  }, []);

  const effectivePlacement = useMemo(
    () => resolveTooltipPlacement(placement, anchorRect),
    [anchorRect, placement]
  );

  const horizontalShift = useMemo(
    () => computeTooltipHorizontalShift(anchorRect, bubbleWidth, effectivePlacement, viewportWidth),
    [anchorRect, bubbleWidth, effectivePlacement, viewportWidth]
  );

  const maxBubbleWidth = viewportWidth > 0 ? Math.max(120, viewportWidth - VIEWPORT_MARGIN * 2) : undefined;

  const childProps = (children.props ?? {}) as Record<string, unknown>;
  const existingOnLongPress = childProps.onLongPress as ((...args: unknown[]) => void) | undefined;
  const existingOnFocus = childProps.onFocus as ((...args: unknown[]) => void) | undefined;
  const existingOnBlur = childProps.onBlur as ((...args: unknown[]) => void) | undefined;
  const existingOnPress = childProps.onPress as ((...args: unknown[]) => void) | undefined;

  const enhancedChild = React.cloneElement(children, {
    onPress: (...args: unknown[]) => {
      hide();
      existingOnPress?.(...args);
    },
    onLongPress: (...args: unknown[]) => {
      if (touchTooltipsEnabled && !disabled) {
        Haptics.selectionAsync().catch(() => {});
        showImmediate(TOUCH_AUTO_HIDE_MS);
      }
      existingOnLongPress?.(...args);
    },
    onFocus: (...args: unknown[]) => {
      showImmediate();
      existingOnFocus?.(...args);
    },
    onBlur: (...args: unknown[]) => {
      hide();
      existingOnBlur?.(...args);
    },
  } as Record<string, unknown>);

  return (
    <View
      ref={anchorRef}
      collapsable={false}
      style={[styles.anchor, style]}
      onPointerEnter={showAfterDelay}
      onPointerLeave={hide}
    >
      {enhancedChild}
      {visible && !disabled ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          onLayout={handleBubbleLayout}
          style={[
            styles.bubble,
            effectivePlacement === 'bottom'
              ? styles.placementBottom
              : effectivePlacement === 'right'
                ? styles.placementRight
                : styles.placementTop,
            {
              backgroundColor: c.card,
              borderColor: c.border,
              maxWidth: maxBubbleWidth,
              transform: horizontalShift !== 0 ? [{ translateX: horizontalShift }] : undefined,
            },
          ]}
        >
          <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
            {label}
          </Text>
          {shortcut ? (
            <View style={[styles.shortcutPill, { backgroundColor: c.keyBg, borderColor: c.border }]}>
              <Text numeric style={[styles.shortcutText, { color: c.textMuted }]}>
                {shortcut}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
