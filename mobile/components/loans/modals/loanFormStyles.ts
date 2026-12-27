/**
 * @file loanFormStyles.ts
 * @description Shared StyleSheet for LoanFormModal and its sub-components.
 */

import { StyleSheet } from 'react-native';
import { radius } from '../../../constants/theme';

export const loanFormStyles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 14,
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  typeToggleWrap: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  typeOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: radius.pill,
  },
  typeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  field: {
    gap: 6,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  selectedExpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
  },
  selectedExpTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  selectedExpSub: {
    fontSize: 12,
  },
  linkExpenseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: radius.md,
  },
  linkExpenseText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
  reminderCard: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reminderTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  reminderTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  reminderSub: {
    fontSize: 11.5,
  },
  reminderControls: {
    gap: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
  },
  saveBtn: {
    flex: 1.6,
  },
});
