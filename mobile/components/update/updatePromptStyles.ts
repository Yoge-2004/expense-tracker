/**
 * @file updatePromptStyles.ts
 * @description StyleSheet definitions for the UpdatePrompt release sheet.
 */

import { StyleSheet } from 'react-native';
import { radius } from '../../constants/theme';

export const updatePromptStyles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: 18,
    paddingTop: 6,
  },
  scrollBody: {
    gap: 10,
    paddingBottom: 6,
  },
  flexOne: {
    flex: 1,
    minWidth: 0,
  },
  bold: {
    fontWeight: '700',
  },
  versionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
  },
  versionPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  versionChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  versionChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sizeTag: {
    fontSize: 12,
    fontWeight: '600',
  },
  guideCard: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
    marginBottom: 14,
  },
  guideItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  guideStep: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  stackActions: {
    gap: 8,
  },
  permWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
  },
  permIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permWarningTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  permWarningSub: {
    fontSize: 11.5,
    lineHeight: 15.5,
    marginTop: 1,
  },
  progressCard: {
    borderRadius: radius.lg,
    padding: 14,
    gap: 12,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '700',
  },
  progressSub: {
    fontSize: 12,
    marginTop: 2,
  },
  barTrack: {
    alignSelf: 'stretch',
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  telemetryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  telemetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  telemetryText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  bgNotice: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  bgActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionSection: {
    gap: 8,
  },
  readyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: radius.lg,
  },
  hint: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '700',
  },
  playProtectHint: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
  },
  error: {
    fontSize: 12.5,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 4,
    fontWeight: '600',
  },
  fallbackLinks: {
    flexDirection: 'row',
    gap: 8,
  },
  autoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    marginTop: 2,
  },
  autoTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  autoSub: {
    fontSize: 11.5,
    lineHeight: 15.5,
    marginTop: 1,
  },
});
