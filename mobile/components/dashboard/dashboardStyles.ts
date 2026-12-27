/**
 * @module components/dashboard/dashboardStyles
 * @description Shared StyleSheet definitions (`dashboardStyles`) for the Dashboard screen,
 * header, KPI matrix, goals, and ledger containers (re-exporting `dashboardCardStyles` and `dashboardLedgerStyles`).
 */
import { StyleSheet } from 'react-native';
import { dashboardCardStyles } from './dashboardCardStyles';
import { dashboardLedgerStyles } from './ledger/dashboardLedgerStyles';

const baseDashboardStyles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 30,
  },
  loadingWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingSub: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
  },
  errorWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  errorCard: {
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  errorIconBox: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  errorDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 10,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  retryBtnText: {
    color: '#10120E',
    fontWeight: '800',
    fontSize: 14,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  topBarCompact: {
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    rowGap: 8,
  },
  userCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 10,
    minWidth: 0,
  },
  userColCompact: {
    width: '100%',
    flexBasis: '100%',
    marginRight: 0,
  },
  userGreetingCol: {
    flex: 1,
    minWidth: 0,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    flexShrink: 0,
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 22,
  },
  avatarLetter: {
    color: '#10120E',
    fontSize: 18,
    fontWeight: '900',
  },
  greetingSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
    marginBottom: 1,
  },
  greetingTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 22,
    flexShrink: 1,
  },
  todayDate: {
    fontSize: 12,
    marginTop: 1,
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  topBarRightCompact: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  bellBtnWrapper: {
    position: 'relative',
    overflow: 'visible',
    width: 44,
    height: 44,
  },
  bellBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 25,
    elevation: 6,
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
    textAlign: 'center',
    includeFontPadding: false,
  },
  topActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'visible',
  },
});

export const dashboardStyles = {
  ...baseDashboardStyles,
  ...dashboardCardStyles,
  ...dashboardLedgerStyles,
};
