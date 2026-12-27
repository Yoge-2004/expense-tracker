/**
 * @file appTooltipLayout.ts
 * @description Pure viewport-clamping geometry, placement constants, and StyleSheet for AppTooltip (SRP).
 */
import { StyleSheet } from 'react-native';

export type TooltipPlacement = 'top' | 'bottom' | 'right';

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const HOVER_DELAY_MS = 220;
export const TOUCH_AUTO_HIDE_MS = 2400;
export const VIEWPORT_MARGIN = 12;
export const TOP_FLIP_THRESHOLD = 56;
export const RIGHT_OFFSET = 10;

/** Flips top-placed tooltips to bottom when the anchor sits too close to the top viewport edge. */
export function resolveTooltipPlacement(
  placement: TooltipPlacement,
  anchorRect: AnchorRect | null
): TooltipPlacement {
  if (placement === 'top' && anchorRect && anchorRect.y < TOP_FLIP_THRESHOLD) {
    return 'bottom';
  }
  return placement;
}

/** Computes horizontal translation required to keep the tooltip bubble inside viewport bounds. */
export function computeTooltipHorizontalShift(
  anchorRect: AnchorRect | null,
  bubbleWidth: number,
  effectivePlacement: TooltipPlacement,
  viewportWidth: number
): number {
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
  if (naturalLeft < minLeft) return minLeft - naturalLeft;
  if (naturalRight > maxRight) return maxRight - naturalRight;
  return 0;
}

export const appTooltipStyles = StyleSheet.create({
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
