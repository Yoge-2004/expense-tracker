/**
 * @file loanExpensePickerStyles.ts
 * @description Extracted StyleSheet definitions for LoanExpensePickerModal.
 */

import { StyleSheet } from 'react-native';
import { radius } from '../../../constants/theme';

export const loanExpensePickerStyles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
    gap: 12,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  scroll: {
    maxHeight: 400,
  },
  listContent: {
    gap: 8,
    paddingBottom: 10,
  },
  emptyState: {
    padding: 28,
    borderRadius: radius.lg,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
  },
  avatarBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemDesc: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  loanPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  loanPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  itemSub: {
    fontSize: 12,
  },
  itemAmount: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
