/**
 * @file appKeyboardStyles.ts
 * @description StyleSheet definitions for the docked in-app touch keyboard (`AppKeyboardSheet`).
 */

import { StyleSheet } from 'react-native';
import { radius } from '../../constants/theme';

export const appKeyboardStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    elevation: 64,
  },
  sheet: {
    borderTopWidth: 1,
    paddingTop: 6,
    paddingHorizontal: 6,
    gap: 6,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    minHeight: 32,
    gap: 8,
  },
  toolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    flexWrap: 'nowrap',
  },
  modeBadge: {
    fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  quickChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  dismissBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  key: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  keyWide: {
    flex: 1.45,
  },
  spaceKey: {
    flex: 3.4,
  },
  submitKey: {
    flex: 1.7,
  },
  keyText: {
    fontSize: 17,
    fontWeight: '500',
  },
  keyTextSm: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  keypadKey: {
    flex: 1,
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keypadText: {
    fontSize: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  keypadActionRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 2,
  },
  keypadSubmitBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
});
