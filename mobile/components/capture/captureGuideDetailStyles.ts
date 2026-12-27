/**
 * @file captureGuideDetailStyles.ts
 * @description Permission rows, diagnostics card, and ADB code-box StyleSheet definitions for CaptureGuideModal.
 */
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const captureGuideDetailStyles = {
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
  },
  permLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  permTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  permTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  permSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  permBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  permBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  healthHero: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  doneIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  doneSub: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  diagCard: {
    borderRadius: 14,
    padding: 12,
    gap: 9,
  },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  diagLabel: {
    fontSize: 12,
    flexShrink: 0,
  },
  diagValue: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
  },
  codeBox: {
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  codeLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  codeText: {
    fontSize: 11.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
} satisfies Record<string, ViewStyle | TextStyle>;
