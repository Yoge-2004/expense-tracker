/**
 * @file dashboardMetricsStyles.ts
 * @description Shared styles for `DashboardMetricsMatrix` and `MetricsHeroCard`.
 * Re-exports sparkline geometry helpers from `sparklineGeometry.ts`.
 */

import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../../constants/theme';

export { buildSmoothSparkPaths, type SparklineGeometry } from './sparklineGeometry';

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
