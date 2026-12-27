/**
 * @file chartBreakdownStyles.ts
 * @description Style definitions for Split, Day-of-Week, and Budget-vs-Actual analytics charts.
 */
import { StyleSheet, TextStyle, ViewStyle } from 'react-native';

export const chartBreakdownStyleDefs = {
  // Split
  splitBarTrack: {
    height: 12,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 16,
  } as ViewStyle,
  splitBarFill: {
    height: '100%',
  } as ViewStyle,
  splitSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  } as ViewStyle,
  splitSummaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  } as ViewStyle,
  splitLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  } as ViewStyle,
  splitItemLabel: {
    fontSize: 11,
    fontWeight: '700',
  } as TextStyle,
  splitItemTitle: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  splitItemSub: {
    fontSize: 11,
    fontWeight: '600',
  } as TextStyle,
  // Day of Week
  dowRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 6,
  } as ViewStyle,
  dowCol: {
    alignItems: 'center',
    gap: 6,
    flex: 1,
  } as ViewStyle,
  dowValText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  dowBarBg: {
    width: 22,
    borderRadius: 11,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  } as ViewStyle,
  dowBarFill: {
    width: '100%',
    borderRadius: 11,
  } as ViewStyle,
  dowLabel: {
    fontSize: 11,
  } as TextStyle,
  // Budget vs Actual
  budgetList: {
    gap: 14,
  } as ViewStyle,
  budgetRow: {
    gap: 8,
  } as ViewStyle,
  budgetTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  } as ViewStyle,
  budgetTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  } as ViewStyle,
  budgetIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  budgetName: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  } as TextStyle,
  periodPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  } as ViewStyle,
  periodPillText: {
    fontSize: 10,
    fontWeight: '700',
  } as TextStyle,
  budgetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  } as ViewStyle,
  budgetActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  budgetTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  } as ViewStyle,
  budgetFill: {
    height: '100%',
    borderRadius: 999,
  } as ViewStyle,
  budgetFootRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  } as ViewStyle,
  budgetPctText: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  budgetFigures: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
};
