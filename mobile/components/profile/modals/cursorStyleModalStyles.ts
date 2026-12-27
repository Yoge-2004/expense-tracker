/** StyleSheet definitions for CursorStyleModal and CursorOptionCard. */
import { StyleSheet } from 'react-native';
import { radius } from '../../../constants/theme';

export const styles = StyleSheet.create({
  sheet: {
    maxWidth: 560,
    borderWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  scroll: {
    maxHeight: 560,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 14,
  },
  optionsList: {
    gap: 10,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  previewBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'hidden',
  },
  optionTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  optionDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  customSection: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  customHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  customActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  urlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  tuningRow: {
    gap: 10,
  },
  tuningGroup: {
    gap: 6,
  },
  tuningLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  miniPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  toggleTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  toggleTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  toggleSub: {
    fontSize: 12,
    lineHeight: 16,
  },
});
