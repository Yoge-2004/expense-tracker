/**
 * @file recurringItemCardStyles.ts
 * @description Shared styles and frequency label formatter for recurring commitment cards.
 */
import { StyleSheet } from 'react-native';
import { radius } from '../../constants/theme';

export const formatRecurringFreq = (frequency?: string, intervalDays?: number): string => {
  if (frequency === 'CUSTOM' && intervalDays) return `Every ${intervalDays}d`;
  const raw = frequency || 'MONTHLY';
  return (raw.charAt(0) + raw.slice(1).toLowerCase()).replace('_', '-');
};

export const recurringItemCardStyles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: 15,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  leftMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textMeta: {
    flex: 1,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  catBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  dot: {
    fontSize: 11,
  },
  freqText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  rightMeta: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },
  amount: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  progressWrap: {
    marginTop: 12,
  },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  progressVal: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  progressPct: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  dueBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  actionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  depositBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  depositBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
