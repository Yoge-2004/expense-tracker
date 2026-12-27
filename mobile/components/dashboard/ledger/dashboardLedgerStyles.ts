/**
 * @file dashboardLedgerStyles.ts
 * @description StyleSheet definitions for DashboardLedger (SRP).
 */
import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../../constants/theme';

export const dashboardLedgerStyles = StyleSheet.create({
  section: {
    marginBottom: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  title: {
    fontSize: 22,
    letterSpacing: -0.4,
    lineHeight: 28,
  },
  countText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  filterText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  filterDot: {
    minWidth: 16,
    height: 16,
    borderRadius: radius.pill,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterDotText: {
    fontSize: 10,
    fontWeight: '700',
  },
  streamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    marginBottom: spacing.md,
  },
  streamChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  streamText: {
    fontSize: 13.5,
  },
  streamCount: {
    fontSize: 12,
    fontWeight: '400',
  },
  filterDrawer: {
    borderRadius: 20,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  sortTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  sortWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sortChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  feedWrap: {
    position: 'relative',
    marginTop: spacing.xs,
  },
  innerListScroll: {
    width: '100%',
  },
  listContent: {
    paddingBottom: spacing.md,
  },
  loadMoreBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingVertical: 13,
    marginTop: spacing.md,
  },
  loadMoreText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  dayHeader: {
    paddingTop: spacing.lg,
    paddingBottom: 6,
    paddingHorizontal: 2,
  },
  dayHeaderText: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  rowShell: {
    overflow: 'hidden',
  },
  endBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: spacing.lg,
  },
  endText: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
});
