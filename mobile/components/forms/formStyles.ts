/**
 * @module components/forms/formStyles
 * @description Shared StyleSheet tokens (`formStyles`) for transaction, budget, income, and
 * savings goal entry form tabs.
 *
 * @example
 * ```tsx
 * import { formStyles } from './formStyles';
 * <View style={formStyles.fieldGroup} />
 * ```
 */
import { StyleSheet } from 'react-native';
import { radius } from '../../constants/theme';

export const formStyles = StyleSheet.create({
  formCard: {
    borderRadius: radius.xl,
    borderWidth: 0,
    padding: 15,
    gap: 13,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: 14,
    minHeight: 46,
  },
  inputIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 9,
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: 14,
    minHeight: 54,
  },
  currencyPrefix: {
    fontSize: 22,
    fontWeight: '700',
    marginRight: 8,
    fontVariant: ['tabular-nums'],
  },
  amountInput: {
    flex: 1,
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -0.5,
    paddingVertical: 8,
    fontVariant: ['tabular-nums'],
  },
  hiddenGroup: {
    display: 'none',
  },
  recurringToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 0,
    padding: 14,
  },
  recurringToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  recurringTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  recurringSub: {
    fontSize: 12,
    marginTop: 2,
  },
  togglePill: {
    width: 48,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 0,
    justifyContent: 'center',
  },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  recurringBox: {
    borderRadius: 16,
    borderWidth: 0,
    padding: 14,
    gap: 12,
  },
  recurringBoxLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  freqRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  freqChip: {
    borderRadius: radius.pill,
    borderWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  freqChipText: {
    fontSize: 12,
  },
  customDaysInput: {
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 48,
    fontSize: 15,
    fontWeight: '500',
    marginTop: 4,
  },
  submitBtn: {
    borderRadius: radius.pill,
    minHeight: 50,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  submitBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  submitBtnText: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  catChipsScroll: {
    gap: 8,
    paddingVertical: 4,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 40,
  },
  catChipEmoji: {
    fontSize: 16,
  },
  catChipText: {
    fontSize: 13,
  },
  errorMsg: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  submitErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 0,
  },
  submitErrorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
});
