/**
 * @file dashboardMetricsStyles.ts
 * @description Shared styles and SVG sparkline geometry helper for `DashboardMetricsMatrix`
 * and `MetricsHeroCard`.
 */

import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../constants/theme';

export interface SparklineGeometry {
  line: string;
  area: string;
  last: { x: number; y: number };
}

/** Builds smooth cubic-Bezier SVG line and filled area paths for a cash-flow series. */
export function buildSmoothSparkPaths(
  points: number[],
  width: number,
  height: number,
  padY = 6
): SparklineGeometry | null {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const usableH = height - padY * 2;
  const stepX = width / (points.length - 1);

  const coords = points.map((v, i) => ({
    x: i * stepX,
    y: padY + usableH - ((v - min) / span) * usableH,
  }));

  let line = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = (prev.x + curr.x) / 2;
    line += ` C ${midX.toFixed(1)} ${prev.y.toFixed(1)}, ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  return { line, area, last: coords[coords.length - 1] };
}

export const metricsMatrixStyles = StyleSheet.create({
  wrap: {
    marginBottom: spacing.xl,
    gap: 10,
  },
  heroCard: {
    borderRadius: 26,
    paddingHorizontal: 18,
    paddingVertical: 17,
    overflow: 'hidden',
    position: 'relative',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  caption: {
    fontSize: 13,
    fontWeight: '500',
  },
  periodPill: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 2,
    position: 'relative',
    minWidth: 152,
  },
  periodThumb: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2,
    borderRadius: radius.pill,
  },
  periodOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  periodText: {
    fontSize: 12,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: 8,
  },
  heroValue: {
    fontSize: 42,
    letterSpacing: -1.2,
    lineHeight: 48,
    flex: 1,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    flexShrink: 0,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sparkWrap: {
    marginBottom: 10,
  },
  track: {
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    flexDirection: 'row',
    marginBottom: 11,
  },
  flowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  flowBlock: {
    flex: 1,
    gap: 1,
  },
  flowLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  flowStrong: {
    fontSize: 15,
    fontWeight: '700',
  },
  bentoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  bentoCard: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  bentoContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bentoContentCompact: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 10,
  },
  bentoMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  metricVal: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  metricHint: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  ringWrap: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    position: 'relative',
  },
  ringIcon: {
    position: 'absolute',
  },
  sparkBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 3,
    height: 32,
    flexShrink: 0,
  },
  sparkBar: {
    width: 4.5,
    borderRadius: 3,
  },
  fallbackIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCatStrip: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  topCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  topCatMeta: {
    flex: 1,
    minWidth: 0,
  },
  topCatLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  topCatName: {
    fontSize: 14,
    fontWeight: '700',
  },
  topCatRight: {
    alignItems: 'flex-end',
  },
  topCatAmount: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  topCatPct: {
    fontSize: 11,
    fontWeight: '600',
  },
  topShareTrack: {
    height: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
});
