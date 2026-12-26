/**
 * @file monthlyReportStyles.ts
 * @description Extracted StyleSheet definitions for MonthlyReportModal (SRP).
 */
import { Platform, StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  card: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 20,
    maxHeight: '90%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 12.5,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  yearRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    flexWrap: 'wrap',
  },
  yearChip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearChipText: {
    fontSize: 13,
  },
  monthsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  monthChip: {
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthChipText: {
    fontSize: 12.5,
  },
  summaryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  summaryBannerText: {
    fontSize: 13,
  },
  actionsCol: {
    gap: 10,
    marginBottom: 10,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
  },
  primaryActionText: {
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
  },
  secondaryActionText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  previewCard: {
    width: '100%',
    maxHeight: '88%',
    height: '85%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  previewTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  previewSub: {
    fontSize: 12,
    marginTop: 1,
  },
  previewScroll: {
    flex: 1,
    marginBottom: 14,
  },
  previewScrollContent: {
    gap: 12,
    paddingBottom: 16,
  },
  reportHighlightGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  reportHighlightCard: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  rhLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  rhVal: {
    fontSize: 16,
    fontWeight: '900',
  },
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
});
