/**
 * @file AppTooltip.tsx
 * @description Universal tooltip that works seamlessly on both desktop/mouse/keyboard
 * (hover after 220ms or keyboard focus) and touchscreens (long-press with light haptic
 * feedback and automatic dismissal after 2.4s).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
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

const HOVER_DELAY_MS = 220;
const TOUCH_AUTO_HIDE_MS = 2400;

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
  const [visible, setVisible] = useState(false);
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

  const showAfterDelay = useCallback(() => {
    if (disabled) return;
    clearTimers();
    hoverTimerRef.current = setTimeout(() => {
      setVisible(true);
    }, HOVER_DELAY_MS);
  }, [clearTimers, disabled]);

  const showImmediate = useCallback(
    (autoHideMs?: number) => {
      if (disabled) return;
      clearTimers();
      setVisible(true);
      if (autoHideMs) {
        hideTimerRef.current = setTimeout(() => {
          setVisible(false);
        }, autoHideMs);
      }
    },
    [clearTimers, disabled]
  );

  const hide = useCallback(() => {
    clearTimers();
    setVisible(false);
  }, [clearTimers]);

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
      style={[styles.anchor, style]}
      onPointerEnter={showAfterDelay}
      onPointerLeave={hide}
    >
      {enhancedChild}
      {visible && !disabled ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.bubble,
            placement === 'bottom'
              ? styles.placementBottom
              : placement === 'right'
                ? styles.placementRight
                : styles.placementTop,
            {
              backgroundColor: c.card,
              borderColor: c.border,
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
    marginLeft: 10,
  },
  label: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.1,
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
