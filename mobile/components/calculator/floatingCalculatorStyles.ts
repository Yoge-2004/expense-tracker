/**
 * @file floatingCalculatorStyles.ts
 * @description StyleSheet definitions for the FloatingCalculator sheet, FX panel, and tactile keypad.
 */

import { StyleSheet } from 'react-native';

export const floatingCalculatorStyles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fxToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 999,
  },
  fxToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  screen: {
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 16,
    marginBottom: 12,
    minHeight: 102,
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
  },
  exprText: {
    fontFamily: 'IBMPlexMono_500Medium',
    fontSize: 13,
    marginBottom: 4,
  },
  valWrap: {
    width: '100%',
    alignItems: 'flex-end',
  },
  valText: {
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -1.2,
    textAlign: 'right',
  },
  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  splitRail: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  splitChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 999,
    minHeight: 34,
  },
  splitChipText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 12,
  },
  insertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 15,
    minHeight: 40,
    borderRadius: 999,
    flexShrink: 0,
  },
  insertBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  fxPanel: {
    borderRadius: 18,
    padding: 10,
    gap: 8,
    marginBottom: 14,
  },
  fxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fxSelect: {
    flex: 1,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxSelectText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 12.5,
  },
  fxSwap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxConvertBtn: {
    paddingHorizontal: 15,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxConvertText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  fxQuickScroll: {
    gap: 6,
  },
  fxQuickChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  fxQuickText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 11,
  },
  keypad: {
    gap: 10,
  },
  keyRow: {
    flexDirection: 'row',
    gap: 10,
  },
  key: {
    flex: 1,
    height: 58,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  digitText: {
    fontFamily: 'IBMPlexMono_600SemiBold',
    fontSize: 22,
  },
  funcText: {
    fontSize: 18,
    fontWeight: '600',
  },
  opText: {
    fontSize: 26,
    fontWeight: '600',
  },
  bodyScrollContent: {
    flexGrow: 0,
  },
  screenCompact: {
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 8,
    borderRadius: 18,
  },
  valTextCompact: {
    fontSize: 34,
    lineHeight: 40,
  },
  toolsRowCompact: {
    marginBottom: 10,
  },
  splitChipCompact: {
    paddingVertical: 5,
    minHeight: 30,
  },
  insertBtnCompact: {
    minHeight: 34,
    paddingHorizontal: 12,
  },
  keypadCompact: {
    gap: 7,
  },
  keyRowCompact: {
    gap: 7,
  },
  keyCompact: {
    height: 44,
    borderRadius: 15,
  },
  digitTextCompact: {
    fontSize: 19,
  },
  funcTextCompact: {
    fontSize: 16,
  },
  opTextCompact: {
    fontSize: 22,
  },
});
