/**
 * @file loansPickerStyles.ts
 * @description Notice card, expense picker sheet, search bar, filter tabs, and error banner styles.
 */

import type { ViewStyle, TextStyle } from 'react-native';

export const loansPickerStyles = {
  loanNoticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    marginBottom: 12,
  } as ViewStyle,
  loanNoticeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  } as ViewStyle,
  loanNoticeTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  } as TextStyle,
  loanNoticeSub: {
    fontSize: 10.5,
    marginTop: 1,
  } as TextStyle,
  loanNoticeActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    marginLeft: 10,
  } as ViewStyle,
  loanNoticeActionText: {
    fontSize: 11,
    fontWeight: '800',
  } as TextStyle,
  pickerModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  } as ViewStyle,
  pickerSheetCard: {
    width: '100%',
    maxHeight: '80%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
  } as ViewStyle,
  sheetHandleWrap: {
    alignItems: 'center',
    paddingVertical: 6,
  } as ViewStyle,
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  } as ViewStyle,
  pickerSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  } as ViewStyle,
  pickerSheetTitle: {
    fontSize: 16,
    fontWeight: '800',
  } as TextStyle,
  pickerSheetSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  } as TextStyle,
  pickerSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
  } as ViewStyle,
  pickerSearchInput: {
    flex: 1,
    fontSize: 12.5,
    padding: 0,
  } as TextStyle,
  pickerFilterTabs: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  } as ViewStyle,
  pickerTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  } as ViewStyle,
  pickerTabBtnText: {
    fontSize: 11,
    fontWeight: '700',
  } as TextStyle,
  pickerScroll: {
    maxHeight: 380,
  } as ViewStyle,
  pickerItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  } as ViewStyle,
  pickerItemDesc: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  } as TextStyle,
  pickerItemSub: {
    fontSize: 10.5,
    marginTop: 2,
  } as TextStyle,
  pickerItemAmountText: {
    fontSize: 13.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    marginLeft: 8,
  } as TextStyle,
  loanCatPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  } as ViewStyle,
  loanCatPillText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  } as TextStyle,
  modalErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 12,
  } as ViewStyle,
  modalErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  } as TextStyle,
};
