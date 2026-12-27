/**
 * @file monthlyReportPreviewStyles.ts
 * @description Preview rows, share actions, and transfer-progress StyleSheet definitions for MonthlyReportModal.
 */
import type { TextStyle, ViewStyle } from 'react-native';

export const monthlyReportPreviewStyles = {
  reportSectionBox: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
  },
  reportSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 4,
  },
  insightItemText: {
    fontSize: 12,
    lineHeight: 18,
  },
  catRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 0.5,
  },
  catRowName: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  catRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  catRowAmt: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  catRowPct: {
    fontSize: 11,
  },
  topExpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 0.5,
  },
  topExpDesc: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  topExpDate: {
    fontSize: 11,
    marginTop: 1,
  },
  topExpAmt: {
    fontSize: 13,
    fontWeight: '800',
  },
  previewActions: {
    width: '100%',
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
  },
  shareBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  transferCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  transferHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  transferIconCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
    marginRight: 10,
  },
  transferIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transferFilename: {
    fontSize: 13,
    fontWeight: '800',
  },
  transferStage: {
    fontSize: 11,
    marginTop: 2,
    fontWeight: '500',
  },
  transferPct: {
    fontSize: 14,
    fontWeight: '900',
  },
  transferTrack: {
    height: 6,
    borderRadius: 99,
    overflow: 'hidden',
  },
  transferFill: {
    height: '100%',
    borderRadius: 99,
  },
  transferDetail: {
    fontSize: 10,
    marginTop: 6,
    fontWeight: '600',
  },
} satisfies Record<string, ViewStyle | TextStyle>;
