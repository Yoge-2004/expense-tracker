/**
 * @file captureGuideStyles.ts
 * @description Extracted StyleSheet definitions for CaptureGuideModal (SRP).
 */
import { Platform, StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  sheet: {
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  headerWrap: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
  },
  stepperWrap: {
    paddingHorizontal: 20,
    marginBottom: 12,
    gap: 10,
  },
  progressTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  stepDotsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  stepDotBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 0,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepDotNum: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  stepDotLabel: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 12,
  },
  iosWrap: {
    gap: 12,
  },
  stepStack: {
    gap: 12,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 16,
    padding: 13,
    gap: 10,
  },
  noticeIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  stepCard: {
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  stepHeading: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  stepBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 14,
    padding: 12,
    gap: 9,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17.5,
  },
  mockupCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  mockupTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mockupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mockupBarTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  mockupDotsHighlight: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockupMenuPreview: {
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  mockupPopup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  mockupPopupText: {
    fontSize: 12,
    fontWeight: '600',
  },
  miniSteps: {
    padding: 12,
    gap: 6,
  },
  miniStepText: {
    fontSize: 12,
    lineHeight: 17,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  skipLink: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  skipLinkText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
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
});
