/**
 * @file GlobalTooltipOverlay.tsx
 * @description Root/modal portal rendering the active hover tooltip in window coordinates
 * with live theme awareness and viewport edge clamping (never clipped by overflow: hidden).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors } from '../../constants/theme';
import {
  ActiveHoverTooltip,
  getActiveHoverTooltip,
  subscribeHoverTooltip,
} from '../../services/ui/hoverTooltipStore';
import {
  RIGHT_OFFSET,
  VIEWPORT_MARGIN,
  resolveTooltipPlacement,
} from './appTooltipLayout';

const BUBBLE_GAP = 8;

export const GlobalTooltipOverlay: React.FC = () => {
  const { theme, themeColors } = useAuth();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const [tooltip, setTooltip] = useState<ActiveHoverTooltip | null>(getActiveHoverTooltip);
  const [bubbleSize, setBubbleSize] = useState({ width: 0, height: 30 });

  useEffect(() => subscribeHoverTooltip(setTooltip), []);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
      setBubbleSize((prev) =>
        Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height }
      );
    }
  }, []);

  const position = useMemo(() => {
    if (!tooltip) return null;
    const { anchorRect, placement } = tooltip;
    const effective = resolveTooltipPlacement(placement, anchorRect);
    const bw = bubbleSize.width || 120;
    const bh = bubbleSize.height || 30;
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - VIEWPORT_MARGIN - bw);
    const maxTop = Math.max(VIEWPORT_MARGIN, viewportHeight - VIEWPORT_MARGIN - bh);

    let left = anchorRect.x + anchorRect.width / 2 - bw / 2;
    let top = anchorRect.y - bh - BUBBLE_GAP;

    if (effective === 'bottom') {
      top = anchorRect.y + anchorRect.height + BUBBLE_GAP;
    } else if (effective === 'right') {
      left = anchorRect.x + anchorRect.width + RIGHT_OFFSET;
      top = anchorRect.y + anchorRect.height / 2 - bh / 2;
    }

    return {
      left: Math.min(Math.max(VIEWPORT_MARGIN, left), maxLeft),
      top: Math.min(Math.max(VIEWPORT_MARGIN, top), maxTop),
    };
  }, [tooltip, bubbleSize, viewportWidth, viewportHeight]);

  if (!tooltip || !position) return null;

  const c = themeColors || Colors[theme];
  const maxBubbleWidth = viewportWidth > 0 ? Math.max(120, viewportWidth - VIEWPORT_MARGIN * 2) : 280;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.portal]}>
      <View
        pointerEvents="none"
        accessibilityLiveRegion="polite"
        onLayout={handleLayout}
        style={[
          styles.bubble,
          {
            left: position.left,
            top: position.top,
            maxWidth: maxBubbleWidth,
            backgroundColor: c.surface,
            borderColor: c.primary + '55',
            shadowColor: '#000000',
          },
        ]}
      >
        <Text style={[styles.label, { color: c.text }]} numberOfLines={1}>
          {tooltip.label}
        </Text>
        {tooltip.shortcut ? (
          <View style={[styles.shortcutPill, { backgroundColor: c.inputBg, borderColor: c.border }]}>
            <Text numeric style={[styles.shortcutText, { color: c.textMuted }]}>
              {tooltip.shortcut}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  portal: {
    zIndex: 100000,
    elevation: 24,
  },
  bubble: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 16,
  },
  label: {
    fontSize: 12,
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
