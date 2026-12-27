/** StyleSheet definitions for TransactionRow layout and swipe-action backdrops. */
import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../../constants/theme';

export const transactionRowStyles = StyleSheet.create({
  swipeRowWrapper: {
    position: 'relative',
  },
  swipeRowBg: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  swipeActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
  },
  swipeActionText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rowOuter: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  row: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
    minHeight: 58,
  },
  desktopRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 12,
    flexShrink: 0,
  },
  desktopActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.15,
  },
  subLine: {
    fontSize: 12.5,
    fontWeight: '400',
  },
  amount: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 0,
  },
});
