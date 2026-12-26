/**
 * @file useWindowSizeClass.ts
 * @description Reactive Android Material 3 Window Size Class hook built on
 * `useWindowDimensions()`, supporting phones, foldables, tablets, ChromeOS,
 * and resizable desktop windows.
 *
 * @example
 * import { useWindowSizeClass } from '../hooks/useWindowSizeClass';
 *
 * function DashboardGrid() {
 *   const { columns, contentPadding, navigationMode } = useWindowSizeClass();
 *   return <View style={{ paddingHorizontal: contentPadding }} data-mode={navigationMode} />;
 * }
 */

import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export type WindowWidthSizeClass =
  | 'compact'
  | 'medium'
  | 'expanded'
  | 'large'
  | 'extraLarge';

export type WindowHeightSizeClass = 'compact' | 'medium' | 'expanded';

export type AdaptiveNavigationMode = 'bottom' | 'rail' | 'drawer';

export const WINDOW_WIDTH_BREAKPOINTS = {
  medium: 600,
  expanded: 840,
  large: 1200,
  extraLarge: 1600,
} as const;

export const WINDOW_HEIGHT_BREAKPOINTS = {
  medium: 480,
  expanded: 900,
} as const;

export const NAVIGATION_RAIL_WIDTH = 84;
export const NAVIGATION_DRAWER_WIDTH = 228;

export interface WindowSizeClassInfo {
  width: number;
  height: number;
  widthClass: WindowWidthSizeClass;
  heightClass: WindowHeightSizeClass;
  navigationMode: AdaptiveNavigationMode;
  navigationRailWidth: number;
  /** Available viewport width after subtracting the persistent left rail/drawer. */
  contentWidth: number;
  /** Recommended horizontal screen gutter padding for the active size class. */
  contentPadding: number;
  /** Recommended grid column count for card collections. */
  columns: 1 | 2 | 3 | 4;
  isCompact: boolean;
  isMedium: boolean;
  isExpanded: boolean;
  isLarge: boolean;
  isExtraLarge: boolean;
  /** True for medium, expanded, large, and extraLarge (>= 600dp). */
  isAtLeastMedium: boolean;
  /** True for expanded, large, and extraLarge (>= 840dp — 2-pane / pointer threshold). */
  isAtLeastExpanded: boolean;
  /** True for large and extraLarge (>= 1200dp — persistent desktop sidebar threshold). */
  isAtLeastLarge: boolean;
  isLandscape: boolean;
  isShortHeight: boolean;
}

/**
 * Pure classifier mapping raw viewport dimensions (dp/px) to Android Material 3
 * Window Size Classes and adaptive layout metrics.
 *
 * @param width - Current viewport width in density-independent pixels.
 * @param height - Current viewport height in density-independent pixels.
 * @returns Computed {@link WindowSizeClassInfo} layout snapshot.
 * @example
 * const tablet = getWindowSizeClass(820, 1180);
 * // tablet.widthClass === 'medium', tablet.navigationMode === 'rail', tablet.columns === 2
 *
 * const desktop = getWindowSizeClass(1440, 900);
 * // desktop.widthClass === 'large', desktop.navigationMode === 'drawer', desktop.columns === 3
 */
export function getWindowSizeClass(width: number, height: number): WindowSizeClassInfo {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 0;

  let widthClass: WindowWidthSizeClass;
  if (safeWidth < WINDOW_WIDTH_BREAKPOINTS.medium) {
    widthClass = 'compact';
  } else if (safeWidth < WINDOW_WIDTH_BREAKPOINTS.expanded) {
    widthClass = 'medium';
  } else if (safeWidth < WINDOW_WIDTH_BREAKPOINTS.large) {
    widthClass = 'expanded';
  } else if (safeWidth < WINDOW_WIDTH_BREAKPOINTS.extraLarge) {
    widthClass = 'large';
  } else {
    widthClass = 'extraLarge';
  }

  let heightClass: WindowHeightSizeClass;
  if (safeHeight < WINDOW_HEIGHT_BREAKPOINTS.medium) {
    heightClass = 'compact';
  } else if (safeHeight < WINDOW_HEIGHT_BREAKPOINTS.expanded) {
    heightClass = 'medium';
  } else {
    heightClass = 'expanded';
  }

  const isCompact = widthClass === 'compact';
  const isMedium = widthClass === 'medium';
  const isExpanded = widthClass === 'expanded';
  const isLarge = widthClass === 'large';
  const isExtraLarge = widthClass === 'extraLarge';

  const isAtLeastMedium = !isCompact;
  const isAtLeastExpanded = isExpanded || isLarge || isExtraLarge;
  const isAtLeastLarge = isLarge || isExtraLarge;

  const navigationMode: AdaptiveNavigationMode = isCompact
    ? 'bottom'
    : isAtLeastLarge
      ? 'drawer'
      : 'rail';

  const navigationRailWidth =
    navigationMode === 'drawer'
      ? NAVIGATION_DRAWER_WIDTH
      : navigationMode === 'rail'
        ? NAVIGATION_RAIL_WIDTH
        : 0;

  const contentPadding = isCompact ? 16 : isAtLeastLarge ? (isExtraLarge ? 40 : 32) : 24;
  const columns: 1 | 2 | 3 | 4 = isCompact ? 1 : isAtLeastLarge ? (isExtraLarge ? 4 : 3) : 2;

  return {
    width: safeWidth,
    height: safeHeight,
    widthClass,
    heightClass,
    navigationMode,
    navigationRailWidth,
    contentWidth: Math.max(0, safeWidth - navigationRailWidth),
    contentPadding,
    columns,
    isCompact,
    isMedium,
    isExpanded,
    isLarge,
    isExtraLarge,
    isAtLeastMedium,
    isAtLeastExpanded,
    isAtLeastLarge,
    isLandscape: safeWidth > safeHeight,
    isShortHeight: heightClass === 'compact',
  };
}

/**
 * Subscribes to live window dimensions and returns memoized Android Window Size Class
 * metadata for responsive layouts across phones, tablets, foldables, and desktop windows.
 *
 * @returns Memoized {@link WindowSizeClassInfo} updated whenever viewport dimensions change.
 * @example
 * const { isAtLeastExpanded, contentWidth } = useWindowSizeClass();
 */
export function useWindowSizeClass(): WindowSizeClassInfo {
  const { width, height } = useWindowDimensions();
  return useMemo(() => getWindowSizeClass(width, height), [width, height]);
}
