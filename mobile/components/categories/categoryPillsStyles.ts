/**
 * @file categoryPillsStyles.ts
 * @description Extracted StyleSheet definitions for CategoryPillsBar.
 */
import { StyleSheet } from 'react-native';

export const categoryPillsStyles = StyleSheet.create({
  wrapper: {
    marginVertical: 4,
    gap: 8,
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  presetChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 11.5,
  },
  customDateBox: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 2,
  },
  dateInputCol: {
    flex: 1,
    gap: 4,
  },
  dateLabel: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dateInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 8,
    gap: 6,
    justifyContent: 'space-between',
  },
  clearDateButton: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDisplayText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  scrollContent: {
    gap: 8,
    paddingVertical: 4,
    paddingRight: 10,
  },
  catPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 12,
  },
});
