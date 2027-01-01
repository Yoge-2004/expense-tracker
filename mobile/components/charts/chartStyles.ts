/**
 * @file chartStyles.ts
 * @description Shared StyleSheet definitions for SVG analytics charts (SRP).
 */
import { StyleSheet } from 'react-native';
import { chartBreakdownStyleDefs } from './chartBreakdownStyles';

export const styles = StyleSheet.create({
  chartCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  emptyChartBox: {
    borderRadius: 20,
    padding: 28,
    marginBottom: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyChartText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  chartTitle: {
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.3,
  },
  chartSub: {
    fontSize: 12,
    marginTop: 2,
    marginBottom: 16,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  pillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pillBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.2,
    fontVariant: ['tabular-nums'],
  },
  // Donut
  donutContainer: {
    alignItems: 'center',
    gap: 18,
  },
  donutSvgWrap: {
    position: 'relative',
    width: 156,
    height: 156,
    justifyContent: 'center',
    alignItems: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    maxWidth: 96,
  },
  donutCenterLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  donutCenterAmt: {
    fontSize: 17,
    fontWeight: '900',
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  donutCenterSub: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  legendList: {
    width: '100%',
    gap: 6,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    gap: 8,
  },
  legendIconDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  legendAmt: {
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  legendPctPill: {
    minWidth: 40,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    alignItems: 'center',
  },
  legendPctText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  // Trend
  rangePillRail: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  rangePillBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  rangePillText: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  kpiStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  kpiCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  kpiLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  kpiDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
  },
  svgWrap: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 4,
    overflow: 'hidden',
  },
  xAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  xAxisBtn: {
    flex: 1,
    alignItems: 'center',
  },
  xAxisLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  xAxisSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingHorizontal: 2,
  },
  xAxisDateText: {
    fontSize: 11,
    fontWeight: '700',
  },
  ...chartBreakdownStyleDefs,
});
