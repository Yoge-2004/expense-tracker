/**
 * @file AppTooltip.tsx
 * @description Universal theme-aware tooltip wrapper for any icon, button, or component.
 * Renders through the global portal (`GlobalTooltipOverlay`) so tooltips are never clipped
 * by overflow:hidden cards, headers, or scroll views.
 */

import React, { useCallback, useEffect, useId, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemeColors } from '../../constants/theme';
import { useCursorPreference } from '../../hooks/desktop/useDesktopInteractions';
import { hideHoverTooltip, showHoverTooltip } from '../../services/ui/hoverTooltipStore';
import {
  HOVER_DELAY_MS,
  TOUCH_AUTO_HIDE_MS,
  TooltipPlacement,
  appTooltipStyles as styles,
} from './appTooltipLayout';

export interface AppTooltipProps {
  label: string;
  shortcut?: string;
  /** Optional legacy prop; GlobalTooltipOverlay automatically reads the active theme. */
  colors?: ThemeColors;
  placement?: TooltipPlacement;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactElement;
}

export const AppTooltip: React.FC<AppTooltipProps> = ({
  label,
  shortcut,
  placement = 'top',
  disabled = false,
  style,
  children,
}) => {
  const ownerId = useId();
  const { touchTooltipsEnabled } = useCursorPreference();
  const anchorRef = useRef<React.ComponentRef<typeof View>>(null);

  const hide = useCallback(() => {
    hideHoverTooltip(ownerId);
  }, [ownerId]);

  useEffect(() => hide, [hide]);

  const triggerTooltip = useCallback(
    (delayMs: number, autoHideMs?: number) => {
      if (disabled || !label.trim()) return;
      const node = anchorRef.current;
      if (!node || typeof node.measureInWindow !== 'function') return;
      node.measureInWindow((x: number, y: number, width: number, height: number) => {
        if (
          Number.isFinite(x) &&
          Number.isFinite(y) &&
          Number.isFinite(width) &&
          Number.isFinite(height) &&
          width > 0 &&
          height > 0
        ) {
          showHoverTooltip(
            { ownerId, label, shortcut, placement, anchorRect: { x, y, width, height } },
            { delayMs, autoHideMs }
          );
        }
      });
    },
    [disabled, label, ownerId, placement, shortcut]
  );

  const showAfterDelay = useCallback(() => triggerTooltip(HOVER_DELAY_MS), [triggerTooltip]);
  const showImmediate = useCallback(
    (autoHideMs?: number) => triggerTooltip(0, autoHideMs),
    [triggerTooltip]
  );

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
    </View>
  );
};
