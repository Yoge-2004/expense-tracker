/**
 * @file loansModalStyles.ts
 * @description Action controls, modal layout, form inputs, linked expense, and reminder styles.
 */

import type { ViewStyle, TextStyle } from 'react-native';

export const loansModalStyles = {
  loanItemRight: {
    alignItems: 'flex-end',
    gap: 6,
    marginLeft: 10,
  } as ViewStyle,
  loanAmountText: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  } as TextStyle,
  itemActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  } as ViewStyle,
  settleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    minHeight: 28,
  } as ViewStyle,
  settleBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
  } as TextStyle,
  iconActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  } as ViewStyle,
  modalCard: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
  } as ViewStyle,
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  } as ViewStyle,
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
  } as TextStyle,
  modalSub: {
    fontSize: 12,
    marginTop: 2,
  } as TextStyle,
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  inputLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 6,
    marginTop: 10,
  } as TextStyle,
  inputLabelSmall: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  } as TextStyle,
  formInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  } as TextStyle,
  formTextArea: {
    height: 64,
    paddingTop: 10,
  } as TextStyle,
  typeToggleWrap: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 6,
  } as ViewStyle,
  typeToggleOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  } as ViewStyle,
  typeToggleText: {
    fontSize: 12,
  } as TextStyle,
  sectionHeaderSmall: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  } as ViewStyle,
  selectedExpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  } as ViewStyle,
  selectedExpTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  } as TextStyle,
  selectedExpSub: {
    fontSize: 11,
    marginTop: 2,
  } as TextStyle,
  linkExpenseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  } as ViewStyle,
  linkExpenseText: {
    fontSize: 12,
    flex: 1,
  } as TextStyle,
  reminderSectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginTop: 12,
  } as ViewStyle,
  reminderToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  } as ViewStyle,
  reminderToggleTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  } as TextStyle,
  reminderToggleSub: {
    fontSize: 10.5,
    marginTop: 1,
  } as TextStyle,
  toggleCheck: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  freqChipsRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
  } as ViewStyle,
  freqChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  } as ViewStyle,
  freqChipText: {
    fontSize: 11,
    fontWeight: '700',
  } as TextStyle,
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
    paddingTop: 10,
  } as ViewStyle,
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  modalCancelText: {
    fontSize: 13,
    fontWeight: '700',
  } as TextStyle,
  modalSaveBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  modalSaveText: {
    fontSize: 13,
    fontWeight: '800',
  } as TextStyle,
};
