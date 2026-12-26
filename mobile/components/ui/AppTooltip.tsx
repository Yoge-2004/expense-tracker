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
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../ThemedText';
import { ThemeColors } from '../../constants/theme';
import { useCursorPreference } from '../../hooks/useDesktopInteractions';

export interface AppTooltipProps {
  label: string;
  shortcut?: string;
  colors: ThemeColors;
  placement?: 'top' | 'bottom' | 'right';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactElement;
}

interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const HOVER_DELAY_MS = 220;
const TOUCH_AUTO_HIDE_MS = 2400;
const VIEWPORT_MARGIN = 12;
const TOP_FLIP_THRESHOLD = 56;
const RIGHT_OFFSET = 10;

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

  const effectivePlacement = useMemo(() => {
    if (placement === 'top' && anchorRect && anchorRect.y < TOP_FLIP_THRESHOLD) {
      return 'bottom';
    }
    return placement;
  }, [anchorRect, placement]);

  const horizontalShift = useMemo(() => {
    if (!anchorRect || bubbleWidth <= 0 || viewportWidth <= 0) return 0;
    const minLeft = VIEWPORT_MARGIN;
    const maxRight = viewportWidth - VIEWPORT_MARGIN;
    if (effectivePlacement === 'right') {
      const naturalLeft = anchorRect.x + anchorRect.width + RIGHT_OFFSET;
      const naturalRight = naturalLeft + bubbleWidth;
      if (naturalRight > maxRight) {
        return Math.max(minLeft - naturalLeft, maxRight - naturalRight);
      }
      return 0;
    }
    const anchorCenterX = anchorRect.x + anchorRect.width / 2;
    const naturalLeft = anchorCenterX - bubbleWidth / 2;
    const naturalRight = anchorCenterX + bubbleWidth / 2;
    if (naturalLeft < minLeft) {
      return minLeft - naturalLeft;
    }
    if (naturalRight > maxRight) {
      return maxRight - naturalRight;
    }
    return 0;
  }, [anchorRect, bubbleWidth, effectivePlacement, viewportWidth]);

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

const styles = StyleSheet.create({
  anchor: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    position: 'absolute',
    zIndex: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  placementTop: {
    bottom: '100%',
    marginBottom: 8,
  },
  placementBottom: {
    top: '100%',
    marginTop: 8,
  },
  placementRight: {
    left: '100%',
    marginLeft: RIGHT_OFFSET,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.1,
    flexShrink: 1,
  },
  shortcutPill: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
  },
  shortcutText: {
    fontSize: 10,
    fontWeight: '700',
  },
});
