/**
 * @file chartStyles.ts
 * @description Shared StyleSheet definitions for SVG analytics charts (SRP).
 */
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  chartCard: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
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
    alignItems: 'center',
    marginVertical: 4,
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
  // Split
  splitBarTrack: {
    height: 12,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 16,
  },
  splitBarFill: {
    height: '100%',
  },
  splitSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  splitSummaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  splitLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  splitItemLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  splitItemTitle: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  splitItemSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  // Day of Week
  dowRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 6,
  },
  dowCol: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  dowValText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dowBarBg: {
    width: 22,
    borderRadius: 11,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  dowBarFill: {
    width: '100%',
    borderRadius: 11,
  },
  dowLabel: {
    fontSize: 11,
  },
  // Budget vs Actual
  budgetList: {
    gap: 14,
  },
  budgetRow: {
    gap: 8,
  },
  budgetTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  budgetTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  budgetIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budgetName: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  periodPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  periodPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  budgetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  budgetActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  budgetTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  budgetFill: {
    height: '100%',
    borderRadius: 999,
  },
  budgetFootRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  budgetPctText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  budgetFigures: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
