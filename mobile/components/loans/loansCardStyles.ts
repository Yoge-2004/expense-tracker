/**
 * @file loansCardStyles.ts
 * @description Layout, header, metrics grid, filter bar, empty state, and loan card styles.
 */

import type { ViewStyle, TextStyle } from 'react-native';

export const loansCardStyles = {
  container: {
    marginVertical: 6,
  } as ViewStyle,
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  } as ViewStyle,
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  } as ViewStyle,
  titleIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  } as TextStyle,
  sectionSubtitle: {
    fontSize: 11.5,
    marginTop: 1,
  } as TextStyle,
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    minHeight: 40,
  } as ViewStyle,
  addBtnText: {
    fontSize: 12,
    fontWeight: '800',
  } as TextStyle,
  metricsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  } as ViewStyle,
  metricCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
  } as ViewStyle,
  metricTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  } as ViewStyle,
  metricLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  } as TextStyle,
  metricValue: {
    fontSize: 14.5,
    fontWeight: '900',
    letterSpacing: -0.3,
  } as TextStyle,
  metricSub: {
    fontSize: 9.5,
    marginTop: 2,
    fontWeight: '500',
  } as TextStyle,
  filterBarScrollContainer: {
    marginBottom: 12,
  } as ViewStyle,
  filterBarScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 2,
    paddingVertical: 2,
    alignItems: 'center',
  } as ViewStyle,
  filterTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    minHeight: 36,
    justifyContent: 'center',
  } as ViewStyle,
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
  } as TextStyle,
  listWrapper: {
    paddingTop: 4,
  } as ViewStyle,
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    gap: 6,
  } as ViewStyle,
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  } as TextStyle,
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: 20,
  } as TextStyle,
  loanItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    marginBottom: 10,
  } as ViewStyle,
  loanItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  } as ViewStyle,
  avatarBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  } as ViewStyle,
  loanItemDetails: {
    flex: 1,
    gap: 3,
  } as ViewStyle,
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  } as ViewStyle,
  counterpartyName: {
    fontSize: 13.5,
    fontWeight: '800',
    flexShrink: 1,
  } as TextStyle,
  typeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  } as ViewStyle,
  typeBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  } as TextStyle,
  subInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  } as ViewStyle,
  loanDateText: {
    fontSize: 11,
    fontWeight: '500',
  } as TextStyle,
  dotSep: {
    fontSize: 10,
  } as TextStyle,
  loanNotesText: {
    fontSize: 11,
    fontStyle: 'italic',
    maxWidth: 140,
  } as TextStyle,
  linkedBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
    marginTop: 2,
  } as ViewStyle,
  linkedBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  } as TextStyle,
  reminderBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    alignSelf: 'flex-start',
    marginTop: 2,
  } as ViewStyle,
  reminderBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  } as TextStyle,
};
